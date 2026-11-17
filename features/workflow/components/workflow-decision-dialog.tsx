'use client';

import { AlertTriangle, Check, CheckCircle2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ApiRequestOptions } from '@/lib/api/client';
import { workflowAction, type WorkflowCase } from '../api/workflow-api';

type Request = <T>(path: string, options?: ApiRequestOptions) => Promise<T>;

export default function WorkflowDecisionDialog({caseData,mode,request,onClose,onResult}:{
  caseData:WorkflowCase;
  mode:'approve'|'reject';
  request:Request;
  onClose:()=>void;
  onResult:(updated:WorkflowCase)=>void;
}) {
  const [comment,setComment]=useState('');
  const [working,setWorking]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState<WorkflowCase|null>(null);
  const panel=useRef<HTMLElement>(null);
  const cancel=useRef<HTMLButtonElement>(null);
  const reason=useRef<HTMLTextAreaElement>(null);
  const reject=mode==='reject';
  const currentStep=caseData.steps.find(step=>step.order===caseData.currentStep);

  useEffect(()=>{
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    (reject?reason.current:cancel.current)?.focus();
    return ()=>{document.body.style.overflow=overflow;previous?.focus();};
  },[reject]);

  async function submit() {
    if(working || result || reject && !comment.trim()) {reason.current?.focus();return;}
    setWorking(true);setError('');
    try {
      const updated=await workflowAction(request,caseData.id,mode,comment.trim() || undefined);
      setResult(updated);onResult(updated);
    } catch(cause) {setError(cause instanceof Error?cause.message:'Không thể xử lý quyết định. Vui lòng thử lại.');}
    finally {setWorking(false);}
  }

  function onKeyDown(event:React.KeyboardEvent<HTMLElement>) {
    if(event.key==='Escape' && !working) {event.preventDefault();onClose();return;}
    if(event.key!=='Tab' || !panel.current) return;
    const focusable=Array.from(panel.current.querySelectorAll<HTMLElement>('button:not(:disabled),textarea:not(:disabled)'));
    const first=focusable[0],last=focusable.at(-1);
    if(event.shiftKey && document.activeElement===first) {event.preventDefault();last?.focus();}
    else if(!event.shiftKey && document.activeElement===last) {event.preventDefault();first?.focus();}
  }

  const title=result ? result.status==='APPROVED'?'Hồ sơ đã hoàn tất':reject?'Đã trả lại hồ sơ':'Đã duyệt bước này'
    :reject?'Xác nhận trả lại hồ sơ':'Xác nhận phê duyệt';
  const next=result?.steps.find(step=>step.status==='PENDING');

  return createPortal(<div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/55 sm:items-center sm:p-4"
      onMouseDown={event=>{if(event.target===event.currentTarget && !working)onClose();}}>
    <section ref={panel} role="dialog" aria-modal="true" aria-labelledby="workflow-decision-title"
      aria-describedby="workflow-decision-description" tabIndex={-1} onKeyDown={onKeyDown}
      className="flex max-h-[calc(100dvh-0.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)] shadow-2xl sm:max-h-[min(90dvh,720px)] sm:rounded-3xl">
      <header className="flex items-start gap-3 border-b border-[var(--color-border)] p-5 sm:p-6">
        <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-surface-muted)] ${reject?'text-[var(--color-danger)]':'text-[var(--color-success)]'}`}>
          {result?<CheckCircle2 size={24}/>:reject?<AlertTriangle size={24}/>:<Check size={24}/>}</span>
        <div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-widest text-[var(--color-ink-soft)]">QUY TRÌNH TRÌNH KÝ</p><h2 id="workflow-decision-title" className="mt-1 text-xl font-bold leading-snug">{title}</h2></div>
        <button type="button" aria-label="Đóng hộp thoại" disabled={working} onClick={onClose}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl hover:bg-[var(--color-surface-muted)] focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"><X size={20}/></button>
      </header>
      <div className="min-h-0 overflow-y-auto p-5 sm:p-6">
        <p id="workflow-decision-description" className="text-base leading-6 text-[var(--color-ink-soft)]">
          {result ? result.status==='APPROVED'?'Tất cả bước phê duyệt đã hoàn tất. Người theo dõi có thể xem PDF và lịch sử hồ sơ.'
            : reject?'Người tạo đã được thông báo để xem lý do và xử lý lại hồ sơ.'
            :`Hồ sơ đã chuyển sang ${next?.approverName??'người duyệt tiếp theo'}. Người liên quan đã được thông báo.`
            : reject?'Hồ sơ sẽ được gửi lại cho người tạo cùng lý do bên dưới.'
            :'Hãy kiểm tra nội dung và tài liệu trước khi xác nhận. Quyết định sẽ được lưu vào lịch sử hồ sơ.'}
        </p>
        <div className="mt-5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4">
          <p className="break-words text-base font-semibold">{caseData.title}</p>
          <p className="mt-2 text-sm text-[var(--color-ink-soft)]">Người trình: {caseData.requesterName}</p>
          {currentStep && <p className="mt-1 text-sm text-[var(--color-ink-soft)]">Bước {currentStep.order}: {currentStep.name}</p>}
        </div>
        {!result && <label className="mt-5 block text-sm font-semibold">{reject?'Lý do trả lại *':'Ý kiến duyệt (không bắt buộc)'}
          <textarea ref={reason} rows={3} maxLength={1000} value={comment} onChange={event=>setComment(event.target.value)}
            placeholder={reject?'Ghi rõ cần bổ sung hoặc chỉnh sửa nội dung nào…':'Ghi chú cho người theo dõi nếu cần…'}
            className="mt-2 min-h-28 w-full resize-y rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 text-base text-[var(--color-ink)] focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"/>
          {reject && <span className="mt-1 block text-sm text-[var(--color-ink-soft)]">Lý do sẽ hiển thị cho người tạo và lưu trong lịch sử.</span>}
        </label>}
        {error && <p role="alert" className="mt-4 rounded-xl border border-[var(--color-danger)] p-3 text-sm text-[var(--color-danger)]">{error}</p>}
      </div>
      <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-[var(--color-border)] bg-[var(--color-surface)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:p-5">
        {!result && <button ref={cancel} type="button" disabled={working} onClick={onClose} className="nova-button secondary min-h-12 justify-center sm:min-w-28">Hủy</button>}
        <button type="button" disabled={working || reject && !comment.trim() && !result} onClick={result?onClose:()=>void submit()}
          className={`nova-button min-h-12 justify-center sm:min-w-40 ${reject && !result?'secondary':'primary'}`}>
          {working?'Đang xử lý…':result?'Đóng':reject?'Xác nhận trả lại':'Xác nhận duyệt'}
        </button>
      </footer>
    </section>
  </div>,document.body);
}
