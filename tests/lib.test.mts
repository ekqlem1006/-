import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseScripture, scriptureRefOf } from '../lib/scripture.ts';
import { ensureHtml, legacyMarksToHtml, toPlainText, sanitizeHtml } from '../lib/content.ts';
import { mergeRemote, shouldKeepBeforeAdopt } from '../lib/conflict.ts';
import { normalizeDate, todayKST, sermonDate, sermonDateInfo, dateLabel, addDays } from '../lib/dates.ts';

test('구절 인식: 전체 이름, 약어, 띄어쓰기, 숫자 표기', () => {
  const cases: [string, string, number][] = [
    ['로마서 8:1-2', '로마서', 8],
    ['롬8:1', '로마서', 8],
    ['요한복음 3장 16절', '요한복음', 3],
    ['요 3:16', '요한복음', 3],
    ['요한일서 1:5-7', '요한일서', 1],
    ['요한1서 4:7', '요한일서', 4],
    ['요1 1:5', '요한일서', 1],
    ['고린도 전서 13:4-7', '고린도전서', 13],
    ['고전13:4', '고린도전서', 13],
    ['시 23편', '시편', 23],
    ['시편 100:1-5', '시편', 100],
    ['삼상17:45', '사무엘상', 17],
    ['사무엘 상 17:45', '사무엘상', 17],
    ['(마 5:3-12)', '마태복음', 5],
    ['본문: 데살로니가전서 5:17', '데살로니가전서', 5],
    ['계 21:1', '요한계시록', 21],
    ['예레미야애가 3:22', '예레미야애가', 3],
  ];
  for (const [input, book, chapter] of cases) {
    const r = parseScripture(input);
    assert.ok(r, `인식 실패: ${input}`);
    assert.equal(r.book, book, input);
    assert.equal(r.chapter, chapter, input);
  }
});

test('구절 인식: 성경 구절이 아닌 글은 null', () => {
  for (const input of ['', '감사 설교', '필요 3가지', '마가 1:1', '2026년 송구영신']) {
    assert.equal(parseScripture(input), null, input);
  }
});

test('저장된 book/chapter가 있으면 그것을 쓴다', () => {
  const r = scriptureRefOf({ book: '시편', chapter: 1, scripture: '로마서 8:1' });
  assert.equal(r?.book, '시편');
  assert.equal(r?.chapter, 1);
});

test('옛 원고: 평문과 ==형광펜== 3색을 HTML로', () => {
  const html = legacyMarksToHtml('첫 줄 ==노랑==\n==y:노랑2== ==g:초록== ==p:분홍==\n<b>태그</b> & 기호');
  assert.equal(
    html,
    '첫 줄 <mark class="hl-yellow">노랑</mark><br>' +
      '<mark class="hl-yellow">노랑2</mark> <mark class="hl-green">초록</mark> <mark class="hl-pink">분홍</mark><br>' +
      '&lt;b&gt;태그&lt;/b&gt; &amp; 기호'
  );
});

test('옛 원고: 여러 줄에 걸친 형광펜', () => {
  assert.equal(legacyMarksToHtml('==g:한 줄\n두 줄=='), '<mark class="hl-green">한 줄<br>두 줄</mark>');
});

test('HTML 원고(표 포함)는 그대로 둔다', () => {
  const html =
    '<mark class="hl-pink">강조</mark><table class="sermon-table"><tbody><tr><td>가</td></tr></tbody></table>';
  assert.equal(ensureHtml(html), html);
  assert.equal(ensureHtml(''), '');
});

test('평문 변환은 &amp;를 한 번만 푼다', () => {
  assert.equal(toPlainText('a&amp;lt;b <mark>c</mark>&nbsp;d'), 'a&lt;b c d');
});

test('보기 화면용 정리: 스크립트와 이벤트 속성 제거', () => {
  const out = sanitizeHtml('<p onclick="x()">가</p><script>alert(1)</script><img src=x onerror=alert(1)>');
  assert.ok(!/script|onclick|onerror/i.test(out), out);
  assert.ok(out.includes('<p>가</p>'));
});

test('동시 편집: 자기 쓰기와 같은 상태면 아무 일도 없다', () => {
  const base = { title: 'A', content: '<p>1</p>', tags: ['x'] };
  assert.deepEqual(mergeRemote(base, { ...base }, ['content']), { conflicts: [], adopt: [] });
});

