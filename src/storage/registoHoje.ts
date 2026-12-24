// Registo rápido (/hoje, 25/11/2026): marcar a ENTRADA e a SAÍDA de um dia sem
// abrir a folha. Aqui estão as contas PURAS — sem relógio, sem armazenamento e
// sem rede, para se testarem (registoHoje.test.ts). Quem lê, grava e envia é
// gravarRegisto.ts; o ecrã só mostra o que isto decide.
//
// As regras, decididas pelo Jorge e por quem anda no décor há uma vida:
//
//  • Marcar a Entrada deixa a Saída VAZIA (fim = ""). Nunca se escreve uma
//    saída prevista: uma hora inventada na folha é uma hora que alguém fatura
//    ou deixa de faturar sem ter dado por ela.
//  • O ecrã é a confirmação: mostra sempre QUE folha e QUE dia vão ser
//    escritos, e um toque grava. O que pode custar dinheiro pergunta primeiro
//    (classificarRegisto): uma folga que passa a ser paga a dobrar, horas
//    escritas à mão na folha, uma saída já marcada. E uma Saída marcada num
//    dia cuja Entrada é só a hora com que a folha nasce (necessidadeDoRegisto,
//    que é o que o ecrã e a gravação usam).
//  • Aqui só entram o início e o fim de cada dia. Refeições, ajudas, taxas e
//    dinheiro ficam para a folha. Nunca se cria uma FOLHA por aqui.
//  • O motor (calc/) emparelha cada linha com a seguinte PELA ORDEM da lista
//    — ninguém ordena os dias. Uma linha nova metida fora da ordem das datas
//    perdia em silêncio o descanso e as horas de recuperação: por isso entra
//    sempre a seguir à última linha com data igual ou anterior (inserirPorData).
//  • `data` é o dia em que o turno COMEÇA. Uma saída à 01:30 de um turno que
//    começou às 08:00 da véspera escreve-se na linha da véspera, e o motor lê
//    fim < início como "dia seguinte" (+24 h) — a duração aqui faz a mesma conta.
import { dayGapMinutes, diaComHoras, hmToMinutes, turnoAberto } from "../calc/engine";
import { isCinema } from "../calc/project";
import { chaveDia, MADRUGADA_ATE_H } from "../lib/lembreteDatas";
import { editarCampoDia } from "./diaEdicao";
import { eExemplo, semExemplo } from "./exemploMarca";
import { fimNovoDiaDe, horasPorOmissao, novoDia } from "./novoDia";
import type { Dia } from "./projects";
import { temRegisto, type RegistoDia } from "./registoMarca";

/** O que estas contas precisam de uma folha (serve aos dois ProjectState que ainda coexistem). */
export type Folha = {
  id: string;
  formato?: string;
  profileId?: string;
  /** Folha marcada como PAGA: está fechada, nunca é alvo do registo rápido (folhasCandidatas) */
  pago?: boolean;
  updatedAt?: string | number;
  projeto: { mes: number; ano: number };
  dias: Dia[];
};

/* ───────────────────────── Horas e datas ───────────────────────── */

const dois = (n: number) => String(n).padStart(2, "0");

/** "HH:MM" válido (00:00 a 23:59)? */
export function eHora(s: unknown): s is string {
  return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** "YYYY-MM-DD" de um dia que existe? */
export function eDataISO(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = new Date(s + "T00:00:00Z");
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s;
}

/** A hora do relógio do aparelho: "08:12". Os segundos caem (08:12:59 é 08:12). */
export function horaDe(agora: Date): string {
  return `${dois(agora.getHours())}:${dois(agora.getMinutes())}`;
}

/** O dia de calendário LOCAL: "2026-11-25". Antes das 06:00 continua a ser hoje. */
export function hojeISO(agora: Date): string {
  return chaveDia(agora);
}

/** `n` dias para a frente (ou para trás) de uma data ISO. Pelo calendário, sem horas: não tropeça na mudança de hora. */
export function andarData(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** 0 = domingo … 6 = sábado, da data ISO (pelo calendário, sem fuso). */
export function diaDaSemana(iso: string): number {
  return new Date(iso + "T00:00:00Z").getUTCDay();
}

/**
 * Uma hora escrita à mão → "HH:MM". As MESMAS regras do editor da folha (o
 * fmtTime do editorScript em export/buildPdfHtml.ts, reescrito aqui porque
 * aquele vive dentro de um <script> injetado):
 *   • 1 ou 2 dígitos = hora certa ("8" → 08:00, "12" → 12:00);
 *   • 3 ou 4 dígitos = HH:MM. A hora leva 2 dígitos se os 2 primeiros forem
 *     uma hora (≤ 23), senão 1 ("845" → 08:45, "0845" → 08:45, "1345" → 13:45);
 *   • um único dígito de minutos vale as DEZENAS ("134" → 13:40, "085" → 08:50);
 *   • minutos acima de 59 são RECUSADOS (null), nunca cortados para :59 — era
 *     assim que um 17:00 mal escrito virava 16:59 sem ninguém dar por isso;
 *   • nada depois das 23:59.
 * Duas diferenças, as duas para o lado de não escrever uma hora que a pessoa
 * não quis (o editor tem a máscara ao vivo, que mostra o que vai ficar; um
 * campo de texto simples não):
 *   • com separador escrito ("8:05", "8h30", "1:30") vale o que está de cada
 *     lado dele — "1:30" lido só pelos dígitos dava 13:00;
 *   • quatro dígitos que não começam por uma hora ("2530") são recusados — o
 *     editor lia 02:53 e deixava cair o último dígito.
 * Devolve "" para vazio e null para o que não é uma hora.
 */
export function normalizarHora(texto: unknown): string | null {
  const s = String(texto ?? "").trim();
  if (!s) return "";
  const sep = /^(\d{1,2})\s*[:hH.,]\s*(\d{0,2})$/.exec(s);
  let hh: string;
  let resto: string;
  if (sep) {
    hh = sep[1];
    resto = sep[2];
  } else {
    const d = s.replace(/\D/g, "").slice(0, 4);
    if (!d) return null;
    const nHora = d.length >= 2 && parseInt(d.slice(0, 2), 10) <= 23 ? 2 : 1;
    hh = d.slice(0, nHora);
    resto = d.slice(nHora);
    if (resto.length > 2) return null;
  }
  const mm = resto.length === 0 ? "00" : resto.length === 1 ? resto + "0" : resto.slice(0, 2);
  const h = parseInt(hh, 10);
  const m = parseInt(mm, 10);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h > 23 || m > 59) return null;
  return `${dois(h)}:${dois(m)}`;
}

/**
 * A máscara AO VIVO do editor da folha, para um campo de hora: os dois pontos
 * aparecem a partir do 3.º dígito e nunca se mostra uma hora impossível
 * ("83" → "8:3"). `apagando` deixa descer ("13:" → "13"). Ao sair do campo
 * usa-se normalizarHora.
 *
 * Um separador ESCRITO pela pessoa (teclado físico: "1:30", "1h30") fica onde
 * ela o pôs: a hora é o que está antes dele, os minutos (até 2 dígitos) o que
 * está depois. Lido só pelos dígitos, "1:3" passava a "13:" e "1:30" acabava
 * em 13:00 — "2:15" em 21:50, "0:45" em 04:50. É a mesma regra do
 * normalizarHora, que é quem lê o campo no fim. Os dois pontos que a própria
 * máscara pôs dão o mesmo resultado pelos dois caminhos ("08:4", "8:30").
 */
export function mascararHora(texto: unknown, apagando = false): string {
  const cru = String(texto ?? "");
  const sep = /^\s*(\d{1,2})\s*[:hH.,](.*)$/.exec(cru);
  if (sep && parseInt(sep[1], 10) <= 23) {
    const min = sep[2].replace(/\D/g, "").slice(0, 2);
    // a apagar, sem minutos, o separador também sai ("1:" → "1")
    return !min && apagando ? sep[1] : sep[1] + ":" + min;
  }
  const d = cru.replace(/\D/g, "").slice(0, 4);
  if (d.length <= 1) return d;
  const nHora = parseInt(d.slice(0, 2), 10) <= 23 ? 2 : 1;
  const h = d.slice(0, nHora);
  const m = d.slice(nHora);
  if (!m) return apagando ? h : h + ":";
  return h + ":" + m;
}

/**
 * Minutos entre o início e o fim, com a conta do MOTOR (calc/engine.ts): fim
 * antes do início = acaba no dia seguinte (+24 h). É o relógio puro — a
 * refeição trabalhada e o transporte, que o motor soma, só se metem na folha.
 * null se faltar uma das horas.
 */
export function duracaoMin(inicio: string, fim: string): number | null {
  if (!eHora(inicio) || !eHora(fim)) return null;
  const i = hmToMinutes(inicio);
  const f = hmToMinutes(fim);
  return (f < i ? f + 1440 : f) - i;
}

/**
 * O fim é ANTES do início: com a conta do motor, o turno acaba no dia
 * seguinte. O ecrã diz isso ao pé das horas — um "07:00" escrito por engano
 * no fim de um dia que começou às 08:00 são 23 horas de turno, não uma gralha
 * que se veja sozinha. false se faltar uma das horas.
 */
export function acabaNoDiaSeguinte(inicio: string, fim: string): boolean {
  return eHora(inicio) && eHora(fim) && hmToMinutes(fim) < hmToMinutes(inicio);
}

/** 1050 → "17h30"; 600 → "10h00". */
export function formatarDuracao(min: number): string {
  const v = Math.max(0, Math.round(min));
  return `${Math.floor(v / 60)}h${dois(v % 60)}`;
}

/* ───────────────────────── Linhas ───────────────────────── */

// Turno ABERTO: tem início e não tem fim (qualquer linha assim — não é preciso
// mais sinal nenhum). A definição é UMA só, a do motor (calc/engine.ts): é a
// mesma pergunta que faz o dia valer 0 € até haver saída, e duas cópias dela
// acabavam por dizer coisas diferentes. Sai daqui também, para o ecrã e os
// testes do registo não irem buscar ao motor.
export { turnoAberto };

/**
 * A folha tem algum turno aberto (de qualquer dia)? Para quem mostra dinheiro:
 * o motor dá 0 € a um dia com início e sem fim (calcDay, regra de 24/11/2026)
 * — a folha vale a soma dos OUTROS dias até a saída ser marcada. Enquanto
 * houver um turno aberto, o total da folha é PROVISÓRIO: falta-lhe esse dia.
 * (A exportação do PDF recusa um dia com entrada e sem saída.)
 * Um "dia sem trabalho" não conta: o motor ignora-lhe as horas.
 */
export function temTurnoAberto(p: Pick<Folha, "dias">): boolean {
  return (p.dias ?? []).some((d) => !d.diaSemTrabalho && turnoAberto(d));
}

/**
 * Minutos (de relógio) desde o início da linha até `agora`, contando os dias
 * de calendário entre a data da linha e hoje. Negativo se o início ainda não
 * chegou. null sem início ou sem data válidos.
 *
 * Pelo CALENDÁRIO e não por instantes: é a conta que o motor vai fazer com o
 * que ficar escrito (fim − início, +24 h), e num dia de mudança de hora os
 * instantes diziam mais ou menos uma hora do que a folha.
 */
export function minutosDesdeEntrada(d: Pick<Dia, "data" | "inicio">, agora: Date): number | null {
  if (!eHora(d.inicio) || !eDataISO(d.data)) return null;
  return dayGapMinutes(d.data, hojeISO(agora)) + hmToMinutes(horaDe(agora)) - hmToMinutes(d.inicio);
}

/** Até quantas horas um turno aberto se fecha com "Saída agora". Acima disto pede-se a hora. */
export const TURNO_MAX_H = 20;

/**
 * A linha tal como o ecrã a mostrou, no que interessa ao registo: data, horas,
 * folga/feriado e a marca. Se algum destes mudou entretanto (outro aparelho, a
 * folha aberta noutro separador), o que o ecrã mostrou e confirmou já não é
 * verdade e não se escreve nada. A descrição, as ajudas ou o "pago" não
 * contam: o registo não lhes toca.
 */
export function impressaoDaLinha(d: Dia): string {
  return JSON.stringify([
    d.data ?? "", d.inicio ?? "", d.fim ?? "", !!d.folga, !!d.feriado, !!d.diaSemTrabalho,
    d.registo?.entradaEm ?? "", d.registo?.saidaEm ?? "",
  ]);
}

// Comparação de linhas INTEIRAS sem depender da ordem das chaves nem de chaves
// a undefined (ler a folha do armazenamento pode acrescentá-las).
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) o[k] = canon(x);
    }
    return o;
  }
  return v;
}
/** As duas linhas são iguais em TUDO? */
export function mesmaLinha(a: unknown, b: unknown): boolean {
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}

