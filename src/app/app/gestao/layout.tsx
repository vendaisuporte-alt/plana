import GestaoGuard from "@/components/GestaoGuard";

// Correção: as abas da Gestão (GestaoTabs, em laranja) duplicavam o menu
// lateral principal, que já tem a seção Gestão. A navegação lateral é a
// única; este layout só mantém a guarda de permissão.
export default function GestaoLayout({ children }: { children: React.ReactNode }) {
  return <div className="w"><GestaoGuard>{children}</GestaoGuard></div>;
}
