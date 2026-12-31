// 두 기기 동시 편집 처리 (필드 단위 3-way 비교).
//
// base   : 이 기기의 편집이 출발한 서버 상태(마지막으로 받거나 쓴 값)
// remote : 방금 받은 서버 상태
// dirty  : 이 기기에서 고쳤지만 아직 저장하지 않은 필드
//
// - remote가 base와 다른 필드가 dirty에 없으면 → 그 필드는 remote 값을 받아들인다(adopt)
// - remote가 base와 다른 필드가 dirty에 있으면 → 충돌. 저장을 멈추고 사용자에게 고르게 한다
// - 이 기기가 쓴 값은 base에 미리 반영되므로 자기 쓰기는 변경으로 보이지 않는다

export const EDITABLE_FIELDS = [
  'title',
  'scripture',
  'content',
  'preachAt',
  'recordDate',
  'status',
  'tags',
  'category',
] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

type Doc = Partial<Record<EditableField, unknown>>;

function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
  }
  return (a ?? '') === (b ?? '');
}

export interface MergeResult {
  conflicts: EditableField[];
  adopt: EditableField[];
}

export function mergeRemote(base: Doc, remote: Doc, dirty: Iterable<EditableField>): MergeResult {
  const dirtySet = new Set(dirty);
  const conflicts: EditableField[] = [];
  const adopt: EditableField[] = [];
  for (const f of EDITABLE_FIELDS) {
    if (same(base[f], remote[f])) continue;
    if (dirtySet.has(f)) conflicts.push(f);
    else adopt.push(f);
  }
  return { conflicts, adopt };
}

// 다른 기기가 원고 본문을 바꿔서 이 기기가 그 내용을 받아들일 때, 이 기기의 마지막
// 원고를 버전 기록에 남겨야 하는가 (오프라인 후 재접속처럼 감지 못한 덮어쓰기 대비)
export function shouldKeepBeforeAdopt(base: Doc, remote: Doc): boolean {
  const b = String(base.content ?? '');
  return b.trim() !== '' && !same(base.content, remote.content);
}

// 저장할 내용: 고친 필드만. 빈 날짜·상태는 null(=필드 삭제), 구절을 고쳤으면 책·장도 함께.
export function buildPatch(
  dirty: Iterable<EditableField>,
  valueOf: (f: EditableField) => unknown,
  parse: (scripture: string) => { book: string; chapter: number } | null
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const f of dirty) {
    const v = valueOf(f);
    patch[f] = v === '' && (f === 'preachAt' || f === 'recordDate' || f === 'status') ? null : v;
  }
  if ('scripture' in patch) {
    const ref = parse(String(patch.scripture ?? ''));
    patch.book = ref?.book ?? null;
    patch.chapter = ref?.chapter ?? null;
  }
  return patch;
}
