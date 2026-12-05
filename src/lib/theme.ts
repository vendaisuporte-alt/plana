// Tema claro/escuro da plataforma.
// A escolha é do usuário (Configurações → Aparência), guardada em
// localStorage e aplicada via data-theme no <html>. "sistema" segue o
// aparelho. O script inline no <head> (src/app/layout.tsx) aplica o tema
// antes da primeira pintura, para não piscar.
export type ThemeChoice = "sistema" | "claro" | "escuro";
export const THEME_KEY = "plana-tema";

export function getThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "claro" || v === "escuro" || v === "sistema") return v;
  } catch { /* sem acesso ao storage: segue o sistema */ }
  return "sistema";
}

export function resolveTheme(c: ThemeChoice): "light" | "dark" {
  if (c === "claro") return "light";
  if (c === "escuro") return "dark";
  if (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  return "light";
}

export function applyTheme(c: ThemeChoice) {
  if (typeof document === "undefined") return;
  const d = resolveTheme(c);
  document.documentElement.setAttribute("data-theme", d);
  document.documentElement.style.colorScheme = d;
  try { localStorage.setItem(THEME_KEY, c); } catch { /* ignora */ }
}

// Quando a escolha é "sistema", acompanha a troca claro/escuro do aparelho.
export function watchSystemTheme() {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => { if (getThemeChoice() === "sistema") applyTheme("sistema"); };
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
