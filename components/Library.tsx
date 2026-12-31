'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useApp } from './AppContext';
import { useUI } from './Dialogs';
import { Icon } from './Icon';
import { SermonRow } from './SermonRow';
import { legacyMarksToHtml, snippet, toLines } from '@/lib/content';
import { addDays, sermonDate, sermonDateInfo, shortDate, todayKST, weekdayOf } from '@/lib/dates';
import { BOOKS, OLD_TESTAMENT_COUNT, scriptureRefOf } from '@/lib/scripture';
import { byOrder, UNCATEGORIZED, type Sermon } from '@/lib/types';

const TABS = [
  ['books', '성경별'],
  ['calendar', '날짜별'],
  ['categories', '분류별'],
  ['tags', '태그'],
] as const;
type Tab = (typeof TABS)[number][0];

export function Library({ path }: { path: string[] }) {
  const app = useApp();
  const isTrash = path[0] === 'trash';
  const tab: Tab = (TABS.find((t) => t[0] === path[1])?.[0] ?? 'books') as Tab;
  const [q, setQ] = useState('');

  if (isTrash) return <Trash />;

  return (
    <div className="max-w-4xl mx-auto px-4 md:px-8 pt-5 pb-28 md:pb-10">
      <h1 className="text-2xl font-extrabold">서재</h1>
      <div className="mt-3 relative">
        <Icon name="search" className="absolute left-3 top-3 text-stone-400" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="제목, 본문, 구절, 태그 검색"
          className="w-full rounded-xl border border-stone-300 bg-white pl-9 pr-9 py-2.5 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-[#7c2d12]"
        />
        {q && (
          <button onClick={() => setQ('')} className="absolute right-2 top-2 p-1 text-stone-400" aria-label="검색어 지우기">
            <Icon name="x" />
          </button>
        )}
      </div>

      {q.trim() ? (
        <SearchResults q={q.trim()} />
      ) : (
        <>
          <div className="mt-3 flex gap-1.5 overflow-x-auto no-scrollbar">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                onClick={() => app.go(`/library/${id}`)}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-sm font-semibold border ${
                  tab === id ? 'bg-stone-900 text-white border-stone-900' : 'bg-white border-stone-300 text-stone-600'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              onClick={() => app.go('/trash')}
              className="md:hidden shrink-0 px-3.5 py-1.5 rounded-full text-sm font-semibold border bg-white border-stone-300 text-stone-600"
            >
              휴지통
            </button>
          </div>
          <div className="mt-4">
            {tab === 'books' && <BooksTab />}
            {tab === 'calendar' && <CalendarTab />}
            {tab === 'categories' && <CategoriesTab />}
            {tab === 'tags' && <TagsTab />}
          </div>
        </>
      )}
    </div>
  );
}

// 여러 설교를 골라 분류 이동/휴지통으로 보낼 수 있는 목록
function SermonList({
  items,
  empty,
  extra,
  showCategory = true,
}: {
  items: Sermon[];
  empty?: string;
  extra?: (s: Sermon) => ReactNode;
  showCategory?: boolean;
}) {
  const app = useApp();
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setSel((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const done = () => {
    setSelecting(false);
    setSel(new Set());
  };
  if (!items.length) return <p className="text-sm text-stone-500 py-6 text-center">{empty ?? '설교가 없습니다.'}</p>;
  return (
    <div>
      <div className="flex items-center justify-between mb-2 text-xs text-stone-500">
        <span>{items.length}편</span>
        <button onClick={() => (selecting ? done() : setSelecting(true))} className="font-semibold text-[#7c2d12] px-2 py-1">
          {selecting ? '선택 끝내기' : '여러 개 선택'}
        </button>
      </div>
      <div className="flex flex-col gap-2">
        {items.map((s) => (
          <SermonRow
            key={s.id}
            s={s}
            selected={sel.has(s.id)}
            onToggle={selecting ? () => toggle(s.id) : undefined}
            extra={extra?.(s)}
            showCategory={showCategory}
          />
        ))}
      </div>
      {selecting && (
        <div className="fixed z-40 inset-x-0 bottom-0 md:bottom-4 md:left-auto md:right-6 md:inset-x-auto bg-stone-900 text-white md:rounded-2xl px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3 flex items-center gap-2 shadow-xl">
          <span className="text-sm font-bold mr-auto md:mr-3">{sel.size}개 선택</span>
          <button
            onClick={() => setSel(sel.size === items.length ? new Set() : new Set(items.map((s) => s.id)))}
            className="text-xs px-2 py-1.5 rounded-lg bg-white/10"
          >
            {sel.size === items.length ? '선택 해제' : '모두'}
          </button>
          <button
            disabled={!sel.size}
            onClick={async () => (await app.moveTo([...sel])) && done()}
            className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg bg-white text-stone-900 disabled:opacity-40"
          >
            <Icon name="move" size={14} /> 분류 이동
          </button>
          <button
            disabled={!sel.size}
            onClick={async () => (await app.trash([...sel])) && done()}
            className="flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg bg-red-600 disabled:opacity-40"
          >
            <Icon name="trash" size={14} /> 휴지통
          </button>
        </div>
      )}
    </div>
  );
}

// 검색용 평문 캐시 (원고가 바뀔 때만 다시 만든다)
const textCache = new Map<string, { content: string; text: string }>();
function plainOf(s: Sermon): string {
  const hit = textCache.get(s.id);
  if (hit && hit.content === s.content) return hit.text;
  const text = toLines(s.content);
  textCache.set(s.id, { content: s.content, text });
  return text;
}

function SearchResults({ q }: { q: string }) {
  const app = useApp();
  const ql = q.toLowerCase();
  const results = useMemo(() => {
    const out: { s: Sermon; text: string; score: number }[] = [];
    for (const s of app.live) {
      const text = plainOf(s);
      const inTitle = s.title.toLowerCase().includes(ql);
      const inMeta = s.scripture.toLowerCase().includes(ql) || (s.tags ?? []).some((t) => t.toLowerCase().includes(ql));
      const inBody = text.toLowerCase().includes(ql);
      if (inTitle || inMeta || inBody) out.push({ s, text, score: inTitle ? 0 : inMeta ? 1 : 2 });
    }
    return out.sort((a, b) => a.score - b.score || b.s.updatedAt.localeCompare(a.s.updatedAt));
  }, [app.live, ql]);
  return (
    <div className="mt-4">
      <SermonList
        items={results.map((r) => r.s)}
        empty={`'${q}'(이)가 들어간 설교가 없습니다.`}
        extra={(s) => {
          const r = results.find((x) => x.s.id === s.id);
          if (!r || r.score < 2) return null;
          return <Highlighted text={snippet(r.text, q)} q={q} />;
        }}
      />
    </div>
  );
}

function Highlighted({ text, q }: { text: string; q: string }) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <p className="text-xs text-stone-500 mt-1 line-clamp-2">{text}</p>;
  return (
    <p className="text-xs text-stone-500 mt-1 line-clamp-2">
      {text.slice(0, i)}
      <mark className="bg-amber-200 text-stone-900 rounded px-0.5">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </p>
  );
}

function BooksTab() {
  const app = useApp();
  const [book, setBook] = useState<number | null>(null);
  const { counts, none } = useMemo(() => {
    const counts = new Map<number, Sermon[]>();
    const none: Sermon[] = [];
    for (const s of app.live) {
      const r = scriptureRefOf(s);
      if (!r) none.push(s);
      else counts.set(r.bookIndex, [...(counts.get(r.bookIndex) ?? []), s]);
    }
    return { counts, none };
  }, [app.live]);

  if (book !== null) {
    const list = book === -1 ? none : [...(counts.get(book) ?? [])];
    list.sort((a, b) => (scriptureRefOf(a)?.chapter ?? 0) - (scriptureRefOf(b)?.chapter ?? 0));
    return (
      <div>
        <button onClick={() => setBook(null)} className="flex items-center gap-1 text-sm font-semibold text-stone-600 mb-3">
          <Icon name="back" /> {book === -1 ? '성경 구절이 없는 글' : BOOKS[book][0]}
        </button>
        <SermonList items={list} />
      </div>
    );
  }

  const group = (from: number, to: number) =>
    BOOKS.slice(from, to)
      .map((names, i) => ({ i: i + from, name: names[0], n: counts.get(i + from)?.length ?? 0 }))
      .filter((b) => b.n > 0);
  const ot = group(0, OLD_TESTAMENT_COUNT);
  const nt = group(OLD_TESTAMENT_COUNT, BOOKS.length);
  const grid = (title: string, items: { i: number; name: string; n: number }[]) =>
    items.length ? (
      <div className="mb-5">
        <h3 className="text-xs font-bold text-stone-500 mb-2">{title}</h3>
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
          {items.map((b) => (
            <button key={b.i} onClick={() => setBook(b.i)} className="rounded-xl bg-white border border-stone-200 py-2.5 text-sm hover:border-[#7c2d12]">
              {b.name}
              <span className="block text-xs font-extrabold text-[#7c2d12]">{b.n}</span>
            </button>
          ))}
        </div>
      </div>
    ) : null;
  return (
    <div>
      {grid('구약', ot)}
      {grid('신약', nt)}
      {!ot.length && !nt.length && <p className="text-sm text-stone-500">본문 구절이 적힌 글이 아직 없습니다.</p>}
      {none.length > 0 && (
        <button onClick={() => setBook(-1)} className="text-sm text-stone-500 underline">
          성경 구절이 없는 글 {none.length}편
        </button>
      )}
    </div>
  );
}

function CalendarTab() {
  const app = useApp();
  const today = todayKST();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState(today);
  const byDay = useMemo(() => {
    const m = new Map<string, Sermon[]>();
    for (const s of app.live) {
      const d = sermonDate(s);
      if (d) m.set(d, [...(m.get(d) ?? []), s]);
    }
    return m;
  }, [app.live]);
  const first = `${month}-01`;
  const start = addDays(first, -weekdayOf(first));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const shift = (n: number) => {
    const [y, m] = month.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  const [y, m] = month.split('-').map(Number);
  const dayList = byDay.get(day) ?? [];
  return (
    <div className="md:flex md:gap-6">
      <div className="md:w-[360px] shrink-0">
        <div className="flex items-center justify-between mb-2">
          <button onClick={() => shift(-1)} className="p-2" aria-label="이전 달">
            <Icon name="back" />
          </button>
          <b>
            {y}년 {m}월
          </b>
          <button onClick={() => shift(1)} className="p-2" aria-label="다음 달">
            <Icon name="next" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {['일', '월', '화', '수', '목', '금', '토'].map((w) => (
            <div key={w} className="text-stone-400 py-1">
              {w}
            </div>
          ))}
          {cells.map((c) => {
            const list = byDay.get(c) ?? [];
            const n = list.length;
            const preach = list.some((s) => sermonDateInfo(s)?.kind === 'preach');
            const inMonth = c.startsWith(month);
            return (
              <button
                key={c}
                onClick={() => setDay(c)}
                className={`aspect-square rounded-lg flex flex-col items-center justify-center text-sm ${
                  c === day ? 'bg-stone-900 text-white' : preach ? 'bg-orange-100 text-[#7c2d12] font-bold' : n ? 'bg-stone-100 font-semibold' : 'bg-white'
                } ${inMonth ? '' : 'opacity-35'} ${c === today && c !== day ? 'ring-2 ring-[#7c2d12]' : ''}`}
              >
                {Number(c.slice(8))}
                {n > 0 && <span className={`w-1 h-1 rounded-full mt-0.5 ${c === day ? 'bg-white' : preach ? 'bg-[#7c2d12]' : 'bg-stone-400'}`} />}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex-1 mt-5 md:mt-10">
        <h3 className="text-sm font-bold text-stone-500 mb-2">{shortDate(day)}</h3>
        <p className="text-[11px] text-stone-400 -mt-1 mb-2">주황: 설교일 · 회색: 기록일(설교일이 없는 글)</p>
        <SermonList items={dayList} empty="이 날짜의 설교가 없습니다." />
        <button
          onClick={() => app.newSermon({ preachAt: day })}
          className="mt-3 text-sm font-semibold text-[#7c2d12] flex items-center gap-1"
        >
          <Icon name="plus" /> 이 날짜로 새 설교
        </button>
      </div>
    </div>
  );
}

function CategoriesTab() {
  const app = useApp();
  const ui = useUI();
  const [cat, setCat] = useState<string | null>(null);
  const [reorder, setReorder] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const known = new Set(app.categories.map((c) => c.id));
  const catOf = (s: Sermon) => (known.has(s.category) ? s.category : UNCATEGORIZED);
  const counts = new Map<string, number>();
  app.live.forEach((s) => counts.set(catOf(s), (counts.get(catOf(s)) ?? 0) + 1));

  // 서버의 분류 목록을 아직 못 읽었으면 저장하지 않는다 (빈 목록으로 덮어쓰는 사고 방지)
  const saveCats = async (list: typeof app.categories) => {
    if (!app.categoriesLoaded) return ui.toast('분류 목록을 아직 불러오지 못했습니다. 잠시 뒤 다시 해 주세요.');
    await app.repo.saveCategories(list);
  };
  const addCategory = async () => {
    const name = (await ui.prompt({ title: '새 분류 이름', placeholder: '예: 청년부 설교' }))?.trim();
    if (!name) return;
    if (app.categories.some((c) => c.name === name)) return ui.toast('이미 있는 분류 이름입니다.');
    await saveCats([...app.categories, { id: `cat_${Date.now()}`, name }]);
  };
  const rename = async (id: string) => {
    const cur = app.categories.find((c) => c.id === id);
    const name = (await ui.prompt({ title: '분류 이름 바꾸기', value: cur?.name }))?.trim();
    if (!name || name === cur?.name) return;
    if (app.categories.some((c) => c.id !== id && c.name === name)) return ui.toast('이미 있는 분류 이름입니다.');
    await saveCats(app.categories.map((c) => (c.id === id ? { ...c, name } : c)));
  };
  const remove = async (id: string) => {
    if (app.categories.length <= 1) return ui.toast('분류는 하나 이상 있어야 합니다.');
    const n = counts.get(id) ?? 0;
    const ok = await ui.confirm({
      title: `'${app.catName(id)}' 분류를 지울까요?`,
      message: n ? `이 분류의 설교 ${n}편은 지워지지 않고 '미분류'에 보입니다.` : undefined,
      ok: '분류 지우기',
      danger: true,
    });
    if (!ok) return;
    await saveCats(app.categories.filter((c) => c.id !== id));
    setCat(null);
  };
  const upload = async (files: FileList | null) => {
    if (!files?.length || !cat) return;
    for (const f of Array.from(files)) {
      const text = await f.text();
      await app.repo.createSermon({
        title: f.name.replace(/\.[^/.]+$/, ''),
        date: '',
        scripture: '',
        content: legacyMarksToHtml(text), // 글 속의 <, >는 글자로 보존
        recordDate: todayKST(),
        category: cat === UNCATEGORIZED ? '' : cat,
        status: 'draft',
        order: -Date.now(),
      });
    }
    ui.toast(`${files.length}개 파일을 불러왔습니다.`);
    if (fileRef.current) fileRef.current.value = '';
  };

  if (cat) {
    // 설교 순서 직접 지정(이 앱 전용): 정한 순서가 먼저, 나머지는 최근 수정순
    const list = app.live.filter((s) => catOf(s) === cat).sort(byOrder);
    const move = (i: number, dir: -1 | 1) => {
      const j = i + dir;
      if (j < 0 || j >= list.length) return;
      const ids = list.map((s) => s.id);
      [ids[i], ids[j]] = [ids[j], ids[i]];
      void app.repo.setOrder(ids);
    };
    return (
      <div>
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <button onClick={() => (setCat(null), setReorder(false))} className="flex items-center gap-1 text-sm font-semibold text-stone-600 mr-auto">
            <Icon name="back" /> {app.catName(cat)}
          </button>
          {cat !== UNCATEGORIZED && (
            <>
              <button onClick={() => app.newSermon({ category: cat })} className="text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-stone-900 text-white">
                새 설교
              </button>
              <button onClick={() => fileRef.current?.click()} className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-stone-300">
                파일 불러오기
              </button>
              <button
                onClick={() => setReorder((v) => !v)}
                className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border ${reorder ? 'bg-[#7c2d12] text-white border-[#7c2d12]' : 'border-stone-300'}`}
              >
                {reorder ? '순서 정하기 끝' : '순서 바꾸기'}
              </button>
              <button onClick={() => rename(cat)} className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-stone-300">
                이름 바꾸기
              </button>
              <button onClick={() => remove(cat)} className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600">
                분류 지우기
              </button>
            </>
          )}
          <input ref={fileRef} type="file" accept=".txt,.md" multiple hidden onChange={(e) => upload(e.target.files)} />
        </div>
        {reorder ? (
          <div className="flex flex-col gap-2">
            {list.map((s, i) => (
              <div key={s.id} className="flex items-center gap-2 rounded-xl bg-white border border-stone-200 px-3 py-2.5">
                <span className="flex-1 min-w-0 text-sm font-bold truncate">{s.title || '제목 없음'}</span>
                <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="위로" className="px-2.5 py-1 rounded-lg border border-stone-300 disabled:opacity-30">
                  ▲
                </button>
                <button onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label="아래로" className="px-2.5 py-1 rounded-lg border border-stone-300 disabled:opacity-30">
                  ▼
                </button>
              </div>
            ))}
          </div>
        ) : (
          <SermonList items={list} showCategory={false} />
        )}
      </div>
    );
  }

  const rows = [...app.categories.map((c) => c.id), ...(counts.get(UNCATEGORIZED) ? [UNCATEGORIZED] : [])];
  return (
    <div className="flex flex-col gap-2">
      {rows.map((id) => (
        <button
          key={id}
          onClick={() => setCat(id)}
          className="flex items-center gap-3 rounded-xl bg-white border border-stone-200 px-4 py-3 text-left hover:border-stone-300"
        >
          <Icon name="folder" className={id === UNCATEGORIZED ? 'text-stone-400' : 'text-[#7c2d12]'} />
          <span className="font-semibold flex-1">{app.catName(id)}</span>
          <span className="text-sm text-stone-500">{counts.get(id) ?? 0}</span>
        </button>
      ))}
      <button onClick={addCategory} className="rounded-xl border border-dashed border-stone-300 px-4 py-3 text-sm font-semibold text-stone-500 text-left">
        + 분류 추가
      </button>
    </div>
  );
}

function TagsTab() {
  const app = useApp();
  const [tag, setTag] = useState<string | null>(null);
  const tags = useMemo(() => {
    const m = new Map<string, number>();
    app.live.forEach((s) => (s.tags ?? []).forEach((t) => m.set(t, (m.get(t) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [app.live]);
  if (tag)
    return (
      <div>
        <button onClick={() => setTag(null)} className="flex items-center gap-1 text-sm font-semibold text-stone-600 mb-3">
          <Icon name="back" /> #{tag}
        </button>
        <SermonList items={app.live.filter((s) => s.tags?.includes(tag))} />
      </div>
    );
  if (!tags.length) return <p className="text-sm text-stone-500">아직 태그가 없습니다. 원고 화면의 정보 칸에서 태그를 붙일 수 있습니다.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {tags.map(([t, n]) => (
        <button key={t} onClick={() => setTag(t)} className="px-3 py-1.5 rounded-full bg-white border border-stone-300 text-sm">
          #{t} <span className="text-[#7c2d12] font-bold">{n}</span>
        </button>
      ))}
    </div>
  );
}

function Trash() {
  const app = useApp();
  const items = app.all.filter((s) => s.deletedAt).sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));
  return (
    <div className="max-w-3xl mx-auto px-4 md:px-8 pt-5 pb-28 md:pb-10">
      <button onClick={() => app.go('/library')} className="md:hidden flex items-center gap-1 text-sm text-stone-500 mb-2">
        <Icon name="back" /> 서재
      </button>
      <h1 className="text-2xl font-extrabold">휴지통</h1>
      <p className="text-sm text-stone-500 mt-1">휴지통의 설교는 직접 영구 삭제하기 전까지 보관됩니다.</p>
      <div className="mt-4 flex flex-col gap-2">
        {items.length === 0 && <p className="text-sm text-stone-500 py-6 text-center">휴지통이 비어 있습니다.</p>}
        {items.map((s) => (
          <div key={s.id} className="flex items-center gap-2 rounded-xl bg-white border border-stone-200 px-3 py-3">
            <div className="flex-1 min-w-0">
              <p className="font-bold text-sm truncate">{s.title || '제목 없음'}</p>
              <p className="text-xs text-stone-500 truncate">
                {app.catName(s.category)} · {s.deletedAt ? todayKST(new Date(s.deletedAt)) : ''} 삭제
              </p>
            </div>
            <button onClick={() => app.restore([s.id])} className="text-xs font-bold px-3 py-1.5 rounded-lg bg-stone-900 text-white">
              되살리기
            </button>
            <button onClick={() => app.deleteForever(s.id)} className="text-xs font-semibold px-2 py-1.5 rounded-lg text-red-600">
              영구 삭제
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
