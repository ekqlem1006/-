// 대지(소제목). 새 원고는 <h3>로 저장하고, 옛 원고의 "1. 도입" 같은 줄은 화면에서만
// 대지로 인식한다(저장 데이터는 바꾸지 않음).

const NUMBERED = /^\s*(?:\d{1,2}|[①-⑳]|[IVX]{1,4}|[가나다라마바사])\s*[.)]\s*\S/;
const WORDS = /^\s*(서론|본론|결론|도입|적용|마무리|나눔)\s*[:.]?\s*$/;

export function isOutlineLine(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 40) return false;
  return NUMBERED.test(t) || WORDS.test(t);
}

const BLOCK = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'TABLE']);
const SKIP = new Set(['TABLE', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

function processContainer(el: Element) {
  let run: Node[] = [];
  const flush = (brAfter: Node | null) => {
    if (run.length && isOutlineLine(run.map((n) => n.textContent ?? '').join(''))) {
      const h = el.ownerDocument.createElement('h3');
      h.className = 'outline-auto';
      el.insertBefore(h, run[0]);
      run.forEach((n) => h.appendChild(n));
      brAfter?.parentNode?.removeChild(brAfter);
    }
    run = [];
  };
  for (const c of Array.from(el.childNodes)) {
    if (c.nodeName === 'BR') flush(c);
    else if (c.nodeType === 1 && BLOCK.has(c.nodeName)) {
      flush(null);
      if (!SKIP.has(c.nodeName)) processContainer(c as Element);
    } else run.push(c);
  }
  flush(null);
}

// 보기 화면용: 옛 대지 줄을 <h3 class="outline-auto">로 감싼 HTML (브라우저 전용)
export function markOutlineHtml(html: string): string {
  const root = document.createElement('div');
  root.innerHTML = html;
  processContainer(root);
  return root.innerHTML;
}

export function outlineTitles(html: string): string[] {
  const root = document.createElement('div');
  root.innerHTML = markOutlineHtml(html);
  return Array.from(root.querySelectorAll('h3'))
    .map((h) => (h.textContent ?? '').trim())
    .filter(Boolean);
}

// 편집창 안에서 n번째 대지 위치를 찾는다 (편집창 DOM은 바꾸지 않는다)
export function findHeadingNode(editor: HTMLElement, title: string, occurrence: number): Node | null {
  const key = title.slice(0, 20);
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let seen = 0;
  let last: Node | null = null;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const anchor: Node = node.parentElement?.closest('h3') ?? node;
    if (anchor === last) continue; // 같은 h3 안의 나머지 텍스트
    last = anchor;
    if ((anchor.textContent ?? '').trim().startsWith(key)) {
      if (seen === occurrence) return anchor;
      seen++;
    }
  }
  return null;
}
