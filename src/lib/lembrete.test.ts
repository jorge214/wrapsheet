// Lembrete diário: o que lib/lembrete.ts faz com as notificações do sistema
// (o expo-notifications vai simulado). As datas em si estão provadas em
// lembreteDatas.test.ts; aqui prova-se o resto: só se pede a permissão quando
// se liga, só se mexe nas notificações do lembrete, o dia de hoje editado cala
// o lembrete de hoje, sem permissão não fica nada agendado.
process.env.TZ = "Europe/Lisbon";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mem = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: async (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: async (k: string) => {
      mem.delete(k);
    },
  },
}));
vi.mock("react-native", () => ({ Platform: { OS: "ios" }, Linking: { openSettings: async () => {} } }));
vi.mock("../i18n/i18n", () => ({
  default: { language: "pt", t: (_k: string, o?: { defaultValue?: string }) => o?.defaultValue ?? _k },
}));

// O sistema de notificações, a fingir
const agendadas = new Map<string, any>();
let perm = { granted: false, canAskAgain: true };
let respostaAoPedido = { granted: true, canAskAgain: true };
const pedidos: unknown[] = [];
let handler: any = null;
const erros: unknown[] = [];
vi.mock("@sentry/react-native", () => ({ captureException: (e: unknown) => erros.push(e) }));
vi.mock("expo-notifications", () => ({
  setNotificationHandler: (h: any) => {
    handler = h;
  },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  AndroidImportance: { DEFAULT: 5 },
  SchedulableTriggerInputTypes: { DATE: "date", TIME_INTERVAL: "timeInterval" },
  DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
  getPermissionsAsync: async () => ({ ...perm }),
  requestPermissionsAsync: async (o: unknown) => {
    pedidos.push(o);
    perm = { ...respostaAoPedido };
    return { ...perm };
  },
  setNotificationChannelAsync: async () => null,
  getAllScheduledNotificationsAsync: async () => [...agendadas.values()],
  cancelScheduledNotificationAsync: async (id: string) => {
    agendadas.delete(id);
  },
  scheduleNotificationAsync: async (r: any) => {
    agendadas.set(r.identifier, r);
    return r.identifier;
  },
  getLastNotificationResponseAsync: async () => null,
  clearLastNotificationResponseAsync: async () => {},
  addNotificationResponseReceivedListener: () => ({ remove: () => {} }),
}));

const L = await import("./lembrete");

const ids = () => [...agendadas.keys()].sort();
const nossas = () => ids().filter((i) => i.startsWith("lembrete-diario:"));

beforeEach(() => {
  mem.clear();
  agendadas.clear();
  pedidos.length = 0;
  erros.length = 0;
  perm = { granted: false, canAskAgain: true };
  respostaAoPedido = { granted: true, canAskAgain: true };
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 19, 15, 0)); // quinta 19/11/2026, 15:00 em Lisboa
});
afterEach(() => {
  vi.useRealTimers();
});

describe("ligar e desligar", () => {
  it("abrir a app sem o lembrete ligado não pede permissão nem agenda nada", async () => {
    await L.reagendarLembrete();
    expect(pedidos).toHaveLength(0);
    expect(ids()).toEqual([]);
  });

  it("ligar pede a permissão e agenda 14 dias às 20:00", async () => {
    expect(await L.ligarLembrete()).toBe("sim");
    expect(pedidos).toHaveLength(1);
    const n = nossas();
    expect(n).toHaveLength(14);
    expect(n[0].startsWith("lembrete-diario:2026-11-19T20:00|pt@")).toBe(true);
    const primeira = agendadas.get(n[0]);
    expect(primeira.trigger.type).toBe("date");
    expect(primeira.trigger.channelId).toBe("lembretes");
    expect((primeira.trigger.date as Date).getHours()).toBe(20);
    expect(primeira.content.data).toEqual({ lembrete: true, dia: "2026-11-19" });
    expect(await L.lerLembrete()).toEqual({ ativo: true, hora: "20:00" });
  });

  it("permissão recusada: não liga, não agenda, e diz porquê", async () => {
    respostaAoPedido = { granted: false, canAskAgain: false };
    expect(await L.ligarLembrete()).toBe("bloqueada");
    expect(nossas()).toEqual([]);
    expect((await L.lerLembrete()).ativo).toBe(false);
  });

  it("já bloqueada no sistema: nem volta a pedir", async () => {
    perm = { granted: false, canAskAgain: false };
    expect(await L.ligarLembrete()).toBe("bloqueada");
    expect(pedidos).toHaveLength(0);
  });

  it("desligar cancela as do lembrete e deixa as outras", async () => {
    agendadas.set("outra-app-coisa", { identifier: "outra-app-coisa" });
    await L.ligarLembrete();
    expect(nossas()).toHaveLength(14);
    await L.desligarLembrete();
    expect(ids()).toEqual(["outra-app-coisa"]);
    expect((await L.lerLembrete()).ativo).toBe(false);
  });

  it("voltar à app com tudo certo não refaz nada", async () => {
    await L.ligarLembrete();
    const antes = nossas();
    const espiao = vi.fn();
    const orig = agendadas.set.bind(agendadas);
    agendadas.set = ((k: string, v: any) => {
      espiao(k);
      return orig(k, v);
    }) as any;
    await L.reagendarLembrete();
    agendadas.set = orig as any;
    expect(espiao).not.toHaveBeenCalled();
    expect(nossas()).toEqual(antes);
  });

  it("permissão tirada nas definições do sistema: as nossas saem, o interruptor fica", async () => {
    await L.ligarLembrete();
    perm = { granted: false, canAskAgain: false };
    await L.reagendarLembrete();
    expect(nossas()).toEqual([]);
    expect((await L.lerLembrete()).ativo).toBe(true);
  });
});