export type ResumoLinha = {
  indice: number;
  data: string;
  /** 0 = domingo … 6 = sábado */
  diaSemana: number;
  inicio: string;
  fim: string;
  /**
   * "por_registar" = sem horas (vazia, ou com horas que não fazem um dia);
   * "em_curso" = Entrada marcada, Saída por marcar ("em curso desde 08:12");
   * "completo" = início e fim ("08:12–19:47").
   */
  estado: "por_registar" | "em_curso" | "completo";
  /** Só em "completo": minutos de relógio do início ao fim (conta do motor). */
  duracaoMin: number | null;
  /** O turno acaba no dia seguinte (fim antes do início). */
  passaMeiaNoite: boolean;
  /** As horas são só as predefinidas do formato e ninguém as registou: substituem-se sem perguntar. */
  porOmissao: boolean;
  /** Tem a marca do registo rápido. */
  registado: boolean;
  folga: boolean;
  feriado: boolean;
  /** "Dia sem trabalho" (dia OFF da folha antiga): o motor paga 0 e ignora as horas. */
  semTrabalho: boolean;
  /** Ver impressaoDaLinha */
  impressao: string;
};

/** As horas da linha são só as predefinidas do formato, sem marca do registo? */
function soOmissao(d: Dia, cinema: boolean, fimNovoDia?: string): boolean {
  const h = horasPorOmissao(cinema, fimNovoDia);
  return d.inicio === h.inicio && d.fim === h.fim && !temRegisto(d);
}

/** `fimNovoDia`: o da tabela da folha, se o tiver (ver novoDia.ts) */
export function resumoDaLinha(d: Dia, indice: number, cinema: boolean, fimNovoDia?: string): ResumoLinha {
  const completo = diaComHoras(d);
  const estado: ResumoLinha["estado"] = turnoAberto(d) ? "em_curso" : completo ? "completo" : "por_registar";
  return {
    indice,
    data: d.data,
    diaSemana: eDataISO(d.data) ? diaDaSemana(d.data) : 0,
    inicio: d.inicio || "",
    fim: d.fim || "",
    estado,
    duracaoMin: completo ? duracaoMin(d.inicio, d.fim) : null,
    passaMeiaNoite: completo && hmToMinutes(d.fim) < hmToMinutes(d.inicio),
    porOmissao: soOmissao(d, cinema, fimNovoDia),
    registado: temRegisto(d),
    folga: !!d.folga,
    feriado: !!d.feriado,
    semTrabalho: !!d.diaSemTrabalho,
    impressao: impressaoDaLinha(d),
  };
}

/** TODAS as linhas da folha, pela ordem em que lá estão (a lista compacta do ecrã). */
export function linhasDaFolha(p: Folha): ResumoLinha[] {
  const cinema = isCinema(p);
  return (p.dias ?? []).map((d, i) => resumoDaLinha(d, i, cinema, fimNovoDiaDe(p)));
}

/* ───────────────────────── Foco (que dia, que linha) ───────────────────────── */

export type Foco = {
  data: string;
  /** A linha exata. null quando não há linha para a data ou há várias. */
  indice: number | null;
  /**
   * "linha" = há uma linha alvo;
   * "falta" = a folha não tem linha para esta data;
   * "varias" = várias linhas com esta data (dia duplicado): NÃO se escreve
   * até a pessoa tocar numa delas na lista (focarLinha).
   */
  estado: "linha" | "falta" | "varias";
};

