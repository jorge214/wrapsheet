import { beforeEach, describe, expect, it, vi } from "vitest";

const mem = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: async (k: string, v: string) => { mem.set(k, v); },
    removeItem: async (k: string) => { mem.delete(k); },
    multiGet: async (ks: string[]) => ks.map((k) => [k, mem.has(k) ? mem.get(k)! : null]),
    getAllKeys: async () => [...mem.keys()],
  },
}));
vi.mock("../i18n/i18n", () => ({
  default: { t: (k: string, o?: any) => o?.defaultValue ?? k, language: "pt" },
}));

const { avancoParaMes, diasDaCopia, somaDias } = await import("./copiaFolha");
const {
  clearProjectData, duplicateProject, duplicateProjectNextWeek, duplicateProjectToMonth, duplicateProjectToProfile, getProject, saveProject,
} = await import("./projects");
const { calcProject } = await import("../calc/project");
const { getMonthSummary } = await import("../stats/monthSummary");

// Datas conferidas num calendário: 1/12/2026 é terça, 1/1/2027 é sexta,
// 1/2/2027 é segunda (fevereiro de 2027 tem 28 dias), 1/5/2027 é sábado.

const linha = (data: string, inicio = "08:00", fim = "18:00", extra: any = {}) => ({
  descricao: "Filmagem", data, continuo: false, inicio, fim, refeicaoTrabalho: "00:00", jantarTrabalho: "00:00",
  meioDia: false, tempoTransporteMin: 0, diaSemTrabalho: false, ...extra,
});
const PERFIL = { nome: "Ana Silva", email: "a@x.pt", telefone: "910000000", departamento: "Câmara", funcao: "1.º AC", nif: "123456789", iban: "PT50", swift: "X", empresa: "" };

function folha(id: string, dias: any[], extra: any = {}) {
  return {
    id, profileId: "p1", perfil: PERFIL, projeto: { titulo: "Anúncio", filme: "", mes: 12, ano: 2026 },
    tabela: { salarioDia: 220, H_dia: 11, descanso_min: 11, limiar_A: 11, limiar_B: 18, limiar_HR: 10, multHEA: 1.5, multHEB: 2, multHR: 3,
      ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 } },
    fiscal: { IRS_percent: 0, IVA_percent: 0 }, notas: "", condicoes: "", condTitulo: "", pago: false, dias,
    updatedAt: "2026-12-10T10:00:00.000Z", ...extra,
  };
}
const guarda = async (p: any) => { await saveProject(p as any); await new Promise((r) => setTimeout(r, 3)); };

beforeEach(() => mem.clear());

describe("uma cópia nasce por pagar", () => {
  const paga = () => folha("a", [linha("2026-12-01", "08:00", "18:00", { pago: true }), linha("2026-12-02")], { pago: true });

  it.each([
    ["duplicar", () => duplicateProject("a")],
    ["para outro mês", () => duplicateProjectToMonth("a", 1, 2027)],
    ["para o mesmo mês", () => duplicateProjectToMonth("a", 12, 2026)],
    ["para outro perfil", () => duplicateProjectToProfile("a", "p2")],
  ])("%s", async (_nome, copiar) => {
    await guarda(paga());
    const copia = (await getProject(await copiar()))!;
    expect(copia.pago).toBe(false);
    expect(copia.dias.some((d) => d.pago)).toBe(false);
    // o original continua pago
    expect((await getProject("a"))!.pago).toBe(true);
    expect((await getProject("a"))!.dias[0].pago).toBe(true);
  });

  it("no Painel: 2 dias de 220 € pagos + a cópia 2 × 220 = 440 € por receber", async () => {
    await guarda(paga());
    await duplicateProject("a");
    const m = await getMonthSummary(12, 2026);
    expect(m.totalPago).toBe(440);
    expect(m.totalReceberLiquido).toBe(440);
  });

  it("um dia que não estava pago não ganha o campo", () => {
    expect("pago" in diasDaCopia([linha("2026-12-01")])[0]).toBe(false);
  });
});