describe("hora", () => {
  it("mudar a hora refaz todas (com atraso, para os toques seguidos no − / +)", async () => {
    await L.ligarLembrete();
    await L.mudarHoraLembrete("21:30");
    await L.mudarHoraLembrete("22:00");
    await vi.advanceTimersByTimeAsync(800);
    await L.reagendarLembrete(); // espera pela fila
    const n = nossas();
    expect(n).toHaveLength(14);
    expect(n.every((i) => i.includes("T22:00|"))).toBe(true);
  });
});

describe("dia preenchido", () => {
  it("editar a linha de HOJE tira o lembrete de hoje (e só esse)", async () => {
    await L.ligarLembrete();
    expect(nossas()[0]).toContain("2026-11-19T");
    L.notarDiaEditado("2026-11-19");
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    const n = nossas();
    expect(n).toHaveLength(13);
    expect(n[0]).toContain("2026-11-20T");
  });

  it("editar outro dia não cala nada", async () => {
    await L.ligarLembrete();
    L.notarDiaEditado("2026-11-18");
    L.notarDiaEditado("2026-11-20");
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    expect(nossas()).toHaveLength(14);
  });

  it("preenchido com o lembrete desligado: ao ligar já salta hoje", async () => {
    vi.setSystemTime(new Date(2026, 10, 20, 10, 0)); // outro dia (o aviso é um por dia)
    L.notarDiaEditado("2026-11-20");
    await vi.advanceTimersByTimeAsync(50);
    await L.ligarLembrete();
    expect(nossas()[0]).toContain("2026-11-21T");
  });
});

describe("lembrete de madrugada", () => {
  it("às 00:30: preencher ONTEM às 00:10 cala o lembrete de daí a 20 minutos", async () => {
    vi.setSystemTime(new Date(2026, 10, 25, 0, 10)); // 25/11 00:10 (datas que nenhum outro teste nota)
    await L.ligarLembrete("00:30");
    expect(nossas()[0]).toContain("2026-11-25T00:30");
    L.notarDiaEditado("2026-11-24");
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    const n = nossas();
    expect(n).toHaveLength(13);
    expect(n[0]).toContain("2026-11-26T00:30");
  });
});

describe("sessão", () => {
  afterEach(() => L.definirSessao(true));

  it("sem sessão fica em pausa: nada agendado, a escolha guardada; volta com a sessão", async () => {
    agendadas.set("outra-app-coisa", { identifier: "outra-app-coisa" });
    await L.ligarLembrete();
    expect(nossas()).toHaveLength(14);
    L.definirSessao(false);
    await L.reagendarLembrete();
    expect(ids()).toEqual(["outra-app-coisa"]);
    expect(await L.lerLembrete()).toEqual({ ativo: true, hora: "20:00" });
    L.definirSessao(true);
    await L.reagendarLembrete();
    expect(nossas()).toHaveLength(14);
  });

  it("em pausa, voltar à app não estende a janela", async () => {
    await L.ligarLembrete();
    L.definirSessao(false);
    await L.reagendarLembrete();
    vi.setSystemTime(new Date(2026, 10, 22, 9, 0));
    await L.reagendarLembrete();
    expect(nossas()).toEqual([]);
  });
});

