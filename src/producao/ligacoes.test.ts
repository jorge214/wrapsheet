// src/producao/ligacoes.test.ts
//
// A cópia das ligações que fica no aparelho (para a folha abrir logo com o
// estado certo, e sem rede), e o que uma folha aprovada pela produtora recusa.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { diaTeste } from "./exemplosDeTeste";
import type { Ligacao, Minhas } from "./tipos";

const mem = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => mem.get(k) ?? null,
    setItem: async (k: string, v: string) => { mem.set(k, v); },
    removeItem: async (k: string) => { mem.delete(k); },
    multiGet: async (ks: string[]) => ks.map((k) => [k, mem.get(k) ?? null]),
    multiRemove: async (ks: string[]) => { for (const k of ks) mem.delete(k); },
    getAllKeys: async () => [...mem.keys()],
  },
}));
vi.mock("../i18n/i18n", () => ({ default: { t: (k: string, o?: any) => o?.defaultValue ?? k, language: "pt" } }));

const h = vi.hoisted(() => ({
  sessao: null as string | null,
  perguntas: 0,
  minhas: (async () => ({ ligacoes: [], canceladas: [] })) as () => Promise<Minhas>,
}));
vi.mock("../lib/supabase", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: h.sessao ? { user: { id: h.sessao } } : null } }) } },
}));
vi.mock("./repoSupabase", () => ({ repoSupabase: { minhas: () => { h.perguntas++; return h.minhas(); } } }));
vi.mock("../sync/syncService", async (orig) => ({
  ...(await orig<any>()),
  pullProjectFromCloud: async () => "ok",
  syncProjectToCloud: async () => true,
}));
vi.mock("../lib/lembrete", () => ({ notarDiaEditado: () => {}, desnotarDiaEditado: () => {} }));
vi.mock("../storage/primeirosPassos", () => ({ marcarPasso: async () => {} }));

const lig = await import("./ligacoes");
const { clearLocalUserData, setLastUserId } = await import("../storage/clearLocal");
const { carregarHoje, gravarRegisto } = await import("../storage/gravarRegisto");
const { getProject, saveProject } = await import("../storage/projects");
const { focarData, refDoFoco } = await import("../storage/registoHoje");

const ligacao = (folhaId: string, o: Partial<Ligacao> = {}): Ligacao => ({
  lugarId: "lugar-" + folhaId, folhaId, estado: "enviada", departamento: "Imagem", versoes: [], despesas: [],
  producao: { nome: "Spot", produtora: "Maré Alta", nif: "500000000", inicio: "2026-11-23", fim: "2026-11-25", regras: { heA: 11, heB: 17, descanso: 11 } },
  ...o,
});
const entrar = async (uid: string | null) => {
  h.sessao = uid;
  if (uid) await setLastUserId(uid);
};

let n = 0;
let uid = "";
beforeEach(async () => {
  mem.clear();
  h.perguntas = 0;
  h.minhas = async () => ({ ligacoes: [], canceladas: [] });
  uid = `conta-${++n}`; // a cópia em memória é por conta: cada teste tem a sua
  await entrar(uid);
});

