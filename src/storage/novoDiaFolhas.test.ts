import dayjs from "dayjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Os dias com que uma folha NOVA nasce, com o armazenamento verdadeiro
// (AsyncStorage em memória). Este ficheiro foi escrito ANTES de as
// predefinições do dia novo passarem para storage/novoDia.ts (25/11/2026) e
// passou tal e qual antes e depois: prova que a arrumação não mudou um único
// valor nem a ordem das chaves do que fica gravado.
//
// Os valores esperados são os que a app produz desde sempre (não saem de
// nenhuma conta): publicidade 08:00–18:00, cinema 08:00–19:00 (11 h de
// horário = 10 h de trabalho + 1 h de refeição), refeições "00:00", ajudas a
// 0 (só entram quando negociadas) e, no cinema da região PT, o feriado
// obrigatório marcado à nascença.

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
  default: { t: (k: string, o?: any) => o?.defaultValue ?? k, language: "pt" },
}));

const { cinemaWeekDias, createProject, getProject } = await import("./projects");

// A linha de um dia novo de publicidade, chave a chave e por esta ordem.
const PUBLICIDADE = (data: string) => ({
  descricao: "Filmagem",
  data,
  continuo: false,
  inicio: "08:00",
  refeicaoTrabalho: "00:00",
  jantarTrabalho: "00:00",
  fim: "18:00",
  meioDia: false,
  tempoTransporteMin: 0,
  diaSemTrabalho: false,
  ajRefeicao: 0,
  ajViatura: 0,
  ajTelefone: 0,
  ajMaterial: 0,
  ajPerDiem: 0,
});
const CINEMA = (data: string) => ({ ...PUBLICIDADE(data), fim: "19:00" });
const FOLGA = (data: string) => ({ ...PUBLICIDADE(data), descricao: "FOLGA", inicio: "", fim: "", folga: true });

beforeEach(() => mem.clear());

describe("os dias de uma folha nova (valores de sempre)", () => {
  it("publicidade: um dia, 08:00–18:00, ajudas a 0", async () => {
    // Maio de 2026 não é o mês corrente: a folha nasce no dia 1 desse mês (novaFolha.ts)
    const id = await createProject({ mes: 5, ano: 2026 });
    const bruto = JSON.parse(mem.get("projects:item:" + id)!);
    expect(bruto.dias).toEqual([PUBLICIDADE("2026-05-01")]);
    // a ordem das chaves do que fica gravado também não mudou
    expect(JSON.stringify(bruto.dias)).toBe(JSON.stringify([PUBLICIDADE("2026-05-01")]));
    expect((await getProject(id))!.dias).toEqual([PUBLICIDADE("2026-05-01")]);
  });

  it("cinema, 5 dias: seg–sex 08:00–19:00 e sáb/dom de folga sem horas", () => {
    // Semana de 16 a 22/11/2026 (16/11 é segunda-feira; nenhum feriado)
    const dias = cinemaWeekDias(dayjs("2026-11-16"), true, 5);
    const esperado = [
      CINEMA("2026-11-16"), CINEMA("2026-11-17"), CINEMA("2026-11-18"), CINEMA("2026-11-19"), CINEMA("2026-11-20"),
      FOLGA("2026-11-21"), FOLGA("2026-11-22"),
    ];
    expect(dias).toEqual(esperado);
    expect(JSON.stringify(dias)).toBe(JSON.stringify(esperado));
  });

  it("cinema, 6 dias: seg–sáb de trabalho e só o domingo de folga", () => {
    const dias = cinemaWeekDias(dayjs("2026-11-16"), true, 6);
    expect(dias).toEqual([
      CINEMA("2026-11-16"), CINEMA("2026-11-17"), CINEMA("2026-11-18"), CINEMA("2026-11-19"), CINEMA("2026-11-20"),
      CINEMA("2026-11-21"), FOLGA("2026-11-22"),
    ]);
  });

  it("cinema na região PT: o feriado obrigatório nasce marcado (8/12/2026, terça)", () => {
    // Semana de 7 a 13/12/2026. 8/12 = Imaculada Conceição, feriado nacional.
    const dias = cinemaWeekDias(dayjs("2026-12-07"), true, 5);
    const esperado = [
      CINEMA("2026-12-07"), { ...CINEMA("2026-12-08"), feriado: true }, CINEMA("2026-12-09"), CINEMA("2026-12-10"),
      CINEMA("2026-12-11"), FOLGA("2026-12-12"), FOLGA("2026-12-13"),
    ];
    expect(dias).toEqual(esperado);
    expect(JSON.stringify(dias)).toBe(JSON.stringify(esperado));
  });

  it("cinema fora da região PT: a mesma semana sem feriado nenhum", () => {
    const dias = cinemaWeekDias(dayjs("2026-12-07"), false, 5);
    expect(dias.some((d) => "feriado" in d)).toBe(false);
    expect(dias[1]).toEqual(CINEMA("2026-12-08"));
  });

  it("um feriado ao fim de semana não marca a linha de folga (25/12/2027 é sábado)", () => {
    // Semana de 20 a 26/12/2027: o Natal cai no sábado, que é folga na semana de 5 dias
    const dias = cinemaWeekDias(dayjs("2027-12-20"), true, 5);
    expect(dias[5]).toEqual(FOLGA("2027-12-25"));
  });
});
