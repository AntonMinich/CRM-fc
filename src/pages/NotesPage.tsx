import { useState } from 'react';

import { getSection } from '../app/navigation';
import { AppShell } from '../components/AppShell/AppShell';
import { BacklogPanel } from '../features/notes/components/BacklogPanel/BacklogPanel';
import { StickersBoard } from '../features/notes/components/StickersBoard/StickersBoard';
import '../features/crm/components/CrmTabs/CrmTabs.css';
import './NotesPage.css';

type NotesTab = 'stickers' | 'backlog';

const NOTES_TABS: readonly { id: NotesTab; label: string }[] = [
  { id: 'stickers', label: 'Стикеры' },
  { id: 'backlog', label: 'Бэклог' },
];

/** Раздел «Мои заметки»: вкладки «Стикеры» и «Бэклог». */
export default function NotesPage() {
  const [tab, setTab] = useState<NotesTab>('stickers');

  return (
    <AppShell title={getSection('notes').title}>
      <div className="notes">
        <nav className="crm-tabs" aria-label="Мои заметки">
          {NOTES_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`crm-tab${tab === item.id ? ' crm-tab--active' : ''}`}
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="notes__panel">
          {tab === 'stickers' ? <StickersBoard /> : <BacklogPanel />}
        </div>
      </div>
    </AppShell>
  );
}