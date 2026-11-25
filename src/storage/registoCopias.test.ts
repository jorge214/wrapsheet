import { beforeEach, describe, expect, it, vi } from "vitest";

// A marca do registo rápido (`dia.registo`) com o armazenamento verdadeiro
// (AsyncStorage em memória):
//   • fica gravada DENTRO do dia e sobrevive a ler e voltar a gravar a folha
//     (o upgradeProject reconstrói o projeto por uma lista fixa de campos — um
//     campo novo ao nível do projeto perdia-se; dentro do dia, não);
//   • nenhuma CÓPIA a leva: duplicar a folha, para outro mês, para a semana
//     seguinte, para outro perfil, nem os dias da folha de exemplo.
//     (O "duplicar dia" do editor usa o mesmo semRegisto — registoHoje.test.ts.)

const mem = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: async (k: string, v: string) => { mem.set(k, v); },
    removeItem: async (k: string) => { mem.delete(k); },
    multiGet: async (ks: string[]) => ks.map((k) => [k, mem.has(k) ? mem.get(k)! : null]),
    multiRemove: async (ks: string[]) => { for (const k of ks) mem.delete(k); },
    getAllKeys: async () => [...mem.keys()],
  },
}));
vi.mock("../i18n/i18n", () => ({
  default: { t: (k: string, o?: any) => (k === "copy_suffix" ? " (Cópia)" : o?.defaultValue ?? k), language: "pt" },
}));
vi.mock("./profile", async (orig) => ({
  ...(await orig<any>()),
  getActiveProfile: async () => ({ id: "perfil-1", nome: "Ana" }),
  getProfileById: async (id: string) => ({ id, nome: "Rui", fixas: { salarioDia: 300 }, fixasCinema: { salarioSemana: 1500 } }),
}));
vi.mock("../lib/supabase", () => ({ supabase: {} }));
vi.mock("../sync/syncService", () => ({ syncProjectToCloud: async () => true }));

const {
  belongsToProfile, duplicateProject, duplicateProjectNextWeek, duplicateProjectToMonth, duplicateProjectToProfile,
  getProject, saveProject,
} = await import("./projects");
const { montarExemplo } = await import("./exemplo");
const { folhasCandidatas } = await import("./registoHoje");
const { temRegisto } = await import("./registoMarca");

const REGISTO = { entradaEm: "2026-11-24T08:12:40.000Z", saidaEm: "2026-11-24T19:47:05.000Z" };

function linha(data: string, inicio: string, fim: string, extra: any = {}) {
  return {
    descricao: "Filmagem", data, continuo: false, inicio, refeicaoTrabalho: "00:00", jantarTrabalho: "00:00", fim,
    meioDia: false, tempoTransporteMin: 0, diaSemTrabalho: false,
    ajRefeicao: 0, ajViatura: 0, ajTelefone: 0, ajMaterial: 0, ajPerDiem: 0, ...extra,
  };
}
function publicidade(id: string) {
  return {
    id, profileId: "perfil-1", perfil: {}, projeto: { titulo: "Anúncio", filme: "", mes: 11, ano: 2026 },
    tabela: { salarioDia: 250, H_dia: 11, descanso_min: 11, ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 } },
    fiscal: {}, notas: "", condicoes: "", condTitulo: "", pago: false,
    dias: [
      linha("2026-11-24", "08:12", "19:47", { registo: REGISTO }),
      linha("2026-11-25", "08:30", "", { registo: { entradaEm: "2026-11-25T08:30:02.000Z" } }),
    ],
    updatedAt: "2026-11-25T08:30:02.500Z",
  };
}
function semanaCinema(id: string) {
  const dias = ["16", "17", "18", "19", "20"].map((d) => linha(`2026-11-${d}`, "08:05", "19:10", { registo: REGISTO }));
  dias.push(linha("2026-11-21", "", "", { descricao: "FOLGA", folga: true }));
  dias.push(linha("2026-11-22", "09:00", "13:00", { descricao: "FOLGA", folga: true, registo: REGISTO }));
  return {
    id, formato: "cinema", profileId: "perfil-1", perfil: {}, projeto: { titulo: "Longa", filme: "", semana: "3", mes: 11, ano: 2026 },
    tabela: { salarioSemana: 1250, diasSemana: 5, horasBase: 10, descansoSemanal_h: 60, multFolga: 2, H_dia: 11, descanso_min: 11 },
    cinema: { proximaSemana: { data: "2026-11-23", inicio: "08:00" } },
    fiscal: {}, notas: "", condicoes: "", condTitulo: "", pago: false, dias,
    updatedAt: "2026-11-22T13:00:00.000Z",
  };
}
const espera = () => new Promise((r) => setTimeout(r, 3)); // os ids das cópias são Date.now()

