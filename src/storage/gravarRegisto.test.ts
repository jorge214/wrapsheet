import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O caminho de escrita do registo rápido (storage/gravarRegisto.ts) com o
// armazenamento verdadeiro (AsyncStorage em memória) e a cloud a fingir: o
// pedido da folha (pullProjectFromCloud) e o envio (syncProjectToCloud) são
// substituídos, para se ver a ORDEM das coisas e o que acontece sem rede.

const mem = new Map<string, string>();
const falha = { gravar: false };
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: async (k: string, v: string) => {
      if (falha.gravar && k.startsWith("projects:item:")) throw new Error("disco cheio");
      mem.set(k, v);
    },
    removeItem: async (k: string) => { mem.delete(k); },
    multiGet: async (ks: string[]) => ks.map((k) => [k, mem.has(k) ? mem.get(k)! : null]),
    multiRemove: async (ks: string[]) => { for (const k of ks) mem.delete(k); },
    getAllKeys: async () => [...mem.keys()],
  },
}));
vi.mock("../i18n/i18n", () => ({
  default: { t: (k: string, o?: any) => o?.defaultValue ?? k, language: "pt" },
}));
vi.mock("../lib/supabase", () => ({ supabase: {} }));

const h = vi.hoisted(() => ({
  passos: [] as string[],
  pull: (async () => "ok") as (...a: any[]) => Promise<string>,
  envio: (async () => true) as (...a: any[]) => Promise<boolean>,
  notados: [] as unknown[],
  desnotados: [] as unknown[],
  marcados: [] as unknown[][],
}));
vi.mock("../sync/syncService", async (orig) => ({
  ...(await orig<any>()),
  pullProjectFromCloud: (...a: any[]) => { h.passos.push("pull"); return h.pull(...a); },
  syncProjectToCloud: (...a: any[]) => { h.passos.push("envio"); return h.envio(...a); },
}));
vi.mock("../lib/lembrete", () => ({
  notarDiaEditado: (d: unknown) => { h.notados.push(d); },
  desnotarDiaEditado: (d: unknown) => { h.desnotados.push(d); },
}));
vi.mock("./primeirosPassos", () => ({ marcarPasso: async (...a: unknown[]) => { h.marcados.push(a); } }));

const { archiveProject, carimboNovo: carimboNovoReal, getProject, saveProject } = await import("./projects");
const { anularRegisto, atualizarFolha, carregarHoje, gravarRegisto, guardarEscolha, lerEscolha, PRAZO_ENVIO_MS } = await import("./gravarRegisto");
const { focarData, focarLinha, refDoFoco } = await import("./registoHoje");
const { HORAS_EXEMPLO } = await import("./exemploMarca");

const ITEM = "projects:item:";
const em = (ano: number, mes: number, d: number, hh: number, mi: number, s = 0) => new Date(ano, mes - 1, d, hh, mi, s);
const HOJE = "2026-11-25";
const ONTEM = "2026-11-24";
const UID = "conta-1";

function linha(data: string, inicio: string, fim: string, extra: any = {}) {
  return {
    descricao: "Filmagem", data, continuo: false, inicio, refeicaoTrabalho: "00:00", jantarTrabalho: "00:00", fim,
    meioDia: false, tempoTransporteMin: 0, diaSemTrabalho: false,
    ajRefeicao: 0, ajViatura: 0, ajTelefone: 0, ajMaterial: 0, ajPerDiem: 0, ...extra,
  };
}
function folha(id: string, dias: any[], extra: any = {}) {
  return {
    id, profileId: "perfil-1", perfil: {}, projeto: { titulo: "Anúncio " + id, filme: "", mes: 11, ano: 2026 },
    tabela: { salarioDia: 220, H_dia: 11, descanso_min: 11, ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 } },
    fiscal: {}, notas: "", condicoes: "", condTitulo: "", pago: false, dias,
    updatedAt: "2026-11-24T18:00:00.000Z",
    ...extra,
  };
}
/** Grava a folha tal como o sync a deixaria (com o carimbo dela) e devolve a cópia que o ecrã leria. */
async function comFolha(f: any) {
  await saveProject(f, { keepTimestamp: true });
  return (await getProject(f.id))!;
}
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  mem.clear();
  falha.gravar = false;
  h.passos.length = 0;
  h.notados.length = 0;
  h.desnotados.length = 0;
  h.marcados.length = 0;
  h.pull = async () => "ok";
  h.envio = async () => true;
});
afterEach(() => { vi.useRealTimers(); });

describe("gravar uma Entrada", () => {
  it("pede a folha à cloud, lê, escreve a linha, grava e envia a cópia carimbada — por esta ordem", async () => {
    const ecra = await comFolha(folha("p1", [linha(ONTEM, "08:00", "18:00"), linha(HOJE, "08:00", "18:00")]));
    const agora = em(2026, 11, 25, 8, 12, 40);
    let pedidoPull: any[] = [];
    let enviada: any = null;
    h.pull = async (...a) => { pedidoPull = a; return "ok"; };
    h.envio = async (_uid, p) => { enviada = p; return true; };
    const guardados: any[] = [];

    const r = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora,
      aoGuardar: (g) => { guardados.push(g); h.passos.push("aoGuardar"); },
    });

    expect(h.passos).toEqual(["pull", "aoGuardar", "envio"]);
    // (revisão de 25/11: antes de ESCREVER o prazo é o curto, e não se insiste num pedido que acabou de falhar)
    expect(pedidoPull).toEqual([UID, "p1", { timeoutMs: 1200, seMaisVelhaQueMs: 30000, seNaoFalhouHaMenosDeMs: 30000 }]);
    expect(r.estado).toBe("enviado");
    if (r.estado !== "enviado") return;
    expect(r.indice).toBe(1);
    expect(r.criada).toBe(false);
    expect(r.linha).toMatchObject({ data: HOJE, inicio: "08:12", fim: "", registo: { entradaEm: agora.toISOString() } });

    // o que ficou no armazenamento
    const guardado = JSON.parse(mem.get(ITEM + "p1")!);
    expect(guardado.dias[1]).toMatchObject({ inicio: "08:12", fim: "", registo: { entradaEm: agora.toISOString() } });
    expect(guardado.dias[0]).toEqual(ecra.dias[0]);
    // carimbo novo, e é a cópia CARIMBADA que vai para a cloud
    expect(Date.parse(guardado.updatedAt)).toBeGreaterThan(Date.parse("2026-11-24T18:00:00.000Z"));
    expect(enviada.updatedAt).toBe(guardado.updatedAt);
    expect(enviada.dias[1].inicio).toBe("08:12");
    expect(r.projeto.updatedAt).toBe(guardado.updatedAt);
    expect(guardados).toHaveLength(1);
    expect(guardados[0].projeto.updatedAt).toBe(guardado.updatedAt);
  });

  it("só com a Entrada o lembrete do dia NÃO é calado; o passo 'registar um dia' é marcado", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    await tick();
    expect(h.notados).toEqual([]);
    expect(h.marcados).toEqual([[UID, "dia"]]);
  });

  it("a hora escrita é a do toque, mesmo que a cloud demore a responder", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    h.pull = async () => { await new Promise((r) => setTimeout(r, 30)); return "ok"; };
    const toque = em(2026, 11, 25, 8, 59, 58);
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: toque });
    expect(r.estado === "enviado" && r.linha.inicio).toBe("08:59");
  });

  it("numa folha sem linha para hoje cria-a pela ordem das datas, com a Saída vazia", async () => {
    const ecra = await comFolha(folha("p1", [linha("2026-11-23", "08:00", "19:00"), linha("2026-11-27", "08:00", "18:00")]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 7, 58) });
    expect(r.estado).toBe("enviado");
    const guardado = JSON.parse(mem.get(ITEM + "p1")!);
    expect(guardado.dias.map((d: any) => [d.data, d.inicio, d.fim])).toEqual([
      ["2026-11-23", "08:00", "19:00"], [HOJE, "07:58", ""], ["2026-11-27", "08:00", "18:00"],
    ]);
    expect(guardado.dias[1].descricao).toBe("Filmagem");
  });
});

