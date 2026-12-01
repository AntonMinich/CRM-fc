import { getSection } from '../app/navigation';
import { AppShell } from '../components/AppShell/AppShell';
import { CommitteePanel } from '../features/committees/components/CommitteePanel/CommitteePanel';

/** Раздел «Комитет»: список комитетов и карточка голосования. */
export default function CommitteesPage() {
  return (
    <AppShell title={getSection('committees').title}>
      <CommitteePanel />
    </AppShell>
  );
}
