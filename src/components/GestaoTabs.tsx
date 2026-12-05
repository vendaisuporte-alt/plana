"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

// Fase UX: só as abas da Gestão. O menu principal (navegação única) já vive
// no layout de /app — os atalhos duplicados (Funil, Projetos, Projetista…)
// foram removidos daqui para não existirem dois menus.
const ABAS: [string, string][] = [["/app/gestao", "Painel"], ["/app/gestao/clientes", "Clientes"], ["/app/gestao/fornecedores", "Fornecedores"], ["/app/gestao/compras", "Compras"], ["/app/gestao/financeiro", "Financeiro"]];

export default function GestaoTabs() {
  const p = usePathname() ?? "";
  const on = (h: string) => (h === "/app/gestao" ? p === h : p.startsWith(h));
  return <div className="gtabs" role="tablist" aria-label="Gestão">{ABAS.map(([h, l]) => <Link key={h} href={h} className={on(h) ? "on" : ""}>{l}</Link>)}</div>;
}
