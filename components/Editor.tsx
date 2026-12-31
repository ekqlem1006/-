'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from './AppContext';
import { goBack, SyncBadge } from './App';
import { useUI } from './Dialogs';
import { Icon } from './Icon';
import { VersionsSheet } from './VersionsSheet';
import {
  applyHighlight,
  findTextNodeAndOffset,
  HL_CLASS,
  removeHighlight,
  resolveRange,
  tableHtml,
  toggleHeading,
} from './editing';
import { ensureHtml, highlightHtml, sanitizeHtml, toPlainText } from '@/lib/content';
import { buildPatch, EDITABLE_FIELDS, mergeRemote, shouldKeepBeforeAdopt, type EditableField } from '@/lib/conflict';
import { normalizeDate } from '@/lib/dates';
import { downloadWord } from '@/lib/export';
import { findHeadingNode, markOutlineHtml, outlineTitles } from '@/lib/outline';
import { parseScripture } from '@/lib/scripture';
import { STATUS_LABEL, type Sermon, type SermonPatch, type SermonStatus, type Version } from '@/lib/types';

type Meta = Pick<Sermon, 'title' | 'scripture' | 'category'> & {
  preachAt: string;
  recordDate: string;
  status: SermonStatus | '';
  tags: string[];
};

const metaOf = (s: Sermon): Meta => ({
  title: s.title,
  scripture: s.scripture,
  category: s.category,
  preachAt: s.preachAt ?? '',
  recordDate: s.recordDate ?? '',
  status: s.status ?? '',
  tags: s.tags ?? [],
});

const SAVE_DELAY = 700;
const VERSION_EVERY_MS = 15 * 60 * 1000;