describe("para outro mês, as datas vão com a folha", () => {
  it("publicidade: 1, 2 e 4 de dezembro → 1, 2 e 4 de janeiro", async () => {
    await guarda(folha("a", [linha("2026-12-01"), linha("2026-12-02"), linha("2026-12-04")]));
    const c = (await getProject(await duplicateProjectToMonth("a", 1, 2027)))!;
    expect(c.dias.map((d) => d.data)).toEqual(["2027-01-01", "2027-01-02", "2027-01-04"]);
    expect([c.projeto.mes, c.projeto.ano]).toEqual([1, 2027]);
    expect(c.dias.map((d) => [d.inicio, d.fim])).toEqual([["08:00", "18:00"], ["08:00", "18:00"], ["08:00", "18:00"]]);
  });

  it("no mesmo mês as datas ficam como estão", async () => {
    await guarda(folha("a", [linha("2026-12-30"), linha("2026-12-31")]));
    const c = (await getProject(await duplicateProjectToMonth("a", 12, 2026)))!;
    expect(c.dias.map((d) => d.data)).toEqual(["2026-12-30", "2026-12-31"]);
  });

  it("29, 30 e 31 de janeiro → 26, 27 e 28 de fevereiro (nunca passa para março nem repete dias)", () => {
    const n = avancoParaMes(["2027-01-29", "2027-01-30", "2027-01-31"], 2, 2027, false);
    expect(["2027-01-29", "2027-01-30", "2027-01-31"].map((d) => somaDias(d, n))).toEqual(["2027-02-26", "2027-02-27", "2027-02-28"]);
  });

  it("para trás, e com a mudança da hora pelo meio (março → fevereiro, outubro → novembro)", () => {
    expect(avancoParaMes(["2027-03-30"], 2, 2027, false)).toBe(-30); // 30/03 → 28/02
    expect(avancoParaMes(["2026-10-20", "2026-10-28"], 11, 2026, false)).toBe(31); // → 20/11 e 28/11
  });

  it("linhas fora de ordem ou sem data não estragam a conta", () => {
    expect(avancoParaMes(["2026-12-04", "", undefined, "2026-12-02"], 1, 2027, false)).toBe(31);
    expect(avancoParaMes(["", undefined], 1, 2027, false)).toBe(0);
    expect(somaDias("", 5)).toBe("");
    expect(somaDias(undefined, 5)).toBeUndefined();
  });

  it("as horas de recuperação são as mesmas: acabar às 24:00 e voltar às 08:00 = 8 h de descanso → 2 h × 60 € = 120 €", async () => {
    // hora normal 220 ÷ 11 = 20 € · HR × 3 = 60 €/h · 10 − 8 = 2 h
    await guarda(folha("a", [linha("2026-12-30", "14:00", "00:00"), linha("2026-12-31", "08:00", "18:00")]));
    const c = (await getProject(await duplicateProjectToMonth("a", 2, 2027)))!;
    expect(c.dias.map((d) => d.data)).toEqual(["2027-02-27", "2027-02-28"]);
    expect(calcProject(c as any).calc[0].HR_valor).toBe(120);
    expect(calcProject((await getProject("a")) as any).calc[0].HR_valor).toBe(120);
  });
});

