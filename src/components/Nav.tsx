import Link from "next/link";
export default function Nav() { return <p style={{ display: "flex", gap: 14 }}><Link href="/app">Funil</Link><Link href="/app/resultados">Resultados</Link><Link href="/app/equipe">Equipe</Link></p>; }