export function Editor({ sermon }: { sermon: Sermon }) {
  const app = useApp();
  const ui = useUI();
  const id = sermon.id;

  const [meta, setMeta] = useState<Meta>(() => metaOf(sermon));
  const metaRef = useRef(meta);
  const [content, setContent] = useState(sermon.content);
  const contentRef = useRef(sermon.content);
  const baseRef = useRef<Sermon>(sermon);
  const dirtyRef = useRef(new Set<EditableField>());
  const ownStamps = useRef(new Set<string>());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVersionAt = useRef(0);
  const [conflict, setConflict] = useState<Sermon | null>(null);
  const conflictRef = useRef<Sermon | null>(null);

  const editableRef = useRef<HTMLDivElement | null>(null);
  const savedRange = useRef<Range | null>(null);
  const undoStack = useRef<{ past: string[]; future: string[] }>({ past: [], future: [] });
  const [histCount, setHistCount] = useState({ past: 0, future: 0 });
  const typingBatch = useRef(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [viewMode, setViewMode] = useState<'edit' | 'preview' | 'split'>('edit');
  const [metaOpen, setMetaOpen] = useState(() => !sermon.title && !sermon.content);
  const [findOpen, setFindOpen] = useState(false);
  const [findQ, setFindQ] = useState('');
  const [matchIdx, setMatchIdx] = useState(0);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [tagInput, setTagInput] = useState('');

  // ── 저장 ──────────────────────────────────────────────
  const valueOf = (f: EditableField): unknown => (f === 'content' ? contentRef.current : metaRef.current[f]);

  const addVersion = useCallback(
    (s: Pick<Sermon, 'title' | 'scripture' | 'content'>, reason: Version['reason']) => {
      if (!s.content.trim() && !s.title.trim()) return;
      void app.repo.addVersion(id, {
        title: s.title,
        scripture: s.scripture,
        content: s.content,
        savedAt: new Date().toISOString(),
        reason,
      });
    },
    [app.repo, id]
  );

  const saveNow = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const dirty = dirtyRef.current;
    if (conflictRef.current || dirty.size === 0) return;
    const patch = buildPatch(dirty, valueOf, parseScripture);
    // 편집을 시작할 때와 그 뒤 15분마다, 고치기 전 상태를 버전 기록에 남긴다
    if ((dirty.has('content') || dirty.has('title')) && Date.now() - lastVersionAt.current > VERSION_EVERY_MS) {
      addVersion(baseRef.current, 'auto');
      lastVersionAt.current = Date.now();
    }
    const stamp = new Date().toISOString();
    ownStamps.current.add(stamp);
    void app.repo.updateSermon(id, patch as SermonPatch, stamp);
    baseRef.current = { ...baseRef.current, ...(patch as Partial<Sermon>), updatedAt: stamp };
    for (const [k, v] of Object.entries(patch)) if (v === null) delete (baseRef.current as unknown as Record<string, unknown>)[k];
    dirty.clear();
  }, [addVersion, app.repo, id]);

  const markDirty = useCallback(
    (f: EditableField) => {
      dirtyRef.current.add(f);
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(saveNow, SAVE_DELAY);
    },
    [saveNow]
  );

  const setField = <K extends keyof Meta>(f: K, v: Meta[K]) => {
    metaRef.current = { ...metaRef.current, [f]: v };
    setMeta(metaRef.current);
    markDirty(f as EditableField);
  };

  // 화면을 떠나거나 앱이 가려질 때 바로 저장
  useEffect(() => {
    const flush = () => saveNow();
    const onVis = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [saveNow]);

  const setEditorHtml = (html: string) => {
    if (editableRef.current) editableRef.current.innerHTML = ensureHtml(html);
  };

  // ── 다른 기기(또는 이 기기의 다른 화면)에서 바뀐 내용 반영 ──────────────
  useEffect(() => {
    const remote = sermon;
    const base = baseRef.current;
    if (remote.updatedAt === base.updatedAt || ownStamps.current.has(remote.updatedAt)) return;
    const baseView = { ...metaOf(base), content: base.content };
    const remoteView = { ...metaOf(remote), content: remote.content };
    const { conflicts, adopt } = mergeRemote(baseView, remoteView, dirtyRef.current);
    if (conflicts.length) {
      conflictRef.current = remote;
      setConflict(remote);
      return;
    }
    if (adopt.includes('content')) {
      // 이 화면에서 저장한 적이 있을 때만 (그냥 열어 둔 글에는 쓰지 않는다)
      if (ownStamps.current.size > 0 && shouldKeepBeforeAdopt(baseView, remoteView)) addVersion(base, 'before-remote');
      contentRef.current = remote.content;
      setContent(remote.content);
      setEditorHtml(remote.content);
    }
    const nextMeta = { ...metaRef.current };
    for (const f of adopt) if (f !== 'content') (nextMeta as Record<string, unknown>)[f] = remoteView[f];
    metaRef.current = nextMeta;
    setMeta(nextMeta);
    baseRef.current = remote;
  }, [sermon, addVersion]);

  const resolveConflict = (keep: 'mine' | 'theirs') => {
    const remote = conflictRef.current;
    if (!remote) return;
    const mine = { title: metaRef.current.title, scripture: metaRef.current.scripture, content: contentRef.current };
    conflictRef.current = null;
    setConflict(null);
    baseRef.current = remote;
    if (keep === 'theirs') {
      addVersion(mine, 'conflict');
      dirtyRef.current.clear();
      metaRef.current = metaOf(remote);
      setMeta(metaRef.current);
      contentRef.current = remote.content;
      setContent(remote.content);
      setEditorHtml(remote.content);
      ui.toast('다른 기기의 내용으로 바꿨습니다. 내 내용은 버전 기록에 있습니다.');
    } else {
      addVersion(remote, 'conflict');
      // 내가 고치지 않은 필드는 다른 기기 값을 받는다
      const next = { ...metaRef.current };
      const remoteMeta = metaOf(remote);
      for (const f of EDITABLE_FIELDS) {
        if (f !== 'content' && !dirtyRef.current.has(f)) (next as Record<string, unknown>)[f] = remoteMeta[f as keyof Meta];
      }
      metaRef.current = next;
      setMeta(next);
      saveNow();
      ui.toast('내 내용으로 저장했습니다. 다른 기기의 내용은 버전 기록에 있습니다.');
    }
  };

  // ── 본문 편집 ─────────────────────────────────────────
  useEffect(() => {
    setEditorHtml(contentRef.current);
  }, [viewMode]);

  useEffect(() => {
    try {
      document.execCommand('defaultParagraphSeparator', false, 'br');
    } catch {}
    const onSel = () => {
      const sel = window.getSelection();
      const ed = editableRef.current;
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed || !ed) return;
      const r = sel.getRangeAt(0);
      if (ed.contains(r.commonAncestorContainer)) savedRange.current = r.cloneRange();
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, []);

  const pushHistory = (html: string) => {
    undoStack.current.past.push(html);
    if (undoStack.current.past.length > 60) undoStack.current.past.shift();
    undoStack.current.future = [];
    setHistCount({ past: undoStack.current.past.length, future: 0 });
  };

  const onInput = () => {
    const html = editableRef.current?.innerHTML ?? '';
    if (!typingBatch.current) {
      pushHistory(contentRef.current);
      typingBatch.current = true;
    }
    if (typingTimer.current) clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => (typingBatch.current = false), 800);
    contentRef.current = html;
    setContent(html);
    markDirty('content');
  };

  // 표 삽입·형광펜처럼 DOM을 직접 바꾼 뒤
  const commitDom = () => {
    const html = editableRef.current?.innerHTML ?? '';
    contentRef.current = html;
    setContent(html);
    markDirty('content');
  };

  const step = (dir: 'undo' | 'redo') => {
    const h = undoStack.current;
    const from = dir === 'undo' ? h.past : h.future;
    if (!from.length) return;
    const target = from.pop()!;
    (dir === 'undo' ? h.future : h.past).push(contentRef.current);
    setHistCount({ past: h.past.length, future: h.future.length });
    typingBatch.current = false;
    setEditorHtml(target);
    contentRef.current = target;
    setContent(target);
    markDirty('content');
  };

  const highlight = (color: keyof typeof HL_CLASS) => {
    const ed = editableRef.current;
    if (!ed) return;
    const range = resolveRange(ed, savedRange.current);
    if (!range || !range.toString().trim()) return ui.toast('형광펜을 칠할 문장을 먼저 선택해 주세요.');
    pushHistory(ed.innerHTML);
    applyHighlight(ed, range, HL_CLASS[color]);
    savedRange.current = null;
    commitDom();
  };

  const erase = () => {
    const ed = editableRef.current;
    if (!ed) return;
    const before = ed.innerHTML;
    if (!removeHighlight(ed, resolveRange(ed, savedRange.current))) {
      return ui.toast('지울 형광펜 글자를 선택하거나 그 안에 커서를 놓아 주세요.');
    }
    pushHistory(before);
    savedRange.current = null;
    window.getSelection()?.removeAllRanges();
    commitDom();
  };

  const insertTable = async () => {
    const ed = editableRef.current;
    if (!ed) return;
    const sel = window.getSelection();
    const range = sel && sel.rangeCount > 0 && ed.contains(sel.getRangeAt(0).commonAncestorContainer) ? sel.getRangeAt(0).cloneRange() : null;
    const v = await ui.prompt({ title: '표 넣기', message: '행과 열 수 (예: 3x3)', value: '3x3' });
    if (!v) return;
    const [r, c] = v.split(/[^0-9]+/).map((n) => parseInt(n, 10));
    const rows = Math.min(30, Math.max(1, r || 3));
    const cols = Math.min(10, Math.max(1, c || 3));
    pushHistory(ed.innerHTML);
    ed.focus();
    if (range) {
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      document.execCommand('insertHTML', false, tableHtml(rows, cols));
    } else ed.insertAdjacentHTML('beforeend', tableHtml(rows, cols));
    commitDom();
  };

  const heading = () => {
    const ed = editableRef.current;
    if (!ed) return;
    const before = ed.innerHTML;
    if (!toggleHeading(ed)) return ui.toast('대지로 만들 줄에 커서를 놓아 주세요.');
    pushHistory(before);
    commitDom();
  };

  // ── 대지 목차 ───────────────────────────────────────
  const outline = useMemo(() => (typeof document === 'undefined' ? [] : outlineTitles(ensureHtml(content))), [content]);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const jumpTo = (i: number) => {
    if (viewMode === 'preview') {
      previewRef.current?.querySelectorAll('h3')[i]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const ed = editableRef.current;
    if (!ed) return;
    const title = outline[i];
    const occurrence = outline.slice(0, i).filter((t) => t === title).length;
    const node = findHeadingNode(ed, title, occurrence);
    const el = node && (node.nodeType === 1 ? (node as Element) : node.parentElement);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ── 본문 안 찾기 ─────────────────────────────────────
  const matches = useMemo(() => {
    const q = findQ.trim().toLowerCase();
    if (!q) return [] as number[];
    const plain = toPlainText(ensureHtml(content)).toLowerCase();
    const out: number[] = [];
    for (let i = plain.indexOf(q); i !== -1; i = plain.indexOf(q, i + q.length)) out.push(i);
    return out;
  }, [content, findQ]);

  const jumpMatch = (dir: 1 | -1) => {
    const ed = editableRef.current;
    if (!matches.length || !ed) return;
    const next = (matchIdx + dir + matches.length) % matches.length;
    setMatchIdx(next);
    const start = findTextNodeAndOffset(ed, matches[next]);
    const end = findTextNodeAndOffset(ed, matches[next] + findQ.trim().length);
    if (!start || !end) return;
    const r = document.createRange();
    r.setStart(start.node, start.offset);
    r.setEnd(end.node, end.offset);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
    (start.node.parentElement as HTMLElement | null)?.scrollIntoView({ block: 'center' });
  };

  // ── 메뉴 ─────────────────────────────────────────────
  const current = (): Sermon => ({ ...sermon, ...metaRef.current, status: metaRef.current.status || undefined, preachAt: metaRef.current.preachAt || undefined, recordDate: metaRef.current.recordDate || undefined, content: contentRef.current });

  const openMenu = async () => {
    const choice = await ui.choose({
      title: meta.title || '제목 없음',
      options: [
        { value: 'versions', label: '버전 기록' },
        { value: 'duplicate', label: '복제해서 새로 쓰기' },
        { value: 'print', label: '인쇄 · PDF로 저장' },
        { value: 'word', label: 'Word 파일로 저장' },
        { value: 'trash', label: '휴지통으로 옮기기' },
      ],
    });
    saveNow();
    if (choice === 'versions') setVersionsOpen(true);
    if (choice === 'duplicate') await app.duplicate(current());
    if (choice === 'print') app.print(current());
    if (choice === 'word') downloadWord(current(), app.catName(metaRef.current.category));
    if (choice === 'trash' && (await app.trash([id]))) app.go('/');
  };

  const restoreVersion = (v: Version) => {
    addVersion({ title: metaRef.current.title, scripture: metaRef.current.scripture, content: contentRef.current }, 'before-restore');
    pushHistory(contentRef.current);
    metaRef.current = { ...metaRef.current, title: v.title, scripture: v.scripture };
    setMeta(metaRef.current);
    contentRef.current = v.content;
    setContent(v.content);
    setEditorHtml(v.content);
    dirtyRef.current.add('title');
    dirtyRef.current.add('scripture');
    dirtyRef.current.add('content');
    saveNow();
    setVersionsOpen(false);
    ui.toast('이 버전으로 되돌렸습니다. 되돌리기 전 내용도 버전 기록에 남았습니다.');
  };

  const addTag = () => {
    const t = tagInput.replace(/^#/, '').trim();
    setTagInput('');
    if (!t || meta.tags.includes(t)) return;
    setField('tags', [...meta.tags, t]);
  };

  const ref = parseScripture(meta.scripture);
  // 기록일이 없으면 옛 date 필드를 보여 준다 (고치기 전까지 저장하지 않음)
  const recordValue = meta.recordDate || normalizeDate(sermon.date) || '';
  const previewHtml = useMemo(
    () => (typeof document === 'undefined' ? '' : highlightHtml(sanitizeHtml(markOutlineHtml(ensureHtml(content))), findQ)),
    [content, findQ]
  );
  const metaSummary = [
    meta.preachAt ? `설교 ${meta.preachAt.slice(5).replace('-', '.')}` : recordValue ? `기록 ${recordValue.slice(5).replace('-', '.')}` : '',
    meta.scripture,
    meta.status && STATUS_LABEL[meta.status],
  ]
    .filter(Boolean)
    .join(' · ');

  const tbtn = 'shrink-0 h-9 min-w-9 px-2 rounded-lg flex items-center justify-center gap-1 text-xs font-bold hover:bg-stone-100 disabled:opacity-30';

  return (
    <div className="max-w-6xl mx-auto md:px-6 pb-24">
      {/* 머리줄 */}
      <header className="sticky top-0 z-20 bg-[#fffbf5]/95 backdrop-blur flex items-center gap-1 px-2 md:px-0 py-2">
        <button
          onClick={() => goBack(app.go)}
          className="p-2 rounded-lg hover:bg-stone-100"
          aria-label="뒤로"
        >
          <Icon name="back" size={20} />
        </button>
        <SyncBadge sync={app.sync} />
        <div className="ml-auto flex items-center gap-1">
          <button onClick={() => setFindOpen((v) => !v)} className="p-2 rounded-lg hover:bg-stone-100" aria-label="본문에서 찾기">
            <Icon name="search" size={18} />
          </button>
          <button
            onClick={() => {
              saveNow();
              app.go(`/s/${id}/pulpit`);
            }}
            className="flex items-center gap-1 px-3 py-2 rounded-lg bg-[#7c2d12] text-white text-xs font-bold"
          >
            <Icon name="play" size={12} /> 강단
          </button>
          <button onClick={openMenu} className="p-2 rounded-lg hover:bg-stone-100" aria-label="더 보기">
            <Icon name="more" size={20} />
          </button>
        </div>
      </header>

      {sermon.deletedAt && (
        <div className="mx-3 md:mx-0 mb-2 rounded-xl bg-stone-200 px-3 py-2 text-sm flex items-center gap-2">
          휴지통에 있는 설교입니다.
          <button onClick={() => app.restore([id])} className="ml-auto font-bold underline">
            되살리기
          </button>
        </div>
      )}
      {conflict && (
        <div className="mx-3 md:mx-0 mb-2 rounded-xl bg-amber-100 border border-amber-300 px-3 py-2.5 text-sm" role="alert">
          <b>다른 기기에서 이 설교가 바뀌었습니다.</b> 지금 고치던 내용과 겹쳐서 저장을 멈췄습니다. 어느 쪽을 남길지 골라 주세요.
          고르지 않은 쪽도 버전 기록에 남습니다.
          <div className="mt-2 flex gap-2">
            <button onClick={() => resolveConflict('mine')} className="px-3 py-1.5 rounded-lg bg-stone-900 text-white font-bold text-xs">
              내 내용 남기기
            </button>
            <button onClick={() => resolveConflict('theirs')} className="px-3 py-1.5 rounded-lg bg-white border border-stone-300 font-bold text-xs">
              다른 기기 내용 받기
            </button>
          </div>
        </div>
      )}

      <div className="md:flex md:gap-6">
        <div className="flex-1 min-w-0">
          {/* 제목과 정보 */}
          <div className="px-4 md:px-0">
            <input
              value={meta.title}
              onChange={(e) => setField('title', e.target.value)}
              placeholder="설교 제목"
              className="w-full bg-transparent text-xl md:text-2xl font-extrabold focus:outline-none placeholder:text-stone-300"
            />
            <button onClick={() => setMetaOpen((v) => !v)} className="mt-0.5 flex items-center gap-1 text-xs text-stone-500 max-w-full">
              <span className="truncate">{metaSummary || '설교일 · 기록일 · 본문 구절 · 상태 넣기'}</span>
              <Icon name="down" size={14} className={metaOpen ? 'rotate-180' : ''} />
            </button>
          </div>
          {metaOpen && (
            <div className="mx-4 md:mx-0 mt-2 rounded-2xl bg-white border border-stone-200 p-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-stone-500">설교일</span>
                <input
                  type="date"
                  value={meta.preachAt}
                  onChange={(e) => setField('preachAt', e.target.value)}
                  className="border border-stone-300 rounded-lg px-2 py-1.5 bg-white"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-stone-500">기록일</span>
                <input
                  type="date"
                  value={recordValue}
                  onChange={(e) => setField('recordDate', e.target.value)}
                  className="border border-stone-300 rounded-lg px-2 py-1.5 bg-white"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-stone-500">준비 상태</span>
                <select
                  value={meta.status}
                  onChange={(e) => setField('status', e.target.value as Meta['status'])}
                  className="border border-stone-300 rounded-lg px-2 py-1.5 bg-white"
                >
                  <option value="">없음</option>
                  {Object.entries(STATUS_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 col-span-2">
                <span className="text-xs font-semibold text-stone-500">본문 구절</span>
                <input
                  value={meta.scripture}
                  onChange={(e) => setField('scripture', e.target.value)}
                  placeholder="예: 로마서 8:1-2"
                  className="border border-stone-300 rounded-lg px-2 py-1.5"
                />
                <span className="text-[11px] text-stone-500">
                  {meta.scripture ? (ref ? `성경별 색인: ${ref.book} ${ref.chapter}장` : '성경 구절을 알아보지 못했습니다') : ' '}
                </span>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-stone-500">분류</span>
                <select
                  value={app.categories.some((c) => c.id === meta.category) ? meta.category : ''}
                  onChange={(e) => setField('category', e.target.value)}
                  className="border border-stone-300 rounded-lg px-2 py-1.5 bg-white"
                >
                  {!app.categories.some((c) => c.id === meta.category) && <option value="">미분류</option>}
                  {app.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-col gap-1 col-span-1 md:col-span-3">
                <span className="text-xs font-semibold text-stone-500">태그</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {meta.tags.map((t) => (
                    <span key={t} className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-stone-100 text-xs">
                      #{t}
                      <button onClick={() => setField('tags', meta.tags.filter((x) => x !== t))} aria-label={`${t} 태그 빼기`}>
                        <Icon name="x" size={12} />
                      </button>
                    </span>
                  ))}
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addTag();
                      }
                    }}
                    onBlur={addTag}
                    placeholder="태그 추가"
                    className="flex-1 min-w-20 border-b border-stone-300 px-1 py-0.5 text-sm focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 한 줄 툴바 */}
          <div className="sticky top-[52px] z-10 mt-2 bg-[#fffbf5]/95 backdrop-blur border-y md:border md:rounded-xl border-stone-200">
            <div className="flex items-center gap-0.5 px-1.5 py-1 overflow-x-auto no-scrollbar" onMouseDown={(e) => e.preventDefault()}>
              <button className={tbtn} onClick={() => step('undo')} disabled={!histCount.past} aria-label="되돌리기" title="되돌리기 (Ctrl/Cmd+Z)">
                <Icon name="undo" />
              </button>
              <button className={tbtn} onClick={() => step('redo')} disabled={!histCount.future} aria-label="다시 실행" title="다시 실행">
                <Icon name="redo" />
              </button>
              <span className="w-px h-5 bg-stone-200 mx-1 shrink-0" />
              <button className={tbtn} onClick={heading} disabled={viewMode === 'preview'} title="커서가 있는 줄을 대지(소제목)로">
                <Icon name="heading" /> 대지
              </button>
              {(['yellow', 'green', 'pink'] as const).map((c) => (
                <button key={c} className={tbtn} onClick={() => highlight(c)} disabled={viewMode === 'preview'} aria-label={`${c === 'yellow' ? '노랑' : c === 'green' ? '초록' : '분홍'} 형광펜`}>
                  <span className={`w-5 h-5 rounded-full ${c === 'yellow' ? 'bg-yellow-300' : c === 'green' ? 'bg-emerald-300' : 'bg-pink-300'}`} />
                </button>
              ))}
              <button className={tbtn} onClick={erase} disabled={viewMode === 'preview'} title="형광펜 지우기">
                <Icon name="eraser" /> 지우개
              </button>
              <button className={tbtn} onClick={insertTable} disabled={viewMode === 'preview'} title="표 넣기">
                <Icon name="table" /> 표
              </button>
              <span className="w-px h-5 bg-stone-200 mx-1 shrink-0" />
              <div className="flex shrink-0 bg-stone-100 rounded-lg p-0.5 text-xs font-bold">
                {(
                  [
                    ['edit', '쓰기'],
                    ['split', '나란히'],
                    ['preview', '보기'],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    onClick={() => setViewMode(m)}
                    className={`px-2 py-1 rounded-md ${m === 'split' ? 'hidden lg:block' : ''} ${viewMode === m ? 'bg-white shadow-sm' : 'text-stone-500'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {findOpen && (
              <div className="flex items-center gap-2 px-2 pb-1.5">
                <input
                  autoFocus
                  value={findQ}
                  onChange={(e) => {
                    setFindQ(e.target.value);
                    setMatchIdx(-1);
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && jumpMatch(e.shiftKey ? -1 : 1)}
                  placeholder="이 원고에서 찾기"
                  className="flex-1 min-w-0 border border-stone-300 rounded-lg px-2 py-1 text-base md:text-sm bg-white"
                />
                <span className="text-xs text-stone-500 shrink-0">
                  {matches.length ? `${Math.max(matchIdx, 0) + 1}/${matches.length}` : findQ ? '0개' : ''}
                </span>
                <button className={tbtn} onClick={() => jumpMatch(-1)} aria-label="이전">
                  ▲
                </button>
                <button className={tbtn} onClick={() => jumpMatch(1)} aria-label="다음">
                  ▼
                </button>
              </div>
            )}
            {outline.length > 0 && (
              <div className="lg:hidden flex gap-1.5 overflow-x-auto no-scrollbar px-2 pb-1.5">
                {outline.map((t, i) => (
                  <button key={i} onClick={() => jumpTo(i)} className="shrink-0 max-w-[60vw] truncate px-2.5 py-1 rounded-full border border-orange-200 bg-white text-xs text-[#7c2d12]">
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 원고 */}
          <div className={`mt-2 ${viewMode === 'split' ? 'lg:grid lg:grid-cols-2 lg:gap-4' : ''}`}>
            {viewMode !== 'preview' && (
              <div
                ref={editableRef}
                contentEditable
                suppressContentEditableWarning
                data-placeholder="설교 원고를 쓰세요. 줄에 커서를 놓고 '대지'를 누르면 소제목이 됩니다."
                onInput={onInput}
                onKeyDown={(e) => {
                  const mod = e.metaKey || e.ctrlKey;
                  if (mod && e.key.toLowerCase() === 'z') {
                    e.preventDefault();
                    step(e.shiftKey ? 'redo' : 'undo');
                  } else if (mod && e.key.toLowerCase() === 'y') {
                    e.preventDefault();
                    step('redo');
                  } else if (mod && e.key.toLowerCase() === 's') {
                    e.preventDefault();
                    saveNow();
                  }
                }}
                className="sermon-doc sermon-editor min-h-[60dvh] px-4 md:px-6 py-4 bg-white md:rounded-xl md:border border-stone-200 focus:outline-none text-[17px] leading-[1.85]"
              />
            )}
            {viewMode !== 'edit' && (
              <div
                ref={previewRef}
                className="sermon-doc min-h-[60dvh] px-4 md:px-6 py-4 bg-white md:rounded-xl md:border border-stone-200 text-[17px] leading-[1.85]"
                dangerouslySetInnerHTML={{ __html: previewHtml || '<p class="text-stone-400">아직 원고가 없습니다.</p>' }}
              />
            )}
          </div>
        </div>

        {/* 데스크톱 대지 목차 */}
        {outline.length > 0 && (
          <aside className="hidden lg:block w-52 shrink-0">
            <div className="sticky top-16">
              <h3 className="text-xs font-bold text-stone-500 mb-2">대지 목차</h3>
              <ol className="flex flex-col gap-0.5 text-sm">
                {outline.map((t, i) => (
                  <li key={i}>
                    <button onClick={() => jumpTo(i)} className="text-left w-full px-2 py-1.5 rounded-lg hover:bg-orange-50 text-stone-700">
                      {t}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        )}
      </div>

      {versionsOpen && <VersionsSheet sermonId={id} onClose={() => setVersionsOpen(false)} onRestore={restoreVersion} />}
    </div>
  );
}
