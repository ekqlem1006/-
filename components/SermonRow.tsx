'use client';

import { useApp } from './AppContext';
import { Icon } from './Icon';
import { dateLabel } from '@/lib/dates';
import { STATUS_LABEL, type Sermon } from '@/lib/types';
import type { ReactNode } from 'react';

const STATUS_STYLE = {
  draft: 'bg-indigo-50 text-indigo-700',
  ready: 'bg-amber-100 text-amber-800',
  preached: 'bg-emerald-50 text-emerald-700',
} as const;

export function StatusPill({ status }: { status?: Sermon['status'] }) {
  if (!status) return null;
  return <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function SermonRow({
  s,
  selected,
  onToggle,
  extra,
  showCategory = true,
}: {
  s: Sermon;
  selected?: boolean;
  onToggle?: () => void; // 있으면 선택 모드
  extra?: ReactNode;
  showCategory?: boolean;
}) {
  const app = useApp();
  return (
    <div
      className={`flex items-start gap-3 px-3 py-3 rounded-xl border cursor-pointer transition ${
        selected ? 'border-[#7c2d12] bg-orange-50' : 'border-stone-200 bg-white hover:border-stone-300'
      }`}
      onClick={() => (onToggle ? onToggle() : app.go(`/s/${s.id}`))}
    >
      {onToggle && (
        <span
          className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center ${
            selected ? 'bg-[#7c2d12] border-[#7c2d12] text-white' : 'border-stone-300'
          }`}
          aria-hidden
        >
          {selected && <Icon name="check" size={14} />}
        </span>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <StatusPill status={s.status} />
          <p className="font-bold text-sm truncate">{s.title || '제목 없음'}</p>
        </div>
        <p className="text-xs text-stone-500 mt-0.5 truncate">
          {[dateLabel(s), s.scripture, showCategory ? app.catName(s.category) : null].filter(Boolean).join(' · ')}
        </p>
        {extra}
      </div>
    </div>
  );
}
