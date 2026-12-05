"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

// Design system mínimo da Fase UX: toast (substitui alert() de sucesso),
// drawer lateral para cadastros e skeleton de carregamento.

type ToastKind = "ok" | "err";
type ToastFn = (msg: string, kind?: ToastKind) => void;
const ToastCtx = createContext<ToastFn>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; kind: ToastKind; id: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toast: ToastFn = useCallback((msg, kind = "ok") => {
    if (timer.current) clearTimeout(timer.current);
    setT({ msg, kind, id: Date.now() });
    timer.current = setTimeout(() => setT(null), 3200);
  }, []);
  return <ToastCtx.Provider value={toast}>{children}
    {t && <div key={t.id} className={`toast ${t.kind === "err" ? "err" : ""}`} role="status" aria-live="polite">
      <span aria-hidden>{t.kind === "err" ? "!" : "✓"}</span>{t.msg}</div>}
  </ToastCtx.Provider>;
}

export function Drawer({ open, title, subtitle, onClose, children, footer }: {
  open: boolean; title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return <div className="scrim" onClick={onClose} role="presentation">
    <div className="drawer" role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
      <div className="drawer-h"><div><h3 style={{ margin: 0 }}>{title}</h3>{subtitle && <p className="m" style={{ margin: "4px 0 0" }}>{subtitle}</p>}</div>
        <button className="s" onClick={onClose} aria-label="Fechar">×</button></div>
      <div className="drawer-b">{children}</div>
      {footer && <div className="drawer-f">{footer}</div>}
    </div>
  </div>;
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return <div className="skel-wrap" aria-label="Carregando"><div className="skel" style={{ width: "40%", height: 26 }} />
    {Array.from({ length: lines }).map((_, i) => <div key={i} className="skel" style={{ width: `${92 - i * 7}%` }} />)}
  </div>;
}
