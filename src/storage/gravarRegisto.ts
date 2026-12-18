// Registo rápido (/hoje): o caminho de ESCRITA. Tudo o que o ecrã grava — a
// Entrada, a Saída, o acerto à mão e o "Anular" — passa por aqui, uma gravação
// de cada vez. As contas (que linha, que perguntas, o que fica escrito) são de
// registoHoje.ts; aqui só se lê, grava e envia.
//
// Porquê um caminho próprio e não o `persist` do ecrã da folha: aquele parte
// da cópia que o ecrã tem em memória; este não tem ecrã nenhum por trás — lê
// SEMPRE a folha do armazenamento no momento de escrever. E a sincronização é
// "a última cópia INTEIRA a chegar ganha": marcar uma hora por cima de uma
// cópia velha apagava o que outro aparelho tinha feito à folha. Por isso:
//
//   1. com sessão, e se a folha não foi confrontada com a cloud há menos de
//      ~30 s, traz-se a cópia da cloud. Marcar a hora nunca fica à espera da
//      rede: o prazo é curto (~1,2 s — o ecrã já a trouxe ao abrir, ao voltar
//      e ao mudar de folha, com o prazo de ~3 s) e um pedido que falhou ou
//      passou do prazo não se repete durante ~30 s. Com a rede má, cada toque
//      esperava o prazo inteiro antes de gravar NESTE aparelho — e a app
//      fechada nesse intervalo perdia a Entrada;
//   2. lê-se a folha do armazenamento;
//   3. procura-se a linha que o ecrã MOSTROU (índice + impressão; senão a
//      única com essa data). Mudou ou é ambígua → não se escreve NADA
//      ("alterado") e o ecrã recarrega;
//   4. volta-se a classificar a escrita sobre a folha lida (necessidadeDoRegisto):
//      o que pede pergunta só passa com a pergunta respondida ("recusado" sem
//      ela) — e a da linha de nascença, que tem duas respostas, só com a
//      escolha feita (PedidoRegisto.linhaDeNascenca);
//   5. grava-se (saveProject carimba e mexe no índice);
//   6. envia-se JÁ para a cloud a cópia carimbada, e fica-se a saber se chegou;
//   7. o lembrete diário só é avisado se o dia ficou com início E fim — um dia
//      só com Entrada tem de continuar a receber o lembrete à noite. Uma
//      escrita que deixa o dia ABERTO desfaz o aviso que houvesse (a Saída
//      marcada por engano e depois apagada no acerto à mão), e o "Anular" de
//      uma escrita que o tinha completado também (anulacaoReabreDia);
//   8. marca-se o passo "registar um dia" dos primeiros passos, como o editor.
import AsyncStorage from "@react-native-async-storage/async-storage";
import i18n from "../i18n/i18n";
import { isCinema } from "../calc/project";
import { desnotarDiaEditado, notarDiaEditado } from "../lib/lembrete";
import { folhasFechadas } from "../producao/ligacoes";
import { emExclusivo, pullProjectFromCloud, syncProjectToCloud } from "../sync/syncService";
import { getSettings } from "./appSettings";
import { marcarPasso } from "./primeirosPassos";
import { getActiveProfileId } from "./profile";
import {
  belongsToProfile,
  getProject,
  listArchivedProjects,
  listProjects,
  saveProject,
  type Dia,
  type ProjectState,
} from "./projects";
import {
  alvoPorOmissao,
  anulacaoReabreDia,
  aplicarAnulacao,
  aplicarRegisto,
  folhasCandidatas,
  localizarLinha,
  necessidadeDoRegisto,
  perguntasEmFalta,
  type AcaoRegisto,
  type AlvoHoje,
  type Anulacao,
  type EscolhaFolha,
  type EscolhaNascenca,
  type Necessidade,
  type RefLinha,
  type TipoConfirmacao,
} from "./registoHoje";
import { fimNovoDiaDe } from "./novoDia";

/** Quanto se espera pela cópia da cloud ao abrir o ecrã, ao voltar a ele e ao mudar de folha (atualizarFolha). */
export const PRAZO_PULL_MS = 3000;
/**
 * Quanto se espera por ela antes de ESCREVER: bem menos. Enquanto se espera, o
 * toque ainda não está gravado em lado nenhum, e o ecrã já a pediu com o prazo
 * de cima — aqui é só a última olhadela.
 */