describe("gravar uma Saída", () => {
  it("com início e fim, o lembrete desse dia é avisado", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:12", "", { registo: { entradaEm: "E" } })]));
    const agora = em(2026, 11, 25, 19, 47);
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "saida" }, userId: UID, agora });
    expect(r.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "08:12", fim: "19:47", registo: { entradaEm: "E", saidaEm: agora.toISOString() } });
    expect(h.notados).toEqual([HOJE]);
  });
});

describe("dizer a verdade sobre o envio", () => {
  const pedido = async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    return { projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" } as const, agora: em(2026, 11, 25, 8, 12) };
  };

  it("o envio falhou (sem rede): 'local', mas a hora ficou gravada neste aparelho", async () => {
    h.envio = async () => false;
    const r = await gravarRegisto({ ...(await pedido()), userId: UID });
    expect(r.estado).toBe("local");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0].inicio).toBe("08:12");
  });

  it("o pedido da folha falhou: grava-se na mesma sobre a cópia local", async () => {
    h.pull = async () => "falhou";
    const r = await gravarRegisto({ ...(await pedido()), userId: UID });
    expect(r.estado).toBe("enviado");
    h.pull = async () => { throw new Error("rede"); };
    const ecra2 = (await getProject("p1"))!;
    const r2 = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra2, focarData(ecra2, HOJE))!, acao: { tipo: "saida" }, userId: UID, agora: em(2026, 11, 25, 19, 0) });
    expect(r2.estado).toBe("enviado");
  });

  it("o envio não responde: ao fim do prazo é 'local' (não fica à espera para sempre)", async () => {
    const p = await pedido();
    vi.useFakeTimers();
    h.envio = () => new Promise<boolean>(() => {}); // nunca responde
    let r: any = null;
    const a = gravarRegisto({ ...p, userId: UID }).then((x) => { r = x; });
    // deixa a gravação chegar ao envio (é aí que o prazo começa a contar)
    for (let i = 0; i < 200 && !h.passos.includes("envio"); i++) await vi.advanceTimersByTimeAsync(0);
    expect(h.passos).toContain("envio");
    await vi.advanceTimersByTimeAsync(PRAZO_ENVIO_MS - 1);
    expect(r).toBeNull();
    await vi.advanceTimersByTimeAsync(2);
    await a;
    expect(r.estado).toBe("local");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0].inicio).toBe("08:12");
  });

  it("sem sessão: não se fala com a cloud e fica 'local'", async () => {
    const r = await gravarRegisto({ ...(await pedido()), userId: null });
    expect(r.estado).toBe("local");
    expect(h.passos).toEqual([]);
    expect(h.marcados).toEqual([]);
  });

  it("o armazenamento falhou: 'erro', e nada é enviado", async () => {
    const p = await pedido();
    falha.gravar = true;
    const r = await gravarRegisto({ ...p, userId: UID });
    expect(r.estado).toBe("erro");
    expect(h.passos).toEqual(["pull"]);
  });
});

