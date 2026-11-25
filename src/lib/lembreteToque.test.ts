// Lembrete diário → registo rápido (25/11/2026): o toque na notificação abre
// /hoje no dia de TRABALHO a que o lembrete diz respeito. Aqui prova-se:
//   • o que vai dentro da notificação (o dia de trabalho, de madrugada a véspera);
//   • que as notificações de madrugada JÁ agendadas (sem a véspera lá dentro)
//     são refeitas uma vez, sem duplicados, e as outras ficam como estavam;
//   • que o toque entrega o conteúdo a quem ouve, uma vez por notificação;
//   • que a versão web (vazia) tem as mesmas exportações.
// Os casos são feitos à mão, em hora de LISBOA (novembro: UTC+0).
process.env.TZ = "Europe/Lisbon";

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dadosDoLembrete,
  diaDoToque,
  diferencas,
  eDoLembrete,
  etiquetaDoLembrete,
  instanteDoId,
  lembretesAgendar,
  proximoDosIds,
  type Agendamento,
} from "./lembreteDatas";
import { rotaHoje } from "../ui/rotaHoje";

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
vi.mock("@sentry/react-native", () => ({ captureException: () => {} }));

// O sistema de notificações, a fingir — com o registo do que se cancelou e do
// que se agendou, e com os toques (o que abriu a app a frio e os que chegam
// com ela aberta).
const agendadas = new Map<string, any>();
const canceladas: string[] = [];
const novas: string[] = [];
let perm = { granted: true, canAskAgain: true };
let ultimaResposta: any = null;
let limpezas = 0;
const ouvintes = new Set<(r: any) => void>();
vi.mock("expo-notifications", () => ({
  setNotificationHandler: () => {},
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  AndroidImportance: { DEFAULT: 5 },
  SchedulableTriggerInputTypes: { DATE: "date", TIME_INTERVAL: "timeInterval" },
  DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
  getPermissionsAsync: async () => ({ ...perm }),
  requestPermissionsAsync: async () => ({ ...perm }),
  setNotificationChannelAsync: async () => null,
  getAllScheduledNotificationsAsync: async () => [...agendadas.values()],
  cancelScheduledNotificationAsync: async (id: string) => {
    canceladas.push(id);
    agendadas.delete(id);
  },
  scheduleNotificationAsync: async (r: any) => {
    novas.push(r.identifier);
    agendadas.set(r.identifier, r);
    return r.identifier;
  },
  getLastNotificationResponseAsync: async () => ultimaResposta,
  clearLastNotificationResponseAsync: async () => {
    limpezas++;
  },
  addNotificationResponseReceivedListener: (f: (r: any) => void) => {
    ouvintes.add(f);
    return { remove: () => ouvintes.delete(f) };
  },
}));

const L = await import("./lembrete");
const W = await import("./lembrete.web");

// Só para o tsc (o verify lê os testes): a versão web tem de aceitar o mesmo
// ouvinte que a nativa. Se uma mudar sem a outra, é erro de tipos aqui.
const _webComoNativa: typeof L.ouvirToques = W.ouvirToques;
const _nativaComoWeb: typeof W.ouvirToques = L.ouvirToques;
void _webComoNativa;
void _nativaComoWeb;

const H20 = { h: 20, m: 0 };
const H0030 = { h: 0, m: 30 };
const PREFIXO = "lembrete-diario:";
const nossas = () => [...agendadas.keys()].filter((i) => i.startsWith(PREFIXO)).sort();
const diaDoId = (id: string) => id.slice(PREFIXO.length, PREFIXO.length + 10);

/** As notificações como a versão ANTERIOR as agendava: etiqueta = só a língua, conteúdo = só o dia em que dispara. */
function semearAntigas(agora: Date, hora: { h: number; m: number }): Agendamento[] {
  const antigas = lembretesAgendar(agora, hora, [], 14, "pt");
  for (const a of antigas) {
    agendadas.set(a.id, { identifier: a.id, content: { data: { lembrete: true, dia: a.dia } } });
  }
  return antigas;
}

