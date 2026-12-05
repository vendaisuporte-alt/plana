// Gera os arquivos da marca (PNG/ICO) em public/brand a partir dos
// *.b64 versionados, na instalação (postinstall) e antes do build.
// Por que: os logos foram separados da arte enviada e salvos como PNG, mas
// o fluxo de publicação usado aqui só aceita texto (UTF-8) — binário não
// sobe. Os *.b64 são o conteúdo exato dos PNGs/ICO em base64; este script
// os decodifica de volta. Se um dia os PNGs forem commitados diretamente
// no repo, apague os *.b64, este script e o "postinstall" do package.json.
// Só usa Node embutido; não baixa nada; é idempotente.
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "brand");
for (const f of readdirSync(dir)) {
  if (!f.endsWith(".b64")) continue;
  const out = join(dir, f.slice(0, -4));
  const buf = Buffer.from(readFileSync(join(dir, f), "utf8").trim(), "base64");
  if (existsSync(out)) {
    const cur = readFileSync(out);
    if (createHash("md5").update(cur).digest("hex") === createHash("md5").update(buf).digest("hex")) continue;
  }
  writeFileSync(out, buf);
  console.log(`brand: gerado ${f.slice(0, -4)}`);
}
