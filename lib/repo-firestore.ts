import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  doc,
  onSnapshot,
  setDoc,
  addDoc,
  getDocs,
  query,
  orderBy,
  limit,
  writeBatch,
  deleteField,
  terminate,
  clearIndexedDbPersistence,
  type Firestore,
} from 'firebase/firestore';
import { firebaseApp } from './firebase.ts';
import { toSermon, type Repo } from './repo.ts';
import type { Category, SermonPatch, Version } from './types';

function getDb(): Firestore {
  try {
    // 오프라인에서도 쓰고 읽을 수 있도록 기기(IndexedDB)에 캐시
    return initializeFirestore(firebaseApp, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
  } catch {
    return getFirestore(firebaseApp);
  }
}

// null/undefined는 필드 삭제로 바꾼다 (예정일 지우기, 휴지통에서 복원)
function toWrite(patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) out[k] = v === null || v === undefined ? deleteField() : v;
  return out;
}

// 공개 앱: 사용자마다 users/{uid} 아래에 자기 글(sermons)과 설정(settings)을 둔다.
export function createFirestoreRepo(uid: string): Repo {
  if (!uid) throw new Error('uid가 없습니다');
  const db = getDb();
  const sermons = () => collection(db, 'users', uid, 'sermons');
  const sermon = (id: string) => doc(db, 'users', uid, 'sermons', id);
  const versions = (id: string) => collection(db, 'users', uid, 'sermons', id, 'versions');
  const categoriesDoc = () => doc(db, 'users', uid, 'settings', 'categories');
  return {
    kind: 'firestore',
    watchSermons(cb, onError) {
      return onSnapshot(
        sermons(),
        { includeMetadataChanges: true },
        (snap) =>
          cb({
            sermons: snap.docs.map((d) => toSermon(d.id, d.data())),
            pending: snap.metadata.hasPendingWrites,
            fromCache: snap.metadata.fromCache,
          }),
        onError
      );
    },
    watchCategories(cb) {
      return onSnapshot(
        categoriesDoc(),
        { includeMetadataChanges: true },
        (snap) => {
          // 기기 캐시에 없어서 안 보이는 것과 서버에 정말 없는 것을 구분한다 (캐시만 보고 덮어쓰지 않게)
          if (!snap.exists()) return cb(snap.metadata.fromCache ? null : []);
          const list = snap.data().list as Category[] | undefined;
          cb(Array.isArray(list) ? list : []);
        },
        () => cb(null)
      );
    },
    async saveCategories(list) {
      await setDoc(categoriesDoc(), { list });
    },
    async createSermon(data) {
      const ref = doc(sermons());
      // 오프라인이면 서버 응답을 기다리지 않는다 (기기에 먼저 저장되고 연결되면 올라감)
      void setDoc(ref, { ...data, updatedAt: new Date().toISOString() });
      return ref.id;
    },
    async updateSermon(id, patch, updatedAt) {
      void setDoc(sermon(id), toWrite({ ...patch, updatedAt }), { merge: true });
    },
    async updateMany(ids, patch: SermonPatch, updatedAt) {
      for (let i = 0; i < ids.length; i += 400) {
        const batch = writeBatch(db);
        for (const id of ids.slice(i, i + 400)) {
          batch.set(sermon(id), toWrite({ ...patch, updatedAt }), { merge: true });
        }
        void batch.commit();
      }
    },
    async setOrder(ids) {
      // 설교 순서만 바꾼다. updatedAt은 건드리지 않는다 (예전 앱과 같음)
      for (let i = 0; i < ids.length; i += 400) {
        const batch = writeBatch(db);
        ids.slice(i, i + 400).forEach((id, j) => batch.set(sermon(id), { order: i + j }, { merge: true }));
        void batch.commit();
      }
    },
    async deleteForever(id) {
      const vs = await getDocs(versions(id));
      const batch = writeBatch(db);
      vs.forEach((v) => batch.delete(v.ref));
      batch.delete(sermon(id));
      await batch.commit();
    },
    async addVersion(sermonId, v) {
      void addDoc(versions(sermonId), v);
    },
    async listVersions(sermonId) {
      const snap = await getDocs(
        query(versions(sermonId), orderBy('savedAt', 'desc'), limit(50))
      );
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Version, 'id'>) }));
    },
    async clearLocalCache() {
      // 로그아웃할 때 이 기기에 남은 Firestore 캐시를 지운다 (다른 탭이 열려 있으면 실패할 수 있음)
      await terminate(db);
      await clearIndexedDbPersistence(db).catch(() => {});
    },
  };
}