/** O que fica no sistema depois de aplicar umas diferenças: sai o cancelado, entra o agendado. */
function aplicar(agendados: string[], d: { cancelar: string[]; agendar: Agendamento[] }): string[] {
  return [...agendados.filter((id) => !d.cancelar.includes(id)), ...d.agendar.map((a) => a.id)];
}

beforeEach(() => {
  mem.clear();
  agendadas.clear();
  canceladas.length = 0;
  novas.length = 0;
  ouvintes.clear();
  ultimaResposta = null;
  limpezas = 0;
  perm = { granted: true, canAskAgain: true };
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(new Date(2026, 10, 19, 15, 0)); // quinta 19/11/2026, 15:00 em Lisboa
});
afterEach(() => {
  vi.useRealTimers();
});

describe("o que vai dentro da notificação", () => {
  it("lembrete das 20:00: o dia de trabalho é o dia em que dispara", () => {
    // 19/11 às 15:00, lembrete às 20:00: o primeiro é o de 19/11 e é das horas de 19/11
    const [a] = lembretesAgendar(new Date(2026, 10, 19, 15, 0), H20, [], 1);
    expect([a.dia, a.refere]).toEqual(["2026-11-19", "2026-11-19"]);
    const dados = dadosDoLembrete(a);
    // `refere` seria igual a `dia`: não vai, e o conteúdo fica como sempre foi
    expect(dados).toEqual({ lembrete: true, dia: "2026-11-19" });
    expect("refere" in dados).toBe(false);
    expect(diaDoToque(dados)).toBe("2026-11-19");
  });

  it("lembrete das 00:30: dispara a 20/11 e é o das horas de 19/11 — é o 19/11 que o toque abre", () => {
    // 19/11 às 22:00: a das 00:30 de 19/11 já passou; a primeira é 20/11 00:30,
    // meia hora depois do fim do dia 19/11
    const [a] = lembretesAgendar(new Date(2026, 10, 19, 22, 0), H0030, [], 2);
    const dados = dadosDoLembrete(a);
    expect(dados).toEqual({ lembrete: true, dia: "2026-11-20", refere: "2026-11-19" });
    expect(diaDoToque(dados)).toBe("2026-11-19");
  });

  it("a véspera atravessa o mês e o ano", () => {
    // 01/12 00:30 é o lembrete de 30/11 (novembro tem 30 dias)
    const [dez] = lembretesAgendar(new Date(2026, 10, 30, 9, 0), H0030, [], 2);
    expect(dadosDoLembrete(dez)).toEqual({ lembrete: true, dia: "2026-12-01", refere: "2026-11-30" });
    // 01/01/2027 00:30 é o lembrete de 31/12/2026
    const [jan] = lembretesAgendar(new Date(2026, 11, 31, 9, 0), H0030, [], 2);
    expect(diaDoToque(dadosDoLembrete(jan))).toBe("2026-12-31");
  });

  it("a fronteira das 06:00: 05:30 ainda leva a véspera, 06:00 já não", () => {
    const agora = new Date(2026, 10, 19, 3, 0); // 19/11 às 03:00: as duas ainda são hoje
    const [antes] = lembretesAgendar(agora, { h: 5, m: 30 }, [], 1);
    const [depois] = lembretesAgendar(agora, { h: 6, m: 0 }, [], 1);
    expect(dadosDoLembrete(antes)).toEqual({ lembrete: true, dia: "2026-11-19", refere: "2026-11-18" });
    expect(dadosDoLembrete(depois)).toEqual({ lembrete: true, dia: "2026-11-19" });
  });

  it("diaDoToque: sem dia (a de 'Experimentar agora') ou com lixo, não há dia", () => {
    expect(diaDoToque({ lembrete: true })).toBeNull();
    expect(diaDoToque(null)).toBeNull();
    expect(diaDoToque(undefined)).toBeNull();
    expect(diaDoToque("2026-11-19")).toBeNull();
    expect(diaDoToque({ dia: 20261119 })).toBeNull();
    expect(diaDoToque({ dia: "19/11/2026" })).toBeNull();
    // Uma véspera que não é uma data não tapa o dia que é
    expect(diaDoToque({ dia: "2026-11-19", refere: "ontem" })).toBe("2026-11-19");
    // Uma notificação antiga das 20:00 (só `dia`) continua a abrir o dia certo
    expect(diaDoToque({ lembrete: true, dia: "2026-11-19" })).toBe("2026-11-19");
  });
});

