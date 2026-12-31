'use client';

import { useApp } from './AppContext';
import { SyncBadge } from './App';
import { Icon } from './Icon';
import { SermonRow, StatusPill } from './SermonRow';
import { addDays, daysBetween, normalizeDate, shortDate, todayKST, weekdayOf } from '@/lib/dates';
import type { Sermon } from '@/lib/types';

function dday(d: string, today: string): string {
  const n = daysBetween(today, d);
  return n === 0 ? '오늘' : n === 1 ? '내일' : `${n}일 뒤`;
}

export function Home() {
  const app = useApp();
  const today = todayKST();
  const weekEnd = addDays(today, 6);
  const nextSunday = addDays(today, (7 - weekdayOf(today)) % 7 || 7);

  const { thisWeek, upcoming, undated, recent } = (() => {
    // 이번 주·다가오는 설교는 설교일(preachAt)이 있는 글만. 기록일만 있는 글은 '최근에 고친 글'로
    const withDate = app.live.map((s) => ({ s, d: normalizeDate(s.preachAt) }));
    const byDate = (a: { d: string | null }, b: { d: string | null }) => (a.d ?? '').localeCompare(b.d ?? '');
    const thisWeek = withDate.filter((x) => x.d && x.d >= today && x.d <= weekEnd).sort(byDate);
    const upcoming = withDate.filter((x) => x.d && x.d > weekEnd).sort(byDate).slice(0, 8);
    const undated = withDate.filter((x) => !x.d && (x.s.status === 'draft' || x.s.status === 'ready')).map((x) => x.s).slice(0, 8);
    const shown = new Set([...thisWeek, ...upcoming].map((x) => x.s.id).concat(undated.map((s) => s.id)));
    const recent = [...app.live]
      .filter((s) => !shown.has(s.id))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 5);
    return { thisWeek, upcoming, undated, recent };
  })();

  return (
    <div className="max-w-3xl mx-auto px-4 md:px-8 pt-5 pb-28 md:pb-10">
      <header className="flex items-end justify-between">
        <div>
          <p className="text-xs text-stone-500">
            {shortDate(today)} ~ {shortDate(weekEnd)}
          </p>
          <h1 className="text-2xl font-extrabold">이번 주 설교</h1>
        </div>
        <div className="md:hidden">
          <SyncBadge sync={app.sync} />
        </div>
      </header>

      <section className="mt-4 flex flex-col gap-3">
        {thisWeek.length === 0 && (
          <div className="rounded-2xl border border-dashed border-stone-300 p-5 text-sm text-stone-600">
            이번 주에 예정된 설교가 없습니다. 원고에서 <b>설교일</b>을 넣으면 여기에 나타납니다.
            <button
              onClick={() => app.newSermon({ preachAt: nextSunday })}
              className="mt-3 flex items-center gap-1.5 rounded-xl bg-[#7c2d12] text-white font-bold px-4 py-2.5"
            >
              <Icon name="plus" /> {shortDate(nextSunday)} 설교 만들기
            </button>
          </div>
        )}
        {thisWeek.map(({ s, d }, i) => (
          <WeekCard key={s.id} s={s} d={d!} today={today} main={i === 0} />
        ))}
      </section>

      {upcoming.length > 0 && (
        <Section title="다가오는 설교">
          {upcoming.map(({ s }) => (
            <SermonRow key={s.id} s={s} />
          ))}
        </Section>
      )}
      {undated.length > 0 && (
        <Section title="설교일을 정하지 않은 원고">
          {undated.map((s) => (
            <SermonRow key={s.id} s={s} />
          ))}
        </Section>
      )}
      {recent.length > 0 && (
        <Section
          title="최근에 고친 글"
          action={
            <button onClick={() => app.go('/library')} className="text-xs font-semibold text-[#7c2d12]">
              서재에서 모두 보기 ›
            </button>
          }
        >
          {recent.map((s) => (
            <SermonRow key={s.id} s={s} />
          ))}
        </Section>
      )}
      {app.sync.loaded && app.live.length === 0 && (
        <p className="mt-10 text-center text-sm text-stone-500">아직 설교가 없습니다. 새 설교를 눌러 시작하세요.</p>
      )}
      {/* 휴대폰: 계정과 로그아웃 (컴퓨터는 왼쪽 메뉴 아래) */}
      {app.signOut && (
        <p className="md:hidden mt-12 text-center text-[11px] text-stone-400 break-all">
          {app.userEmail}
          <button onClick={app.signOut} className="ml-2 underline">
            로그아웃
          </button>
        </p>
      )}
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-bold text-stone-500">{title}</h2>
        {action}
      </div>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

function WeekCard({ s, d, today, main }: { s: Sermon; d: string; today: string; main: boolean }) {
  const app = useApp();
  return (
    <div
      onClick={() => app.go(`/s/${s.id}`)}
      className={`rounded-2xl p-4 cursor-pointer ${main ? 'bg-[#7c2d12] text-white shadow-md' : 'bg-white border border-orange-100'}`}
    >
      <div className="flex items-center gap-2 text-xs">
        <StatusPill status={s.status} />
        <span className={main ? 'text-orange-100' : 'text-stone-500'}>
          {shortDate(d)} · {dday(d, today)} · {app.catName(s.category)}
        </span>
      </div>
      <p className={`mt-1 font-extrabold ${main ? 'text-lg' : 'text-base'}`}>{s.title || '제목 없음'}</p>
      {s.scripture && <p className={`text-sm ${main ? 'text-orange-100' : 'text-stone-500'}`}>{s.scripture}</p>}
      <div className="mt-3 flex gap-2">
        <button
          onClick={(e) => {
            e.stopPropagation();
            app.go(`/s/${s.id}/pulpit`);
          }}
          className={`flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-lg ${main ? 'bg-white/15' : 'bg-stone-100'}`}
        >
          <Icon name="play" size={12} /> 강단에서 보기
        </button>
      </div>
    </div>
  );
}
