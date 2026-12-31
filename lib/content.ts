// 원고 본문 형식 헬퍼. 옛 설교는 평문 + ==형광펜== 표시, 이후 설교는 HTML이다.
// 읽을 때 평문이면 HTML로 바꿔 보여주고, 저장은 편집할 때만 HTML로 된다.

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function isHtml(str: string): boolean {
  return /<[a-z][\s\S]*>/i.test(str);
}

// ==글자== 노랑, ==y:글자== 노랑, ==g:글자== 초록, ==p:글자== 분홍
export function legacyMarksToHtml(text: string): string {
  const withMarks = escapeHtml(text).replace(
    /==(?:([ygp]):)?([\s\S]*?)==/g,
    (_m, code: string | undefined, inner: string) => {
      const cls = code === 'g' ? 'hl-green' : code === 'p' ? 'hl-pink' : 'hl-yellow';
      return `<mark class="${cls}">${inner}</mark>`;
    }
  );
  return withMarks.replace(/\r?\n/g, '<br>');
}

export function ensureHtml(raw: string): string {
  if (!raw) return '';
  return isHtml(raw) ? raw : legacyMarksToHtml(raw);
}

// 태그를 걷어낸 평문. 오프셋이 contentEditable 텍스트 노드 순회와 1:1로 맞아야 해서
// 치환만 하고 아무 것도 끼워 넣지 않는다.
export function toPlainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

// 줄 단위 평문(검색 스니펫, 내보내기 미리보기용)
export function toLines(html: string): string {
  return toPlainText(
    ensureHtml(html).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|h[1-6]|li|tr)>/gi, '\n')
  );
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 태그 안쪽은 건드리지 않고 텍스트 구간에만 검색어 표시를 넣는다
export function highlightHtml(html: string, query: string): string {
  const q = query.trim();
  if (!q) return html;
  const regex = new RegExp(escapeRegExp(q), 'gi');
  return html.replace(/(<[^>]+>)|([^<]+)/g, (_w, tag: string, text: string) =>
    tag ? tag : text.replace(regex, (m) => `<mark class="hl-search">${m}</mark>`)
  );
}

// 저장된 HTML에서 스크립트·이벤트 속성을 걷어낸다 (보기 화면에 그대로 넣기 전에)
export function sanitizeHtml(html: string): string {
  return html
    .replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|iframe|object|embed)[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"');
}

export function snippet(text: string, query: string, before = 18, after = 45): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const q = query.trim().toLowerCase();
  if (!q) return flat.slice(0, 80);
  const idx = flat.toLowerCase().indexOf(q);
  if (idx === -1) return flat.slice(0, 80);
  const start = Math.max(0, idx - before);
  const end = Math.min(flat.length, idx + q.length + after);
  return (start > 0 ? '…' : '') + flat.slice(start, end) + (end < flat.length ? '…' : '');
}