test('동시 편집: 다른 기기가 다른 필드를 바꾸면 받아들인다', () => {
  const base = { title: 'A', content: '1', status: 'draft' };
  const remote = { title: 'A', content: '1', status: 'ready' };
  assert.deepEqual(mergeRemote(base, remote, ['content']), { conflicts: [], adopt: ['status'] });
});

test('동시 편집: 고치는 중인 필드를 다른 기기가 바꾸면 충돌', () => {
  const base = { title: 'A', content: '1' };
  const remote = { title: 'A', content: '2 (휴대폰)' };
  const r = mergeRemote(base, remote, ['content']);
  assert.deepEqual(r.conflicts, ['content']);
});

test('동시 편집: 고치지 않던 원고가 바뀌면 받아들이고 이전 원고를 버전으로 남긴다', () => {
  const base = { content: '데스크톱 원고' };
  const remote = { content: '휴대폰 원고' };
  assert.deepEqual(mergeRemote(base, remote, []), { conflicts: [], adopt: ['content'] });
  assert.equal(shouldKeepBeforeAdopt(base, remote), true);
  assert.equal(shouldKeepBeforeAdopt({ content: '' }, remote), false);
});

test('동시 편집: 태그 배열은 내용으로 비교', () => {
  assert.deepEqual(mergeRemote({ tags: ['a'] }, { tags: ['a'] }, []).adopt, []);
  assert.deepEqual(mergeRemote({ tags: undefined }, { tags: [] }, []).adopt, []);
});

test('날짜: 한국 시간 기준 오늘', () => {
  // UTC 12/30 16:00 = 한국 12/31 01:00
  assert.equal(todayKST(new Date('2026-12-30T16:00:00Z')), '2026-12-31');
  assert.equal(todayKST(new Date('2026-12-30T14:59:00Z')), '2026-12-30');
});

test('날짜: 자유 입력 날짜 읽기', () => {
  assert.equal(normalizeDate('2026.09.20'), '2026-09-20');
  assert.equal(normalizeDate('2026. 9. 2'), '2026-09-02');
  assert.equal(normalizeDate('2026-12-27'), '2026-12-27');
  assert.equal(normalizeDate('2026년 1월 3일'), '2026-01-03');
  assert.equal(normalizeDate('20260920'), '2026-09-20');
  assert.equal(normalizeDate('2026-02-30'), null);
  assert.equal(normalizeDate('주일'), null);
  assert.equal(sermonDate({ preachAt: '2027-01-03', date: '2026.12.01' }), '2027-01-03');
  assert.equal(sermonDate({ date: '2026.12.01' }), '2026-12-01');
  assert.equal(addDays('2026-12-30', 5), '2027-01-04');
});

test('날짜: 설교일이 없으면 기록일로 구분', () => {
  assert.deepEqual(sermonDateInfo({ preachAt: '2027-01-03', recordDate: '2026-12-01', date: '' }), { date: '2027-01-03', kind: 'preach' });
  assert.deepEqual(sermonDateInfo({ recordDate: '2026-11-15', date: '2026.10.01' }), { date: '2026-11-15', kind: 'record' });
  assert.deepEqual(sermonDateInfo({ date: '2026.10.01' }), { date: '2026-10-01', kind: 'record' });
  assert.equal(sermonDateInfo({ date: '' }), null);
  assert.equal(dateLabel({ preachAt: '2027-01-03', date: '' }, '2027-01-01'), '1.3(주일)');
  assert.equal(dateLabel({ recordDate: '2026-11-15', date: '' }, '2026-12-31'), '기록 11.15');
});

test('예전 공개 앱 글: 새 필드 없이 그대로 읽고, 직접 정한 순서를 지킨다', async () => {
  const { toSermon } = await import('../lib/repo.ts');
  const { byOrder } = await import('../lib/types.ts');
  const old = { title: '옛 글', date: '2026-10-01', scripture: '요 3:16', content: '==믿음==', category: 'sunday', updatedAt: '2026-10-01T00:00:00Z', order: -5 };
  const s = toSermon('x', old);
  assert.deepEqual(s, { id: 'x', ...old });
  assert.equal(sermonDate(s), '2026-10-01');
  const list = [
    { id: 'n', updatedAt: '2026-12-01' },
    { id: 'b', order: 1, updatedAt: '2026-01-01' },
    { id: 'a', order: 0, updatedAt: '2026-01-01' },
    { id: 'm', updatedAt: '2026-12-02' },
  ].sort(byOrder);
  assert.deepEqual(list.map((x) => x.id), ['a', 'b', 'm', 'n']);
});