describe("a folha mudou entretanto: não se escreve nada", () => {
  it("a linha já não é a que o ecrã mostrou (impressão diferente): 'alterado'", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:12", "", { registo: { entradaEm: "E" } })]));
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    // entretanto, na folha aberta noutro sítio, alguém escreveu a saída
    const outra = await saveProject({ ...ecra, dias: [{ ...ecra.dias[0], fim: "19:00" }] });
    const antes = mem.get(ITEM + "p1");
    h.passos.length = 0;

    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "saida" }, userId: UID, agora: em(2026, 11, 25, 19, 47) });
    expect(r.estado).toBe("alterado");
    if (r.estado !== "alterado") return;
    expect(r.motivo).toBe("linha_mudou");
    expect(r.projeto?.updatedAt).toBe(outra.updatedAt); // a folha atual, para o ecrã recarregar
    expect(mem.get(ITEM + "p1")).toBe(antes); // nem um byte
    expect(h.passos).toEqual(["pull"]); // nada enviado
    expect(h.notados).toEqual([]);
  });

  it("a cópia da cloud chega primeiro: o que o outro aparelho fez fica, e a hora vai por cima DELA", async () => {
    const ecra = await comFolha(folha("p1", [linha(ONTEM, "08:00", "18:00"), linha(HOJE, "08:00", "18:00")]));
    // o outro aparelho mudou o título e as horas de ONTEM; chega com o pedido da folha
    h.pull = async () => {
      await saveProject(
        { ...ecra, projeto: { ...ecra.projeto, titulo: "Anúncio NOVO" }, dias: [{ ...ecra.dias[0], fim: "21:30" }, ecra.dias[1]], updatedAt: "2026-11-25T07:00:00.000Z" },
        { keepTimestamp: true }
      );
      return "ok";
    };
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    expect(r.estado).toBe("enviado");
    const guardado = JSON.parse(mem.get(ITEM + "p1")!);
    expect(guardado.projeto.titulo).toBe("Anúncio NOVO");
    expect(guardado.dias[0].fim).toBe("21:30");
    expect(guardado.dias[1]).toMatchObject({ inicio: "08:12", fim: "" });
  });

  it("a cópia da cloud mudou a própria linha: 'alterado'", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    h.pull = async () => {
      await saveProject({ ...ecra, dias: [{ ...ecra.dias[0], inicio: "07:00", fim: "20:00" }], updatedAt: "2026-11-25T07:00:00.000Z" }, { keepTimestamp: true });
      return "ok";
    };
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    expect(r.estado).toBe("alterado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "07:00", fim: "20:00" });
    expect(h.passos).toEqual(["pull"]);
  });

  it("o ecrã ia criar a linha e entretanto apareceu uma com essa data: 'alterado'", async () => {
    const ecra = await comFolha(folha("p1", [linha(ONTEM, "08:00", "18:00")]));
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    await saveProject({ ...ecra, dias: [...ecra.dias, linha(HOJE, "09:00", "19:00")] } as any);
    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    expect(r).toMatchObject({ estado: "alterado", motivo: "linha_apareceu" });
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias).toHaveLength(2);
  });

  it("a folha foi apagada ou arquivada: 'alterado'", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    await archiveProject("p1");
    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    expect(r).toMatchObject({ estado: "alterado", motivo: "arquivada" });
    expect(JSON.parse(mem.get("projects:archived:item:p1")!).dias[0].inicio).toBe("08:00");
    const r2 = await gravarRegisto({ projetoId: "nao-existe", ref, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    expect(r2).toMatchObject({ estado: "alterado", motivo: "sem_folha", projeto: null });
    expect(h.passos.filter((p) => p === "envio")).toEqual([]);
  });
});

describe("o que pede pergunta só passa com a pergunta respondida", () => {
  it("horas escritas à mão na folha: sem a confirmação é 'recusado' e nada muda; com ela grava", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "09:00", "20:00")]));
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    const antes = mem.get(ITEM + "p1");
    const agora = em(2026, 11, 25, 8, 12);

    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "entrada" }, userId: UID, agora });
    expect(r.estado).toBe("recusado");
    if (r.estado !== "recusado") return;
    expect(r.necessidade).toEqual({ tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "substituir", inicio: "09:00", fim: "20:00" }] });
    expect(mem.get(ITEM + "p1")).toBe(antes);
    expect(h.passos).toEqual(["pull"]);

    // a confirmação de OUTRA pergunta não serve
    const r2 = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "entrada" }, userId: UID, agora, confirmadas: ["folga"] });
    expect(r2.estado).toBe("recusado");

    const r3 = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "entrada" }, userId: UID, agora, confirmadas: ["substituir"] });
    expect(r3.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "08:12", fim: "" });
  });

  it("um turno aberto há mais de 20 h: 'recusado' (pedir a hora), nada escrito", async () => {
    const ecra = await comFolha(folha("p1", [linha(ONTEM, "08:00", "")]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, ONTEM))!, acao: { tipo: "saida" }, userId: UID, agora: em(2026, 11, 25, 10, 0) });
    expect(r).toMatchObject({ estado: "recusado", necessidade: { tipo: "pedir_hora", motivo: "turno_longo", minutos: 1560 } });
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0].fim).toBe("");
    // com a hora escrita à mão já passa
    const r2 = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, ONTEM))!, acao: { tipo: "manual", inicio: "08:00", fim: "20:15" }, userId: UID, agora: em(2026, 11, 25, 10, 0) });
    expect(r2.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0].fim).toBe("20:15");
  });
});

describe("uma gravação de cada vez", () => {
  it("duas gravações lançadas ao mesmo tempo em linhas diferentes: ficam as duas", async () => {
    const ecra = await comFolha(folha("p1", [linha(ONTEM, "08:00", ""), linha(HOJE, "08:00", "18:00")]));
    // a cloud demora: sem fila, a segunda lia a folha antes de a primeira gravar e apagava-a
    h.pull = async () => { await tick(); await tick(); return "ok"; };
    h.envio = async () => { await tick(); return true; };
    const [a, b] = await Promise.all([
      gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarLinha(ecra, 0)!)!, acao: { tipo: "manual", inicio: "08:00", fim: "21:00" }, userId: UID, agora: em(2026, 11, 25, 8, 12) }),
      gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarLinha(ecra, 1)!)!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) }),
    ]);
    expect([a.estado, b.estado]).toEqual(["enviado", "enviado"]);
    // do princípio ao fim, uma e depois a outra
    expect(h.passos).toEqual(["pull", "envio", "pull", "envio"]);
    const guardado = JSON.parse(mem.get(ITEM + "p1")!);
    expect(guardado.dias.map((d: any) => [d.inicio, d.fim])).toEqual([["08:00", "21:00"], ["08:12", ""]]);
  });
});

describe("Anular", () => {
  it("repõe a linha como era, pelo mesmo caminho (pede, grava, envia)", async () => {
    const original = folha("p1", [linha(HOJE, "09:00", "20:00", { descricao: "Rodagem" })]);
    const ecra = await comFolha(original);
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12), confirmadas: ["substituir"] });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    h.passos.length = 0;

    const a = await anularRegisto({ anulacao: r.anular, userId: UID });
    expect(a.estado).toBe("enviado");
    expect(h.passos).toEqual(["pull", "envio"]);
    const guardado = JSON.parse(mem.get(ITEM + "p1")!);
    expect(guardado.dias).toEqual(original.dias);
    expect(Date.parse(guardado.updatedAt)).toBeGreaterThanOrEqual(Date.parse(r.projeto.updatedAt));
  });

  it("tira a linha que a escrita criou", async () => {
    const original = folha("p1", [linha("2026-11-23", "08:00", "19:00")]);
    const ecra = await comFolha(original);
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 7, 58) });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias).toHaveLength(2);
    const a = await anularRegisto({ anulacao: r.anular, userId: UID });
    expect(a.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias).toEqual(original.dias);
  });

  it("se a linha já não está como ficou escrita, não mexe: 'alterado'", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    // entretanto a saída foi escrita na folha
    await saveProject({ ...r.projeto, dias: [{ ...r.projeto.dias[0], fim: "19:00" }] });
    const antes = mem.get(ITEM + "p1");
    h.passos.length = 0;
    const a = await anularRegisto({ anulacao: r.anular, userId: UID });
    expect(a).toMatchObject({ estado: "alterado", motivo: "ja_nao_esta_igual" });
    expect(mem.get(ITEM + "p1")).toBe(antes);
    expect(h.passos).toEqual(["pull"]);
  });

  it("sem rede o anular fica 'local'", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    h.envio = async () => false;
    const a = await anularRegisto({ anulacao: r.anular, userId: UID });
    expect(a.estado).toBe("local");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "08:00", fim: "18:00" });
  });
});

