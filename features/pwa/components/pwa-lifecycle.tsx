'use client';

import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getAppBranding } from '../api/app-branding-api';

const buildId=process.env.NEXT_PUBLIC_APP_BUILD_ID;

export default function PwaLifecycle() {
  const [updateAvailable,setUpdateAvailable]=useState(false);

  useEffect(()=>{
    if(process.env.NODE_ENV!=='production') return;
    if('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/erp-push-sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>undefined);
    }
    async function check() {
      try {
        if(buildId) {
          const response=await fetch(`/app-version.json?t=${Date.now()}`,{cache:'no-store'});
          if(response.ok) {
            const value=await response.json() as {version:string};
            if(value.version && value.version!==buildId) setUpdateAvailable(true);
          }
        }
        const brand=await getAppBranding();
        const manifest=document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
        if(manifest && !manifest.href.includes(`icon=${brand.revision}`))
          manifest.href=`/manifest.webmanifest?icon=${brand.revision}`;
      } catch { /* Network may be offline; keep the installed app usable. */ }
    }
    const onVisible=()=>{if(document.visibilityState==='visible') void check();};
    void check();
    const timer=window.setInterval(()=>void check(),10*60*1000);
    document.addEventListener('visibilitychange',onVisible);
    window.addEventListener('erp-app-branding-changed',check);
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('erp-app-branding-changed',check);};
  },[]);

  if(!updateAvailable) return null;
  return <div role="status" className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[80] mx-auto flex max-w-lg flex-wrap items-center gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-[var(--color-ink)] shadow-2xl sm:inset-x-auto sm:right-4">
    <RefreshCw className="h-5 w-5 shrink-0 text-[var(--color-accent)]" aria-hidden="true"/>
    <p className="min-w-0 flex-1 text-sm font-medium">CTV ERP có bản cập nhật mới.</p>
    <button type="button" className="nova-button primary min-h-11" onClick={()=>window.location.reload()}>Cập nhật</button>
    <button type="button" className="flex h-11 w-11 items-center justify-center rounded-xl hover:bg-[var(--color-surface-muted)]" aria-label="Để sau" onClick={()=>setUpdateAvailable(false)}><X size={18}/></button>
  </div>;
}
