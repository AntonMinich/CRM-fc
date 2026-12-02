import { getSection } from '../app/navigation';
import { AppShell } from '../components/AppShell/AppShell';
import { ServiceDeskSection } from '../features/service-desk/components/ServiceDeskSection/ServiceDeskSection';

/** Раздел Service Desk: заявки на разработку, доработку, баги и оргтехнику. */
export default function ServiceDeskPage() {
  return (
    <AppShell title={getSection('service-desk').title}>
      <ServiceDeskSection />
    </AppShell>
  );
}
