import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root=process.cwd();
const workerSrc=resolve(root,'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs');
if(existsSync(workerSrc)) {
  copyFileSync(workerSrc,resolve(root,'public/pdf.worker.min.mjs'));
}
const apiBase=process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || '';
if(process.env.CF_PAGES && (!apiBase || /localhost|127\.0\.0\.1/.test(apiBase))) {
  throw new Error('Cloudflare Pages cần NEXT_PUBLIC_API_BASE_URL trỏ đến backend HTTPS công khai.');
}
const source=(process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || 'local').slice(0,12);
const version=`${source}-${Date.now().toString(36)}`;
writeFileSync(resolve(root,'public/app-version.json'),JSON.stringify({version})+'\n');
const next=resolve(root,'node_modules/next/dist/bin/next');
const result=spawnSync(process.execPath,[next,'build'],{
  cwd:root,stdio:'inherit',env:{...process.env,NEXT_PUBLIC_APP_BUILD_ID:version},
});
process.exit(result.status??1);