/** Focar um DIA: a linha dele, se houver uma e uma só. */
export function focarData(p: Pick<Folha, "dias">, data: string): Foco {
  const linhas: number[] = [];
  (p.dias ?? []).forEach((d, i) => { if (d.data === data) linhas.push(i); });
  if (linhas.length === 1) return { data, indice: linhas[0], estado: "linha" };
  return { data, indice: null, estado: linhas.length ? "varias" : "falta" };
}

/** Focar exatamente UMA linha (o toque na lista). null se a linha não existe. */
export function focarLinha(p: Pick<Folha, "dias">, indice: number): Foco | null {
  const d = p.dias?.[indice];
  return d ? { data: d.data, indice, estado: "linha" } : null;
}

/**
 * O mesmo foco sobre a folha ACABADA DE RELER (ao voltar ao ecrã, depois de
 * trazer a cópia da cloud). Fica na mesma linha se ela continua no sítio com a
 * mesma data; senão volta a focar o DIA — e se esse dia passou a ter várias
 * linhas (ou nenhuma), é isso que o ecrã mostra, sem adivinhar qual era.
 */
export function refocar(p: Pick<Folha, "dias">, foco: Foco): Foco {
  if (foco.estado === "linha" && foco.indice != null && p.dias?.[foco.indice]?.data === foco.data) {
    return { data: foco.data, indice: foco.indice, estado: "linha" };
  }
  return focarData(p, foco.data);
}

/** O que há na folha para o foco: é o que o ecrã (e o cartão da página inicial) mostra. */
export type SituacaoFoco =
  /** Uma linha alvo, com o resumo dela */
  | { tipo: "linha"; linha: ResumoLinha }
  /** Publicidade: o dia ainda não está na folha — a Entrada acrescenta-o */
  | { tipo: "falta" }
  /** Cinema: o dia não é desta semana — mudar de folha ou criar a dessa semana */
  | { tipo: "fora_da_semana" }
  /** Várias linhas com a data: escolher uma na lista */
  | { tipo: "varias" };

export function situacaoDoFoco(p: Folha, foco: Foco): SituacaoFoco {
  if (foco.estado === "varias") return { tipo: "varias" };
  const d = foco.estado === "linha" && foco.indice != null ? p.dias?.[foco.indice] : undefined;
  if (d) return { tipo: "linha", linha: resumoDaLinha(d, foco.indice as number, isCinema(p), fimNovoDiaDe(p)) };
  return isCinema(p) ? { tipo: "fora_da_semana" } : { tipo: "falta" };
}

/**
 * O passo seguinte para a situação: é o rótulo do botão do cartão da página
 * inicial (Entrada / Saída / Ver) e, no ecrã, qual dos dois botões grandes vai
 * em destaque.
 *   • turno em curso → "saida";
 *   • dia por registar (sem linha, linha vazia, ou só com as horas
 *     predefinidas do formato) → "entrada";
 *   • tudo o resto → "ver": dia já completo, folga sem horas (ninguém está a
 *     pedir uma entrada num dia de descanso — e com horas era pago a dobrar),
 *     "dia sem trabalho", dia de outra semana, várias linhas.
 */
export type ProximoPasso = "entrada" | "saida" | "ver";
export function proximoPasso(s: SituacaoFoco): ProximoPasso {
  if (s.tipo === "falta") return "entrada";
  if (s.tipo !== "linha" || s.linha.semTrabalho) return "ver";
  if (s.linha.estado === "em_curso") return "saida";
  if (s.linha.folga && s.linha.estado === "por_registar") return "ver";
  return s.linha.estado === "por_registar" || s.linha.porOmissao ? "entrada" : "ver";
}

/**
 * O que o ecrã viu, para a gravação encontrar a MESMA linha na folha acabada
 * de ler: o índice e a impressão da linha; ou, sem linha, só a data.
 */
export type RefLinha = { data: string; indice: number | null; impressao?: string };

/** A referência do foco atual. null quando há várias linhas e nenhuma foi escolhida. */
export function refDoFoco(p: Pick<Folha, "dias">, foco: Foco): RefLinha | null {
  if (foco.estado === "varias") return null;
  if (foco.estado === "falta" || foco.indice == null) return { data: foco.data, indice: null };
  const d = p.dias?.[foco.indice];
  return d ? { data: d.data, indice: foco.indice, impressao: impressaoDaLinha(d) } : null;
}

export type Localizacao =
  | { estado: "ok"; foco: Foco }
  | { estado: "alterado"; motivo: "linha_mudou" | "linha_ambigua" | "linha_apareceu" };

/**
 * Encontra na folha ACABADA DE LER a linha que o ecrã mostrou.
 *   • Pelo índice, se a linha lá continua igual ao que se viu.
 *   • Senão (entrou ou saiu uma linha antes dela), pela data — só se houver
 *     UMA linha com essa data e for a mesma que se viu.
 *   • Mudou, desapareceu ou há várias com a data: "alterado" — não se escreve.
 * Sem linha (o ecrã ia criá-la): só serve se continuar a não haver nenhuma
 * com essa data; se entretanto apareceu uma, é outra conversa ("alterado").
 */
export function localizarLinha(dias: readonly Dia[], ref: RefLinha): Localizacao {
  const comData: number[] = [];
  dias.forEach((d, i) => { if (d.data === ref.data) comData.push(i); });
  if (ref.indice == null) {
    return comData.length
      ? { estado: "alterado", motivo: "linha_apareceu" }
      : { estado: "ok", foco: { data: ref.data, indice: null, estado: "falta" } };
  }
  const noSitio = dias[ref.indice];
  if (noSitio && impressaoDaLinha(noSitio) === ref.impressao) {
    return { estado: "ok", foco: { data: noSitio.data, indice: ref.indice, estado: "linha" } };
  }
  if (comData.length > 1) return { estado: "alterado", motivo: "linha_ambigua" };
  if (comData.length === 1 && impressaoDaLinha(dias[comData[0]]) === ref.impressao) {
    return { estado: "ok", foco: { data: ref.data, indice: comData[0], estado: "linha" } };
  }
  return { estado: "alterado", motivo: "linha_mudou" };
}

/* ───────────────────────── Inserir pela data ───────────────────────── */

/**
 * Mete um dia novo na lista PELA ORDEM DAS DATAS: logo a seguir à última linha
 * com a MAIOR data igual ou anterior à dele (no início, se todas forem
 * posteriores). O motor calcula o descanso de cada linha com a que vem A
 * SEGUIR na lista; um dia acrescentado ao fim, fora da ordem, ficava sem par e
 * as horas de recuperação desapareciam da folha sem aviso.
 *
 * A maior data, e não a última linha que serve: numa lista fora de ordem
 * (20, 21, 25, 22) o dia 26 fica a seguir ao 25 — é do 25 que ele é o dia
 * seguinte. A seguir ao 22, o 25 perdia o par e a recuperação dele.
 */
export function inserirPorData<T extends { data: string }>(dias: readonly T[], novo: T): { dias: T[]; indice: number } {
  let indice = 0;
  let maior = "";
  dias.forEach((d, i) => {
    const data = String(d.data ?? "");
    if (data <= novo.data && data >= maior) {
      maior = data;
      indice = i + 1;
    }
  });
  return { dias: [...dias.slice(0, indice), novo, ...dias.slice(indice)], indice };
}

/* ───────────────────────── O que uma escrita precisa ───────────────────────── */

export type AcaoRegisto =
  /** "Entrada agora": início = a hora de `agora`, fim = "" */
  | { tipo: "entrada" }
  /** "Saída agora": fim = a hora de `agora` */
  | { tipo: "saida" }
  /** Acerto à mão: os valores FINAIS dos dois campos ("HH:MM", ou "" para vazio) */
  | { tipo: "manual"; inicio: string; fim: string };

