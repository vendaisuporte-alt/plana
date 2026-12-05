import GestaoTabs from "@/components/GestaoTabs";
import GestaoGuard from "@/components/GestaoGuard";

// Fase UX: os estilos da Gestão (.gtabs, .kpi, .bar, .frow, .tag, .lnk)
// passaram para src/app/globals.css. Este layout só mantém as abas da
// Gestão e a guarda de permissão.
export default function GestaoLayout({ children }: { children: React.ReactNode }) {
  return <div className="w"><GestaoTabs /><GestaoGuard>{children}</GestaoGuard></div>;
}
