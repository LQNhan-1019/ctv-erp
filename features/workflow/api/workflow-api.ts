import type { ApiRequestOptions } from '@/lib/api/client';

type Request = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;

export type WorkflowUser = { id: string; userId?: string; name: string };
export type WorkflowStepInput = { name: string; dueHours: number };
export type WorkflowStepAssignment = { order: number; approverUserId: string };
export type WorkflowFieldInput = { code: string; label: string; type: 'TEXT' | 'MONEY' | 'NUMBER' | 'DATE' | 'BOOLEAN' | 'WORDS'; required: boolean; sourceCode?: string | null; suffix?: string | null };
export type WorkflowField = WorkflowFieldInput & { order: number; value: string | null };
export type WorkflowTableColumn = { code: string; label: string; type: 'TEXT' | 'NUMBER' | 'MONEY'; required: boolean };
export type WorkflowTableInput = { code: string; label: string; columns: WorkflowTableColumn[]; quantityCode: string | null; unitPriceCode: string | null; vatRate: number };
export type WorkflowTable = WorkflowTableInput & { order: number; rows: Array<Record<string,string>>; subtotal: string | null; total: string | null };
export type WorkflowTemplate = { id: string; code: string; name: string; category: string; description: string | null; pdfTitle: string; pdfBody: string; active: boolean; version: number; steps: Array<WorkflowStepInput & { order: number }>; fields: WorkflowField[]; docxName: string | null; tables: WorkflowTable[] };
export type WorkflowStep = { order: number; name: string; approverUserId: string; approverName: string; status: string; dueAt: string | null; actedAt: string | null; comment: string | null };
export type WorkflowCase = { id: string; templateId: string | null; templateName: string; category: string; title: string; description: string; location: string; requesterUserId: string; requesterName: string; status: string; currentStep: number | null; dueAt: string | null; summary: string | null; summaryProvider: string | null; createdAt: string; submittedAt: string | null; completedAt: string | null; steps: WorkflowStep[]; watchers: WorkflowUser[]; files: { id: string; fileName: string; contentType: string; fileSize: number; createdAt: string }[]; events: { id: string; type: string; actorName: string | null; stepOrder: number | null; detail: string | null; createdAt: string }[]; fields: WorkflowField[]; docxName: string | null; tables: WorkflowTable[] };
export type WorkflowCaseSummary = { id: string; templateName: string; title: string; requesterUserId: string; requesterName: string; status: string; currentStep: number | null; totalSteps: number; approvedSteps: number; pendingForMe: boolean; dueAt: string | null; createdAt: string };
export type WorkflowTemplateInput = { code: string; name: string; category: string; description: string; pdfTitle: string; pdfBody: string; steps: WorkflowStepInput[]; fields: WorkflowFieldInput[]; tables: WorkflowTableInput[] };
export type WorkflowSignaturePlacement = { page: number; x: number; y: number; width: number; height: number };

export const listWorkflowUsers = (request: Request) => request<WorkflowUser[]>('/api/workflows/users');
export const listWorkflowTemplates = (request: Request, includeInactive = false) => request<WorkflowTemplate[]>(`/api/workflows/templates?includeInactive=${includeInactive}`);
export const saveWorkflowTemplate = (request: Request, input: WorkflowTemplateInput, id?: string) => request<WorkflowTemplate>(id ? `/api/workflows/templates/${id}` : '/api/workflows/templates', { method: id ? 'PUT' : 'POST', body: input });
export const activateWorkflowTemplate = (request: Request, id: string) => request<WorkflowTemplate>(`/api/workflows/templates/${id}/activate`, { method: 'POST' });
export const deactivateWorkflowTemplate = (request: Request, id: string) => request<void>(`/api/workflows/templates/${id}`, { method: 'DELETE' });
export const deleteWorkflowTemplate = (request: Request, id: string) => request<void>(`/api/workflows/templates/${id}/remove`, { method: 'DELETE' });
export const listWorkflowCases = (request: Request) => request<WorkflowCaseSummary[]>('/api/workflows');
export const getWorkflowCase = (request: Request, id: string) => request<WorkflowCase>(`/api/workflows/${id}`);
export const createWorkflowCase = (request: Request, input: { templateId: string | null; title: string; description: string; dueAt: string | null; location: string; watcherUserIds: string[]; stepAssignments: WorkflowStepAssignment[]; fieldValues: Record<string, string>; tableRows: Record<string,Array<Record<string,string>>> }) => request<WorkflowCase>('/api/workflows', { method: 'POST', body: input });
export const updateReturnedWorkflowCase = (request: Request, id: string, input: { title: string; description: string; dueAt: string | null; location: string; fieldValues: Record<string,string>; tableRows: Record<string,Array<Record<string,string>>> }) => request<WorkflowCase>(`/api/workflows/${id}`, { method: 'PUT', body: input });
export const workflowAction = (request: Request, id: string, action: 'submit' | 'approve' | 'reject' | 'cancel', comment?: string, signaturePlacement?: WorkflowSignaturePlacement | null) => request<WorkflowCase>(`/api/workflows/${id}/${action}`, { method: 'POST', body: action === 'approve' || action === 'reject' ? { comment, signaturePlacement } : undefined });
export const summarizeWorkflow = (request: Request, id: string) => request<{ text: string; provider: string }>(`/api/workflows/${id}/summary`, { method: 'POST' });
export const uploadWorkflowFile = (request: Request, id: string, file: File) => { const body = new FormData(); body.append('file', file); return request(`/api/workflows/${id}/files`, { method: 'POST', body }); };
export const uploadWorkflowCaseDocument = (request: Request, id: string, file: File) => { const body = new FormData(); body.append('file', file); return request<{ fileName: string; placeholders: string[]; unknownPlaceholders: string[] }>(`/api/workflows/${id}/document`, { method: 'POST', body }); };
export const deleteWorkflowFile = (request: Request, id: string, fileId: string) => request<void>(`/api/workflows/${id}/files/${fileId}`, { method: 'DELETE' });
export const uploadWorkflowTemplateDocument = (request: Request, id: string, file: File) => { const body = new FormData(); body.append('file', file); return request<{ fileName: string; placeholders: string[]; unknownPlaceholders: string[] }>(`/api/workflows/templates/${id}/document`, { method: 'POST', body }); };
export const getWorkflowSignatureStatus = (request: Request) => request<{ configured: boolean; updatedAt: string | null }>('/api/workflows/signatures/me');
export const uploadWorkflowSignature = (request: Request, file: File) => { const body = new FormData(); body.append('file', file); return request<{ configured: boolean; updatedAt: string | null }>('/api/workflows/signatures/me', { method: 'POST', body }); };
