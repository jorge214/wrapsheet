// O dia NOVO de uma folha: os valores com que uma linha nasce.
//
// Até 25/11/2026 estavam escritos em três sítios (defaultDia e cinemaWeekDias
// em projects.ts, e o "ws:addDay" do editor em app/projects/[id].tsx). O
// registo rápido (/hoje) também cria linhas, e um quarto sítio à mão era a
// maneira certa de os quatro deixarem de dizer o mesmo. Agora é só aqui.
//
// Módulo puro (sem i18n nem armazenamento, para se testar): quem chama dá a
// descrição já traduzida. A ORDEM das chaves é a de sempre — é a que fica
// gravada, e o editor compara linhas pelo texto do JSON (storage/merge.ts).
import { isFeriadoPT } from "../calc/feriadosPT";

/** Horário com que um dia de trabalho nasce, por formato de folha. */
export const HORAS_NOVO_DIA = {
  // Publicidade: 10 h (o salário é o do dia; em Portugal as extras contam da
  // 12.ª hora). Com um horário base mais curto noutra região: ver fimSemExtras.
  publicidade: { inicio: "08:00", fim: "18:00" },
  // Cinema: 11 h de horário = 10 h de trabalho + 1 h de refeição, sem extras
  cinema: { inicio: "08:00", fim: "19:00" },
} as const;

/** `fimNovoDia` = o da tabela da folha (só publicidade; ausente = 18:00). */
export function horasPorOmissao(cinema: boolean, fimNovoDia?: string): { inicio: string; fim: string } {
  if (cinema) return HORAS_NOVO_DIA.cinema;
  return fimNovoDia ? { inicio: HORAS_NOVO_DIA.publicidade.inicio, fim: fimNovoDia } : HORAS_NOVO_DIA.publicidade;
}

/**
 * Fim com que um dia de publicidade nasce numa folha cujas horas extra começam
 * antes das 10 h (Espanha e Alemanha: 8 h): 08:00–18:00 eram 2 h extra que
 * ninguém tinha feito, em cada dia novo. undefined = as 18:00 de sempre.
 *
 * Fica gravado na tabela da folha (`tabela.fimNovoDia`, campo aditivo no blob),
 * para o "+ dia", o "Limpar" e o registo rápido saberem quais são as horas
 * com que o dia nasceu. As folhas de Portugal e as antigas não o têm.
 */
export function fimSemExtras(r: { H_dia: number; limiar_A: number }): string | undefined {
  const min = Math.round(Math.max(r.H_dia, r.limiar_A) * 60);
  if (!(min > 0) || min >= 600) return undefined;
  const t = 8 * 60 + min;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** O fim gravado na folha, se o tiver. O campo vive fora do tipo Tabela de
 *  propósito, como a marca de exemplo: pô-lo lá muda o texto de um erro de
 *  tipos antigo da linha de base e o verify bloqueia. */
export function fimNovoDiaDe(p: unknown): string | undefined {
  const f = (p as { tabela?: { fimNovoDia?: unknown } } | null | undefined)?.tabela?.fimNovoDia;
  return typeof f === "string" && /^\d{2}:\d{2}$/.test(f) ? f : undefined;
}

export type DiaNovo = {
  descricao: string;
  data: string;
  continuo: boolean;
  inicio: string;
  refeicaoTrabalho: string;
  jantarTrabalho: string;
  fim: string;
  meioDia: boolean;
  tempoTransporteMin: number;
  diaSemTrabalho: boolean;
  ajRefeicao: number;
  ajViatura: number;
  ajTelefone: number;
  ajMaterial: number;
  ajPerDiem: number;
  folga?: boolean;
  feriado?: boolean;
};

export type OpcoesNovoDia = {
  /** Descrição já traduzida ("Filmagem") */
  descricao: string;
  /** Folha de cinema: 08:00–19:00 e, na região PT, o feriado marcado */
  cinema?: boolean;
  /** Região fiscal Portugal (só conta no cinema: feriados obrigatórios a dobrar) */
  regiaoPT?: boolean;
  /** Horas escritas em vez das predefinidas (o registo rápido: a Entrada marcada, a Saída "" ) */
  inicio?: string;
  fim?: string;
};

/** Um dia de trabalho novo para a data `data` ("YYYY-MM-DD"). */
export function novoDia(data: string, o: OpcoesNovoDia): DiaNovo {
  const horas = horasPorOmissao(!!o.cinema);
  const dia: DiaNovo = {
    descricao: o.descricao,
    data,
    continuo: false,
    inicio: o.inicio ?? horas.inicio,
    refeicaoTrabalho: "00:00",
    jantarTrabalho: "00:00",
    fim: o.fim ?? horas.fim,
    meioDia: false,
    tempoTransporteMin: 0,
    diaSemTrabalho: false,
    // Ajudas a 0 — só entram quando negociadas/cobradas. Horas extra SEM
    // override: calculam automaticamente pelas condições do perfil (forçar
    // um valor — incluindo 0 — faz-se na folha; apagar volta ao automático).
    ajRefeicao: 0, ajViatura: 0, ajTelefone: 0, ajMaterial: 0, ajPerDiem: 0,
  };
  // Cinema (região PT): feriado obrigatório nasce marcado a dobrar
  if (o.cinema && o.regiaoPT && isFeriadoPT(data)) dia.feriado = true;
  return dia;
}

/**
 * Linha de FOLGA de uma semana de cinema: sem horas (descanso, 0 €). Nunca
 * leva feriado — uma folga trabalhada já é paga a dobrar por ser folga.
 */
export function novaFolga(data: string, descricao: string): DiaNovo {
  return { ...novoDia(data, { descricao }), folga: true, inicio: "", fim: "" };
}
