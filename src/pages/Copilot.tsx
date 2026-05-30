import { useMemo, useState } from 'react';
import { MessageSquare, Plus, Search, Loader2 } from 'lucide-react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { chatAboutExperiment } from '../services/api';
import { cn } from '../utils/cn';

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

const starterThreads: ChatThread[] = [
  {
    id: 'thread-1',
    title: 'Pipeline summary for IBD cohort',
    updatedAt: 'Today · 14:12',
    messages: [
      { id: 't1m1', role: 'assistant', content: 'Share an experiment or ask a question to get started.' },
    ],
  },
  {
    id: 'thread-2',
    title: 'Compare public templates',
    updatedAt: 'Yesterday · 10:04',
    messages: [
      { id: 't2m1', role: 'assistant', content: 'I can compare public templates once you attach them.' },
    ],
  },
];

const makeId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

export function Copilot() {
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

  const handleNewChat = () => {
    const newThread: ChatThread = {
      id: makeId(),
      title: 'New chat',
      updatedAt: 'Just now',
      messages: [],
    };
    setThreads(prev => [newThread, ...prev]);
    setActiveThreadId(newThread.id);
    setChatInput('');
    setChatError(null);
  };

  const handleSend = async () => {
    if (!activeThread) return;
    const prompt = chatInput.trim();
    if (!prompt || chatBusy) return;

    setChatError(null);
    setChatInput('');
    setChatBusy(true);

    const userMessage: ChatMessage = {
      id: makeId(),
      role: 'user',
      content: prompt,
    };

    setThreads(prev => prev.map(thread => (
      thread.id === activeThread.id
        ? {
            ...thread,
            title: thread.title === 'New chat' ? prompt.slice(0, 42) : thread.title,
            updatedAt: 'Just now',
            messages: [...thread.messages, userMessage],
          }
        : thread
    )));

    try {
      const response = await chatAboutExperiment({
        experiment_ids: [],
        prompt,
      });
      const assistantMessage: ChatMessage = {
        id: makeId(),
        role: 'assistant',
        content: response.answer,
      };

      setThreads(prev => prev.map(thread => (
        thread.id === activeThread.id
          ? {
              ...thread,
              updatedAt: 'Just now',
              messages: [...thread.messages, assistantMessage],
            }
          : thread
      )));
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Chat request failed.');
    } finally {
      setChatBusy(false);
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
              <button
                key={thread.id}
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
            {activeThread?.messages.length ? (
              <>
                {activeThread.messages.map(message => (
                  <div
                    key={message.id}
                    className={
                      message.role === 'user'
                        ? 'text-xs text-cyan-100 bg-cyan-500/10 border border-cyan-500/30 rounded-lg px-3 py-2'
                        : 'text-xs text-slate-200 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2'
                    }
                  >
                    {message.content}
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
