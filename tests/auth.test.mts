// 로그인 흐름: Firebase Auth 응답을 모의로 만들어 확인한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startAuth, stateForUser, dataErrorMessage, type AuthDeps, type AuthState, type AuthUser } from '../lib/auth-flow.ts';

const A = { uid: 'uidA', email: 'a@example.com' };
const err = (code: string) => Object.assign(new Error(code), { code });
const tick = () => new Promise((r) => setTimeout(r, 0));

function fake(opts: { persisted?: AuthUser | null; redirect?: () => Promise<unknown>; popup?: () => Promise<AuthUser> } = {}) {
  const states: AuthState[] = [];
  const calls = { popup: 0, signOut: 0, redirectSignIn: 0 };
  let listener: (u: AuthUser | null) => void = () => {};
  const deps: AuthDeps & { signInWithRedirect?: () => void } = {
    onAuthStateChanged(cb) {
      listener = cb;
      queueMicrotask(() => cb(opts.persisted ?? null)); // Firebase는 저장된 로그인 상태를 먼저 알려 준다
      return () => {};
    },
    getRedirectResult: opts.redirect ?? (async () => null),
    async signInWithPopup() {
      calls.popup++;
      const u = await (opts.popup ?? (async () => A))();
      listener(u);
      return u;
    },
    async signOut() {
      calls.signOut++;
      listener(null);
    },
  };
  const flow = startAuth(deps, (s) => states.push(s));
  return { flow, states, calls, last: () => states.at(-1) };
}

test('로그인 성공: Google 계정이면 누구나 자기 uid로 들어간다', async () => {
  const f = fake();
  await tick();
  assert.deepEqual(f.last(), { phase: 'signedOut' });
  await f.flow.signIn();
  assert.deepEqual(f.last(), { phase: 'ok', uid: 'uidA', email: 'a@example.com' });
  assert.equal(f.calls.signOut, 0);
});

test('새로고침 후 로그인 유지: 저장된 계정으로 바로 들어가고 로그인 창을 띄우지 않는다', async () => {
  const f = fake({ persisted: A });
  await tick();
  assert.deepEqual(f.states, [{ phase: 'ok', uid: 'uidA', email: 'a@example.com' }]);
  assert.equal(f.calls.popup, 0);
});

test('계정 전환: 다른 계정으로 바뀌면 그 계정의 uid로 바뀐다', async () => {
  let n = 0;
  const f = fake({ popup: async () => (++n === 1 ? A : { uid: 'uidB', email: 'B@Example.com ' }) });
  await tick();
  await f.flow.signIn();
  assert.deepEqual(f.last(), { phase: 'ok', uid: 'uidA', email: 'a@example.com' });
  await f.flow.signOut();
  assert.deepEqual(f.last(), { phase: 'signedOut' });
  await f.flow.signIn();
  assert.deepEqual(f.last(), { phase: 'ok', uid: 'uidB', email: 'b@example.com' });
});

test('uid가 없으면 로그인 전으로 본다, 이메일이 없어도 uid만 있으면 들어간다', () => {
  assert.equal(stateForUser(null).phase, 'signedOut');
  assert.equal(stateForUser({ uid: '', email: 'x@y.z' }).phase, 'signedOut');
  assert.deepEqual(stateForUser({ uid: 'u', email: null }), { phase: 'ok', uid: 'u', email: '' });
});

test('팝업 차단: 리디렉트로 넘어가지 않고 멈춰서 이유를 보여 준다 (반복 원인)', async () => {
  const f = fake({ popup: async () => { throw err('auth/popup-blocked'); } });
  await tick();
  await f.flow.signIn();
  await tick();
  const s = f.last();
  assert.equal(s?.phase, 'signedOut');
  assert.match((s as { error?: string }).error ?? '', /팝업/);
  assert.equal(f.calls.popup, 1); // 자동 재시도 없음
});

test('팝업을 닫거나 결과를 못 받으면 조용히 돌아가지 않고 안내한다', async () => {
  const f = fake({ popup: async () => { throw err('auth/popup-closed-by-user'); } });
  await tick();
  await f.flow.signIn();
  assert.match((f.last() as { error?: string }).error ?? '', /로그인 창이 닫혀/);
  // 두 번 눌러 앞 창이 취소된 경우는 오류가 아님
  const g = fake({ popup: async () => { throw err('auth/cancelled-popup-request'); } });
  await tick();
  await g.flow.signIn();
  assert.deepEqual(g.last(), { phase: 'signedOut' });
});

test('리디렉트 복귀: 예전 리디렉트 결과 오류는 로그인 화면에 보여 준다', async () => {
  const f = fake({ redirect: async () => { await tick(); throw err('auth/network-request-failed'); } });
  await tick();
  await tick();
  await tick();
  assert.equal(f.last()?.phase, 'signedOut');
  assert.match((f.last() as { error?: string }).error ?? '', /인터넷/);
});

test('리디렉트 복귀: 결과가 사용자면 그대로 로그인', async () => {
  const f = fake({ persisted: A, redirect: async () => ({ user: {} }) });
  await tick();
  assert.equal(f.last()?.phase, 'ok');
});

test('권한 거부: 데이터 오류는 어느 계정인지와 함께 쉬운 말로', () => {
  assert.match(dataErrorMessage('permission-denied', 'a@b.com'), /a@b\.com 계정의 .*권한이 없습니다/);
  assert.match(dataErrorMessage('unavailable'), /연결/);
});