describe("a folha escolhida e a leitura para o ecrã", () => {
  it("a escolha fica por perfil, só neste aparelho", async () => {
    expect(await lerEscolha("perfil-1")).toBeNull();
    const e = await guardarEscolha("perfil-1", "p9", em(2026, 11, 25, 9, 0));
    expect(e).toEqual({ id: "p9", em: em(2026, 11, 25, 9, 0).toISOString() });
    expect(await lerEscolha("perfil-1")).toEqual(e);
    expect(await lerEscolha("perfil-2")).toBeNull();
    expect(JSON.parse(mem.get("hoje:ultimaFolha:v1:perfil-1")!)).toEqual(e);
    mem.set("hoje:ultimaFolha:v1:perfil-1", "{lixo");
    expect(await lerEscolha("perfil-1")).toBeNull();
  });

  it("carregarHoje: só as folhas do perfil ativo, sem exemplo nem arquivadas, a última usada primeiro", async () => {
    mem.set("profiles:activeId:v1", "perfil-1");
    await comFolha(folha("antiga", [linha(HOJE, "08:00", "18:00")], { updatedAt: "2026-11-01T10:00:00.000Z" }));
    await comFolha(folha("recente", [linha(HOJE, "08:00", "18:00")], { updatedAt: "2026-11-24T10:00:00.000Z" }));
    await comFolha(folha("outro", [linha(HOJE, "08:00", "18:00")], { profileId: "perfil-2", updatedAt: "2026-11-25T07:00:00.000Z" }));
    await comFolha(folha("arq", [linha(HOJE, "08:00", "18:00")], { updatedAt: "2026-11-25T07:30:00.000Z" }));
    await archiveProject("arq");
    await comFolha(folha("ex", HORAS_EXEMPLO.map(([i, f], n) => linha(`2026-11-2${n}`, i, f)), {
      exemplo: true, projeto: { titulo: "Exemplo — Spot", filme: "Exemplo — Spot", mes: 11, ano: 2026 }, updatedAt: "2026-11-25T07:45:00.000Z",
    }));

    const agora = em(2026, 11, 25, 9, 0);
    const h1 = await carregarHoje({ agora });
    expect(h1.perfilId).toBe("perfil-1");
    expect(h1.candidatas.map((p) => p.id)).toEqual(["recente", "antiga"]);
    expect(h1.alvo).toEqual({ projetoId: "recente", foco: { data: HOJE, indice: 0, estado: "linha" }, origem: "ultima_usada" });

    // escolher a antiga em /hoje põe-na à frente
    await guardarEscolha("perfil-1", "antiga", em(2026, 11, 25, 8, 0));
    const h2 = await carregarHoje({ agora });
    expect(h2.candidatas.map((p) => p.id)).toEqual(["antiga", "recente"]);
    expect(h2.alvo?.projetoId).toBe("antiga");
    // e os parâmetros do endereço passam para o alvo
    expect((await carregarHoje({ agora, params: { projeto: "recente", dia: ONTEM } })).alvo).toEqual({
      projetoId: "recente", foco: { data: ONTEM, indice: null, estado: "falta" }, origem: "parametro",
    });
  });

  it("carregarHoje sem folhas (só a de exemplo): candidatas vazias e alvo nulo", async () => {
    mem.set("profiles:activeId:v1", "perfil-1");
    await comFolha(folha("ex", HORAS_EXEMPLO.map(([i, f], n) => linha(`2026-11-2${n}`, i, f)), {
      exemplo: true, projeto: { titulo: "Exemplo — Spot", filme: "Exemplo — Spot", mes: 11, ano: 2026 },
    }));
    const r = await carregarHoje({ agora: em(2026, 11, 25, 9, 0) });
    expect(r.candidatas).toEqual([]);
    expect(r.alvo).toBeNull();
  });

  it("atualizarFolha: sem sessão não pede nada; com sessão diz se vale a pena reler", async () => {
    expect(await atualizarFolha(null, "p1")).toBe(false);
    expect(h.passos).toEqual([]);
    expect(await atualizarFolha(UID, "p1")).toBe(true);
    h.pull = async () => "recente";
    expect(await atualizarFolha(UID, "p1")).toBe(false);
    h.pull = async () => { throw new Error("rede"); };
    expect(await atualizarFolha(UID, "p1")).toBe(false);
  });
});

/* ───────────────────────── Correções de 25/11/2026 ───────────────────────── */