describe("a cópia no aparelho", () => {
  it("guarda-se o que a base de dados disse, e sem rede continua a valer", async () => {
    h.minhas = async () => ({ ligacoes: [ligacao("f1", { estado: "aprovada" })], canceladas: [] });
    expect((await lig.atualizarLigacoes())?.ligacoes).toHaveLength(1);

    h.minhas = async () => { throw new Error("sem rede"); };
    const m = await lig.atualizarLigacoes(true);
    expect(lig.ligacaoDaFolha(m, "f1")?.estado).toBe("aprovada");
    expect(await lig.folhasFechadas()).toEqual(new Set(["f1"]));
  });

  it("a sessão fora de prazo sem rede não impede de saber que folhas estão fechadas", async () => {
    mem.set(lig.PREFIXO_LIGACOES + uid, JSON.stringify({ ligacoes: [ligacao("f1", { estado: "paga" }), ligacao("f2")], canceladas: [] }));
    h.sessao = null; // o Supabase ainda não a conseguiu renovar
    expect(await lig.folhasFechadas()).toEqual(new Set(["f1"]));
  });

  it("perguntar sem sessão (sem rede, token fora de prazo) não esquece o que se sabia", async () => {
    h.minhas = async () => ({ ligacoes: [ligacao("f1", { estado: "aprovada" })], canceladas: [] });
    await lig.atualizarLigacoes();
    h.sessao = null;
    const m = await lig.atualizarLigacoes(true);
    expect(lig.ligacaoDaFolha(m, "f1")?.estado).toBe("aprovada");
    expect(lig.ligacaoDaFolha(await lig.lerLigacoes(), "f1")?.estado).toBe("aprovada");
  });

  it("não pergunta outra vez no mesmo minuto, a não ser que se force", async () => {
    await lig.atualizarLigacoes();
    await lig.atualizarLigacoes();
    expect(h.perguntas).toBe(1);
    await lig.atualizarLigacoes(true);
    expect(h.perguntas).toBe(2);
  });

  it("as ligações de uma conta não aparecem na outra, e saem do aparelho com ela", async () => {
    h.minhas = async () => ({ ligacoes: [ligacao("f1")], canceladas: [] });
    await lig.atualizarLigacoes();
    expect(mem.has(lig.PREFIXO_LIGACOES + uid)).toBe(true);

    h.minhas = async () => { throw new Error("sem rede"); };
    await entrar("outra-" + uid);
    expect((await lig.atualizarLigacoes(true))?.ligacoes ?? []).toEqual([]);
    await clearLocalUserData();
    expect([...mem.keys()].filter((k) => k.startsWith(lig.PREFIXO_LIGACOES))).toEqual([]);
  });

  it("aceitar, enviar e desistir mudam-na logo, sem esperar pela pergunta seguinte", async () => {
    await lig.guardarLigacao(ligacao("f1", { estado: "aceite" }));
    await lig.guardarLigacao(ligacao("f1", { estado: "enviada" }));
    expect((await lig.lerLigacoes())?.ligacoes.map((l) => l.estado)).toEqual(["enviada"]);
    await lig.tirarLigacao("lugar-f1");
    expect((await lig.lerLigacoes())?.ligacoes).toEqual([]);
  });

  it("o aviso de convite cancelado dura 30 dias", () => {
    const m: Minhas = { ligacoes: [], canceladas: [{ folhaId: "f1", em: "2026-12-01T10:00:00Z", producao: "Spot" }] };
    expect(lig.canceladaDaFolha(m, "f1", Date.parse("2026-12-30T10:00:00Z"))?.producao).toBe("Spot");
    expect(lig.canceladaDaFolha(m, "f1", Date.parse("2027-01-01T10:00:00Z"))).toBeUndefined();
    expect(lig.canceladaDaFolha(m, "f2", Date.parse("2026-12-02T10:00:00Z"))).toBeUndefined();
  });
});

describe("uma folha aprovada não se muda no registo rápido", () => {
  const HOJE = "2026-11-25";
  const agora = new Date(2026, 10, 25, 8, 12);
  const folha = (id: string) => ({
    id, perfil: {}, projeto: { titulo: id, filme: "", mes: 11, ano: 2026 }, fiscal: {}, notas: "", condicoes: "", condTitulo: "", pago: false,
    tabela: { salarioDia: 220, H_dia: 11, descanso_min: 11, ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 } },
    dias: [diaTeste({ data: HOJE, inicio: "08:00", fim: "18:00" })], updatedAt: "2026-11-24T18:00:00.000Z",
  });

  it("não é oferecida, e gravar nela recusa-se sem lhe mexer", async () => {
    for (const id of ["aberta", "aprovada"]) await saveProject(folha(id) as any, { keepTimestamp: true });
    await lig.guardarLigacao(ligacao("aprovada", { estado: "aprovada" }));
    await lig.guardarLigacao(ligacao("aberta", { estado: "devolvida" }));

    const hoje = await carregarHoje({ agora });
    expect(JSON.stringify(hoje.candidatas)).toContain('"aberta"');
    expect(JSON.stringify(hoje.candidatas)).not.toContain('"aprovada"');

    const registar = async (id: string) => {
      const p = (await getProject(id))!;
      return gravarRegisto({ projetoId: id, ref: refDoFoco(p, focarData(p, HOJE))!, acao: { tipo: "entrada" }, userId: uid, agora });
    };
    expect(await registar("aprovada")).toMatchObject({ estado: "alterado", motivo: "aprovada" });
    expect((await getProject("aprovada"))!.dias[0].inicio).toBe("08:00");
    expect((await registar("aberta")).estado).toBe("enviado");
  });
});
