import { describe, expect, it } from "vitest";
import { turnoAberto as turnoAbertoDoMotor } from "../calc/engine";
import { calcProject } from "../calc/project";
import { novaFolga, novoDia } from "./novoDia";
import type { Dia } from "./projects";
import { aplicarRegisto, focarData, linhasDaFolha, temTurnoAberto, turnoAberto, turnosAbertos } from "./registoHoje";

// O turno ABERTO (Entrada marcada, Saída por marcar) visto pela folha inteira,
// pelo ponto único de cálculo (calcProject), nos dois formatos: a folha vale
// EXATAMENTE a soma dos outros dias — o dia aberto não paga salário, horas
// extra nem ajudas até ter Saída — e o registo rápido continua a dizer que há
// um turno aberto (temTurnoAberto). Valores calculados À MÃO.
//
// Calendário: 23/11/2026 é segunda-feira; 25/11 (quarta) é "hoje".

const em = (ano: number, mes: number, d: number, h: number, mi: number) => new Date(ano, mes - 1, d, h, mi, 0);
const HOJE = "2026-11-25";
const ctx = (agora: Date) => ({ agora, descricao: "Filmagem", regiaoPT: true });

describe("uma definição só de turno aberto", () => {
  it("a do registo rápido É a do motor (a mesma função, não uma cópia)", () => {
    expect(turnoAberto).toBe(turnoAbertoDoMotor);
  });

  it("qualquer linha com início e sem fim", () => {
    const d = (inicio: string, fim: string, extra: Partial<Dia> = {}): Dia => ({ ...novoDia(HOJE, { descricao: "Filmagem", inicio, fim }), ...extra });
    expect(turnoAberto(d("08:12", ""))).toBe(true);
    expect(turnoAberto(d("08:00", ""))).toBe(true); // também com a hora de nascença, sem marca nenhuma
    expect(turnoAberto(d("08:12", "", { folga: true }))).toBe(true);
    expect(turnoAberto(d("08:12", "19:47"))).toBe(false);
    expect(turnoAberto(d("", ""))).toBe(false);
    expect(turnoAberto(d("", "19:47"))).toBe(false);
  });
});

