// Lembrete diário (19/11/2026): uma notificação LOCAL à hora escolhida para
// preencher as horas do dia. Faz parte do plano de ativação (32% das contas
// nunca chegavam a fazer uma folha).
//
// • Opt-in: a permissão só se pede quando a pessoa liga o lembrete (nas
//   Definições ou na sugestão que aparece uma vez, depois do primeiro PDF).
// • Por APARELHO: a escolha vive no AsyncStorage (`lembrete:*`), nada na base
//   de dados. O clearLocalUserData não a apaga (só varre projects:/profiles:).
// • Datas soltas, não uma repetição: os próximos 14 dias, sem o dia já
//   preenchido (as contas estão em lembreteDatas.ts, com testes). A janela
//   anda para a frente sempre que a app volta ao primeiro plano.
// • Só se mexe nas notificações com o prefixo `lembrete-diario:`.
//
// Na web não existe: lembrete.web.ts é a versão vazia, e o expo-notifications
// nem entra no pacote web.
//
// • Sem sessão fica em pausa (nada agendado, a escolha guardada) e volta com
//   ela — ver definirSessao.
//
// "Dia preenchido": quando a pessoa edita, NESTE aparelho, uma linha de dia
// com a data de hoje ou de ontem (ou acrescenta uma). Não se olha para as folhas
// guardadas: uma folha nova já traz os dias com 08:00–18:00 por omissão, por
// isso "há horas no dia de hoje" não queria dizer que alguém as preencheu —
// e ler as folhas todas a cada tecla ou a cada regresso da app também não.
// O que fica de fora: preencher noutro aparelho (a web) não cala o lembrete
// do telemóvel. Um lembrete a mais é barato; tocar nele abre o registo rápido
// (/hoje) no dia de trabalho a que o lembrete diz respeito.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Sentry from "@sentry/react-native";
import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";
import i18n from "../i18n/i18n";
import {
  arrumarPreenchidos,
  dadosDoLembrete,
  diasQueContam,
  diferencas,
  DIAS_AGENDADOS,
  etiquetaDoLembrete,
  HORA_POR_OMISSAO,
  horaOuOmissao,
  lembretesAgendar,
  lerHora,
  proximoDosIds,
  type Agendamento,
} from "./lembreteDatas";

// Com a app ABERTA o iOS não mostra nada sem isto (e o Android só a põe na
// gaveta): quem testava o lembrete com a app à frente não via a notificação.
// Mostra-se também em primeiro plano — só as nossas (o lembrete e o de teste).
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const nossa = n.request.content.data?.lembrete === true;
    return { shouldShowBanner: nossa, shouldShowList: nossa, shouldPlaySound: nossa, shouldSetBadge: false };
  },
});

/** Um erro do agendamento não pode desaparecer em silêncio: vai para o Sentry. */
const reportar = (e: unknown) => {
  try {
    Sentry.captureException(e, { tags: { area: "lembrete" } });
  } catch {}
};

/** Existe nesta plataforma? (false na web) */
export const LEMBRETE_DISPONIVEL = true;

const KEY = "lembrete:v1";
const KEY_PREENCHIDOS = "lembrete:preenchidos:v1";
const KEY_SUGESTAO = "lembrete:sugestao:v1";
const CANAL = "lembretes";

export type PrefLembrete = { ativo: boolean; hora: string };
/** "sim" = pode notificar; "por_pedir" = ainda se pode pedir; "bloqueada" = só nas definições do sistema */
export type Permissao = "sim" | "por_pedir" | "bloqueada";

export async function lerLembrete(): Promise<PrefLembrete> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(KEY)) || "{}");
    return { ativo: v?.ativo === true, hora: horaOuOmissao(v?.hora) };
  } catch {
    return { ativo: false, hora: HORA_POR_OMISSAO };
  }
}

async function gravarLembrete(p: PrefLembrete): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(p));
}

/* ---------- Permissão ---------- */

