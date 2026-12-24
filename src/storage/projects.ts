import AsyncStorage from "@react-native-async-storage/async-storage";
import dayjs from "dayjs";
import { DESCANSO_SEMANAL_H, HORAS_BASE_CINEMA } from "../calc/cinema";
import { isFeriadoPT } from "../calc/feriadosPT";
import type { CinemaInfo, FormatoFolha } from "../calc/project";
import i18n from "../i18n/i18n";
import { getPreset } from "../constants/countryPresets";
import { effectiveFiscalOf, getSettings } from "./appSettings";
import { CondBox, getActiveProfile, getProfileById } from "./profile";
import { formatoDoBlob, formatoDoResumo } from "./formato";
import { baseRegiaoHE, heParaTabela, regrasHEPerfil } from "./horasExtraPerfil";
import { mesDaFolhaCinema, primeiroDiaPublicidade, segundaDaSemana } from "./novaFolha";
import { fimSemExtras, novaFolga, novoDia } from "./novoDia";
import { condComRegras, regrasDaTabela } from "./condRegras";
import { avancoParaMes, diasDaCopia, somaDias } from "./copiaFolha";
import { folhaLimpa } from "./folhaLimpa";
import { semRegisto, type RegistoDia } from "./registoMarca";
import { semExemplo } from "./exemploMarca";
import { zerosSemeados } from "./taxasZero";

/* ------------ Tipos internos ------------ */

export type Dia = {
  descricao: string;
  data: string; // YYYY-MM-DD
  continuo: boolean;
  cont?: string; // marca manual "C" de horário contínuo (só visual, sem cálculo)
  salarioDia?: number; // override do salário só deste dia (vazio = usa o global)
  inicio: string; // "HH:MM"
  refeicaoTrabalho: string; // "HH:MM"
  jantarTrabalho: string; // "HH:MM"
  fim: string; // "HH:MM"
  meioDia: boolean;
  tempoTransporteMin: number;
  diaSemTrabalho: boolean;
  pago?: boolean; // dia já pago
  // Overrides por dia editados na folha (vazio = automático) — ver calc/types
  ajRefeicao?: number;
  ajViatura?: number;
  ajTelefone?: number;
  ajMaterial?: number;
  ajPerDiem?: number;
  heaHoras?: number;
  hebHoras?: number;
  hrHoras?: number;
  heaValor?: number;
  hebValor?: number;
  hrValor?: number;
  /** Total do dia negociado à mão (vazio = soma automática) */
  totalDia?: number;
  // ── Cinema (folha semanal) ──
  /** Linha de FOLGA (sáb/dom). Sem horas = descanso (0 €); com horas = folga trabalhada (a dobrar). */
  folga?: boolean;
  /** Feriado obrigatório: dia a dobrar. */
  feriado?: boolean;
  /** Marca do registo rápido (/hoje): quando a Entrada/Saída foram escritas
   *  por lá. Não entra em contas nem no PDF; as cópias não a levam (ver
   *  registoMarca.ts). */
  registo?: RegistoDia;
};

export type Ajudas = {
  refeicao: number;
  viatura: number;
  material: number;
  telefone: number;
  perDiem: number;
};

export type Tabela = {
  salarioDia?: number;
  // ── Cinema: a SEMANA define o dia (ver calc/types.ts) ──
  salarioSemana?: number;
  diasSemana?: number;
  horasBase?: number;
  descansoSemanal_h?: number;
  multFolga?: number;
  H_dia: number;
  descanso_min: number;
  multHEA?: number;
  multHEB?: number;
  multHR?: number;
  rateHEA?: number;
  rateHEB?: number;
  rateHR?: number;
  // (o blob pode trazer também `zeroOk`, as taxas confirmadas a 0 de propósito:
  // ver calc/types.ts e storage/taxasZero.ts. Fica fora DESTE tipo porque o
  // ProjectState de models/ e o de storage/ ainda são dois — ver tsc-baseline.)
  limiar_A?: number;
  limiar_B?: number;
  limiar_HR?: number;
  ajudas?: Ajudas;
};

export type Fiscal = {
  IRS_percent: number;
  IVA_percent: number;
  /** Segurança Social (cinema). Ausente = sem linha. */
  SS_percent?: number;
  nota?: string;
};

export type Perfil = {
  nome: string;
  email: string;
  telefone: string;
  departamento: string;
  funcao: string;
  empresa?: string;
  nif?: string;
  iban?: string;
  swift?: string;
};

export type ProjetoInfo = {
  titulo?: string;
  /** Título da barra vermelha da FOLHA — independente do nome do projeto na app */
  folhaTitulo?: string;
  filme: string;
  produtora: string;
  nifProdutora?: string;
  semana?: string;
  mes: number;
  ano: number;
  /** Total de dias editado à mão (decimal); vazio = contagem automática */
  totalDias?: number;
};

export type ProjectState = {
  id: string;
  /** Perfil a que este projeto pertence (multi-perfil). Vive no blob `data`,
   *  por isso sincroniza sem alterar o esquema da BD. Projetos legados ficam
   *  sem isto (undefined) e são tratados como do perfil ativo (ver filtros). */
  profileId?: string;
  /** Formato da folha. Ausente = publicidade (projetos antigos). */
  formato?: FormatoFolha;
  /** Só em folhas de cinema: tipo de produção, linha B (semana seguinte), overrides. */
  cinema?: CinemaInfo;
  perfil: Perfil;
  projeto: ProjetoInfo;
  tabela: Tabela;
  fiscal: Fiscal;
  dias: Dia[];
  notas: string;
  condicoes?: string;
  condTitulo?: string;
  condBoxes?: CondBox[];
  pago?: boolean; // projeto já pago
  // (a folha de exemplo leva também `exemplo: true` no blob — ver storage/exemplo.ts;
  // fica fora do tipo para não mexer no erro antigo da duplicação de ProjectState)
  updatedAt: string;
};

export type ProjectListItem = {
  id: string;
  nome: string;
  cliente: string;
  mes: string;
  pago?: boolean;
  updatedAt: string;
  /** Perfil dono (multi-perfil). Undefined em itens legados. */
  profileId?: string;
  /** Formato da folha (a lista mostra "Cinema" nas semanais). */
  formato?: FormatoFolha;
  /** 1.º dia da folha: dá o nome automático a uma folha sem título nem filme
   *  ("Semana de 16 de nov."). Ausente em itens antigos (até à próxima gravação). */
  inicio?: string;
};

/* ------------ Keys no AsyncStorage ------------ */

const KEY_INDEX = "projects:index:v1";
const KEY_PROJECT_PREFIX = "projects:item:";
const KEY_ARCHIVED_INDEX = "projects:archived:index:v1";
const KEY_ARCHIVED_PREFIX = "projects:archived:item:";

/* ------------ Helpers de index ------------ */

async function readIndex(key: string): Promise<ProjectListItem[]> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as ProjectListItem[];
  } catch {
    return [];
  }
}

async function writeIndex(key: string, list: ProjectListItem[]) {
  await AsyncStorage.setItem(key, JSON.stringify(list));
}