describe("cinema para outro mês: semanas inteiras", () => {
  // Semana de segunda 7/12/2026 a domingo 13/12 (8/12 é feriado)
  const semana = () => folha("c", [7, 8, 9, 10, 11].map((d) => linha(`2026-12-${String(d).padStart(2, "0")}`, "08:00", "19:00", d === 8 ? { feriado: true } : {}))
    .concat([linha("2026-12-12", "", "", { folga: true }), linha("2026-12-13", "", "", { folga: true })]), {
    formato: "cinema",
    tabela: { salarioSemana: 1250, diasSemana: 5, horasBase: 10, descansoSemanal_h: 60, multFolga: 2, H_dia: 11, descanso_min: 11 },
    cinema: { proximaSemana: { data: "2026-12-14", inicio: "08:00" } },
  });

  it("segunda continua segunda, as folgas no fim de semana, e a linha da semana seguinte vai atrás", async () => {
    await guarda(semana());
    const c = (await getProject(await duplicateProjectToMonth("c", 1, 2027)))!;
    // 7/1/2027 é quinta; a segunda mais próxima é 4/1
    expect(c.dias.map((d) => d.data)).toEqual([
      "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10",
    ]);
    expect(c.dias.map((d) => !!d.folga)).toEqual([false, false, false, false, false, true, true]);
    expect(c.cinema?.proximaSemana).toEqual({ data: "2027-01-11", inicio: "08:00" });
  });

  it("o intervalo da semana escrito à mão não vai: era o da semana antiga", async () => {
    const p = semana();
    await guarda({ ...p, cinema: { ...p.cinema, semanaDatas: "7 a 13", tipoProducao: "Série" } });
    for (const copiar of [() => duplicateProjectToMonth("c", 1, 2027), () => duplicateProjectNextWeek("c")]) {
      const c = (await getProject(await copiar()))!;
      expect(c.cinema?.semanaDatas).toBeUndefined();
      expect(c.cinema?.tipoProducao).toBe("Série");
    }
  });

  it("o feriado é da data: o 8 de dezembro não passa para 5 de janeiro", async () => {
    await guarda(semana());
    const c = (await getProject(await duplicateProjectToMonth("c", 1, 2027)))!;
    expect(c.dias.some((d) => d.feriado)).toBe(false);
  });

  it("e um feriado do mês novo nasce marcado (10 de junho de 2027, quinta)", async () => {
    await guarda(semana());
    const c = (await getProject(await duplicateProjectToMonth("c", 6, 2027)))!;
    expect(c.dias[0].data).toBe("2027-06-07");
    expect(c.dias.map((d) => !!d.feriado)).toEqual([false, false, false, true, false, false, false]);
  });

  it("a semana começa sempre dentro do mês escolhido", () => {
    // 31/5/2027 é segunda → junho: 30/6 é quarta, a segunda mais próxima é 28/6
    expect(somaDias("2027-05-31", avancoParaMes(["2027-05-31"], 6, 2027, true))).toBe("2027-06-28");
    // 1/2/2027 é segunda → janeiro: 1/1 é sexta, a primeira segunda é 4/1
    expect(somaDias("2027-02-01", avancoParaMes(["2027-02-01"], 1, 2027, true))).toBe("2027-01-04");
  });
});

describe("limpar a folha", () => {
  it("apaga dias, produção e notas; o nome, o NIF, o IBAN e as tarifas ficam", async () => {
    await guarda(folha("a", [linha("2026-12-01"), linha("2026-12-02")], { notas: "nota" }));
    const l = (await clearProjectData("a", "Filmagem"))!;
    expect(l.perfil).toEqual(PERFIL);
    expect(l.tabela.salarioDia).toBe(220);
    expect(l.projeto.titulo).toBeUndefined();
    expect(l.notas).toBe("");
    expect(l.dias).toHaveLength(1);
  });

  it("cinema: não fica recuperação da semana antiga (eram 54 h × 125 € = 6750 €), e a Segurança Social fica", async () => {
    // 1250 ÷ 5 dias = 250 €/dia; a folha limpa tem um dia
    await guarda(folha("c", [linha("2026-12-07")], {
      formato: "cinema",
      tabela: { salarioSemana: 1250, diasSemana: 5, horasBase: 10, descansoSemanal_h: 60, multFolga: 2, H_dia: 11, descanso_min: 11, limiar_HR: 10, multHR: 2.5 },
      fiscal: { IRS_percent: 0, IVA_percent: 0, SS_percent: 11 },
      cinema: { proximaSemana: { data: "2026-12-14", inicio: "08:00" }, hrSemanaHoras: 5 },
    }));
    const l = (await clearProjectData("c", "Filmagem"))!;
    expect(calcProject(l as any).totais.ValorBruto).toBe(250);
    expect((l.fiscal as any).SS_percent).toBe(11);
    const lido = (await getProject("c"))!;
    expect(lido.formato).toBe("cinema");
    expect(calcProject(lido as any).totais.ValorBruto).toBe(250);
  });
});
