'use client';

import { createContext, useContext } from 'react';
import type { Repo } from '@/lib/repo';
import type { Category, Sermon, SermonPatch } from '@/lib/types';

export interface SyncState {
  online: boolean;
  pending: boolean;
  loaded: boolean;
}

export interface AppData {
  repo: Repo;
  all: Sermon[]; // 휴지통 포함
  live: Sermon[]; // 휴지통 제외
  categories: Category[];
  categoriesLoaded: boolean; // false면 분류 저장 금지 (불러오기 전 덮어쓰기 방지)
  catName(id: string): string;
  sync: SyncState;
  go(path: string): void;
  newSermon(init?: SermonPatch): Promise<void>;
  duplicate(s: Sermon): Promise<void>;
  update(id: string, patch: SermonPatch): void;
  moveTo(ids: string[]): Promise<boolean>;
  trash(ids: string[]): Promise<boolean>;
  restore(ids: string[]): void;
  deleteForever(id: string): Promise<boolean>;
  print(s: Sermon): void;
  signOut?: () => void;
  uid: string;
  userEmail?: string;
}

export const AppCtx = createContext<AppData | null>(null);

export function useApp(): AppData {
  const v = useContext(AppCtx);
  if (!v) throw new Error('AppCtx missing');
  return v;
}