describe("sugestão", () => {
  it("ligar e desligar nas Definições conta como resposta: a sugestão já não aparece", async () => {
    await L.ligarLembrete();
    await L.desligarLembrete();
    expect(await L.deveSugerirLembrete()).toBe(false);
  });

  it("aparece uma vez por aparelho", async () => {
    expect(await L.deveSugerirLembrete()).toBe(true);
    await L.marcarSugestaoMostrada();
    expect(await L.deveSugerirLembrete()).toBe(false);
  });

  it("não aparece com o lembrete já ligado nem com as notificações bloqueadas", async () => {
    await L.ligarLembrete();
    expect(await L.deveSugerirLembrete()).toBe(false);
    mem.clear();
    perm = { granted: false, canAskAgain: false };
    expect(await L.deveSugerirLembrete()).toBe(false);
  });
});

describe("toque na notificação", () => {
  const resp = (data: any, action = "expo.modules.notifications.actions.DEFAULT") =>
    ({ actionIdentifier: action, notification: { request: { identifier: "x", content: { data } } } }) as any;

  it("só conta o toque no corpo de um lembrete nosso", () => {
    expect(L.eToqueNoLembrete(resp({ lembrete: true }))).toBe(true);
    expect(L.eToqueNoLembrete(resp({}))).toBe(false);
    expect(L.eToqueNoLembrete(resp({ lembrete: true }, "outra-acao"))).toBe(false);
    expect(L.eToqueNoLembrete(null)).toBe(false);
  });
});

describe("com a app aberta, o próximo e o teste", () => {
  const notif = (data: unknown) => ({ request: { content: { data } } });

  it("o lembrete aparece também com a app ABERTA; notificações alheias não", async () => {
    expect(handler).not.toBeNull();
    expect(await handler.handleNotification(notif({ lembrete: true }))).toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
    const alheia = await handler.handleNotification(notif({}));
    expect(alheia.shouldShowBanner).toBe(false);
  });

  it("próximo lembrete: hoje às 20:00 (são 15:00); sem lembrete, nenhum", async () => {
    expect(await L.proximoLembrete()).toBeNull();
    await L.ligarLembrete();
    expect((await L.proximoLembrete())?.getTime()).toBe(new Date(2026, 10, 19, 20, 0).getTime());
  });

  it("experimentar: uma notificação daqui a 5 s, fora do prefixo do lembrete (o reagendar não lhe toca)", async () => {
    expect(await L.enviarTeste()).toBe("sim");
    const teste = ids().filter((i) => i.startsWith("lembrete-teste:"));
    expect(teste).toHaveLength(1);
    const n = agendadas.get(teste[0]);
    expect(n.trigger).toEqual({ type: "timeInterval", seconds: 5, channelId: "lembretes" });
    expect(n.content.data).toEqual({ lembrete: true });
    await L.reagendarLembrete(); // lembrete desligado: cancela os NOSSOS, não o de teste
    expect(ids().filter((i) => i.startsWith("lembrete-teste:"))).toHaveLength(1);
  });

  it("experimentar sem permissão possível não agenda nada", async () => {
    perm = { granted: false, canAskAgain: false };
    expect(await L.enviarTeste()).toBe("bloqueada");
    expect(ids()).toEqual([]);
  });

  it("um erro ao agendar não fica em silêncio: vai para o Sentry", async () => {
    const original = (await import("expo-notifications")).scheduleNotificationAsync;
    const mod: any = await import("expo-notifications");
    const espia = vi.spyOn(mod, "scheduleNotificationAsync").mockRejectedValue(new Error("falhou"));
    await L.ligarLembrete();
    expect(erros.length).toBeGreaterThan(0);
    espia.mockRestore();
    expect(mod.scheduleNotificationAsync).toBe(original);
  });
});

describe("o próximo lido logo a seguir a mudar a hora", () => {
  it("espera o reagendar atrasado: mostra a hora NOVA, não a antiga", async () => {
    await L.ligarLembrete(); // 20:00; são 15:00 de 19/11
    await L.mudarHoraLembrete("18:30"); // o reagendar ficou para daqui a 700 ms
    expect((await L.proximoLembrete())?.getTime()).toBe(new Date(2026, 10, 19, 18, 30).getTime());
  });
});
