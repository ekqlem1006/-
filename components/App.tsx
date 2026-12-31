'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppCtx, type AppData, type SyncState } from './AppContext';
import { AuthGate, type Session } from './AuthGate';
import { DialogProvider, useUI } from './Dialogs';
import { Home } from './Home';
import { Library } from './Library';
import { Editor } from './Editor';
import { Pulpit } from './Pulpit';
import { PrintView } from './PrintView';
import { Icon } from './Icon';
import { createRepo, isMockMode, type Repo } from '@/lib/repo';
import { dataErrorMessage } from '@/lib/auth-flow';
import { todayKST } from '@/lib/dates';
import { DEFAULT_CATEGORIES, UNCATEGORIZED, type Category, type Sermon, type SermonPatch } from '@/lib/types';

export default function Root() {
  return (
    <DialogProvider>
      <AuthGate>{(s) => <App {...s} />}</AuthGate>
    </DialogProvider>
  );
}

// 앱 안에서 이동한 적이 있을 때만 브라우저 뒤로가기를 쓴다 (처음 연 화면이면 첫 화면으로)
let inAppNavs = 0;
export function goBack(go: (p: string) => void) {
  if (inAppNavs > 0) {
    inAppNavs -= 2; // back으로 생기는 hashchange 한 번을 빼고 계산
    window.history.back();
  } else go('/');
}