describe("Saída agora com a Entrada que ninguém marcou (a hora com que a folha nasce)", () => {
  const as1947 = em(2026, 11, 25, 19, 47);

  it("linha de nascença 08:00–18:00: sem a confirmação é 'recusado' e nada muda; com ela grava a Saída e a Entrada fica 08:00", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    const antes = mem.get(ITEM + "p1");

    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "saida" }, userId: UID, agora: as1947 });
    expect(r.estado).toBe("recusado");
    if (r.estado !== "recusado") return;
    expect(r.necessidade).toEqual({ tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "entrada_por_omissao", inicio: "08:00" }] });
    expect(mem.get(ITEM + "p1")).toBe(antes); // nem um byte
    expect(h.passos).toEqual(["pull"]); // nada enviado
    expect(h.notados).toEqual([]);

    // a confirmação de OUTRA pergunta não serve
    const r2 = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "saida" }, userId: UID, agora: as1947, confirmadas: ["substituir", "saida_ja_marcada"] });
    expect(r2.estado).toBe("recusado");
    expect(mem.get(ITEM + "p1")).toBe(antes);

    const r3 = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "saida" }, userId: UID, agora: as1947, confirmadas: ["entrada_por_omissao"] });
    expect(r3.estado).toBe("enviado");
    const d = JSON.parse(mem.get(ITEM + "p1")!).dias[0];
    expect(d).toMatchObject({ inicio: "08:00", fim: "19:47", registo: { saidaEm: as1947.toISOString() } });
    expect(d.registo.entradaEm).toBeUndefined();
    expect(h.notados).toEqual([HOJE]);
  });

  it("linha aberta só com o início de nascença (08:00, sem marca): também só passa com a confirmação", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "")]));
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "saida" }, userId: UID, agora: as1947 });
    expect(r).toMatchObject({ estado: "recusado", necessidade: { tipo: "confirmar", confirmacoes: [{ tipo: "entrada_por_omissao", inicio: "08:00" }] } });
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0].fim).toBe("");
    const r2 = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "saida" }, userId: UID, agora: as1947, confirmadas: ["entrada_por_omissao"] });
    expect(r2.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "08:00", fim: "19:47" });
  });

  it("'Escrever as horas' (o acerto à mão) não passa por esta pergunta: ficam as duas horas escritas", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const r = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "manual", inicio: "07:30", fim: "19:47" }, userId: UID, agora: as1947,
    });
    expect(r.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({
      inicio: "07:30", fim: "19:47", registo: { entradaEm: as1947.toISOString(), saidaEm: as1947.toISOString() },
    });
  });

  it("com a Entrada marcada pelo registo rápido, a Saída continua a gravar com um toque", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const e = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 0) });
    if (e.estado !== "enviado") throw new Error("devia gravar");
    expect(e.linha).toMatchObject({ inicio: "08:00", fim: "" }); // às 08:00 em ponto, mas MARCADA
    const s = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(e.projeto, focarData(e.projeto, HOJE))!, acao: { tipo: "saida" }, userId: UID, agora: as1947 });
    expect(s.estado).toBe("enviado");
  });

  it("a folha lida na hora de gravar é que manda: a Entrada marcada entretanto noutro aparelho muda a linha → 'alterado', não uma Saída por cima", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    h.pull = async () => {
      await saveProject({ ...ecra, dias: [{ ...ecra.dias[0], inicio: "07:40", fim: "", registo: { entradaEm: "E" } }], updatedAt: "2026-11-25T07:41:00.000Z" } as any, { keepTimestamp: true });
      return "ok";
    };
    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "saida" }, userId: UID, agora: as1947, confirmadas: ["entrada_por_omissao"] });
    expect(r).toMatchObject({ estado: "alterado", motivo: "linha_mudou" });
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "07:40", fim: "" });
  });
});

describe("folhas marcadas como pagas", () => {
  it("carregarHoje: uma folha paga não é candidata nem alvo — nem sendo a última usada, nem com um turno aberto", async () => {
    mem.set("profiles:activeId:v1", "perfil-1");
    await comFolha(folha("aberta", [linha(HOJE, "08:00", "18:00")], { updatedAt: "2026-11-20T10:00:00.000Z" }));
    await comFolha(folha("paga", [linha(HOJE, "08:12", "", { registo: { entradaEm: "E" } })], { pago: true, updatedAt: "2026-11-25T08:13:00.000Z" }));
    const agora = em(2026, 11, 25, 9, 0);
    const r = await carregarHoje({ agora });
    expect(r.candidatas.map((p) => p.id)).toEqual(["aberta"]);
    expect(r.alvo).toEqual({ projetoId: "aberta", foco: { data: HOJE, indice: 0, estado: "linha" }, origem: "ultima_usada" });
    // pedida no endereço (?projeto=) também não
    expect((await carregarHoje({ agora, params: { projeto: "paga" } })).alvo?.projetoId).toBe("aberta");
  });

  it("carregarHoje só com folhas pagas: candidatas vazias e alvo nulo ('cria primeiro uma folha')", async () => {
    mem.set("profiles:activeId:v1", "perfil-1");
    await comFolha(folha("paga", [linha(HOJE, "08:00", "18:00")], { pago: true }));
    const r = await carregarHoje({ agora: em(2026, 11, 25, 9, 0) });
    expect(r.candidatas).toEqual([]);
    expect(r.alvo).toBeNull();
  });

  it("a folha foi marcada como paga depois de o ecrã a ler: 'alterado' (paga), nada escrito, nada enviado", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    await saveProject({ ...ecra, pago: true });
    const antes = mem.get(ITEM + "p1");
    h.passos.length = 0;
    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    expect(r).toMatchObject({ estado: "alterado", motivo: "paga" });
    expect(mem.get(ITEM + "p1")).toBe(antes);
    expect(h.passos).toEqual(["pull"]);
  });

  it("nem o 'Anular' escreve numa folha entretanto paga", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    await saveProject({ ...r.projeto, pago: true });
    const antes = mem.get(ITEM + "p1");
    const a = await anularRegisto({ anulacao: r.anular, userId: UID });
    expect(a).toMatchObject({ estado: "alterado", motivo: "paga" });
    expect(mem.get(ITEM + "p1")).toBe(antes);
  });
});

