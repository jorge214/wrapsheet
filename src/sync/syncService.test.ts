import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A regra do download de UMA folha (aplicarLinhaDaCloud), que o download
// completo e o pedido de uma folha só (pullProjectFromCloud) partilham desde
// 25/11/2026, com o armazenamento verdadeiro (AsyncStorage em memória) e uma
// cloud a fingir. A regra é a de sempre — este ficheiro fixa-a:
//   • ganha o carimbo mais novo; em caso de empate fica a cópia local;
//   • uma lápide mais nova apaga a folha local, ativa ou arquivada;
//   • o estado "arquivada" segue o que a cloud diz.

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

// A cloud: linhas por tabela, e botões para a fazer falhar ou demorar.
const nuvem = vi.hoisted(() => ({
  projects: [] as any[],
  profiles: [] as any[],
  erro: null as any,
  espera: null as Promise<unknown> | null,
  lanca: false,
  pedidos: [] as { tabela: string; filtros: Record<string, unknown> }[],
  upserts: [] as { tabela: string; linhas: any }[],
  erroUpsert: null as any,
  // Como o postgrest-js verdadeiro: um GET que falha por rede é repetido
  // sozinho (1 s + 2 s + 4 s de intervalo) antes de o erro chegar a quem
  // pediu — a não ser que o pedido vá com .retry(false).
  recuoMs: 7000,
  /** Por pedido, pela ordem: foi com as novas tentativas ligadas? */
  comRepeticao: [] as boolean[],
}));
vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: { signOut: async () => ({}) },
    from: (tabela: "projects" | "profiles") => ({
      select: () => {
        const filtros: Record<string, unknown> = {};
        let repete = true; // por omissão, como no cliente verdadeiro
        const q: any = {
          eq: (k: string, v: unknown) => { filtros[k] = v; return q; },
          limit: () => q,
          retry: (ligado: boolean) => { repete = ligado; return q; },
          then: (ok: any, ko: any) =>
            (async () => {
              nuvem.pedidos.push({ tabela, filtros });
              nuvem.comRepeticao.push(repete);
              if (nuvem.espera) await nuvem.espera;
              if (nuvem.lanca) {
                // sem rede: com as novas tentativas ligadas, o erro só chega ao fim delas
                if (repete) await new Promise((r) => setTimeout(r, nuvem.recuoMs));
                throw new Error("Network request failed");
              }
              if (nuvem.erro) return { data: null, error: nuvem.erro };
              return { data: nuvem[tabela].filter((r: any) => filtros.id == null || r.id === filtros.id), error: null };
            })().then(ok, ko),
        };
        return q;
      },
      upsert: async (linhas: any) => {
        nuvem.upserts.push({ tabela, linhas });
        return { error: nuvem.erroUpsert };
      },
    }),
  },
}));

const { archiveProject, getProject, listArchivedProjects, listProjects, saveProject } = await import("../storage/projects");
const { aplicarLinhaDaCloud, emExclusivo, fullSync, pullProjectFromCloud, syncProjectToCloud } = await import("./syncService");
const { clearLocalUserData } = await import("../storage/clearLocal");

function folha(id: string, updatedAt: string, extra: any = {}) {
  return {
    id, profileId: "perfil-1", perfil: {}, projeto: { titulo: "Folha " + id, filme: "", mes: 11, ano: 2026 },
    tabela: { salarioDia: 220, H_dia: 11, descanso_min: 11, ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 } },
    fiscal: {}, notas: "", condicoes: "", condTitulo: "", pago: false,
    dias: [{ descricao: "Filmagem", data: "2026-11-25", inicio: "08:00", fim: "18:00", refeicaoTrabalho: "00:00", jantarTrabalho: "00:00" }],
    updatedAt,
    ...extra,
  };
}
/** Uma linha da tabela `projects` como a cloud a devolve. */
const linha = (data: any, updated_at: string = data.updatedAt) => ({ id: data.id, data, updated_at });
const local = async (f: any) => { await saveProject(f, { keepTimestamp: true }); };
const tituloLocal = async (id: string) => (await getProject(id))?.projeto.titulo;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
/**
 * Com os temporizadores a fingir (vi.useFakeTimers) e o relógio PARADO: a
 * promessa responde sem precisar de temporizador nenhum? Deixa correr tudo o
 * que não depende do relógio (armazenamento, a cloud a fingir) e diz se, e com
 * quê, respondeu. É assim que se prova "não ficou à espera" sem medir tempo
 * verdadeiro — as medições (Date.now() < 500 ms) falhavam ao acaso com a
 * máquina carregada e bloqueavam o verify.
 */
