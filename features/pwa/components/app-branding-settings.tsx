'use client';

import Image from 'next/image';
import { ImageUp, RotateCcw, Smartphone } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/features/auth/context/auth-context';
import { appDialog } from '@/lib/ui/app-dialog';
import { getAppBranding, iconUrl, resetAppIcon, uploadAppIcon, type AppBranding } from '../api/app-branding-api';

export default function AppBrandingSettings({canManage}:{canManage:boolean}) {
  const {request}=useAuth();
  const input=useRef<HTMLInputElement>(null);
  const [branding,setBranding]=useState<AppBranding|null>(null);
  const [working,setWorking]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  useEffect(()=>{void getAppBranding().then(setBranding).catch(cause=>setError(cause instanceof Error?cause.message:'Không tải được icon ứng dụng.'));},[]);

  function updated(value:AppBranding,message:string) {
    setBranding(value);setNotice(message);window.dispatchEvent(new Event('erp-app-branding-changed'));
  }

  async function upload(file:File) {
    setWorking(true);setError('');setNotice('');
    try {updated(await uploadAppIcon(request,file),'Đã cập nhật icon ứng dụng trên máy chủ.');}
    catch(cause) {setError(cause instanceof Error?cause.message:'Không thể tải icon lên.');}
    finally {setWorking(false);if(input.current)input.current.value='';}
  }

  async function reset() {
    if(!await appDialog.confirm('Khôi phục icon CTV ERP mặc định?',{title:'Khôi phục icon'}))return;
    setWorking(true);setError('');setNotice('');
    try {updated(await resetAppIcon(request),'Đã khôi phục icon mặc định.');}
    catch(cause) {setError(cause instanceof Error?cause.message:'Không thể khôi phục icon.');}
    finally {setWorking(false);}
  }

  return <section className="mt-5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-[var(--color-ink)] shadow-sm sm:p-6" aria-labelledby="app-branding-title">
    <div className="flex flex-wrap items-start gap-4 sm:gap-6">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-muted)] sm:h-24 sm:w-24">
        {branding?<Image unoptimized src={iconUrl(branding.icon192Url)} width={96} height={96} alt="Icon CTV ERP hiện tại" className="h-full w-full object-cover"/>:<Smartphone className="h-8 w-8 text-[var(--color-ink-soft)]"/>}
      </div>
      <div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-widest text-[var(--color-accent)]">ỨNG DỤNG TRÊN ĐIỆN THOẠI</p>
        <h2 id="app-branding-title" className="mt-1 text-lg font-bold">Icon CTV ERP</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--color-ink-soft)]">Người dùng có thể cài ERP lên màn hình chính Android hoặc iPhone. Ảnh mới dùng cho lần cài tiếp theo; icon đã cài có thể cần cài lại tùy thiết bị.</p>
        <p className="mt-1 text-sm text-[var(--color-ink-soft)]">Chọn PNG/JPEG vuông, 512–2048 px, tối đa 2 MB. Hệ thống tự tạo bản 192 và 512 px.</p>
        {canManage && <div className="mt-4 flex flex-wrap gap-2">
          <input ref={input} type="file" accept="image/png,image/jpeg" className="sr-only" id="app-branding-file" disabled={working} onChange={event=>{const file=event.target.files?.[0];if(file)void upload(file);}}/>
          <label htmlFor="app-branding-file" className={`nova-button primary min-h-11 cursor-pointer justify-center ${working?'pointer-events-none opacity-60':''}`}><ImageUp size={17}/>{working?'Đang lưu…':'Tải icon mới'}</label>
          <button type="button" className="nova-button secondary min-h-11" disabled={working} onClick={()=>void reset()}><RotateCcw size={17}/>Mặc định</button>
        </div>}
        {error && <p role="alert" className="mt-3 text-sm text-[var(--color-danger)]">{error}</p>}
        {notice && <p role="status" className="mt-3 text-sm text-[var(--color-success)]">{notice}</p>}
      </div>
    </div>
  </section>;
}
