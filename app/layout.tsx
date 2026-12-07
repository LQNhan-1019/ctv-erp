import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { themeInitScript } from '@/components/theme-provider';
import './globals.css';
import './nova-admin.css';
import Providers from './providers';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin', 'vietnamese'],
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  variable: '--font-jakarta',
  subsets: ['latin', 'vietnamese'],
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  variable: '--font-mono',
  subsets: ['latin', 'vietnamese'],
  display: 'swap',
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
const apiBase=(process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || 'http://localhost:8080').replace(/\/+$/,'');

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: 'CTV ERP — Điều hành phân phối',
    template: '%s · CTV ERP',
  },
  description: 'Hệ thống ERP cho doanh nghiệp thương nhân phân phối.',
  applicationName:'CTV ERP',
  appleWebApp:{capable:true,title:'CTV ERP',statusBarStyle:'default'},
  icons:{apple:[{url:`${apiBase}/api/app/branding/icon/192`,sizes:'192x192',type:'image/png'}]},
  openGraph: {
    title: 'CTV ERP — Điều hành phân phối',
    description: 'Điều hành phân phối, rõ từng nhịp vận hành.',
    images: [{ url: '/og.png', width: 1731, height: 909, alt: 'CTV ERP' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CTV ERP — Điều hành phân phối',
    description: 'Điều hành phân phối, rõ từng nhịp vận hành.',
    images: ['/og.png'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5f5f7' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /></head>
      <body className="antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
