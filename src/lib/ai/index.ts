// Camada de provedores: trocar de IA é mudar variável de ambiente, não reescrever telas.
export interface ImageProvider {
  name: string;
  // imageUrl: URL pública da foto de entrada (ex.: link assinado do bucket).
  // Só o Pollinations precisa dela: a API dele recebe a imagem por URL, não por bytes.
  edit(i: { image: Uint8Array; prompt: string; mask?: Uint8Array; strength?: number; imageUrl?: string }): Promise<Uint8Array>;
}
export interface TextProvider { name: string; chat(messages: { role: "system" | "user" | "assistant"; content: string }[], o?: { json?: boolean }): Promise<string>; }

// Modelos img2img da Cloudflare, em ordem de preferência.
//
// ATENÇÃO — a lista antiga morreu em 20/11/2026: a Cloudflare descontinuou
// @cf/lykon/dreamshaper-8-lcm, @cf/stabilityai/stable-diffusion-xl-base-1.0,
// @cf/bytedance/stable-diffusion-xl-lightning e
// @cf/runwayml/stable-diffusion-v1-5-inpainting (todos devolvem HTTP 410,
// erro 5028 "Model has been deprecated"). O substituto oficial indicado pela
// Cloudflare para todos eles é o FLUX.2 klein. Os klein aceitam img2img por
// multipart (input_image_0, até 4 imagens de referência) — NÃO aceitam o
// JSON com image_b64 dos modelos SD antigos, nem máscara de inpainting.
// Para trocar sem mexer no código:
// CF_IMG2IMG_MODELS="@cf/black-forest-labs/flux-2-klein-9b,@cf/black-forest-labs/flux-2-klein-4b"
const CF_DEFAULT_MODELS = [
  "@cf/black-forest-labs/flux-2-klein-9b",
  "@cf/black-forest-labs/flux-2-klein-4b",
];
const cfModels = () => (process.env.CF_IMG2IMG_MODELS?.split(",").map(x => x.trim()).filter(Boolean) ?? CF_DEFAULT_MODELS);
// Erros que significam "este modelo não serve para esta conta": vale tentar o próximo.
// Token errado ou cota esgotada não entram aqui.
// Inclui o 410 de modelo descontinuado (erro 5028): antes só 404 e 403/5018
// entravam aqui, então um modelo descontinuado matava a chamada no primeiro
// modelo da lista sem tentar os outros.
const modelUnavailable = (status: number, body: string) =>
  status === 410 || status === 404 || /5028|deprecated/i.test(body) || (status === 403 && /5018|not allowed to access/i.test(body));
const isFlux = (model: string) => /flux/i.test(model);
const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8;

