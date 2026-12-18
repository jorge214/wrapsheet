// src/producao/produtora/valores.ts
//
// Ler os números que a produtora escreve: os orçamentos, em euros, e as horas
// do acordo. Na dúvida não se adivinha: "3500.50" ou "3,500" podem ser duas
// coisas, por isso dão erro no campo.

/** Tudo seguido ("3500"), ou com pontos ou espaços nos milhares ("3.500"). */
const EUROS = /^(\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)(?:,(\d{1,2}))?$/;
const MAXIMO = 1_000_000_000;

/** "3 500,50" → 3500.5 · vazio → null (sem orçamento) · outra coisa → NaN. Um
 *  "€" no fim aceita-se: vem com o valor quando se copia do Excel. */
export function lerEuros(txt: string): number | null {
  const t = txt.replace(/\s+/g, " ").replace(/€\s*$/, "").trim();
  if (!t) return null;
  const m = EUROS.exec(t);
  const n = m ? Number(`${m[1].replace(/\D/g, "")}.${m[2] ?? "0"}`) : NaN;
  return n < MAXIMO ? n : NaN;
}

/** Um orçamento gravado, como se escreve no campo. */
export const escreverEuros = (n: number | null | undefined): string =>
  n == null ? "" : Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");

export const ERRO_EUROS = "Não percebo este valor. Escreve só algarismos, com vírgula nos cêntimos.";

/** "12" → 12 · "10,5" → 10.5 · vazio ou outra coisa → NaN */
export const lerHoras = (txt: string): number => {
  const t = txt.trim().replace(",", ".");
  return /^\d{1,2}(\.\d)?$/.test(t) ? Number(t) : NaN;
};
