import type { ReactNode } from 'react';
import '@fontsource-variable/inter';
import './globals.css';
export const metadata = { title: 'Aurizna Snooker Lounge' };
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' as const };
export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en" data-theme="dark"><body>{children}</body></html>;
}
