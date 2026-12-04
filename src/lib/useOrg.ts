"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { db } from "@/lib/browser";
export function useOrg() {
  const r = useRouter(); const [s, setS] = useState<{ org: string; role: string } | null>(null); const [ready, setReady] = useState(false);
  useEffect(() => { (async () => {
    const { data: x } = await db().auth.getSession(); if (!x.session) { r.push("/login"); return; }
    const m = (await db().from("memberships").select("org_id,role").eq("user_id", x.session.user.id).limit(1)).data?.[0];
    setS(m ? { org: m.org_id, role: m.role } : null); setReady(true);
  })(); }, [r]);
  return { org: s?.org, role: s?.role, ready };
}
