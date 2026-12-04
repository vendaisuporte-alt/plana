import GestaoTabs from "@/components/GestaoTabs";
import GestaoGuard from "@/components/GestaoGuard";

const css = `.gtabs{display:flex;gap:4px;overflow-x:auto;border-bottom:1px solid var(--line)}
.gtabs a{padding:8px 14px;color:var(--mut);text-decoration:none;white-space:nowrap;border-bottom:3px solid transparent}
.gtabs a.on{color:var(--acc);border-bottom-color:var(--acc);font-weight:600}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:4px;padding:10px 12px}.kpi b{display:block;font-size:20px}.kpi span{color:var(--mut);font-size:12px}
.bad{color:#b3392b}.ok{color:#2e7d4f}.tag{display:inline-block;font-size:11px;padding:1px 7px;border-radius:9px;border:1px solid var(--line);color:var(--mut)}
.tag.r{border-color:#b3392b;color:#b3392b}.tag.g{border-color:#2e7d4f;color:#2e7d4f}.tag.y{border-color:#b7791f;color:#b7791f}
.bar{height:10px;border-radius:2px;background:var(--acc);min-width:2px}.bar.s{background:#b3392b}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:8px}.row>label{display:flex;flex-direction:column;gap:2px;font-size:12px;color:var(--mut);flex:1;min-width:130px}
.lnk{color:var(--acc);text-decoration:none}tr.cl{cursor:pointer}tr.cl:hover{background:rgba(127,140,135,.08)}td.n,th.n{text-align:right;white-space:nowrap}`;

export default function GestaoLayout({ children }: { children: React.ReactNode }) {
  return <div className="w"><style>{css}</style><GestaoTabs /><GestaoGuard>{children}</GestaoGuard></div>;
}
