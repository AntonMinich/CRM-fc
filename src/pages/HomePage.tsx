import { getSection } from '../app/navigation';
import { AppShell } from '../components/AppShell/AppShell';
import { HomePanel } from '../features/home/components/HomePanel/HomePanel';

/** Раздел «Главная»: сводка по задачам, комитетам, взаимодействиям и сделкам. */
export default function HomePage() {
  return (
    <AppShell title={getSection('home').title}>
      <HomePanel />
    </AppShell>
  );
}
