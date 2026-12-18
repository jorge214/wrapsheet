// src/producao/ficheiros.web.ts — ver ficheiros.ts
//
// Na web: a janela de escolher ficheiros do browser (no telemóvel, oferece logo
// a câmara), o copiar, o abrir um link e o descarregar.
import { ErroProducao, type FicheiroLocal } from "./repo";

export const MAX_FICHEIRO = 10 * 1024 * 1024;
/** Uma fatura lê-se bem a 2000 px; a fotografia do telemóvel traz 4000 e pesa 5 MB */
const LADO_MAX = 2000;

const lerImagem = (f: Blob) =>
  new Promise<HTMLImageElement>((ok, mau) => {
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => { URL.revokeObjectURL(url); mau(new ErroProducao("ficheiro_tipo")); };
    img.src = url;
  });

/** A fotografia em JPEG, sem passar de LADO_MAX. Um HEIC que o browser não
 *  saiba abrir dá "ficheiro_tipo". */
async function encolher(f: File): Promise<Blob> {
  const img = await lerImagem(f);
  try {
    const escala = Math.min(1, LADO_MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const pequena = f.size <= 1_500_000 && escala === 1 && /^image\/(jpeg|png|webp)$/.test(f.type);
    if (pequena) return f;
    const tela = document.createElement("canvas");
    tela.width = Math.max(1, Math.round(img.naturalWidth * escala));
    tela.height = Math.max(1, Math.round(img.naturalHeight * escala));
    const c = tela.getContext("2d");
    if (!c) throw new ErroProducao("ficheiro_ilegivel");
    c.fillStyle = "#fff"; // um PNG transparente não fica preto
    c.fillRect(0, 0, tela.width, tela.height);
    c.drawImage(img, 0, 0, tela.width, tela.height);
    const b = await new Promise<Blob | null>((r) => tela.toBlob(r, "image/jpeg", 0.82));
    if (!b) throw new ErroProducao("ficheiro_ilegivel");
    return b;
  } finally {
    URL.revokeObjectURL(img.src);
  }
}

/** Abre a janela do browser. null = a pessoa desistiu. */
function escolher(accept: string): Promise<File | null> {
  return new Promise((ok) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.style.display = "none";
    let feito = false;
    const acabar = (f: File | null) => { if (!feito) { feito = true; input.remove(); ok(f); } };
    input.onchange = () => acabar(input.files?.[0] ?? null);
    (input as any).oncancel = () => acabar(null);
    document.body.appendChild(input); // o Safari antigo ignora o clique fora da página
    input.click();
  });
}

async function preparar(f: File): Promise<FicheiroLocal> {
  const ePdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
  const corpo: Blob = ePdf ? f : await encolher(f);
  const mime = ePdf ? "application/pdf" : corpo.type || "image/jpeg";
  if (corpo.size > MAX_FICHEIRO) throw new ErroProducao("ficheiro_tamanho");
  const nome = ePdf || corpo === f ? f.name : f.name.replace(/\.[^.]*$/, "") + ".jpg";
  return { nome: nome || "documento", mime, tamanho: corpo.size, uri: URL.createObjectURL(corpo), corpo: async () => corpo };
}

/** A fotografia (ou o PDF) do documento de uma despesa. */
export async function escolherDocumento(_origem: "fotografia" | "ficheiro" = "ficheiro"): Promise<FicheiroLocal | null> {
  const f = await escolher("image/*,application/pdf");
  if (!f) return null;
  if (f.type && !f.type.startsWith("image/") && f.type !== "application/pdf") throw new ErroProducao("ficheiro_tipo");
  return preparar(f);
}

/** O PDF do recibo. */
export async function escolherPdf(): Promise<FicheiroLocal | null> {
  const f = await escolher("application/pdf,.pdf");
  if (!f) return null;
  if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) throw new ErroProducao("ficheiro_tipo");
  return preparar(f);
}

const comoDataUri = (b: Blob) =>
  new Promise<string>((ok, mau) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => mau(new ErroProducao("ficheiro_ilegivel"));
    r.readAsDataURL(b);
  });

/** Limite da base de dados para cada logótipo, já em data URI */
const MAX_LOGO = 300_000;

/** Um logótipo: PNG (guarda a transparência) até 600 × 240, em data URI. */
export async function escolherLogo(): Promise<string | null> {
  const f = await escolher("image/*");
  if (!f) return null;
  if (f.type && !f.type.startsWith("image/")) throw new ErroProducao("ficheiro_tipo");
  const img = await lerImagem(f);
  try {
    // Um SVG sem medidas chega com 0: desenha-se à largura máxima
    const w = img.naturalWidth || 600, h = img.naturalHeight || 240;
    for (const [lw, lh] of [[600, 240], [400, 160], [240, 96]]) {
      const escala = Math.min(1, lw / w, lh / h);
      const tela = document.createElement("canvas");
      tela.width = Math.max(1, Math.round(w * escala));
      tela.height = Math.max(1, Math.round(h * escala));
      tela.getContext("2d")?.drawImage(img, 0, 0, tela.width, tela.height);
      const b = await new Promise<Blob | null>((r) => tela.toBlob(r, "image/png"));
      if (!b) throw new ErroProducao("ficheiro_ilegivel");
      const uri = await comoDataUri(b);
      if (uri.length <= MAX_LOGO) return uri;
    }
    throw new ErroProducao("logotipo_invalido");
  } finally {
    URL.revokeObjectURL(img.src);
  }
}

// ─── Copiar, abrir, descarregar ───────────────────────────────────────────────

/** Na web copia-se de verdade; na app abre-se a partilha (que tem "Copiar"). */
export const COPIA_DIRETA = true;

/** true = ficou copiado. */
export async function copiar(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // sem autorização: cai no método antigo
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = texto;
    ta.style.cssText = "position:fixed;left:-9999px;top:0;";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Abre noutro separador. */
export function abrirLink(url: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Abre num separador um endereço que ainda vem a caminho. O separador abre-se
 *  já, no toque: aberto depois do pedido, o browser bloqueava-o. */
export async function abrirQuando(url: Promise<string>): Promise<void> {
  const w = window.open("", "_blank");
  try {
    const u = await url;
    if (w) { w.opener = null; w.location.href = u; } else abrirLink(u);
  } catch (e) {
    w?.close();
    throw e;
  }
}

/** Descarrega um ficheiro feito aqui (Excel, CSV). */
export function descarregar(nome: string, mime: string, dados: Uint8Array | string): void {
  const url = URL.createObjectURL(new Blob([dados as BlobPart], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
