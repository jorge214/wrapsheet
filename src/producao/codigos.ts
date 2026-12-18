// src/producao/codigos.ts
//
// Códigos de convite: 6 letras. A sério quem os gera é a base de dados
// (producao_codigo_novo); gerarCodigo serve a maquete.

/** A–Z sem I, L e O, que se confundem ao ditar. */
export const CODIGO_ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODIGO_LETRAS = 6;

/** Código novo, diferente dos existentes. */
export function gerarCodigo(existentes: Iterable<string>, aleatorio: () => number = Math.random): string {
  const usados = new Set(existentes);
  for (;;) {
    let c = "";
    for (let i = 0; i < CODIGO_LETRAS; i++) c += CODIGO_ALFABETO[Math.floor(aleatorio() * CODIGO_ALFABETO.length)];
    if (!usados.has(c)) return c;
  }
}

const soLetras = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, CODIGO_LETRAS);

/** Um código solto no meio de uma frase ("O código é KQZTMA, até já"): seis
 *  maiúsculas seguidas, ou três e três. */
function codigoNaFrase(t: string): string | undefined {
  const palavras = t.split(/[^A-Za-zÀ-ÿ]+/);
  const maiusculas = (p: string | undefined, n: number) => !!p && p.length === n && [...p].every((c) => CODIGO_ALFABETO.includes(c));
  for (let i = 0; i < palavras.length; i++) {
    if (maiusculas(palavras[i], CODIGO_LETRAS)) return palavras[i];
    if (maiusculas(palavras[i], 3) && maiusculas(palavras[i + 1], 3)) return palavras[i] + palavras[i + 1];
  }
  return undefined;
}

/** O que a pessoa escreveu ou colou, só com as letras: "kqz tma" → "KQZTMA".
 *  Aceita o link do convite e até a mensagem inteira da produtora. */
export function normalizarCodigo(txt: string | null | undefined): string {
  const t = String(txt ?? "").trim();
  const doLink = /[?&]c=([^&#\s]+)/.exec(t);
  if (doLink) return soLetras(doLink[1]);
  return (t.length > CODIGO_LETRAS + 3 && codigoNaFrase(t)) || soLetras(t);
}

export const codigoCompleto = (c: string) => c.length === CODIGO_LETRAS;

/** "KQZTMA" → "KQZ TMA" (lê-se e dita-se melhor) */
export const codigoLegivel = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`;

/** O link de um convite, que abre na web e se pode mandar por mensagem. */
export const linkConvite = (codigo: string) => `https://wrapsheet-app.com/convite?c=${codigo}`;
