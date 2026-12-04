"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { db } from "@/lib/browser";

// Resolve a organização do usuário logado. Independente do useOrg/OrgCtx do app, para o módulo de gestão não quebrar se eles mudarem.
export function useGestaoOrg() {
  const r = useRouter(); const [org, setOrg] = useState<string | null>(null); const [ready, setReady] = useState(false);
  useEffect(() => { (async () => {
    const { data: s } = await db().auth.getSession(); if (!s.session) { r.push("/login"); return; }
    const { data } = await db().from("memberships").select("org_id").eq("user_id", s.session.user.id).limit(1);
    setOrg(data?.[0]?.org_id ?? null); setReady(true);
  })(); }, [r]);
  return { org, ready };
}
