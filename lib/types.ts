// Firestore `users/{uid}/sermons/{id}` 문서. title~updatedAt은 기존 필드, 나머지는 모두 선택 항목이다.
export type SermonStatus = 'draft' | 'ready' | 'preached';

export const STATUS_LABEL: Record<SermonStatus, string> = {
  draft: '작성 중',
  ready: '준비 완료',
  preached: '설교함',
};

export interface Sermon {
  id: string;
  title: string;
  date: string; // 기존 자유 입력 날짜 (예: "2026-09-20", "2026.09.20")
  scripture: string;
  content: string; // HTML 또는 옛 평문(==형광펜== 표시)
  category: string; // settings/categories의 id. 없거나 목록에 없으면 '미분류'
  updatedAt: string; // ISO
  status?: SermonStatus;
  preachAt?: string; // YYYY-MM-DD (한국 시간 기준 설교일)
  recordDate?: string; // YYYY-MM-DD 기록일 (설교가 아닌 글, 설교일이 없는 글)
  tags?: string[];
  book?: string; // 성경 권 이름(전체 이름, 예: "요한일서")
  chapter?: number;
  deletedAt?: string; // ISO. 있으면 휴지통
  order?: number; // 분류 안에서 직접 정한 순서 (이 앱 전용, 작을수록 위)
}

// 분류 문서가 없는 새 사용자에게 보여 주는 기본 분류. 저장은 사용자가 분류를 고칠 때만 한다.
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'sunday', name: '주일설교' },
  { id: 'dawn', name: '새벽기도' },
  { id: 'wednesday', name: '수요예배' },
  { id: 'special', name: '특별/기타' },
];

// 분류 안 목록 순서: 직접 정한 순서(order)가 있는 글이 먼저, 나머지는 최근 수정순 (예전 앱과 같음)
export function byOrder(a: Pick<Sermon, 'order' | 'updatedAt'>, b: Pick<Sermon, 'order' | 'updatedAt'>): number {
  if (a.order !== undefined && b.order !== undefined) return a.order - b.order;
  if (a.order !== undefined) return -1;
  if (b.order !== undefined) return 1;
  return (b.updatedAt || '').localeCompare(a.updatedAt || '');
}

export type SermonPatch = Partial<Omit<Sermon, 'id' | 'updatedAt'>>;

export interface Category {
  id: string;
  name: string;
}

export interface Version {
  id: string;
  title: string;
  scripture: string;
  content: string;
  savedAt: string;
  reason: 'auto' | 'before-remote' | 'conflict' | 'before-restore';
}

export const UNCATEGORIZED = '__none__';
