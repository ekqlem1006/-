'use client';

import { useEffect, useState } from 'react';
import { useApp } from './AppContext';
import { Icon } from './Icon';
import { ensureHtml, sanitizeHtml, toLines } from '@/lib/content';
import type { Version } from '@/lib/types';

const REASON: Record<Version['reason'], string> = {
  auto: '고치기 전',
  'before-remote': '다른 기기 내용을 받기 전',
  conflict: '동시 편집 때 남긴 내용',
  'before-restore': '되돌리기 전',
};

function when(iso: string): string {
  return new Date(iso).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function VersionsSheet({ sermonId, onClose, onRestore }: { sermonId: string; onClose: () => void; onRestore: (v: Version) => void }) {
  const app = useApp();
  const [list, setList] = useState<Version[] | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState<Version | null>(null);

  useEffect(() => {
    app.repo
      .listVersions(sermonId)
      .then(setList)
      .catch(() => setError(true));
  }, [app.repo, sermonId]);

  return (
    <div className="fixed inset-0 z-40 bg-black/40 flex items-end md:items-center justify-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full md:max-w-2xl h-[85dvh] md:h-[80vh] bg-white rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-stone-200">
          {open && (
            <button onClick={() => setOpen(null)} className="p-1" aria-label="목록으로">
              <Icon name="back" />
            </button>
          )}
          <h2 className="font-bold flex-1">{open ? when(open.savedAt) : '버전 기록'}</h2>
          <button onClick={onClose} className="p-1" aria-label="닫기">
            <Icon name="x" />
          </button>
        </div>
        {open ? (
          <>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <p className="text-lg font-bold">{open.title || '제목 없음'}</p>
              <p className="text-sm text-stone-500 mb-3">{open.scripture}</p>
              <div className="sermon-doc text-[15px] leading-relaxed" dangerouslySetInnerHTML={{ __html: sanitizeHtml(ensureHtml(open.content)) }} />
            </div>
            <div className="p-3 border-t border-stone-200 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button onClick={() => onRestore(open)} className="w-full py-3 rounded-xl bg-stone-900 text-white font-bold">
                이 버전으로 되돌리기
              </button>
            </div>
          </>
        ) : (
          <div className="flex-1 overflow-y-auto">
            {error && <p className="p-6 text-sm text-stone-500">버전 기록을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.</p>}
            {!error && list === null && <p className="p-6 text-sm text-stone-500">불러오는 중…</p>}
            {list?.length === 0 && (
              <p className="p-6 text-sm text-stone-500">아직 버전 기록이 없습니다. 원고를 고치기 시작하면 고치기 전 내용이 여기에 남습니다.</p>
            )}
            {list?.map((v) => (
              <button key={v.id} onClick={() => setOpen(v)} className="w-full text-left px-4 py-3 border-b border-stone-100 hover:bg-stone-50">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm">{when(v.savedAt)}</span>
                  <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-stone-100 text-stone-600">{REASON[v.reason] ?? v.reason}</span>
                </div>
                <p className="text-xs text-stone-500 truncate mt-0.5">{toLines(v.content).replace(/\s+/g, ' ').slice(0, 90)}</p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