describe("Anular e o lembrete diário", () => {
  const as1947 = em(2026, 11, 25, 19, 47);

  it("a Saída calou o lembrete do dia; anulada, o lembrete é desavisado", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:12", "", { registo: { entradaEm: "E" } })]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "saida" }, userId: UID, agora: as1947 });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    expect(h.notados).toEqual([HOJE]);
    expect(h.desnotados).toEqual([]);
    const a = await anularRegisto({ anulacao: r.anular, userId: UID });
    expect(a.estado).toBe("enviado");
    expect(h.desnotados).toEqual([HOJE]);
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "08:12", fim: "" });
  });

  it("sem rede também: anulado neste aparelho ('local'), o lembrete é desavisado na mesma", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:12", "", { registo: { entradaEm: "E" } })]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "saida" }, userId: null, agora: as1947 });
    if (r.estado !== "local") throw new Error("devia gravar neste aparelho");
    const a = await anularRegisto({ anulacao: r.anular, userId: null });
    expect(a.estado).toBe("local");
    expect(h.desnotados).toEqual([HOJE]);
  });

  it("anular só uma Entrada não mexe no lembrete (a Entrada nunca o tinha calado)", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    // (revisão de 25/11: a própria Entrada, que deixa o dia aberto, desfaz o aviso que houvesse — ver mais abaixo)
    expect(h.desnotados).toEqual([HOJE]);
    h.desnotados.length = 0;
    expect((await anularRegisto({ anulacao: r.anular, userId: UID })).estado).toBe("enviado");
    expect(h.notados).toEqual([]);
    expect(h.desnotados).toEqual([]);
  });

  it("a linha criada com as duas horas (acerto à mão) e anulada: sai da folha e o lembrete é desavisado", async () => {
    const ecra = await comFolha(folha("p1", [linha("2026-11-23", "08:00", "19:00")]));
    const r = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "manual", inicio: "08:10", fim: "19:30" }, userId: UID, agora: as1947,
    });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    expect(r.criada).toBe(true);
    expect(h.notados).toEqual([HOJE]);
    expect((await anularRegisto({ anulacao: r.anular, userId: UID })).estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias).toHaveLength(1);
    expect(h.desnotados).toEqual([HOJE]);
  });

  it("a Saída confirmada numa linha de nascença, anulada: volta às horas com que a folha nasce e o lembrete é desavisado", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")]));
    const r = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "saida" }, userId: UID, agora: as1947, confirmadas: ["entrada_por_omissao"],
    });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    expect((await anularRegisto({ anulacao: r.anular, userId: UID })).estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "08:00", fim: "18:00" });
    expect(h.desnotados).toEqual([HOJE]);
  });

  it("anular um acerto por cima de horas escritas à mão: o dia volta a essas horas e continua preenchido — o lembrete fica calado", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "09:00", "20:00")]));
    const r = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "manual", inicio: "09:00", fim: "21:00" }, userId: UID, agora: as1947, confirmadas: ["substituir"],
    });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    expect(h.notados).toEqual([HOJE]);
    expect((await anularRegisto({ anulacao: r.anular, userId: UID })).estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "09:00", fim: "20:00" });
    expect(h.desnotados).toEqual([]);
  });

  it("o anular que não anulou nada ('alterado') não mexe no lembrete", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:12", "", { registo: { entradaEm: "E" } })]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "saida" }, userId: UID, agora: as1947 });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    // entretanto alguém acertou a Saída na folha
    await saveProject({ ...r.projeto, dias: [{ ...r.projeto.dias[0], fim: "20:30" }] });
    expect(await anularRegisto({ anulacao: r.anular, userId: UID })).toMatchObject({ estado: "alterado", motivo: "ja_nao_esta_igual" });
    expect(h.desnotados).toEqual([]);
  });
});

/* ───────────────────────── Revisão de 25/11/2026 ───────────────────────── */

describe("a folha só tem a linha com que nasceu, de outro dia: a gravação exige a ESCOLHA", () => {
  const as0812 = em(2026, 11, 25, 8, 12);
  // A folha foi criada ontem: nasceu com UMA linha, 24/11 08:00–18:00
  const nascida = () => comFolha(folha("p1", [linha(ONTEM, "08:00", "18:00")]));

  it("sem a pergunta respondida é 'recusado' e nada muda; só o 'sim', sem dizer qual das duas, também não chega", async () => {
    const ecra = await nascida();
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    const antes = mem.get(ITEM + "p1");

    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "entrada" }, userId: UID, agora: as0812 });
    expect(r.estado).toBe("recusado");
    if (r.estado !== "recusado") return;
    expect(r.necessidade).toEqual({
      tipo: "confirmar", criaLinha: true, confirmacoes: [{ tipo: "linha_de_nascenca", data: ONTEM, inicio: "08:00", fim: "18:00" }],
    });
    // confirmada como as outras, mas sem a escolha: não se adivinha
    const r2 = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "entrada" }, userId: UID, agora: as0812, confirmadas: ["linha_de_nascenca"] });
    expect(r2.estado).toBe("recusado");
    // a escolha sem a pergunta confirmada também não
    const r3 = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "entrada" }, userId: UID, agora: as0812, linhaDeNascenca: "usar" });
    expect(r3.estado).toBe("recusado");
    expect(mem.get(ITEM + "p1")).toBe(antes); // nem um byte
    expect(h.passos.filter((p) => p === "envio")).toEqual([]);
  });

  it("'usar esse dia': a linha de nascença passa a ser a de hoje, com a Entrada — a folha fica com um dia só", async () => {
    const ecra = await nascida();
    const r = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: as0812,
      confirmadas: ["linha_de_nascenca"], linhaDeNascenca: "usar",
    });
    expect(r.estado).toBe("enviado");
    if (r.estado !== "enviado") return;
    expect(r.criada).toBe(false);
    expect(r.indice).toBe(0);
    const guardado = JSON.parse(mem.get(ITEM + "p1")!);
    expect(guardado.dias).toHaveLength(1);
    expect(guardado.dias[0]).toEqual({ ...ecra.dias[0], data: HOJE, inicio: "08:12", fim: "", registo: { entradaEm: as0812.toISOString() } });

    // o Anular repõe a linha como nasceu, com a data dela
    const a = await anularRegisto({ anulacao: r.anular, userId: UID });
    expect(a.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias).toEqual(ecra.dias);
  });

  it("'acrescentar outro dia': cria a linha de hoje e a de nascença fica como estava", async () => {
    const ecra = await nascida();
    const r = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: as0812,
      confirmadas: ["linha_de_nascenca"], linhaDeNascenca: "acrescentar",
    });
    expect(r.estado).toBe("enviado");
    if (r.estado !== "enviado") return;
    expect(r.criada).toBe(true);
    const guardado = JSON.parse(mem.get(ITEM + "p1")!);
    expect(guardado.dias.map((d: any) => [d.data, d.inicio, d.fim])).toEqual([[ONTEM, "08:00", "18:00"], [HOJE, "08:12", ""]]);
    expect(guardado.dias[0]).toEqual(ecra.dias[0]);

    // com duas linhas a pergunta nunca mais aparece: o dia seguinte grava com um toque
    const depois = (await getProject("p1"))!;
    const amanha = em(2026, 11, 26, 8, 5);
    const r2 = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(depois, focarData(depois, "2026-11-26"))!, acao: { tipo: "entrada" }, userId: UID, agora: amanha });
    expect(r2.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias).toHaveLength(3);
  });

  it("a escolha 'usar' numa folha que entretanto ganhou outra linha já não muda a data de ninguém: cria a de hoje", async () => {
    const ecra = await nascida();
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    // entretanto, na folha, acrescentaram o dia 23
    await saveProject({ ...ecra, dias: [linha("2026-11-23", "08:00", "18:00"), ...ecra.dias] } as any);
    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "entrada" }, userId: UID, agora: as0812, confirmadas: ["linha_de_nascenca"], linhaDeNascenca: "usar" });
    expect(r.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias.map((d: any) => d.data)).toEqual(["2026-11-23", ONTEM, HOJE]);
  });
});