export type Confirmacao =
  /** Publicidade: a data nova cai fora do mês da folha ("Esta folha é de 10/2026. Acrescentar o dia 25/11/2026?") */
  | { tipo: "outro_mes"; data: string; mes: number; ano: number }
  /** Cinema: linha de FOLGA sem horas ("Com horas passa a ser pago a dobrar. Continuar?") */
  | { tipo: "folga"; data: string }
  /** Horas escritas à mão na folha ("Este dia já tem 09:00–20:00 na folha. Substituir?") */
  | { tipo: "substituir"; inicio: string; fim: string }
  /** Já havia uma Entrada (ou horas do registo rápido): marcar outra apaga-as */
  | { tipo: "entrada_ja_marcada"; inicio: string; fim: string }
  /** Já havia uma Saída marcada */
  | { tipo: "saida_ja_marcada"; fim: string }
  /**
   * "Saída agora" numa linha cuja Entrada ninguém marcou: o início é só a hora
   * com que a folha nasce ("A Entrada deste dia está como 08:00, a hora com
   * que a folha nasce. Está certa?"). Ver necessidadeDoRegisto.
   */
  | { tipo: "entrada_por_omissao"; inicio: string }
  /**
   * "Saída agora" de MANHÃ (das 06:00 em diante) numa linha de ontem: quase
   * sempre é a Saída de ontem que ficou por marcar, não um turno que ainda
   * dura. Diz-se o que ia ficar escrito ("A Entrada foi ontem às 13:00. Marcar
   * a Saída agora dá 19h00 de turno.") — `inicio` e `data` são os da linha,
   * `minutos` os do turno que ficava. Duas saídas, como na entrada_por_omissao:
   * confirmar (grava a hora de agora) ou escrever a hora a que se saiu (o
   * acerto à mão, que não passa por esta pergunta). Ver necessidadeDoRegisto.
   */
  | { tipo: "saida_de_ontem"; data: string; inicio: string; minutos: number }
  /**
   * Publicidade: o dia ia ser ACRESCENTADO a uma folha que só tem a linha com
   * que nasceu (data do dia em que foi criada, 08:00–18:00, ninguém lhe tocou).
   * Essa linha fica na folha e é paga por inteiro: quem cria a folha na véspera
   * e marca a Entrada no dia seguinte faturava um dia a mais sem dar por isso.
   * `data`, `inicio` e `fim` são os dessa linha. Duas respostas, e a gravação
   * precisa de saber qual (EscolhaNascenca): "usar" esse dia (a linha passa a
   * ser a do dia que se está a marcar) ou "acrescentar" outro dia (a linha de
   * nascença fica e conta). Ver linhaDeNascenca e necessidadeDoRegisto.
   */
  | { tipo: "linha_de_nascenca"; data: string; inicio: string; fim: string };
export type TipoConfirmacao = Confirmacao["tipo"];

/** A resposta à pergunta da linha de nascença (Confirmacao "linha_de_nascenca"). */
export type EscolhaNascenca =
  /** "Usar esse dia": a linha de nascença muda de data e recebe a escrita — a folha continua com um dia só */
  | "usar"
  /** "Acrescentar outro dia": cria-se a linha nova; a de nascença fica como está (e é paga) */
  | "acrescentar";

export type Impedimento =
  /** Várias linhas com esta data: escolher uma na lista */
  | "varias_linhas"
  /** A linha focada já não existe */
  | "sem_linha"
  /** Cinema: o dia não faz parte desta semana (nunca se criam linhas numa folha de cinema) */
  | "fora_da_semana"
  /** Saída sem Entrada: marcar primeiro a Entrada */
  | "falta_entrada"
  /** Início igual ao fim: não é um dia de trabalho */
  | "duracao_zero"
  /** Uma das horas não é "HH:MM" */
  | "hora_invalida"
  /** O acerto à mão não muda nada */
  | "sem_alteracao"
  /** A linha está marcada "dia sem trabalho": o motor ignorava as horas e pagava 0 */
  | "dia_sem_trabalho"
  /**
   * Publicidade: o acerto à mão deixava a linha SEM horas nenhumas. Uma linha
   * sem horas não é um dia tirado: o motor paga-lhe o dia inteiro. Para tirar
   * o dia, remove-se na folha ("Para tirar este dia, remove-o na folha.").
   */
  | "apagar_na_folha"
  /** A folha de exemplo nunca é alvo */
  | "exemplo";

export type PedirHora =
  /** "Entrada agora" num dia que não é hoje: a hora do relógio não é desse dia */
  | "outro_dia"
  /** "Saída agora" antes da hora de início da linha: o motor lia quase 24 h de turno */
  | "antes_da_entrada"
  /** "Saída agora" a fechar um turno com mais de TURNO_MAX_H horas */
  | "turno_longo";

export type Necessidade =
  /** Pode gravar-se já, com um toque */
  | { tipo: "direto"; criaLinha: boolean }
  /** Perguntar primeiro, por esta ordem; só se grava com TODAS aceites */
  | { tipo: "confirmar"; criaLinha: boolean; confirmacoes: Confirmacao[] }
  /** Não se escreve "agora": pedir a hora (acerto à mão). `minutos` = desde a Entrada, quando se sabe */
  | { tipo: "pedir_hora"; motivo: PedirHora; minutos: number | null }
  /** Não se escreve */
  | { tipo: "impedido"; motivo: Impedimento };

const impedido = (motivo: Impedimento): Necessidade => ({ tipo: "impedido", motivo });
const pedir = (motivo: PedirHora, minutos: number | null = null): Necessidade => ({ tipo: "pedir_hora", motivo, minutos });
const comConfirmacoes = (confirmacoes: Confirmacao[], criaLinha: boolean): Necessidade =>
  confirmacoes.length ? { tipo: "confirmar", criaLinha, confirmacoes } : { tipo: "direto", criaLinha };

/**
 * O que é preciso para escrever `acao` no foco: nada (um toque grava), uma ou
 * mais perguntas, pedir a hora, ou nada feito. Não muda nada — só classifica.
 * As bandeiras de folga e feriado nunca são mexidas por este caminho.
 *
 * Substitui-se SEM perguntar só o que não é de ninguém: a linha vazia e a que
 * tem apenas as horas predefinidas do formato (08:00–18:00; cinema 08:00–19:00)
 * sem marca do registo.
 */