async function semRelogio<T>(p: Promise<T>): Promise<{ respondeu: boolean; valor?: T }> {
  const r: { respondeu: boolean; valor?: T } = { respondeu: false };
  p.then((v) => { r.respondeu = true; r.valor = v; });
  for (let i = 0; i < 200 && !r.respondeu; i++) await vi.advanceTimersByTimeAsync(0);
  return r;
}

const T1 = "2026-11-25T08:00:00.000Z";
const T2 = "2026-11-25T09:00:00.000Z";
const T3 = "2026-11-25T10:00:00.000Z";

beforeEach(() => {
  mem.clear();
  nuvem.projects = [];
  nuvem.profiles = [];
  nuvem.erro = null;
  nuvem.espera = null;
  nuvem.lanca = false;
  nuvem.pedidos.length = 0;
  nuvem.upserts.length = 0;
  nuvem.erroUpsert = null;
  nuvem.recuoMs = 7000;
  nuvem.comRepeticao.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); });

describe("uma linha da cloud aplicada à cópia local", () => {
  it("a da cloud é mais nova: fica a da cloud, com o carimbo DELA", async () => {
    await local(folha("a", T1));
    const r = await aplicarLinhaDaCloud(linha(folha("a", T2, { projeto: { titulo: "Da cloud", filme: "", mes: 11, ano: 2026 } })));
    expect(r).toBe("aplicada");
    expect(await tituloLocal("a")).toBe("Da cloud");
    expect((await getProject("a"))!.updatedAt).toBe(T2);
  });

  it("a local é mais nova: fica a local", async () => {
    await local(folha("a", T3));
    expect(await aplicarLinhaDaCloud(linha(folha("a", T2, { projeto: { titulo: "Da cloud", filme: "", mes: 11, ano: 2026 } })))).toBe("local");
    expect(await tituloLocal("a")).toBe("Folha a");
    expect((await getProject("a"))!.updatedAt).toBe(T3);
  });

  it("carimbos iguais: fica a local (nada se regrava)", async () => {
    await local(folha("a", T2));
    const antes = mem.get("projects:item:a");
    expect(await aplicarLinhaDaCloud(linha(folha("a", T2, { notas: "outra" })))).toBe("local");
    expect(mem.get("projects:item:a")).toBe(antes);
  });

  it("conta o carimbo mais novo dos dois da linha (o do blob e o da coluna)", async () => {
    await local(folha("a", T2));
    // blob com T1 mas a coluna updated_at com T3 (formato do Postgres): é mais nova do que a local
    expect(await aplicarLinhaDaCloud(linha(folha("a", T1, { notas: "da cloud" }), "2026-11-25T10:00:00+00:00"))).toBe("aplicada");
    expect((await getProject("a"))!.notas).toBe("da cloud");
  });

  it("folha que este aparelho ainda não tem: entra", async () => {
    expect(await aplicarLinhaDaCloud(linha(folha("nova", T1)))).toBe("aplicada");
    expect((await listProjects()).map((i) => i.id)).toEqual(["nova"]);
  });

  it("lápide mais nova: apaga a folha local, ativa ou arquivada", async () => {
    await local(folha("a", T1));
    await local(folha("b", T1));
    await archiveProject("b");
    expect(await aplicarLinhaDaCloud(linha({ id: "a", deleted: true, updatedAt: T2 }))).toBe("apagada");
    expect(await aplicarLinhaDaCloud(linha({ id: "b", deleted: true, updatedAt: T2 }))).toBe("apagada");
    expect(await getProject("a")).toBeNull();
    expect(await getProject("b")).toBeNull();
    expect(await listProjects()).toEqual([]);
    expect(await listArchivedProjects()).toEqual([]);
  });

  it("lápide mais velha do que a cópia local: a folha fica", async () => {
    await local(folha("a", T3));
    expect(await aplicarLinhaDaCloud(linha({ id: "a", deleted: true, updatedAt: T2 }))).toBe("local");
    expect(await getProject("a")).not.toBeNull();
  });

  it("a cloud diz 'arquivada': a folha local passa para as arquivadas", async () => {
    await local(folha("a", T1));
    expect(await aplicarLinhaDaCloud(linha({ ...folha("a", T2), archived: true }))).toBe("aplicada");
    expect(await listProjects()).toEqual([]);
    expect((await listArchivedProjects()).map((i) => i.id)).toEqual(["a"]);
    // o blob gravado não leva as chaves da cloud
    expect("archived" in JSON.parse(mem.get("projects:archived:item:a")!)).toBe(false);
  });

  it("a cloud diz 'ativa' e a local está arquivada: volta às ativas", async () => {
    await local(folha("a", T1));
    await archiveProject("a");
    expect(await aplicarLinhaDaCloud(linha({ ...folha("a", T2), archived: false }))).toBe("aplicada");
    expect((await listProjects()).map((i) => i.id)).toEqual(["a"]);
    expect(await listArchivedProjects()).toEqual([]);
  });

  it("linha sem folha dentro: ignorada", async () => {
    expect(await aplicarLinhaDaCloud({ data: null, updated_at: T1 })).toBe("invalida");
    expect(await aplicarLinhaDaCloud({ data: { titulo: "sem id" }, updated_at: T1 })).toBe("invalida");
    expect(await listProjects()).toEqual([]);
  });
});

