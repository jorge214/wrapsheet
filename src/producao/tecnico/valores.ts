// src/producao/tecnico/valores.ts
//
// Ler os números que o técnico escreve (o valor de uma despesa, os do recibo, a
// taxa de retenção) e escrevê-los para colar noutro sítio. Quem escreve pode
// estar a copiar de uma fatura ou do Portal das Finanças: aceitam-se a vírgula e
// o ponto. O que pode ser duas coisas dá erro no campo, não se adivinha.
import { round2 } from "../../calc/engine";
import type { Recibo } from "../tipos";

const MAXIMO = 10_000_000;

/** "12,50" · "12.50" · "1 234,5" · "1.234,50" · "1.234" (mil) → número.
 *  Vazio, negativo ou outra coisa ("1,234") → null. */
export function lerValor(txt: string): number | null {
  const t = String(txt ?? "").replace(/\s+/g, " ").replace(/€/g, "").trim();
  const m =
    /^(\d+)(?:[.,](\d{1,2}))?$/.exec(t) ??
    /^(\d{1,3}(?:[. ]\d{3})+)(?:,(\d{1,2}))?$/.exec(t) ??
    /^(\d{1,3}(?:[, ]\d{3})+)\.(\d{1,2})$/.exec(t);
  if (!m) return null;
  const n = Number(`${m[1].replace(/\D/g, "")}.${m[2] ?? "0"}`);
  return n < MAXIMO ? n : null;
}

/** Uma percentagem entre 0 e 100: "11,5" → 11.5 */
export function lerPercentagem(txt: string): number | null {
  const t = String(txt ?? "").replace("%", "").trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n <= 100 ? n : null;
}

/** 1234.5 → "1234,50": como se escreve num formulário português, sem "€" nem
 *  ponto nos milhares (o Portal das Finanças recusa-os). */
export const escreverValor = (n: number | null | undefined): string => (n == null ? "" : round2(n).toFixed(2).replace(".", ","));

/** O que a pessoa leu no recibo emitido, com o total calculado como na base de
 *  dados. null = ainda falta um número (ou não se percebe). */
export function lerRecibo(r: { base: string; iva: string; retencao: string }): Pick<Recibo, "base" | "iva" | "retencao" | "total"> | null {
  const base = lerValor(r.base), iva = lerValor(r.iva), retencao = lerValor(r.retencao);
  if (base == null || iva == null || retencao == null) return null;
  return { base, iva, retencao, total: round2(base + iva - retencao) };
}