describe("publicidade: a folha com um dia só com Entrada vale a soma dos outros dias", () => {
  // Salário 220 €/dia para 11 h → hora-base 220 ÷ 11 = 20 €; horas extra A a
  // partir da 12.ª hora a × 1,5 = 30 €/h; recuperação quando o descanso entre
  // dois dias seguidos fica abaixo de 10 h (limiar_HR). Ajuda de refeição:
  // 12,50 € escritos em CADA dia (também no dia aberto). Sem IRS nem IVA, para
  // o bruto ser o total.
  const tabela = {
    salarioDia: 220, H_dia: 11, descanso_min: 11, limiar_A: 11, limiar_B: 18, limiar_HR: 10,
    multHEA: 1.5, multHEB: 2, multHR: 3,
    ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 },
  };
  const dia = (data: string, inicio: string, fim: string, extra: Partial<Dia> = {}): Dia => ({
    ...novoDia(data, { descricao: "Filmagem", inicio, fim }),
    ajRefeicao: 12.5,
    ...extra,
  });
  const folha = (dias: Dia[]) => ({
    id: "p1", profileId: "perfil-1", updatedAt: "2026-11-24T22:00:00.000Z",
    projeto: { titulo: "Anúncio", filme: "", produtora: "", mes: 11, ano: 2026 },
    tabela, fiscal: { IRS_percent: 0, IVA_percent: 0 }, dias,
  });

  // Seg 23/11  08:00–18:00 = 10 h (< 11 h, sem extras)            → 220 + 12,50 = 232,50 €
  //            descanso até terça 07:00 = 13 h ≥ 10 h → sem recuperação
  // Ter 24/11  07:00–21:30 = 14 h 30 → extra A = 3 h 30 × 30 € = 105 → 220 + 105 + 12,50 = 337,50 €
  //            descanso até à Entrada de quarta (08:12) = 10 h 42 ≥ 10 h → sem recuperação
  // Qua 25/11  Entrada 08:12, sem Saída                           → 0 € (nem salário, nem a refeição que lá está escrita)
  // Qui 26/11  09:00–19:00 = 10 h                                 → 220 + 12,50 = 232,50 €
  const seg = dia("2026-11-23", "08:00", "18:00");
  const ter = dia("2026-11-24", "07:00", "21:30");
  const qua = dia(HOJE, "08:12", "", { registo: { entradaEm: "2026-11-25T08:12:03.000Z" } });
  const qui = dia("2026-11-26", "09:00", "19:00");
  const comAberto = folha([seg, ter, qua, qui]);

  it("232,50 + 337,50 + 0 + 232,50 = 802,50 €", () => {
    const r = calcProject(comAberto);
    expect(r.formato).toBe("publicidade");
    expect(r.calc.map((c) => c.totalDia)).toEqual([232.5, 337.5, 0, 232.5]);
    expect(r.calc[1]).toMatchObject({ HT_min: 870, HEA_min: 210, HEA_valor: 105, HR_min: 0 });
    // o dia aberto: zero em tudo
    expect(r.calc[2]).toMatchObject({ HT_min: 0, HEA_min: 0, HEB_min: 0, HR_min: 0, salarioDia: 0, ajudasTotal: 0, totalDia: 0 });
    expect(r.totais.ValorBruto).toBe(802.5);
    expect(r.totais.ValorFinal).toBe(802.5);
  });

  it("é o mesmo que a folha sem esse dia", () => {
    const semODia = calcProject(folha([seg, ter, qui]));
    expect(semODia.calc.map((c) => c.totalDia)).toEqual([232.5, 337.5, 232.5]);
    expect(semODia.totais.ValorBruto).toBe(802.5);
    expect(calcProject(comAberto).totais).toEqual(semODia.totais);
  });

  it("o registo rápido continua a dar pelo turno aberto", () => {
    expect(temTurnoAberto(comAberto)).toBe(true);
    expect(linhasDaFolha(comAberto).map((l) => l.estado)).toEqual(["completo", "completo", "em_curso", "completo"]);
    expect(turnosAbertos([comAberto], em(2026, 11, 25, 12, 0))).toEqual([{ projetoId: "p1", indice: 2, data: HOJE, inicio: "08:12" }]);
  });

  it("marcada a Saída (19:12 → 11 h, sem extras), o dia passa a valer 232,50 € e a folha 1035 €", () => {
    const e = aplicarRegisto(comAberto, focarData(comAberto, HOJE), { tipo: "saida" }, ctx(em(2026, 11, 25, 19, 12)))!;
    expect(e.linha).toMatchObject({ inicio: "08:12", fim: "19:12" });
    const r = calcProject(e.projeto);
    // 19:12 − 08:12 = 11 h = 660 min → 220 + 12,50; a quinta começa às 09:00: 13 h 48 de descanso
    expect(r.calc[2]).toMatchObject({ HT_min: 660, HEA_min: 0, HR_min: 0, totalDia: 232.5 });
    expect(r.totais.ValorBruto).toBe(802.5 + 232.5);
    expect(temTurnoAberto(e.projeto)).toBe(false);
  });
});

