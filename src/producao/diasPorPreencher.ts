// src/producao/diasPorPreencher.ts
//
// Os dias da produção que ainda não estão na folha do técnico. NÃO são linhas da
// folha: uma linha sem horas não é neutra para o motor (o dia de antes ganhava
// recuperação que ninguém fez). São só uma lista, calculada das datas da
// produção; o dia entra na folha quando se escrevem as horas.
//
// "Não trabalhei neste dia" fica no blob da folha (`diasTirados`), fora do tipo
// ProjectState como a marca de exemplo. Uma app antiga que grave a folha deita a
// lista fora, e os dias voltam a aparecer: nada se perde.
import { dataValida, somarDias } from "./datas";

/** Acima disto (um mês) uma lista de dias já não ajuda. */
const MAXIMO = 31;

type ComDias = { dias: { data?: string }[] };

export function diasTirados(folha: unknown): string[] {
  const x = (folha as { diasTirados?: unknown } | null | undefined)?.diasTirados;
  return Array.isArray(x) ? x.filter((d): d is string => typeof d === "string" && dataValida(d)) : [];
}

export function diasPorPreencher(folha: ComDias, producao: { inicio: string; fim: string }): string[] {
  const { inicio, fim } = producao;
  if (!dataValida(inicio) || !dataValida(fim) || fim > somarDias(inicio, MAXIMO - 1)) return [];
  const fora = new Set([...folha.dias.map((d) => d.data), ...diasTirados(folha)]);
  const out: string[] = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) if (!fora.has(d)) out.push(d);
  return out;
}

/** A folha com mais um dia, no lugar que a data dele pede. */
export function juntarDia<P extends ComDias>(folha: P, dia: P["dias"][number] & { data: string }): P {
  const i = folha.dias.findIndex((d) => !!d.data && d.data > dia.data);
  const onde = i < 0 ? folha.dias.length : i;
  return { ...folha, dias: [...folha.dias.slice(0, onde), dia, ...folha.dias.slice(onde)] };
}

/** "Não trabalhei": estas datas deixam de se pedir. */
export const tirarDias = <P extends ComDias>(folha: P, datas: string[]): P =>
  ({ ...folha, diasTirados: [...new Set([...diasTirados(folha), ...datas])].sort() });
