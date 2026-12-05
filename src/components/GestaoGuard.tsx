"use client";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { db } from "@/lib/browser";
import { useGestaoOrg } from "@/lib/useGestaoOrg";
import { isOwner, normalizeRole } from "@/lib/rbac";

// Dono vê tudo; vendedor só Clientes. A trava de verdade dos lançamentos está no banco (RLS); isto evita telas vazias ou confusas.
export default function GestaoGuard({ children }: { children: ReactNode }) {
  const p = usePathname() ?? ""; const { org, ready } = useGestaoOrg(); const [role, setRole] = useState<string | null>(null); const [ok, setOk] = useState(false);
  useEffect(() => { if (!org) return; (async () => {
    const { data: s } = await db().auth.getSession();
    const r = await db().from("memberships").select("role").eq("org_id", org).eq("user_id", s.session?.user.id ?? "").maybeSingle();
    setRole(r.data?.role ?? null); setOk(true);
  })(); }, [org]);
  if (!ready || (org && !ok)) return <div>Carregando…</div>;
  // Papéis normalizados: memberships antigos com "owner"/"comercial" valem
  // como "dono"/"vendedor" — sem isso quem entrou por esses convites era
  // barrado aqui mesmo sendo da empresa.
  const liberado = isOwner(role) || (normalizeRole(role) === "vendedor" && p.startsWith("/app/gestao/clientes"));
  if (org && !liberado) return <div className="card">Esta área é restrita ao dono{normalizeRole(role) === "vendedor" ? " (vendedores acessam só a aba Clientes)" : ""}.</div>;
  return <>{children}</>;
}
