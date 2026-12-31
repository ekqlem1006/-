// 로그인 흐름. Firebase 함수를 넘겨받아 화면 상태만 정한다 (테스트에서 모의 응답으로 확인).
//
// 리디렉트 로그인은 쓰지 않는다: authDomain(firebaseapp.com)이 앱 주소와 달라 크롬의 저장소 분리로
// 돌아온 결과를 잃고 다시 로그인 화면이 되는 반복이 생긴다. 팝업만 쓰고, 실패하면 멈추고 이유를 보여 준다.

export type AuthState =
  | { phase: 'loading' }
  | { phase: 'signedOut'; error?: string }
  | { phase: 'ok'; uid: string; email: string };

export interface AuthUser {
  uid: string;
  email: string | null;
}

export interface AuthDeps {
  onAuthStateChanged(cb: (u: AuthUser | null) => void): () => void;
  getRedirectResult(): Promise<unknown>; // 예전 리디렉트 시도의 오류를 보여 주려고만 부른다
  signInWithPopup(): Promise<unknown>;
  signOut(): Promise<void>;
}

// 공개 앱: Google 계정이면 누구나 쓴다. 각자의 글은 users/{uid} 아래에만 있고 보안 규칙이 지킨다.
export function stateForUser(user: AuthUser | null): AuthState {
  if (!user?.uid) return { phase: 'signedOut' };
  return { phase: 'ok', uid: user.uid, email: (user.email ?? '').trim().toLowerCase() };
}

export function signInErrorMessage(code: string | undefined): string | null {
  switch (code) {
    case 'auth/cancelled-popup-request':
      return null; // 로그인 창을 두 번 눌러 앞의 것이 취소된 경우
    case 'auth/popup-blocked':
      return '브라우저가 로그인 창(팝업)을 막았습니다. 주소창 오른쪽의 팝업 차단 표시를 눌러 이 사이트의 팝업을 허용한 뒤 다시 눌러 주세요.';
    case 'auth/popup-closed-by-user':
      return '로그인 창이 닫혀 로그인이 끝나지 않았습니다. 다시 눌러 계정을 고른 뒤 창이 저절로 닫힐 때까지 기다려 주세요.';
    case 'auth/network-request-failed':
      return '인터넷 연결이 끊겨 로그인하지 못했습니다. 연결을 확인하고 다시 눌러 주세요.';
    case 'auth/unauthorized-domain':
      return '이 주소는 로그인 허용 주소에 등록되어 있지 않습니다. 관리자에게 알려 주세요.';
    case 'auth/web-storage-unsupported':
      return '브라우저 설정(쿠키·사이트 데이터 차단) 때문에 로그인할 수 없습니다. 이 사이트의 쿠키를 허용해 주세요.';
    case 'auth/too-many-requests':
      return '로그인 시도가 너무 많습니다. 잠시 뒤 다시 해 주세요.';
    default:
      return `로그인하지 못했습니다. 잠시 뒤 다시 해 주세요. (${code ?? '알 수 없는 오류'})`;
  }
}

export function dataErrorMessage(code: string | undefined, email?: string): string {
  if (code === 'permission-denied')
    return `${email ? `${email} 계정의 ` : ''}설교를 읽을 권한이 없습니다. 로그아웃한 뒤 다시 로그인해 주세요.`;
  if (code === 'unavailable') return '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.';
  return `설교 목록을 불러오지 못했습니다. (${code ?? '알 수 없는 오류'})`;
}

const codeOf = (e: unknown) => (e as { code?: string } | null)?.code;

// 자동으로 로그인 창을 다시 띄우거나 새로고침하지 않는다. 로그인은 사용자가 버튼을 누를 때만.
export function startAuth(deps: AuthDeps, set: (s: AuthState) => void) {
  let current: AuthState = { phase: 'loading' };
  let error: string | undefined;
  const update = (s: AuthState) => {
    current = s.phase === 'signedOut' && error ? { phase: 'signedOut', error } : s;
    set(current);
  };
  const fail = (e: unknown) => {
    const msg = signInErrorMessage(codeOf(e));
    if (!msg) return;
    error = msg;
    if (current.phase === 'signedOut' || current.phase === 'loading') update({ phase: 'signedOut' });
  };

  deps.getRedirectResult().catch(fail);
  const unsub = deps.onAuthStateChanged((u) => {
    if (u) error = undefined;
    update(stateForUser(u));
  });

  return {
    async signIn() {
      error = undefined;
      if (current.phase === 'signedOut') update({ phase: 'signedOut' });
      try {
        await deps.signInWithPopup();
      } catch (e) {
        fail(e);
      }
    },
    signOut: () => deps.signOut(),
    stop: unsub,
  };
}
