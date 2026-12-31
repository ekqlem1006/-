// 모의 Firestore로 실제 앱의 쓰기 내용을 확인한다 (네트워크 없음)
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

type Call = { op: string; path: string; data?: Record<string, unknown>; merge?: boolean };
const calls: Call[] = [];
const DELETE = { __delete: true };
const path = (...p: unknown[]) => p.filter((x) => typeof x === 'string').join('/');
let autoId = 0;
let lastSnapArgs: unknown[] = [];

mock.module('firebase/firestore', {
  namedExports: {
    initializeFirestore: () => ({}),
    getFirestore: () => ({}),
    persistentLocalCache: () => ({}),
    persistentMultipleTabManager: () => ({}),
    collection: (_db: unknown, ...p: string[]) => ({ path: path(...p), kind: 'col' }),
    doc: (a: { path?: string; kind?: string }, ...p: string[]) =>
      a?.kind === 'col' ? { path: `${a.path}/new${++autoId}`, id: `new${autoId}` } : { path: path(...p), id: p.at(-1) },
    setDoc: async (ref: { path: string }, data: Record<string, unknown>, opt?: { merge?: boolean }) => {
      calls.push({ op: 'set', path: ref.path, data, merge: !!opt?.merge });
    },
    addDoc: async (ref: { path: string }, data: Record<string, unknown>) => {
      calls.push({ op: 'add', path: ref.path, data });
    },
    getDocs: async () => ({ docs: [], forEach: (f: (d: unknown) => void) => [{ ref: { path: U + 'sermons/s1/versions/v1' } }].forEach(f) }),
    writeBatch: () => {
      const ops: Call[] = [];
      return {
        set: (ref: { path: string }, data: Record<string, unknown>, opt?: { merge?: boolean }) =>
          ops.push({ op: 'set', path: ref.path, data, merge: !!opt?.merge }),
        delete: (ref: { path: string }) => ops.push({ op: 'delete', path: ref.path }),
        commit: async () => void calls.push(...ops),
      };
    },
    deleteField: () => DELETE,
    terminate: async () => {},
    clearIndexedDbPersistence: async () => {},
    onSnapshot: (...a: unknown[]) => ((lastSnapArgs = a), () => {}),
    query: (c: unknown) => c,
    orderBy: () => ({}),
    limit: () => ({}),
  },
});
mock.module('../lib/firebase.ts', { namedExports: { firebaseApp: {} } });

const { createFirestoreRepo } = await import('../lib/repo-firestore.ts');
const { buildPatch, mergeRemote } = await import('../lib/conflict.ts');
const { parseScripture } = await import('../lib/scripture.ts');
const repo = createFirestoreRepo('uidA');
const U = 'users/uidA/';
const flush = () => new Promise((r) => setTimeout(r, 0));
const take = async () => (await flush(), calls.splice(0));

test('글 수정: 고친 필드와 updatedAt만 merge로 저장, 빈 날짜는 필드 삭제', async () => {
  const meta: Record<string, unknown> = { title: '제목', scripture: '롬 8:1', preachAt: '', content: '<b>본문</b>' };
  const patch = buildPatch(['preachAt', 'scripture'], (f) => meta[f], parseScripture);
  await repo.updateSermon('s1', patch, 'T1');
  assert.deepEqual(await take(), [
    { op: 'set', path: U + 'sermons/s1', merge: true, data: { preachAt: DELETE, scripture: '롬 8:1', book: '로마서', chapter: 8, updatedAt: 'T1' } },
  ]);
  // 제목·본문만 고치면 날짜·분류·태그 등은 건드리지 않는다
  assert.deepEqual(Object.keys(buildPatch(['title'], (f) => meta[f], parseScripture)), ['title']);
  assert.deepEqual(buildPatch([], (f) => meta[f], parseScripture), {});
});

test('저장 충돌: 같은 필드를 양쪽에서 고치면 충돌, 다른 필드는 받아들임', () => {
  const base = { title: 'A', content: 'x', tags: ['a'] };
  const remote = { title: 'B', content: 'y', tags: ['a'] };
  assert.deepEqual(mergeRemote(base, remote, ['content']), { conflicts: ['content'], adopt: ['title'] });
  // 아무것도 안 고쳤으면 충돌 없음 → 쓰기 없음
  assert.deepEqual(mergeRemote(base, remote, []).conflicts, []);
});

