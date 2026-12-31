import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '설교 메모장',
  description: '설교 준비와 강단 원고',
  // 플래너(/planner)는 자기 layout에서 manifest·아이콘을 따로 정한다
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
  appleWebApp: { capable: true, title: '설교 메모장', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  themeColor: '#fffbf5',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // translate="no": 브라우저 자동 번역이 원고를 바꾸지 않게 한다 (이 앱 전용)
    <html lang="ko" translate="no" suppressHydrationWarning className="notranslate">
      <head>
        <meta name="google" content="notranslate" />
      </head>
      <body>{children}</body>
    </html>
  );
}