describe("'Saída agora' de manhã numa linha de ontem: só com a pergunta respondida", () => {
  it("Entrada ontem às 13:00, hoje às 08:00: 'recusado' sem a confirmação (nada escrito); escrever a hora passa sem ela", async () => {
    const ecra = await comFolha(folha("p1", [linha(ONTEM, "13:00", "", { registo: { entradaEm: "E" } })]));
    const ref = refDoFoco(ecra, focarData(ecra, ONTEM))!;
    const as0800 = em(2026, 11, 25, 8, 0);
    const antes = mem.get(ITEM + "p1");

    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "saida" }, userId: UID, agora: as0800 });
    expect(r.estado).toBe("recusado");
    if (r.estado !== "recusado") return;
    // 13:00 → 08:00 do dia seguinte = 11 h + 8 h = 19 h = 1140 min
    expect(r.necessidade).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "saida_de_ontem", data: ONTEM, inicio: "13:00", minutos: 1140 }],
    });
    expect(mem.get(ITEM + "p1")).toBe(antes);
    expect(h.notados).toEqual([]);

    // a outra saída da pergunta: escrever a hora a que se saiu ontem (o acerto à mão passa sem ela)
    const m = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "manual", inicio: "13:00", fim: "21:30" }, userId: UID, agora: as0800 });
    expect(m.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "13:00", fim: "21:30" });
  });

  it("confirmada, grava a hora de agora", async () => {
    const ecra = await comFolha(folha("p1", [linha(ONTEM, "19:00", "", { registo: { entradaEm: "E" } })]));
    const r = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, ONTEM))!, acao: { tipo: "saida" }, userId: UID, agora: em(2026, 11, 25, 7, 0), confirmadas: ["saida_de_ontem"],
    });
    expect(r.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ data: ONTEM, inicio: "19:00", fim: "07:00" });
  });

  it("antes das 06:00 (a noite de rodagem a acabar) continua a ser um toque", async () => {
    const ecra = await comFolha(folha("p1", [linha(ONTEM, "19:00", "", { registo: { entradaEm: "E" } })]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, ONTEM))!, acao: { tipo: "saida" }, userId: UID, agora: em(2026, 11, 25, 5, 30) });
    expect(r.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0].fim).toBe("05:30");
  });

  it("mudar à mão a Entrada marcada de ontem: só com a confirmação", async () => {
    const ecra = await comFolha(folha("p1", [linha(ONTEM, "13:00", "", { registo: { entradaEm: "E" } })]));
    const ref = refDoFoco(ecra, focarData(ecra, ONTEM))!;
    const acao = { tipo: "manual", inicio: "08:00", fim: "" } as const;
    const r = await gravarRegisto({ projetoId: "p1", ref, acao, userId: UID, agora: em(2026, 11, 25, 8, 0) });
    expect(r).toMatchObject({ estado: "recusado", necessidade: { tipo: "confirmar", confirmacoes: [{ tipo: "entrada_ja_marcada", inicio: "13:00", fim: "" }] } });
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0].inicio).toBe("13:00");
    const r2 = await gravarRegisto({ projetoId: "p1", ref, acao, userId: UID, agora: em(2026, 11, 25, 8, 0), confirmadas: ["entrada_ja_marcada"] });
    expect(r2.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0].inicio).toBe("08:00");
  });
});

describe("apagar as duas horas de um dia de publicidade", () => {
  it("'recusado' (para tirar o dia, remove-se na folha) e nada muda; apagar só a Saída grava", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:12", "19:47", { registo: { entradaEm: "E", saidaEm: "S" } })]));
    const ref = refDoFoco(ecra, focarData(ecra, HOJE))!;
    const antes = mem.get(ITEM + "p1");
    const agora = em(2026, 11, 25, 21, 0);
    const r = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "manual", inicio: "", fim: "" }, userId: UID, agora });
    expect(r).toMatchObject({ estado: "recusado", necessidade: { tipo: "impedido", motivo: "apagar_na_folha" } });
    expect(mem.get(ITEM + "p1")).toBe(antes);
    const r2 = await gravarRegisto({ projetoId: "p1", ref, acao: { tipo: "manual", inicio: "08:12", fim: "" }, userId: UID, agora });
    expect(r2.estado).toBe("enviado");
    expect(JSON.parse(mem.get(ITEM + "p1")!).dias[0]).toMatchObject({ inicio: "08:12", fim: "" });
  });
});

describe("o lembrete diário segue o que ficou escrito", () => {
  it("a Saída marcada por engano e depois apagada no acerto à mão: o dia volta a estar aberto e o lembrete é desavisado", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:12", "", { registo: { entradaEm: "E" } })]));
    const s = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "saida" }, userId: UID, agora: em(2026, 11, 25, 12, 0) });
    if (s.estado !== "enviado") throw new Error("devia gravar");
    expect(h.notados).toEqual([HOJE]); // completo: o lembrete de hoje cala-se
    expect(h.desnotados).toEqual([]);

    // mais tarde (o "Anular" já passou): apaga-se a Saída à mão
    const r = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(s.projeto, focarData(s.projeto, HOJE))!, acao: { tipo: "manual", inicio: "08:12", fim: "" }, userId: UID, agora: em(2026, 11, 25, 12, 30),
    });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    expect(r.linha).toMatchObject({ inicio: "08:12", fim: "" });
    expect(h.desnotados).toEqual([HOJE]); // aberto outra vez: o lembrete desta noite volta
    expect(h.notados).toEqual([HOJE]); // (não voltou a ser avisado)
  });

  it("o caminho contrário: aberto → completo avisa o lembrete; acertar um dia já completo continua avisado", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:12", "", { registo: { entradaEm: "E" } })]));
    const r = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "manual", inicio: "08:12", fim: "19:30" }, userId: UID, agora: em(2026, 11, 25, 20, 0),
    });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    expect(h.notados).toEqual([HOJE]);
    const r2 = await gravarRegisto({
      projetoId: "p1", ref: refDoFoco(r.projeto, focarData(r.projeto, HOJE))!, acao: { tipo: "manual", inicio: "08:00", fim: "19:30" }, userId: UID, agora: em(2026, 11, 25, 20, 5),
    });
    expect(r2.estado).toBe("enviado");
    expect(h.notados).toEqual([HOJE, HOJE]);
    expect(h.desnotados).toEqual([]);
  });

  it("o que não escreveu nada ('recusado') não mexe no lembrete", async () => {
    const ecra = await comFolha(folha("p1", [linha(HOJE, "09:00", "20:00")]));
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    expect(r.estado).toBe("recusado");
    expect(h.notados).toEqual([]);
    expect(h.desnotados).toEqual([]);
  });
});

