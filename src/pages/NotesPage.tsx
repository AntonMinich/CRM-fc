import { getSection } from '../app/navigation';
import { AppShell } from '../components/AppShell/AppShell';

/** Раздел «Мои заметки». Рабочая область пока пустая — списка и форм заметок нет. */
export default function NotesPage() {
  return <AppShell title={getSection('notes').title} />;
}