export const PRAZO_PULL_ESCRITA_MS = 1200;
/** Depois de um pedido da folha que falhou (ou passou do prazo), a escrita não volta a pedi-la durante isto. */
export const PAUSA_APOS_FALHA_MS = 30_000;
/** Uma folha confrontada com a cloud há menos disto não se volta a pedir. */
export const IDADE_PULL_MS = 30_000;
/** Quanto se espera pela resposta do envio antes de dizer "guardado neste aparelho". */
export const PRAZO_ENVIO_MS = 8000;

/* ───────────────────────── A fila ───────────────────────── */

// Uma gravação de cada vez, do princípio ao fim (incluindo o envio): dois
// toques seguidos — a Saída e logo o "Anular" — liam a mesma folha e o segundo
// gravava por cima do primeiro; e dois envios em simultâneo chegavam à cloud
// por qualquer ordem.
let fila: Promise<unknown> = Promise.resolve();
function naFila<T>(fn: () => Promise<T>): Promise<T> {
  const vez = fila.then(fn);
  fila = vez.catch(() => {});
  return vez;
}

/** `p`, ou `seNao` se demorar mais do que `prazoMs` (o pedido continua, só já não se espera por ele). */
function comPrazo<T>(p: Promise<T>, prazoMs: number, seNao: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const relogio = setTimeout(() => resolve(seNao), prazoMs);
    p.then(
      (v) => { clearTimeout(relogio); resolve(v); },
      () => { clearTimeout(relogio); resolve(seNao); }
    );
  });
}

/* ───────────────────────── Tipos ───────────────────────── */

export type MotivoAlterado =
  /** A folha já não existe neste aparelho (apagada aqui ou noutro) */
  | "sem_folha"
  /** A folha foi arquivada entretanto */
  | "arquivada"
  /** A folha foi marcada como paga entretanto: está fechada */
  | "paga"
  /** A produtora aprovou-a (WrapSheet Produção): fechada, só ela a reabre */
  | "aprovada"
  /** A linha mudou, desapareceu ou apareceu outra com a mesma data */
  | "linha_mudou"
  | "linha_ambigua"
  | "linha_apareceu"
  /** Anular: a linha já não está como ficou escrita */
  | "ja_nao_esta_igual";

export type Guardado = {
  /** A folha como ficou gravada (com o carimbo novo) */
  projeto: ProjectState;
  /** A linha escrita, e onde ficou */
  indice: number;
  linha: Dia;
  /** A escrita criou a linha */
  criada: boolean;
  /** O que entregar a anularRegisto para desfazer esta escrita */
  anular: Anulacao;
};

export type ResultadoRegisto =
  /** Gravado e na cloud ("Guardado") */
  | ({ estado: "enviado" } & Guardado)
  /** Gravado só neste aparelho ("Guardado neste aparelho. É enviado quando abrires a app com rede.") */
  | ({ estado: "local" } & Guardado)
  /** NADA foi escrito: a folha mudou entretanto. `projeto` = a folha atual, para o ecrã recarregar. */
  | { estado: "alterado"; motivo: MotivoAlterado; projeto: ProjectState | null }
  /** NADA foi escrito: falta uma pergunta, é preciso pedir a hora, ou não se pode. */
  | { estado: "recusado"; necessidade: Necessidade; projeto: ProjectState }
  /** Falhou a gravação neste aparelho. Nada garantido — recarregar o ecrã. */
  | { estado: "erro"; erro: unknown };

export type PedidoRegisto = {
  projetoId: string;
  /** A linha (ou a falta dela) que o ecrã mostrou — refDoFoco() */
  ref: RefLinha;
  acao: AcaoRegisto;
  /** As perguntas de necessidadeDoRegisto a que a pessoa disse que sim */
  confirmadas?: readonly TipoConfirmacao[];
  /**
   * A resposta à pergunta "linha_de_nascenca", que tem duas: "usar" (a linha
   * com que a folha nasceu passa a ser a deste dia) ou "acrescentar" (cria-se
   * a linha nova e a de nascença fica). A pergunta só conta como respondida
   * com "linha_de_nascenca" em `confirmadas` E esta escolha feita. Fora dessa
   * pergunta não faz nada.
   */
  linhaDeNascenca?: EscolhaNascenca;
  /** A conta com sessão. Sem ela não se fala com a cloud (fica "local"). */
  userId?: string | null;
  /** O instante do TOQUE (por omissão, o da chamada): é a hora que se escreve, mesmo que a cloud demore */
  agora?: Date;
  /** Chamada mal a folha fica gravada neste aparelho, antes do envio: o ecrã mostra já a hora e o "Anular" */
  aoGuardar?: (g: Guardado) => void;
};

