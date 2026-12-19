import { redirect } from "next/navigation";

// Rota legível da proposta pública: /proposta/<token> redireciona para
// a rota canônica /p/<token>. Sem ela, o endereço intuitivo dava 404
// (achado do teste de 19/12/2026).
export default async function PropostaRedirect({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  redirect(`/p/${token}`);
}
