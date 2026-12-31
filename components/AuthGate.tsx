'use client';

// Google 로그인. 가상 데이터 모드에서는 가상 계정으로 흉내 낸다.
import { useEffect, useState, type ReactNode } from 'react';
import { isMockMode } from '@/lib/repo';
import { startAuth, type AuthDeps, type AuthState, type AuthUser } from '@/lib/auth-flow';

export interface Session {
  uid: string;
  email?: string;
  signOut: () => Promise<void>;
}

type Api = { signIn(): Promise<void>; signOut(): Promise<void> };

// 가상 데이터 모드의 가상 계정 (실제 Google 계정이 아님)
export const MOCK_USERS: (AuthUser & { label: string })[] = [
  { uid: 'mock-new', email: 'new-user@example.com', label: '새 사용자 (글 없음)' },
  { uid: 'mock-legacy', email: 'legacy-user@example.com', label: '기존 사용자 (옛 형식 글)' },
  { uid: 'mock-many', email: 'many-user@example.com', label: '글이 많은 사용자' },
];

// 가상 모드의 로그인 흐름. 실제와 같은 startAuth를 쓰고, Firebase 응답만 흉내 낸다.
function mockDeps(pick: () => AuthUser | 'fail'): AuthDeps {
  let listener: (u: AuthUser | null) => void = () => {};
  const KEY = 'mock_auth_uid';
  const saved = () => MOCK_USERS.find((u) => u.uid === localStorage.getItem(KEY)) ?? null;
  return {
    onAuthStateChanged(cb) {
      listener = cb;
      queueMicrotask(() => cb(saved()));
      return () => {};
    },
    getRedirectResult: async () => null,
    async signInWithPopup() {
      const u = pick();
      if (u === 'fail') throw Object.assign(new Error('popup-blocked'), { code: 'auth/popup-blocked' });
      localStorage.setItem(KEY, u.uid);
      listener(u);
    },
    async signOut() {
      localStorage.removeItem(KEY);
      listener(null);
    },
  };
}

export function AuthGate({ children }: { children: (s: Session) => ReactNode }) {
  const [state, setState] = useState<AuthState>({ phase: 'loading' });
  const [api, setApi] = useState<Api | null>(null);
  const [mockPick, setMockPick] = useState<{ v: AuthUser | 'fail' }>({ v: MOCK_USERS[0] });

  useEffect(() => {
    let stop = () => {};
    let alive = true;
    (async () => {
      if (isMockMode) {
        const flow = startAuth(mockDeps(() => mockPickRef.v), setState);
        stop = flow.stop;
        setApi(flow);
        return;
      }
      const [fa, { firebaseApp }] = await Promise.all([import('firebase/auth'), import('@/lib/firebase')]);
      if (!alive) return;
      const auth = fa.getAuth(firebaseApp);
      auth.languageCode = 'ko';
      const provider = new fa.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      // 팝업이 막혀도 signInWithRedirect로 넘어가지 않는다 (컴퓨터 크롬에서 로그인 반복의 원인). lib/auth-flow.ts 참고
      const flow = startAuth(
        {
          onAuthStateChanged: (cb) => fa.onAuthStateChanged(auth, cb),
          getRedirectResult: () => fa.getRedirectResult(auth),
          signInWithPopup: () => fa.signInWithPopup(auth, provider),
          signOut: () => fa.signOut(auth),
        },
        setState
      );
      stop = flow.stop;
      setApi(flow);
    })();
    return () => {
      alive = false;
      stop();
    };
  }, []);

  if (state.phase === 'ok')
    return (
      // key: 계정이 바뀌면 화면과 데이터 연결을 통째로 새로 만든다 (앞 계정의 글이 남아 보이지 않게)
      <div key={state.uid} className="contents">
        {children({ uid: state.uid, email: state.email || undefined, signOut: () => api?.signOut() ?? Promise.resolve() })}
      </div>
    );

  return (
    <div className="sermon-app min-h-dvh flex items-center justify-center p-6 bg-[#fffbf5]">
      <div className="w-full max-w-xs text-center">
        <h1 className="text-2xl font-extrabold text-[#7c2d12]">설교 메모장</h1>
        {state.phase === 'loading' && <p className="mt-6 text-sm text-stone-500">불러오는 중…</p>}
        {state.phase === 'signedOut' && (
          <>
            <p className="mt-2 text-sm text-stone-600">본인 Google 계정으로 로그인하세요. 내 글은 나만 볼 수 있습니다.</p>
            {isMockMode && (
              <div className="mt-4 text-left text-sm rounded-xl border border-violet-300 bg-violet-50 p-3">
                <p className="text-xs font-bold text-violet-800 mb-1">가상 데이터 모드 · 가상 계정</p>
                {[...MOCK_USERS, 'fail' as const].map((u) => (
                  <label key={u === 'fail' ? u : u.uid} className="flex items-center gap-2 py-0.5">
                    <input
                      type="radio"
                      name="mock-user"
                      checked={u === 'fail' ? mockPick.v === 'fail' : mockPick.v !== 'fail' && mockPick.v.uid === u.uid}
                      onChange={() => {
                        mockPickRef.v = u;
                        setMockPick({ v: u });
                      }}
                    />
                    {u === 'fail' ? '로그인 실패 (팝업 차단) 흉내' : u.label}
                  </label>
                ))}
              </div>
            )}
            <button
              onClick={() => api?.signIn()}
              disabled={!api}
              className="mt-6 w-full py-3 rounded-xl bg-stone-900 text-white font-bold disabled:opacity-50"
            >
              Google로 로그인
            </button>
            {state.error && (
              <p role="alert" className="mt-3 text-sm text-red-600">
                {state.error}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// 가상 모드에서 고른 계정 (startAuth에 넘긴 함수가 최신 값을 읽도록 모듈 변수로 둔다)
const mockPickRef: { v: AuthUser | 'fail' } = { v: MOCK_USERS[0] };