export type ResultadoAnular =
  | { estado: "enviado" | "local"; projeto: ProjectState; indice: number }
  | { estado: "alterado"; motivo: MotivoAlterado; projeto: ProjectState | null }
  | { estado: "erro"; erro: unknown };

/* ───────────────────────── Escrever ───────────────────────── */

type Mexida<X> =
  | { ok: true; projeto: ProjectState; extra: X }
  | { ok: false; resultado: { estado: "alterado"; motivo: MotivoAlterado; projeto: ProjectState | null } | { estado: "recusado"; necessidade: Necessidade; projeto: ProjectState } };

type Escrito<X> =
  | { ok: true; gravado: ProjectState; extra: X; enviado: boolean }
  | { ok: false; resultado: Extract<Mexida<X>, { ok: false }>["resultado"] | { estado: "erro"; erro: unknown } };

/**
 * Os passos 1, 2, 5 e 6 de qualquer escrita; `mexe` faz os do meio (encontrar
 * a linha e mudá-la) sobre a folha acabada de ler e não toca em mais nada.
 */
async function escreverFolha<X>(
  projetoId: string,
  userId: string | null | undefined,
  mexe: (p: ProjectState) => Mexida<X>,
  aoGuardar?: (gravado: ProjectState, extra: X) => void
): Promise<Escrito<X>> {
  // 1. A cópia da cloud primeiro (fora da secção exclusiva: é rede). Prazo
  // curto, e sem insistir num pedido que acabou de falhar: até isto acabar, o
  // toque não está gravado em lado nenhum.
  if (userId) {
    await pullProjectFromCloud(userId, projetoId, {
      timeoutMs: PRAZO_PULL_ESCRITA_MS,
      seMaisVelhaQueMs: IDADE_PULL_MS,
      seNaoFalhouHaMenosDeMs: PAUSA_APOS_FALHA_MS,
    }).catch(() => "falhou");
  }

  // 2–5. Ler, mexer e gravar sem que o download da sincronização se meta a meio
  let feito: { gravado: ProjectState; extra: X };
  try {
    const r = await emExclusivo(async () => {
      const p = await getProject(projetoId);
      if (!p) return { ok: false as const, resultado: { estado: "alterado" as const, motivo: "sem_folha" as const, projeto: null } };
      // O getProject também lê as arquivadas; essas nunca são alvo
      if ((await listArchivedProjects()).some((i) => i.id === projetoId)) {
        return { ok: false as const, resultado: { estado: "alterado" as const, motivo: "arquivada" as const, projeto: p } };
      }
      // Nem as pagas (fechadas): o ecrã já não as mostra, mas a folha pode ter
      // sido marcada como paga noutro aparelho depois de ele a ter lido
      if (p.pago) {
        return { ok: false as const, resultado: { estado: "alterado" as const, motivo: "paga" as const, projeto: p } };
      }
      if ((await folhasFechadas()).has(projetoId)) {
        return { ok: false as const, resultado: { estado: "alterado" as const, motivo: "aprovada" as const, projeto: p } };
      }
      const m = mexe(p);
      if (!m.ok) return m;
      return { ok: true as const, gravado: await saveProject(m.projeto), extra: m.extra };
    });
    if (!r.ok) return { ok: false, resultado: r.resultado };
    feito = { gravado: r.gravado, extra: r.extra };
  } catch (erro) {
    return { ok: false, resultado: { estado: "erro", erro } };
  }

  try {
    aoGuardar?.(feito.gravado, feito.extra);
  } catch {
    // o que o ecrã faz com a notícia não pode estragar o envio
  }

  // 6. Para a cloud JÁ, com a cópia carimbada que o saveProject devolveu
  let enviado = false;
  if (userId) {
    enviado = await comPrazo(Promise.resolve().then(() => syncProjectToCloud(userId, feito.gravado)), PRAZO_ENVIO_MS, false);
  }
  return { ok: true, ...feito, enviado: enviado === true };
}

/**
 * Grava uma Entrada, uma Saída ou um acerto à mão. A única porta de escrita do
 * registo rápido. Nunca lança: o `estado` diz o que aconteceu, e só "enviado"
 * e "local" escreveram alguma coisa.
 */