export function classificarRegisto(p: Folha, foco: Foco, acao: AcaoRegisto, agora: Date): Necessidade {
  if (eExemplo(p)) return impedido("exemplo");
  if (foco.estado === "varias") return impedido("varias_linhas");

  if (acao.tipo === "manual") {
    if ((acao.inicio !== "" && !eHora(acao.inicio)) || (acao.fim !== "" && !eHora(acao.fim))) return impedido("hora_invalida");
    if (acao.fim && !acao.inicio) return impedido("falta_entrada");
    if (acao.inicio && acao.inicio === acao.fim) return impedido("duracao_zero");
  }

  const cinema = isCinema(p);
  const hoje = hojeISO(agora);

  // ── Não há linha para esta data ──
  if (foco.estado === "falta" || foco.indice == null) {
    if (!eDataISO(foco.data)) return impedido("sem_linha");
    // Cinema: a folha É a semana, com as 7 linhas à nascença. Um dia fora
    // dela pertence a outra folha (mudar de folha ou criar a da semana).
    if (cinema) return impedido("fora_da_semana");
    if (acao.tipo === "saida") return impedido("falta_entrada");
    if (acao.tipo === "manual" && !acao.inicio) return impedido("sem_alteracao");
    if (acao.tipo === "entrada" && foco.data !== hoje) return pedir("outro_dia");
    const [ano, mes] = foco.data.split("-").map(Number);
    const outroMes = mes !== Number(p.projeto?.mes) || ano !== Number(p.projeto?.ano);
    return comConfirmacoes(
      outroMes ? [{ tipo: "outro_mes", data: foco.data, mes: Number(p.projeto?.mes), ano: Number(p.projeto?.ano) }] : [],
      true
    );
  }

  // ── Há linha ──
  const d = p.dias?.[foco.indice];
  if (!d) return impedido("sem_linha");
  if (d.diaSemTrabalho) return impedido("dia_sem_trabalho");

  const vazia = !d.inicio && !d.fim;
  const omissao = soOmissao(d, cinema, fimNovoDiaDe(p));
  // Escrita à mão na folha: tem as duas horas, não são as predefinidas e o
  // registo rápido nunca lhe tocou.
  const aMao = !!d.inicio && !!d.fim && !omissao && !temRegisto(d);
  const folgaSemHoras = !!d.folga && vazia;

  if (acao.tipo === "entrada") {
    if (d.data !== hoje) return pedir("outro_dia");
    if (folgaSemHoras) return comConfirmacoes([{ tipo: "folga", data: d.data }], false);
    if (vazia || omissao) return { tipo: "direto", criaLinha: false };
    if (aMao) return comConfirmacoes([{ tipo: "substituir", inicio: d.inicio, fim: d.fim }], false);
    return comConfirmacoes([{ tipo: "entrada_ja_marcada", inicio: d.inicio || "", fim: d.fim || "" }], false);
  }

  if (acao.tipo === "saida") {
    if (!d.inicio) return impedido("falta_entrada");
    const min = minutosDesdeEntrada(d, agora);
    if (min == null) return impedido("hora_invalida");
    if (min === 0) return impedido("duracao_zero");
    // Antes do início: escrito tal e qual, o motor lia fim < início como "dia
    // seguinte" e pagava quase 24 h de turno. Acima do máximo: quem se
    // esqueceu de marcar a saída não a marca com a hora de agora.
    if (min < 0) return pedir("antes_da_entrada", min);
    if (min > TURNO_MAX_H * 60) return pedir("turno_longo", min);
    if (!d.fim || omissao) return { tipo: "direto", criaLinha: false };
    if (aMao) return comConfirmacoes([{ tipo: "substituir", inicio: d.inicio, fim: d.fim }], false);
    return comConfirmacoes([{ tipo: "saida_ja_marcada", fim: d.fim }], false);
  }

  // Acerto à mão
  if (acao.inicio === (d.inicio || "") && acao.fim === (d.fim || "")) return impedido("sem_alteracao");
  // Apagar as DUAS horas de uma linha de publicidade não tira o dia da folha:
  // o ecrã mostrava-o "por registar", mas o motor pagava o dia inteiro (e podia
  // cobrar a recuperação no dia anterior). Tirar um dia é na folha. Apagar só
  // a Saída (reabrir o turno) continua a poder-se; no cinema um dia sem horas
  // vale 0 e a exportação avisa.
  if (!cinema && !acao.inicio && !acao.fim) return impedido("apagar_na_folha");
  if (folgaSemHoras) return comConfirmacoes([{ tipo: "folga", data: d.data }], false);
  if (aMao) return comConfirmacoes([{ tipo: "substituir", inicio: d.inicio, fim: d.fim }], false);
  // Mudar a Entrada MARCADA de um dia que não é hoje (a linha de ontem ainda
  // em foco, com a Saída por marcar): quem escreve a hora a que entrou hoje
  // apagava a Entrada de ontem sem dar por isso.
  if (acao.inicio !== (d.inicio || "") && d.registo?.entradaEm && d.data !== hoje) {
    return comConfirmacoes([{ tipo: "entrada_ja_marcada", inicio: d.inicio || "", fim: d.fim || "" }], false);
  }
  return { tipo: "direto", criaLinha: false };
}

/**
 * A folha de publicidade só tem a linha com que NASCEU, tal como nasceu, e ela
 * não é a do dia `data`? Devolve essa linha (sempre a 0), ou null.
 *
 * Uma folha de publicidade nasce com UMA linha: a data do dia em que foi
 * criada e as horas predefinidas (08:00–18:00). Quem a cria a 24/11 e marca a
 * Entrada a 25/11 em /hoje ganhava uma linha nova para o 25 — e a de 24, em
 * que ninguém tocou, ficava na folha a ser paga por inteiro (220 € a mais no
 * PDF). Com DUAS linhas a pergunta já não se faz: a folha já foi mexida.
 * (No cinema a folha nasce com a semana toda e nunca se criam linhas.)
 */
export function linhaDeNascenca(p: Folha, data: string): Dia | null {
  if (isCinema(p) || (p.dias ?? []).length !== 1) return null;
  const d = p.dias[0];
  if (!d || d.diaSemTrabalho || d.data === data || !soOmissao(d, false, fimNovoDiaDe(p))) return null;
  return d;
}

/**
 * A Entrada da linha é só a hora com que a folha NASCE, e ninguém a marcou?
 * O início é o predefinido do formato (08:00) e não há marca de Entrada do
 * registo rápido. (Quem a escreveu à mão na folha, igual à predefinida, não se
 * distingue de quem não escreveu nada: por isso pergunta-se, não se recusa.)
 */
export function entradaPorOmissao(d: Pick<Dia, "inicio" | "registo">, cinema: boolean): boolean {
  return !!d.inicio && d.inicio === horasPorOmissao(cinema).inicio && !d.registo?.entradaEm;
}

/**
 * O que é preciso para escrever `acao`, tal como o ECRÃ pergunta e a gravação
 * exige (gravarRegisto.ts): as regras da linha (classificarRegisto) e, por
 * cima delas, a pergunta da ENTRADA POR OMISSÃO.
 *
 * "Saída agora" numa linha que nasceu com 08:00–18:00 (ou que só tem as 08:00
 * de nascença) gravava a Saída com um toque e deixava as 08:00 como entrada —
 * uma hora que ninguém marcou a entrar na conta do dia (e das horas extra) sem
 * ninguém dar por ela. Quando as regras da linha deixariam gravar com um toque
 * e a Entrada é só a predefinida, pergunta-se primeiro: confirmar (grava a
 * Saída) ou escrever as horas (o acerto à mão, que não passa por esta
 * pergunta: aí os dois campos estão à vista).
 *
 * Só a Saída: a Entrada substitui o início, e o acerto à mão mostra-o. Uma
 * Saída que já pede outra pergunta (horas escritas à mão, Saída já marcada)
 * fica com essa — a que mostra as horas que lá estão.
 *
 * Mais duas perguntas vivem aqui, pela mesma razão (as regras da linha
 * deixavam gravar e o resultado é dinheiro que ninguém quis):
 *
 *  • a SAÍDA DE ONTEM. A Entrada de ontem às 13:00 ficou sem Saída; hoje às
 *    08:00 o ecrã abre nessa linha e "Saída agora" escrevia 13:00–08:00 — 19 h
 *    de turno (menos do que TURNO_MAX_H, por isso passava) e as horas extra
 *    todas. Das 06:00 em diante (MADRUGADA_ATE_H, a hora a que o lembrete
 *    passa a ser o do próprio dia) numa linha que não é de hoje, pergunta-se
 *    primeiro, com a conta feita. Antes das 06:00 é a rodagem de noite a
 *    acabar: um toque, como sempre. Junta-se às outras perguntas da Saída.
 *  • a LINHA DE NASCENÇA (linhaDeNascenca): a escrita ia criar uma linha numa
 *    folha que só tem a linha com que nasceu, de outro dia. A resposta tem
 *    duas saídas e a gravação precisa de saber qual (EscolhaNascenca).
 */
export function necessidadeDoRegisto(p: Folha, foco: Foco, acao: AcaoRegisto, agora: Date): Necessidade {
  const nec = classificarRegisto(p, foco, acao, agora);
  if (nec.tipo !== "direto" && nec.tipo !== "confirmar") return nec;
  const ja = nec.tipo === "confirmar" ? nec.confirmacoes : [];

  if (nec.criaLinha) {
    const nasc = linhaDeNascenca(p, foco.data);
    if (!nasc) return nec;
    return comConfirmacoes([...ja, { tipo: "linha_de_nascenca", data: nasc.data, inicio: nasc.inicio, fim: nasc.fim }], true);
  }

  if (acao.tipo !== "saida" || foco.indice == null) return nec;
  const d = p.dias?.[foco.indice];
  if (!d) return nec;
  if (d.data !== hojeISO(agora) && agora.getHours() >= MADRUGADA_ATE_H) {
    const minutos = minutosDesdeEntrada(d, agora);
    if (minutos != null) return comConfirmacoes([...ja, { tipo: "saida_de_ontem", data: d.data, inicio: d.inicio, minutos }], false);
  }
  if (nec.tipo !== "direto" || !entradaPorOmissao(d, isCinema(p))) return nec;
  return { tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "entrada_por_omissao", inicio: d.inicio }] };
}

