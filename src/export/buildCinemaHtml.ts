// src/export/buildCinemaHtml.ts
// Folha de CINEMA (semanal) — PDF e editor no MESMO construtor.
//
// A folha de publicidade (buildPdfHtml.ts) fica intacta; daqui só se importam
// os helpers que ela já tinha (formatação, campos editáveis, condições, script
// do editor). O que é próprio do cinema vive aqui:
//   • salário À SEMANA (a linha de valores mostra "SEMANA 5 DIAS") e a caixa
//     "FERIADO / FOLGAS" com as tarifas a dobrar (valem para os dois casos);
//   • linhas de FOLGA (sáb/dom) e feriados marcados a dobrar;
//   • barra do descanso entre semanas: total, "Para 60H", saldo e as horas de
//     recuperação cobradas;
//   • linha B: início da semana seguinte (data + hora), que fecha o cálculo;
//   • Segurança Social ao lado do IRS e do IVA.
// O editor usa o MESMO script e as mesmas classes (table.days, .ei, .rbtn…)
// da folha de publicidade — as máscaras de horas/datas, o iPad e o
// protocolo ws:* são um só código.
import { minutesToHM, ratesFor } from "../calc/engine";
import type { CalcDia, Dia } from "../calc/types";
import {
  applyFontScale, CE, conditionsHtml, currencySymbol, DAY_BTNS_CSS, dayBarHtml, edDate, edDi, edMi, edNum, edTi, edTime,
  editorScript, escapeHtml, withBrand, fmtMoney, fmtNum, formatDatePT, getMonthName, getStrings, rowBtnsHtml, safeStr, weekdayShort,
  type PdfExtra, type PdfPerfil, type PdfProjeto, type PdfTabela, type PdfTotais,
} from "./buildPdfHtml";

// ── Rótulos próprios do cinema (o resto vem de getStrings) ───────────────────
const CINEMA_STRINGS = {
  pt: {
    title: "CINEMA", weekWord: "SEMANA", daysWord: "Dias", daysWordUp: "DIAS",
    sheetSubtitle: "Folha de Pagamentos Individual", department: "DEPARTAMENTO:", productionType: "FORMATO:",
    productionTypePh: "Telefilme, série, documentário…", weekNr: "Semana n.º", dayOff: "FERIADO / FOLGAS",
    dayOffRow: "FOLGA", holiday: "FERIADO", restRowLabel: "FOLGA (HORAS DESCANSO)",
    restBetweenWeeks: "Horas de descanso entre uma semana e outra", target: "Para",
    recoveryBetweenWeeks: "Horas de recuperação entre uma semana e a semana seguinte",
    nextWeekStart: "Início da semana seguinte", nextWeekNr: "Semana seguinte n.º", weekNumber: "SEMANA NÚMERO", ss: "SEG. SOCIAL",
    toggleDayOff: "Folga", toggleHoliday: "Feriado", weekRangeSep: "a",
  },
  en: {
    title: "FILM", weekWord: "WEEK", daysWord: "Days", daysWordUp: "DAYS",
    sheetSubtitle: "Individual Timesheet", department: "DEPARTMENT:", productionType: "FORMAT:",
    productionTypePh: "TV movie, series, documentary…", weekNr: "Week no.", dayOff: "HOLIDAY / DAYS OFF",
    dayOffRow: "DAY OFF", holiday: "HOLIDAY", restRowLabel: "DAYS OFF (REST HOURS)",
    restBetweenWeeks: "Rest hours between one week and the next", target: "Target",
    recoveryBetweenWeeks: "Recovery hours between one week and the next",
    nextWeekStart: "Start of next week", nextWeekNr: "Next week no.", weekNumber: "WEEK NUMBER", ss: "SOCIAL SECURITY",
    toggleDayOff: "Day off", toggleHoliday: "Holiday", weekRangeSep: "to",
  },
  es: {
    title: "CINE", weekWord: "SEMANA", daysWord: "Días", daysWordUp: "DÍAS",
    sheetSubtitle: "Hoja de pagos individual", department: "DEPARTAMENTO:", productionType: "FORMATO:",
    productionTypePh: "Telefilme, serie, documental…", weekNr: "Semana n.º", dayOff: "FESTIVO / DESCANSOS",
    dayOffRow: "DESCANSO", holiday: "FESTIVO", restRowLabel: "DESCANSO (HORAS DE DESCANSO)",
    restBetweenWeeks: "Horas de descanso entre una semana y la siguiente", target: "Para",
    recoveryBetweenWeeks: "Horas de recuperación entre una semana y la siguiente",
    nextWeekStart: "Inicio de la semana siguiente", nextWeekNr: "Semana siguiente n.º", weekNumber: "SEMANA NÚMERO", ss: "SEG. SOCIAL",
    toggleDayOff: "Descanso", toggleHoliday: "Festivo", weekRangeSep: "a",
  },
  fr: {
    title: "CINÉMA", weekWord: "SEMAINE", daysWord: "Jours", daysWordUp: "JOURS",
    sheetSubtitle: "Feuille de paie individuelle", department: "DÉPARTEMENT :", productionType: "FORMAT :",
    productionTypePh: "Téléfilm, série, documentaire…", weekNr: "Semaine n°", dayOff: "FÉRIÉ / REPOS",
    dayOffRow: "REPOS", holiday: "FÉRIÉ", restRowLabel: "REPOS (HEURES DE REPOS)",
    restBetweenWeeks: "Heures de repos entre une semaine et la suivante", target: "Objectif",
    recoveryBetweenWeeks: "Heures de récupération entre une semaine et la suivante",
    nextWeekStart: "Début de la semaine suivante", nextWeekNr: "Semaine suivante n°", weekNumber: "SEMAINE NUMÉRO", ss: "SÉCU. SOCIALE",
    toggleDayOff: "Repos", toggleHoliday: "Férié", weekRangeSep: "au",
  },
  de: {
    title: "FILM", weekWord: "WOCHE", daysWord: "Tage", daysWordUp: "TAGE",
    sheetSubtitle: "Individuelle Abrechnung", department: "ABTEILUNG:", productionType: "FORMAT:",
    productionTypePh: "Fernsehfilm, Serie, Dokumentation…", weekNr: "Woche Nr.", dayOff: "FEIERTAG / FREIE TAGE",
    dayOffRow: "FREI", holiday: "FEIERTAG", restRowLabel: "FREI (RUHEZEIT)",
    restBetweenWeeks: "Ruhezeit zwischen einer Woche und der nächsten", target: "Ziel",
    recoveryBetweenWeeks: "Erholungsstunden zwischen einer Woche und der nächsten",
    nextWeekStart: "Beginn der nächsten Woche", nextWeekNr: "Nächste Woche Nr.", weekNumber: "WOCHE NUMMER", ss: "SOZIALVERS.",
    toggleDayOff: "Frei", toggleHoliday: "Feiertag", weekRangeSep: "bis",
  },
  it: {
    title: "CINEMA", weekWord: "SETTIMANA", daysWord: "Giorni", daysWordUp: "GIORNI",
    sheetSubtitle: "Foglio paga individuale", department: "REPARTO:", productionType: "FORMATO:",
    productionTypePh: "Film TV, serie, documentario…", weekNr: "Settimana n.", dayOff: "FESTIVO / RIPOSI",
    dayOffRow: "RIPOSO", holiday: "FESTIVO", restRowLabel: "RIPOSO (ORE DI RIPOSO)",
    restBetweenWeeks: "Ore di riposo tra una settimana e la successiva", target: "Per",
    recoveryBetweenWeeks: "Ore di recupero tra una settimana e la successiva",
    nextWeekStart: "Inizio della settimana successiva", nextWeekNr: "Settimana successiva n.", weekNumber: "SETTIMANA NUMERO", ss: "PREV. SOCIALE",
    toggleDayOff: "Riposo", toggleHoliday: "Festivo", weekRangeSep: "a",
  },
  nl: {
    title: "FILM", weekWord: "WEEK", daysWord: "Dagen", daysWordUp: "DAGEN",
    sheetSubtitle: "Individuele urenstaat", department: "AFDELING:", productionType: "FORMAAT:",
    productionTypePh: "Tv-film, serie, documentaire…", weekNr: "Week nr.", dayOff: "FEESTDAG / VRIJE DAGEN",
    dayOffRow: "VRIJ", holiday: "FEESTDAG", restRowLabel: "VRIJ (RUSTUREN)",
    restBetweenWeeks: "Rusturen tussen de ene week en de volgende", target: "Doel",
    recoveryBetweenWeeks: "Hersteluren tussen de ene week en de volgende",
    nextWeekStart: "Start van de volgende week", nextWeekNr: "Volgende week nr.", weekNumber: "WEEKNUMMER", ss: "SOC. ZEKERHEID",
    toggleDayOff: "Vrij", toggleHoliday: "Feestdag", weekRangeSep: "t/m",
  },
  pl: {
    title: "FILM", weekWord: "TYDZIEŃ", daysWord: "Dni", daysWordUp: "DNI",
    sheetSubtitle: "Indywidualna karta wynagrodzeń", department: "DZIAŁ:", productionType: "FORMAT:",
    productionTypePh: "Film TV, serial, dokument…", weekNr: "Tydzień nr", dayOff: "ŚWIĘTO / DNI WOLNE",
    dayOffRow: "WOLNE", holiday: "ŚWIĘTO", restRowLabel: "WOLNE (GODZINY ODPOCZYNKU)",
    restBetweenWeeks: "Godziny odpoczynku między tygodniami", target: "Cel",
    recoveryBetweenWeeks: "Godziny odpoczynku wyrównawczego między tygodniami",
    nextWeekStart: "Początek następnego tygodnia", nextWeekNr: "Następny tydzień nr", weekNumber: "TYDZIEŃ NUMER", ss: "UBEZP. SPOŁ.",
    toggleDayOff: "Wolne", toggleHoliday: "Święto", weekRangeSep: "–",
  },
};

