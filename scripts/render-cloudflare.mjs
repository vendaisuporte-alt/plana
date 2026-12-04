// Uso: CF_ACCOUNT_ID=... CF_API_TOKEN=... node render-cloudflare.mjs imagem3d.png ["descrição opcional"]
// Gera 3 versões em intensidades diferentes (0.45, 0.6, 0.75): quanto maior, mais "foto" e menos fiel ao 3D.
import fs from "node:fs";
const [, , file, extra] = process.argv, { CF_ACCOUNT_ID: id, CF_API_TOKEN: tk } = process.env;
const prompt = `photo of a modern kitchen interior, ${extra || "warm oak wood cabinet doors, white cabinet bodies, black bar handles, white wall, natural daylight"}, realistic, high detail`;
const image_b64 = fs.readFileSync(file).toString("base64");
for (const strength of [0.45, 0.6, 0.75]) {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${id}/ai/run/@cf/runwayml/stable-diffusion-v1-5-img2img`, {
    method: "POST", headers: { Authorization: `Bearer ${tk}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, image_b64, strength, guidance: 7.5, num_steps: 20 }) });
  if (!r.ok) { console.error(r.status, await r.text()); process.exit(1); }
  fs.writeFileSync(`render-${strength}.png`, Buffer.from(await r.arrayBuffer())); console.log("gerado render-" + strength + ".png");
}