/* ───────────────────────── Escrever ───────────────────────── */

export type ContextoEscrita = {
  /** O instante do toque: dá a hora de "agora" e o carimbo da marca */
  agora: Date;
  /** Descrição (já traduzida) de uma linha criada: "Filmagem" */
  descricao: string;
  /** Cinema na região PT (para a edição passar pelas regras do editor da folha) */
  regiaoPT: boolean;
  /**
   * A resposta à pergunta da linha de nascença. Só "usar" muda alguma coisa
   * (e só quando a pergunta se aplica — linhaDeNascenca): em vez de criar a
   * linha, a de nascença muda de data e recebe a escrita. Sem resposta, ou com
   * "acrescentar", cria-se a linha.
   */
  linhaDeNascenca?: EscolhaNascenca;
};

/** O que o "Anular" precisa para desfazer UMA escrita. */
export type Anulacao = {
  projetoId: string;
  /** Onde a linha ficou */
  indice: number;
  /** A linha tal como ficou escrita: só se anula se ainda estiver assim */
  escrito: Dia;
  /** A linha como era antes. null = a linha foi CRIADA por esta escrita (anular tira-a). */
  anterior: Dia | null;
};

export type Escrita<P extends Folha> = {
  /** A folha NOVA (a que entrou não é mexida) */
  projeto: P;
  indice: number;
  /** A escrita criou a linha */
  criada: boolean;
  /** A linha como ficou */
  linha: Dia;
  anular: Anulacao;
};

function marcaDepois(antes: RegistoDia | undefined, mudou: { inicio?: string; fim?: string }, iso: string): RegistoDia | undefined {
  const r: RegistoDia = { ...(antes ?? {}) };
  if (mudou.inicio !== undefined) {
    if (mudou.inicio) r.entradaEm = iso;
    else delete r.entradaEm;
  }
  if (mudou.fim !== undefined) {
    if (mudou.fim) r.saidaEm = iso;
    else delete r.saidaEm;
  }
  return r.entradaEm || r.saidaEm ? r : undefined;
}

/**
 * Aplica a escrita e devolve uma folha NOVA. Só mexe em `inicio`, `fim` e na
 * marca `registo` de UMA linha (ou cria essa linha, pela ordem das datas, com
 * as predefinições do dia novo e as horas tal como escritas). Folga e feriado
 * ficam como estavam. Uma exceção, pedida por quem responde "usar esse dia" à
 * pergunta da linha de nascença (ctx.linhaDeNascenca): em vez de criar a
 * linha, a de nascença muda também de DATA.
 *
 * Não pergunta nada — as perguntas são de classificarRegisto e de quem chama.
 * Mas recusa (null) o que classificarRegisto impede ou manda pedir a hora:
 * por aqui nunca passa uma saída que o motor leria como 24 h de turno.
 */
export function aplicarRegisto<P extends Folha>(p: P, foco: Foco, acao: AcaoRegisto, ctx: ContextoEscrita): Escrita<P> | null {
  const nec = classificarRegisto(p, foco, acao, ctx.agora);
  if (nec.tipo === "impedido" || nec.tipo === "pedir_hora") return null;

  const cinema = isCinema(p);
  const cinemaPT = cinema && ctx.regiaoPT;
  const iso = ctx.agora.toISOString();
  const agoraHM = horaDe(ctx.agora);

  if (nec.criaLinha) {
    // Publicidade: a linha nasce com as predefinições do dia novo, mas as
    // horas são as escritas — Entrada com a Saída vazia, nunca um 18:00 previsto.
    const inicio = acao.tipo === "manual" ? acao.inicio : agoraHM;
    const fim = acao.tipo === "manual" ? acao.fim : "";
    // "Usar esse dia": a linha com que a folha nasceu passa a ser a deste dia.
    // A data muda pelo editarCampoDia (as regras de quem muda a data de um dia
    // ficam num sítio só) e as horas escrevem-se nela, como numa linha que já
    // existia. O "Anular" repõe-na como nasceu, com a data dela.
    const nasc = ctx.linhaDeNascenca === "usar" ? linhaDeNascenca(p, foco.data) : null;
    if (nasc) {
      let usada: Dia = editarCampoDia(nasc, "data", foco.data, cinemaPT);
      usada = editarCampoDia(usada, "inicio", inicio, cinemaPT);
      usada = editarCampoDia(usada, "fim", fim, cinemaPT);
      usada = editarCampoDia(usada, "registo", marcaDepois(undefined, { inicio, fim }, iso), cinemaPT);
      return {
        projeto: semExemplo({ ...p, dias: [usada] }),
        indice: 0,
        criada: false,
        linha: usada,
        anular: { projetoId: p.id, indice: 0, escrito: usada, anterior: nasc },
      };
    }
    const nova: Dia = {
      ...novoDia(foco.data, { descricao: ctx.descricao, cinema, regiaoPT: ctx.regiaoPT, inicio, fim }),
      registo: marcaDepois(undefined, { inicio, fim }, iso),
    };
    const r = inserirPorData(p.dias, nova);
    return {
      projeto: semExemplo({ ...p, dias: r.dias }),
      indice: r.indice,
      criada: true,
      linha: nova,
      anular: { projetoId: p.id, indice: r.indice, escrito: nova, anterior: null },
    };
  }

  const indice = foco.indice as number;
  const antes = p.dias[indice];
  const mudou: { inicio?: string; fim?: string } =
    acao.tipo === "entrada"
      ? { inicio: agoraHM, fim: "" }
      : acao.tipo === "saida"
        ? { fim: agoraHM }
        : {
            ...(acao.inicio !== (antes.inicio || "") ? { inicio: acao.inicio } : {}),
            ...(acao.fim !== (antes.fim || "") ? { fim: acao.fim } : {}),
          };

  // Campo a campo pelo editarCampoDia, como o editor da folha: as regras de
  // folga/feriado do cinema ficam num sítio só.
  let depois: Dia = antes;
  if (mudou.inicio !== undefined) depois = editarCampoDia(depois, "inicio", mudou.inicio, cinemaPT);
  if (mudou.fim !== undefined) depois = editarCampoDia(depois, "fim", mudou.fim, cinemaPT);
  const marca = marcaDepois(antes.registo, mudou, iso);
  depois = editarCampoDia(depois, "registo", marca, cinemaPT);
  if (marca === undefined) {
    // sem marca nenhuma a linha volta a não ter a chave (fica como a folha a fez)
    const { registo: _sem, ...resto } = depois;
    depois = resto as Dia;
  }

  return {
    projeto: semExemplo({ ...p, dias: p.dias.map((x, i) => (i === indice ? depois : x)) }),
    indice,
    criada: false,
    linha: depois,
    anular: { projetoId: p.id, indice, escrito: depois, anterior: antes },
  };
}

/**
 * Desfaz uma escrita: repõe a linha EXATAMENTE como era (ou tira a que a
 * escrita criou). Só se a linha ainda estiver como ficou escrita — no mesmo
 * sítio ou, se entraram linhas antes dela, na única igual. Se alguém lhe
 * mexeu entretanto (a folha aberta, outro aparelho), não se anula por cima:
 * "alterado".
 */
export function aplicarAnulacao<P extends Folha>(p: P, a: Anulacao): { estado: "ok"; projeto: P; indice: number } | { estado: "alterado" } {
  let indice = -1;
  if (p.dias[a.indice] && mesmaLinha(p.dias[a.indice], a.escrito)) indice = a.indice;
  else {
    const iguais: number[] = [];
    p.dias.forEach((d, i) => { if (mesmaLinha(d, a.escrito)) iguais.push(i); });
    if (iguais.length === 1) indice = iguais[0];
  }
  if (indice < 0) return { estado: "alterado" };
  if (a.anterior == null) {
    // Uma folha precisa de pelo menos um dia (como no editor), menos a de uma produção
    if (p.dias.length <= 1 && (p as { nasceSemDias?: boolean }).nasceSemDias !== true) return { estado: "alterado" };
    return { estado: "ok", projeto: { ...p, dias: p.dias.filter((_, i) => i !== indice) }, indice };
  }
  const anterior = a.anterior;
  return { estado: "ok", projeto: { ...p, dias: p.dias.map((d, i) => (i === indice ? anterior : d)) }, indice };
}

