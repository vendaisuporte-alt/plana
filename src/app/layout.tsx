export const metadata = { title: "PLANA" };
const css = `:root{--bg:#eef0ec;--card:#fafbf8;--ink:#17201e;--mut:#667370;--line:#d5dad5;--acc:#1d6b64}
@media(prefers-color-scheme:dark){:root{--bg:#121917;--card:#1a2321;--ink:#e8eeea;--mut:#93a29d;--line:#2c3835;--acc:#4fb3a9}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}
main,.w{max-width:1200px;margin:0 auto;padding:16px}h1,h2,h3{margin:0 0 8px}.card{background:var(--card);border:1px solid var(--line);border-radius:4px;padding:14px;margin-bottom:12px}
input,select,textarea{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:6px 8px;width:100%}
button{font:inherit;background:var(--acc);color:#fff;border:0;border-radius:4px;padding:7px 12px;cursor:pointer}button.s{background:none;color:var(--acc);border:1px solid var(--acc)}
.board{display:flex;gap:10px;overflow-x:auto}.col{min-width:190px;flex:1;background:rgba(127,140,135,.1);padding:8px;border-top:3px solid var(--acc)}
.cd{background:var(--card);border:1px solid var(--line);padding:8px;margin-top:8px;font-size:13px;cursor:pointer}.cd.on{border-color:var(--acc)}
.g{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}.m{color:var(--mut);font-size:13px}.sc{overflow-x:auto}table{width:100%;border-collapse:collapse}td,th{padding:6px;border-bottom:1px solid var(--line);text-align:left}`;
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1" /><style>{css}</style></head><body>{children}</body></html>;
}