beforeEach(() => mem.clear());

describe("a marca do registo rápido no armazenamento", () => {
  it("vive dentro do dia: ler e voltar a gravar a folha não a perde", async () => {
    await saveProject(publicidade("p1") as any, { keepTimestamp: true });
    const lido = (await getProject("p1"))!;
    expect(lido.dias[0].registo).toEqual(REGISTO);
    expect(lido.dias[1].registo).toEqual({ entradaEm: "2026-11-25T08:30:02.000Z" });
    expect(lido.dias[1].fim).toBe(""); // a Saída vazia continua vazia
    await saveProject(lido);
    const outraVez = (await getProject("p1"))!;
    expect(outraVez.dias.map((d) => d.registo)).toEqual(lido.dias.map((d) => d.registo));
  });
});

describe("nenhuma cópia leva a marca", () => {
  it("duplicar a folha", async () => {
    await saveProject(publicidade("p1") as any);
    await espera();
    const copia = (await getProject(await duplicateProject("p1")))!;
    expect(copia.dias.some(temRegisto)).toBe(false);
    expect(copia.dias.some((d) => "registo" in d)).toBe(false);
    // as horas copiam-se como sempre; só a marca fica para trás
    expect(copia.dias.map((d) => [d.data, d.inicio, d.fim])).toEqual([["2026-11-24", "08:12", "19:47"], ["2026-11-25", "08:30", ""]]);
    // e o original fica com a sua
    expect((await getProject("p1"))!.dias[0].registo).toEqual(REGISTO);
  });

  it("duplicar para outro mês", async () => {
    await saveProject(publicidade("p1") as any);
    await espera();
    const copia = (await getProject(await duplicateProjectToMonth("p1", 12, 2026)))!;
    expect(copia.dias.some((d) => "registo" in d)).toBe(false);
    expect(copia.dias).toHaveLength(2);
  });

  it("duplicar para outro perfil", async () => {
    await saveProject(publicidade("p1") as any);
    await espera();
    const copia = (await getProject(await duplicateProjectToProfile("p1", "perfil-2")))!;
    expect(copia.profileId).toBe("perfil-2");
    expect(copia.dias.some((d) => "registo" in d)).toBe(false);
    expect(copia.dias.map((d) => d.inicio)).toEqual(["08:12", "08:30"]);
  });

  it("cinema, semana seguinte: horas em branco e sem marca", async () => {
    await saveProject(semanaCinema("c1") as any);
    await espera();
    const seguinte = (await getProject(await duplicateProjectNextWeek("c1")))!;
    expect(seguinte.dias.map((d) => d.data)).toEqual([
      "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29",
    ]);
    expect(seguinte.dias.every((d) => d.inicio === "" && d.fim === "")).toBe(true);
    expect(seguinte.dias.some((d) => "registo" in d)).toBe(false);
    expect(seguinte.dias.map((d) => !!d.folga)).toEqual([false, false, false, false, false, true, true]);
  });

  it("os dias da folha de exemplo, mesmo que o dia-modelo trouxesse a marca", () => {
    const base: any = { ...publicidade("p1") };
    const exemplo = montarExemplo(base, new Date(Date.UTC(2026, 10, 25)), (_k, o) => o?.defaultValue ?? _k);
    expect(exemplo.dias).toHaveLength(3);
    expect(exemplo.dias.some((d) => "registo" in d)).toBe(false);
  });
});

describe("a regra do perfil das folhas candidatas é a do belongsToProfile", () => {
  it("as duas dizem o mesmo para folhas com perfil, de outro perfil e sem perfil", () => {
    const folha = (id: string, profileId?: string) => ({
      id, profileId, updatedAt: "2026-11-25T08:00:00.000Z", projeto: { mes: 11, ano: 2026 }, dias: [linha("2026-11-25", "08:00", "18:00")],
    });
    const todas = [folha("a", "perfil-1"), folha("b", "perfil-2"), folha("c", undefined)];
    for (const perfil of ["perfil-1", "perfil-2", "perfil-3"]) {
      expect(folhasCandidatas(todas, { perfilId: perfil }).map((p) => p.id).sort()).toEqual(
        todas.filter((p) => belongsToProfile(p, perfil)).map((p) => p.id).sort()
      );
    }
  });
});
