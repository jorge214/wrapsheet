// Lembrete diário (19/11/2026): as contas PURAS — que notificações agendar,
// dado "agora", a hora escolhida e os dias já preenchidos. Sem relógio, sem
// armazenamento e sem expo-notifications, para se testarem (lembreteDatas.test.ts).
// Quem agenda é lib/lembrete.ts.
//
// Porquê datas soltas e não uma repetição diária: equipas de cinema e
// publicidade trabalham ao fim de semana e com horários que mudam, e um
// "todos os dias às 20:00" cego lembrava também quem já tinha preenchido o
// dia. Agenda-se uma notificação por DIA para os próximos 14 e salta-se o dia
// já preenchido; a janela anda para a frente sempre que a app abre. Quem não
// abre a app durante duas semanas deixa de ser lembrado — de propósito.
//
// Tudo em hora LOCAL do aparelho: o lembrete das 20:00 é às 20:00 de cada dia,
// também nos dias de mudança de hora (o dia tem 23 ou 25 horas, e por isso
// nunca se soma 24 h a uma data — constrói-se cada dia pelo calendário).

export type Hora = { h: number; m: number };

export const HORA_POR_OMISSAO = "20:00";
/** Quantos dias para a frente se agendam (o iOS aceita até 64 pendentes por app). */
export const DIAS_AGENDADOS = 14;
/** Passo do seletor de hora nas Definições. */
export const PASSO_MIN = 30;
/** Prefixo dos identificadores: só se cancelam as notificações DESTE lembrete. */
export const PREFIXO_ID = "lembrete-diario:";

const dois = (n: number) => String(n).padStart(2, "0");

/** "20:00" → { h: 20, m: 0 }. Inválido → null. */
export function lerHora(s: unknown): Hora | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return { h, m: mi };
}

export const horaTexto = (h: Hora) => `${dois(h.h)}:${dois(h.m)}`;

/** A hora guardada, ou a de omissão se a guardada não servir. */
export function horaOuOmissao(s: unknown): string {
  const h = lerHora(s);
  return h ? horaTexto(h) : HORA_POR_OMISSAO;
}

/** Anda `passos` × 30 min na hora, a dar a volta à meia-noite ("23:30" + 1 = "00:00"). */
export function andarHora(s: string, passos: number): string {
  const h = lerHora(s) ?? (lerHora(HORA_POR_OMISSAO) as Hora);
  const dia = 24 * 60;
  // Arredonda primeiro ao passo (uma hora guardada à mão como 20:10 vai para 20:00)
  const base = Math.round((h.h * 60 + h.m) / PASSO_MIN) * PASSO_MIN;
  const total = (((base + passos * PASSO_MIN) % dia) + dia) % dia;
  return horaTexto({ h: Math.floor(total / 60), m: total % 60 });
}

