import { useMemo, useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import { MessageSquare, Plus, Search, Loader2, Trash } from 'lucide-react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { fetchThreads, fetchThreadMessages, postThreadMessage, createThread, deleteThread } from '../services/api';
import { cn } from '../utils/cn';

// Format ISO timestamps into human-friendly strings used in the UI.
function formatUpdatedAt(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);

    const now = new Date();
    const diff = now.setHours(0,0,0,0) - d.setHours(0,0,0,0);
    const pad = (n:number) => String(n).padStart(2, '0');
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;

    if (diff === 0) {
      return `Today · ${time}`;
    }
    if (diff === 24 * 60 * 60 * 1000) {
      return `Yesterday · ${time}`;
    }
    // Otherwise show short date like 'May 31 · 14:12'
    const month = d.toLocaleString(undefined, { month: 'short' });
    return `${month} ${d.getDate()} · ${time}`;
  } catch {
    return String(iso);
  }
}

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
};

type ChatThread = {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
};

const starterThreads: ChatThread[] = [];

const makeId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

export function Copilot() {
  const PAGE_SIZE = 50;
  const [threads, setThreads] = useState<ChatThread[]>(starterThreads);
  const [activeThreadId, setActiveThreadId] = useState<string>(starterThreads[0]?.id ?? '');
  const [historyQuery, setHistoryQuery] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const activeThread = useMemo(
    () => threads.find(thread => thread.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  const filteredThreads = useMemo(() => {
    const query = historyQuery.trim().toLowerCase();
    if (!query) return threads;
    return threads.filter(thread => thread.title.toLowerCase().includes(query));
  }, [historyQuery, threads]);

  const handleDeleteThread = async (threadId: string, ev?: any) => {
    if (ev) ev.stopPropagation();
    const ok = window.confirm('Delete this chat? This cannot be undone.');
    if (!ok) return;
    try {
      // call API
      await deleteThread(Number(threadId));
      // Refetch the threads list from server to ensure UI matches backend
      try {
        const remoteThreads = await fetchThreads();
        const mapped = remoteThreads.map(t => ({ id: String(t.id), title: t.title ?? 'Chat', updatedAt: formatUpdatedAt(t.updated_at), messages: [] } as ChatThread));
        setThreads(mapped);
        // ensure active thread is valid
        if (mapped.length === 0) {
          setActiveThreadId('');
        } else if (!mapped.find(mt => mt.id === activeThreadId)) {
          setActiveThreadId(mapped[0].id);
        }
      } catch {
        // If refetch fails, fall back to removing locally
        setThreads(prev => prev.filter(t => t.id !== threadId));
        if (activeThreadId === threadId) {
          setActiveThreadId(threads.length > 1 ? threads.find(t => t.id !== threadId)?.id ?? '' : '');
        }
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Failed to delete thread');
    }
  };

  const handleNewChat = async () => {
    setChatError(null);
    setChatInput('');
    // create thread on server
    try {
      const t = await createThread('New chat');
      const newThread: ChatThread = { id: String(t.id), title: t.title ?? 'New chat', updatedAt: formatUpdatedAt(t.updated_at), messages: [] };
      setThreads(prev => [newThread, ...prev]);
      setActiveThreadId(newThread.id);
    } catch (err) {
      // fallback to local-only thread when server call fails
      const nowIso = new Date().toISOString();
      const newThread: ChatThread = {
        id: makeId(),
        title: 'New chat',
        updatedAt: formatUpdatedAt(nowIso),
        messages: [],
      };
      setThreads(prev => [newThread, ...prev]);
      setActiveThreadId(newThread.id);
    }
  };

  const handleSend = async () => {
    const prompt = chatInput.trim();
    if (!prompt || chatBusy) return;

    setChatError(null);
    setChatInput('');
    setChatBusy(true);

    // Ensure there's an active thread to attach this message to. If none exists,
    // create one on the server (preferred) or locally as a fallback.
    const ensureActiveThreadForSend = async (promptText: string) => {
      if (activeThread) return { id: activeThread.id, remote: !isNaN(Number(activeThread.id)) };
      try {
        const t = await createThread(promptText ? promptText.slice(0, 42) : 'New chat');
        const newThread: ChatThread = { id: String(t.id), title: t.title ?? (promptText ? promptText.slice(0, 42) : 'New chat'), updatedAt: formatUpdatedAt(t.updated_at), messages: [] };
        setThreads(prev => [newThread, ...prev]);
        setActiveThreadId(newThread.id);
        return { id: newThread.id, remote: true };
      } catch {
        const nowIso = new Date().toISOString();
        const newThread: ChatThread = { id: makeId(), title: promptText ? promptText.slice(0, 42) : 'New chat', updatedAt: formatUpdatedAt(nowIso), messages: [] };
        setThreads(prev => [newThread, ...prev]);
        setActiveThreadId(newThread.id);
        return { id: newThread.id, remote: false };
      }
    };

    const { id: threadId, remote } = await ensureActiveThreadForSend(prompt);

    const userMessage: ChatMessage = { id: makeId(), role: 'user', content: prompt };

    // append user message to the correct thread
    setThreads(prev => prev.map(thread => (
      thread.id === threadId
        ? {
            ...thread,
            title: thread.title === 'New chat' && thread.messages.length === 0 ? prompt.slice(0, 42) : thread.title,
            updatedAt: formatUpdatedAt(new Date().toISOString()),
            messages: [...thread.messages, userMessage],
          }
        : thread
    )));

    try {
      if (remote) {
        const response = await postThreadMessage(Number(threadId), prompt as string);
        const assistantMessage: ChatMessage = { id: makeId(), role: 'assistant', content: response.answer };
        setThreads(prev => prev.map(thread => (
          thread.id === threadId
            ? { ...thread, updatedAt: formatUpdatedAt(new Date().toISOString()), messages: [...thread.messages, assistantMessage] }
            : thread
        )));
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Chat request failed.');
    } finally {
      setChatBusy(false);
    }
  };

  // Load threads from API on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const remoteThreads = await fetchThreads();
        if (!mounted) return;
        const mapped = remoteThreads.map(t => ({ id: String(t.id), title: t.title ?? 'Chat', updatedAt: formatUpdatedAt(t.updated_at), messages: [] } as ChatThread));
        setThreads(mapped);
      } catch {
        // ignore fetch errors for now
      }
    })();
    return () => { mounted = false };
  }, []);

  // Fetch messages when active thread changes and has no messages yet
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!activeThread) return;
      if (activeThread.messages.length > 0) return;
      const tid = Number(activeThread.id);
      try {
        const PAGE_SIZE = 50;
        const data = await fetchThreadMessages(tid, 0, PAGE_SIZE);
        if (!mounted) return;
        setThreads(prev => prev.map(th => th.id === activeThread.id ? { ...th, messages: data.messages.map(m => ({ id: String(m.id), role: m.role as any, content: m.content })), } : th));
        // store total on the thread object via updatedAt hack? better to keep simple: we'll track hasMore locally
      } catch {
        // ignore
      }
    })();
    return () => { mounted = false };
  }, [activeThreadId]);

  const loadMoreMessages = async () => {
    if (!activeThread) return;
    const tid = Number(activeThread.id);
    const current = activeThread.messages.length;
    try {
      const PAGE_SIZE = 50;
      const data = await fetchThreadMessages(tid, current, PAGE_SIZE);
      // append older messages (pagination returns next chunk)
      setThreads(prev => prev.map(th => th.id === activeThread.id ? { ...th, messages: [...th.messages, ...data.messages.map(m => ({ id: String(m.id), role: m.role as any, content: m.content }))] } : th));
    } catch (err) {
      // ignore
    }
  };

  return (
    <PageLayout
      title="Atlas AI Assistant"
      subtitle="Chat with your experiments and public templates"
      actions={
        <Button
          variant="primary"
          size="sm"
          icon={<Plus size={14} />}
          onClick={handleNewChat}
        >
          New chat
        </Button>
      }
    >
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row gap-6">
        <Card className="w-full lg:w-72 xl:w-80 p-4 space-y-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 uppercase tracking-widest">
            <MessageSquare size={14} className="text-slate-400" />
            Chat history
          </div>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-600" />
            <input
              value={historyQuery}
              onChange={event => setHistoryQuery(event.target.value)}
              placeholder="Search chats..."
              className="w-full bg-slate-900/60 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
            />
          </div>
          <div className="space-y-2">
            {filteredThreads.map(thread => (
              <div key={thread.id} className="relative">
                <button
                  type="button"
                  onClick={() => setActiveThreadId(thread.id)}
                  className={cn(
                    'w-full text-left rounded-lg border px-3 py-2 transition-colors',
                    thread.id === activeThreadId
                      ? 'border-cyan-500/40 bg-cyan-500/10'
                      : 'border-slate-800 hover:border-slate-700 hover:bg-slate-900/60'
                  )}
                >
                  <p className="text-xs font-semibold text-slate-200 truncate">{thread.title}</p>
                  <p className="text-[10px] text-slate-600 mt-1">{thread.updatedAt}</p>
                </button>
                <button
                  type="button"
                  onClick={(ev) => handleDeleteThread(thread.id, ev)}
                  className="absolute right-2 top-2 text-rose-400 hover:text-rose-200"
                  aria-label="Delete chat"
                >
                  <Trash size={14} />
                </button>
              </div>
            ))}
            {filteredThreads.length === 0 && (
              <p className="text-xs text-slate-600">No chats match your search.</p>
            )}
          </div>
        </Card>

        <Card className="flex-1 min-h-[520px] p-6 flex flex-col gap-4">
          <div>
            <h4 className="text-sm font-semibold text-slate-200">Atlas AI Assistant</h4>
            <p className="text-xs text-slate-600">General context · Attach experiments from the Experiments page.</p>
          </div>

          <div className="flex-1 min-h-80 space-y-2 overflow-auto pr-1">
            {activeThread && activeThread.messages.length >= PAGE_SIZE && (
              <div className="flex justify-center">
                <button type="button" onClick={loadMoreMessages} className="text-xs text-slate-400 underline">Load more</button>
              </div>
            )}
            {activeThread?.messages.length ? (
              <>
                {activeThread.messages.map(message => (
                  <div
                    key={message.id}
                    className={
                      message.role === 'user'
                        ? 'text-xs text-cyan-100 bg-cyan-500/10 border border-cyan-500/30 rounded-lg px-3 py-2'
                        : 'prose prose-invert text-xs text-slate-200 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2'
                    }
                  >
                    {message.role === 'assistant' ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>{message.content}</ReactMarkdown>
                    ) : (
                      message.content
                    )}
                  </div>
                ))}
                {chatBusy && (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 size={12} className="animate-spin" />
                    Thinking...
                  </div>
                )}
              </>
            ) : (
              <div className="text-xs text-slate-500">
                Start a new chat and ask about an experiment, pipeline, or result.
              </div>
            )}
          </div>

          <div className="space-y-2">
            {chatError && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                {chatError}
              </div>
            )}
            <textarea
              rows={4}
              value={chatInput}
              onChange={event => setChatInput(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Ask Atlas AI Assistant about experiments or public templates..."
              className="w-full resize-none bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
            />
            <Button
              variant="primary"
              size="sm"
              onClick={handleSend}
              disabled={chatBusy || chatInput.trim().length === 0}
              icon={chatBusy ? <Loader2 size={12} className="animate-spin" /> : undefined}
            >
              {chatBusy ? 'Sending' : 'Send'}
            </Button>
          </div>
        </Card>
      </div>
    </PageLayout>
  );
}