describe("cinema: a semana com um dia só com Entrada vale a soma dos outros dias", () => {
  // Semana de 5 dias a 1250 € → dia 1250 ÷ 5 = 250 €; hora = 250 ÷ 10 = 25 €;
  // horas extra A depois das 11 h de horário a × 1,5 = 37,50 €/h; descanso
  // mínimo entre semanas 60 h. Sem IRS, IVA nem Segurança Social.
  const tabela = {
    salarioSemana: 1250, diasSemana: 5, horasBase: 10, descansoSemanal_h: 60, multFolga: 2,
    H_dia: 11, descanso_min: 11, limiar_A: 11, limiar_B: 18, limiar_HR: 10, multHEA: 1.5, multHEB: 2, multHR: 2.5,
    ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 },
  };
  const dia = (data: string, inicio: string, fim: string, extra: Partial<Dia> = {}): Dia => ({
    ...novoDia(data, { descricao: "Filmagem", cinema: true, regiaoPT: true, inicio, fim }),
    ...extra,
  });
  const semana = (quarta: Dia) => ({
    id: "c1", formato: "cinema" as const, profileId: "perfil-1", updatedAt: "2026-11-24T22:00:00.000Z",
    projeto: { titulo: "Longa", filme: "", produtora: "", mes: 11, ano: 2026 },
    tabela, fiscal: { IRS_percent: 0, IVA_percent: 0 },
    // a semana seguinte começa segunda 30/11 às 08:00 (linha B)
    cinema: { proximaSemana: { data: "2026-11-30", inicio: "08:00" } },
    dias: [
      dia("2026-11-23", "08:00", "19:00"),
      dia("2026-11-24", "08:00", "21:00"),
      quarta,
      dia("2026-11-26", "08:00", "19:00"),
      dia("2026-11-27", "08:00", "19:00"),
      novaFolga("2026-11-28", "FOLGA"),
      novaFolga("2026-11-29", "FOLGA"),
    ],
  });

  // Seg 23/11  08:00–19:00 = 11 h de horário, sem extras            → 250 €
  // Ter 24/11  08:00–21:00 = 13 h → extra A = 2 h × 37,50 € = 75     → 325 €
  // Qua 25/11  Entrada 08:12, sem Saída                              → 0 €
  // Qui 26/11  08:00–19:00                                           → 250 €
  // Sex 27/11  08:00–19:00                                           → 250 €
  // Sáb, Dom   folga sem horas                                       → 0 €
  // Entre semanas: sex 19:00 → 24:00 (5 h) + sáb 24 h + dom 24 h + seg 00:00 → 08:00 (8 h)
  //   = 61 h ≥ 60 h → sem horas de recuperação entre semanas.
  const comAberto = semana(dia(HOJE, "08:12", "", { registo: { entradaEm: "2026-11-25T08:12:03.000Z" } }));

  it("250 + 325 + 0 + 250 + 250 = 1075 €", () => {
    const r = calcProject(comAberto);
    expect(r.formato).toBe("cinema");
    expect(r.calc.map((c) => c.totalDia)).toEqual([250, 325, 0, 250, 250, 0, 0]);
    expect(r.calc[1]).toMatchObject({ HT_min: 780, HEA_min: 120, HEA_valor: 75, HR_min: 0 });
    expect(r.calc[2]).toMatchObject({ HT_min: 0, HEA_min: 0, HR_min: 0, salarioDia: 0, ajudasTotal: 0, totalDia: 0, descanso: false });
    // 61 h de descanso entre semanas (3660 min), 1 h acima das 60 h: nada a cobrar
    expect(r.semana).toMatchObject({ descanso_min: 3660, alvo_min: 3600, saldo_min: 60, cobravel: true, HR_h: 0, HR_valor: 0 });
    expect(r.totais.ValorBruto).toBe(1075);
    expect(r.totais.ValorFinal).toBe(1075);
  });

  it("o registo rápido continua a dar pelo turno aberto", () => {
    expect(temTurnoAberto(comAberto)).toBe(true);
    expect(linhasDaFolha(comAberto)[2]).toMatchObject({ data: HOJE, estado: "em_curso", inicio: "08:12", fim: "" });
    expect(turnosAbertos([comAberto], em(2026, 11, 25, 12, 0))).toEqual([{ projetoId: "c1", indice: 2, data: HOJE, inicio: "08:12" }]);
  });

  it("marcada a Saída (19:12 → 11 h de horário), a quarta passa a valer 250 € e a semana 1325 €", () => {
    const e = aplicarRegisto(comAberto, focarData(comAberto, HOJE), { tipo: "saida" }, ctx(em(2026, 11, 25, 19, 12)))!;
    const r = calcProject(e.projeto);
    // terça acabou às 21:00 e a quarta começou às 08:12: 11 h 12 de descanso ≥ 10 h → sem recuperação
    expect(r.calc.map((c) => c.totalDia)).toEqual([250, 325, 250, 250, 250, 0, 0]);
    expect(r.calc[1].HR_min).toBe(0);
    expect(r.semana?.HR_valor).toBe(0);
    expect(r.totais.ValorBruto).toBe(1325);
    expect(temTurnoAberto(e.projeto)).toBe(false);
  });

  // O dia aberto é o ÚLTIMO dia normal da semana (a sexta) e a semana seguinte
  // já tem hora de início. Sem Saída, a sexta dá 0 h de descanso; antes da
  // regra em calc/cinema.ts a folha somava 60 h de recuperação entre semanas
  // (60 × 125 € = 7500 €) até a Saída ser marcada. Com um turno aberto na
  // semana, a recuperação entre semanas não se cobra.
  //   Seg–Qui 08:00–19:00 = 11 h de horário → 4 × 250 = 1000 €; Sex aberta → 0 €.
  const sextaAberta = () => {
    const s = semana(dia(HOJE, "08:00", "19:00"));
    s.dias[1] = dia("2026-11-24", "08:00", "19:00");
    s.dias[4] = dia("2026-11-27", "08:12", "", { registo: { entradaEm: "2026-11-27T08:12:03.000Z" } });
    return s;
  };

  it("sexta em aberto e a semana seguinte com início: 4 × 250 = 1000 €, sem recuperação entre semanas", () => {
    const r = calcProject(sextaAberta());
    expect(r.calc.map((c) => c.totalDia)).toEqual([250, 250, 250, 250, 0, 0, 0]);
    expect(r.semana).toMatchObject({ cobravel: true, HR_h: 0, HR_valor: 0 });
    expect(r.totais.ValorBruto).toBe(1000);
  });

  it("marcada a Saída da sexta às 19:12: 5 × 250 = 1250 € e 60 h 48 de descanso, nada a cobrar", () => {
    // Sex 08:12–19:12 = 11 h → 250 €. Entre semanas: sex 19:12 → 24:00 (4 h 48)
    // + sáb 24 h + dom 24 h + seg 00:00 → 08:00 (8 h) = 60 h 48 = 3648 min ≥ 60 h.
    const s = sextaAberta();
    s.dias[4] = { ...s.dias[4], fim: "19:12" };
    const r = calcProject(s);
    expect(r.calc.map((c) => c.totalDia)).toEqual([250, 250, 250, 250, 250, 0, 0]);
    expect(r.semana).toMatchObject({ descanso_min: 3648, alvo_min: 3600, HR_h: 0, HR_valor: 0 });
    expect(r.totais.ValorBruto).toBe(1250);
  });

  it("a recuperação entre semanas volta a cobrar-se quando a semana fecha com descanso a menos", () => {
    // Sexta 08:12 → 23:12 = 15 h → extra A = 4 h × 37,50 = 150 → 400 €.
    // Entre semanas: 23:12 → 24:00 (48 min) + 48 h + 8 h = 56 h 48 → faltam
    // 3 h 12 para as 60 h → arredonda a 3 h (só a meia hora sobe) × 125 €
    // (25 € × 2,5 × 2 da folga) = 375 €. Bruto = 1000 + 400 + 375 = 1775 €.
    const s = sextaAberta();
    s.dias[4] = { ...s.dias[4], fim: "23:12" };
    const r = calcProject(s);
    expect(r.calc[4].totalDia).toBe(400);
    expect(r.semana).toMatchObject({ descanso_min: 3408, HR_h: 3, HR_valor: 375 });
    expect(r.totais.ValorBruto).toBe(1775);
  });
});
