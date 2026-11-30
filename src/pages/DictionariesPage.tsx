import { getSection } from '../app/navigation';
import { AppShell } from '../components/AppShell/AppShell';
import { DictionariesPanel } from '../features/dictionaries/components/DictionariesPanel/DictionariesPanel';

/** Раздел «Справочники»: значения справочников CRM. */
export default function DictionariesPage() {
  return (
    <AppShell title={getSection('dictionaries').title}>
      <DictionariesPanel />
    </AppShell>
  );
}
