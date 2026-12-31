'use client';

// 브라우저 기본 alert/prompt/confirm 대신 쓰는 앱 안의 확인창·입력창·선택창·알림
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type Req =
  | { kind: 'confirm'; title: string; message?: string; ok?: string; danger?: boolean; resolve: (v: boolean) => void }
  | { kind: 'prompt'; title: string; message?: string; value?: string; placeholder?: string; inputMode?: 'text' | 'numeric'; resolve: (v: string | null) => void }
  | { kind: 'choose'; title: string; message?: string; options: { value: string; label: string }[]; resolve: (v: string | null) => void };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

interface UI {
  confirm(o: { title: string; message?: string; ok?: string; danger?: boolean }): Promise<boolean>;
  prompt(o: { title: string; message?: string; value?: string; placeholder?: string; inputMode?: 'text' | 'numeric' }): Promise<string | null>;
  choose(o: { title: string; message?: string; options: { value: string; label: string }[] }): Promise<string | null>;
  toast(msg: string): void;
}

const Ctx = createContext<UI | null>(null);

export function useUI(): UI {
  const v = useContext(Ctx);
  if (!v) throw new Error('DialogProvider missing');
  return v;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<Req | null>(null);
  const [text, setText] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const open = useCallback(<T,>(r: DistributiveOmit<Req, 'resolve'>) => {
    return new Promise<T>((resolve) => {
      if (r.kind === 'prompt') setText(r.value ?? '');
      setReq({ ...r, resolve } as Req);
    });
  }, []);

  const [ui] = useState<UI>(() => ({
    confirm: (o) => open<boolean>({ kind: 'confirm', ...o }),
    prompt: (o) => open<string | null>({ kind: 'prompt', ...o }),
    choose: (o) => open<string | null>({ kind: 'choose', ...o }),
    toast: (msg) => {
      setToastMsg(msg);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToastMsg(null), 2600);
    },
  }));

  const close = (value: unknown) => {
    if (!req) return;
    (req.resolve as (v: unknown) => void)(value);
    setReq(null);
  };
  const cancelValue = req?.kind === 'confirm' ? false : null;

  return (
    <Ctx.Provider value={ui}>
      {children}
      {req && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onMouseDown={(e) => e.target === e.currentTarget && close(cancelValue)}
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-2xl p-5 pb-7 sm:pb-5 shadow-xl">
            <h2 className="text-base font-bold">{req.title}</h2>
            {req.message && <p className="text-sm text-stone-600 mt-1 whitespace-pre-line">{req.message}</p>}
            {req.kind === 'prompt' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  close(text);
                }}
              >
                <input
                  autoFocus
                  value={text}
                  inputMode={req.inputMode}
                  placeholder={req.placeholder}
                  onChange={(e) => setText(e.target.value)}
                  className="mt-3 w-full border border-stone-300 rounded-xl px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-amber-700"
                />
              </form>
            )}
            {req.kind === 'choose' ? (
              <div className="mt-3 flex flex-col max-h-[50vh] overflow-y-auto -mx-2">
                {req.options.map((o) => (
                  <button
                    key={o.value}
                    onClick={() => close(o.value)}
                    className="text-left px-3 py-3 rounded-xl hover:bg-stone-100 font-medium"
                  >
                    {o.label}
                  </button>
                ))}
                <button onClick={() => close(null)} className="text-left px-3 py-3 rounded-xl text-stone-500">
                  취소
                </button>
              </div>
            ) : (
              <div className="mt-4 flex justify-end gap-2">
                <button onClick={() => close(cancelValue)} className="px-4 py-2 rounded-xl text-sm font-semibold text-stone-600 hover:bg-stone-100">
                  취소
                </button>
                <button
                  onClick={() => close(req.kind === 'confirm' ? true : text)}
                  className={`px-4 py-2 rounded-xl text-sm font-bold text-white ${
                    req.kind === 'confirm' && req.danger ? 'bg-red-600' : 'bg-stone-900'
                  }`}
                >
                  {req.kind === 'confirm' ? req.ok ?? '확인' : '확인'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {toastMsg && (
        <div className="fixed z-50 left-1/2 -translate-x-1/2 bottom-24 md:bottom-8 bg-stone-900 text-white text-sm px-4 py-2.5 rounded-xl shadow-lg max-w-[90vw]" role="status">
          {toastMsg}
        </div>
      )}
    </Ctx.Provider>
  );
}