describe("a sincronização completa continua a usar a mesma regra", () => {
  it("descarrega as mais novas, mantém as locais mais novas e envia-as", async () => {
    await local(folha("velha-aqui", T1));
    await local(folha("nova-aqui", T3));
    nuvem.projects = [
      linha(folha("velha-aqui", T2, { notas: "da cloud" })),
      linha(folha("nova-aqui", T2, { notas: "da cloud" })),
      linha(folha("so-na-cloud", T1)),
      linha({ id: "lixo-sem-data" }), // linha estragada não trava as outras
    ];
    nuvem.projects[3].data = null;
    await fullSync("conta-1");
    expect((await getProject("velha-aqui"))!.notas).toBe("da cloud");
    expect((await getProject("nova-aqui"))!.notas).toBe("");
    expect(await getProject("so-na-cloud")).not.toBeNull();
    // só a local mais nova subiu
    const enviadas = nuvem.upserts.filter((u) => u.tabela === "projects").flatMap((u) => u.linhas).map((l: any) => l.id);
    expect(enviadas).toEqual(["nova-aqui"]);
  });
});

describe("pedir UMA folha à cloud", () => {
  it("traz a cópia mais nova e pede só essa folha", async () => {
    await local(folha("p-ok", T1));
    nuvem.projects = [linha(folha("p-ok", T2, { notas: "do outro aparelho" })), linha(folha("outra", T3))];
    expect(await pullProjectFromCloud("conta-1", "p-ok")).toBe("ok");
    expect((await getProject("p-ok"))!.notas).toBe("do outro aparelho");
    expect(nuvem.pedidos).toEqual([{ tabela: "projects", filtros: { user_id: "conta-1", id: "p-ok" } }]);
    expect(await getProject("outra")).toBeNull(); // as outras folhas não são da conta deste pedido
  });

  it("a local é mais nova, ou a folha ainda não está na cloud: 'ok' e nada muda", async () => {
    await local(folha("p-local", T3));
    nuvem.projects = [linha(folha("p-local", T2, { notas: "velha" }))];
    expect(await pullProjectFromCloud("conta-1", "p-local")).toBe("ok");
    expect((await getProject("p-local"))!.notas).toBe("");
    await local(folha("p-nunca-enviada", T1));
    expect(await pullProjectFromCloud("conta-1", "p-nunca-enviada")).toBe("ok");
    expect(await getProject("p-nunca-enviada")).not.toBeNull();
  });

  it("confrontada há pouco: 'recente', sem novo pedido", async () => {
    await local(folha("p-rec", T1));
    nuvem.projects = [linha(folha("p-rec", T1))];
    expect(await pullProjectFromCloud("conta-1", "p-rec", { seMaisVelhaQueMs: 30_000 })).toBe("ok"); // a primeira vez pergunta
    expect(nuvem.pedidos).toHaveLength(1);
    expect(await pullProjectFromCloud("conta-1", "p-rec", { seMaisVelhaQueMs: 30_000 })).toBe("recente");
    expect(nuvem.pedidos).toHaveLength(1);
    // sem limite de idade pergunta sempre
    expect(await pullProjectFromCloud("conta-1", "p-rec")).toBe("ok");
    expect(nuvem.pedidos).toHaveLength(2);
  });

  it("a sincronização completa também conta como confronto", async () => {
    await local(folha("p-full", T1));
    nuvem.projects = [linha(folha("p-full", T1))];
    await fullSync("conta-1");
    nuvem.pedidos.length = 0;
    expect(await pullProjectFromCloud("conta-1", "p-full", { seMaisVelhaQueMs: 30_000 })).toBe("recente");
    expect(nuvem.pedidos).toEqual([]);
  });

  it("erro do servidor ou sem rede: 'falhou', a cópia local fica, e volta a perguntar na vez seguinte", async () => {
    await local(folha("p-err", T1));
    nuvem.projects = [linha(folha("p-err", T2, { notas: "nova" }))];
    nuvem.erro = { message: "JWT expired" };
    expect(await pullProjectFromCloud("conta-1", "p-err", { seMaisVelhaQueMs: 30_000 })).toBe("falhou");
    nuvem.erro = null;
    nuvem.lanca = true;
    expect(await pullProjectFromCloud("conta-1", "p-err", { seMaisVelhaQueMs: 30_000 })).toBe("falhou");
    expect((await getProject("p-err"))!.notas).toBe("");
    nuvem.lanca = false;
    expect(await pullProjectFromCloud("conta-1", "p-err", { seMaisVelhaQueMs: 30_000 })).toBe("ok");
    expect((await getProject("p-err"))!.notas).toBe("nova");
  });

  it("passou o prazo: 'falhou' — e a resposta que chega depois NÃO é aplicada", async () => {
    await local(folha("p-lento", T1));
    nuvem.projects = [linha(folha("p-lento", T2, { notas: "chegou tarde" }))];
    let soltar: () => void = () => {};
    nuvem.espera = new Promise<void>((r) => { soltar = r; });
    // (a resposta só é solta mais abaixo: se isto responde, foi o prazo que cortou a espera)
    expect(await pullProjectFromCloud("conta-1", "p-lento", { timeoutMs: 20 })).toBe("falhou");
    // entretanto escreveu-se na folha; a resposta atrasada chega agora
    await saveProject({ ...(await getProject("p-lento"))!, notas: "marcado aqui" });
    soltar();
    await espera(20);
    expect((await getProject("p-lento"))!.notas).toBe("marcado aqui");
  });
});