test('휴지통: 옮기기는 deletedAt만, 복원은 deletedAt 삭제, 영구 삭제는 버전까지', async () => {
  await repo.updateMany(['s1', 's2'], { deletedAt: 'T2' } as never, 'T2');
  assert.deepEqual(await take(), [
    { op: 'set', path: U + 'sermons/s1', merge: true, data: { deletedAt: 'T2', updatedAt: 'T2' } },
    { op: 'set', path: U + 'sermons/s2', merge: true, data: { deletedAt: 'T2', updatedAt: 'T2' } },
  ]);
  await repo.updateMany(['s1'], { deletedAt: null } as never, 'T3');
  assert.deepEqual(await take(), [{ op: 'set', path: U + 'sermons/s1', merge: true, data: { deletedAt: DELETE, updatedAt: 'T3' } }]);
  await repo.deleteForever('s1');
  assert.deepEqual(await take(), [
    { op: 'delete', path: U + 'sermons/s1/versions/v1' },
    { op: 'delete', path: U + 'sermons/s1' },
  ]);
});

test('분류: 목록 저장은 users/{uid}/settings/categories 한 문서, 글 옮기기는 category만', async () => {
  const list = [{ id: 'sunday', name: '주일' }];
  await repo.saveCategories(list);
  await repo.updateMany(['s3'], { category: 'sunday' }, 'T4');
  assert.deepEqual(await take(), [
    { op: 'set', path: U + 'settings/categories', merge: false, data: { list } },
    { op: 'set', path: U + 'sermons/s3', merge: true, data: { category: 'sunday', updatedAt: 'T4' } },
  ]);
});

test('버전 기록: users/{uid}/sermons/{id}/versions에 새 문서만 추가', async () => {
  const v = { title: 't', scripture: '', content: 'c', savedAt: 'T5', reason: 'auto' as const };
  await repo.addVersion('s4', v);
  assert.deepEqual(await take(), [{ op: 'add', path: U + 'sermons/s4/versions', data: v }]);
});

test('읽기 구독만으로는 쓰기가 없다', async () => {
  repo.watchSermons(() => {}, () => {})();
  repo.watchCategories(() => {})();
  await repo.listVersions('s1');
  assert.deepEqual(await take(), []);
});

test('사용자별 경로: 다른 uid의 저장소는 자기 경로에만 쓴다', async () => {
  const other = createFirestoreRepo('uidB');
  await other.updateSermon('s1', { title: 'B' }, 'T6');
  await repo.updateSermon('s1', { title: 'A' }, 'T7');
  const out = await take();
  assert.deepEqual(out.map((c) => c.path), ['users/uidB/sermons/s1', 'users/uidA/sermons/s1']);
  assert.throws(() => createFirestoreRepo(''));
});

test('설교 순서 직접 지정: order만 쓰고 updatedAt은 건드리지 않는다', async () => {
  await repo.setOrder(['b', 'a']);
  assert.deepEqual(await take(), [
    { op: 'set', path: U + 'sermons/b', merge: true, data: { order: 0 } },
    { op: 'set', path: U + 'sermons/a', merge: true, data: { order: 1 } },
  ]);
});

test('분류 문서: 서버에 없으면 [](기본 분류 표시), 기기 캐시에만 없으면 null(저장 금지)', () => {
  const got: unknown[] = [];
  repo.watchCategories((l) => got.push(l));
  const cb = lastSnapArgs[2] as (s: unknown) => void;
  const snap = (exists: boolean, fromCache: boolean, list?: unknown) => ({ exists: () => exists, data: () => ({ list }), metadata: { fromCache } });
  cb(snap(false, true));
  cb(snap(false, false));
  cb(snap(true, false, [{ id: 'x', name: 'X' }]));
  assert.deepEqual(got, [null, [], [{ id: 'x', name: 'X' }]]);
});
