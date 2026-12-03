import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
// Cliente com o JWT do usuário: o RLS do banco faz o isolamento entre empresas.
export function userClient(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "");
  if (!token) return null;
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
}
