// 화면 확인용 가상 데이터 저장소 (NEXT_PUBLIC_DATA_MODE=mock). 실제 Firestore에 접속하지 않는다.
// 브라우저 localStorage에만 저장하며, 모든 설교 내용은 지어낸 예시다.
import { addDays, todayKST } from './dates';
import { toSermon, type Repo, type SermonsSnapshot } from './repo';
import { BOOKS } from './scripture';
import type { Category, Version } from './types';

// 가상 계정마다 따로 저장한다 (계정 전환 확인용)
const keyOf = (uid: string) => `mock_store_v2:${uid}`;

// 가상 분류 (실제 앱은 Firestore users/{uid}/settings/categories 문서에서 읽는다)
const MOCK_CATEGORIES: Category[] = [
  { id: 'sunday', name: '주일설교' },
  { id: 'kids', name: '어린이 설교' },
  { id: 'wednesday', name: '수요예배' },
  { id: 'special', name: '특별/기타' },
  { id: 'lecture', name: '강의' },
  { id: 'meeting', name: '모임 기록' },
];

const WORDS = ['은혜', '믿음', '소망', '사랑', '기도', '감사', '순종', '용서', '평안', '기쁨', '인내', '겸손', '섬김', '말씀', '예배', '빛', '소금', '목자', '포도나무', '씨앗'];

// 실제 글 수(316편)와 비슷한 양의 가상 글. 같은 결과가 나오도록 난수 대신 번호로 만든다.
function bulk(s: Store['sermons'], n: number, today: string) {
  for (let i = 0; i < n; i++) {
    const w = WORDS[i % WORDS.length];
    const w2 = WORDS[(i * 7 + 3) % WORDS.length];
    const meeting = i % 9 === 0;
    const lecture = i % 9 === 4;
    const cat = meeting ? 'meeting' : lecture ? 'lecture' : MOCK_CATEGORIES[i % 4].id;
    const day = addDays(today, -(i * 3 + 20));
    const book = BOOKS[(i * 13) % BOOKS.length][i % 3 === 0 ? 1 : 0];
    const para = `${w}에 대한 예시 문단 ${i + 1}입니다. ${w2}과 함께 묵상할 내용을 가상으로 적었습니다. `.repeat(6);
    const content = meeting
      ? `회의 예시 ${i + 1}<br>- 안건: ${w} 행사 준비<br>- 결정: 다음 모임에서 다시 논의<br>` + para
      : `<h3>1. ${w}</h3>${para}<br><mark class="hl-yellow">${w}은 삶으로 드러납니다.</mark><br><h3>2. ${w2}</h3>${para}<br><mark class="hl-green">적용: ${w2} 실천하기</mark><br><h3>결론</h3>${para}`;
    s[`b${i}`] = {
      title: meeting ? `(예시) 모임 기록 ${i + 1}` : lecture ? `(예시) ${w} 강의 ${i + 1}` : `(예시) ${w}의 길 ${i + 1}`,
      scripture: meeting ? '' : `${book} ${(i % 20) + 1}:${(i % 15) + 1}`,
      category: i % 37 === 5 ? 'old_deleted_cat' : cat,
      date: '',
      recordDate: day,
      ...(meeting || lecture || i % 3 === 2 ? {} : { preachAt: day, status: 'preached' }),
      ...(i % 4 === 0 ? { tags: [w, w2] } : {}),
      content,
      updatedAt: new Date(Date.now() - (i + 300) * 3600e3).toISOString(),
    };
  }
}

type Store = {
  sermons: Record<string, Record<string, unknown>>;
  categories?: Category[]; // 없으면 분류 문서가 없는 사용자

  versions: Record<string, Version[]>;
};

// 예전 공개 앱이 저장하던 모양 그대로의 글 (새 필드 없음, date는 YYYY-MM-DD, order 있음)
function seedLegacy(): Store {
  const at = (d: number) => new Date(Date.now() - d * 86400e3).toISOString();
  const day = (d: number) => at(d).slice(0, 10);
  const doc = (title: string, scripture: string, category: string, d: number, order: number, content: string) => ({
    title, date: day(d), scripture, content, category, updatedAt: at(d), order,
  });
  return {
    sermons: {
      l1: doc('(예시) 옛 형식 평문 원고', '요 3:16', 'sunday', 3, -3,
        '1. 사랑\n하나님이 세상을 이처럼 사랑하사\n==독생자를 주셨으니==\n\n2. 믿음\n==g:믿는 자마다 멸망하지 않고==\n==p:영생을 얻게 하려 하심이라==\n<꺾쇠>도 글자로'),
      l2: doc('(예시) 옛 형식 표 원고', '시편 23:1-6', 'sunday', 10, -2,
        '목자 되신 주님<br><mark class="hl-yellow">내게 부족함이 없으리로다</mark><br><table class="sermon-table"><tbody><tr><td>푸른 풀밭</td><td>쉴 만한 물가</td></tr></tbody></table>'),
      l3: doc('(예시) 직접 순서를 정한 새벽 설교 B', '마 6:33', 'dawn', 20, 1, '순서 2번째'),
      l4: doc('(예시) 직접 순서를 정한 새벽 설교 A', '마 6:9-13', 'dawn', 21, 0, '순서 1번째'),
      l5: { title: '(예시) 순서 없는 옛 글', date: '2025-12-24', scripture: '눅 2:10-11', content: '성탄 예시', category: 'special', updatedAt: at(40) },
      l6: doc('(예시) 지운 분류의 글', '롬 8:28', 'cat_1700000000000', 60, -1, '분류 목록에 없는 분류'),
    },
    categories: [
      { id: 'sunday', name: '주일설교' },
      { id: 'dawn', name: '새벽기도' },
      { id: 'wednesday', name: '수요예배' },
      { id: 'special', name: '특별/기타' },
      { id: 'cat_1690000000000', name: '청년부' },
    ],
    versions: {},
  };
}

