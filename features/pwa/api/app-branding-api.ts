import { env } from '@/lib/config/env';
import type { AuthorizedRequest } from '@/types/api';

export type AppBranding = { revision:number; icon192Url:string; icon512Url:string };

export function iconUrl(path:string) {
  return `${env.apiBaseUrl}${path}`;
}

export async function getAppBranding():Promise<AppBranding> {
  const response=await fetch(`${env.apiBaseUrl}/api/app/branding`,{cache:'no-store'});
  if(!response.ok) throw new Error('Không tải được thông tin ứng dụng.');
  return response.json() as Promise<AppBranding>;
}

export function uploadAppIcon(request:AuthorizedRequest,file:File) {
  const body=new FormData();body.append('file',file);
  return request<AppBranding>('/api/app/branding/icon',{method:'POST',body});
}

export function resetAppIcon(request:AuthorizedRequest) {
  return request<AppBranding>('/api/app/branding/icon',{method:'DELETE'});
}
