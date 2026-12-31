// contentEditable 편집 도우미 (형광펜, 지우개, 표). 기존 앱의 동작을 그대로 옮겼다.

export function findTextNodeAndOffset(root: Node, targetOffset: number): { node: Node; offset: number } | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let consumed = 0;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const len = node.textContent?.length ?? 0;
    if (consumed + len >= targetOffset) return { node, offset: targetOffset - consumed };
    consumed += len;
  }
  return null;
}

function unwrap(el: Element) {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  parent.removeChild(el);
}

const BLOCK_TAGS = new Set([
  'DIV', 'P', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'TABLE', 'TBODY', 'THEAD', 'TR', 'TD', 'TH',
]);

// <mark>은 인라인이라 블록을 감쌀 수 없다. 블록 경계는 두고 그 안의 인라인 내용만 감싼다.
function wrapInlineRuns(parent: Node, className: string) {
  let current: HTMLElement | null = null;
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === 1 && BLOCK_TAGS.has((child as Element).tagName)) {
      current = null;
      wrapInlineRuns(child, className);
    } else {
      if (!current) {
        current = document.createElement('mark');
        current.className = className;
        parent.insertBefore(current, child);
      }
      current.appendChild(child);
    }
  }
}

export function resolveRange(editable: HTMLElement, saved: Range | null): Range | null {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
    const live = sel.getRangeAt(0);
    if (editable.contains(live.commonAncestorContainer)) return live;
  }
  if (saved && editable.contains(saved.commonAncestorContainer)) return saved;
  return null;
}

export const HL_CLASS = { yellow: 'hl-yellow', green: 'hl-green', pink: 'hl-pink' } as const;

// 모바일 사파리에서 글자가 사라지지 않도록 insertHTML로 선택 영역을 교체한다
export function applyHighlight(editable: HTMLElement, range: Range, cls: string) {
  editable.focus();
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  const tmp = document.createElement('div');
  tmp.appendChild(range.cloneContents());
  wrapInlineRuns(tmp, cls);
  document.execCommand('insertHTML', false, tmp.innerHTML);
}

// 드래그한 범위 안의 형광펜, 또는 커서가 닿은 형광펜 하나를 푼다. 푼 것이 없으면 false
export function removeHighlight(editable: HTMLElement, range: Range | null): boolean {
  if (range) {
    const marks = Array.from(editable.querySelectorAll('mark:not(.hl-search)')).filter((m) => range.intersectsNode(m));
    marks.forEach(unwrap);
    return marks.length > 0;
  }
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  let node: Node | null = sel.getRangeAt(0).startContainer;
  while (node && node !== editable) {
    if (node.nodeType === 1 && (node as Element).tagName === 'MARK') {
      unwrap(node as Element);
      return true;
    }
    node = node.parentNode;
  }
  return false;
}

export function tableHtml(rows: number, cols: number): string {
  let html = '<table class="sermon-table"><tbody>';
  for (let r = 0; r < rows; r++) html += '<tr>' + '<td><br></td>'.repeat(cols) + '</tr>';
  return html + '</tbody></table><div><br></div>';
}

// 커서가 있는 줄을 대지(h3)로 바꾸거나 되돌린다
export function toggleHeading(editable: HTMLElement) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !editable.contains(sel.getRangeAt(0).commonAncestorContainer)) {
    editable.focus();
    return false;
  }
  const node = sel.getRangeAt(0).startContainer;
  const el = (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest('h3');
  document.execCommand('formatBlock', false, el && editable.contains(el) ? 'div' : 'h3');
  return true;
}
