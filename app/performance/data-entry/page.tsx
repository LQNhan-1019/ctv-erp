import AuthenticatedShell from '@/components/layout/authenticated-shell';
import PerformanceDataEntryContent from '@/features/performance/components/performance-data-entry-content';

export default function Page() {
  return <AuthenticatedShell><PerformanceDataEntryContent /></AuthenticatedShell>;
}