const cloudflare: ImageProvider = {
  name: "cloudflare",
  async edit({ image, prompt, mask, strength = 0.6 }) {
    // Inpainting com máscara não tem mais modelo na Cloudflare: o único modelo
    // de inpainting (@cf/runwayml/stable-diffusion-v1-5-inpainting) foi
    // descontinuado em 20/11/2026 e os FLUX.2 klein não aceitam máscara.
    // Falhar com mensagem clara é melhor que ignorar a máscara em silêncio.
    if (mask) throw new Error("Inpainting com máscara não tem modelo disponível na Cloudflare — o modelo antigo foi descontinuado em 20/11/2026. Use a simulação sem máscara ou o Render realista (sem IA).");
    const url = (model: string) => `https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/${model}`;
    const tried: string[] = [];
    for (const model of cfModels()) {
      let r: Response;
      if (isFlux(model)) {
        // FLUX.2 klein: entrada multipart, imagem como input_image_0 (binário).
        const fd = new FormData();
        fd.append("prompt", prompt);
        fd.append("input_image_0", new Blob([image as BlobPart], { type: isJpeg(image) ? "image/jpeg" : "image/png" }));
        fd.append("guidance", "7.5");
        r = await fetch(url(model), { method: "POST", headers: { Authorization: `Bearer ${process.env.CF_API_TOKEN}` }, body: fd });
      } else {
        // Família Stable Diffusion (só via CF_IMG2IMG_MODELS, para contas que
        // ainda tenham algum): JSON com image_b64, como antes.
        const body: Record<string, unknown> = { prompt, negative_prompt: "blurry, distorted, extra doors, extra drawers, text, watermark, deformed", strength, guidance: 7.5, num_steps: 20, image_b64: Buffer.from(image).toString("base64") };
        r = await fetch(url(model), { method: "POST", headers: { Authorization: `Bearer ${process.env.CF_API_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      }
      if (r.ok) {
        const ct = r.headers.get("content-type") ?? "";
        if (ct.includes("application/json")) {
          // FLUX devolve JSON { result: { image: "<base64>" } }.
          const j = await r.json() as { result?: { image?: string }; image?: string };
          const b64 = j.result?.image ?? j.image;
          if (!b64) throw new Error(`cloudflare ${model}: resposta sem imagem.`);
          return new Uint8Array(Buffer.from(b64, "base64"));
        }
        return new Uint8Array(await r.arrayBuffer());
      }
      const txt = await r.text();
      if (modelUnavailable(r.status, txt)) { tried.push(`${model} (${r.status})`); continue; }
      throw new Error(`cloudflare ${r.status} em ${model}: ${txt}`);
    }
    throw new Error(`Nenhum modelo de imagem da Cloudflare está disponível para esta conta. Tentados: ${tried.join(", ") || "nenhum"}. Use o "Render realista" (sem IA) no Projetista, ou defina CF_IMG2IMG_MODELS com outro modelo.`);
  },
};

// Pollinations — provedor alternativo de imagem, usado quando a Cloudflare
// falha em todos os modelos (ver a rota /api/ai/render).
//
// VERIFICADO em 05/12/2026: o plano gratuito SEM chave não serve para img2img —
// o modelo gratuito ignora a imagem de entrada (gera uma imagem nova pelo
// texto) e o modelo de edição (kontext) exige chave (401/403 sem ela). Por
// isso este provedor só entra quando POLLINATIONS_API_KEY está definida: a
// chave é gratuita (criada em enter.pollinations.ai, sem cartão), só exige
// uma conta. Sem a chave, a rota devolve o erro da Cloudflare com a
// orientação de usar o Render realista.
const pollinations: ImageProvider = {
  name: "pollinations",
  async edit({ prompt, imageUrl }) {
    const key = process.env.POLLINATIONS_API_KEY;
    if (!key) throw new Error("Pollinations precisa de uma chave gratuita: crie em enter.pollinations.ai e defina POLLINATIONS_API_KEY no servidor.");
    if (!imageUrl) throw new Error("Pollinations precisa da URL pública da foto (image_url) — a foto precisa estar num link acessível.");
    const qs = new URLSearchParams({ model: process.env.POLLINATIONS_MODEL ?? "kontext", image: imageUrl, width: "1024", height: "1024", nologo: "true", seed: String(Math.floor(Math.random() * 1e6)) });
    const r = await fetch(`https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?${qs}`, { headers: { Authorization: `Bearer ${key}` } });
    if (!r.ok) throw new Error(`pollinations ${r.status}: ${await r.text()}`);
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
// Visão do Groq — SÓ para imagem ou PDF escaneado de NF (sem camada de
// texto). O caminho principal da NF é determinístico (parse.ts) e não usa
// IA nem chave. Modelo: meta-llama/llama-4-scout-17b-16e-instruct (visão,
// JSON mode, base64 até 4 MB), trocável por GROQ_VISION_MODEL. Sem
// GROQ_API_KEY, a leitura de imagem devolve erro claro e o PDF com texto
// continua funcionando.
export const groqVision = {
  name: "groq-vision",
  async readImage(prompt: string, image: { base64: string; mime: string }): Promise<string> {
    const key = process.env.GROQ_API_KEY;
    if (!key) throw new Error("Leitura de imagem precisa da chave gratuita do Groq: crie em console.groq.com/keys e defina GROQ_API_KEY no servidor. O PDF com camada de texto continua funcionando sem ela.");
    if (image.base64.length > 4_000_000) throw new Error("Imagem grande demais para a visão do Groq (limite de 4 MB em base64) — envie uma foto menor ou o PDF com texto.");
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.GROQ_VISION_MODEL ?? "meta-llama/llama-4-scout-17b-16e-instruct",
        messages: [{ role: "user", content: [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.base64}` } }] }],
        response_format: { type: "json_object" }, temperature: 0,
      }) });
    if (!r.ok) throw new Error(`groq visão ${r.status}: ${await r.text()}`);
    return (await r.json()).choices[0].message.content as string;
  },
};
const images: Record<string, ImageProvider> = { cloudflare, pollinations };
export const imageProvider = () => images[process.env.IMAGE_PROVIDER ?? "cloudflare"] ?? cloudflare;
// Fallback gratuito-com-chave: só existe quando a chave está configurada.
export const fallbackImageProvider = (): ImageProvider | null =>
  (process.env.IMAGE_PROVIDER ?? "cloudflare") === "pollinations" ? null : (process.env.POLLINATIONS_API_KEY ? pollinations : null);
