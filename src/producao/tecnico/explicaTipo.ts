// src/producao/tecnico/explicaTipo.ts
import type { Textos } from "../contexto";
import { REGRAS_FISCAIS } from "../fiscal";
import type { TipoDespesa } from "../tipos";

type Regra = { entraNaBase: boolean; comIva: boolean; comRetencao: boolean };

/** O que acontece a uma despesa deste tipo, em linguagem de gente. Lê-se das
 *  regras fiscais: se elas mudarem, a explicação muda com elas. */
export function explicaTipo(tipo: TipoDespesa, t: Textos, regras: Record<TipoDespesa, Regra> = REGRAS_FISCAIS): string {
  const r = regras[tipo];
  const imposto = r.comIva ? (r.comRetencao ? "despesas.imposto_iva_irs" : "despesas.imposto_iva") : r.comRetencao ? "despesas.imposto_irs" : "despesas.imposto_nada";
  return `${t(r.entraNaBase ? "despesas.regra_dentro" : "despesas.regra_fora")} ${t(imposto)}`;
}