/**
 * Anular esta escrita volta a deixar o dia POR REGISTAR para o lembrete diário?
 * A escrita que deixa a linha com início E fim avisa o lembrete de que o dia
 * está preenchido (gravarRegisto, passo 7); se ao anulá-la a linha deixa de
 * ser um dia registado, esse aviso tem de ser desfeito — senão quem marcou a
 * Saída por engano e anulou ficava sem o lembrete dessa noite.
 *
 *   • a escrita não tinha completado a linha (só a Entrada): nunca avisou — não;
 *   • a linha foi criada pela escrita, ou volta a ficar sem uma das horas — sim;
 *   • a linha volta a ter só as horas com que a folha nasce (ninguém as
 *     registou) — sim;
 *   • a linha volta a umas horas completas que alguém escreveu (à mão na folha
 *     ou pelo registo rápido): o dia continua preenchido — não.
 *
 * O lembrete só guarda a lista dos dias preenchidos, sem dizer QUEM os deu por
 * preenchidos: se o mesmo dia também foi mexido noutra linha ou noutra folha,
 * desfazer o aviso traz um lembrete a mais nessa noite (que é barato), nunca
 * um a menos.
 */
export function anulacaoReabreDia(a: Pick<Anulacao, "escrito" | "anterior">, cinema: boolean, fimNovoDia?: string): boolean {
  if (!(a.escrito.inicio && a.escrito.fim)) return false;
  const antes = a.anterior;
  return !antes || !(antes.inicio && antes.fim) || soOmissao(antes, cinema, fimNovoDia);
}

/* ───────────────────────── Que folha, que dia (ao abrir) ───────────────────────── */

/** A última folha que a pessoa ESCOLHEU em /hoje neste aparelho (gravarRegisto.ts guarda-a por perfil). */
export type EscolhaFolha = { id: string; em: string };