// Com a rede má, cada toque do registo rápido esperava o prazo inteiro antes de
// gravar no aparelho. Quem ESCREVE pede para não insistir num pedido que
// acabou de falhar (seNaoFalhouHaMenosDeMs); o ecrã, ao abrir, tenta sempre.
describe("um pedido da folha que falhou fica lembrado", () => {
  const daEscrita = { timeoutMs: 1200, seMaisVelhaQueMs: 30_000, seNaoFalhouHaMenosDeMs: 30_000 };
  const doEcra = { timeoutMs: 3000, seMaisVelhaQueMs: 30_000 };

  it("o toque seguinte não volta a pedir; o ecrã volta — e, correndo bem, a falha esquece-se", async () => {
    await local(folha("p-falha", T1));
    nuvem.projects = [linha(folha("p-falha", T2, { notas: "nova" }))];
    nuvem.lanca = true; // sem rede
    expect(await pullProjectFromCloud("conta-1", "p-falha", daEscrita)).toBe("falhou");
    expect(nuvem.pedidos).toHaveLength(1);

    // o toque seguinte: nem pergunta (mesmo que a rede tenha voltado entretanto)
    nuvem.lanca = false;
    expect(await pullProjectFromCloud("conta-1", "p-falha", daEscrita)).toBe("falhou");
    expect(await pullProjectFromCloud("conta-1", "p-falha", daEscrita)).toBe("falhou");
    expect(nuvem.pedidos).toHaveLength(1);
    expect((await getProject("p-falha"))!.notas).toBe("");
    // outra folha não tem nada a ver com isso
    await local(folha("p-outra", T1));
    expect(await pullProjectFromCloud("conta-1", "p-outra", daEscrita)).toBe("ok");
    expect(nuvem.pedidos).toHaveLength(2);

    // o ecrã (ao abrir, ao voltar, ao mudar de folha) pede na mesma
    expect(await pullProjectFromCloud("conta-1", "p-falha", doEcra)).toBe("ok");
    expect(nuvem.pedidos).toHaveLength(3);
    expect((await getProject("p-falha"))!.notas).toBe("nova");
    // correu bem: a folha está confrontada e a falha esquecida
    expect(await pullProjectFromCloud("conta-1", "p-falha", daEscrita)).toBe("recente");
    expect(await pullProjectFromCloud("conta-1", "p-falha", { seNaoFalhouHaMenosDeMs: 30_000 })).toBe("ok");
    expect(nuvem.pedidos).toHaveLength(4);
  });

  it("um erro do servidor e um pedido que passou do prazo também ficam lembrados", async () => {
    await local(folha("p-erro", T1));
    nuvem.erro = { message: "JWT expired" };
    expect(await pullProjectFromCloud("conta-1", "p-erro", daEscrita)).toBe("falhou");
    nuvem.erro = null;
    expect(await pullProjectFromCloud("conta-1", "p-erro", daEscrita)).toBe("falhou");
    expect(nuvem.pedidos).toHaveLength(1);

    await local(folha("p-prazo", T1));
    let soltar: () => void = () => {};
    nuvem.espera = new Promise<void>((r) => { soltar = r; });
    expect(await pullProjectFromCloud("conta-1", "p-prazo", { ...daEscrita, timeoutMs: 10 })).toBe("falhou");
    nuvem.espera = null;
    expect(await pullProjectFromCloud("conta-1", "p-prazo", { ...daEscrita, timeoutMs: 10 })).toBe("falhou");
    expect(nuvem.pedidos).toHaveLength(2); // um por folha
    soltar();
  });

  it("passados os 30 s, a escrita volta a pedir", async () => {
    await local(folha("p-pausa", T1));
    nuvem.projects = [linha(folha("p-pausa", T2, { notas: "nova" }))];
    // só o relógio (Date) a fingir: os temporizadores continuam verdadeiros
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-25T08:00:00.000Z"));
    nuvem.lanca = true;
    expect(await pullProjectFromCloud("conta-1", "p-pausa", daEscrita)).toBe("falhou");
    nuvem.lanca = false;
    vi.setSystemTime(new Date("2026-11-25T08:00:29.999Z"));
    expect(await pullProjectFromCloud("conta-1", "p-pausa", daEscrita)).toBe("falhou");
    expect(nuvem.pedidos).toHaveLength(1);
    vi.setSystemTime(new Date("2026-11-25T08:00:30.000Z"));
    expect(await pullProjectFromCloud("conta-1", "p-pausa", daEscrita)).toBe("ok");
    expect(nuvem.pedidos).toHaveLength(2);
    expect((await getProject("p-pausa"))!.notas).toBe("nova");
  });

  it("a sincronização completa que confronta a folha também apaga a falha", async () => {
    await local(folha("p-sinc", T1));
    nuvem.projects = [linha(folha("p-sinc", T1))];
    nuvem.lanca = true;
    expect(await pullProjectFromCloud("conta-1", "p-sinc", daEscrita)).toBe("falhou");
    nuvem.lanca = false;
    await fullSync("conta-1");
    nuvem.pedidos.length = 0;
    // (sem limite de idade, para se ver a memória da falha e não o "recente")
    expect(await pullProjectFromCloud("conta-1", "p-sinc", { seNaoFalhouHaMenosDeMs: 30_000 })).toBe("ok");
    expect(nuvem.pedidos).toHaveLength(1);
  });
});

