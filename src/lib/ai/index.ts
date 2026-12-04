// Camada de provedores: trocar de IA é mudar variável de ambiente, não reescrever telas.
export interface ImageProvider { name: string; edit(i: { image: Uint8Array; prompt: string; mask?: Uint8Array; strength?: number }): Promise<Uint8Array>; }
export interface TextProvider { name: string; chat(messages: { role: "system" | "user" | "assistant"; content: string }[], o?: { json?: boolean }): Promise<string>; }

// Modelos img2img da Cloudflare, em ordem de preferência. A Cloudflare retirou o SD 1.5 img2img de várias contas
// (erro 403, código 5018 "This account is not allowed to access ..."), então tentamos o próximo modelo da lista.
// Para trocar sem mexer no código: CF_IMG2IMG_MODELS="@cf/lykon/dreamshaper-8-lcm,@cf/stabilityai/stable-diffusion-xl-base-1.0"
const CF_DEFAULT_MODELS = [
  "@cf/lykon/dreamshaper-8-lcm",
  "@cf/stabilityai/stable-diffusion-xl-base-1.0",
  "@cf/runwayml/stable-diffusion-v1-5-img2img",
];
const cfModels = () => (process.env.CF_IMG2IMG_MODELS?.split(",").map(x => x.trim()).filter(Boolean) ?? CF_DEFAULT_MODELS);
// Erros que significam "este modelo não serve para esta conta": vale tentar o próximo. Token errado ou cota esgotada não entram aqui.
const modelUnavailable = (status: number, body: string) => status === 404 || (status === 403 && /5018|not allowed to access/i.test(body));

const cloudflare: ImageProvider = {
  name: "cloudflare",
  async edit({ image, prompt, mask, strength = 0.6 }) {
    const url = (model: string) => `https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/${model}`;
    const call = (model: string, body: Record<string, unknown>) => fetch(url(model), {
      method: "POST", headers: { Authorization: `Bearer ${process.env.CF_API_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const models = mask ? ["@cf/runwayml/stable-diffusion-v1-5-inpainting"] : cfModels();
    const tried: string[] = [];
    for (const model of models) {
      const body: Record<string, unknown> = { prompt, negative_prompt: "blurry, distorted, extra doors, extra drawers, text, watermark, deformed", strength, guidance: 7.5, num_steps: 20 };
      if (mask) { body.image = [...image]; body.mask = [...mask]; } else body.image_b64 = Buffer.from(image).toString("base64");
      const r = await call(model, body);
      if (r.ok) return new Uint8Array(await r.arrayBuffer());
      const txt = await r.text();
      if (modelUnavailable(r.status, txt)) { tried.push(`${model} (${r.status})`); continue; }
      throw new Error(`cloudflare ${r.status} em ${model}: ${txt}`);
    }
    throw new Error(`Nenhum modelo de imagem da Cloudflare está liberado para esta conta. Tentados: ${tried.join(", ")}. Use o "Render realista" (sem IA) ou defina CF_IMG2IMG_MODELS com outro modelo.`);
  },
};
export const groq: TextProvider = {
  name: "groq",
  async chat(messages, o) {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile", messages, ...(o?.json ? { response_format: { type: "json_object" } } : {}) }) });
    if (!r.ok) throw new Error(`groq ${r.status}: ${await r.text()}`);
    return (await r.json()).choices[0].message.content as string;
  },
};
const images: Record<string, ImageProvider> = { cloudflare };
export const imageProvider = () => images[process.env.IMAGE_PROVIDER ?? "cloudflare"] ?? cloudflare;