function seedFor(uid: string): Store {
  if (uid === 'mock-many') return seed();
  if (uid === 'mock-legacy') return seedLegacy();
  return { sermons: {}, versions: {} }; // 새 사용자: 글도 분류 문서도 없음
}

function seed(): Store {
  const t = todayKST();
  const ago = (d: number) => new Date(Date.now() - d * 3600e3).toISOString();
  const s: Store['sermons'] = {
    s1: {
      title: '(예시) 빛 가운데 걷는 사람', scripture: '요한일서 1:5-7', category: 'sunday',
      preachAt: addDays(t, 3), date: addDays(t, 3), status: 'draft', tags: ['빛', '교제'], updatedAt: ago(1),
      content:
        '<h3>도입</h3>어두운 방에 작은 촛불 하나를 켜면 방 전체가 달라집니다.<br><br>' +
        '<h3>1. 빛이신 하나님</h3>하나님은 빛이시라 그에게는 어둠이 조금도 없으시니라 (5절)<br>' +
        '<mark class="hl-yellow">빛은 숨기지 않고 드러냅니다.</mark><br>' + '빛에 대한 연습용 문단입니다. '.repeat(25) + '<br><br>' +
        '<h3>2. 빛 가운데 사귐</h3>빛 가운데 행하면 우리가 서로 사귐이 있습니다 (7절)<br>' +
        '<table class="sermon-table"><tbody><tr><td>구분</td><td>어둠</td><td>빛</td></tr><tr><td>태도</td><td>숨김</td><td>드러냄</td></tr><tr><td>관계</td><td>단절</td><td>사귐</td></tr></tbody></table>' +
        '<mark class="hl-green">적용: 이번 주 한 사람에게 먼저 인사하기</mark><br>' + '사귐에 대한 연습용 문단입니다. '.repeat(25) + '<br><br>' +
        '<h3>결론</h3><mark class="hl-pink">우리는 빛의 자녀입니다.</mark>',
    },
    s2: {
      title: '(예시) 쉬지 말고 기도하라', scripture: '데살로니가전서 5:16-18', category: 'wednesday',
      preachAt: addDays(t, 6), date: addDays(t, 6), status: 'ready', tags: ['기도'], updatedAt: ago(20),
      content: '1. 기쁨<br>항상 기뻐하라는 말씀을 예시로 적습니다.<br><br>2. 기도<br>==쉬지 말고 기도하라==<br><br>3. 감사<br>범사에 감사하라.',
    },
    s3: {
      title: '(예시) 다윗과 골리앗', scripture: '삼상 17:45', category: 'kids',
      preachAt: addDays(t, 3), date: addDays(t, 3), status: 'preached', updatedAt: ago(30), tags: ['용기'],
      content: '어린이 설교 예시입니다.<br><mark class="hl-yellow">하나님의 이름으로 나아갑니다.</mark>',
    },
    s4: {
      title: '(예시) 겨자씨 한 알', scripture: '마 13:31-32', category: 'sunday',
      date: addDays(t, -4).replace(/-/g, '.'), updatedAt: ago(100), tags: ['하나님나라'],
      // 옛 평문 + ==형광펜== 형식
      content: '1. 작은 시작\n겨자씨는 아주 작습니다.\n==g:작은 믿음도 자랍니다.==\n\n2. 큰 나무\n==p:새들이 깃들입니다.==',
    },
    s5: {
      title: '(예시) 새해를 여는 감사', scripture: '시 100:1-5', category: 'special',
      preachAt: addDays(t, 14), date: addDays(t, 14), updatedAt: ago(200), tags: ['감사', '새해'],
      content: '감사에 대한 예시 원고입니다.',
    },
    s6: {
      title: '(예시) 산상수훈 묵상', scripture: '마태복음 5:1-12', category: 'old_deleted_cat',
      date: '2026.11.15', updatedAt: ago(500),
      content: '지워진 분류에 있던 설교 예시입니다. 미분류에 보여야 합니다.',
    },
    s7: {
      title: '(예시) 휴지통에 넣은 설교', scripture: '창세기 1:1', category: 'sunday',
      date: addDays(t, -30), updatedAt: ago(300), deletedAt: ago(2),
      content: '휴지통 확인용 예시입니다.',
    },
    s8: {
      title: '(예시) 선한 목자', scripture: '요한복음 10:11', category: 'sunday',
      date: addDays(t, -11), preachAt: addDays(t, -11), status: 'preached', updatedAt: ago(250), tags: ['목자'],
      content: '선한 목자에 대한 예시 원고입니다.',
    },
  };
  bulk(s, 316 - Object.keys(s).length, t);
  return { sermons: s, categories: MOCK_CATEGORIES, versions: {} };
}

