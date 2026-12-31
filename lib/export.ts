import { ensureHtml, escapeHtml, sanitizeHtml } from './content';
import { sermonDate, shortDate } from './dates';
import type { Sermon } from './types';

export const DOC_CSS = `
body{font-family:"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;line-height:1.8;color:#1c1917;font-size:12pt}
h1{font-size:20pt;margin:0 0 4pt} .meta{color:#57534e;font-size:10pt;margin-bottom:16pt}
h3{font-size:13pt;color:#7c2d12;margin:14pt 0 4pt}
table{border-collapse:collapse;width:100%;margin:6pt 0} td,th{border:1px solid #a8a29e;padding:4pt 8pt;vertical-align:top}
mark{padding:0 2pt;font-weight:bold;color:#171717} .hl-yellow{background:#fde047} .hl-green{background:#6ee7b7} .hl-pink{background:#f9a8d4}
`;

export function sermonBodyHtml(s: Sermon, categoryName: string): string {
  const d = sermonDate(s);
  const meta = [d ? shortDate(d, '') : '', s.scripture, categoryName].filter(Boolean).map(escapeHtml).join(' · ');
  return `<h1>${escapeHtml(s.title || '제목 없음')}</h1><div class="meta">${meta}</div>${sanitizeHtml(ensureHtml(s.content))}`;
}

function safeFileName(s: string): string {
  return (s || '설교').replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
}

// Word에서 열리는 .doc (HTML 기반). 별도 라이브러리 없이 만든다.
export function downloadWord(s: Sermon, categoryName: string) {
  const html =
    `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">` +
    `<head><meta charset="utf-8"><style>${DOC_CSS}</style></head><body>${sermonBodyHtml(s, categoryName)}</body></html>`;
  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeFileName(s.title)}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
