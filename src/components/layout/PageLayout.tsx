import React from 'react';
import { TopBar } from './TopBar';

type Props = {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
};

export function PageLayout({ title, subtitle, actions, children }: Props) {
  return (
    <div className="flex flex-col min-h-screen">
      <TopBar title={title} subtitle={subtitle} actions={actions} />
      <main className="flex-1 p-6 overflow-y-auto">
        {children}
      </main>
    </div>
  );
}
