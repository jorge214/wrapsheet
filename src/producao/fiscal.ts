// src/producao/fiscal.ts
//
// AS REGRAS FISCAIS da WrapSheet Produção, todas aqui. Vão ser revistas por um
// contabilista: para as mudar, muda-se REGRAS_FISCAIS (ou contasFiscais, se for
// a própria conta) e mais nada — os ecrãs, a folha da frente, o PDF, o Excel e
// o "pronto a faturar" leem todos daqui, e a base de dados só confere que a
// conta fecha e que as despesas são as gravadas (não repete a regra de cada
// tipo). Os exemplos calculados à mão estão em fiscal.test.ts; os textos que
// explicam as regras ao técnico vêm de tecnico/explicaTipo.ts.
//
// A conta de uma folha:
//
//   base        = honorários (valor bruto da folha) + despesas faturadas
//   IVA         = base × taxa de IVA       (0 se isento pelo artigo 53.º)
//   retenção    = base × taxa de retenção  (0 com dispensa de retenção)
//   líquido     = base + IVA − retenção    → "importância recebida" do recibo
//   reembolsos  = faturas em nome da produtora, sem IVA nem retenção
//   transferir  = líquido + reembolsos
//
// Sem despesas, dá exatamente os totais do motor (calcTotals): as taxas e os
// arredondamentos são os mesmos, e há um teste que o confirma.
import { round2 } from "../calc/engine";
import type { Despesa, FichaFaturacao, TipoDespesa, TotaisEnvio } from "./tipos";

export const REGRAS_FISCAIS = {
  /** % de IVA de quem não é isento, quando a folha não diz outra (as folhas de
   *  Madeira e Açores levam a taxa delas, do perfil do técnico). */
  ivaNormal: 23,
  /** % de retenção na fonte por omissão (trabalho independente, 2026). */
  retencaoPorOmissao: 23,
  /** As taxas com um toque na ficha; qualquer outra escreve-se. */
  taxasRetencao: [23, 25] as readonly number[],
  /** Despesa do tipo (a), faturada pelo técnico: entra no recibo dele. */
  faturada: { entraNaBase: true, comIva: true, comRetencao: true },
  /** Despesa do tipo (b), fatura em nome da produtora: é um reembolso. */
  reembolso: { entraNaBase: false, comIva: false, comRetencao: false },
} as const;

export type RegimeFiscal = Pick<FichaFaturacao, "isento53" | "dispensaRetencao" | "taxaRetencao" | "taxaIva">;

export type ContasFiscais = Omit<TotaisEnvio, "dias"> & {
  /** As taxas que se aplicaram mesmo (0 com isenção ou dispensa) */
  ivaPct: number;
  retencaoPct: number;
};

type RegraDespesa = { entraNaBase: boolean; comIva: boolean; comRetencao: boolean };
const TIPOS: TipoDespesa[] = ["faturada", "reembolso"];

const somaTipo = (despesas: Pick<Despesa, "tipo" | "valor">[], tipo: TipoDespesa) =>
  round2(despesas.filter((d) => d.tipo === tipo).reduce((s, d) => s + (Number(d.valor) || 0), 0));

/** A conta inteira de uma folha, a partir do valor bruto que o motor calculou. */
export function contasFiscais(
  honorarios: number,
  despesas: Pick<Despesa, "tipo" | "valor">[],
  regime: RegimeFiscal
): ContasFiscais {
  // Cada tipo vai inteiro para um de dois sítios: o recibo do técnico (entra na
  // base, e leva IVA e retenção se a regra disser) ou fora dele, devolvido como
  // reembolso. Assim mudar uma regra nunca faz desaparecer dinheiro.
  const soma = (escolhe: (r: RegraDespesa) => boolean) =>
    round2(TIPOS.filter((t) => escolhe(REGRAS_FISCAIS[t])).reduce((s, t) => s + somaTipo(despesas, t), 0));
  const naBase = soma((r) => r.entraNaBase);
  const parte = (campo: "comIva" | "comRetencao") => round2(honorarios + soma((r) => r.entraNaBase && r[campo]));

  const ivaPct = regime.isento53 ? 0 : Number(regime.taxaIva) || 0;
  const retencaoPct = regime.dispensaRetencao ? 0 : Number(regime.taxaRetencao) || 0;
  const base = round2(honorarios + naBase);
  const iva = round2(parte("comIva") * (ivaPct / 100));
  const retencao = round2(parte("comRetencao") * (retencaoPct / 100));
  const liquido = round2(base - retencao + iva);
  const reembolsos = soma((r) => !r.entraNaBase);
  return {
    honorarios: round2(honorarios),
    despesas: naBase,
    base,
    iva,
    retencao,
    liquido,
    reembolsos,
    transferir: round2(liquido + reembolsos),
    ivaPct,
    retencaoPct,
  };
}

/** A taxa de IVA de uma folha: a que o técnico tem nela (Madeira 22 %, Açores
 *  16 %…) ou a normal. A isenção não se lê daqui: vem da ficha. */
export function taxaIvaDaFolha(ivaDaFolha: number | undefined | null): number {
  const n = Number(ivaDaFolha);
  return n > 0 ? n : REGRAS_FISCAIS.ivaNormal;
}

/** Como se diz o regime de IVA de um técnico, em poucas palavras. */
export const rotuloIva = (ivaPct: number) => (ivaPct > 0 ? "Com IVA" : "Sem IVA");
