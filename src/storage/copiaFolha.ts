// O que muda quando se COPIA uma folha (duplicar, para outro mês, para outro
// perfil). Módulo puro (sem AsyncStorage), para se testar.
//
// Até 15/12/2026 as cópias levavam o "pago" do original: a lista mostrava a
// cópia em "A Receber" e o Painel contava-a em "Pago". E "duplicar para outro
// mês" só mudava o mês do cabeçalho: a folha de janeiro saía no PDF com as
// datas de dezembro.
import dayjs from "dayjs";
import { diasSemRegisto } from "./registoMarca";

/** Os dias de uma cópia: sem a marca do registo rápido e por pagar. */
export function diasDaCopia<T extends object>(dias: readonly T[] | undefined | null): T[] {
  return diasSemRegisto(dias).map((d) => ((d as { pago?: boolean }).pago ? { ...d, pago: false } : d));
}

const iso = (d: dayjs.Dayjs) => d.format("YYYY-MM-DD");
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const valida = (s: unknown): s is string => typeof s === "string" && DATA.test(s) && dayjs(s).isValid();

/** A data, `n` dias depois. O que não for uma data fica como está. */
export function somaDias<T extends string | undefined>(data: T, n: number): T {
  return n && valida(data) ? (iso(dayjs(data).add(n, "day")) as T) : data;
}

/**
 * Quantos dias avançar (ou recuar) as datas para a folha passar para `mes`/`ano`.
 *
 * TODAS as datas andam o mesmo número de dias: os intervalos entre elas ficam
 * iguais, e é deles que saem as horas de recuperação.
 *   • Publicidade: o 1.º dia fica com o mesmo número no mês novo. Se assim a
 *     folha passasse do fim do mês e couber nele, recua até caber (29-30-31 de
 *     janeiro → 26-27-28 de fevereiro).
 *   • Cinema: semanas inteiras, para a segunda continuar segunda e as folgas
 *     no fim de semana; fica a semana mais próxima do mesmo número de dia que
 *     começa dentro do mês.
 */
export function avancoParaMes(datas: readonly (string | undefined)[], mes: number, ano: number, cinema: boolean): number {
  const ok = datas.filter(valida).sort();
  if (!ok.length) return 0;
  const primeira = dayjs(ok[0]);
  const ultima = dayjs(ok[ok.length - 1]);
  const dia1 = dayjs(new Date(ano, mes - 1, 1));
  const noMes = dia1.daysInMonth();
  // Dias de calendário entre duas datas (arredondado: a mudança da hora faz
  // dias de 23 e de 25 horas)
  const entre = (a: dayjs.Dayjs, b: dayjs.Dayjs) => Math.round(b.diff(a, "hour") / 24);

  let dia = Math.min(primeira.date(), noMes);
  if (cinema) {
    const doMesmo = (d: number) => dia1.date(d).day() === primeira.day();
    for (let k = 0; k < 7; k++) {
      if (dia - k >= 1 && doMesmo(dia - k)) { dia = dia - k; break; }
      if (dia + k <= noMes && doMesmo(dia + k)) { dia = dia + k; break; }
    }
  } else {
    const duracao = entre(primeira, ultima);
    if (dia + duracao > noMes && duracao < noMes) dia = noMes - duracao;
  }
  return entre(primeira, dia1.date(dia));
}
