import { useState } from 'react';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell({ title, subtitle, children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="app-shell">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="app-main">
        <TopBar
          title={title}
          subtitle={subtitle}
          onOpenMenu={() => setSidebarOpen(true)}
        />
        <main className="page-container">{children}</main>
      </div>
    </div>
  );
}
