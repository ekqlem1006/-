'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from './AppContext';
import { useUI } from './Dialogs';
import { Icon } from './Icon';
import { ensureHtml, sanitizeHtml } from '@/lib/content';
import { markOutlineHtml, outlineTitles } from '@/lib/outline';
import type { Sermon } from '@/lib/types';

const HEADER_H = 56;

function readNum(key: string, def: number): number {
  if (typeof localStorage === 'undefined') return def;
  const n = Number(localStorage.getItem(key));
  return Number.isFinite(n) && n > 0 ? n : def;
}

function fmt(sec: number): string {
  const a = Math.abs(sec);
  return `${sec < 0 ? '+' : ''}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

type WakeLockSentinelLike = { release(): Promise<void>; addEventListener(t: 'release', f: () => void): void };

// 강단 모드: 큰 글씨, 대지별 넘기기, 목표 시간 카운트다운, 화면 꺼짐 방지
export function Pulpit({ sermon }: { sermon: Sermon }) {
  const app = useApp();
  const ui = useUI();
  const [font, setFont] = useState(() => readNum(`pulpit_font:${app.uid}`, 26));
  const [targetMin, setTargetMin] = useState(() => readNum(`pulpit_target_min:${app.uid}`, 25));
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [section, setSection] = useState(-1);
  const [progress, setProgress] = useState(0);
  const [wake, setWake] = useState<'on' | 'off' | 'unsupported'>('off');
  const bodyRef = useRef<HTMLDivElement | null>(null);

  const html = useMemo(() => sanitizeHtml(markOutlineHtml(ensureHtml(sermon.content))), [sermon.content]);
  const headings = useMemo(() => outlineTitles(ensureHtml(sermon.content)), [sermon.content]);

  useEffect(() => {
    localStorage.setItem(`pulpit_font:${app.uid}`, String(font));
  }, [font, app.uid]);
  useEffect(() => {
    localStorage.setItem(`pulpit_target_min:${app.uid}`, String(targetMin));
  }, [targetMin, app.uid]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  // 화면 꺼짐 방지 (지원하는 브라우저에서만). 앱을 다시 보면 다시 요청한다.
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLockSentinelLike> } };
    if (!nav.wakeLock) {
      queueMicrotask(() => setWake('unsupported'));
      return;
    }
    let lock: WakeLockSentinelLike | null = null;
    let alive = true;
    const request = async () => {
      try {
        lock = await nav.wakeLock!.request('screen');
        if (!alive) return void lock.release();
        setWake('on');
        lock.addEventListener('release', () => alive && setWake('off'));
      } catch {
        setWake('off');
      }
    };
    request();
    const onVis = () => document.visibilityState === 'visible' && request();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release();
    };
  }, []);

  const h3s = () => Array.from(bodyRef.current?.querySelectorAll('h3') ?? []);

  const onScroll = useCallback(() => {
    const list = Array.from(bodyRef.current?.querySelectorAll('h3') ?? []);
    let cur = -1;
    list.forEach((h, i) => {
      if (h.getBoundingClientRect().top <= HEADER_H + 24) cur = i;
    });
    setSection(cur);
    const max = document.documentElement.scrollHeight - window.innerHeight;
    setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 1);
  }, []);

  useEffect(() => {
    const raf = requestAnimationFrame(onScroll); // 그려진 뒤 현재 대지 계산
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
    };
  }, [html, font, onScroll]);

  const goSection = (i: number) => {
    const list = h3s();
    if (!list.length) {
      window.scrollBy({ top: (i > section ? 1 : -1) * window.innerHeight * 0.8, behavior: 'smooth' });
      return;
    }
    const target = Math.max(-1, Math.min(list.length - 1, i));
    if (target === -1) window.scrollTo({ top: 0, behavior: 'smooth' });
    else window.scrollTo({ top: list[target].getBoundingClientRect().top + window.scrollY - HEADER_H - 8, behavior: 'smooth' });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goSection(section + 1);
      if (e.key === 'ArrowLeft') goSection(section - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const timerMenu = async () => {
    const c = await ui.choose({
      title: `목표 ${targetMin}분 · 지난 시간 ${fmt(elapsed).replace('+', '')}`,
      options: [
        { value: 'target', label: '목표 시간 바꾸기' },
        { value: 'reset', label: '처음부터 다시' },
      ],
    });
    if (c === 'reset') {
      setRunning(false);
      setElapsed(0);
    }
    if (c === 'target') {
      const v = await ui.prompt({ title: '목표 시간 (분)', value: String(targetMin), inputMode: 'numeric' });
      const n = parseInt(v ?? '', 10);
      if (n > 0 && n < 300) setTargetMin(n);
    }
  };

  const remain = targetMin * 60 - elapsed;
  const label = headings.length ? (section >= 0 ? `${headings[section]} (${section + 1}/${headings.length})` : '시작') : sermon.title;

  return (
    <div className="pulpit min-h-dvh bg-stone-950 text-stone-100">
      <header className="fixed top-0 inset-x-0 z-20 bg-stone-950/95 backdrop-blur border-b border-stone-800" style={{ height: HEADER_H }}>
        <div className="max-w-4xl mx-auto h-full flex items-center gap-2 px-3">
          <button onClick={() => app.go(`/s/${sermon.id}`)} className="p-2 rounded-lg bg-stone-800" aria-label="편집으로">
            <Icon name="back" />
          </button>
          <span className="flex-1 min-w-0 truncate text-sm text-stone-400">{label}</span>
          <button onClick={timerMenu} className={`font-mono text-xl font-extrabold tabular-nums ${remain < 0 ? 'text-red-400' : remain < 120 ? 'text-orange-300' : 'text-yellow-300'}`}>
            {fmt(remain)}
          </button>
          <button onClick={() => setRunning((r) => !r)} className={`p-2 rounded-lg ${running ? 'bg-stone-800' : 'bg-emerald-700'}`} aria-label={running ? '일시정지' : '시작'}>
            <Icon name={running ? 'pause' : 'play'} />
          </button>
        </div>
        <div className="h-0.5 bg-stone-800">
          <div className="h-full bg-yellow-300" style={{ width: `${progress * 100}%` }} />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-5 md:px-10 pb-40" style={{ paddingTop: HEADER_H + 24 }}>
        <h1 className="text-3xl md:text-4xl font-extrabold text-white">{sermon.title || '제목 없음'}</h1>
        {sermon.scripture && <p className="mt-2 text-yellow-300 font-semibold">{sermon.scripture}</p>}
        <div ref={bodyRef} className="sermon-doc pulpit-doc mt-8" style={{ fontSize: font, lineHeight: 1.9 }} dangerouslySetInnerHTML={{ __html: html || '<p>원고가 없습니다.</p>' }} />
      </main>

      <footer className="fixed bottom-0 inset-x-0 z-20 bg-stone-950/95 backdrop-blur border-t border-stone-800 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-4xl mx-auto flex items-center gap-2 px-3 py-2">
          <button onClick={() => goSection(section - 1)} className="flex items-center gap-1 px-3 py-2.5 rounded-xl bg-stone-800 text-sm font-bold">
            <Icon name="back" size={14} /> 이전{headings.length ? ' 대지' : ''}
          </button>
          <div className="flex-1 flex flex-col items-center text-[11px] text-stone-400 leading-tight">
            <div className="flex items-center gap-1">
              <button onClick={() => setFont((f) => Math.max(16, f - 2))} className="w-8 h-7 rounded bg-stone-800 text-stone-200" aria-label="글자 작게">
                가−
              </button>
              <span className="w-6 text-center">{font}</span>
              <button onClick={() => setFont((f) => Math.min(56, f + 2))} className="w-8 h-7 rounded bg-stone-800 text-stone-200" aria-label="글자 크게">
                가+
              </button>
            </div>
            <span className="mt-0.5 flex items-center gap-1">
              <Icon name="sun" size={11} />
              {wake === 'on' ? '화면 켜짐 유지 중' : wake === 'unsupported' ? '화면 켜짐 유지 미지원 브라우저' : '화면 켜짐 유지 꺼짐'}
            </span>
          </div>
          <button onClick={() => goSection(section + 1)} className="flex items-center gap-1 px-3 py-2.5 rounded-xl bg-stone-800 text-sm font-bold">
            다음{headings.length ? ' 대지' : ''} <Icon name="next" size={14} />
          </button>
        </div>
      </footer>
    </div>
  );
}
