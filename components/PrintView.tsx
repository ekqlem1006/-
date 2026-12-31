'use client';

import { useApp } from './AppContext';
import { sermonBodyHtml } from '@/lib/export';
import type { Sermon } from '@/lib/types';

// 인쇄할 때만 보이는 원고. 브라우저 인쇄 창에서 'PDF로 저장'을 고르면 PDF가 된다.
export function PrintView({ sermon }: { sermon: Sermon }) {
  const app = useApp();
  return <div className="print-only sermon-print" dangerouslySetInnerHTML={{ __html: sermonBodyHtml(sermon, app.catName(sermon.category)) }} />;
}