function pickCinemaStrings(locale: string, region?: string) {
  const lang = (locale || "pt").toLowerCase();
  const byLang = (Object.keys(CINEMA_STRINGS) as (keyof typeof CINEMA_STRINGS)[]).find((k) => lang.startsWith(k));
  if (byLang) return CINEMA_STRINGS[byLang];
  const r = (region ?? "").toLowerCase();
  if (r === "uk" || r === "se" || r === "no" || r === "fi" || r === "cz" || r === "hu") return CINEMA_STRINGS.en;
  if (r === "de" || r === "at" || r === "ch") return CINEMA_STRINGS.de;
  if (r === "fr" || r === "be") return CINEMA_STRINGS.fr;
  if (r === "es") return CINEMA_STRINGS.es;
  if (r === "nl") return CINEMA_STRINGS.nl;
  if (r === "pl") return CINEMA_STRINGS.pl;
  return CINEMA_STRINGS.pt;
}

/** Rótulos completos da folha de cinema: os gerais (getStrings) + os próprios. */
export function getCinemaStrings(locale: string, region?: string) {
  return { ...getStrings(locale, region), ...pickCinemaStrings(locale, region) };
}

type CStrings = ReturnType<typeof getCinemaStrings>;

/** Intervalo de datas da semana para o cabeçalho: "17 a 23" (mesmo mês) ou
 *  "30/9 a 4/10". É só o valor POR OMISSÃO do campo — o utilizador escreve o
 *  que quiser por cima (como na folha de referência: "1 a 7"). */
function intervaloSemana(dias: Dia[], sep: string): string {
  const datas = dias.map((d) => d.data).filter(Boolean).sort();
  if (!datas.length) return "";
  const [a, b] = [datas[0], datas[datas.length - 1]];
  const pa = a.split("-"), pb = b.split("-");
  if (pa.length < 3 || pb.length < 3) return "";
  const n = (x: string) => String(Number(x));
  if (a === b) return n(pa[2]);
  return pa[1] === pb[1]
    ? `${n(pa[2])} ${sep} ${n(pb[2])}`
    : `${n(pa[2])}/${n(pa[1])} ${sep} ${n(pb[2])}/${n(pb[1])}`;
}

// ── Linhas da tabela de dias ─────────────────────────────────────────────────
// Mesmas colunas da publicidade menos os PER DIEMS (20 colunas). As linhas de
// FOLGA saem a vermelho; um feriado leva a marca ★. No editor cada linha tem
// o caixote para remover o dia (rowBtnsHtml, o mesmo da publicidade) e dois
// interruptores: Folga e Feriado.
function dayRowHtml(
  d: Dia, i: number, c: CalcDia | undefined, s: CStrings, fmt: (n: number) => string,
  salarioDiaBase: number, editable: boolean, locale: string
): string {
  const descanso = !!c?.descanso;
  const cls = [d.folga ? "folgaRow" : "", d.feriado ? "feriadoRow" : "", descanso ? "restRow" : ""].filter(Boolean).join(" ");
  const eff = (d as any).salarioDia ?? (descanso ? 0 : c?.salarioDia ?? salarioDiaBase);
  const star = d.feriado ? `<span class="fer" title="${escapeHtml(s.holiday)}">★</span>` : "";
  // Folga sem horas: em branco — o descanso do fim de semana mostra-se todo
  // no último dia trabalhado (regra do guia, nota do Jorge de 15/09).
  const hd = descanso ? "" : escapeHtml(minutesToHM(c?.HD_min ?? 0));
  const ht = descanso ? "" : escapeHtml(minutesToHM(c?.HT_min ?? 0));
  const wd = escapeHtml(weekdayShort(d.data, locale));

  if (!editable) {
    return `
        <tr class="${cls}">
          <td class="left">${star}${escapeHtml(d.descricao || (d.folga ? s.dayOffRow : ""))}</td>
          <td class="cData"><span class="wd">${wd}</span>${escapeHtml(formatDatePT(d.data))}</td>
          <td class="right cSal">${fmt(eff)}</td>
          <td class="cCont">${escapeHtml((d as any).cont || "")}</td>
          <td class="cIni">${escapeHtml(d.inicio || "")}</td>
          <td>${escapeHtml(d.refeicaoTrabalho || "")}</td>
          <td class="cFim">${escapeHtml(d.fim || "")}</td>
          <td>${ht}</td>
          <td class="blue">${hd}</td>
          <td class="right cPd">${fmt(c?.ajRef ?? 0)}</td>
          <td class="right cPd">${fmt(c?.ajViat ?? 0)}</td>
          <td class="right cPd">${fmt(c?.ajMat ?? 0)}</td>
          <td class="right cPd">${fmt(c?.ajTel ?? 0)}</td>
          <td class="right">${fmtNum((c?.HEA_min ?? 0) / 60, 1)}</td>
          <td class="right cOtv">${fmt(c?.HEA_valor ?? 0)}</td>
          <td class="right">${fmtNum((c?.HEB_min ?? 0) / 60, 1)}</td>
          <td class="right cOtv">${fmt(c?.HEB_valor ?? 0)}</td>
          <td class="right">${fmtNum((c?.HR_min ?? 0) / 60, 1)}</td>
          <td class="right cOtv">${fmt(c?.HR_valor ?? 0)}</td>
          <td class="right strong tday cTot">${fmt(c?.totalDia ?? 0)}</td>
        </tr>`;
  }

  const tog = (act: "folga" | "feriado", on: boolean, label: string) =>
    `<span class="rtog${on ? " on" : ""}" data-act="${act}" data-i="${i}">${escapeHtml(label)}</span>`;
  return `
        <tr class="${cls}">
          <td class="left">${star}${edDi(i, "descricao", d.descricao || "", "left")}${rowBtnsHtml(i, s)}<span class="rowTogs">${tog("folga", !!d.folga, s.toggleDayOff)}${tog("feriado", !!d.feriado, s.toggleHoliday)}</span></td>
          <td class="dateCell"><span class="wd" data-c="wd" data-i="${i}">${wd}</span>${edDate(i, formatDatePT(d.data))}</td>
          <td>${edNum(i, "salarioDia", "sal", fmt(eff))}</td>
          <td class="contCell">${edDi(i, "cont", (d as any).cont || "", "cmark")}</td>
          <td class="timeCell">${edTime(i, "inicio", d.inicio || "")}</td>
          <td class="timeCell">${edTime(i, "refeicaoTrabalho", d.refeicaoTrabalho || "")}</td>
          <td class="timeCell">${edTime(i, "fim", d.fim || "")}</td>
          <td class="calc" data-c="ht" data-i="${i}">${ht}</td>
          <td class="blue calc" data-c="hd" data-i="${i}">${hd}</td>
          <td class="mealDay">${edNum(i, "ajRefeicao", "d_ref", fmt(c?.ajRef ?? 0))}</td>
          <td>${edNum(i, "ajViatura", "d_viat", fmt(c?.ajViat ?? 0))}</td>
          <td>${edNum(i, "ajMaterial", "d_mat", fmt(c?.ajMat ?? 0))}</td>
          <td>${edNum(i, "ajTelefone", "d_tel", fmt(c?.ajTel ?? 0))}</td>
          <td>${edNum(i, "heaHoras", "hea_h", fmtNum((c?.HEA_min ?? 0) / 60, 1))}</td>
          <td class="otVal">${edNum(i, "heaValor", "hea_v", fmt(c?.HEA_valor ?? 0))}</td>
          <td>${edNum(i, "hebHoras", "heb_h", fmtNum((c?.HEB_min ?? 0) / 60, 1))}</td>
          <td class="otVal">${edNum(i, "hebValor", "heb_v", fmt(c?.HEB_valor ?? 0))}</td>
          <td>${edNum(i, "hrHoras", "hr_h", fmtNum((c?.HR_min ?? 0) / 60, 1))}</td>
          <td class="otVal">${edNum(i, "hrValor", "hr_v", fmt(c?.HR_valor ?? 0))}</td>
          <td class="strong tday">${edNum(i, "totalDia", "tot", fmt(c?.totalDia ?? 0))}</td>
        </tr>`;
}

