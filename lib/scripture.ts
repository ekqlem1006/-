// 본문 구절 문자열에서 성경 권과 장을 찾아낸다. 예: "로마서 8:1-2", "롬8:1", "시 23편", "요한1서 1:5"

// [전체 이름, 약어...] 순서는 성경 순서
export const BOOKS: string[][] = [
  ['창세기', '창'], ['출애굽기', '출'], ['레위기', '레'], ['민수기', '민'], ['신명기', '신'],
  ['여호수아', '수', '여호수아서'], ['사사기', '삿'], ['룻기', '룻'], ['사무엘상', '삼상'], ['사무엘하', '삼하'],
  ['열왕기상', '왕상'], ['열왕기하', '왕하'], ['역대상', '대상', '역대기상'], ['역대하', '대하', '역대기하'],
  ['에스라', '스'], ['느헤미야', '느'], ['에스더', '에'], ['욥기', '욥'], ['시편', '시'], ['잠언', '잠'],
  ['전도서', '전'], ['아가', '아', '아가서'], ['이사야', '사', '이사야서'], ['예레미야', '렘', '예레미야서'],
  ['예레미야애가', '애', '애가'], ['에스겔', '겔', '에스겔서'], ['다니엘', '단', '다니엘서'], ['호세아', '호', '호세아서'],
  ['요엘', '욜', '요엘서'], ['아모스', '암', '아모스서'], ['오바댜', '옵', '오바댜서'], ['요나', '욘', '요나서'],
  ['미가', '미', '미가서'], ['나훔', '나', '나훔서'], ['하박국', '합', '하박국서'], ['스바냐', '습', '스바냐서'],
  ['학개', '학', '학개서'], ['스가랴', '슥', '스가랴서'], ['말라기', '말', '말라기서'],
  ['마태복음', '마', '마태'], ['마가복음', '막'], ['누가복음', '눅'], ['요한복음', '요'], ['사도행전', '행'],
  ['로마서', '롬'], ['고린도전서', '고전'], ['고린도후서', '고후'], ['갈라디아서', '갈'], ['에베소서', '엡'],
  ['빌립보서', '빌'], ['골로새서', '골'], ['데살로니가전서', '살전'], ['데살로니가후서', '살후'],
  ['디모데전서', '딤전'], ['디모데후서', '딤후'], ['디도서', '딛'], ['빌레몬서', '몬'], ['히브리서', '히'],
  ['야고보서', '약'], ['베드로전서', '벧전'], ['베드로후서', '벧후'],
  ['요한일서', '요일', '요한1서', '요1'], ['요한이서', '요이', '요한2서', '요2'], ['요한삼서', '요삼', '요한3서', '요3'],
  ['유다서', '유'], ['요한계시록', '계', '계시록'],
];

export const OLD_TESTAMENT_COUNT = 39;

const aliasToIndex = new Map<string, number>();
BOOKS.forEach((names, i) => names.forEach((n) => aliasToIndex.set(n, i)));

// "고린도 전서", "사무엘 상"처럼 끝말 앞에 띄어 쓴 경우도 받는다
function aliasPattern(alias: string): string {
  const m = alias.match(/^(.+?)(전서|후서|일서|이서|삼서|1서|2서|3서|상|하)$/);
  if (m && m[1].length >= 2) return `${m[1]}\\s?${m[2]}`;
  return alias;
}

const aliases = [...aliasToIndex.keys()].sort((a, b) => b.length - a.length);
const SCRIPTURE_RE = new RegExp(
  `(?<![가-힣])(${aliases.map(aliasPattern).join('|')})\\s*(\\d{1,3})(?!\\d)`,
  'g'
);

export interface ScriptureRef {
  book: string;
  bookIndex: number;
  chapter: number;
}

export function parseScripture(text: string): ScriptureRef | null {
  if (!text) return null;
  SCRIPTURE_RE.lastIndex = 0;
  const m = SCRIPTURE_RE.exec(text);
  if (!m) return null;
  const idx = aliasToIndex.get(m[1].replace(/\s/g, ''));
  if (idx === undefined) return null;
  const chapter = Number(m[2]);
  if (!chapter) return null;
  return { book: BOOKS[idx][0], bookIndex: idx, chapter };
}

export function bookIndexOf(book: string | undefined): number {
  if (!book) return -1;
  return aliasToIndex.get(book.replace(/\s/g, '')) ?? -1;
}

// 저장된 book/chapter가 있으면 그것을, 없으면 구절 문자열에서 찾는다
export function scriptureRefOf(s: { book?: string; chapter?: number; scripture: string }): ScriptureRef | null {
  const idx = bookIndexOf(s.book);
  if (idx >= 0) return { book: BOOKS[idx][0], bookIndex: idx, chapter: s.chapter ?? 0 };
  return parseScripture(s.scripture);
}