export function gravarRegisto(pedido: PedidoRegisto): Promise<ResultadoRegisto> {
  // A hora é a do toque, não a de quando a fila e a cloud deixarem gravar
  const agora = pedido.agora ?? new Date();
  const confirmadas = new Set<TipoConfirmacao>(pedido.confirmadas ?? []);

  return naFila(async (): Promise<ResultadoRegisto> => {
    try {
      const regiaoPT = ((await getSettings().catch(() => ({} as { region?: string }))).region ?? "pt") === "pt";
      const descricao = String(i18n.t("day_description_default", { defaultValue: "Filmagem" }));

      const r = await escreverFolha<Omit<Guardado, "projeto">>(
        pedido.projetoId,
        pedido.userId,
        (p) => {
          // 3. A linha que o ecrã mostrou
          const onde = localizarLinha(p.dias, pedido.ref);
          if (onde.estado !== "ok") return { ok: false, resultado: { estado: "alterado", motivo: onde.motivo, projeto: p } };
          // 4. O que esta escrita precisa, visto na folha de AGORA
          const nec = necessidadeDoRegisto(p, onde.foco, pedido.acao, agora);
          // (a da linha de nascença tem duas respostas: sem a escolha não está respondida)
          const falta = perguntasEmFalta(nec, confirmadas, pedido.linhaDeNascenca).length > 0;
          if (nec.tipo === "impedido" || nec.tipo === "pedir_hora" || falta) {
            return { ok: false, resultado: { estado: "recusado", necessidade: nec, projeto: p } };
          }
          const e = aplicarRegisto(p, onde.foco, pedido.acao, { agora, descricao, regiaoPT, linhaDeNascenca: pedido.linhaDeNascenca });
          if (!e) return { ok: false, resultado: { estado: "recusado", necessidade: nec, projeto: p } };
          return { ok: true, projeto: e.projeto, extra: { indice: e.indice, linha: e.linha, criada: e.criada, anular: e.anular } };
        },
        (gravado, extra) => pedido.aoGuardar?.({ projeto: gravado, ...extra })
      );
      if (!r.ok) return r.resultado;

      // 7. Só um dia com início E fim cala o lembrete de hoje. O que fica
      // ABERTO (ou sem horas) desfaz o aviso, se o havia: a Saída marcada por
      // engano e apagada depois no acerto à mão deixava o dia a valer 0 e sem
      // lembrete nessa noite. (Desfazer um aviso que não existe não faz nada.)
      try {
        if (r.extra.linha.inicio && r.extra.linha.fim) notarDiaEditado(r.extra.linha.data);
        else desnotarDiaEditado(r.extra.linha.data);
      } catch { /* o lembrete nunca estraga a gravação */ }
      // 8. Primeiros passos: o 1.º dia registado numa folha sua
      if (pedido.userId) Promise.resolve().then(() => marcarPasso(pedido.userId as string, "dia")).catch(() => {});

      return { estado: r.enviado ? "enviado" : "local", projeto: r.gravado, ...r.extra };
    } catch (erro) {
      return { estado: "erro", erro };
    }
  });
}

/**
 * "Anular": desfaz UMA escrita pelo mesmo caminho (fila, cópia da cloud,
 * leitura fresca, envio). Só se a linha ainda estiver exatamente como ficou
 * escrita; senão não mexe ("alterado": a folha mudou entretanto).
 *
 * Se a escrita anulada tinha completado o dia (e por isso calado o lembrete
 * desse dia) e a linha volta a não ser um dia registado, o lembrete é
 * desavisado — volta a tocar nessa noite (anulacaoReabreDia diz quando).
 */
export function anularRegisto(o: {
  anulacao: Anulacao;
  userId?: string | null;
  aoGuardar?: (projeto: ProjectState, indice: number) => void;
}): Promise<ResultadoAnular> {
  return naFila(async (): Promise<ResultadoAnular> => {
    try {
      const r = await escreverFolha<{ indice: number; reabre: boolean }>(
        o.anulacao.projetoId,
        o.userId,
        (p) => {
          const a = aplicarAnulacao(p, o.anulacao);
          if (a.estado !== "ok") return { ok: false, resultado: { estado: "alterado", motivo: "ja_nao_esta_igual", projeto: p } };
          return { ok: true, projeto: a.projeto, extra: { indice: a.indice, reabre: anulacaoReabreDia(o.anulacao, isCinema(p), fimNovoDiaDe(p)) } };
        },
        (gravado, extra) => o.aoGuardar?.(gravado, extra.indice)
      );
      if (!r.ok) {
        // (o anular nunca é "recusado": não classifica nada)
        return r.resultado.estado === "recusado" ? { estado: "erro", erro: new Error("recusado") } : r.resultado;
      }
      // O dia deixou de estar registado: o lembrete dele volta a ser preciso
      if (r.extra.reabre) {
        try { desnotarDiaEditado(o.anulacao.escrito.data); } catch { /* o lembrete nunca estraga a gravação */ }
      }
      return { estado: r.enviado ? "enviado" : "local", projeto: r.gravado, indice: r.extra.indice };
    } catch (erro) {
      return { estado: "erro", erro };
    }
  });
}

