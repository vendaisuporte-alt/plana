// Caminho temporário do arquivo importado no bucket `project-files` —
// regras PURAS (o upload/move em si fica na rota /api/import).
//
// A prévia (dry) guarda o arquivo num caminho temporário para a
// confirmação não precisar do arquivo de novo — e a prévia restaurada
// da sessão volta com esse caminho. O caminho antigo era
// `tmp/${org_id}/imports/${project_id}/...` e o upload FALHAVA em
// silêncio: a política de storage `files_rw` do bucket exige que o
// PRIMEIRO segmento do caminho seja o UUID de um org do usuário
// (`(storage.foldername(name))[1]` tem de ser um org dele) — e o
// primeiro segmento era `tmp`. Com o upload negado, `arquivoTemporario`
// ficava null e a confirmação pedia para reenviar o arquivo, apesar de
// o PR #32 dizer que a rota dry guardava o arquivo (teste em produção
// de 6 dez 2026). O caminho temporário agora fica DENTRO do prefixo do
// org — `${org_id}/imports/${project_id}/tmp/...` — o primeiro segmento
// é o org, a política passa, e o arquivo temporário existe de verdade.
// A confirmação move o temporário para o caminho final
// (`${org_id}/imports/${project_id}/...`) e nada fica solto no tmp.

/** Caminho temporário do arquivo, dentro do prefixo do org (a política
 * de storage exige o org como primeiro segmento). */
export function caminhoTemporarioImportacao(orgId: string, projectId: string, fileName: string): string {
  const limpo = (fileName || "arquivo").replace(/[^\w.]/g, "_");
  return `${orgId}/imports/${projectId}/tmp/${Date.now()}-${limpo}`;
}

/** Só vale o temporário deste org/projeto, sem `..` (nada de subir de
 * diretório) — um caminho de outro projeto não confirma aqui. */
export function arquivoTemporarioValido(path: string | null | undefined, orgId: string, projectId: string): boolean {
  if (!path || typeof path !== "string") return false;
  if (path.includes("..")) return false;
  return path.startsWith(`${orgId}/imports/${projectId}/tmp/`);
}

/** O primeiro segmento do caminho é o org — é o que a política de
 * storage `files_rw` exige para permitir o upload (o segmento tem de ser
 * um org do usuário). */
export function caminhoSobPrefixoOrg(path: string, orgId: string): boolean {
  return path.split("/")[0] === orgId;
}