/** O dia de calendário LOCAL de uma data: "2026-11-19". */
export function chaveDia(d: Date): string {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

/**
 * Até que hora o lembrete ainda é o "fim do dia" ANTERIOR. Quem acaba de filmar
 * tarde e escolhe 00:30 está a pensar no dia que acabou de trabalhar, não no
 * que começou há meia hora: o lembrete das 00:30 de 20/11 é o das horas de
 * 19/11, e é o 19/11 preenchido que o cala. Das 06:00 em diante é o próprio dia.
 */
export const MADRUGADA_ATE_H = 6;

/** A hora é de madrugada (o lembrete é o do dia de trabalho ANTERIOR)? */
export const eDeMadrugada = (hora: Hora) => hora.h < MADRUGADA_ATE_H;

/** O dia de trabalho a que diz respeito um lembrete que dispara no dia `diaCal` (ano, mês, dia) à `hora`. */
function diaDeTrabalho(y: number, mo: number, diaCal: number, hora: Hora): string {
  const recua = eDeMadrugada(hora) ? 1 : 0;
  // O meio-dia nunca cai numa mudança de hora: dá o dia de calendário certo
  return chaveDia(new Date(y, mo, diaCal - recua, 12, 0, 0, 0));
}

/**
 * Os dias que uma linha editada AGORA pode calar: hoje e ontem. Ontem conta
 * porque, com um lembrete de madrugada (00:30), quem preenche a linha de
 * ontem às 00:10 ainda vai receber o lembrete de ontem daí a 20 minutos.
 * Marcar ontem quando o lembrete é às 20:00 não muda nada (o de ontem já
 * passou), por isso não é preciso saber a hora escolhida.
 */
export function diasQueContam(agora: Date): string[] {
  const y = agora.getFullYear();
  const mo = agora.getMonth();
  const d = agora.getDate();
  return [chaveDia(new Date(y, mo, d, 12)), chaveDia(new Date(y, mo, d - 1, 12))];
}

export type Agendamento = {
  /** Dia de calendário em que o lembrete dispara ("2026-11-19") */
  dia: string;
  /**
   * Dia de trabalho a que diz respeito: o próprio `dia`, ou a véspera quando a
   * hora é de madrugada (antes das 06:00 — ver MADRUGADA_ATE_H). É este que,
   * preenchido, cala o lembrete.
   */
  refere: string;
  /** Quando dispara */
  quando: Date;
  /** Identificador da notificação: muda com o dia, a hora, a etiqueta (a língua do texto; de madrugada também a versão do conteúdo) e o instante */
  id: string;
};

export const idDoLembrete = (dia: string, hora: Hora, etiqueta = "", quando?: Date) =>
  `${PREFIXO_ID}${dia}T${horaTexto(hora)}${etiqueta ? `|${etiqueta}` : ""}${quando ? `@${quando.getTime()}` : ""}`;
export const eDoLembrete = (id: unknown) => typeof id === "string" && id.startsWith(PREFIXO_ID);

/* ---------- O que vai DENTRO da notificação (e o que se lê no toque) ---------- */

/**
 * O conteúdo (`content.data`) de um lembrete. O toque abre o registo rápido no
 * dia de TRABALHO, e esse só não é o dia em que a notificação dispara nos
 * lembretes de madrugada: aí vai também `refere` (a véspera). Nos outros
 * `refere` seria igual a `dia` e não vai — o conteúdo deles fica como sempre
 * foi, e por isso as notificações que já estavam agendadas continuam a servir.
 */
export type DadosDoLembrete = { lembrete: true; dia: string; refere?: string };

export function dadosDoLembrete(a: Pick<Agendamento, "dia" | "refere">): DadosDoLembrete {
  return a.refere === a.dia ? { lembrete: true, dia: a.dia } : { lembrete: true, dia: a.dia, refere: a.refere };
}

/**
 * Versão do conteúdo dos lembretes de madrugada. `diferencas` só olha para os
 * identificadores: uma notificação já agendada fica com o conteúdo com que
 * nasceu até o identificador mudar. As de madrugada agendadas antes de 25/11/2026
 * não trazem `refere` e abriam o registo rápido no dia errado (o que começou
 * há meia hora, não o que se acabou de trabalhar). Com a versão na etiqueta,
 * os identificadores antigos deixam de ser desejados — são cancelados — e os
 * novos são agendados, uma vez só: da segunda vez em diante já coincidem.
 * Mudar o conteúdo outra vez = subir este número.
 */
export const VERSAO_MADRUGADA = "v2";

/**
 * A etiqueta que entra no identificador: a língua do texto e, de madrugada, a
 * versão do conteúdo. Fora da madrugada o conteúdo não mudou, a etiqueta
 * também não: ninguém com o lembrete às 20:00 vê as 14 notificações refeitas.
 */
export function etiquetaDoLembrete(hora: Hora, lingua: string): string {
  return eDeMadrugada(hora) ? `${VERSAO_MADRUGADA}|${lingua}` : lingua;
}

const eDia = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);

/**
 * O dia a abrir quando se toca numa notificação com este conteúdo: o dia de
 * trabalho (`refere`), senão o dia em que disparou (`dia`), senão null — a de
 * "Experimentar agora" não traz dia nenhum. O conteúdo atravessa o sistema
 * operativo e volta: lê-se sem confiar na forma.
 */
export function diaDoToque(dados: unknown): string | null {
  if (!dados || typeof dados !== "object") return null;
  const d = dados as { dia?: unknown; refere?: unknown };
  if (eDia(d.refere)) return d.refere;
  return eDia(d.dia) ? d.dia : null;
}

/**
 * Os lembretes a agendar: um por dia, de hoje até `dias` - 1 dias depois, à
 * hora escolhida. Ficam de fora os que já passaram (hoje, se a hora já foi) e
 * os de dias de trabalho já preenchidos (com uma hora de madrugada, o dia de
 * trabalho é a véspera — ver MADRUGADA_ATE_H).
 *
 * Mudança de hora: o dia é construído pelo calendário (ano, mês, dia + i), por
 * isso a hora local fica certa nos dias de 23 e de 25 horas. Uma hora que não
 * existe nesse dia (01:30 de 29/03 em Lisboa, que salta da 01:00 para as 02:00)
 * cai para a frente, como o relógio (02:30); uma hora que existe duas vezes
 * (01:30 de 25/10) dispara uma vez só, na primeira.
 *
 * `etiqueta` entra no identificador (a língua do texto e, de madrugada, a
 * versão do conteúdo — ver etiquetaDoLembrete): mudar de língua muda
 * os identificadores e as notificações são refeitas com o texto novo. O
 * instante também entra: quem muda de fuso (uma rodagem nos Açores ou em
 * Madrid) tem as mesmas datas e a mesma hora, mas noutro instante — sem ele as
 * notificações antigas ficavam e tocavam às 20:00 do fuso de casa.
 */