describe("enviar uma folha", () => {
  it("diz se chegou: true com sucesso, false com erro — e nunca lança", async () => {
    await local(folha("e1", T1));
    const p = (await getProject("e1"))!;
    expect(await syncProjectToCloud("conta-1", p)).toBe(true);
    expect(nuvem.upserts).toHaveLength(1);
    expect(nuvem.upserts[0].linhas).toMatchObject({ id: "e1", user_id: "conta-1", updated_at: T1, data: { id: "e1", archived: false } });
    nuvem.erroUpsert = { message: "permission denied" };
    expect(await syncProjectToCloud("conta-1", p)).toBe(false);
  });

  it("uma folha arquivada vai com archived: true", async () => {
    await local(folha("e2", T1));
    await archiveProject("e2");
    expect(await syncProjectToCloud("conta-1", (await getProject("e2"))!)).toBe(true);
    expect(nuvem.upserts[0].linhas.data.archived).toBe(true);
  });
});

describe("uma secção de cada vez", () => {
  it("emExclusivo corre as funções pela ordem de chegada, sem as cruzar, e uma que falha não trava a seguinte", async () => {
    const passos: string[] = [];
    const a = emExclusivo(async () => { passos.push("a1"); await espera(15); passos.push("a2"); return "A"; });
    const b = emExclusivo(async () => { passos.push("b1"); throw new Error("falhou"); });
    const c = emExclusivo(async () => { passos.push("c1"); return "C"; });
    expect(await a).toBe("A");
    await expect(b).rejects.toThrow("falhou");
    expect(await c).toBe("C");
    expect(passos).toEqual(["a1", "a2", "b1", "c1"]);
  });
});

