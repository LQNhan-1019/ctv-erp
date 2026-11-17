import type { Metadata } from 'next';
import AuthenticatedShell from '@/components/layout/authenticated-shell';
import WorkflowPage from '@/features/workflow/components/workflow-page';

export const metadata: Metadata = { title: 'Quy trình trình ký' };

export default function Page() {
  return <AuthenticatedShell><WorkflowPage /></AuthenticatedShell>;
}