export function lembretesAgendar(
  agora: Date,
  hora: Hora,
  preenchidos: Iterable<string> = [],
  dias: number = DIAS_AGENDADOS,
  etiqueta = ""
): Agendamento[] {
  const feitos = new Set(preenchidos);
  const out: Agendamento[] = [];
  const y = agora.getFullYear();
  const mo = agora.getMonth();
  const d = agora.getDate();
  for (let i = 0; i < dias; i++) {
    // O meio-dia nunca cai numa mudança de hora: dá o dia de calendário certo
    const dia = chaveDia(new Date(y, mo, d + i, 12, 0, 0, 0));
    const refere = diaDeTrabalho(y, mo, d + i, hora);
    if (feitos.has(refere)) continue;
    const quando = new Date(y, mo, d + i, hora.h, hora.m, 0, 0);
    if (quando.getTime() <= agora.getTime()) continue;
    out.push({ dia, refere, quando, id: idDoLembrete(dia, hora, etiqueta, quando) });
  }
  return out;
}

/**
 * Os campos de HORAS de uma linha de dia (as células de hora do editor: edTime
 * em buildPdfHtml.ts). Só mexer num destes conta como "dia preenchido": um dia
 * acrescentado ou duplicado nasce com horas por omissão, e a descrição ou o
 * dinheiro da linha não dizem nada sobre as horas — contar esses calava o
 * lembrete de hoje sem ninguém ter metido horas (achado da revisão de 21/11).
 */
export const CAMPOS_DE_HORAS = ["inicio", "fim", "refeicaoTrabalho"] as const;
export const eCampoDeHoras = (f: unknown) => (CAMPOS_DE_HORAS as readonly unknown[]).includes(f);

/**
 * O que a edição de um campo de uma linha de dia, no editor da folha, diz ao
 * lembrete — `linha` é a linha como FICOU:
 *   • "notar": o dia conta como preenchido (o lembrete dele cala-se);
 *   • "desnotar": a linha ficou com um turno ABERTO (início sem fim) — acertar
 *     a Entrada de um dia que ainda não tem Saída não é preencher o dia: vale
 *     0 € até haver Saída, e o lembrete dessa noite tem de continuar a tocar;
 *   • null: o campo não é de horas, não diz nada.
 */
export function avisoDaEdicaoDeHoras(
  campo: unknown,
  linha: { inicio?: string; fim?: string } | null | undefined
): "notar" | "desnotar" | null {
  if (!eCampoDeHoras(campo)) return null;
  return linha?.inicio && !linha.fim ? "desnotar" : "notar";
}

/** O instante (ms) que vai no fim do identificador ("…@1795201800000"), ou null. */
export function instanteDoId(id: unknown): number | null {
  if (!eDoLembrete(id)) return null;
  const m = /@(\d+)$/.exec(id as string);
  return m ? Number(m[1]) : null;
}

/**
 * O próximo lembrete agendado, a partir dos identificadores que o sistema diz
 * ter pendentes (só os nossos, só os que ainda não passaram). Lê o instante do
 * identificador em vez do `trigger` da notificação, que muda de forma entre
 * iOS e Android. Serve para as Definições mostrarem "Próximo lembrete: …" —
 * a prova, sem esperar pela hora, de que há mesmo um lembrete agendado.
 */
export function proximoDosIds(ids: readonly string[], agora: Date): Date | null {
  let min: number | null = null;
  for (const id of ids) {
    const t = instanteDoId(id);
    if (t != null && t > agora.getTime() && (min == null || t < min)) min = t;
  }
  return min == null ? null : new Date(min);
}

/** "hoje" / "amanhã" / outro dia, para o texto do próximo lembrete (dias de calendário LOCAIS). */
export function qualDia(quando: Date, agora: Date): "hoje" | "amanha" | "outro" {
  const k = chaveDia(quando);
  if (k === chaveDia(agora)) return "hoje";
  if (k === chaveDia(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1, 12))) return "amanha";
  return "outro";
}

/**
 * A lista de dias preenchidos que vale a pena guardar: sem repetidos, só de
 * ontem em diante (os mais antigos já não decidem nada) e no máximo `max`.
 */
export function arrumarPreenchidos(lista: unknown, agora: Date, max = 30): string[] {
  const ontem = chaveDia(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1, 12));
  const ok = Array.isArray(lista)
    ? lista.filter((x): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && x >= ontem)
    : [];
  return [...new Set(ok)].sort().slice(-max);
}

/**
 * O que mudar no que está agendado: cancelar os do lembrete que já não servem
 * e agendar os que faltam. Notificações que não são do lembrete nunca entram.
 */
export function diferencas(
  agendados: readonly string[],
  desejados: readonly Agendamento[]
): { cancelar: string[]; agendar: Agendamento[] } {
  const nossos = agendados.filter(eDoLembrete);
  const querem = new Set(desejados.map((a) => a.id));
  const existem = new Set(nossos);
  return {
    cancelar: nossos.filter((id) => !querem.has(id)),
    agendar: desejados.filter((a) => !existem.has(a.id)),
  };
}