describe("a versão na etiqueta muda os identificadores (só os de madrugada)", () => {
  it("etiqueta: de madrugada leva a versão, de resto é só a língua", () => {
    expect(etiquetaDoLembrete(H0030, "pt")).toBe("v2|pt");
    expect(etiquetaDoLembrete({ h: 5, m: 30 }, "en")).toBe("v2|en");
    expect(etiquetaDoLembrete({ h: 6, m: 0 }, "pt")).toBe("pt");
    expect(etiquetaDoLembrete(H20, "pt")).toBe("pt");
    // Sem língua conhecida continua a distinguir-se do identificador antigo
    expect(etiquetaDoLembrete(H0030, "")).toBe("v2|");
  });

  it("00:30: o identificador novo não é o antigo, e continua a ser nosso e a trazer o instante", () => {
    const agora = new Date(2026, 10, 19, 22, 0);
    const [antigo] = lembretesAgendar(agora, H0030, [], 2, "pt");
    const [novo] = lembretesAgendar(agora, H0030, [], 2, etiquetaDoLembrete(H0030, "pt"));
    // Em novembro Lisboa está em UTC+0: 00:30 locais de 20/11 = 00:30Z
    const instante = Date.UTC(2026, 10, 20, 0, 30);
    expect(antigo.id).toBe(`lembrete-diario:2026-11-20T00:30|pt@${instante}`);
    expect(novo.id).toBe(`lembrete-diario:2026-11-20T00:30|v2|pt@${instante}`);
    // Tem de continuar com o prefixo: é por ele que o antigo é reconhecido e cancelado
    expect(eDoLembrete(novo.id)).toBe(true);
    // E com o instante no fim: é dele que as Definições tiram o "Próximo lembrete"
    expect(instanteDoId(novo.id)).toBe(instante);
    expect(proximoDosIds([novo.id], agora)?.getTime()).toBe(instante);
  });

  it("20:00: o identificador é o mesmo de antes (o conteúdo não mudou, não há nada a refazer)", () => {
    const agora = new Date(2026, 10, 19, 15, 0);
    const antigos = lembretesAgendar(agora, H20, [], 3, "pt");
    const novos = lembretesAgendar(agora, H20, [], 3, etiquetaDoLembrete(H20, "pt"));
    expect(novos.map((a) => a.id)).toEqual(antigos.map((a) => a.id));
    expect(diferencas(antigos.map((a) => a.id), novos)).toEqual({ cancelar: [], agendar: [] });
  });
});

describe("refazer as de madrugada já agendadas: uma vez, sem duplicados", () => {
  const agora = new Date(2026, 10, 19, 22, 0);
  // 3 dias a partir de 19/11 (19, 20, 21): a das 00:30 de 19/11 já passou → 2
  const antigos = lembretesAgendar(agora, H0030, [], 3, "pt");
  const novos = lembretesAgendar(agora, H0030, [], 3, etiquetaDoLembrete(H0030, "pt"));
  const idsAntigos = antigos.map((a) => a.id);
  const idsNovos = novos.map((a) => a.id);

  it("cancela TODAS as antigas e agenda todas as novas", () => {
    expect(antigos).toHaveLength(2);
    const d = diferencas(idsAntigos, novos);
    expect(d.cancelar).toEqual(idsAntigos);
    expect(d.agendar).toEqual(novos);
    // Nenhum identificador nos dois lados: nenhuma fica em dobro
    expect(idsNovos.filter((id) => idsAntigos.includes(id))).toEqual([]);
    expect(aplicar(idsAntigos, d)).toEqual(idsNovos);
  });

  it("da segunda vez já não mexe em nada", () => {
    expect(diferencas(idsNovos, novos)).toEqual({ cancelar: [], agendar: [] });
  });

  it("interrompido a meio (app fechada entre cancelar e agendar): a vez seguinte acaba o trabalho", () => {
    // A meio dos cancelamentos: sobra uma antiga, ainda nenhuma nova
    const aMeioDeCancelar = [idsAntigos[1]];
    expect(aplicar(aMeioDeCancelar, diferencas(aMeioDeCancelar, novos))).toEqual(idsNovos);
    // A meio dos agendamentos: já não há antigas, só a primeira nova
    const aMeioDeAgendar = [idsNovos[0]];
    const d = diferencas(aMeioDeAgendar, novos);
    expect(d.cancelar).toEqual([]);
    expect(d.agendar).toEqual([novos[1]]);
    expect(aplicar(aMeioDeAgendar, d)).toEqual(idsNovos);
  });
});

