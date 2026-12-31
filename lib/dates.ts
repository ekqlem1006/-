// 날짜는 모두 한국 시간(Asia/Seoul) 기준 'YYYY-MM-DD' 문자열로 다룬다.

const KST = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function todayKST(now: Date = new Date()): string {
  return KST.format(now); // en-CA 형식은 YYYY-MM-DD
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function valid(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

// 기존 자유 입력 날짜를 YYYY-MM-DD로. "2026.09.20", "2026. 9. 20", "2026/09/20",
// "20260920", "2026년 9월 20일" 을 받는다. 알아볼 수 없으면 null.
export function normalizeDate(input: string | undefined | null): string | null {
  if (!input) return null;
  const s = input.trim();
  let m = s.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  return null;
}

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function weekdayOf(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// "12.27(주일)" 또는 "2027.1.3(수)"처럼 짧게
export function shortDate(ymd: string, today = todayKST()): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const w = weekdayOf(ymd);
  const wd = w === 0 ? '주일' : WEEKDAYS[w];
  const sameYear = today.slice(0, 4) === String(y);
  return `${sameYear ? '' : `${y}.`}${m}.${d}(${wd})`;
}

export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10));
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10));
  return Math.round((b - a) / 864e5);
}

type Dated = { preachAt?: string; recordDate?: string; date: string };

// 글의 대표 날짜: 설교일(preachAt)이 있으면 설교일, 없으면 기록일(recordDate, 없으면 옛 date 필드)
export function sermonDateInfo(s: Dated): { date: string; kind: 'preach' | 'record' } | null {
  const p = normalizeDate(s.preachAt);
  if (p) return { date: p, kind: 'preach' };
  const r = normalizeDate(s.recordDate) ?? normalizeDate(s.date);
  return r ? { date: r, kind: 'record' } : null;
}

export function sermonDate(s: Dated): string | null {
  return sermonDateInfo(s)?.date ?? null;
}

// 목록에 쓰는 짧은 날짜 표시. 기록일은 "기록 11.15"처럼 구분한다
export function dateLabel(s: Dated, today = todayKST()): string | null {
  const info = sermonDateInfo(s);
  if (!info) return null;
  return info.kind === 'preach' ? shortDate(info.date, today) : `기록 ${shortDate(info.date, today).replace(/\(.+\)$/, '')}`;
}
