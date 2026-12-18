// src/producao/regras.ts
//
// O "acordo desta produção": a partir de que hora contam a HE A e a HE B, e
// quantas horas de descanso há entre dois dias antes de se pagar recuperação.
//
// Só HORAS. Os valores em euros (salário, taxas €/h, multiplicadores) são
// sempre os do técnico: a produção nunca os sugere, nem os vê antes do envio.
import { fimSemExtras } from "../storage/novoDia";
import type { Tabela } from "../calc/types";
import type { RegrasHoras } from "./tipos";

/** Como a app sempre fez em Portugal: 12.ª hora, 19.ª hora, 10 h de descanso. */
export const REGRAS_PADRAO: RegrasHoras = { heA: 12, heB: 19, descanso: 10 };

export type ErroRegras = "heA" | "heB" | "descanso";

/** O que está errado num acordo (null = está bem). Horas inteiras nas extras;
 *  o descanso aceita meias horas. */
export function erroRegras(r: Partial<RegrasHoras>): ErroRegras | null {
  const { heA, heB, descanso } = r;
  if (!Number.isInteger(heA) || heA! < 2 || heA! > 24) return "heA";
  if (!Number.isInteger(heB) || heB! <= heA! || heB! > 25) return "heB";
  if (typeof descanso !== "number" || !Number.isFinite(descanso) || descanso < 0 || descanso > 24) return "descanso";
  return null;
}

type TabelaDaFolha = Tabela & { fimNovoDia?: string };

/**
 * Põe o acordo da produção na tabela de uma folha. O salário, as taxas e os
 * multiplicadores do técnico ficam iguais.
 *
 * O motor nunca começa a HE A antes do fim do dia base (H_dia). Se o acordo a
 * começar mais cedo (p.ex. a partir da 10.ª hora com um dia base de 11 h), o
 * dia base desce com ela, e o valor da hora continua a ser o de antes — fica
 * em `horasBase`. Assim o acordo muda QUANTAS horas são extra, nunca quanto
 * vale cada uma.
 *
 * Aplicar duas vezes, ou aplicar outro acordo por cima, parte sempre do dia
 * base do técnico.
 */
export function aplicarAcordo<T extends Tabela>(tabela: T, r: RegrasHoras): T {
  const base = Number(tabela.horasBase ?? tabela.H_dia) || 11;
  const limiar_A = r.heA - 1;
  const H_dia = Math.min(base, limiar_A);
  const { horasBase: _h, fimNovoDia: _f, ...resto } = tabela as TabelaDaFolha;
  const fimNovoDia = fimSemExtras({ H_dia, limiar_A });
  return {
    ...resto,
    H_dia,
    limiar_A,
    limiar_B: r.heB - 1,
    limiar_HR: r.descanso,
    ...(H_dia < base ? { horasBase: base } : {}),
    // A que horas acaba um dia novo, para não nascer já com horas extra
    ...(fimNovoDia ? { fimNovoDia } : {}),
  } as unknown as T;
}

/** O acordo que uma folha está MESMO a usar (o que o motor lê). */
export function acordoDaTabela(t: Tabela): RegrasHoras {
  const H = t.H_dia ?? 11;
  return {
    heA: Math.max(H, t.limiar_A ?? 11) + 1,
    heB: (t.limiar_B ?? 18) + 1,
    descanso: t.limiar_HR ?? t.descanso_min ?? 11,
  };
}

/** Esta folha segue o acordo da produção? */
export function segueAcordo(t: Tabela, r: RegrasHoras): boolean {
  const a = acordoDaTabela(t);
  return a.heA === Number(r.heA) && a.heB === Number(r.heB) && a.descanso === Number(r.descanso);
}

const num = (n: number) => String(n).replace(".", ",");

/** O acordo em três linhas, para a área da produtora (português). */
export function linhasAcordo(r: RegrasHoras): { rotulo: string; valor: string }[] {
  return [
    { rotulo: "Hora extra A", valor: `a partir da ${num(r.heA)}.ª hora` },
    { rotulo: "Hora extra B", valor: `a partir da ${num(r.heB)}.ª hora` },
    { rotulo: "Recuperação", valor: `com menos de ${num(r.descanso)} h de descanso entre dois dias` },
  ];
}

/** O acordo numa linha: "HE A da 12.ª hora · HE B da 19.ª · recuperação abaixo de 10 h". */
export const textoAcordo = (r: RegrasHoras) =>
  `HE A a partir da ${num(r.heA)}.ª hora · HE B a partir da ${num(r.heB)}.ª · recuperação abaixo de ${num(r.descanso)} h de descanso`;
