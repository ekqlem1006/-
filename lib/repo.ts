import type { Category, Sermon, SermonPatch, Version } from './types';

export interface SermonsSnapshot {
  sermons: Sermon[]; // 휴지통 포함 전체
  pending: boolean; // 아직 서버에 올라가지 않은 쓰기가 있음
  fromCache: boolean;
}

// 데이터 저장소. 실제 운영은 Firestore, 화면 확인은 가상 데이터(mock)를 쓴다.
export interface Repo {
  kind: 'firestore' | 'mock';
  watchSermons(cb: (snap: SermonsSnapshot) => void, onError: (e: unknown) => void): () => void;
  // null: 아직 못 읽음(저장 금지), []: 서버에 분류 문서가 없음(새 사용자)
  watchCategories(cb: (list: Category[] | null) => void): () => void;
  saveCategories(list: Category[]): Promise<void>;
  createSermon(data: SermonPatch): Promise<string>;
  // updatedAt은 호출하는 쪽이 정해서 넘긴다 (동시 편집 비교 기준)
  updateSermon(id: string, patch: SermonPatch & { deletedAt?: string | null }, updatedAt: string): Promise<void>;
  updateMany(ids: string[], patch: SermonPatch, updatedAt: string): Promise<void>;
  setOrder(ids: string[]): Promise<void>; // 분류 안 설교 순서(order)를 보이는 순서대로 0,1,2…
  deleteForever(id: string): Promise<void>;
  addVersion(sermonId: string, v: Omit<Version, 'id'>): Promise<void>;
  listVersions(sermonId: string): Promise<Version[]>;
  clearLocalCache(): Promise<void>;
}

export function toSermon(id: string, d: Record<string, unknown>): Sermon {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const s: Sermon = {
    id,
    title: str(d.title),
    date: str(d.date),
    scripture: str(d.scripture),
    content: str(d.content),
    category: str(d.category),
    updatedAt: str(d.updatedAt),
  };
  if (d.status === 'draft' || d.status === 'ready' || d.status === 'preached') s.status = d.status;
  if (typeof d.preachAt === 'string' && d.preachAt) s.preachAt = d.preachAt;
  if (typeof d.recordDate === 'string' && d.recordDate) s.recordDate = d.recordDate;
  if (Array.isArray(d.tags)) s.tags = d.tags.filter((t): t is string => typeof t === 'string');
  if (typeof d.book === 'string' && d.book) s.book = d.book;
  const ch = Number(d.chapter);
  if (d.chapter !== '' && d.chapter != null && Number.isInteger(ch) && ch > 0) s.chapter = ch;
  if (typeof d.deletedAt === 'string' && d.deletedAt) s.deletedAt = d.deletedAt;
  if (typeof d.order === 'number' && Number.isFinite(d.order)) s.order = d.order;
  return s;
}

// 가상 데이터는 개발 서버(npm run dev:mock)에서만. 빌드한 앱(배포 포함)에서는 켜지지 않는다.
export const isMockMode = process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DATA_MODE === 'mock';

export async function createRepo(uid: string): Promise<Repo> {
  if (isMockMode) return (await import('./repo-mock')).createMockRepo(uid);
  return (await import('./repo-firestore')).createFirestoreRepo(uid);
}
