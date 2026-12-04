"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ABAS: [string, string][] = [["/app/gestao", "Painel"], ["/app/gestao/clientes", "Clientes"], ["/app/gestao/fornecedores", "Fornecedores"], ["/app/gestao/compras", "Compras"], ["/app/gestao/financeiro", "Financeiro"]];
const ATALHOS: [string, string][] = [["/app", "Funil"], ["/app/projetos", "Projetos"], ["/app/projetista", "Projetista"], ["/app/resultados", "Resultados"], ["/app/equipe", "Equipe"]];

export default function GestaoTabs() {
  const p = usePathname() ?? "";
  const on = (h: string) => (h === "/app/gestao" ? p === h : p.startsWith(h));
  return <div style={{ marginBottom: 12 }}>
    <div className="m" style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 6 }}>{ATALHOS.map(([h, l]) => <Link key={h} href={h}>{l}</Link>)}</div>
    <div className="gtabs">{ABAS.map(([h, l]) => <Link key={h} href={h} className={on(h) ? "on" : ""}>{l}</Link>)}</div>
  </div>;
}