// Toda a alteração ao índice passa por aqui, UMA de cada vez. Cada sítio fazia
// "ler → mexer → escrever" por conta própria e duas gravações ao mesmo tempo
// (a folha grava a cada tecla; o sync grava ao chegar ao primeiro plano)
// pisavam-se: a segunda escrevia a lista que tinha lido ANTES da primeira, e o
// resumo da primeira voltava ao que era — o título acabado de escrever
// aparecia "Sem nome" na lista com a folha certa por dentro (12/10/2026).
let filaIndice: Promise<unknown> = Promise.resolve();
function updateIndex(
  key: string,
  mexe: (list: ProjectListItem[]) => ProjectListItem[] | void
): Promise<ProjectListItem[]> {
  const run = filaIndice.then(async () => {
    const list = await readIndex(key);
    const out = mexe(list) || list;
    await writeIndex(key, out);
    return out;
  });
  filaIndice = run.catch(() => {});
  return run;
}

// A lista separa Publicidade / Cinema pelo `formato` do RESUMO, não da folha.
// Resumos sem formato vêm do código antigo (anterior a 29/09, que não o
// escrevia — p.ex. folhas de cinema descarregadas pela web antiga) e do
// arquivar/desarquivar, que o esquecia até 03/10: a folha abria como cinema mas
// aparecia em Publicidade, com a etiqueta errada. Aqui lê-se a folha desses
// resumos UMA vez e grava-se o formato explícito ("publicidade" incluído, para
// não voltar a ler). Junta-se ao índice RELIDO no fim, para não pisar uma
// escrita feita entretanto (o sync grava projetos ao arrancar).
// O mesmo para o 1.º dia (`inicio`, que dá o nome automático "Semana de 16
// de nov." a uma folha sem título nem filme): sem ele, a mesma folha tinha um
// nome na lista e outro no ecrã. "" = folha sem dias (para não voltar a ler).
async function readIndexComFormato(key: string, prefix: string): Promise<ProjectListItem[]> {
  const list = await readIndex(key);
  const sem = list.filter((i) => i.formato == null || i.inicio === undefined);
  if (!sem.length) return list;
  const achados = new Map<string, { formato: ProjectListItem["formato"]; inicio: string }>();
  for (const [k, v] of await AsyncStorage.multiGet(sem.map((i) => prefix + i.id))) {
    if (!v) continue;
    try {
      const raw = JSON.parse(v);
      const inicio = Array.isArray(raw?.dias) && typeof raw.dias[0]?.data === "string" ? raw.dias[0].data : "";
      achados.set(k.slice(prefix.length), { formato: formatoDoResumo(raw), inicio });
    } catch {
      // folha ilegível: fica como está
    }
  }
  if (!achados.size) return list;
  return updateIndex(key, (fresh) => {
    for (const it of fresh) {
      const a = achados.get(it.id);
      if (!a) continue;
      if (it.formato == null) it.formato = a.formato;
      if (it.inicio === undefined) it.inicio = a.inicio;
    }
  });
}

/* ------------ Defaults ------------ */

// Os valores com que um dia nasce vivem em novoDia.ts (um sítio só para a
// folha nova, o "+ dia" do editor e o registo rápido).
function defaultDia(date: string, fim?: string): Dia {
  return novoDia(date, { descricao: i18n.t("day_description_default", { defaultValue: "Filmagem" }), fim });
}

/* ------ Cinema: semana de trabalho (5 dias + 2 folgas) ------ */

// A segunda-feira da semana de uma folha nova vem de segundaDaSemana (novaFolha.ts).

// Dias de trabalho (horário base 08:00-19:00 = 11h, sem extras) + o resto da
// semana como linhas de FOLGA sem horas: seg-sex + sáb/dom (5 dias) ou
// seg-sáb + dom (6 dias). Feriados obrigatórios (só região PT) ficam
// marcados a dobrar logo à nascença.
export function cinemaWeekDias(monday: dayjs.Dayjs, autoFeriado: boolean, nDias: 5 | 6 = 5): Dia[] {
  const dias: Dia[] = [];
  const filmagem = i18n.t("day_description_default", { defaultValue: "Filmagem" });
  const folga = i18n.t("cinema_day_off", { defaultValue: "FOLGA" });
  for (let i = 0; i < 7; i++) {
    const iso = monday.add(i, "day").format("YYYY-MM-DD");
    dias.push(i >= nDias ? novaFolga(iso, folga) : novoDia(iso, { descricao: filmagem, cinema: true, regiaoPT: autoFeriado }));
  }
  return dias;
}

function defaultTabela(): Tabela {
  return {
    salarioDia: 0,
    H_dia: 11, // Fix #6: industry standard — salarioDia is the rate for an 11-hour day
    descanso_min: 11,
    multHEA: 1.5,
    multHEB: 2.0,
    multHR: 3.0,
    limiar_A: 11,
    limiar_B: 18,
    ajudas: {
      refeicao: 0,
      viatura: 0,
      material: 0,
      telefone: 0,
      perDiem: 0,
    },
  };
}

function defaultFiscal(): Fiscal {
  return {
    IRS_percent: 0,
    IVA_percent: 0,
  };
}

function blankPerfil(from?: Perfil): Perfil {
  if (!from) {
    return {
      nome: "",
      email: "",
      telefone: "",
      departamento: "",
      funcao: "",
      empresa: "",
      nif: "",
      iban: "",
      swift: "",
    };
  }
  return {
    nome: from.nome || "",
    email: from.email || "",
    telefone: from.telefone || "",
    departamento: from.departamento || "",
    funcao: from.funcao || "",
    empresa: from.empresa || "",
    nif: from.nif || "",
    iban: from.iban || "",
    swift: from.swift || "",
  };
}

/* ------------ Upgrade para garantir estrutura completa ------------ */