function useHashRoute(): [string, (p: string) => void] {
  const [path, setPath] = useState('/');
  useEffect(() => {
    const read = () => setPath(decodeURIComponent(location.hash.replace(/^#/, '')) || '/');
    read();
    const onChange = () => {
      inAppNavs = Math.max(0, inAppNavs + 1);
      read();
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const go = useCallback((p: string) => {
    location.hash = p;
  }, []);
  return [path, go];
}

// 옛 버전이 기기에 남긴 원고·분류 사본(localStorage)을 지운다. 계정 구분 없이 저장돼 있어
// 같은 기기의 다른 계정에 보일 수 있었다. 원고는 Firestore와 그 기기 캐시에 있다.
function cleanupLegacyStorage() {
  try {
    for (const k of Object.keys(localStorage)) {
      if (/^(sermons_|all_sermons_backup|sermon_categories|sermon_last_open|sermon_app_unlocked)/.test(k)) localStorage.removeItem(k);
    }
  } catch {}
}

function App({ uid, email, signOut: authSignOut }: Session) {
  const ui = useUI();
  const [path, go] = useHashRoute();
  const [repo, setRepo] = useState<Repo | null>(null);
  const [all, setAll] = useState<Sermon[]>([]);
  const [cats, setCats] = useState<Category[] | null>(null);
  const [sync, setSync] = useState<SyncState>({ online: true, pending: false, loaded: false });
  const [printing, setPrinting] = useState<Sermon | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    cleanupLegacyStorage();
    let alive = true;
    createRepo(uid).then((r) => alive && setRepo(r));
    return () => {
      alive = false;
    };
  }, [uid]);

  useEffect(() => {
    if (!repo) return;
    const u1 = repo.watchSermons(
      (snap) => {
        setAll(snap.sermons);
        setSync((s) => ({ ...s, pending: snap.pending, loaded: true }));
      },
      (e) => {
        setSync((s) => ({ ...s, loaded: true }));
        setLoadError(dataErrorMessage((e as { code?: string } | null)?.code, email));
      }
    );
    const u2 = repo.watchCategories(setCats);
    return () => {
      u1();
      u2();
    };
  }, [repo, email]);

  useEffect(() => {
    const on = () => setSync((s) => ({ ...s, online: navigator.onLine }));
    on();
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    if ('serviceWorker' in navigator && !isMockMode && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', on);
    };
  }, []);

  // 분류 목록은 Firestore users/{uid}/settings/categories 문서에서 읽는다.
  // 문서가 없는 새 사용자에게는 기본 분류를 보여만 주고, 분류를 고칠 때 처음 저장한다.
  const categories = useMemo(() => (cats?.length ? cats : DEFAULT_CATEGORIES), [cats]);

  // 로그아웃: 이 기기의 Firestore 캐시를 지우고 새로고침해서 다음 계정에 앞 계정의 글이 남지 않게 한다
  const signOut = useCallback(async () => {
    const ok = await ui.confirm({
      title: '로그아웃할까요?',
      message: sync.pending
        ? '아직 서버에 올라가지 않은 변경이 있습니다. 지금 로그아웃하면 이 변경이 사라질 수 있습니다. 인터넷에 연결된 뒤 로그아웃해 주세요.'
        : undefined,
      ok: '로그아웃',
      danger: sync.pending,
    });
    if (!ok) return;
    await authSignOut();
    await repo?.clearLocalCache().catch(() => {});
    location.reload();
  }, [ui, sync.pending, authSignOut, repo]);
  const live = useMemo(() => all.filter((s) => !s.deletedAt), [all]);

  const data = useMemo<AppData | null>(() => {
    if (!repo) return null;
    const stamp = () => new Date().toISOString();
    const catName = (id: string) =>
      id === UNCATEGORIZED ? '미분류' : categories.find((c) => c.id === id)?.name ?? '미분류';
    return {
      repo,
      all,
      live,
      categories,
      categoriesLoaded: cats !== null,
      catName,
      sync,
      go,
      uid,
      userEmail: email,
      signOut,
      async newSermon(init) {
        const id = await repo.createSermon({
          title: '',
          date: '',
          recordDate: todayKST(),
          scripture: '',
          content: '',
          category: categories[0]?.id ?? '',
          status: 'draft',
          order: -Date.now(), // 분류 목록 맨 위 (예전 앱과 같음)
          ...init,
        });
        go(`/s/${id}`);
      },
      async duplicate(s) {
        const id = await repo.createSermon({
          title: `${s.title || '제목 없음'} (복사본)`,
          date: '',
          recordDate: todayKST(),
          scripture: s.scripture,
          content: s.content,
          category: s.category,
          status: 'draft',
          order: -Date.now(),
          ...(s.tags ? { tags: s.tags } : {}),
          ...(s.book ? { book: s.book, chapter: s.chapter } : {}),
        });
        ui.toast('복제했습니다.');
        go(`/s/${id}`);
      },
      update(id, patch: SermonPatch) {
        void repo.updateSermon(id, patch, stamp());
      },
      async moveTo(ids) {
        if (!ids.length) return false;
        const target = await ui.choose({
          title: `${ids.length}개 설교를 옮길 분류`,
          options: categories.map((c) => ({ value: c.id, label: c.name })),
        });
        if (!target) return false;
        await repo.updateMany(ids, { category: target }, stamp());
        ui.toast(`'${catName(target)}'(으)로 옮겼습니다.`);
        return true;
      },
      async trash(ids) {
        if (!ids.length) return false;
        const ok = await ui.confirm({
          title: ids.length === 1 ? '휴지통으로 옮길까요?' : `${ids.length}개 설교를 휴지통으로 옮길까요?`,
          message: '휴지통에서 언제든 되살릴 수 있습니다.',
          ok: '휴지통으로',
          danger: true,
        });
        if (!ok) return false;
        await repo.updateMany(ids, { deletedAt: stamp() }, stamp());
        ui.toast('휴지통으로 옮겼습니다.');
        return true;
      },
      restore(ids) {
        void repo.updateMany(ids, { deletedAt: null } as unknown as SermonPatch, stamp());
        ui.toast('되살렸습니다.');
      },
      async deleteForever(id) {
        const ok = await ui.confirm({
          title: '영구 삭제할까요?',
          message: '버전 기록까지 모두 지워지며 되돌릴 수 없습니다.',
          ok: '영구 삭제',
          danger: true,
        });
        if (!ok) return false;
        try {
          await repo.deleteForever(id);
          return true;
        } catch {
          ui.toast('삭제하지 못했습니다. 인터넷 연결을 확인해 주세요.');
          return false;
        }
      },
      print(s) {
        setPrinting(s);
      },
    };
  }, [repo, all, live, categories, cats, sync, go, ui, uid, email, signOut]);

  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener('afterprint', done);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printing]);

  if (!data) return <div className="sermon-app min-h-dvh flex items-center justify-center text-stone-500 text-sm">불러오는 중…</div>;

  const seg = path.split('/').filter(Boolean);
  const sermonId = seg[0] === 's' ? seg[1] : null;
  const sermon = sermonId ? all.find((s) => s.id === sermonId) ?? null : null;
  const isPulpit = !!sermonId && seg[2] === 'pulpit';
  const view = sermonId ? 'sermon' : seg[0] === 'library' || seg[0] === 'trash' ? 'library' : 'home';
  const trashCount = all.length - live.length;

  return (
    <AppCtx.Provider value={data}>
      <div className={`app-root sermon-app min-h-dvh bg-[#fffbf5] text-stone-900 ${isPulpit && sermon ? '' : 'md:h-dvh md:flex md:flex-col'}`}>
        {isMockMode && (
          <div className="bg-violet-700 text-white text-[11px] text-center py-0.5 font-semibold">
            가상 데이터 모드 · 실제 설교 데이터가 아닙니다
          </div>
        )}
        {loadError && (
          <div role="alert" className="bg-red-50 border-b border-red-200 text-red-800 text-sm px-4 py-2 flex items-center gap-3">
            <span className="flex-1">{loadError}</span>
            {signOut && (
              <button onClick={signOut} className="shrink-0 font-semibold underline">
                로그아웃
              </button>
            )}
          </div>
        )}
        {isPulpit && sermon ? (
          <Pulpit sermon={sermon} />
        ) : (
          <div className="md:flex md:flex-1 md:min-h-0">
            {/* 데스크톱 왼쪽 메뉴 */}
            <aside className="hidden md:flex w-52 shrink-0 flex-col border-r border-stone-200 bg-white/60 p-3 gap-1">
              <div className="px-2 pt-1 pb-3">
                <div className="text-lg font-extrabold text-[#7c2d12]">설교 메모장</div>
                <SyncBadge sync={sync} />
              </div>
              <NavItem icon="home" label="이번 주" active={view === 'home'} onClick={() => go('/')} />
              <NavItem icon="book" label="서재" active={view === 'library' && seg[0] !== 'trash'} onClick={() => go('/library')} />
              <NavItem icon="trash" label={`휴지통${trashCount ? ` ${trashCount}` : ''}`} active={seg[0] === 'trash'} onClick={() => go('/trash')} />
              <button
                onClick={() => data.newSermon()}
                className="mt-3 flex items-center justify-center gap-1.5 rounded-xl bg-[#7c2d12] text-white font-bold py-2.5 text-sm"
              >
                <Icon name="plus" /> 새 설교
              </button>
              <div className="mt-auto px-2 text-[11px] text-stone-400 break-all">
                {email}
                {signOut && (
                  <button onClick={signOut} className="block mt-1 underline">
                    로그아웃
                  </button>
                )}
              </div>
            </aside>

            <main className="flex-1 min-w-0 md:overflow-y-auto">
              {view === 'home' && <Home />}
              {view === 'library' && <Library path={seg} />}
              {view === 'sermon' &&
                (sermon ? (
                  <Editor key={sermon.id} sermon={sermon} />
                ) : (
                  <div className="p-10 text-center text-stone-500 text-sm">
                    {sync.loaded ? '설교를 찾을 수 없습니다.' : '불러오는 중…'}
                    <button onClick={() => go('/')} className="block mx-auto mt-4 underline">
                      처음으로
                    </button>
                  </div>
                ))}
            </main>

            {/* 휴대폰 아래 탭 */}
            {view !== 'sermon' && (
              <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-stone-200 flex pb-[env(safe-area-inset-bottom)]">
                <TabItem icon="home" label="이번 주" active={view === 'home'} onClick={() => go('/')} />
                <TabItem icon="book" label="서재" active={view === 'library'} onClick={() => go('/library')} />
                <TabItem icon="plus" label="새 설교" onClick={() => data.newSermon()} />
              </nav>
            )}
          </div>
        )}
      </div>
      {printing && <PrintView sermon={printing} />}
    </AppCtx.Provider>
  );
}

export function SyncBadge({ sync }: { sync: SyncState }) {
  const [color, label] = !sync.online
    ? ['bg-amber-500', '오프라인 · 기기에 보관 중']
    : sync.pending
      ? ['bg-sky-500', '저장 중…']
      : ['bg-emerald-500', '저장됨'];
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500">
      <span className={`w-1.5 h-1.5 rounded-full ${color}`} />
      {label}
    </span>
  );
}

function NavItem({ icon, label, active, onClick }: { icon: string; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold text-left ${
        active ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
      }`}
    >
      <Icon name={icon} /> {label}
    </button>
  );
}

function TabItem({ icon, label, active, onClick }: { icon: string; label: string; active?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex-1 flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${active ? 'text-[#7c2d12]' : 'text-stone-500'}`}>
      <Icon name={icon} size={20} />
      {label}
    </button>
  );
}
