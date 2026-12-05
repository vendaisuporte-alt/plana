import "./globals.css";
import { BRAND } from "@/lib/brand";
import ThemeInit from "@/components/ThemeInit";
// Aplica o tema salvo antes da primeira pintura (sem piscar): lê a escolha
// em localStorage ("plana-tema") e marca data-theme no <html>.
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("plana-tema")||"sistema";var d=t==="sistema"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t==="escuro"?"dark":"light";document.documentElement.setAttribute("data-theme",d);document.documentElement.style.colorScheme=d;}catch(e){}})();`;
export const metadata = { title: BRAND, icons: { icon: "/brand/favicon.ico", apple: "/brand/apple-touch-icon.png" } };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR"><head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#062351" />
    <link rel="preconnect" href="https://fonts.googleapis.com" /><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" />
    <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
  </head><body><ThemeInit />{children}</body></html>;
}