function upgradeProject(raw: any, id: string): ProjectState {
  const today = dayjs().format("YYYY-MM-DD");

  // Quebras de linha presas em campos de UMA linha (coladas no contenteditable
  // da folha) rendiam linhas fantasma no cabeçalho — sanear ao carregar cura
  // os dados antigos.
  const oneLine = (v: any) =>
    String(v ?? "").replace(/\s*[\r\n\u2028\u2029\u0085]+\s*/g, " ").trim();

  // Horas partidas por vers\u00f5es antigas (o contenteditable deixava "00:::",
  // "08::0"\u2026). Curar ao carregar torna-as v\u00e1lidas em toda a app (folha, c\u00e1lculo
  // e PDF). J\u00e1 em HH:MM = mant\u00e9m; sen\u00e3o reconstr\u00f3i a partir dos d\u00edgitos.
  const cleanTime = (v: any): string => {
    const s = String(v ?? "").trim();
    const m = /^(\d{1,2}):(\d{2})$/.exec(s);
    if (m) {
      const h = Math.min(23, Number(m[1]) || 0);
      const mm = Math.min(59, Number(m[2]) || 0);
      return `${String(h).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    }
    const d = s.replace(/\D/g, "").slice(0, 4);
    if (!d) return "";
    if (d.length <= 2) return `${d.padStart(2, "0")}:00`;
    if (d.length === 3) return `${d.slice(0, 2)}:0${d.charAt(2)}`;
    return `${d.slice(0, 2)}:${d.slice(2)}`;
  };

  const tabela = {
    ...defaultTabela(),
    ...(raw.tabela || {}),
    ajudas: {
      ...defaultTabela().ajudas!,
      ...(raw.tabela?.ajudas || {}),
    },
  };

  // Fix #13: migrate old format { irs, iva } → { IRS_percent, IVA_percent }
  const rawFiscal = raw.fiscal || {};
  const fiscal: Fiscal = {
    IRS_percent: Number(rawFiscal.IRS_percent ?? rawFiscal.irs ?? rawFiscal.IRS ?? 0),
    IVA_percent: Number(rawFiscal.IVA_percent ?? rawFiscal.iva ?? rawFiscal.IVA ?? 0),
    // Segurança Social só existe no cinema; ausente fica ausente (sem linha)
    ...(rawFiscal.SS_percent != null ? { SS_percent: Number(rawFiscal.SS_percent) || 0 } : {}),
    nota: rawFiscal.nota ?? "",
  };

  const perfilRaw = blankPerfil(raw.perfil);
  const perfil: Perfil = {
    ...perfilRaw,
    nome: oneLine(perfilRaw.nome),
    email: oneLine(perfilRaw.email),
    telefone: oneLine(perfilRaw.telefone),
    departamento: oneLine(perfilRaw.departamento),
    funcao: oneLine(perfilRaw.funcao),
    empresa: oneLine(perfilRaw.empresa),
    nif: oneLine(perfilRaw.nif),
    iban: oneLine(perfilRaw.iban),
    swift: oneLine(perfilRaw.swift),
  };

  const projeto: ProjetoInfo = {
    titulo: oneLine(raw.projeto?.titulo),
    // Título da barra vermelha da folha (independente do nome do projeto)
    folhaTitulo: oneLine(raw.projeto?.folhaTitulo),
    filme: oneLine(raw.projeto?.filme || raw.nome),
    produtora: oneLine(raw.projeto?.produtora || raw.cliente),
    nifProdutora: oneLine(raw.projeto?.nifProdutora),
    semana: oneLine(raw.projeto?.semana),
    mes:
      typeof raw.projeto?.mes === "number"
        ? raw.projeto.mes
        : dayjs().month() + 1,
    ano:
      typeof raw.projeto?.ano === "number"
        ? raw.projeto.ano
        : dayjs().year(),
    // Total de dias editado à mão na folha (decimal); vazio = contagem automática
    totalDias:
      typeof raw.projeto?.totalDias === "number" ? raw.projeto.totalDias : undefined,
  };

  const dias: Dia[] =
    Array.isArray(raw.dias) && raw.dias.length > 0
      ? raw.dias.map((d: any) => ({
          ...d,
          inicio: cleanTime(d.inicio),
          fim: cleanTime(d.fim),
          refeicaoTrabalho: cleanTime(d.refeicaoTrabalho),
          jantarTrabalho: d.jantarTrabalho == null ? d.jantarTrabalho : cleanTime(d.jantarTrabalho),
        }))
      : raw.nasceSemDias === true && Array.isArray(raw.dias)
      ? [] // folha de uma produção ainda sem dias (ver producao/folhaDoLugar.ts)
      : [defaultDia(today)];

  return {
    id,
    // Multi-perfil: preservar o dono. (Estava a ser DESCARTADO aqui — cada
    // leitura apagava o carimbo e o backfill re-atribuía tudo ao perfil ativo,
    // fazendo os projetos "seguirem" o utilizador de perfil em perfil.)
    profileId:
      typeof raw.profileId === "string" && raw.profileId ? raw.profileId : undefined,
    // Formato da folha (cinema) e o seu bloco — preservados tal como vieram.
    // Uma folha de cinema que perdeu a etiqueta num aparelho com o código
    // antigo recupera-a pela tabela (ver storage/formato.ts); o bloco `cinema`
    // (linha B, tipo de produção) esse perdeu-se, e tudo o resto aceita-o vazio.
    formato: formatoDoBlob(raw),
    cinema: formatoDoBlob(raw) === "cinema" && raw.cinema && typeof raw.cinema === "object" ? raw.cinema : undefined,
    perfil,
    projeto,
    tabela,
    fiscal,
    dias,
    notas: raw.notas || "",
    condicoes: raw.condicoes || "",
    condTitulo: raw.condTitulo || "",
    condBoxes: Array.isArray(raw.condBoxes) ? raw.condBoxes : undefined,
    pago: !!raw.pago,
    // Lista FIXA de campos: o que não vier aqui perde-se na leitura (foi assim
    // que o código antigo apagava o `formato`). A marca da folha de exemplo:
    ...(raw.exemplo === true ? { exemplo: true } : {}),
    // Folha de uma produção, que pode não ter dias (ver producao/folhaDoLugar.ts):
    ...(raw.nasceSemDias === true ? { nasceSemDias: true } : {}),
    // Dias da produção em que não se trabalhou (ver producao/diasPorPreencher.ts):
    ...(Array.isArray(raw.diasTirados) && raw.diasTirados.length ? { diasTirados: raw.diasTirados } : {}),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

/* ------------ API pública ------------ */

// lista de projetos para o ecrã /projects (apenas ativos)
export async function listProjects(): Promise<ProjectListItem[]> {
  return await readIndexComFormato(KEY_INDEX, KEY_PROJECT_PREFIX);
}

// obter projeto completo (ATIVO OU ARQUIVADO) para o editor /projects/[id]
export async function getProject(id: string): Promise<ProjectState | null> {
  let raw = await AsyncStorage.getItem(KEY_PROJECT_PREFIX + id);
  if (!raw) {
    raw = await AsyncStorage.getItem(KEY_ARCHIVED_PREFIX + id);
    if (!raw) return null;
  }
  try {
    const parsed = JSON.parse(raw);
    return upgradeProject(parsed, id);
  } catch {
    return null;
  }
}

// guardar / atualizar projeto completo.
// keepTimestamp: usado pelo sync ao aplicar dados vindos da cloud — preserva
// o updatedAt remoto (carimbar "agora" fazia cada download parecer uma edição
// nova e os aparelhos entravam em pingue-pongue de uploads).
//
// O carimbo de uma gravação NOVA é a hora deste aparelho — mas nunca igual ou
// anterior ao da cópia em que ela assenta (o `updatedAt` com que `p` chega).
// Com o relógio do outro aparelho adiantado (2 minutos chegam), a folha vinha
// de lá com um carimbo "do futuro"; a hora marcada aqui por cima ficava
// carimbada ANTES dela, e para a sincronização a cópia velha do outro
// aparelho é que era a mais nova: voltava a subir e apagava a hora.
//
// Com a base no futuro não basta a base + 1 ms: dois aparelhos a gravar por
// cima da MESMA cópia do futuro davam o MESMO carimbo, e para a sincronização
// carimbos iguais estão em dia — as duas versões nunca se reconciliavam. Vai
// a base + 1 ms + 0 a 999 ms ao acaso (sempre maior do que a base).
export function carimboNovo(base: unknown, agora: Date = new Date(), acaso: () => number = Math.random): string {
  const b = typeof base === "number" ? base : Date.parse(String(base ?? ""));
  const n = agora.getTime();
  const salto = () => Math.min(999, Math.max(0, Math.floor(acaso() * 1000) || 0));
  // (sem carimbo, ou com um que não é data nenhuma: a hora de agora)
  const t = Number.isFinite(b) && b >= n && b < 8.64e15 ? b + 1 + salto() : n;
  return new Date(t).toISOString();
}

export async function saveProject(
  p: ProjectState,
  opts?: { keepTimestamp?: boolean }
): Promise<ProjectState> {
  const updatedAt =
    opts?.keepTimestamp && p.updatedAt ? p.updatedAt : carimboNovo(p.updatedAt);
  // O sync grava aqui o blob da cloud TAL COMO VEIO (sem passar pelo
  // upgradeProject): se um aparelho antigo lhe tirou a etiqueta de cinema,
  // repõe-se já, na folha e no resumo da lista.
  const formato = formatoDoBlob(p);
  const toSave: ProjectState = { ...p, ...(formato ? { formato } : {}), updatedAt };

  const archivedIndex = await readIndex(KEY_ARCHIVED_INDEX);
  const isArchived = archivedIndex.some((i) => i.id === p.id);

  const summary: ProjectListItem = {
    id: p.id,
    nome: toSave.projeto.titulo || toSave.projeto.filme || "",
    inicio: toSave.dias?.[0]?.data,
    cliente: toSave.projeto.produtora || "",
    mes: `${String(toSave.projeto.mes).padStart(2, "0")}/${toSave.projeto.ano}`,
    pago: !!toSave.pago,
    updatedAt,
    profileId: toSave.profileId,
    formato: formatoDoResumo(toSave),
  };

  const poe = (list: ProjectListItem[]) => {
    const i = list.findIndex((it) => it.id === p.id);
    if (i >= 0) list[i] = summary;
    else list.push(summary);
  };
  if (isArchived) {
    await AsyncStorage.setItem(KEY_ARCHIVED_PREFIX + p.id, JSON.stringify(toSave));
    await updateIndex(KEY_ARCHIVED_INDEX, poe);
  } else {
    await AsyncStorage.setItem(KEY_PROJECT_PREFIX + p.id, JSON.stringify(toSave));
    await updateIndex(KEY_INDEX, poe);
  }
  // O que ficou gravado, COM o carimbo: é isto que se envia para a cloud (o
  // objeto que entrou ainda trazia o carimbo antigo, e o outro aparelho
  // achava que não havia nada de novo).
  return toSave;
}

// criar projeto novo
/**
 * Cria um projeto. `opts.mes`/`opts.ano` definem a que mês ele pertence — a
 * lista de projetos passa o mês que está a ser visto, para uma folha de maio
 * feita em agosto nascer logo em maio. Sem opts, usa o mês corrente.
 */
/** Só os campos preenchidos (para uma tabela de valores herdar de outra) */
function semVazios<T extends object>(o: T | undefined | null): Partial<T> {
  return Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v != null && v !== "")) as Partial<T>;
}

export async function createProject(opts?: {
  mes?: number;
  ano?: number;
  formato?: FormatoFolha;
  /** Cinema: dias de trabalho na semana (5 = +2 folgas e 60h de descanso; 6 = +1 folga e 36h) */
  diasSemana?: 5 | 6;
  /** Cinema: 0 = a semana do mês em foco (esta, no mês corrente), 1 = a seguinte */
  semanas?: 0 | 1;
  /** A folha de um lugar numa produção (src/producao): o id já ligado ao lugar,
   *  o perfil escolhido e a data do 1.º dia. Ausentes = como sempre. */
  id?: string;
  perfilId?: string;
  primeiroDia?: string;
}): Promise<string> {
  const id = opts?.id ?? String(Date.now());
  // Publicidade: hoje no mês corrente; noutro mês, o dia 1 dele (ver novaFolha.ts)
  const primeiroDia = opts?.primeiroDia ?? primeiroDiaPublicidade(opts?.mes, opts?.ano);

  const active = (opts?.perfilId ? await getProfileById(opts.perfilId) : null) ?? (await getActiveProfile());
  const perfil = active ? blankPerfil(active as any) : blankPerfil();
  const fixas = (active as any)?.fixas || {};
  // Cinema: tarifas E condições próprias do perfil (as regras da semana não são
  // as da publicidade). Cada projeto leva as condições do SEU formato.
  const cinema = opts?.formato === "cinema";
  const nDias: 5 | 6 = opts?.diasSemana === 6 ? 6 : 5;
  // Tarifas do cinema: a semana de 6 dias tem os seus valores no perfil e,
  // onde estiverem vazios, herda os da semana de 5.
  const fxC5 = (active as any)?.fixasCinema || {};
  const fxC6 = (active as any)?.fixasCinema6 || {};
  const fxC = nDias === 6 ? { ...fxC5, ...semVazios(fxC6) } : fxC5;
  // Horas de descanso entre semanas: NÃO herdam da semana de 5 (60h) para a de
  // 6 (36h) — cada uma tem a sua predefinição do guia.
  const descansoPerfil = nDias === 6 ? fxC6.descansoSemanal_h : fxC5.descansoSemanal_h;
  // Regras de horas extra próprias do cinema (predefinição = PDF)
  const regrasC = (active as any)?.regrasCinema || {};
  const condicoesFromProfile = cinema ? "" : (active as any)?.condicoes || "";
  const condTituloFromProfile = (cinema ? (active as any)?.condTituloCinema : (active as any)?.condTitulo) || "";
  const condBoxesFromProfile = cinema ? (active as any)?.condBoxesCinema : (active as any)?.condBoxes;

  const projeto: ProjetoInfo = {
    titulo: "",
    filme: "",
    produtora: "",
    nifProdutora: "",
    semana: "",
    mes: opts?.mes ?? dayjs().month() + 1,
    ano: opts?.ano ?? dayjs().year(),
    // Cinema: a semana seguinte pode já ser do mês a seguir (ver novaFolha.ts)
    ...(cinema ? mesDaFolhaCinema(opts?.mes, opts?.ano, opts?.semanas ?? 0) : {}),
  };

  const settings = await getSettings();
  const preset = getPreset(settings.region);

  // Aplica as condições fixas do perfil (salário + taxas €/h + ajudas)
  const baseTabela = { ...defaultTabela(), ...preset.tabela };
  const tabela: Tabela = {
    ...baseTabela,
    salarioDia: fixas.salarioDia ?? baseTabela.salarioDia,
    // HE-A/HE-B: sem a escolha "hora normal" no perfil, a taxa do perfil (vazia
    // = hora normal × multiplicador da região), como sempre. Com ela, × 1 e sem
    // a taxa que o perfil materializa para as versões antigas: a conta segue o
    // salário e o horário base DESTA folha. Ver horasExtraPerfil.ts.
    ...heParaTabela(fixas, baseTabela),
    rateHR: fixas.rateHR,
    // Regras de horas extra: as do perfil e, vazias, as da região (Portugal =
    // como no PDF: HE-A 12ª h, HE-B 19ª h; HR < 10h). Ver horasExtraPerfil.ts.
    ...regrasHEPerfil(fixas, baseRegiaoHE(preset)),
    ajudas: {
      ...baseTabela.ajudas!,
      refeicao: fixas.refeicao ?? baseTabela.ajudas!.refeicao,
      telefone: fixas.telefone ?? baseTabela.ajudas!.telefone,
      viatura: fixas.viatura ?? baseTabela.ajudas!.viatura,
      material: fixas.material ?? baseTabela.ajudas!.material,
      perDiem: fixas.perDiem ?? baseTabela.ajudas!.perDiem,
    },
  };

  // Fora de Portugal, o dia nasce sem horas extra (ver fimSemExtras)
  const fimNovoDia = !cinema && preset.code !== "pt" ? fimSemExtras(tabela as { H_dia: number; limiar_A: number }) : undefined;
  if (fimNovoDia) (tabela as Tabela & { fimNovoDia?: string }).fimNovoDia = fimNovoDia;

  if (cinema) {
    // Cinema: a SEMANA define o dia (÷ 5 ou ÷ 6), a hora vale dia ÷ horas de
    // trabalho diárias sem a de refeição (horário base 11 → 10), e as taxas
    // saem dos MULTIPLICADORES do perfil (não de valores €/h fixos). Sem per
    // diems. As regras de horas extra são as do cinema, não as da publicidade.
    Object.assign(tabela, {
      salarioDia: undefined,
      salarioSemana: fxC.salarioSemana ?? 0,
      diasSemana: nDias,
      horasBase: regrasC.hDia != null ? Math.max(1, Number(regrasC.hDia) - 1) : HORAS_BASE_CINEMA,
      descansoSemanal_h: descansoPerfil != null && descansoPerfil !== "" ? Number(descansoPerfil) : DESCANSO_SEMANAL_H[nDias],
      multFolga: 2,
      // Multiplicadores PREDEFINIDOS (pai do Jorge, 30/09): já não vêm do perfil.
      // Quem quer outra proporção põe o VALOR por hora (rateHEA/B/HR abaixo).
      multHEA: 1.5,
      multHEB: 2.0,
      multHR: 2.5,
      // Valores por hora do perfil (30/09). Sem valor, fica undefined e o
      // motor cai nos multiplicadores (hora normal × 1,5 / 2 / 2,5).
      rateHEA: fxC.rateHEA ?? undefined,
      rateHEB: fxC.rateHEB ?? undefined,
      rateHR: fxC.rateHR ?? undefined,
      H_dia: regrasC.hDia ?? 11,
      limiar_A: (regrasC.heaFromHour ?? 12) - 1,
      limiar_B: (regrasC.hebFromHour ?? 19) - 1,
      limiar_HR: regrasC.hrRestBelow ?? 10,
      ajudas: {
        refeicao: fxC.refeicao ?? 0,
        telefone: fxC.telefone ?? 0,
        viatura: fxC.viatura ?? 0,
        material: fxC.material ?? 0,
        perDiem: 0,
      },
    } as Partial<Tabela>);
  }
  // Uma taxa a 0 que venha do PERFIL foi escrita lá: não é a semente antiga do
  // editor, e escrever o salário na folha não a pode tirar (se custar dinheiro,
  // o aviso pergunta). Só nesse caso a tabela leva a marca — sem zeros, a folha
  // nova fica exatamente igual à de sempre. Ver storage/taxasZero.ts.
  if (!cinema && (["rateHEA", "rateHEB", "rateHR"] as const).some((k) => tabela[k] === 0)) {
    (tabela as Tabela & { semSemente?: boolean }).semSemente = true;
  }
  const monday = segundaDaSemana(opts?.mes, opts?.ano, opts?.semanas ?? 0);
  const regiaoPT = (settings.region ?? "pt") === "pt";

  const novo: ProjectState = {
    id,
    profileId: active?.id || undefined,
    formato: cinema ? "cinema" : undefined,
    cinema: cinema
      ? {
          tipoProducao: "",
          // Linha B: a semana seguinte começa na segunda a seguir; a hora fica
          // por preencher (sem ela o descanso entre semanas não se cobra).
          proximaSemana: { data: monday.add(7, "day").format("YYYY-MM-DD"), inicio: "" },
        }
      : undefined,
    perfil,
    projeto,
    tabela,
    // Impostos: a fonte é GLOBAL (Definições › Região Fiscal — standard do
    // país ou valores personalizados lá). O perfil não mexe em taxas; a folha
    // de cada projeto pode depois sobrepor num trabalho-exceção.
    fiscal: {
      ...defaultFiscal(),
      ...effectiveFiscalOf(settings),
      // Segurança Social: só no cinema, vinda do perfil (editável na folha)
      ...(cinema && fxC.ssPercent != null ? { SS_percent: Number(fxC.ssPercent) || 0 } : {}),
    },
    dias: cinema ? cinemaWeekDias(monday, regiaoPT, nDias) : [defaultDia(primeiroDia, fimNovoDia)],
    notas: "",
    condicoes: condicoesFromProfile,
    condTitulo: condTituloFromProfile,
    // Publicidade fora de Portugal: as frases do modelo das condições dizem as
    // regras desta folha, não as de Portugal (condRegras.ts)
    condBoxes: !Array.isArray(condBoxesFromProfile)
      ? undefined
      : cinema || preset.code === "pt"
      ? condBoxesFromProfile
      : condComRegras(condBoxesFromProfile, regrasDaTabela(tabela)),
    updatedAt: new Date().toISOString(),
  };

  await AsyncStorage.setItem(KEY_PROJECT_PREFIX + id, JSON.stringify(novo));

  await updateIndex(KEY_INDEX, (index) => {
    index.push({
      id,
      nome: "",
      inicio: novo.dias?.[0]?.data,
      cliente: "",
      mes: `${String(novo.projeto.mes).padStart(2, "0")}/${novo.projeto.ano}`,
      updatedAt: novo.updatedAt,
      profileId: novo.profileId,
      formato: formatoDoResumo(novo),
    });
  });

  return id;
}

// apagar projeto ATIVO
export async function deleteProject(id: string): Promise<void> {
  await AsyncStorage.removeItem(KEY_PROJECT_PREFIX + id);
  await updateIndex(KEY_INDEX, (index) => index.filter((p) => p.id !== id));
}

// apagar projeto ARQUIVADO
export async function deleteArchivedProject(id: string): Promise<void> {
  await AsyncStorage.removeItem(KEY_ARCHIVED_PREFIX + id);
  await updateIndex(KEY_ARCHIVED_INDEX, (index) => index.filter((p) => p.id !== id));
}

// duplicar projeto (mesmo mês/ano)
export async function duplicateProject(id: string): Promise<string> {
  const original = await getProject(id);
  if (!original) throw new Error("Projeto não encontrado");

  const newId = String(Date.now());
  const now = new Date().toISOString();

  const clone: ProjectState = {
    ...semExemplo(original), // a cópia da folha de exemplo já é trabalho a sério
    id: newId,
    // As horas da cópia não foram registadas em /hoje por ninguém, e ninguém a
    // pagou ainda (copiaFolha.ts)
    dias: diasDaCopia(original.dias),
    pago: false,
    projeto: {
      ...original.projeto,
      // O nome que a lista mostra é o título (ou, sem título, o filme): é a
      // esse que se junta " (cópia)". Antes só o filme o levava e o título era
      // copiado tal e qual — a cópia ficava com o MESMO nome do original, e no
      // índice entrava "Sem nome" porque só se olhava para o filme (12/10).
      ...(original.projeto.titulo
        ? { titulo: `${original.projeto.titulo}${i18n.t("copy_suffix")}` }
        : { filme: original.projeto.filme ? `${original.projeto.filme}${i18n.t("copy_suffix")}` : "" }),
    },
    updatedAt: now,
  };

  await AsyncStorage.setItem(KEY_PROJECT_PREFIX + newId, JSON.stringify(clone));

  await updateIndex(KEY_INDEX, (index) => {
    index.push({
      id: newId,
      nome: clone.projeto.titulo || clone.projeto.filme || "",
      inicio: clone.dias?.[0]?.data,
      cliente: clone.projeto.produtora || "",
      mes: `${String(clone.projeto.mes).padStart(2, "0")}/${clone.projeto.ano}`,
      updatedAt: now,
      profileId: clone.profileId,
      formato: formatoDoResumo(clone),
    });
  });

  return newId;
}

// 🔥 duplicar projeto escolhendo mês/ano
export async function duplicateProjectToMonth(
  id: string,
  mes: number,
  ano: number
): Promise<string> {
  const original = await getProject(id);
  if (!original) throw new Error("Projeto não encontrado");

  const newId = String(Date.now());
  const now = new Date().toISOString();

  // As datas vão para o mês novo (no mesmo mês ficam como estão)
  const ehCinema = original.formato === "cinema";
  const outroMes = original.projeto.mes !== mes || original.projeto.ano !== ano;
  const avanco = outroMes ? avancoParaMes((original.dias ?? []).map((d) => d.data), mes, ano, ehCinema) : 0;
  const regiaoPT = ((await getSettings()).region ?? "pt") === "pt";
  const dias = diasDaCopia(original.dias).map((d) => {
    if (!avanco) return d;
    const data = somaDias(d.data, avanco);
    if (!ehCinema) return { ...d, data };
    // Cinema: um feriado é da DATA, não do dia da semana (como em "Semana seguinte")
    return { ...d, data, feriado: !d.folga && regiaoPT && isFeriadoPT(data) ? true : undefined };
  });

  const clone: ProjectState = {
    ...semExemplo(original), // a cópia da folha de exemplo já é trabalho a sério
    id: newId,
    dias,
    pago: false,
    ...(avanco && original.cinema
      ? {
          cinema: {
            ...original.cinema,
            semanaDatas: undefined, // "7 a 13" escrito à mão era a semana antiga: volta ao automático
            proximaSemana: original.cinema.proximaSemana && {
              ...original.cinema.proximaSemana,
              data: somaDias(original.cinema.proximaSemana.data, avanco),
            },
          },
        }
      : {}),
    projeto: {
      ...original.projeto,
      mes,
      ano,
    },
    updatedAt: now,
  };

  await AsyncStorage.setItem(KEY_PROJECT_PREFIX + newId, JSON.stringify(clone));

  await updateIndex(KEY_INDEX, (index) => {
    index.push({
      id: newId,
      nome: clone.projeto.titulo || clone.projeto.filme || "",
      inicio: clone.dias?.[0]?.data,
      cliente: clone.projeto.produtora || "",
      mes: `${String(mes).padStart(2, "0")}/${ano}`,
      updatedAt: now,
      profileId: clone.profileId,
      formato: formatoDoResumo(clone),
    });
  });

  return newId;
}

/* ------ Cinema: duplicar para a SEMANA SEGUINTE ------ */
// Uma rodagem de 15-20 semanas = 15-20 folhas com o mesmo cabeçalho. Copia o
// projeto, avança todas as datas 7 dias e deixa as horas EM BRANCO — o que
// muda de semana para semana é o horário; o resto já lá está. Um dia que
// fique por preencher paga 0 (nota-se), em vez de repetir a semana passada.
export async function duplicateProjectNextWeek(id: string): Promise<string> {
  const original = await getProject(id);
  if (!original) throw new Error("Projeto não encontrado");
  const settings = await getSettings();
  const regiaoPT = (settings.region ?? "pt") === "pt";

  const newId = String(Date.now());
  const now = new Date().toISOString();
  const shift = (iso?: string) =>
    iso && dayjs(iso).isValid() ? dayjs(iso).add(7, "day").format("YYYY-MM-DD") : iso;

  const dias: Dia[] = original.dias.map((d) => {
    const data = shift(d.data) || d.data;
    const n: any = {
      ...semRegisto(d), // as horas ficam em branco: a marca de quem as registou também
      data,
      inicio: "",
      fim: "",
      refeicaoTrabalho: "00:00",
      jantarTrabalho: "00:00",
      pago: false,
    };
    // Overrides negociados dessa semana não passam para a seguinte
    for (const k of ["salarioDia", "heaHoras", "hebHoras", "hrHoras", "heaValor", "hebValor", "hrValor", "totalDia"]) delete n[k];
    n.feriado = !d.folga && regiaoPT && isFeriadoPT(data) ? true : undefined;
    return n as Dia;
  });

  // O primeiro dia normal diz a que mês pertence a semana nova
  const primeiro = dias.find((d) => !d.folga) ?? dias[0];
  const dt = primeiro?.data && dayjs(primeiro.data).isValid() ? dayjs(primeiro.data) : dayjs();
  const semAtual = String(original.projeto.semana ?? "").trim();
  const semanaLabel = /^\d+$/.test(semAtual) ? String(Number(semAtual) + 1) : original.projeto.semana;

  const clone: ProjectState = {
    ...semExemplo(original), // a cópia da folha de exemplo já é trabalho a sério
    id: newId,
    dias,
    pago: false,
    projeto: { ...original.projeto, mes: dt.month() + 1, ano: dt.year(), semana: semanaLabel },
    cinema: {
      ...(original.cinema ?? {}),
      proximaSemana: { data: shift(original.cinema?.proximaSemana?.data), inicio: "" },
      semanaDatas: undefined, // o intervalo escrito à mão era o desta semana
      hrSemanaHoras: undefined,
      hrSemanaValor: undefined,
    },
    updatedAt: now,
  };

  await AsyncStorage.setItem(KEY_PROJECT_PREFIX + newId, JSON.stringify(clone));

  await updateIndex(KEY_INDEX, (index) => {
    index.push({
      id: newId,
      nome: clone.projeto.titulo || clone.projeto.filme || "",
      inicio: clone.dias?.[0]?.data,
      cliente: clone.projeto.produtora || "",
      mes: `${String(clone.projeto.mes).padStart(2, "0")}/${clone.projeto.ano}`,
      updatedAt: now,
      profileId: clone.profileId,
      formato: formatoDoResumo(clone),
    });
  });

  return newId;
}

/**
 * Move um projeto para outro mês/ano (não duplica — é o MESMO projeto a mudar
 * de sítio). Serve para folhas feitas fora do mês a que dizem respeito, ex.:
 * fazer em agosto a folha de maio. Funciona também em projetos arquivados: o
 * getProject lê os dois sítios e o saveProject regrava no índice certo,
 * atualizando lá o campo "mes" que a lista e o painel usam para filtrar.
 */
export async function moveProjectToMonth(
  id: string,
  mes: number,
  ano: number
): Promise<ProjectState> {
  const p = await getProject(id);
  if (!p) throw new Error("Projeto não encontrado");
  const next: ProjectState = { ...p, projeto: { ...p.projeto, mes, ano } };
  await saveProject(next);
  return next;
}

/* ------ NOVO (multi-perfil): duplicar para OUTRO perfil ------ */
// A funcionalidade "paga": clonar a folha e atribuí-la a outro perfil. Cinco
// folhas do mesmo filme só diferem nas tarifas do perfil de cada um, por isso
// aplica também as tarifas fixas (fixas) do perfil de destino à tabela do clone.
export async function duplicateProjectToProfile(
  id: string,
  targetProfileId: string
): Promise<string> {
  const original = await getProject(id);
  if (!original) throw new Error("Projeto não encontrado");
  const target = await getProfileById(targetProfileId);
  // Publicidade: os multiplicadores que uma folha nova do perfil de destino
  // levaria sem a escolha "hora normal" (os da região deste aparelho)
  const regiao = getPreset((await getSettings()).region);
  const regiaoHE = baseRegiaoHE(regiao);

  const newId = String(Date.now());
  const now = new Date().toISOString();

  // Tarifas do perfil de destino (se tiver) — o resto da folha (dias, projeto)
  // fica igual; muda o dono e o cabeçalho pessoal. Cada formato tem as suas:
  // publicidade traz salário/dia e taxas €/h; cinema traz salário/semana e
  // multiplicadores (aplicar as de publicidade a uma folha de cinema dava
  // valores errados sem dar erro).
  const ehCinema = original.formato === "cinema";
  const fixas: any = ehCinema
    ? original.tabela.diasSemana === 6
      ? { ...((target as any)?.fixasCinema || {}), ...semVazios((target as any)?.fixasCinema6) }
      : (target as any)?.fixasCinema || {}
    : (target as any)?.fixas || {};
  // O "Está certo assim" das taxas a 0 (tabela.zeroOk) foi a resposta de quem
  // fez a folha de origem, sobre essa folha: a cópia para OUTRA pessoa não o
  // leva. Se uma taxa a 0 passar para ela e custar dinheiro, o aviso das
  // "horas pagas a 0 €" pergunta-lhe a ela (ver storage/taxasZero.ts).
  const { zeroOk: _respostaDeOutro, ...tabelaDeOrigem } = original.tabela as Tabela & { zeroOk?: unknown };
  const tabela: Tabela = {
    ...tabelaDeOrigem,
    ...(ehCinema
      ? {
          salarioSemana: fixas.salarioSemana ?? original.tabela.salarioSemana,
          // No cinema as taxas derivam do salário: sem valor no perfil de destino
          // NÃO se herdam as do original (seriam as taxas de um salário que já não
          // é este). Ficam vazias e o motor deriva-as do salário novo × 1,5/2/2,5.
          rateHEA: fixas.rateHEA,
          rateHEB: fixas.rateHEB,
          rateHR: fixas.rateHR,
          multHEA: 1.5,
          multHEB: 2.0,
          multHR: 2.5,
        }
      : {
          salarioDia: fixas.salarioDia ?? original.tabela.salarioDia,
          // HE-A/HE-B: sem a escolha "hora normal" no perfil de destino, a taxa
          // dele ou, vazia, a da folha original (uma taxa negociada para o
          // trabalho passa a quem não tem a sua) — como sempre. Com a escolha,
          // × 1 sem herdar a taxa do original (era a × 1,5 de outro salário).
          // E um × 1 do original (escolha do perfil de ORIGEM) não passa a um
          // perfil sem ela: volta ao da região. Ver heParaTabela.
          ...heParaTabela(fixas, original.tabela, regiaoHE),
          rateHR: fixas.rateHR ?? original.tabela.rateHR,
        }),
    ajudas: {
      ...original.tabela.ajudas!,
      refeicao: fixas.refeicao ?? original.tabela.ajudas!.refeicao,
      telefone: fixas.telefone ?? original.tabela.ajudas!.telefone,
      viatura: fixas.viatura ?? original.tabela.ajudas!.viatura,
      material: fixas.material ?? original.tabela.ajudas!.material,
      perDiem: ehCinema ? original.tabela.ajudas!.perDiem : (fixas.perDiem ?? original.tabela.ajudas!.perDiem),
    },
  };

  // Condições do perfil de destino, também do formato desta folha
  // Taxas a 0 na cópia. As que a folha de origem tinha da semente antiga do
  // editor (sem salário e sem a marca — zerosSemeados) não passam, a não ser
  // que o perfil de destino tenha esse 0 escrito; os outros zeros são escolha
  // de alguém e a cópia fica marcada (ver storage/taxasZero.ts).
  if (!ehCinema) {
    for (const k of zerosSemeados(original.tabela as any)) if (tabela[k] === 0 && fixas?.[k] !== 0) delete tabela[k];
    if ((["rateHEA", "rateHEB", "rateHR"] as const).some((k) => tabela[k] === 0)) {
      (tabela as Tabela & { semSemente?: boolean }).semSemente = true;
    }
  }

  const tCondTitulo = ehCinema ? (target as any)?.condTituloCinema : (target as any)?.condTitulo;
  const tCondBoxes = ehCinema ? (target as any)?.condBoxesCinema : (target as any)?.condBoxes;

  const clone: ProjectState = {
    ...semExemplo(original), // a cópia da folha de exemplo já é trabalho a sério
    id: newId,
    profileId: targetProfileId,
    dias: diasDaCopia(original.dias), // sem a marca do registo rápido e por pagar
    pago: false,
    perfil: target ? blankPerfil(target as any) : original.perfil,
    tabela,
    condicoes: ehCinema ? original.condicoes : ((target as any)?.condicoes ?? original.condicoes),
    condTitulo: tCondTitulo ?? original.condTitulo,
    // As frases do modelo dizem as regras da cópia, como numa folha nova
    condBoxes: !Array.isArray(tCondBoxes)
      ? original.condBoxes
      : ehCinema || regiao.code === "pt"
      ? tCondBoxes
      : condComRegras(tCondBoxes, regrasDaTabela(tabela)),
    projeto: {
      ...original.projeto,
      filme: original.projeto.filme
        ? `${original.projeto.filme}${i18n.t("copy_suffix")}`
        : "",
    },
    updatedAt: now,
  };

  await AsyncStorage.setItem(KEY_PROJECT_PREFIX + newId, JSON.stringify(clone));

  await updateIndex(KEY_INDEX, (index) => {
    index.push({
      id: newId,
      nome: clone.projeto.titulo || clone.projeto.filme || "",
      inicio: clone.dias?.[0]?.data,
      cliente: clone.projeto.produtora || "",
      mes: `${String(clone.projeto.mes).padStart(2, "0")}/${clone.projeto.ano}`,
      updatedAt: now,
      profileId: targetProfileId,
      formato: formatoDoResumo(clone),
    });
  });

  return newId;
}

/** Um projeto pertence ao perfil `profileId`? Itens legados (sem profileId)
 *  contam como do perfil ativo — assim nada desaparece a quem já tem projetos. */
export function belongsToProfile(
  p: { profileId?: string },
  profileId: string
): boolean {
  return !p.profileId || p.profileId === profileId;
}

// arquivar projeto
export async function archiveProject(id: string): Promise<void> {
  const project = await getProject(id);
  if (!project) throw new Error("Projeto não encontrado");

  await AsyncStorage.setItem(KEY_ARCHIVED_PREFIX + id, JSON.stringify(project));

  await updateIndex(KEY_ARCHIVED_INDEX, (archivedIndex) => {
    archivedIndex.push({
      id,
      nome: project.projeto.titulo || project.projeto.filme || "",
      inicio: project.dias?.[0]?.data,
      cliente: project.projeto.produtora || "",
      mes: `${String(project.projeto.mes).padStart(2, "0")}/${project.projeto.ano}`,
      pago: !!project.pago,
      updatedAt: new Date().toISOString(),
      profileId: project.profileId,
      // Faltava (até 03/10): o cinema arquivado aparecia como publicidade.
      formato: formatoDoResumo(project),
    });
  });

  await deleteProject(id);
}

// listar arquivados
export async function listArchivedProjects(): Promise<ProjectListItem[]> {
  return await readIndexComFormato(KEY_ARCHIVED_INDEX, KEY_ARCHIVED_PREFIX);
}

// desarquivar: volta o projeto para a lista ativa e marca como NÃO pago ("A Receber")
export async function unarchiveProject(id: string): Promise<void> {
  const raw = await AsyncStorage.getItem(KEY_ARCHIVED_PREFIX + id);
  if (!raw) return;

  let project: ProjectState;
  try {
    project = upgradeProject(JSON.parse(raw), id);
  } catch {
    return;
  }

  const restored: ProjectState = {
    ...project,
    pago: false,
    updatedAt: new Date().toISOString(),
  };

  await AsyncStorage.setItem(KEY_PROJECT_PREFIX + id, JSON.stringify(restored));

  const summary: ProjectListItem = {
    id,
    nome: restored.projeto.titulo || restored.projeto.filme || "",
    inicio: restored.dias?.[0]?.data,
    cliente: restored.projeto.produtora || "",
    mes: `${String(restored.projeto.mes).padStart(2, "0")}/${restored.projeto.ano}`,
    pago: false,
    updatedAt: restored.updatedAt,
    profileId: restored.profileId,
    // Faltava (até 03/10): o cinema desarquivado voltava à lista em Publicidade.
    formato: formatoDoResumo(restored),
  };
  await updateIndex(KEY_INDEX, (index) => {
    const existing = index.findIndex((i) => i.id === id);
    if (existing >= 0) index[existing] = summary;
    else index.push(summary);
  });

  await deleteArchivedProject(id);
}

// marcar como pago E arquivar num só passo (pago ⟺ arquivado)
export async function markProjectPaidAndArchive(id: string): Promise<void> {
  await setProjectPaid(id, true);
  await archiveProject(id);
}

// voltar a "A Receber": desarquiva (se estiver arquivado) e desmarca o pago.
// Cobre também o estado legado "pago mas não arquivado" que a versão antiga
// do menu do projeto criava.
export async function markProjectToReceive(id: string): Promise<void> {
  await unarchiveProject(id); // no-op se não estiver arquivado
  const p = await getProject(id);
  if (p && p.pago) await saveProject({ ...p, pago: false });
}

// Zera a folha (a mesma folhaLimpa do "Limpar projeto" da página do projeto):
// limpa produção/fiscal/notas/condições e deixa um único dia por preencher.
// Mantém id, dados pessoais, tarifas da tabela e o estado pago/arquivado.
export async function clearProjectData(
  id: string,
  dayDescription: string,
  /** O que se põe na folha limpa antes de a gravar (os dados da produção, numa
   *  folha ligada: src/producao/folhaDoLugar.ts) */
  depois: (p: ProjectState) => ProjectState = (p) => p
): Promise<ProjectState | null> {
  const p = await getProject(id);
  if (!p) return null;
  const empty = depois(folhaLimpa(p, { descricao: dayDescription, fiscal: effectiveFiscalOf(await getSettings()) }));
  await saveProject(empty);
  return empty;
}

/* ------------ NOVO: RENOMEAR PROJETO ------------ */

export async function setProjectPaid(id: string, pago: boolean): Promise<void> {
  const project = await getProject(id);
  if (!project) return;
  await saveProject({ ...project, pago });
}

export async function renameProject(id: string, newName: string): Promise<void> {
  const project = await getProject(id);
  if (!project) throw new Error("Projeto não encontrado");

  const updated: ProjectState = {
    ...semExemplo(project), // dar nome à folha de exemplo faz dela uma a sério
    projeto: {
      ...project.projeto,
      // "titulo" é o nome do projeto na app (lista, cabeçalho, barra da folha).
      // Escrever em "filme" não mudava nada visível (titulo ganha sempre) e
      // ainda alterava o campo FILME da folha.
      titulo: newName.trim(),
    },
  };

  await saveProject(updated); // atualiza índice + updatedAt
}

/* ------ Carimbo contínuo do profileId (multi-perfil) ------ */
// Projetos criados por clientes ANTIGOS (web em produção + 1.0.19) gravam sempre
// profileId a NULL. O cliente novo tem de carimbar SEMPRE que sincroniza (não só
// uma vez na migração), senão esses projetos ficariam "sem perfil" para sempre.
// Regra: sem profileId -> carimba com o perfil ATIVO. Só toca em projetos por
// carimbar (idempotente depois disso). Corre no SyncProvider a cada sync.
export async function backfillProfileIds(): Promise<void> {
  const active = await getActiveProfile();
  if (!active?.id) return; // sem perfil ativo -> nada a carimbar
  const all = await listAllProjectsFull();
  for (const p of all) {
    if (!p.profileId) {
      // keepTimestamp: o carimbo do perfil não é uma edição do utilizador. Sem
      // isto, uma cópia local VELHA ficava "mais recente" do que a da cloud e
      // o sync seguinte enviava-a por cima do que o outro aparelho tinha feito.
      await saveProject({ ...p, profileId: active.id }, { keepTimestamp: true });
    }
  }
}

/* ------ listar TODOS os projetos (ativos + arquivados) ------ */
export async function listAllProjectsFull(): Promise<ProjectState[]> {
  const idxActive = await readIndex(KEY_INDEX);
  const idxArchived = await readIndex(KEY_ARCHIVED_INDEX);

  const ids = [...idxActive, ...idxArchived].map((i) => i.id);
  const uniqueIds = Array.from(new Set(ids));

  const result: ProjectState[] = [];
  for (const id of uniqueIds) {
    const p = await getProject(id);
    if (p) result.push(p);
  }
  return result;
}
