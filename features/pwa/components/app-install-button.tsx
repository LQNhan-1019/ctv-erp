'use client';

import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { appDialog } from '@/lib/ui/app-dialog';

type InstallEvent=Event & { prompt:()=>Promise<void>; userChoice:Promise<{outcome:'accepted'|'dismissed'}> };

export default function AppInstallButton({compact=false}:{compact?:boolean}) {
  const [installEvent,setInstallEvent]=useState<InstallEvent|null>(null);
  const [installed,setInstalled]=useState(false);

  useEffect(()=>{
    const standalone=window.matchMedia('(display-mode: standalone)');
    const check=()=>setInstalled(standalone.matches || Boolean((navigator as Navigator & {standalone?:boolean}).standalone));
    const onPrompt=(event:Event)=>{event.preventDefault();setInstallEvent(event as InstallEvent);};
    const onInstalled=()=>{setInstalled(true);setInstallEvent(null);};
    check();standalone.addEventListener('change',check);
    window.addEventListener('beforeinstallprompt',onPrompt);
    window.addEventListener('appinstalled',onInstalled);
    return ()=>{standalone.removeEventListener('change',check);window.removeEventListener('beforeinstallprompt',onPrompt);window.removeEventListener('appinstalled',onInstalled);};
  },[]);

  if(installed) return null;
  async function install() {
    if(installEvent) {
      await installEvent.prompt();
      const choice=await installEvent.userChoice;
      setInstallEvent(null);
      if(choice.outcome==='accepted') setInstalled(true);
      return;
    }
    const ios=/iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform==='MacIntel' && navigator.maxTouchPoints>1;
    await appDialog.alert(ios
      ? 'Mở ERP bằng Safari, chạm nút Chia sẻ rồi chọn “Thêm vào Màn hình chính”. Sau đó mở bằng biểu tượng CTV ERP trên màn hình chính.'
      : 'Mở ERP bằng Chrome hoặc trình duyệt hỗ trợ, vào menu ⋮ rồi chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính”.',
      {title:'Cài CTV ERP trên thiết bị'});
  }
  return <button type="button" onClick={()=>void install()} title="Cài CTV ERP lên màn hình chính"
    aria-label="Cài CTV ERP lên màn hình chính"
    className={compact?'nova-theme-toggle':'nova-button secondary min-h-11 justify-center'}>
    <Download aria-hidden="true" size={compact?18:17}/>{!compact && <span>Cài ứng dụng</span>}
  </button>;
}