function permitido(s: Notifications.NotificationPermissionsStatus): boolean {
  // iOS "provisional" (entrega silenciosa no centro de notificações) também serve
  return !!s.granted || s.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

export async function estadoPermissao(): Promise<Permissao> {
  try {
    const s = await Notifications.getPermissionsAsync();
    if (permitido(s)) return "sim";
    return s.canAskAgain ? "por_pedir" : "bloqueada";
  } catch {
    return "bloqueada";
  }
}

// Android 8+: as notificações vivem num canal (o nome aparece nas definições
// de notificações da app). Android 13+: o pedido de permissão só aparece
// depois de existir pelo menos um canal — por isso cria-se ANTES de pedir.
async function garantirCanal(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(CANAL, {
    name: i18n.t("reminder_channel_name", { defaultValue: "Lembretes" }),
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

async function pedirPermissao(): Promise<Permissao> {
  const s = await Notifications.getPermissionsAsync();
  if (permitido(s)) return "sim";
  if (!s.canAskAgain) return "bloqueada";
  await garantirCanal();
  const r = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  if (permitido(r)) return "sim";
  return r.canAskAgain ? "por_pedir" : "bloqueada";
}

/** Abre as definições do sistema desta app (para ligar as notificações). */
export function abrirDefinicoesDoSistema(): void {
  Linking.openSettings().catch(() => {});
}

/* ---------- Ligar / desligar / hora ---------- */

/**
 * Liga o lembrete: pede a permissão (se ainda não houver) e agenda. Sem
 * permissão não liga e devolve porquê — quem chamou explica e oferece as
 * definições do sistema.
 */
export async function ligarLembrete(hora?: string): Promise<Permissao> {
  // Uma escolha explícita (aqui ou ao desligar) é a resposta à sugestão única:
  // quem já ligou ou desligou nas Definições não volta a ser perguntado.
  await marcarSugestaoMostrada();
  const p = await pedirPermissao().catch((): Permissao => "bloqueada");
  if (p !== "sim") return p;
  const atual = await lerLembrete();
  await gravarLembrete({ ativo: true, hora: horaOuOmissao(hora ?? atual.hora) });
  await reagendarLembrete();
  return "sim";
}

export async function desligarLembrete(): Promise<void> {
  await marcarSugestaoMostrada();
  const atual = await lerLembrete();
  if (atual.ativo) await gravarLembrete({ ...atual, ativo: false });
  await reagendarLembrete(); // cancela os nossos (e só os nossos)
}

/** Muda a hora. O reagendamento vai com atraso: os toques seguidos no − / + fazem um só. */
export async function mudarHoraLembrete(hora: string): Promise<void> {
  const atual = await lerLembrete();
  await gravarLembrete({ ...atual, hora: horaOuOmissao(hora) });
  reagendarEmBreve(700);
}

/* ---------- Agendar ---------- */

// Uma de cada vez: o regresso ao primeiro plano, uma tecla na folha e o
// interruptor podem chegar juntos, e dois "ver o que há → agendar o que falta"
// em paralelo agendavam o mesmo dia duas vezes.
let fila: Promise<unknown> = Promise.resolve();

/** Põe o agendado de acordo com a escolha e a permissão. Nunca lança. */
export function reagendarLembrete(): Promise<void> {
  const vez = fila.then(reagendarAgora);
  fila = vez.catch(() => {});
  return vez.catch(reportar);
}

let timerReagendar: ReturnType<typeof setTimeout> | null = null;
function reagendarEmBreve(ms: number): void {
  if (timerReagendar) clearTimeout(timerReagendar);
  timerReagendar = setTimeout(() => {
    timerReagendar = null;
    reagendarLembrete();
  }, ms);
}

async function lerPreenchidos(agora: Date): Promise<string[]> {
  try {
    return arrumarPreenchidos(JSON.parse((await AsyncStorage.getItem(KEY_PREENCHIDOS)) || "[]"), agora);
  } catch {
    return [];
  }
}

// Sem sessão o lembrete fica em PAUSA: nada agendado, mas a escolha (ativo e
// hora) fica guardada. A sessão pode cair sem ninguém tocar em nada (conta
// apagada noutro aparelho, refresh token inválido, 23503 no sync) e um
// "preenche as horas" de uma conta que já não está lá não faz sentido. Quando
// a sessão volta, o lembrete volta com ela. Quem diz se há sessão é o
// LembreteObservador; até ele dizer, conta como havendo (é o que os testes usam).
let pausadoSemSessao = false;

/** O LembreteObservador avisa se há sessão. Não reagenda: quem chama decide quando. */
export function definirSessao(temSessao: boolean): void {
  pausadoSemSessao = !temSessao;
}

async function reagendarAgora(): Promise<void> {
  const pref = await lerLembrete();
  const agendados = await Notifications.getAllScheduledNotificationsAsync();
  let desejados: Agendamento[] = [];
  const hora = lerHora(pref.hora);
  // Sem permissão (tirada nas definições do sistema) não se agenda nada; o
  // interruptor fica ligado e as Definições avisam. Volta sozinho quando a
  // permissão voltar (o regresso ao primeiro plano reagenda).
  if (pref.ativo && !pausadoSemSessao && hora && (await estadoPermissao()) === "sim") {
    const agora = new Date();
    desejados = lembretesAgendar(
      agora,
      hora,
      await lerPreenchidos(agora),
      DIAS_AGENDADOS,
      etiquetaDoLembrete(hora, i18n.language || "")
    );
  }
  const { cancelar, agendar } = diferencas(
    agendados.map((n) => n.identifier),
    desejados
  );
  for (const id of cancelar) await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  if (!agendar.length) return;
  await garantirCanal();
  const title = i18n.t("reminder_notif_title", { defaultValue: "Horas de hoje" });
  const body = i18n.t("reminder_notif_body", {
    defaultValue: "Regista as horas do dia enquanto te lembras de tudo.",
  });
  for (const a of agendar) {
    await Notifications.scheduleNotificationAsync({
      identifier: a.id,
      // `dia` é o dia em que dispara; de madrugada vai também `refere`, o dia
      // de trabalho (a véspera) — é esse que o toque abre (diaDoToque)
      content: { title, body, sound: true, data: dadosDoLembrete(a) },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: a.quando, channelId: CANAL },
    }).catch(reportar);
  }
}

/**
 * Espera que o agendado fique em dia: o reagendar atrasado (700 ms depois de
 * mudar a hora, 2 s depois de uma linha de hoje) corre JÁ, e espera-se a fila.
 * Sem isto o "Próximo lembrete" lia o sistema a meio e mostrava a hora antiga.
 */
async function esperarAgendamento(): Promise<void> {
  if (timerReagendar) {
    clearTimeout(timerReagendar);
    timerReagendar = null;
    reagendarLembrete();
  }
  await fila;
}

/** O próximo lembrete agendado no sistema (null se não houver). Para as Definições. */
export async function proximoLembrete(): Promise<Date | null> {
  try {
    await esperarAgendamento();
    const ag = await Notifications.getAllScheduledNotificationsAsync();
    return proximoDosIds(
      ag.map((n) => n.identifier),
      new Date()
    );
  } catch (e) {
    reportar(e);
    return null;
  }
}

/**
 * "Experimentar agora": uma notificação daqui a 5 segundos, com o mesmo texto
 * e o mesmo toque (abre o registo rápido — sem dia no conteúdo, abre no dia
 * por omissão). Prova a permissão e a entrega sem esperar
 * pela hora. Identificador próprio (`lembrete-teste:`), fora do prefixo do
 * lembrete: o reagendar nunca lhe toca.
 */
export async function enviarTeste(): Promise<Permissao> {
  const p = await pedirPermissao().catch((): Permissao => "bloqueada");
  if (p !== "sim") return p;
  try {
    await garantirCanal();
    await Notifications.scheduleNotificationAsync({
      identifier: "lembrete-teste:" + Date.now(),
      content: {
        title: i18n.t("reminder_notif_title", { defaultValue: "Horas de hoje" }),
        body: i18n.t("reminder_notif_body", { defaultValue: "Regista as horas do dia enquanto te lembras de tudo." }),
        sound: true,
        data: { lembrete: true },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CANAL },
    });
  } catch (e) {
    reportar(e);
    throw e;
  }
  return "sim";
}

/* ---------- Dia preenchido ---------- */

const notados = new Set<string>();

// A lista dos dias preenchidos muda uma de cada vez: "ler → juntar o dia →
// gravar" (notar) e "ler → tirar o dia → gravar" (desnotar, o "Anular" do
// registo rápido, segundos depois) cruzados deixavam ficar o que o outro tirou.
let filaPreenchidos: Promise<unknown> = Promise.resolve();
function naFilaDosPreenchidos(fn: () => Promise<void>): Promise<void> {
  const vez = filaPreenchidos.then(fn);
  filaPreenchidos = vez.catch(() => {});
  return vez;
}

/**
 * Uma linha de dia foi editada (ou acrescentada) numa folha. Se a data dela
 * for HOJE (ou ONTEM, para o lembrete de madrugada — ver diasQueContam e
 * MADRUGADA_ATE_H), o lembrete desse dia deixa de ser preciso. Chamado a cada
 * tecla: depois da primeira vez para cada data não faz nada (nem lê o
 * armazenamento).
 */
export function notarDiaEditado(data: unknown): void {
  if (typeof data !== "string") return;
  const agora = new Date();
  if (!diasQueContam(agora).includes(data) || notados.has(data)) return;
  notados.add(data);
  naFilaDosPreenchidos(async () => {
    const lista = await lerPreenchidos(agora);
    if (!lista.includes(data)) {
      await AsyncStorage.setItem(KEY_PREENCHIDOS, JSON.stringify(arrumarPreenchidos([...lista, data], agora)));
    }
    if ((await lerLembrete()).ativo) reagendarEmBreve(2000);
  }).catch(() => {
    notados.delete(data); // tenta outra vez na próxima tecla
  });
}

/**
 * O contrário de notarDiaEditado: o dia `data` deixou de estar preenchido — o
 * "Anular" do registo rápido desfez a escrita que o tinha completado
 * (storage/gravarRegisto.ts decide quando). Sai da lista dos preenchidos e o
 * lembrete desse dia volta a ser agendado (se ainda não passou da hora). Quem
 * marcou a Saída por engano e anulou continua a ser lembrado à noite.
 *
 * Um dia que não estava na lista fica como estava (não se grava nem se
 * reagenda nada). A lista não diz quem deu o dia por preenchido: tirar um dia
 * que também foi preenchido de outra maneira dá um lembrete a mais, nunca um a
 * menos.
 */
export function desnotarDiaEditado(data: unknown): void {
  if (typeof data !== "string") return;
  notados.delete(data); // uma edição seguinte volta a contar
  naFilaDosPreenchidos(async () => {
    const lista = await lerPreenchidos(new Date());
    if (!lista.includes(data)) return;
    await AsyncStorage.setItem(KEY_PREENCHIDOS, JSON.stringify(lista.filter((d) => d !== data)));
    if ((await lerLembrete()).ativo) reagendarEmBreve(2000);
  }).catch(() => {
    // fica como estava: no pior caso, o lembrete desse dia não volta
  });
}

/* ---------- Sugestão (uma vez por aparelho) ---------- */

/** Vale a pena sugerir o lembrete? Nunca mostrada, desligado e com permissão ainda possível. */
export async function deveSugerirLembrete(): Promise<boolean> {
  try {
    if (await AsyncStorage.getItem(KEY_SUGESTAO)) return false;
    if ((await lerLembrete()).ativo) return false;
    return (await estadoPermissao()) !== "bloqueada";
  } catch {
    return false;
  }
}

export async function marcarSugestaoMostrada(): Promise<void> {
  await AsyncStorage.setItem(KEY_SUGESTAO, new Date().toISOString()).catch(() => {});
}

/* ---------- Tocar na notificação ---------- */

/** A resposta (toque) é de um lembrete nosso, no corpo da notificação? */
export function eToqueNoLembrete(r: Notifications.NotificationResponse | null | undefined): boolean {
  if (!r) return false;
  if (r.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return false;
  return r.notification?.request?.content?.data?.lembrete === true;
}

/**
 * Ouve os toques nos lembretes (também o que abriu a app a frio) e chama
 * `abrir` uma vez por notificação, com o conteúdo dela (`content.data`): é de
 * lá que sai o dia a abrir (diaDoToque em lembreteDatas.ts). Vai como
 * `unknown` porque atravessou o sistema operativo — quem recebe valida.
 * Devolve a função que deixa de ouvir.
 */
export function ouvirToques(abrir: (dados: unknown) => void): () => void {
  const vistos = new Set<string>();
  const trata = (r: Notifications.NotificationResponse | null | undefined) => {
    if (!eToqueNoLembrete(r)) return;
    const id = r!.notification.request.identifier;
    if (vistos.has(id)) return; // o arranque a frio pode chegar pelos dois caminhos
    vistos.add(id);
    abrir(r!.notification.request.content.data);
    // Senão um recarregar da app voltava a abrir o registo rápido
    Notifications.clearLastNotificationResponseAsync().catch(() => {});
  };
  Notifications.getLastNotificationResponseAsync().then(trata).catch(() => {});
  const sub = Notifications.addNotificationResponseReceivedListener(trata);
  return () => sub.remove();
}
