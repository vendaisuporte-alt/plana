// Camada de provedores: trocar de IA é mudar variável de ambiente, não reescrever telas.
export interface ImageProvider { name: string; edit(i: { image: Uint8Array; prompt: string; mask?: Uint8Array; strength?: number }): Promise<Uint8Array>; }
export interface TextProvider { name: string; chat(messages: { role: "system" | "user" | "assistant"; content: string }[], o?: { json?: boolean }): Promise<string>; }

const cloudflare: ImageProvider = {
  name: "cloudflare",
  async edit({ image, prompt, mask, strength = 0.6 }) {
    const model = mask ? "@cf/runwayml/stable-diffusion-v1-5-inpainting" : "@cf/runwayml/stable-diffusion-v1-5-img2img";
    const body: Record<string, unknown> = { prompt, strength, guidance: 7.5, num_steps: 20 };
    if (mask) { body.image = [...image]; body.mask = [...mask]; } else body.image_b64 = Buffer.from(image).toString("base64");
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/${model}`, {
      method: "POST", headers: { Authorization: `Bearer ${process.env.CF_API_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`cloudflare ${r.status}: ${await r.text()}`);
    return new Uint8Array(await r.arrayBuffer());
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
