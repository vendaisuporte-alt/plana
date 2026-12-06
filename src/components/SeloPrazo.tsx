import { classePrazo, textoPrazo, type EstadoPrazo } from "@/lib/prazos";

// Selo discreto de prazo do projeto ("No prazo", "Em alerta — faltam
// 3 dias", "Em atraso — 5 dias"). Sem data ou projeto entregue: não
// renderiza nada — nunca se inventa uma data nem se marca atraso em
// quem já entregou.
export default function SeloPrazo({ estado }: { estado: EstadoPrazo }) {
  const cls = classePrazo(estado);
  if (!cls) return null;
  return <span className={`tag ${cls}`}>{textoPrazo(estado)}</span>;
}