describe("o carimbo de uma gravação nunca fica atrás do da cópia em que assenta", () => {
  it("carimboNovo: a hora de agora; com a base no futuro, a base + 1 ms (+ o acaso); uma base que não é data não conta", () => {
    const agora = new Date("2026-11-25T08:12:00.000Z");
    // (acaso a 0: o salto ao acaso fica de fora; ver o teste a seguir)
    const carimboNovo = (b: unknown, a: Date) => carimboNovoReal(b, a, () => 0);
    expect(carimboNovo("2026-11-24T18:00:00.000Z", agora)).toBe("2026-11-25T08:12:00.000Z");
    expect(carimboNovo(undefined, agora)).toBe("2026-11-25T08:12:00.000Z");
    expect(carimboNovo("", agora)).toBe("2026-11-25T08:12:00.000Z");
    expect(carimboNovo("lixo", agora)).toBe("2026-11-25T08:12:00.000Z");
    expect(carimboNovo(NaN, agora)).toBe("2026-11-25T08:12:00.000Z");
    expect(carimboNovo(Infinity, agora)).toBe("2026-11-25T08:12:00.000Z");
    // o relógio do outro aparelho anda 2 minutos adiantado
    expect(carimboNovo("2026-11-25T08:14:00.000Z", agora)).toBe("2026-11-25T08:14:00.001Z");
    // no mesmo milissegundo também tem de ser MAIS novo
    expect(carimboNovo("2026-11-25T08:12:00.000Z", agora)).toBe("2026-11-25T08:12:00.001Z");
    // o tipo antigo de models/ guarda o carimbo em número
    expect(carimboNovo(Date.parse("2026-11-25T08:14:00.000Z"), agora)).toBe("2026-11-25T08:14:00.001Z");
  });

  it("carimboNovo: dois aparelhos por cima da MESMA cópia do futuro não dão o mesmo carimbo (carimbos iguais = 'em dia' para o sync)", () => {
    const agora = new Date("2026-11-25T08:12:00.000Z");
    const base = "2026-11-25T08:14:00.000Z";
    const b = Date.parse(base);
    // o salto vai de +1 ms (acaso 0) a +1000 ms (acaso quase 1), sempre MAIOR do que a base
    expect(carimboNovoReal(base, agora, () => 0)).toBe("2026-11-25T08:14:00.001Z");
    expect(carimboNovoReal(base, agora, () => 0.5)).toBe("2026-11-25T08:14:00.501Z");
    expect(carimboNovoReal(base, agora, () => 0.9999999)).toBe("2026-11-25T08:14:01.000Z");
    // um acaso fora do intervalo não passa dos limites
    expect(carimboNovoReal(base, agora, () => 7)).toBe("2026-11-25T08:14:01.000Z");
    expect(carimboNovoReal(base, agora, () => -3)).toBe("2026-11-25T08:14:00.001Z");
    expect(carimboNovoReal(base, agora, () => NaN)).toBe("2026-11-25T08:14:00.001Z");
    // com o acaso a sério: sempre depois da base, no máximo 1 s depois, e não sempre igual
    const vistos = new Set<number>();
    for (let k = 0; k < 50; k++) {
      const t = Date.parse(carimboNovoReal(base, agora));
      expect(t).toBeGreaterThan(b);
      expect(t).toBeLessThanOrEqual(b + 1000);
      vistos.add(t);
    }
    expect(vistos.size).toBeGreaterThan(1);
    // sem base no futuro, nada de acaso: a hora de agora
    expect(carimboNovoReal("2026-11-24T18:00:00.000Z", agora, () => 0.5)).toBe("2026-11-25T08:12:00.000Z");
  });

  it("a folha veio do outro aparelho com um carimbo 2 minutos no futuro: a Entrada marcada por cima fica carimbada DEPOIS dele", async () => {
    const doFuturo = new Date(Date.now() + 120_000).toISOString();
    const ecra = await comFolha(folha("p1", [linha(HOJE, "08:00", "18:00")], { updatedAt: doFuturo }));
    let enviada: any = null;
    h.envio = async (_uid, p) => { enviada = p; return true; };
    const r = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(ecra, focarData(ecra, HOJE))!, acao: { tipo: "entrada" }, userId: UID, agora: em(2026, 11, 25, 8, 12) });
    if (r.estado !== "enviado") throw new Error("devia gravar");
    // base + 1 ms (+ até 999 ms ao acaso): mais novo do que a cópia do outro
    // aparelho, que por isso não volta a subir por cima
    const t1 = Date.parse(r.projeto.updatedAt);
    expect(t1).toBeGreaterThan(Date.parse(doFuturo));
    expect(t1).toBeLessThanOrEqual(Date.parse(doFuturo) + 1000);
    expect(enviada.updatedAt).toBe(r.projeto.updatedAt);
    expect(JSON.parse(mem.get(ITEM + "p1")!).updatedAt).toBe(r.projeto.updatedAt);
    // e a gravação seguinte continua a andar para a frente
    const r2 = await gravarRegisto({ projetoId: "p1", ref: refDoFoco(r.projeto, focarData(r.projeto, HOJE))!, acao: { tipo: "saida" }, userId: UID, agora: em(2026, 11, 25, 19, 0) });
    if (r2.estado !== "enviado") throw new Error("devia gravar");
    const t2 = Date.parse(r2.projeto.updatedAt);
    expect(t2).toBeGreaterThan(t1);
    expect(t2).toBeLessThanOrEqual(t1 + 1000);
  });

  it("o que vem da cloud (keepTimestamp) fica com o carimbo DELA, como sempre", async () => {
    const doFuturo = new Date(Date.now() + 120_000).toISOString();
    const g = await saveProject(folha("p1", [linha(HOJE, "08:00", "18:00")], { updatedAt: doFuturo }) as any, { keepTimestamp: true });
    expect(g.updatedAt).toBe(doFuturo);
  });
});
