"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { db } from "@/lib/browser";
import { useOrg } from "@/lib/useOrg";
import { resolveOrg } from "@/lib/org";

// Fase UX: usa a organização já resolvida pelo layout (/app) sempre que
// disponível, em vez de refazer a consulta de sessão + memberships em cada
// página da Gestão. O caminho próprio só existe como fallback, para o
// módulo não quebrar se for renderizado fora do layout do app.
export function useGestaoOrg() {
  const ctx = useOrg();
  const r = useRouter(); const [org, setOrg] = useState<string | null>(null); const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ctx.ready && ctx.org) { setOrg(ctx.org); setReady(true); return; }
    if (ctx.ready && !ctx.org) { setOrg(null); setReady(true); return; }
    (async () => {
      const { data: s } = await db().auth.getSession(); if (!s.session) { r.push("/login"); return; }
      // Mesmo critério determinístico do layout (src/lib/org.ts): sem
      // ordem, o limit(1) podia devolver qualquer empresa do usuário.
      const pick = await resolveOrg(db(), s.session.user.id).catch(() => null);
      setOrg(pick?.org ?? null); setReady(true);
    })();
  }, [ctx.ready, ctx.org, r]);
  return { org: org ?? ctx.org ?? null, ready: ready || ctx.ready };
}