describe("sem rede, pedir UMA folha falha LOGO (não ao fim das novas tentativas nem do prazo)", () => {
  it("o pedido de uma folha vai com as novas tentativas desligadas: 'falhou' de imediato", async () => {
    await local(folha("p-off", T1));
    nuvem.projects = [linha(folha("p-off", T2, { notas: "nova" }))];
    nuvem.lanca = true; // sem rede
    // Com o relógio PARADO (temporizadores a fingir, que só andam quando o
    // teste manda): se o pedido ficasse nas novas tentativas (7 s) ou à espera
    // do prazo (3 s), não respondia nunca. Responde sem o relógio andar um
    // milissegundo — e sem medir tempo verdadeiro, que com a máquina carregada
    // falhava ao acaso.
    vi.useFakeTimers();
    const r = await semRelogio(pullProjectFromCloud("conta-1", "p-off", { timeoutMs: 3000, seMaisVelhaQueMs: 30_000 }));
    vi.useRealTimers();
    expect(r).toEqual({ respondeu: true, valor: "falhou" });
    expect(nuvem.comRepeticao).toEqual([false]);
    // a cópia local fica como estava, e a vez seguinte volta a perguntar
    expect((await getProject("p-off"))!.notas).toBe("");
    nuvem.lanca = false;
    expect(await pullProjectFromCloud("conta-1", "p-off", { seMaisVelhaQueMs: 30_000 })).toBe("ok");
    expect((await getProject("p-off"))!.notas).toBe("nova");
  });

  it("rede LENTA continua a ter o prazo: a resposta que demora mais do que ele é 'falhou'", async () => {
    await local(folha("p-lenta", T1));
    nuvem.projects = [linha(folha("p-lenta", T2))];
    // a resposta só chega quando o teste a soltar (depois do prazo)
    let soltar: () => void = () => {};
    nuvem.espera = new Promise<void>((r) => { soltar = r; });
    vi.useFakeTimers();
    let resposta: string | null = null;
    const pedido = pullProjectFromCloud("conta-1", "p-lenta", { timeoutMs: 30 }).then((x) => { resposta = x; });
    // dentro do prazo espera pela resposta…
    await vi.advanceTimersByTimeAsync(29);
    expect(resposta).toBeNull();
    // …e ao fim dele deixa de esperar, com a resposta ainda por chegar
    await vi.advanceTimersByTimeAsync(1);
    await pedido;
    expect(resposta).toBe("falhou");
    vi.useRealTimers();
    soltar();
    await nuvem.espera;
  });

  it("só esse pedido: a sincronização completa continua com as novas tentativas do cliente", async () => {
    await local(folha("p-sync", T1));
    nuvem.projects = [linha(folha("p-sync", T1))];
    await fullSync("conta-1");
    expect(nuvem.comRepeticao.length).toBeGreaterThan(0);
    expect(nuvem.comRepeticao.every((r) => r === true)).toBe(true);
  });

  it("o postgrest-js instalado: com .retry(false) um fetch que falha é pedido UMA vez e o erro chega logo; sem ele fica à espera para repetir", async () => {
    // O cliente verdadeiro (o que o supabase-js usa por baixo), com um fetch sem rede
    const { PostgrestClient } = await import("@supabase/postgrest-js");
    let chamadas = 0;
    const semRede = async (_url: unknown, init?: { signal?: AbortSignal | null }) => {
      chamadas++;
      if (init?.signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
      throw new TypeError("Network request failed");
    };
    const cliente = new PostgrestClient("http://localhost/rest/v1", { fetch: semRede as any });
    const pedir = () => cliente.from("projects").select("data, updated_at").eq("user_id", "u").eq("id", "p").limit(1);

    // com o relógio parado: responde sem esperar por intervalo nenhum
    vi.useFakeTimers();
    const logo = await semRelogio(Promise.resolve(pedir().retry(false)));
    vi.useRealTimers();
    expect(logo.respondeu).toBe(true);
    const r = logo.valor!;
    expect(chamadas).toBe(1);
    expect(r.data).toBeNull();
    expect(r.error).toBeTruthy();

    // por omissão: ao fim de 250 ms ainda não respondeu (está no 1.º intervalo, de 1 s)
    chamadas = 0;
    const corta = new AbortController();
    let respondeu = false;
    const lento = pedir().abortSignal(corta.signal).then((x) => { respondeu = true; return x; });
    await espera(250);
    expect(respondeu).toBe(false);
    expect(chamadas).toBe(1);
    corta.abort();
    expect((await lento).error).toBeTruthy();
  });
});

describe("a sincronização diz se mudou alguma coisa (os ecrãs abertos voltam a ler)", () => {
  it("aparelho novo: trouxe folhas", async () => {
    nuvem.projects = [linha(folha("so-na-cloud", T1))];
    expect(await fullSync("conta-1")).toBe(true);
  });
  it("tudo em dia: não mudou nada", async () => {
    await local(folha("em-dia", T1));
    nuvem.projects = [linha(folha("em-dia", T1))];
    expect(await fullSync("conta-1")).toBe(false);
  });
  it("uma folha apagada noutro aparelho também conta", async () => {
    await local(folha("apagada", T1));
    nuvem.projects = [linha({ id: "apagada", deleted: true, updatedAt: T2 })];
    expect(await fullSync("conta-1")).toBe(true);
  });
  it("só um perfil novo também conta", async () => {
    nuvem.profiles = [linha({ id: "perfil-1", nome: "Ana", updatedAt: T1 })];
    expect(await fullSync("conta-1")).toBe(true);
  });
  it("sem rede: não mudou nada, e não rebenta", async () => {
    nuvem.erro = { message: "Failed to fetch" };
    expect(await fullSync("conta-1")).toBe(false);
  });
});

describe("sair da conta a meio de um download", () => {
  it("o que chega depois já não se escreve no aparelho limpo", async () => {
    await local(folha("minha", T1));
    let solta!: () => void;
    nuvem.espera = new Promise<void>((r) => { solta = r; });
    nuvem.projects = [linha(folha("minha", T2)), linha(folha("outra-minha", T2))];
    nuvem.profiles = [linha({ id: "perfil-1", nome: "Ana", updatedAt: T1 })];
    const corrida = fullSync("conta-1");
    await espera(5);
    await clearLocalUserData();
    solta();
    expect(await corrida).toBe(false);
    expect([...mem.keys()].filter((k) => /^(projects|profiles):/.test(k))).toEqual([]);
  });
  it("e o pedido de uma folha só também não", async () => {
    let solta!: () => void;
    nuvem.espera = new Promise<void>((r) => { solta = r; });
    nuvem.projects = [linha(folha("so-uma", T2))];
    const pedido = pullProjectFromCloud("conta-1", "so-uma");
    await espera(5);
    await clearLocalUserData();
    solta();
    await pedido;
    expect(await getProject("so-uma")).toBeNull();
  });
  it("a seguir, quem volta a entrar recebe tudo", async () => {
    await clearLocalUserData();
    nuvem.projects = [linha(folha("minha", T1))];
    expect(await fullSync("conta-1")).toBe(true);
    expect(await getProject("minha")).not.toBeNull();
  });
});
