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

const { createProject, getProject } = await import("./projects");
const { calcProject } = await import("../calc/project");
const { getPreset, REGION_LIST } = await import("../constants/countryPresets");
const { baseRegiaoHE, regrasHEPerfil } = await import("./horasExtraPerfil");

async function folhaNova(regiao: string | undefined, fixas: any, formato?: "cinema") {
  mem.set("profiles:list:v1", JSON.stringify([{ id: "p1", nome: "Ana", fixas }]));
  mem.set("profiles:activeId:v1", "p1");
  if (regiao) mem.set("app-settings", JSON.stringify({ region: regiao }));
  return (await getProject(await createProject({ mes: 11, ano: 2026, formato })))!;
}
const dia = (inicio: string, fim: string) => ({
  descricao: "Filmagem", data: "2026-11-02", continuo: false, inicio, fim, refeicaoTrabalho: "00:00",
  jantarTrabalho: "00:00", meioDia: false, tempoTransporteMin: 0, diaSemTrabalho: false,
});
const conta = (p: any, inicio: string, fim: string) => calcProject({ ...p, dias: [dia(inicio, fim)] } as any).calc[0];

beforeEach(() => mem.clear());

describe("Portugal não muda", () => {
  // A regra que estava escrita no createProject até 15/12/2026.
  const antes = (f: any) => ({
    H_dia: f.hDia ?? 11,
    limiar_A: (f.heaFromHour ?? 12) - 1,
    limiar_B: (f.hebFromHour ?? 19) - 1,
    limiar_HR: f.hrRestBelow ?? 10,
  });

  it("todas as combinações de regras de um perfil dão as mesmas de antes", () => {
    const base = baseRegiaoHE(getPreset("pt"));
    let n = 0;
    for (const hDia of [undefined, 0, 8, 10, 11, 12, 12.5])
      for (const heaFromHour of [undefined, 1, 9, 11, 12, 13, 14.5])
        for (const hebFromHour of [undefined, 13, 15, 19, 20])
          for (const hrRestBelow of [undefined, 0, 9, 10, 11, 12]) {
            const f = { hDia, heaFromHour, hebFromHour, hrRestBelow };
            expect(regrasHEPerfil(f, base)).toEqual(antes(f));
            n++;
          }
    expect(n).toBe(7 * 7 * 5 * 6);
  });

  it.each([["pt"], [undefined], ["zz"]])("região %s: 12.ª e 19.ª hora, descanso de 10 h", async (regiao) => {
    const { tabela } = await folhaNova(regiao, { salarioDia: 220 });
    expect([tabela.H_dia, tabela.limiar_A, tabela.limiar_B, tabela.limiar_HR]).toEqual([11, 11, 18, 10]);
  });

  it("dia de 13 h a 220 €: 2 h extra × 30 € = 60 €; dia 280 €", async () => {
    // 220 ÷ 11 = 20 €/h · HE-A × 1,5 = 30 €/h · 13 − 11 = 2 h
    const c = conta(await folhaNova("pt", { salarioDia: 220 }), "08:00", "21:00");
    expect([c.HEA_valor, c.totalDia]).toEqual([60, 280]);
  });
});

describe("nas outras regiões as horas extra começam onde acaba o horário base", () => {
  it("em todas: limiar da HE-A = horário base, HE-B depois dela, descanso de 10 h", async () => {
    for (const r of REGION_LIST) {
      mem.clear();
      const { tabela: t } = await folhaNova(r.code, { salarioDia: 300 });
      expect([r.code, t.H_dia, t.limiar_A, t.limiar_B, t.limiar_HR]).toEqual([r.code, r.tabela.H_dia, r.tabela.H_dia, r.tabela.limiar_B, 10]);
      expect(t.limiar_B!).toBeGreaterThan(t.limiar_A!);
    }
  });

  it("Alemanha, 240 € por 8 h: dia de 11 h = 2 h × 37,50 € + 1 h × 45 € = 120 €; dia 360 €", async () => {
    // 240 ÷ 8 = 30 €/h · HE-A (9.ª e 10.ª) × 1,25 = 37,50 · HE-B (11.ª) × 1,5 = 45
    const c = conta(await folhaNova("de", { salarioDia: 240 }), "08:00", "19:00");
    expect([c.HEA_valor, c.HEB_valor, c.totalDia]).toEqual([75, 45, 360]);
  });

  it("Itália, 300 € por 10 h: dia de 16 h = 4 h × 45 € + 2 h × 60 € = 300 €; dia 600 €", async () => {
    // 300 ÷ 10 = 30 €/h · 11.ª–14.ª × 1,5 = 45 · 15.ª e 16.ª × 2 = 60
    const c = conta(await folhaNova("it", { salarioDia: 300 }), "08:00", "00:00");
    expect([c.HEA_valor, c.HEB_valor, c.totalDia]).toEqual([180, 120, 600]);
  });

  it("o que está escrito no perfil manda; a HE-B por escrever mantém a distância da região", () => {
    const it_ = baseRegiaoHE(getPreset("it"));
    expect(regrasHEPerfil({ heaFromHour: 12, hebFromHour: 19, hrRestBelow: 11 }, it_)).toEqual({ H_dia: 10, limiar_A: 11, limiar_B: 18, limiar_HR: 11 });
    expect(regrasHEPerfil({ heaFromHour: 13 }, it_)).toEqual({ H_dia: 10, limiar_A: 12, limiar_B: 16, limiar_HR: 10 });
    // dias de 12 h em Itália: as extras começam na 13.ª, não na 11.ª
    expect(regrasHEPerfil({ hDia: 12 }, it_)).toEqual({ H_dia: 12, limiar_A: 12, limiar_B: 16, limiar_HR: 10 });
  });

  it("o CINEMA não segue a região: 12.ª e 19.ª hora, como no guia", async () => {
    const { tabela: t } = await folhaNova("it", { salarioDia: 300 }, "cinema");
    expect([t.H_dia, t.limiar_A, t.limiar_B, t.limiar_HR]).toEqual([11, 11, 18, 10]);
  });

  it("as condições do modelo que vão para a folha dizem as regras dela; em Portugal vão iguais", async () => {
    const { condBoxesFor } = await import("./condDefaults");
    const condBoxes = condBoxesFor("it");
    const nova = async (region: string) => {
      mem.clear();
      mem.set("profiles:list:v1", JSON.stringify([{ id: "p1", nome: "Ana", fixas: { salarioDia: 300 }, condBoxes }]));
      mem.set("profiles:activeId:v1", "p1");
      mem.set("app-settings", JSON.stringify({ region }));
      return (await getProject(await createProject({ mes: 11, ano: 2026 })))!.condBoxes!;
    };
    expect((await nova("it"))[0].texto).toContain("(x1,5) viene addebitato dall'inizio dell'11ª ora");
    expect((await nova("it"))[1].texto).toContain("(x2) viene addebitato dall'inizio della 15ª ora");
    expect(await nova("pt")).toEqual(condBoxes);
  });
});