describe("no sistema (expo-notifications simulado)", () => {
  it("ligar às 20:00: 14 notificações, cada uma com o seu dia, nenhuma com versão no identificador", async () => {
    expect(await L.ligarLembrete()).toBe("sim");
    const n = nossas();
    // 19/11 às 15:00: de 19/11 a 02/12 (novembro tem 30 dias)
    expect(n.map(diaDoId)).toEqual([
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
    for (const id of n) {
      expect(id).toContain("T20:00|pt@");
      const dados = agendadas.get(id).content.data;
      expect(dados).toEqual({ lembrete: true, dia: diaDoId(id) });
      expect(diaDoToque(dados)).toBe(diaDoId(id));
    }
  });

  it("ligar às 00:30: cada notificação leva a véspera, que é o dia que o toque abre", async () => {
    expect(await L.ligarLembrete("00:30")).toBe("sim");
    const n = nossas();
    // 19/11 às 15:00: a das 00:30 de hoje já passou; de 20/11 a 02/12 são 13
    expect(n).toHaveLength(13);
    expect(n[0].startsWith("lembrete-diario:2026-11-20T00:30|v2|pt@")).toBe(true);
    expect(agendadas.get(n[0]).content.data).toEqual({ lembrete: true, dia: "2026-11-20", refere: "2026-11-19" });
    // A de 01/12 é a das horas de 30/11
    const dez = n.find((id) => diaDoId(id) === "2026-12-01")!;
    expect(agendadas.get(dez).content.data).toEqual({ lembrete: true, dia: "2026-12-01", refere: "2026-11-30" });
    // A última: 02/12, das horas de 01/12
    expect(agendadas.get(n[12]).content.data).toEqual({ lembrete: true, dia: "2026-12-02", refere: "2026-12-01" });
  });

  it("00:30 agendadas pela versão anterior: são todas refeitas com a véspera, uma por dia, e só uma vez", async () => {
    mem.set("lembrete:v1", JSON.stringify({ ativo: true, hora: "00:30" }));
    const antigas = semearAntigas(new Date(), H0030);
    expect(antigas).toHaveLength(13); // 20/11 a 02/12
    agendadas.set("outra-app-coisa", { identifier: "outra-app-coisa" });
    agendadas.set("lembrete-teste:1", { identifier: "lembrete-teste:1" });

    await L.reagendarLembrete();

    expect([...canceladas].sort()).toEqual(antigas.map((a) => a.id).sort());
    expect(novas).toHaveLength(13);
    const n = nossas();
    expect(n).toHaveLength(13);
    expect(n.every((id) => id.includes("T00:30|v2|pt@"))).toBe(true);
    // Uma por dia: os mesmos 13 dias, nenhum em dobro
    expect(n.map(diaDoId)).toEqual(antigas.map((a) => a.dia));
    for (const a of antigas) {
      const nova = agendadas.get(n.find((id) => diaDoId(id) === a.dia)!);
      expect(nova.content.data).toEqual({ lembrete: true, dia: a.dia, refere: a.refere });
      expect(nova.trigger.date.getTime()).toBe(a.quando.getTime());
    }
    // O que não é do lembrete fica como estava
    expect(agendadas.has("outra-app-coisa")).toBe(true);
    expect(agendadas.has("lembrete-teste:1")).toBe(true);

    // Voltar à app outra vez: nada cancelado, nada agendado
    canceladas.length = 0;
    novas.length = 0;
    await L.reagendarLembrete();
    expect(canceladas).toEqual([]);
    expect(novas).toEqual([]);
    expect(nossas()).toEqual(n);
  });

  it("20:00 agendadas pela versão anterior: ficam como estão (nada cancelado, nada agendado)", async () => {
    mem.set("lembrete:v1", JSON.stringify({ ativo: true, hora: "20:00" }));
    const antigas = semearAntigas(new Date(), H20);
    expect(antigas).toHaveLength(14);
    await L.reagendarLembrete();
    expect(canceladas).toEqual([]);
    expect(novas).toEqual([]);
    expect(nossas()).toEqual(antigas.map((a) => a.id).sort());
  });
});

describe("o toque entrega o conteúdo da notificação", () => {
  const DEFAULT = "expo.modules.notifications.actions.DEFAULT";
  const resp = (id: string, data: unknown, action = DEFAULT) => ({
    actionIdentifier: action,
    notification: { request: { identifier: id, content: { data } } },
  });
  const tocar = (r: unknown) => {
    for (const f of [...ouvintes]) f(r);
  };
  const assentar = () => vi.advanceTimersByTimeAsync(0);

  it("com a app aberta: chama uma vez, com o conteúdo — e dele sai o dia de trabalho", async () => {
    const recebidos: unknown[] = [];
    const parar = L.ouvirToques((d) => recebidos.push(d));
    await assentar();
    tocar(resp("a", { lembrete: true, dia: "2026-11-20", refere: "2026-11-19" }));
    expect(recebidos).toEqual([{ lembrete: true, dia: "2026-11-20", refere: "2026-11-19" }]);
    expect(diaDoToque(recebidos[0])).toBe("2026-11-19");
    expect(limpezas).toBe(1);
    parar();
    expect(ouvintes.size).toBe(0);
  });

  it("a frio: o toque que abriu a app chega pelos dois caminhos e conta uma vez", async () => {
    ultimaResposta = resp("a", { lembrete: true, dia: "2026-11-19" });
    const recebidos: unknown[] = [];
    L.ouvirToques((d) => recebidos.push(d));
    await assentar();
    tocar(ultimaResposta);
    expect(recebidos).toEqual([{ lembrete: true, dia: "2026-11-19" }]);
    expect(diaDoToque(recebidos[0])).toBe("2026-11-19");
  });

  it("duas notificações diferentes: dois toques, cada um com o seu dia", async () => {
    const dias: (string | null)[] = [];
    L.ouvirToques((d) => dias.push(diaDoToque(d)));
    await assentar();
    tocar(resp("a", { lembrete: true, dia: "2026-11-19" }));
    tocar(resp("b", { lembrete: true, dia: "2026-11-20" }));
    tocar(resp("b", { lembrete: true, dia: "2026-11-20" })); // a mesma outra vez não conta
    expect(dias).toEqual(["2026-11-19", "2026-11-20"]);
  });

  it("a de 'Experimentar agora' chega sem dia: abre o registo rápido no dia por omissão", async () => {
    const recebidos: unknown[] = [];
    L.ouvirToques((d) => recebidos.push(d));
    await assentar();
    tocar(resp("lembrete-teste:1", { lembrete: true }));
    expect(recebidos).toEqual([{ lembrete: true }]);
    expect(diaDoToque(recebidos[0])).toBeNull();
  });

  it("o que não é um toque no corpo de um lembrete nosso não chama ninguém", async () => {
    const recebidos: unknown[] = [];
    L.ouvirToques((d) => recebidos.push(d));
    await assentar();
    tocar(resp("x", { dia: "2026-11-19" })); // de outra origem, sem a marca
    tocar(resp("y", { lembrete: true, dia: "2026-11-19" }, "outra-acao")); // um botão, não o corpo
    tocar(null);
    expect(recebidos).toEqual([]);
    expect(limpezas).toBe(0);
  });
});

describe("a versão web (vazia) acompanha a nativa", () => {
  it("as mesmas exportações", () => {
    expect(Object.keys(W).sort()).toEqual(Object.keys(L).sort());
  });

  it("ouvirToques não ouve nada e devolve a função de parar", () => {
    const abrir = vi.fn();
    const parar = W.ouvirToques(abrir);
    expect(typeof parar).toBe("function");
    parar();
    expect(abrir).not.toHaveBeenCalled();
  });
});

describe("atalho da app instalada (PWA)", () => {
  // O ficheiro é servido tal e qual (public/ é copiado para o dist pelo
  // `expo export -p web`; o +html.tsx aponta para /manifest.webmanifest): um
  // JSON partido aqui tirava a instalação da app a toda a gente.
  const naRaiz = (caminho: string) => fileURLToPath(new URL("../../" + caminho, import.meta.url).href);
  const manifesto = JSON.parse(readFileSync(naRaiz("public/manifest.webmanifest"), "utf8"));

  it("um atalho, 'Registar hoje', para o registo rápido", () => {
    expect(manifesto.shortcuts).toHaveLength(1);
    expect(manifesto.shortcuts[0].name).toBe("Registar hoje");
    expect(manifesto.shortcuts[0].url).toBe("/hoje");
    // O mesmo endereço que o lembrete e o cartão do início abrem, e o ecrã existe
    expect(manifesto.shortcuts[0].url).toBe(rotaHoje());
    expect(existsSync(naRaiz("app/hoje.tsx"))).toBe(true);
    // Dentro do âmbito da app instalada, senão o atalho abria no browser
    expect(manifesto.scope).toBe("/");
    expect(String(manifesto.shortcuts[0].url).startsWith(manifesto.scope)).toBe(true);
  });

  it("o ícone do atalho é um dos que a app já tem", () => {
    const daApp = manifesto.icons.map((i: { src: string }) => i.src);
    expect(manifesto.shortcuts[0].icons).toHaveLength(1);
    for (const i of manifesto.shortcuts[0].icons) {
      expect(daApp).toContain(i.src);
      // "/pwa-icon.png" → public/pwa-icon.png
      expect(existsSync(naRaiz("public" + i.src))).toBe(true);
    }
  });

  it("o resto do manifesto não mudou (a instalação continua a mesma)", () => {
    expect(manifesto.id).toBe("/");
    expect(manifesto.start_url).toBe("/");
    expect(manifesto.display).toBe("standalone");
    expect(manifesto.icons).toHaveLength(2);
  });
});

// "Anular" no registo rápido (25/11/2026): a escrita que completou o dia tinha
// dado o dia por preenchido (notarDiaEditado) e calado o lembrete dessa noite;
// anulada, o aviso desfaz-se (desnotarDiaEditado) e o lembrete volta.
// Cada teste usa um dia seu (a nota de um dia vale para a sessão inteira).
describe("desfazer o 'dia preenchido' (o Anular do registo rápido)", () => {
  const PREENCHIDOS = "lembrete:preenchidos:v1";
  const preenchidos = (): string[] => JSON.parse(mem.get(PREENCHIDOS) ?? "[]");

  // Só para o tsc: a versão web tem de ter a mesma assinatura
  const _webComoNativa2: typeof L.desnotarDiaEditado = W.desnotarDiaEditado;
  const _nativaComoWeb2: typeof W.desnotarDiaEditado = L.desnotarDiaEditado;
  void _webComoNativa2;
  void _nativaComoWeb2;

  it("o dia completado cala o lembrete de hoje; anulado, o lembrete de hoje volta — e só esse muda", async () => {
    // quinta 19/11 às 15:00, lembrete às 20:00
    expect(await L.ligarLembrete()).toBe("sim");
    expect(nossas()).toHaveLength(14);
    const deHoje = nossas()[0];
    expect(diaDoId(deHoje)).toBe("2026-11-19");

    L.notarDiaEditado("2026-11-19");
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    expect(preenchidos()).toEqual(["2026-11-19"]);
    expect(nossas()).toHaveLength(13);
    expect(diaDoId(nossas()[0])).toBe("2026-11-20");

    canceladas.length = 0;
    novas.length = 0;
    L.desnotarDiaEditado("2026-11-19");
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    expect(preenchidos()).toEqual([]);
    expect(nossas()).toHaveLength(14);
    expect(nossas()[0]).toBe(deHoje); // a mesma notificação de antes: mesmo dia, mesma hora
    expect(agendadas.get(deHoje).content.data).toEqual({ lembrete: true, dia: "2026-11-19" });
    // só entrou a de hoje; as outras 13 não foram tocadas
    expect(novas).toEqual([deHoje]);
    expect(canceladas).toEqual([]);

    // e o dia pode voltar a ser dado por preenchido (a Saída marcada outra vez)
    L.notarDiaEditado("2026-11-19");
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    expect(preenchidos()).toEqual(["2026-11-19"]);
    expect(nossas()).toHaveLength(13);
  });

  it("notar e desnotar de seguida (o Anular chega antes de a nota acabar de gravar): fica por preencher", async () => {
    vi.setSystemTime(new Date(2026, 10, 21, 15, 0)); // sábado 21/11
    expect(await L.ligarLembrete()).toBe("sim");
    L.notarDiaEditado("2026-11-21");
    L.desnotarDiaEditado("2026-11-21");
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    expect(preenchidos()).toEqual([]);
    expect(nossas()).toHaveLength(14);
    expect(diaDoId(nossas()[0])).toBe("2026-11-21");
  });

  it("os outros dias preenchidos ficam: tira-se só o dia anulado", async () => {
    vi.setSystemTime(new Date(2026, 10, 23, 15, 0)); // segunda 23/11
    expect(await L.ligarLembrete()).toBe("sim");
    L.notarDiaEditado("2026-11-22"); // ontem
    L.notarDiaEditado("2026-11-23"); // hoje
    await vi.advanceTimersByTimeAsync(2100);
    expect(preenchidos()).toEqual(["2026-11-22", "2026-11-23"]);
    L.desnotarDiaEditado("2026-11-23");
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    expect(preenchidos()).toEqual(["2026-11-22"]);
    expect(diaDoId(nossas()[0])).toBe("2026-11-23");
  });

  it("um dia que não estava dado por preenchido fica como estava: nada gravado, nada reagendado", async () => {
    vi.setSystemTime(new Date(2026, 10, 26, 15, 0)); // quinta 26/11
    expect(await L.ligarLembrete()).toBe("sim");
    const antes = nossas();
    canceladas.length = 0;
    novas.length = 0;
    L.desnotarDiaEditado("2026-11-26");
    L.desnotarDiaEditado(undefined);
    L.desnotarDiaEditado(20261126);
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    expect(mem.has(PREENCHIDOS)).toBe(false);
    expect(nossas()).toEqual(antes);
    expect(novas).toEqual([]);
    expect(canceladas).toEqual([]);
  });

  it("com o lembrete desligado: o dia sai da lista e nada é agendado", async () => {
    vi.setSystemTime(new Date(2026, 10, 28, 15, 0)); // sábado 28/11
    L.notarDiaEditado("2026-11-28");
    await vi.advanceTimersByTimeAsync(50);
    expect(preenchidos()).toEqual(["2026-11-28"]);
    L.desnotarDiaEditado("2026-11-28");
    await vi.advanceTimersByTimeAsync(2100);
    expect(preenchidos()).toEqual([]);
    expect(nossas()).toEqual([]);
    // ao ligar depois, hoje já não é saltado
    expect(await L.ligarLembrete()).toBe("sim");
    expect(diaDoId(nossas()[0])).toBe("2026-11-28");
  });

  it("de madrugada (00:30): anular a Saída de ONTEM às 00:10 traz de volta o lembrete de daí a 20 minutos", async () => {
    vi.setSystemTime(new Date(2026, 11, 3, 0, 10)); // quinta 03/12 às 00:10
    expect(await L.ligarLembrete("00:30")).toBe("sim");
    const primeiro = nossas()[0];
    expect(primeiro.startsWith("lembrete-diario:2026-12-03T00:30")).toBe(true);
    L.notarDiaEditado("2026-12-02");
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    expect(diaDoId(nossas()[0])).toBe("2026-12-04");
    L.desnotarDiaEditado("2026-12-02");
    await vi.advanceTimersByTimeAsync(2100);
    await L.reagendarLembrete();
    expect(nossas()[0]).toBe(primeiro);
    expect(agendadas.get(primeiro).content.data).toEqual({ lembrete: true, dia: "2026-12-03", refere: "2026-12-02" });
  });

  it("na web não faz nada (não há lembrete)", () => {
    expect(W.desnotarDiaEditado("2026-11-19")).toBeUndefined();
  });
});
