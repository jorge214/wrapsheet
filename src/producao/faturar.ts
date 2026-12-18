// src/producao/faturar.ts
//
// "Pronto a faturar" (o que o técnico copia para o recibo verde) e a comparação
// do recibo emitido com a folha aprovada. Usado dos dois lados.
import { round2 } from "../calc/engine";
import { fmtPeriodoExtenso } from "./datas";
import { diasTrabalhados } from "./folhaEnvio";
import type { FolhaEnviada, ProducaoDoTecnico, Recibo, TotaisEnvio } from "./tipos";

/** Onde se emite a fatura-recibo. A página de entrada do Portal é a que não
 *  muda; o caminho lá dentro vai escrito na app. */
export const PORTAL_FINANCAS = "https://www.portaldasfinancas.gov.pt";

const numDias = (n: number) => `${String(n).replace(".", ",")} ${n === 1 || n === 0.5 ? "dia" : "dias"}`;

/**
 * A descrição sugerida para o recibo, sempre em português (é um documento das
 * Finanças): "Serviços de 1.ª Assistente de Câmara na produção «Doce Lua —
 * Natal», de 23 a 27 de novembro de 2026 (4 dias). Folha v2 aprovada."
 * Só leva a função, a produção e as datas trabalhadas.
 */
export function descricaoRecibo(
  folha: Pick<FolhaEnviada, "perfil" | "dias">,
  producao: Pick<ProducaoDoTecnico, "nome" | "inicio" | "fim">,
  o: { dias?: number; versao?: number; comDespesas?: boolean } = {}
): string {
  const datas = diasTrabalhados(folha.dias);
  const de = datas[0] ?? producao.inicio;
  const ate = datas[datas.length - 1] ?? producao.fim;
  const funcao = folha.perfil.funcao?.trim();
  return [
    `Serviços${funcao ? ` de ${funcao}` : ""} na produção «${producao.nome}», ${de === ate ? "em" : "de"} ${fmtPeriodoExtenso(de, ate)}`,
    o.dias ? ` (${numDias(o.dias)})` : "",
    o.comDespesas ? ", incluindo despesas" : "",
    ".",
    o.versao ? ` Folha v${o.versao} aprovada.` : "",
  ].join("");
}

export type CampoRecibo = "base" | "iva" | "retencao" | "total";
export type DiferencaRecibo = { campo: CampoRecibo; recibo: number; folha: number };

/** Até 1 cêntimo é arredondamento, não é diferença. */
const TOLERANCIA = 0.015;

/**
 * O recibo bate com a folha aprovada? Compara base, IVA, retenção e total. Só
 * o total não chega: com IVA a 23 % e retenção a 23 % o total é igual à base,
 * e um recibo sem IVA nem retenção parecia certo.
 * Os reembolsos ficam de fora: são faturas em nome da produtora, não entram no
 * recibo do técnico.
 */
export function compararRecibo(
  r: Pick<Recibo, "base" | "iva" | "retencao" | "total">,
  t: Partial<Pick<TotaisEnvio, "base" | "iva" | "retencao" | "liquido">>
): DiferencaRecibo[] {
  const pares: [CampoRecibo, number, number | undefined][] = [
    ["base", r.base, t.base],
    ["iva", r.iva, t.iva],
    ["retencao", r.retencao, t.retencao],
    ["total", r.total, t.liquido],
  ];
  return pares
    .filter(([, recibo, folha]) => folha != null && Math.abs(Number(recibo) - Number(folha)) >= TOLERANCIA)
    .map(([campo, recibo, folha]) => ({ campo, recibo: round2(Number(recibo)), folha: round2(Number(folha)) }));
}

/** O recibo refere-se a uma versão que já não é a aprovada (a folha foi
 *  reaberta e aprovada outra vez depois do recibo). */
export const reciboDeOutraVersao = (r: Pick<Recibo, "versao"> | null | undefined, aprovadaVersao?: number | null) =>
  !!r && aprovadaVersao != null && r.versao !== aprovadaVersao;

export const ROTULO_CAMPO_RECIBO: Record<CampoRecibo, string> = {
  base: "Valor base",
  iva: "IVA",
  retencao: "Retenção de IRS",
  total: "Importância recebida",
};