/** Só as <tr> editáveis da tabela de dias — a app troca-as no sítio via
 *  window.__wsSetRows ao adicionar/duplicar/remover/marcar dias. */
export function buildCinemaEditableDayRowsHtml(
  dias: Dia[],
  calculos: CalcDia[],
  tabela: PdfTabela,
  currency: string = "EUR",
  locale: string = "pt",
  region?: string
): string {
  const s = getCinemaStrings(locale, region);
  const fmt = (n: number) => fmtMoney(n, currency);
  const R = ratesFor(tabela as any);
  return dias.map((d, i) => dayRowHtml(d, i, calculos[i], s, fmt, R.salarioDia, true, locale)).join("");
}

// ── Construtor (PDF e editor) ────────────────────────────────────────────────
function render(
  editable: boolean,
  perfil: PdfPerfil,
  projeto: PdfProjeto,
  dias: Dia[],
  calculos: CalcDia[],
  totais: PdfTotais,
  tabela: PdfTabela,
  notas?: string,
  locale: string = "pt",
  region?: string,
  currency: string = "EUR",
  taxDisclaimer?: string,
  condicoes?: string,
  extra?: PdfExtra
): string {
  const s = getCinemaStrings(locale, region);
  const fmt = (n: number) => fmtMoney(n, currency);
  const curSym = currencySymbol(currency);
  const R = ratesFor(tabela as any);
  const semana = extra?.cinema?.semana;
  const info = extra?.cinema?.info ?? {};
  const nDias = Number(tabela.diasSemana) || extra?.cinema?.diasSemana || 5;
  const salarioSemana = Number(tabela.salarioSemana ?? 0) || 0;
  const aj = tabela.ajudas ?? {};
  const valRef = Number(aj.refeicao ?? 0), valTel = Number(aj.telefone ?? 0);
  const valViat = Number(aj.viatura ?? 0), valMat = Number(aj.material ?? 0);
  const mf = R.multFolga;
  const r2 = (n: number) => Math.round(n * 100) / 100;

  const today = new Date();
  const emitidoA = `${String(today.getDate()).padStart(2, "0")}-${String(today.getMonth() + 1).padStart(2, "0")}-${today.getFullYear()}`;
  const mesNome = getMonthName(projeto.mes, locale);

  const irsPct = extra?.fiscal?.IRS_percent;
  const ivaPct = extra?.fiscal?.IVA_percent;
  const ssPct = extra?.fiscal?.SS_percent;
  const pct = (v?: number) => (v == null ? "—" : `${fmtNum(Number(v), 2)}%`);
  const pctEdit = (f: string, v?: number) =>
    `<span class="ei money pctv" ${CE} inputmode="decimal" data-k="fiscal" data-f="${f}">${escapeHtml(String(v ?? 0))}</span>%`;

  // Campos: no editor são editáveis; no PDF, texto simples.
  const kvU = (label: string, k: string, f: string, val: string, ph = "") =>
    `<div class="uRow"><div class="uk">${escapeHtml(label)}</div><div class="uv">${
      editable ? edTi(k, f, val, ph ? `placeholder="${escapeHtml(ph)}"` : "") : escapeHtml(val)
    }</div></div>`;
  const money = (k: string, f: string, val: number, cKey: string) =>
    editable
      ? `${edMi(k, f, r2(val), cKey)} <span class="mini">${curSym}</span>`
      : fmt(val);
  const calcCell = (cKey: string, val: string) =>
    editable ? `<span data-c="${cKey}">${val}</span>` : val;

  const dayRows = dias.map((d, i) => dayRowHtml(d, i, calculos[i], s, fmt, R.salarioDia, editable, locale)).join("");

  // Descanso entre semanas + recuperação (linha da folha de referência)
  const alvoH = semana ? Math.round(semana.alvo_min / 60) : 60;
  const wk = semana
    ? {
        hd: minutesToHM(semana.descanso_min),
        saldo: minutesToHM(semana.saldo_min),
        hrH: fmtNum(semana.HR_h, 1),
        hrV: fmt(semana.HR_valor),
        seg: minutesToHM(semana.segmento_min),
        cobravel: semana.cobravel,
      }
    : { hd: "00:00", saldo: minutesToHM(-alvoH * 60), hrH: "0,0", hrV: fmt(0), seg: "00:00", cobravel: false };

  // Datas da semana: escrito à mão ganha ao calculado a partir dos dias
  const intervaloAuto = intervaloSemana(dias, (s as any).weekRangeSep || "a");
  const semanaDatas = safeStr(info.semanaDatas ?? "");

  const proxData = formatDatePT(info.proximaSemana?.data);
  const proxInicio = info.proximaSemana?.inicio ?? "";
  const proxNumero = safeStr(info.proximaSemana?.numero ?? "");
  // As colunas da tabela dos dias — partilhadas com a linha B, para as duas
  // ficarem alinhadas (no PDF pelas larguras do colgroup; no editor por um
  // script que copia as larguras medidas).
  const colgroup = `<colgroup>
          <col class="col-desc" /><col class="col-data" /><col class="col-sal" /><col class="col-cont" />
          <col class="col-ini" /><col class="col-ref" /><col class="col-fim" />
          <col class="col-ht" /><col class="col-hd" />
          <col class="col-pd" /><col class="col-pd" /><col class="col-pd" /><col class="col-pd" />
          <col class="col-ott" /><col class="col-otv" />
          <col class="col-ott" /><col class="col-otv" />
          <col class="col-ott" /><col class="col-otv" />
          <col class="col-tot" />
        </colgroup>`;

  // Linha B (início da semana seguinte): SEMANA NÚMERO · DATA · INÍCIO ·
  // DESCRIÇÃO, por baixo de DESCRIÇÃO · DATA · DIA · HORÁRIO da tabela dos
  // dias — a descrição ocupa as 4 colunas do horário e o resto da largura é
  // uma célula sem bordas (notas do pai do Jorge, 16/09).
  const nwVoid = `<td class="void" colspan="13"></td>`;
  // As 7 primeiras colunas da linha B (1+1+1+4) mais a célula vazia de 13 somam
  // as 20 da tabela dos dias. No PDF a linha B vai DENTRO da tabela dos dias:
  // fica alinhada por construção, sem larguras fixas nem script a medir — era
  // isso que obrigava a tabela a ter 985 px fixos e estragava a vertical no
  // iPhone (24/09). No editor continua em tabela própria (o script das linhas
  // conta as linhas de table.days e não pode ver estas duas).
  // Dia da semana por cima da data, como nas linhas dos dias (pai, 16/09)
  const wdProx = escapeHtml(weekdayShort(info.proximaSemana?.data, locale));
  const nextWeekRow = editable
    ? `<tr>
          <td class="vWeekNo">${edTi("cinema", "proxNumero", proxNumero)}</td>
          <td class="dateCell"><span class="wd" data-c="w_wd">${wdProx}</span><input class="ei date" type="text" inputmode="numeric" autocomplete="off" size="10" data-k="cinema" data-f="proxData" value="${escapeHtml(proxData)}"></td>
          <td class="timeCell"><input class="ei time" type="text" inputmode="numeric" autocomplete="off" data-k="cinema" data-f="proxInicio" value="${escapeHtml(proxInicio)}"></td>
          <td class="nwDesc" colspan="4">${escapeHtml(s.nextWeekStart)}</td>
          ${nwVoid}
        </tr>`
    : `<tr>
          <td class="vWeekNo">${escapeHtml(proxNumero)}</td>
          <td class="cData"><span class="wd">${wdProx}</span>${escapeHtml(proxData)}</td>
          <td class="cIni">${escapeHtml(proxInicio)}</td>
          <td class="nwDesc" colspan="4">${escapeHtml(s.nextWeekStart)}</td>
          ${nwVoid}
        </tr>`;

  const nextWeekBlock = `<tr class="nwHead">
          <th>${escapeHtml((s as any).weekNumber || s.nextWeekNr)}</th>
          <th>${escapeHtml(s.date)}</th>
          <th>${escapeHtml(s.start)}</th>
          <th colspan="4">${escapeHtml(s.description)}</th>
          ${nwVoid}
        </tr>
        ${nextWeekRow}`;

  const hrHCell = editable
    ? `<span class="ei money" ${CE} inputmode="decimal" data-k="cinema" data-f="hrSemanaHoras" data-c="w_hr_h">${escapeHtml(wk.hrH)}</span>`
    : escapeHtml(wk.hrH);
  const hrVCell = editable
    ? `<span class="ei money" ${CE} inputmode="decimal" data-k="cinema" data-f="hrSemanaValor" data-c="w_hr_v">${escapeHtml(wk.hrV)}</span>`
    : escapeHtml(wk.hrV);

  const pageCss = extra?.orientation === "portrait" ? "A4 portrait" : "A3 landscape";
  // iPad vertical: quadro de 1040 px (ver pdf.ts) — a tabela de 985 px cabe sem
  // encolher, logo sem inflação de texto do WebKit.
  const pageWidthPx = extra?.orientation === "portrait" ? (extra?.ipadPdf ? 1060 : 794) : 1587;
  // Margens mínimas (pai do Jorge, 16/09): a folha ocupa a página toda
  // Horizontal: 6 mm na web (Blink aplica-os tal e qual, medido) mas 14 mm no
  // nativo — o WebKit encaixa a folha A3 em A4 e a margem encolhe ~0,7×, e com
  // 6 mm ficava sem folga nenhuma nas bordas (TestFlight, 24/09).
  // NATIVO (WebKit do expo-print, iPhone/iPad): as margens @page NÃO se veem —
  // o WebKit desconta-as ao espaço útil e depois estica a página até às
  // bordas do papel (dois PDF do iPhone a 24/09, com 6 e 14 mm, saíram ambos
  // colados às bordas; o de 14 mm só tinha menos linhas por página). Logo:
  // @page a 0 e a margem como PADDING do body, que é conteúdo e imprime.
  // WEB (Blink no servidor): as margens @page são reais (medidas) — mantêm-se.
  const pageMargin = extra?.nativePrint ? "0" : (extra?.orientation === "portrait" ? "7mm 6mm 3mm 6mm" : "6mm");
  const nativeBodyPad = extra?.nativePrint ? "16px 28px 12px 28px" : "0";
  // VERTICAL no iPhone: a tabela dos dias é mais larga do que a página e o
  // motor encolhe tudo para caber — mas a largura que ele mede NÃO inclui o
  // padding direito do body (o conteúdo que transborda acaba na borda). O
  // invólucro .daysWrap (inline-block, só no PDF) leva o padding direito
  // DENTRO da caixa que transborda, e a margem direita passa a existir.
  const nativeWrapPad = extra?.nativePrint ? "28px" : "0";
  // VERTICAL: a tabela dos dias fica em layout AUTOMÁTICO, exatamente como a de
  // publicidade (que imprime bem no iPhone desde a 1.1.0): cada coluna toma a
  // largura do seu conteúdo, o total dá ~1000 px, ultrapassa os 748 px úteis do
  // A4 e o motor encolhe a folha inteira de forma uniforme. Tentar prender a
  // tabela a uma largura (100% partia as palavras dos cabeçalhos; 985 px fixos
  // estragava a vertical do iPhone) foi o erro de 21 a 24/09.

  const titleBar = editable
    ? edTi("projeto", "folhaTitulo", projeto.folhaTitulo || "", `placeholder="${escapeHtml(s.title)}"`)
    : escapeHtml(projeto.folhaTitulo || projeto.filme || s.title);

  const html = `<!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="${editable ? "width=device-width, initial-scale=1" : `width=${pageWidthPx}, initial-scale=1`}" />
      <style>
        * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        html, body { margin: 0; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
        /* text-size-adjust: 100% DESLIGA o font boosting do WebKit — no iPhone a
           folha imprime encolhida (escala < 1) e sem isto o WebKit inflava o texto
           das células: cabeçalhos "HORAS TRABALHO / HORAS DESCANSO" encavalitados
           (TestFlight, 24/09). A publicidade já tinha a regra; o cinema não. */
        html { -webkit-print-color-adjust: exact; print-color-adjust: exact; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; padding: 18px; color: #111; background: #fff; }
        /* Título a AZUL: distingue a folha de cinema da de publicidade (vermelha) num relance */
        .titleBox { border: 2px solid #2b2b2b; padding: 8px 10px; text-align: center; font-weight: 800; letter-spacing: .5px; background: #1f5fa8; color: #fff; }
        .titleBox .ei { display: block; width: 100%; min-height: 1.2em; color: #fff; background: transparent; text-align: center; font-weight: 800; letter-spacing: .5px; }
        .titleBox .ei:empty::before { color: rgba(255,255,255,0.85); }
        .titleBox .ei:focus { background: rgba(255,255,255,.18); box-shadow: none; }
        .weekBar { border: 2px solid #2b2b2b; border-top: 0; padding: 5px 10px; text-align: center; font-weight: 800; font-size: 12px; background: #e9eef5; color: #1b3a63; }
        .weekBar .sub { display: block; font-weight: 700; font-size: 11px; color: #333; background: #f5f5f5; margin: 5px -10px -5px; padding: 4px; border-top: 1px solid #2b2b2b; }
        .headgrid { margin-top: 10px; display: grid; grid-template-columns: 40% 20%; justify-content: space-between; gap: 0; align-items: start; }
        .stack { display: flex; flex-direction: column; gap: 10px; }
        .box { border: 2px solid #2b2b2b; background: #fff; }
        .row { display: grid; grid-template-columns: 140px minmax(0, 1fr); border-top: 1px solid #2b2b2b; }
        .row:first-of-type { border-top: 0; }
        .k, .v { padding: 6px 8px; font-size: 12px; border-right: 1px solid #2b2b2b; min-width: 0; overflow: hidden; }
        .v { border-right: 0; }
        .mini { font-size: 11px; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th, td { border: 2px solid #2b2b2b; padding: 6px; font-size: 12px; text-align: center; vertical-align: middle; }
        th { background: #7f7f7f; color: #fff; font-weight: 800; }
        th.h-blue { background: #2e75b6; color: #fff; }
        th.h-olive { background: #7f7f2e; color: #fff; }
        th.h-purple { background: #7030a0; color: #fff; }
        th.h-total { background: #bf9000; color: #fff; }
        .days .subhead th, .rates .subhead th { background: #d9d9d9; color: #111; }
        .days .subhead th.h-blue, .rates .subhead th.h-blue { background: #cfe0f2; color: #1b5fbf; }
        .days .subhead th.h-olive, .rates .subhead th.h-olive { background: #e6e6c8; color: #111; }
        .days .subhead th.h-purple, .rates .subhead th.h-purple { background: #e4d6f0; color: #111; }
        .days .subhead th.h-total, .rates .subhead th.h-total { background: #f2e2b3; color: #111; }
        /* Caixa FERIADO / FOLGAS: MESMAS cores da tabela de valores de cima —
           cabeçalhos cinzentos com letra branca, recuperação a azul, valores a
           preto. Só o TÍTULO e a linha das unidades (DIA / por hora) vão a
           vermelho, como na folha de referência. */
        .rates.folga th.folgaTitle { background: #fff; color: #c00000; font-weight: 900; }
        .rates.folga .subhead th, .rates.folga .subhead th.h-blue { color: #c00000; }
        .days th { font-size: 11px; }
        .days td { font-size: 11px; }
        /* Dia da semana por cima da data ("Seg" / "14/09/2026") — em bloco, para não alargar a coluna */
        /* Dia da semana por cima da data: o mesmo tamanho do texto da célula
           ("Filmagem"), pedido do pai do Jorge (16/09) */
        .days .wd, table.nextWeek .wd { display: block; font-size: inherit; line-height: 1.1; color: #666; font-weight: 700; }
        .days .mini { font-size: 10px; font-weight: 700; }
        .days th.cmark, .days td.cCont { text-align: center; padding-left: 3px; padding-right: 3px; }
        .days td.cCont { color: #c65a00; font-weight: 800; text-transform: uppercase; }
        .days th.cmark { color: #c65a00; }
        .days td.left, .days td.right { text-align: center; }
        .left { text-align: left; }
        .right { text-align: right; }
        .strong { font-weight: 900; }
        .blue { color: #1b5fbf; font-weight: 800; }
        .calc { background: #f7f7f7; color: #333; }
        /* Linhas de FOLGA a vermelho e feriado com ★ — como na folha de referência */
        .days tr.folgaRow td:first-child, .days tr.folgaRow td.dateCell, .days tr.folgaRow td.cData { color: #c00000; font-weight: 800; }
        .days tr.folgaRow .ei.left { color: #c00000; font-weight: 800; }
        .days tr.restRow td { background: #fff7f7; }
        .fer { color: #c00000; margin-right: 3px; }
        .days td.tday { background: #fff3bf; white-space: nowrap; }
        .days td.right { white-space: nowrap; }
        .days td.cIni, .days td.cFim { min-width: 44px; }
        .days td.cPd { min-width: 48px; }
        .days td.cOtv { min-width: 48px; }
        .days td.cTot { min-width: 58px; }
        table.rates { table-layout: fixed; margin-top: 18px; }
        table.rates.folga { margin-top: 8px; width: 60%; }
        table.rates td { word-break: break-word; }
        .secTitle { font-weight: 900; font-size: 12px; margin: 8px 0 2px; text-transform: uppercase; }
        .uRow { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 10px; align-items: end; }
        .uk { font-size: 11px; font-weight: 800; padding: 5px 0 3px; }
        .uv { font-size: 13.5px; font-weight: 700; border-bottom: 1px solid #2b2b2b; padding: 5px 2px 3px; min-height: 1.25em; min-width: 0; overflow: hidden; }
        .uv .ei { display: block; width: 100%; min-height: 1.1em; white-space: nowrap; overflow: hidden; }
        .sideBox .row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
        .sideBox .k { font-weight: 800; }
        .sideBox .v { text-align: right; font-weight: 700; white-space: nowrap; }
        .sideBox .vfRow .v { background: #fff3bf; font-weight: 900; }
        /* Semana: número numa caixa própria e o intervalo de datas ao lado,
           como na folha de referência ("SEMANA Nr: 2 | 1 a 7"). */
        .sideBox .row.weekRow { grid-template-columns: minmax(0, 1fr) 44px minmax(0, 1fr); }
        .sideBox .vWeekNo { text-align: center; font-weight: 900; background: #f2f2f2; border-right: 1px solid #2b2b2b; }
        /* Barra do descanso entre semanas + linha B (início da semana seguinte) */
        /* Largura fixa a 100%: nunca transborda a página, os textos longos partem linha */
        table.weekRest { margin-top: 6px; table-layout: fixed; width: 100%; }
        table.weekRest th { white-space: normal; }
        table.weekRest th { background: #f2f2f2; color: #111; font-size: 10.5px; text-align: left; padding: 5px 8px; }
        table.weekRest th.lbl { background: #2e75b6; color: #fff; text-align: center; width: 15%; }
        table.weekRest td { font-size: 11.5px; font-weight: 800; white-space: nowrap; }
        table.weekRest td.blue { color: #1b5fbf; }
        table.weekRest td.hr { background: #fff3bf; }
        table.weekRest th.rec { background: #cfe0f2; color: #1b5fbf; }
        /* Linha B: as mesmas colunas da tabela dos dias (colgroup partilhado),
           colada a ela; a célula .void ocupa o resto da largura sem bordas. */
        /* Linha B dentro da tabela dos dias (PDF): cabeçalho cinzento como os
           outros e a célula vazia sem bordas. No editor é tabela própria. */
        .days tr.nwHead th { background: #7f7f7f; }
        .days .void { border: 0; background: transparent; }
        .daysWrap { display: inline-block; vertical-align: top; min-width: 100%; box-sizing: border-box; margin-top: 10px; }
        .daysWrap table.days { margin-top: 0; }
        table.nextWeek { margin-top: -2px; width: 100%; table-layout: fixed; }
        table.nextWeek th { font-size: 10.5px; white-space: normal; }
        table.nextWeek td { font-size: 11.5px; }
        table.nextWeek .void { border: 0; background: transparent; }
        table.nextWeek td.nwDesc { color: #1b5fbf; font-weight: 800; white-space: normal; line-height: 1.15; }
        table.nextWeek td.vWeekNo { text-align: center; font-weight: 900; background: #f2f2f2; }
        table.nextWeek td.vWeekNo .ei { display: block; text-align: center; }
        table.endTotals { width: auto; margin-left: auto; margin-top: 8px; }
        table.endTotals th { background: #f2f2f2; color: #111; text-align: left; font-size: 11px; padding: 5px 10px; min-width: 130px; }
        table.endTotals td { font-weight: 900; text-align: right; font-size: 11px; min-width: 120px; }
        table.endTotals tr.net th { font-weight: 900; }
        table.endTotals tr.net td { background: #fff3bf; }
        .condWrap { margin-top: 10px; border: 2px solid #2b2b2b; }
        .condMain { background: #ffd400; color: #7a0000; font-weight: 900; text-align: center; padding: 6px 8px; font-size: 12px; border-bottom: 2px solid #2b2b2b; text-transform: uppercase; }
        .notesWrap { margin-top: 10px; border: 2px solid #2b2b2b; }
        .notesTitle { background: #ffd400; color: #7a0000; font-weight: 900; text-align: center; padding: 6px 8px; font-size: 12px; border-bottom: 2px solid #2b2b2b; text-transform: uppercase; }
        .notesArea { padding: 8px 10px; font-size: 11.5px; line-height: 1.45; white-space: pre-wrap; word-break: break-word; min-height: 44px; }
        .condRow { display: grid; grid-template-columns: 190px minmax(0, 1fr); border-top: 1px solid #2b2b2b; }
        .condRow:first-of-type { border-top: 0; }
        .condT { background: #e8e8e8; font-weight: 900; font-size: 10px; text-transform: uppercase; display: flex; align-items: center; justify-content: center; text-align: center; padding: 6px; border-right: 1px solid #2b2b2b; }
        .condB { padding: 6px 8px; font-size: 11.5px; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
        .condImg { display: block; margin: 8px auto 2px; max-width: 70%; max-height: 240px; border: 1px solid #999; }
        .conditionsBody { padding: 8px 10px; font-size: 11px; line-height: 1.45; white-space: pre-wrap; word-break: break-word; }
        ${editable ? `
        /* ── Editor ── */
        .ei:empty::before { content: attr(placeholder); color: #b3b3b3; }
        .ei { background: transparent; color: #111; cursor: text; outline: none; min-width: 10px; display: inline-block; }
        .ei:focus { background: #eef4ff; box-shadow: inset 0 0 0 1px #1b5fbf; }
        .ei:empty { min-width: 24px; min-height: 1em; }
        .row .v .ei { display: block; width: 100%; min-height: 1.1em; }
        .row .v .ei.pctv { display: inline-block; width: auto; min-width: 24px; text-align: right; }
        .notes { display: block; width: 100%; min-height: 48px; white-space: pre-wrap; text-align: left; }
        td.tdias .ei { color: #7a0000; }
        .ei.money { white-space: nowrap; }
        input.ei { border: 0; margin: 0; padding: 0; font: inherit; color: #111; text-align: center; width: 100%; box-sizing: border-box; background: transparent; -webkit-appearance: none; appearance: none; border-radius: 0; }
        input.ei::placeholder { color: #b3b3b3; }
        input.ei:focus { background: #eef4ff; outline: none; box-shadow: inset 0 0 0 1px #1b5fbf; }
        .days td.timeCell { width: 56px; min-width: 56px; padding-left: 4px; padding-right: 4px; }
        .days td.contCell, .days th.cmark { width: 26px; min-width: 26px; padding-left: 2px; padding-right: 2px; text-align: center; }
        .days td.contCell .ei.cmark { display: block; text-align: center; text-transform: uppercase; color: #c65a00; font-weight: 800; }
        .days td.dateCell { width: 82px; min-width: 82px; padding-left: 4px; padding-right: 4px; }
        .days td.otVal { min-width: 64px; }
        .days td.mealDay { min-width: 54px; }
        .days td.calc { white-space: nowrap; }
        .afterDays { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
        .afterDays .endTotals { margin-top: 8px; }
        /* Barra de dias, caixote por linha e dia em foco: o MESMO CSS da
           folha de publicidade (DAY_BTNS_CSS, em buildPdfHtml.ts) */
        ${DAY_BTNS_CSS}
        /* Interruptores Folga / Feriado por linha (só no editor; não saem no PDF).
           O :active NÃO é enfeite. No Chromium (WebView do Android, Chrome)
           um elemento com estilo :active é "alvo de toque"; um toque num
           elemento que não o é (nem tem ouvinte próprio) é desviado para o
           alvo mais próximo. Sem este :active, tocar em "Folga" ia parar ao
           botão logo acima — na 1.2.3 de teste, o duplicar, que acrescentava
           um dia pago sem perguntar nada. Não tirar (há um teste a guardá-lo).
           (No iOS quem decide é o cursor:pointer, que eles já têm.)
           16px entre o caixote e os interruptores: com toques reais à escala
           de um telemóvel com algum zoom (~0,6), com 8px um toque na borda de
           baixo do caixote ainda ligava a Folga; com 16px nunca. À escala a
           que a folha ABRE no telemóvel (~0,3) nenhum vão chega (o ajuste do
           Chromium preferia o interruptor mesmo com o dedo em cima do
           caixote): aí quem decide é o ponto real do dedo, no editorScript
           ("Toque desviado", em buildPdfHtml.ts).
           O vão é padding do .rowBtns (e não margem dos interruptores) para
           ser uma zona MORTA: um dedo que cai no vão não liga nada, mesmo que
           o ajuste do Chromium mande o toque para a Folga ou o Feriado — o
           editorScript reconhece o .rowBtns fora do caixote. Com margem, o
           vão não era de ninguém e esses toques ligavam a Folga/Feriado. */
        .rowBtns { padding-bottom: 16px; }
        .rowTogs { display: block; white-space: nowrap; }
        .rtog { display: inline-block; cursor: pointer; user-select: none; -webkit-user-select: none; font-size: 9px; font-weight: 800; text-transform: uppercase; color: #9a9a9a; border: 1px solid #cfcfcf; border-radius: 999px; padding: 1px 6px; margin-right: 3px; }
        .rtog:active { opacity: .7; }
        .rtog.on { color: #fff; background: #c00000; border-color: #c00000; }
        @media print { .addDayBar, .rowBtns, .rowTogs { display: none; } }
        ` : `
        /* ── PDF ── */
        .condGroup { break-inside: avoid; page-break-inside: avoid; } .condTopSpacer { display: block; height: 6mm; } .condWrap { margin-top: 0; }
        .condWrap, .notesWrap { -webkit-box-decoration-break: clone; box-decoration-break: clone; }
        .condMain, .notesTitle { break-after: avoid; page-break-after: avoid; }
        .condRow { break-inside: avoid; page-break-inside: avoid; }
        table.endTotals, table.weekRest, table.nextWeek { break-inside: avoid; page-break-inside: avoid; }
        tr { break-inside: avoid; page-break-inside: avoid; }
        @media print {
          @page { size: ${pageCss}; margin: ${pageMargin}; }
          body { padding: ${nativeBodyPad}; }
          .daysWrap { padding-right: ${nativeWrapPad}; }
          ${extra?.orientation === "portrait"
            ? "body { font-size: 9px; } .titleBox { font-size: 13px; } .k, .v, .uv { font-size: 10px; } .days th { font-size: 8px; } .days td { font-size: 10px; } .days th, .days td { padding: 4px 1.1px; } .secTitle { font-size: 10px; } table.rates { table-layout: auto; } .condMain { font-size: 10px; padding: 3px 8px; } .condT { font-size: 8.5px; padding: 3px 4px; } .condB, .conditionsBody { font-size: 9.5px; line-height: 1.28; padding: 3px 6px; } .condRow { grid-template-columns: 150px minmax(0, 1fr); } .days td.cData { min-width: 60px; } .days td.cSal { min-width: 54px; } table.weekRest th, table.weekRest td { font-size: 9px; padding: 3px 5px; }" + (extra?.ipadPdf ? " table.days, table.days th, table.days td { min-width: 0 !important; }" : "")
            : ".titleBox { padding: 6px 10px; } .uv { padding: 4px 2px 2px; } table { margin-top: 6px; } .daysWrap { margin-top: 6px; } .headgrid { margin-top: 4px; } table.rates { margin-top: 8px; } .stack { gap: 6px; } .secTitle { margin: 4px 0 1px; } table.weekRest th, table.weekRest td { padding: 3px 5px; } table.days { table-layout: fixed; width: 100%; } .days th, .days td { min-width: 0 !important; word-break: break-word; padding: 2px 4px; } .days th { font-size: 9px; padding-left: 2px; padding-right: 2px; letter-spacing: -0.2px; } col.col-desc { width: 6%; } col.col-data { width: 7%; } col.col-sal { width: 5.5%; } col.col-cont { width: 2%; } col.col-ini { width: 4%; } col.col-ref { width: 4.6%; } col.col-fim { width: 4%; } col.col-ht { width: 5.3%; } col.col-hd { width: 5.3%; } col.col-pd { width: 4.6%; } col.col-ott { width: 3.8%; } col.col-otv { width: 5.6%; } col.col-tot { width: 6%; } .condMain { font-size: 11px; padding: 4px 8px; } .condT { font-size: 9px; padding: 4px 5px; } .condB { font-size: 10px; line-height: 1.3; padding: 4px 7px; } .conditionsBody { font-size: 10px; line-height: 1.3; padding: 6px 8px; } .condRow { grid-template-columns: 220px minmax(0, 1fr); }"}
        }
        `}
      </style>
    </head>
    <body>
      <div class="titleBox">${titleBar}</div>
      <div class="weekBar">${escapeHtml(s.weekWord)} - ${nDias} ${escapeHtml(s.daysWord)}<span class="sub">${escapeHtml(s.sheetSubtitle)}</span></div>

      <div class="headgrid">
        <div class="stack">
          <div class="secTitle">${escapeHtml(s.personalData)}</div>
          <div>
            ${kvU(s.name, "perfil", "nome", safeStr(perfil.nome))}
            ${kvU(s.role, "perfil", "funcao", safeStr(perfil.funcao))}
            ${kvU(s.department, "perfil", "departamento", safeStr(perfil.departamento ?? ""))}
            ${kvU(s.companyLabel, "perfil", "empresa", safeStr(perfil.empresa ?? ""))}
            ${kvU(s.phone, "perfil", "telefone", safeStr(perfil.telefone))}
            ${kvU(s.email, "perfil", "email", safeStr(perfil.email))}
            ${kvU(s.nif, "perfil", "nif", safeStr(perfil.nif ?? ""))}
            ${kvU(s.iban, "perfil", "iban", safeStr(perfil.iban ?? ""))}
            ${kvU(s.swift, "perfil", "swift", safeStr(perfil.swift ?? ""))}
          </div>
          <div class="secTitle">${escapeHtml(s.productionSection)}</div>
          <div>
            ${kvU(s.film, "projeto", "filme", safeStr(projeto.filme))}
            ${kvU(s.productionLabel, "projeto", "produtora", safeStr(projeto.produtora))}
            ${kvU(s.productionNif, "projeto", "nifProdutora", safeStr(projeto.nifProdutora ?? ""))}
            ${kvU(s.productionType, "cinema", "tipoProducao", safeStr(info.tipoProducao ?? ""), s.productionTypePh)}
          </div>
        </div>
        <div class="stack">
          <div class="box sideBox">
            <div class="row"><div class="k">${escapeHtml(s.issuedOn)}</div><div class="v">${escapeHtml(emitidoA)}</div></div>
            <div class="row"><div class="k">${escapeHtml(s.irs)}</div><div class="v">${editable ? pctEdit("IRS_percent", irsPct) : pct(irsPct)}</div></div>
            <div class="row"><div class="k">${escapeHtml(s.iva)}</div><div class="v">${editable ? pctEdit("IVA_percent", ivaPct) : pct(ivaPct)}</div></div>
            <div class="row"><div class="k">${escapeHtml(s.ss)}</div><div class="v">${editable ? pctEdit("SS_percent", ssPct) : pct(ssPct)}</div></div>
            <div class="row vfRow"><div class="k">${escapeHtml(s.vf)}</div><div class="v"${editable ? ` data-c="vf"` : ""}>${fmt(totais.ValorFinal)}</div></div>
          </div>
          <div class="box sideBox">
            <div class="row weekRow">
              <div class="k">${escapeHtml(s.weekNr)}</div>
              <div class="v vWeekNo">${editable ? edTi("projeto", "semana", safeStr(projeto.semana ?? "")) : escapeHtml(safeStr(projeto.semana ?? ""))}</div>
              <div class="v vWeekDates">${editable ? edTi("cinema", "semanaDatas", semanaDatas, `placeholder="${escapeHtml(intervaloAuto)}"`) : escapeHtml(semanaDatas || intervaloAuto)}</div>
            </div>
            <div class="row"><div class="k">${escapeHtml(s.month)}</div><div class="v">${escapeHtml(mesNome)}</div></div>
            <div class="row"><div class="k">${escapeHtml(s.year)}</div><div class="v">${escapeHtml(String(projeto.ano))}</div></div>
          </div>
        </div>
      </div>

      <table class="rates">
        <tr>
          <th>${escapeHtml(s.salary)}</th>
          <th>${escapeHtml(s.overtimeA)}</th>
          <th>${escapeHtml(s.overtimeB)}</th>
          <th class="h-blue">${escapeHtml(s.recoveryHours)}</th>
          <th>${escapeHtml(s.meal)}</th>
          <th class="h-olive">${escapeHtml(s.vehicle)}</th>
          <th class="h-purple">${escapeHtml(s.material)}</th>
          <th>${escapeHtml(s.telephone)}</th>
        </tr>
        <tr class="subhead">
          <th class="mini">${escapeHtml(s.weekWord)} ${nDias} ${escapeHtml(s.daysWordUp)}</th>
          <th class="mini">${escapeHtml((s as any).perHourLabel || s.perHour)}</th>
          <th class="mini">${escapeHtml((s as any).perHourLabel || s.perHour)}</th>
          <th class="mini h-blue">${escapeHtml((s as any).perHourLabel || s.perHour)}</th>
          <th class="mini">${escapeHtml(s.perDay)}</th>
          <th class="mini h-olive">${escapeHtml(s.perDay)}</th>
          <th class="mini h-purple">${escapeHtml(s.perDay)}</th>
          <th class="mini">${escapeHtml(s.perDay)}</th>
        </tr>
        <tr>
          <td>${money("tabela", "salarioSemana", salarioSemana, "g_sem")}</td>
          <td>${money("tabela", "rateHEA", R.rateHEA, "g_hea")}</td>
          <td>${money("tabela", "rateHEB", R.rateHEB, "g_heb")}</td>
          <td>${money("tabela", "rateHR", R.rateHR, "g_hr")}</td>
          <td>${money("ajudas", "refeicao", valRef, "g_ref")}</td>
          <td>${money("ajudas", "viatura", valViat, "g_viat")}</td>
          <td>${money("ajudas", "material", valMat, "g_mat")}</td>
          <td>${money("ajudas", "telefone", valTel, "g_tel")}</td>
        </tr>
      </table>

      <table class="rates folga">
        <tr>
          <th class="folgaTitle" colspan="4">${escapeHtml(s.dayOff)}</th>
        </tr>
        <tr>
          <th>${escapeHtml(s.salary)}</th>
          <th>${escapeHtml(s.overtimeA)}</th>
          <th>${escapeHtml(s.overtimeB)}</th>
          <th class="h-blue">${escapeHtml(s.recoveryHours)}</th>
        </tr>
        <tr class="subhead">
          <th class="mini">${escapeHtml(s.day)}</th>
          <th class="mini">${escapeHtml((s as any).perHourLabel || s.perHour)}</th>
          <th class="mini">${escapeHtml((s as any).perHourLabel || s.perHour)}</th>
          <th class="mini h-blue">${escapeHtml((s as any).perHourLabel || s.perHour)}</th>
        </tr>
        <tr>
          <td>${calcCell("g_fsal", fmt(R.salarioDia * mf))}</td>
          <td>${calcCell("g_fhea", fmt(R.rateHEA * mf))}</td>
          <td>${calcCell("g_fheb", fmt(R.rateHEB * mf))}</td>
          <td>${calcCell("g_fhr", fmt(R.rateHR * mf))}</td>
        </tr>
      </table>

      ${editable ? "" : `<div class="daysWrap">`}<table class="days">
        ${colgroup}
        <tr>
          <th colspan="2">${escapeHtml(s.day)}</th>
          <th>${escapeHtml(s.value)}</th>
          <th colspan="4">${escapeHtml(s.schedule)}</th>
          <th colspan="2">${escapeHtml(s.totalHours)}</th>
          <th>${escapeHtml(s.meal)}</th>
          <th class="h-olive">${escapeHtml(s.vehicle)}</th>
          <th class="h-purple">${escapeHtml(s.material)}</th>
          <th>${escapeHtml(s.telephone)}</th>
          <th colspan="2">${escapeHtml(s.overtimeAFull)}</th>
          <th colspan="2">${escapeHtml(s.overtimeBFull)}</th>
          <th colspan="2" class="h-blue">${escapeHtml(s.recoveryFull)}</th>
          <th class="h-total">${escapeHtml(s.total)}</th>
        </tr>
        <tr class="subhead">
          <th class="mini">${escapeHtml(s.description)}</th>
          <th class="mini">${escapeHtml(s.date)}</th>
          <th class="mini">${escapeHtml(s.day)}</th>
          <th class="mini cmark">C</th>
          <th class="mini">${escapeHtml(s.start)}</th>
          <th class="mini">${escapeHtml(s.mealBreak)}</th>
          <th class="mini">${escapeHtml(s.end)}</th>
          <th class="mini">${escapeHtml(s.workHours)}</th>
          <th class="mini blue">${escapeHtml(s.restHours)}</th>
          <th class="mini">${escapeHtml(s.perDay)}</th>
          <th class="mini h-olive">${escapeHtml(s.perDay)}</th>
          <th class="mini h-purple">${escapeHtml(s.perDay)}</th>
          <th class="mini">${escapeHtml(s.perDay)}</th>
          <th class="mini">${escapeHtml(s.total)}</th>
          <th class="mini">${escapeHtml(s.value)}</th>
          <th class="mini">${escapeHtml(s.total)}</th>
          <th class="mini">${escapeHtml(s.value)}</th>
          <th class="mini h-blue">${escapeHtml(s.total)}</th>
          <th class="mini h-blue">${escapeHtml(s.value)}</th>
          <th class="mini h-total">${escapeHtml(s.day)}</th>
        </tr>
        ${dayRows}
        ${editable ? "" : nextWeekBlock}
      </table>${editable ? "" : "</div>"}

      ${editable ? `<table class="nextWeek">
        ${colgroup}
        ${nextWeekBlock}
      </table>` : ""}

      <table class="weekRest">
        <tr>
          <th class="lbl">${escapeHtml(s.restRowLabel)}</th>
          <th>${escapeHtml(s.restBetweenWeeks)}</th>
          <td class="blue">${calcCell("w_hd", escapeHtml(wk.hd))}</td>
          <th>${escapeHtml(s.target)} ${alvoH}H</th>
          <td class="blue">${calcCell("w_saldo", escapeHtml(wk.saldo))}</td>
          <th class="rec">${escapeHtml(s.recoveryBetweenWeeks)}</th>
          <td class="hr">${hrHCell}</td>
          <td class="hr">${hrVCell}</td>
        </tr>
      </table>

      ${editable ? `<div class="afterDays">
        ${dayBarHtml(s)}` : `<div class="totalsTopSpacer"></div>`}
        ${((t: string) => (editable ? t : withBrand(t, s, !extra?.semMarca, extra?.orientation)))(`<table class="endTotals">
          <tr><th>${escapeHtml(s.vb)}</th><td${editable ? ` data-c="gross"` : ""}>${fmt(totais.ValorBruto)}</td></tr>
          <tr><th>${escapeHtml(s.irs)}</th><td${editable ? ` data-c="birs"` : ""}>${fmt(totais.IRS_valor)}</td></tr>
          <tr><th>${escapeHtml(s.iva)}</th><td${editable ? ` data-c="biva"` : ""}>${fmt(totais.IVA_valor)}</td></tr>
          <tr><th>${escapeHtml(s.ss)}</th><td${editable ? ` data-c="bss"` : ""}>${fmt(totais.SS_valor ?? 0)}</td></tr>
          <tr class="net"><th>${escapeHtml(s.vf)}</th><td${editable ? ` data-c="net"` : ""}>${fmt(totais.ValorFinal)}</td></tr>
        </table>`)}
      ${editable ? `</div>` : ``}

      ${editable
        ? conditionsHtml(s, safeStr(perfil.nome), condicoes, extra, CE)
        : (() => {
            const ch = conditionsHtml(s, safeStr(perfil.nome), condicoes, extra);
            return ch ? `<div class="condGroup"><div class="condTopSpacer"></div>${ch}</div>` : "";
          })()}

      ${editable
        ? `<div class="notesWrap"><div class="notesTitle">${escapeHtml(s.notes)}</div><div class="ei notes notesArea" ${CE} data-k="notas" data-f="notas" placeholder="…">${escapeHtml(notas || "")}</div></div>`
        : (notas && notas.trim() ? `<div class="notesWrap"><div class="notesTitle">${escapeHtml(s.notes)}</div><div class="notesArea">${escapeHtml(notas)}</div></div>` : "")}

      ${!editable && taxDisclaimer ? `<div style="margin-top:8px;font-size:9px;color:#999;">${escapeHtml(taxDisclaimer)}</div>` : ""}

      ${editable ? `<script>
      (function(){
        // Interruptores Folga / Feriado por linha (classe própria .rtog para o
        // handler do caixote da folha base — .rbtn — não os apanhar; esse
        // handler sobe do alvo até ao .rbtn e um .rtog não tem nenhum).
        function post(m){ try{
          if(window.ReactNativeWebView){ window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
          else if(window.parent && window.parent!==window){ window.parent.postMessage(m,'*'); }
        }catch(e){} }
        document.addEventListener('click', function(e){
          var el = e.target;
          if(!el.classList || !el.classList.contains('rtog')) return;
          // grava primeiro a célula aberta (data/hora escrita e ainda sem blur)
          if(window.__wsFlush) window.__wsFlush();
          var i = parseInt(el.getAttribute('data-i'), 10);
          post({ type: el.getAttribute('data-act') === 'folga' ? 'ws:toggleFolga' : 'ws:toggleFeriado', i: i });
        }, true);

        // Linha B alinhada às colunas da tabela dos dias também no ecrã: aqui a
        // tabela dos dias é de largura automática, por isso copiam-se as
        // larguras medidas das 7 primeiras colunas (no PDF é o colgroup que alinha).
        // Mede-se em px de CSS: o editor aplica "zoom" ao <html> (na web) e os
        // rects vêm escalados — dividir pelo zoom, senão a linha B sai a metade.
        var syncTimer = null;
        function syncNextWeek(){
          var d = document.querySelector('table.days'), n = document.querySelector('table.nextWeek'); if(!d || !n) return;
          var ths = d.querySelectorAll('tr.subhead th'), cols = n.querySelectorAll('col'); if(ths.length < 7 || cols.length < 7) return;
          var z = parseFloat(document.documentElement.style.zoom) || 1;
          n.style.width = (d.getBoundingClientRect().width / z) + 'px';
          for(var i = 0; i < 7; i++){ cols[i].style.width = (ths[i].getBoundingClientRect().width / z) + 'px'; }
        }
        function syncSoon(){ if(syncTimer) return; syncTimer = setTimeout(function(){ syncTimer = null; syncNextWeek(); }, 50); }
        syncNextWeek(); window.addEventListener('load', syncNextWeek); window.addEventListener('resize', syncSoon);
        if(window.MutationObserver){ var dt = document.querySelector('table.days'); if(dt){ new MutationObserver(syncSoon).observe(dt, { childList: true, subtree: true, characterData: true }); } }
      })();
      </script>
      ${editorScript(s)}` : ""}
    </body>
  </html>`;

  return editable ? html : applyFontScale(html, extra?.fontScale);
}

/** PDF da folha de cinema (mesma assinatura do buildPdfHtml). */
export function buildCinemaPdfHtml(
  perfil: PdfPerfil, projeto: PdfProjeto, dias: Dia[], calculos: CalcDia[], totais: PdfTotais, tabela: PdfTabela,
  notas?: string, locale: string = "pt", region?: string, currency: string = "EUR",
  taxDisclaimer?: string, condicoes?: string, extra?: PdfExtra
): string {
  return render(false, perfil, projeto, dias, calculos, totais, tabela, notas, locale, region, currency, taxDisclaimer, condicoes, extra);
}

/** Editor da folha de cinema (mesma assinatura do buildEditableSheetHtml). */
export function buildCinemaEditableSheetHtml(
  perfil: PdfPerfil, projeto: PdfProjeto, dias: Dia[], calculos: CalcDia[], totais: PdfTotais, tabela: PdfTabela,
  notas?: string, locale: string = "pt", region?: string, currency: string = "EUR",
  taxDisclaimer?: string, condicoes?: string, extra?: PdfExtra
): string {
  return render(true, perfil, projeto, dias, calculos, totais, tabela, notas, locale, region, currency, taxDisclaimer, condicoes, extra);
}
