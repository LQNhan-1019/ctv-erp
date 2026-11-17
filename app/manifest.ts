import type { MetadataRoute } from 'next';

const apiBase=(process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || 'http://localhost:8080').replace(/\/+$/,'');
export const dynamic='force-static';

export default function manifest():MetadataRoute.Manifest {
  return {
    id:'/',
    name:'CTV ERP — Điều hành phân phối',
    short_name:'CTV ERP',
    description:'Hệ thống quản trị và phê duyệt công việc CTV.',
    start_url:'/home/',
    scope:'/',
    display:'standalone',
    background_color:'#f4f5f8',
    theme_color:'#0a264f',
    lang:'vi',
    icons:[
      {src:`${apiBase}/api/app/branding/icon/192`,sizes:'192x192',type:'image/png'},
      {src:`${apiBase}/api/app/branding/icon/512`,sizes:'512x512',type:'image/png'},
    ],
  };
}
