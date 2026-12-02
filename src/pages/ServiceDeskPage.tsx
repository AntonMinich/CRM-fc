import { getSection } from '../app/navigation';
import { AppShell } from '../components/AppShell/AppShell';
import { ServiceDeskSection } from '../features/service-desk/components/ServiceDeskSection/ServiceDeskSection';

/** Раздел Service Desk: заявки пользователей и настройки справочников. */
export default function ServiceDeskPage() {
  return (
    <AppShell title={getSection('service-desk').title}>
      <ServiceDeskSection />
    </AppShell>
  );
}
