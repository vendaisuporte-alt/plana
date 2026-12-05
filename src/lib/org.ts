// Resolução da empresa (org) do usuário logado.
//
// Bug encontrado no reteste de 5 dez 2026: o usuário é dono de 4 empresas
// no banco (3 vazias, criadas em 4 dez, provavelmente sem querer na
// configuração inicial) e o layout escolhia a empresa com
// `memberships ... .limit(1)` SEM ordem — o Postgres pode devolver
// qualquer uma das 4 a cada carregamento. Quando caía numa empresa vazia,
// as listas apareciam vazias ou diferentes entre carregamentos ("3
// cliente(s)" com nomes diferentes, projeto sumindo da lista), e a primeira
// renderização do Funil podia mostrar dados de outra empresa (defasados).
// O banco de verdade tem só 3 clientes e 3 projetos, todos numa só
// empresa — não há limite nas consultas de lista nem paginação escondida.
//
// A escolha agora é determinística: entre as empresas do usuário, vale a
// mais antiga (a que tem os dados), e a escolha fica guardada em
// localStorage para nunca trocar sozinha. Se a empresa guardada deixar de
// existir entre as memberships, volta para a mais antiga.
const KEY = "plana-org";

export type OrgPick = { org: string; role?: string; orgName?: string };

export async function resolveOrg(client: any, userId: string): Promise<OrgPick | null> {
  const { data, error } = await client
    .from("memberships")
    .select("org_id,role,orgs(name,created_at)")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const list: (OrgPick & { created: string })[] = (data ?? []).map((m: any) => ({
    org: m.org_id,
    role: m.role,
    orgName: m.orgs?.name,
    created: m.orgs?.created_at ?? "",
  }));
  if (!list.length) return null;
  // Mais antiga primeiro; desempate pelo id (estável entre carregamentos).
  list.sort((a, b) => (a.created < b.created ? -1 : a.created > b.created ? 1 : a.org < b.org ? -1 : 1));
  let saved: string | null = null;
  try { saved = localStorage.getItem(KEY); } catch { /* sem storage */ }
  const pick = list.find((x) => x.org === saved) ?? list[0];
  try { localStorage.setItem(KEY, pick.org); } catch { /* sem storage */ }
  return pick;
}

export function rememberOrg(orgId: string) {
  try { localStorage.setItem(KEY, orgId); } catch { /* sem storage */ }
}
