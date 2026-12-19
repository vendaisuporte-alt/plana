"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { n2, fmtDecimalBR } from "@/lib/gestao";
import { fmtDataBR, parseDataBR } from "@/lib/prazos";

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
    // Erro técnico do banco (schema cache, relação inexistente, inglês cru
    // do PostgREST) nunca vai para a tela: o usuário lê português claro.
    const limpa = kind === "err" && /could not find|schema cache|relationship|does not exist|permission denied|violates|duplicate key|invalid input/i.test(msg)
      ? "Não foi possível concluir agora. Recarregue a página e tente de novo; se continuar, avise o suporte."
      : msg;
    setT({ msg: limpa, kind, id: Date.now() });
    // Erro fica mais tempo na tela (6 s): a mensagem de validação é longa
    // e precisa ser lida. Antes o toast era uma pílula (border-radius
    // 999px) e uma mensagem longa virava um bloco vermelho enorme.
    timer.current = setTimeout(() => setT(null), kind === "err" ? 6000 : 3200);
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

// Decimal: campo numérico que aceita "2,5" e "2.5" e exibe o que foi digitado.
// O número só é confirmado ao sair do campo (ou com Enter). Um input
// controlado com estado numérico engolia o separador enquanto se digitava:
// "2," virava 2 e a tela voltava a mostrar "2", então o "5" digitado em
// seguida virava "25" — o preço da bancada chegava a 10× o certo.
// `nullable`: vazio confirma null em vez de 0 (ex.: valor não lido da NF).
export function DecimalInput({ value, onChange, placeholder, ariaLabel, nullable, decimais }: {
  value: number | null; onChange: (n: number | null) => void; placeholder?: string; ariaLabel?: string; nullable?: boolean;
  // decimais: quando informado, o valor exibido tem sempre essas casas
  // (ex.: 189,90 em vez de 189,9) — para campos de dinheiro, como os
  // valores da revisão da NF. Sem ele, o comportamento não muda.
  decimais?: number;
}) {
  const fmt = (v: number | null) => fmtDecimalBR(v, decimais);
  const [text, setText] = useState(() => fmt(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(fmt(value)); }, [value, focused]);
  const commit = () => {
    setFocused(false);
    if (nullable && !text.trim()) { onChange(null); setText(""); return; }
    const n = n2(text); onChange(n); setText(fmt(n));
  };
  return <input value={text} inputMode="decimal" placeholder={placeholder} aria-label={ariaLabel}
    onChange={e => setText(e.target.value)} onFocus={() => setFocused(true)} onBlur={commit}
    onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}

// Data: campo de texto que aceita "20/01/2027" e grava ISO "2027-01-20".
// Mesmo padrão do DecimalInput (texto enquanto se digita, confirmação
// ao sair do campo). O `<input type="date">` nativo interpreta os
// dígitos na ordem dos segmentos do navegador — digitando uma data
// pt-BR num navegador com outra ordem, o ano recebia só parte dos
// dígitos e a data virava 20/01/0002 (bug do teste de 6 dez 2026). Aqui
// o parsing é explícito e validado (parseDataBR, src/lib/prazos.ts):
// data inválida não grava nada — o campo volta ao valor anterior e
// avisa via onInvalid, em vez de guardar um ano 0002 no banco.
export function DataInput({ value, onChange, placeholder, ariaLabel, onInvalid }: {
  value: string | null; onChange: (iso: string | null) => void; placeholder?: string; ariaLabel?: string; onInvalid?: (texto: string) => void;
}) {
  const fmt = (iso: string | null) => (iso ? fmtDataBR(iso) : "");
  const [text, setText] = useState(() => fmt(value));
  const [focused, setFocused] = useState(false);
  const [erro, setErro] = useState(false);
  useEffect(() => { if (!focused) { setText(fmt(value)); setErro(false); } }, [value, focused]);
  const commit = () => {
    setFocused(false);
    const t = text.trim();
    if (!t) { setErro(false); onChange(null); setText(""); return; }
    const iso = parseDataBR(t);
    if (iso) { setErro(false); onChange(iso); setText(fmt(iso)); }
    else { setErro(true); setText(fmt(value)); onInvalid?.(t); }
  };
  return <input value={text} inputMode="numeric" placeholder={placeholder ?? "DD/MM/AAAA"} aria-label={ariaLabel}
    aria-invalid={erro} style={erro ? { borderColor: "var(--bad)" } : undefined}
    onChange={e => { setText(e.target.value); setErro(false); }} onFocus={() => setFocused(true)} onBlur={commit}
    onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}