/**
 * Põe em dia a cópia local de uma folha com a da cloud (o passo 1, adiantado):
 * o ecrã chama isto ao abrir e ao escolher uma folha, para o toque em "Entrada
 * agora" já não ter de esperar. Devolve true se valer a pena reler a folha.
 */
export async function atualizarFolha(userId: string | null | undefined, projetoId: string): Promise<boolean> {
  if (!userId) return false;
  const r = await pullProjectFromCloud(userId, projetoId, { timeoutMs: PRAZO_PULL_MS, seMaisVelhaQueMs: IDADE_PULL_MS }).catch(() => "falhou" as const);
  return r === "ok";
}

/* ───────────────────────── A folha escolhida ───────────────────────── */

// A última folha que a pessoa ESCOLHEU em /hoje. Fica só neste aparelho e por
// perfil (nunca na base de dados): é uma preferência do ecrã, não um dado da
// folha, e noutro aparelho a pessoa pode estar noutro trabalho.
const chaveEscolha = (perfilId: string | null | undefined) => `hoje:ultimaFolha:v1:${perfilId || "sem-perfil"}`;

export async function lerEscolha(perfilId: string | null | undefined): Promise<EscolhaFolha | null> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(chaveEscolha(perfilId))) || "null");
    return v && typeof v.id === "string" && typeof v.em === "string" ? { id: v.id, em: v.em } : null;
  } catch {
    return null;
  }
}

export async function guardarEscolha(perfilId: string | null | undefined, projetoId: string, agora: Date = new Date()): Promise<EscolhaFolha> {
  const escolha: EscolhaFolha = { id: projetoId, em: agora.toISOString() };
  try {
    await AsyncStorage.setItem(chaveEscolha(perfilId), JSON.stringify(escolha));
  } catch {
    // sem armazenamento: a escolha vale só enquanto o ecrã estiver aberto
  }
  return escolha;
}

/* ───────────────────────── Ler para o ecrã ───────────────────────── */

export type FolhasDeHoje = {
  /** Perfil ativo ("" = nenhum: contam todas as folhas) */
  perfilId: string;
  /** As folhas onde se pode registar, da última usada para a mais antiga. Vazio = criar uma primeiro. */
  candidatas: ProjectState[];
  escolha: EscolhaFolha | null;
  /** A folha e o dia com que o ecrã abre. null = não há folhas. */
  alvo: AlvoHoje | null;
};

/**
 * As folhas do perfil ativo onde se pode registar (sem a de exemplo, sem as
 * arquivadas, sem as pagas nem as que a produtora aprovou) e o alvo por omissão. Só leitura — o ecrã /hoje e o cartão da
 * página inicial (que se esconde quando `candidatas` vem vazio) usam os dois isto.
 */
export async function carregarHoje(o: { agora?: Date; params?: { dia?: string | null; projeto?: string | null } } = {}): Promise<FolhasDeHoje> {
  const agora = o.agora ?? new Date();
  const perfilId = await getActiveProfileId().catch(() => "");
  const [ativas, arquivadas, escolha, fechadas] = await Promise.all([listProjects(), listArchivedProjects(), lerEscolha(perfilId), folhasFechadas()]);
  const minhas = perfilId ? ativas.filter((i) => belongsToProfile(i, perfilId)) : ativas;
  const folhas: ProjectState[] = [];
  for (const item of minhas) {
    const p = await getProject(item.id);
    if (p) folhas.push(p);
  }
  const candidatas = folhasCandidatas(folhas, { perfilId, arquivadas: [...arquivadas.map((i) => i.id), ...fechadas], escolha });
  return { perfilId, candidatas, escolha, alvo: alvoPorOmissao({ candidatas, agora, params: o.params }) };
}