const ms = (v: unknown): number => {
  if (typeof v === "number") return v;
  const n = Date.parse(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

/** Quando a folha foi usada pela última vez: a última gravação, ou a última vez que foi escolhida em /hoje. */
export function usadaEm(p: Pick<Folha, "id" | "updatedAt">, escolha?: EscolhaFolha | null): number {
  return Math.max(ms(p.updatedAt), escolha && escolha.id === p.id ? ms(escolha.em) : 0);
}

/**
 * As folhas onde se pode registar, da mais recentemente usada para a mais
 * antiga. Ficam de fora: a folha de exemplo (ainda intacta), as de outros
 * perfis, as arquivadas e as marcadas como PAGAS. Folhas antigas sem perfil
 * contam como do perfil ativo (a regra do belongsToProfile de projects.ts);
 * sem perfil ativo, todas.
 *
 * Paga = fechada: a folha já foi faturada e recebida, e uma hora marcada lá
 * por engano mudava um total que já ninguém vai conferir. "Paga" é o `pago`
 * do blob da folha — o mesmo que a lista de projetos lê para a tirar de "A
 * Receber". Hoje marcar como paga também arquiva, mas há folhas antigas pagas
 * e por arquivar: contam as duas coisas. Para lá voltar a registar, põe-se a
 * folha outra vez "A Receber".
 */
export function folhasCandidatas<P extends Folha>(
  projetos: readonly P[],
  o: { perfilId?: string | null; arquivadas?: Iterable<string>; escolha?: EscolhaFolha | null } = {}
): P[] {
  const arquivadas = new Set(o.arquivadas ?? []);
  return projetos
    .filter((p) => !!p && Array.isArray(p.dias))
    .filter((p) => !arquivadas.has(p.id))
    .filter((p) => !p.pago)
    .filter((p) => !eExemplo(p))
    .filter((p) => !o.perfilId || !p.profileId || p.profileId === o.perfilId)
    .map((p, i) => ({ p, i, t: usadaEm(p, o.escolha) }))
    .sort((a, b) => b.t - a.t || a.i - b.i)
    .map((x) => x.p);
}

export type TurnoAberto = { projetoId: string; indice: number; data: string; inicio: string };

/**
 * Os turnos abertos de HOJE ou de ONTEM (ontem: quem acaba depois da
 * meia-noite), do mais recente para o mais antigo. Mais antigos do que isso
 * não são um turno em curso, são uma saída que ficou por marcar.
 */
export function turnosAbertos(candidatas: readonly Folha[], agora: Date): TurnoAberto[] {
  const hoje = hojeISO(agora);
  const ontem = andarData(hoje, -1);
  const out: (TurnoAberto & { ordem: number })[] = [];
  candidatas.forEach((p, ordem) => {
    (p.dias ?? []).forEach((d, indice) => {
      if (turnoAberto(d) && (d.data === hoje || d.data === ontem)) {
        out.push({ projetoId: p.id, indice, data: d.data, inicio: d.inicio, ordem });
      }
    });
  });
  out.sort((a, b) => (a.data === b.data ? 0 : a.data < b.data ? 1 : -1) || (a.inicio === b.inicio ? 0 : a.inicio < b.inicio ? 1 : -1) || a.ordem - b.ordem || b.indice - a.indice);
  return out.map(({ ordem: _o, ...t }) => t);
}

export type AlvoHoje = {
  projetoId: string;
  foco: Foco;
  /** Porquê esta folha: tem um turno aberto, veio no endereço (?projeto=), ou é a última usada */
  origem: "turno_aberto" | "parametro" | "ultima_usada";
};

/**
 * A folha e o dia com que /hoje abre. `candidatas` já vem de folhasCandidatas
 * (por ordem de uso). null = não há folha nenhuma: é preciso criar uma primeiro.
 *
 *  1. A folha: a do endereço (?projeto=), se for candidata; senão a que tem um
 *     turno aberto de hoje ou de ontem (o mais recente); senão a última usada.
 *  2. O dia: o do endereço (?dia=, mandado pelo lembrete); senão o do turno
 *     aberto dessa folha; senão HOJE (o dia de calendário — antes das 06:00,
 *     sem turno aberto, continua a ser hoje).
 *  3. A linha: a do turno aberto, se for desse dia; senão a única linha com
 *     essa data (várias → escolher na lista; nenhuma → "falta").
 */
export function alvoPorOmissao(o: {
  candidatas: readonly Folha[];
  agora: Date;
  params?: { dia?: string | null; projeto?: string | null };
}): AlvoHoje | null {
  if (!o.candidatas.length) return null;
  const pedida = o.params?.projeto ? o.candidatas.find((p) => p.id === o.params!.projeto) : undefined;
  const universo = pedida ? [pedida] : o.candidatas;
  const aberto = turnosAbertos(universo, o.agora)[0];
  const folha = pedida ?? (aberto ? o.candidatas.find((p) => p.id === aberto.projetoId)! : o.candidatas[0]);
  const diaPedido = eDataISO(o.params?.dia) ? (o.params!.dia as string) : null;
  const data = diaPedido ?? aberto?.data ?? hojeISO(o.agora);
  const foco: Foco =
    aberto && aberto.projetoId === folha.id && aberto.data === data
      ? { data, indice: aberto.indice, estado: "linha" }
      : focarData(folha, data);
  return { projetoId: folha.id, foco, origem: pedida ? "parametro" : aberto ? "turno_aberto" : "ultima_usada" };
}

/** As folhas candidatas que têm uma linha com esta data (cinema: "este dia é de outra semana — mudar de folha"). */
export function folhasComData<P extends Folha>(candidatas: readonly P[], data: string): P[] {
  return candidatas.filter((p) => (p.dias ?? []).some((d) => d.data === data));
}

/* ───────────────────────── O que o ecrã pergunta e mostra ───────────────────────── */

// As regras de que o ECRÃ (/hoje) precisa para perguntar, abrir o acerto à mão
// e não escrever no sítio errado. Vivem aqui, e não no ecrã, para se testarem
// (registoHojeEcra.test.ts).

/** A pergunta deste tipo, se a escrita a pede (null se não pede). */
export function confirmacaoDe<T extends TipoConfirmacao>(
  nec: Necessidade | null | undefined,
  tipo: T
): Extract<Confirmacao, { tipo: T }> | null {
  if (!nec || nec.tipo !== "confirmar") return null;
  return (nec.confirmacoes.find((c) => c.tipo === tipo) as Extract<Confirmacao, { tipo: T }> | undefined) ?? null;
}

/**
 * As perguntas que ainda FALTA responder, pela ordem em que se fazem. Uma
 * pergunta está respondida quando o tipo dela está em `confirmadas` — menos a
 * da linha de nascença, que tem duas respostas: sem a escolha feita continua
 * por responder. É a mesma conta no ecrã (que pergunta) e na gravação (que
 * recusa enquanto faltar alguma).
 */
export function perguntasEmFalta(
  nec: Necessidade,
  confirmadas: Iterable<TipoConfirmacao>,
  nascenca?: EscolhaNascenca | null
): Confirmacao[] {
  if (nec.tipo !== "confirmar") return [];
  const ja = new Set(confirmadas);
  return nec.confirmacoes.filter((c) => !ja.has(c.tipo) || (c.tipo === "linha_de_nascenca" && !nascenca));
}

/**
 * Com que valores abre o acerto à mão.
 *
 * Numa linha que só tem as horas com que a folha NASCE (porOmissao) os dois
 * campos abrem VAZIOS: ninguém marcou aquelas horas. Abertos com 08:00 e 18:00,
 * quem acertava só a Entrada (07:30) gravava 07:30–18:00 — um dia completo com
 * uma Saída que ninguém marcou, e o lembrete dessa noite calado. Vazios, a
 * Entrada escrita fica com a Saída por marcar, como no botão "Entrada agora".
 *
 * `o.inicio` / `o.fim` são valores postos por quem abre (a Saída que a pessoa
 * acabou de pedir) e ganham sempre. O campo que abre com o cursor: o pedido;
 * senão o fim quando só falta ele, senão o início.
 */
export function camposDoAcerto(
  linha: Pick<ResumoLinha, "inicio" | "fim" | "porOmissao"> | null | undefined,
  o: { inicio?: string; fim?: string; campo?: "inicio" | "fim" } = {}
): { inicio: string; fim: string; campo: "inicio" | "fim" } {
  const daLinha = linha && !linha.porOmissao ? linha : null;
  const inicio = o.inicio ?? daLinha?.inicio ?? "";
  const fim = o.fim ?? daLinha?.fim ?? "";
  return { inicio, fim, campo: o.campo ?? (inicio && !fim ? "fim" : "inicio") };
}

/**
 * "Guardar" no acerto com os DOIS campos vazios numa linha que só tem as horas
 * de nascença: o acerto abriu assim (camposDoAcerto) e a pessoa não escreveu
 * nada — fecha-se sem escrever. Sem isto, os campos vazios eram lidos como
 * "apagar as duas horas" (recusado na publicidade; no cinema apagava-as).
 */
export function acertoVazioPorRegistar(
  linha: Pick<ResumoLinha, "porOmissao"> | null | undefined,
  inicio: string,
  fim: string
): boolean {
  return !!linha?.porOmissao && !inicio && !fim;
}

/**
 * A chave do ALVO de um diálogo: a folha e a linha (ou a falta dela) que
 * estavam à frente quando ele abriu — a folha, a data, o índice e a impressão
 * da linha (refDoFoco). O "Guardar" e o "Sim" voltam a calculá-la: se já não
 * for a mesma (uma leitura trouxe outra cópia, o lembrete mandou para outro
 * dia, a folha saiu das candidatas), o que a pessoa leu e confirmou era de
 * outra linha — não se escreve nada. null = não há alvo (várias linhas).
 *
 * Num dia SEM linha conta também a linha de nascença (nascencaDoAlvo): a
 * pergunta dela fala dessa linha, e uma leitura que a mudou (ou que trouxe uma
 * segunda linha, e a pergunta deixou de se pôr) tem de fechar o diálogo.
 */
export function chaveDoAlvo(p: Folha, foco: Foco): string | null {
  const ref = refDoFoco(p, foco);
  return ref ? JSON.stringify([p.id, ref.data, ref.indice, ref.impressao ?? "", nascencaDoAlvo(p, foco)]) : null;
}

/**
 * A impressão (impressaoDaLinha) da linha de nascença que a escrita num dia
 * SEM linha teria à frente (linhaDeNascenca), ou "" (há linha no foco, ou a
 * folha não está nesse caso). Entra na chave do alvo.
 */
export function nascencaDoAlvo(p: Folha, foco: Foco): string {
  if (foco.estado === "varias" || (foco.estado !== "falta" && foco.indice != null)) return "";
  const nasc = linhaDeNascenca(p, foco.data);
  return nasc ? impressaoDaLinha(nasc) : "";
}

/**
 * A pergunta da linha de nascença foi respondida (`respondidas`) mas, voltando
 * a classificar com a folha de agora, já não se põe (`nec`): a folha mudou por
 * baixo do diálogo. A escolha ("mudar esse dia" / "acrescentar") era sobre uma
 * linha que já não está assim — seguir com ela acrescentava uma linha sem
 * ninguém o ter pedido. Fecha-se sem escrever nada.
 */
export function nascencaDeixouDeSePor(respondidas: Iterable<TipoConfirmacao>, nec: Necessidade): boolean {
  if (![...respondidas].includes("linha_de_nascenca")) return false;
  return !(nec.tipo === "confirmar" && nec.confirmacoes.some((c) => c.tipo === "linha_de_nascenca"));
}

/**
 * Onde o ecrã fica depois de um "Anular": no DIA que a pessoa estava a marcar.
 * Quase sempre é a própria linha, reposta. Mas se a escrita tinha criado a
 * linha (que saiu), ou tinha mudado a DATA da linha de nascença ("usar esse
 * dia": a linha voltou à data com que nasceu), ficar na linha era saltar para
 * outro dia — fica-se na data, que volta a não ter linha.
 */
export function focoDepoisDeAnular(p: Pick<Folha, "dias">, a: Pick<Anulacao, "escrito" | "anterior">, indice: number): Foco {
  const naLinha = a.anterior && a.anterior.data === a.escrito.data ? focarLinha(p, indice) : null;
  return naLinha ?? focarData(p, a.escrito.data);
}

/** Como o ecrã lê as folhas: ao abrir (com o endereço), ao mudar o dia, ou só os dados de agora. */
export type ModoLeitura = "inicio" | "reiniciar" | "manter";
export type ParamsHoje = { dia?: string | null; projeto?: string | null };
/** Uma leitura "forte" (inicio / reiniciar) pedida e ainda por aplicar no ecrã. */
export type LeituraPendente = { modo: "inicio" | "reiniciar"; params?: ParamsHoje };

/**
 * A leitura forte que fica POR APLICAR depois de se pedir mais uma. Uma
 * leitura "manter" (a app voltou à frente, o relógio) que arranca a meio de um
 * "reiniciar" ou de um "inicio" deita fora o resultado dele; sem memória, o
 * ecrã ficava no dia de ontem até ao tique seguinte, e o ?dia= de um toque no
 * lembrete perdia-se. Por isso o pedido forte fica guardado até uma leitura
 * COM esse modo chegar ao ecrã — e qualquer leitura seguinte o leva.
 *   • "inicio" substitui o que houver (traz o endereço novo);
 *   • "reiniciar" não tira o lugar a um "inicio" por aplicar (esse já escolhe
 *     a folha e o dia de raiz, com o relógio de agora, e ainda leva o endereço);
 *   • "manter" não muda nada.
 */
export function juntarLeitura(pendente: LeituraPendente | null, modo: ModoLeitura, params?: ParamsHoje): LeituraPendente | null {
  if (modo === "inicio") return { modo, params };
  if (modo === "reiniciar") return pendente?.modo === "inicio" ? pendente : { modo };
  return pendente;
}