function load(uid: string): Store {
  try {
    const raw = localStorage.getItem(keyOf(uid));
    if (raw) return JSON.parse(raw) as Store;
  } catch {}
  return seedFor(uid);
}

export function createMockRepo(uid: string): Repo {
  const KEY = keyOf(uid);
  const store = load(uid);
  localStorage.setItem(KEY, JSON.stringify(store));
  // 데이터 쓰기 횟수 (열기만 했을 때 쓰기가 없는지 확인용). 콘솔에서 __mockWrites 로 본다
  const w = window as unknown as Record<string, unknown>;
  w.__mockWrites = [];
  const wrote = (op: string, id = '') => (w.__mockWrites as string[]).push(`${op} ${id}`.trim());
  const sermonListeners = new Set<(s: SermonsSnapshot) => void>();
  const catListeners = new Set<(c: Category[] | null) => void>();
  const persist = () => {
    localStorage.setItem(KEY, JSON.stringify(store));
    setTimeout(() => {
      const snap = snapshot();
      sermonListeners.forEach((l) => l(snap));
      catListeners.forEach((l) => l(store.categories ?? []));
    }, 0);
  };
  const snapshot = (): SermonsSnapshot => ({
    sermons: Object.entries(store.sermons).map(([id, d]) => toSermon(id, d)),
    pending: false,
    fromCache: false,
  });
  const apply = (id: string, patch: Record<string, unknown>) => {
    const cur = { ...(store.sermons[id] ?? {}) };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined) delete cur[k];
      else cur[k] = v;
    }
    store.sermons[id] = cur;
  };

  // 다른 기기에서 고친 것처럼 흉내 내기 (충돌 화면 확인용)
  (window as unknown as Record<string, unknown>).__mockRemoteEdit = (id: string, patch: Record<string, unknown>) => {
    apply(id, { ...patch, updatedAt: new Date().toISOString() });
    persist();
  };
  (window as unknown as Record<string, unknown>).__mockReset = () => {
    localStorage.removeItem(KEY);
    location.reload();
  };

  return {
    kind: 'mock',
    watchSermons(cb) {
      sermonListeners.add(cb);
      setTimeout(() => cb(snapshot()), 0);
      return () => sermonListeners.delete(cb);
    },
    watchCategories(cb) {
      catListeners.add(cb);
      setTimeout(() => cb(store.categories ?? []), 0);
      return () => catListeners.delete(cb);
    },
    async saveCategories(list) {
      store.categories = list;
      wrote('saveCategories');
      persist();
    },
    async createSermon(data) {
      const id = 'm' + Math.random().toString(36).slice(2, 9);
      store.sermons[id] = { ...data, updatedAt: new Date().toISOString() };
      wrote('create', id);
      persist();
      return id;
    },
    async updateSermon(id, patch, updatedAt) {
      apply(id, { ...patch, updatedAt });
      wrote('update', id);
      persist();
    },
    async updateMany(ids, patch, updatedAt) {
      ids.forEach((id) => apply(id, { ...patch, updatedAt }));
      wrote('updateMany', ids.join(','));
      persist();
    },
    async setOrder(ids) {
      ids.forEach((id, i) => apply(id, { order: i }));
      wrote('setOrder', ids.join(','));
      persist();
    },
    async clearLocalCache() {},
    async deleteForever(id) {
      delete store.sermons[id];
      delete store.versions[id];
      wrote('deleteForever', id);
      persist();
    },
    async addVersion(sermonId, v) {
      const list = (store.versions[sermonId] ??= []);
      list.unshift({ id: 'v' + Date.now() + Math.random().toString(36).slice(2, 5), ...v });
      wrote('addVersion', sermonId);
      persist();
    },
    async listVersions(sermonId) {
      return store.versions[sermonId] ?? [];
    },
  };
}
