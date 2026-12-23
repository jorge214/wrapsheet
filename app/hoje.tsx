// app/hoje.tsx
// Registo rápido (25/11/2026): marcar a ENTRADA e a SAÍDA de um dia sem abrir
// a folha. /hoje na web, wrapsheet://hoje no telemóvel (é para aqui que o
// lembrete diário manda, com ?dia=).
//
// O que este ecrã é, por decisão do Jorge e de quem anda no décor há uma vida:
//
//  • A CONFIRMAÇÃO: mostra sempre QUE folha e QUE dia vão ser escritos. Por
//    isso, aqui dentro, um toque em "Entrada agora" grava logo — e fica o
//    "Anular" uns segundos. (O cartão da página inicial nunca grava: só abre isto.)
//  • Só início e fim. Refeições, horas extra, material, taxas e dinheiro
//    ficam para a folha ("Abrir a folha"). Aqui não se mostra um euro.
//  • Nunca cria uma FOLHA: sem nenhuma, explica que é preciso criá-la primeiro
//    e manda para os Projetos, que é onde se criam.
//  • A Entrada deixa a Saída VAZIA. Nunca se escreve uma saída prevista.
//
// Este ficheiro só MOSTRA e pergunta. Que folha abre, que linha é a do dia,
// o que precisa de pergunta, onde entra um dia novo e como se grava sem pisar
// outro aparelho vivem em src/storage/registoHoje.ts (contas puras, testadas)
// e src/storage/gravarRegisto.ts (a única porta de escrita). Faltando uma
// conta, acrescenta-se LÁ, com teste — não aqui.
import { Ionicons } from "@expo/vector-icons";
import { Redirect, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../src/auth/AuthContext";
import { isCinema } from "../src/calc/project";
import i18n from "../src/i18n/i18n";
import {
  anularRegisto,
  atualizarFolha,
  carregarHoje,
  gravarRegisto,
  guardarEscolha,
  type FolhasDeHoje,
} from "../src/storage/gravarRegisto";
import type { ProjectState } from "../src/storage/projects";
import {
  acabaNoDiaSeguinte,
  acertoVazioPorRegistar,
  alvoPorOmissao,
  andarData,
  camposDoAcerto,
  chaveDoAlvo,
  confirmacaoDe,
  duracaoMin,
  focarData,
  focarLinha,
  focoDepoisDeAnular,
  folhasComData,
  formatarDuracao,
  hojeISO,
  horaDe,
  juntarLeitura,
  linhasDaFolha,
  mascararHora,
  minutosDesdeEntrada,
  nascencaDeixouDeSePor,
  necessidadeDoRegisto,
  normalizarHora,
  perguntasEmFalta,
  proximoPasso,
  refDoFoco,
  refocar,
  situacaoDoFoco,
  turnosAbertos,
  type AcaoRegisto,
  type Anulacao,
  type Confirmacao,
  type EscolhaNascenca,
  type Foco,
  type LeituraPendente,
  type ModoLeitura,
  type Necessidade,
  type TipoConfirmacao,
} from "../src/storage/registoHoje";
import { useSync } from "../src/sync/SyncProvider";
import { useTheme } from "../src/theme/ThemeProvider";
import {
  dataEmDuasLinhas,
  dataLonga,
  diaDaSemanaCurto,
  diaMes,
  diaMesAno,
  estadoDaLinha,
  horasDaLinha,
  mesAno,
  nomeDaFolha,
  periodoDaFolha,
  rotuloDaFolha,
} from "../src/ui/hojeTexto";

// As cores de cada formato, as mesmas da lista de projetos e dos botões do perfil
const COR_FORMATO = { publicidade: "#c00000", cinema: "#2e75b6" } as const;
const VERDE = "#137a3a";
const AMBAR = "#8a5a00";
/** Quanto tempo o "Anular" fica à mão depois de uma gravação. */
const ANULAR_MS = 6000;

/** O que o ecrã tem à frente: as folhas, a escolhida e o dia (ou a linha) em foco. */
type Vista = {
  perfilId: string;
  folhas: ProjectState[];
  projetoId: string | null;
  foco: Foco | null;
};

type Aviso = { tom: "ok" | "local" | "espera" | "erro"; texto: string };

// Os dois diálogos guardam o ALVO com que abriram (chaveDoAlvo: a folha e a
// linha que estavam à frente). O "Guardar" e o "Sim" só escrevem se o ecrã
// ainda estiver nesse alvo — ver alvoMudou.
type Dialogo =
  /** As perguntas de necessidadeDoRegisto, uma de cada vez. `nascenca` = a resposta já dada à da linha de nascença. */
  | {
      tipo: "pergunta";
      alvo: string | null;
      acao: AcaoRegisto;
      confirmacoes: Confirmacao[];
      i: number;
      jaConfirmadas: TipoConfirmacao[];
      nascenca?: EscolhaNascenca;
    }
  /** O acerto à mão: os dois campos de hora */
  | { tipo: "acerto"; alvo: string | null; inicio: string; fim: string; campo: "inicio" | "fim"; nota?: string; erro?: string };

/** O texto de uma pergunta: a resposta principal (`sim`, ao lado do Cancelar) e as outras saídas, por cima. */
type Pergunta = { texto: string; sim: string | null; outras: { rotulo: string; aoTocar: () => void }[] };

const primeiro = (v: string | string[] | undefined): string | null => (Array.isArray(v) ? v[0] : v) || null;

/**
 * As folhas pela ordem em que JÁ estavam no ecrã (as novas à frente). A ordem
 * "última usada primeiro" decide-se ao abrir; daí em diante os cartões não
 * mudam de sítio — escolher uma folha fazia-a saltar para o início debaixo do
 * dedo, e a seguinte ficava onde a pessoa ia tocar.
 */
function naOrdemDeAntes(novas: ProjectState[], antes: ProjectState[]): ProjectState[] {
  const lugar = new Map(antes.map((p, i) => [p.id, i]));
  return novas
    .map((p, i) => ({ p, i, l: lugar.has(p.id) ? (lugar.get(p.id) as number) : -1 }))
    .sort((a, b) => a.l - b.l || a.i - b.i)
    .map((x) => x.p);
}

export default function HojeScreen() {
  const { COLORS } = useTheme();
  const { t } = useTranslation();
  const { session, user, loading } = useAuth();
  const params = useLocalSearchParams<{ dia?: string; projeto?: string }>();
  const pDia = primeiro(params.dia);
  const pProjeto = primeiro(params.projeto);
  const s = useMemo(() => criarEstilos(COLORS), [COLORS]);
  const lang = i18n.language;

  // Texto pela chave, com o português por omissão (e variáveis)
  const tx = useCallback(
    (k: string, pt: string, o?: Record<string, unknown>) => String(t(k, { defaultValue: pt, ...(o ?? {}) } as any)),
    [t]
  );
  const tLivre = useCallback((k: string, o?: Record<string, unknown>) => String(t(k, o as any)), [t]);

  // undefined = a ler pela primeira vez; null = a leitura falhou
  const [vista, setVista] = useState<Vista | null | undefined>(undefined);
  const vistaRef = useRef<Vista | null>(null);
  const mudarVista = useCallback((f: (v: Vista | null) => Vista | null) => {
    const n = f(vistaRef.current);
    vistaRef.current = n;
    setVista(n);
    return n;
  }, []);

  const [agora, setAgora] = useState(() => new Date());
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [anulavel, setAnulavel] = useState<Anulacao | null>(null);
  const anularRelogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dialogo, setDialogoEstado] = useState<Dialogo | null>(null);
  const dialogoRef = useRef<Dialogo | null>(null);
  const setDialogo = useCallback((d: Dialogo | null) => {
    dialogoRef.current = d;
    setDialogoEstado(d);
  }, []);

  // Uma gravação de cada vez também no ECRÃ: o segundo toque (o dedo que
  // treme, o duplo clique) não chega a sair daqui. A ref trava no mesmo
  // instante; o estado é para desenhar os botões apagados.
  const [ocupado, setOcupadoEstado] = useState(false);
  const ocupadoRef = useRef(false);
  // Cada gravação (e cada "Anular") tem a sua vez. Os botões soltam-se mal a
  // folha fica gravada neste aparelho, mas a gravação só ACABA quando o envio
  // responde — e nessa altura pode já ir outra a meio: só a dona da vez solta.
  const vezRef = useRef(0);
  const prender = useCallback(() => {
    ocupadoRef.current = true;
    setOcupadoEstado(true);
    return ++vezRef.current;
  }, []);
  const soltar = useCallback((vez: number) => {
    if (vezRef.current !== vez) return;
    ocupadoRef.current = false;
    setOcupadoEstado(false);
  }, []);

  // Cada leitura leva um número; uma gravação também o sobe. Uma leitura que
  // começou ANTES de uma gravação e acaba depois traz a folha de antes dela —
  // é deitada fora em vez de repor no ecrã a hora antiga.
  const leituraRef = useRef(0);
  // O "hoje" de quando a folha e o dia por omissão foram escolhidos
  const diaRef = useRef<string | null>(null);
  // Os parâmetros do endereço (?dia= / ?projeto=) já aplicados
  const paramsAplicados = useRef<string | null>(null);
  const chaveParams = `${pDia ?? ""}|${pProjeto ?? ""}`;
  // Uma leitura "inicio" ou "reiniciar" pedida e ainda por chegar ao ecrã (juntarLeitura)
  const pendenteRef = useRef<LeituraPendente | null>(null);

  const limparEstado = useCallback(() => {
    setAviso(null);
    setAnulavel(null);
    if (anularRelogio.current) clearTimeout(anularRelogio.current);
  }, []);

  /* ───────────────────────── Ler ───────────────────────── */

  /**
   * Lê as folhas e põe-as no ecrã.
   *   "inicio"    — ao abrir: a folha e o dia por omissão, com o que vier no endereço;
   *   "reiniciar" — o dia mudou com o ecrã aberto: por omissão outra vez, sem endereço;
   *   "manter"    — a mesma folha e o mesmo dia, com os dados de agora.
   * Um "inicio" ou "reiniciar" que não chegou ao ecrã (outra leitura passou-lhe
   * à frente, ou falhou) fica guardado: a leitura seguinte, seja qual for, leva-o.
   * Devolve a folha que ficou escolhida.
   */
  const carregar = useCallback(
    async (modo: ModoLeitura): Promise<string | null> => {
      const pedido = (pendenteRef.current = juntarLeitura(pendenteRef.current, modo, { dia: pDia, projeto: pProjeto }));
      const efetivo: ModoLeitura = pedido?.modo ?? "manter";
      const n = ++leituraRef.current;
      const instante = new Date();
      let d: FolhasDeHoje;
      try {
        d = await carregarHoje({
          agora: instante,
          params: pedido?.modo === "inicio" ? pedido.params : undefined,
        });
      } catch {
        if (n === leituraRef.current && !vistaRef.current) setVista(null);
        return vistaRef.current?.projetoId ?? null;
      }
      if (n !== leituraRef.current) return vistaRef.current?.projetoId ?? null;
      const antes = vistaRef.current;
      const nova = mudarVista((v) => {
        const mesma = efetivo === "manter" && v?.projetoId ? d.candidatas.find((p) => p.id === v.projetoId) : undefined;
        if (v && v.foco && mesma) {
          return { perfilId: d.perfilId, folhas: naOrdemDeAntes(d.candidatas, v.folhas), projetoId: mesma.id, foco: refocar(mesma, v.foco) };
        }
        diaRef.current = hojeISO(instante);
        return { perfilId: d.perfilId, folhas: d.candidatas, projetoId: d.alvo?.projetoId ?? null, foco: d.alvo?.foco ?? null };
      });
      // Chegou ao ecrã: o pedido forte está cumprido (se entretanto não veio outro)
      if (pendenteRef.current === pedido) pendenteRef.current = null;
      // O ecrã passou para OUTRA folha ou OUTRO dia (o lembrete mandou para um
      // ?dia novo, o dia mudou, a folha deixou de ser candidata): um diálogo
      // aberto e a linha de estado eram do sítio de antes — saem.
      if (antes && (antes.projetoId !== (nova?.projetoId ?? null) || (antes.foco?.data ?? null) !== (nova?.foco?.data ?? null))) {
        setDialogo(null);
        limparEstado();
      }
      return nova?.projetoId ?? null;
    },
    [pDia, pProjeto, mudarVista, setDialogo, limparEstado]
  );

  const userId = user?.id ?? null;
  const { versaoDados } = useSync();

  /** Lê e, a seguir, confronta a folha escolhida com a cloud; se lá havia uma cópia mais nova, relê. */
  const refrescar = useCallback(
    async (modo: ModoLeitura) => {
      const id = await carregar(modo);
      if (id && userId && (await atualizarFolha(userId, id))) await carregar("manter");
    },
    [carregar, userId]
  );

  /**
   * O relógio dos botões; e, se o dia mudou com o ecrã aberto, volta ao dia de
   * hoje. Devolve true se pôs essa leitura a andar (quem chama não precisa de
   * pedir outra).
   */
  const tique = useCallback((): boolean => {
    const n = new Date();
    setAgora(n);
    if (diaRef.current && hojeISO(n) !== diaRef.current && !dialogoRef.current && !ocupadoRef.current) {
      // Ficar no dia de ontem com "Entrada agora" à frente era pedir que a
      // entrada de hoje fosse escrita por cima da linha de ontem.
      setAviso(null);
      refrescar("reiniciar");
      return true;
    }
    return false;
  }, [refrescar]);

  // Ao entrar no ecrã e de cada vez que se volta a ele (p.ex. da folha):
  // dados frescos. E enquanto está à frente, a hora dos botões anda — acerta
  // no virar de cada minuto (e nunca fica mais de 20 s sem olhar), para a hora
  // que o botão mostra ser a que fica escrita.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      const n = new Date();
      setAgora(n);
      const modo =
        paramsAplicados.current !== chaveParams
          ? "inicio"
          : diaRef.current && hojeISO(n) !== diaRef.current
            ? "reiniciar"
            : "manter";
      paramsAplicados.current = chaveParams;
      refrescar(modo);

      let relogio: ReturnType<typeof setTimeout>;
      const agendar = () => {
        const ateAoMinuto = 60_000 - (Date.now() % 60_000) + 40;
        relogio = setTimeout(() => {
          tique();
          agendar();
        }, Math.min(ateAoMinuto, 20_000));
      };
      agendar();
      // A app (ou o separador) voltou à frente: a hora parou enquanto esteve
      // escondida, e outro aparelho pode ter mexido na folha.
      const sub = AppState.addEventListener("change", (estado) => {
        if (estado !== "active") return;
        // (se o dia mudou, o tique já pôs a andar a leitura que volta a hoje)
        if (!tique()) refrescar("manter");
      });
      return () => {
        clearTimeout(relogio);
        sub.remove();
      };
    }, [userId, chaveParams, refrescar, tique, versaoDados])
  );

  useEffect(
    () => () => {
      if (anularRelogio.current) clearTimeout(anularRelogio.current);
    },
    []
  );

  /* ───────────────────────── O que está em foco ───────────────────────── */

  const folha = vista?.folhas.find((p) => p.id === vista.projetoId) ?? null;
  const foco = vista?.foco ?? null;
  const hoje = hojeISO(agora);
  const cinema = !!folha && isCinema(folha);
  const situacao = folha && foco ? situacaoDoFoco(folha, foco) : null;
  const linha = situacao?.tipo === "linha" ? situacao.linha : null;
  const linhas = useMemo(() => (folha ? linhasDaFolha(folha) : []), [folha]);
  const necEntrada = folha && foco ? necessidadeDoRegisto(folha, foco, { tipo: "entrada" }, agora) : null;
  const necSaida = folha && foco ? necessidadeDoRegisto(folha, foco, { tipo: "saida" }, agora) : null;
  // As horas acertam-se à mão numa linha (ou num dia de publicidade que a
  // Entrada vai criar) — não num dia fora da semana, ambíguo ou "sem trabalho"
  const podeAcertar = !!situacao && (situacao.tipo === "falta" || (situacao.tipo === "linha" && !situacao.linha.semTrabalho));

  /** A folha e a linha do ecrã NESTE instante (não as do último desenho). */
  const atuais = () => {
    const v = vistaRef.current;
    const f = v?.folhas.find((p) => p.id === v.projetoId) ?? null;
    return v && f && v.foco ? { v, folha: f, foco: v.foco } : null;
  };

  /** O alvo que o ecrã tem à frente agora (chaveDoAlvo). */
  const alvoAtual = (): string | null => {
    const a = atuais();
    return a ? chaveDoAlvo(a.folha, a.foco) : null;
  };

  /**
   * O diálogo abriu sobre OUTRA linha (ou outra folha) que não a que o ecrã tem
   * agora? Uma leitura por baixo dele trouxe outra cópia, ou o ecrã foi mandado
   * para outro dia: o que a pessoa leu e ia confirmar já não é o que seria
   * escrito. Fecha-se, não se escreve nada e diz-se porquê.
   */
  function alvoMudou(d: Dialogo): boolean {
    if (d.alvo === alvoAtual()) return false;
    setDialogo(null);
    setAviso({ tom: "erro", texto: tx("hoje_alterado", "A folha mudou entretanto. Não foi escrito nada: confirma as horas e tenta de novo.") });
    return true;
  }

  /** O ecrã ainda está nesta folha e neste dia? (o envio demora, e a pessoa pode ter andado) */
  const aindaEm = (projetoId: string, data: string): boolean => {
    const v = vistaRef.current;
    return !!v && v.projetoId === projetoId && v.foco?.data === data;
  };

  /* ───────────────────────── Folha e dia ───────────────────────── */

  /** Escolher uma folha: um toque, fica lembrada neste aparelho. `data` força o dia (cinema: "mudar para a folha dessa semana"). */
  function escolherFolha(id: string, data?: string) {
    const v = vistaRef.current;
    if (!v || ocupadoRef.current) return;
    if (id === v.projetoId && !data) return;
    const n = new Date();
    const hojeAgora = hojeISO(n);
    // O dia: o que a pessoa já tinha escolhido; se estava em hoje, deixa-se a
    // regra de sempre decidir (o turno aberto dessa folha, senão hoje).
    const dia = data ?? (v.foco && v.foco.data !== hojeAgora ? v.foco.data : null);
    const alvo = alvoPorOmissao({ candidatas: v.folhas, agora: n, params: { projeto: id, dia } });
    if (!alvo) return;
    mudarVista((x) => (x ? { ...x, projetoId: alvo.projetoId, foco: alvo.foco } : x));
    limparEstado();
    guardarEscolha(v.perfilId, id, n).catch(() => {});
    // A cópia da cloud desta folha já, para o toque em "Entrada agora" não esperar por ela
    if (userId) {
      atualizarFolha(userId, id)
        .then((mudou) => {
          if (mudou) carregar("manter");
        })
        .catch(() => {});
    }
  }

  function irParaData(data: string) {
    const a = atuais();
    if (!a || ocupadoRef.current) return;
    mudarVista((x) => (x ? { ...x, foco: focarData(a.folha, data) } : x));
    limparEstado();
  }

  function tocarLinha(indice: number) {
    const a = atuais();
    if (!a || ocupadoRef.current) return;
    const f = focarLinha(a.folha, indice);
    if (!f) return;
    mudarVista((x) => (x ? { ...x, foco: f } : x));
    limparEstado();
  }

  /* ───────────────────────── Gravar ───────────────────────── */

  function textoImpedido(nec: Extract<Necessidade, { tipo: "impedido" }>): string {
    switch (nec.motivo) {
      case "falta_entrada":
        return tx("hoje_falta_entrada", "Marca primeiro a Entrada.");
      case "varias_linhas":
        return tx("hoje_varias", "Há mais de uma linha neste dia. Escolhe uma na lista.");
      case "fora_da_semana":
        return tx("hoje_fora_semana", "Este dia não faz parte desta semana.");
      case "dia_sem_trabalho":
        return tx("hoje_dia_sem_trabalho", "Este dia está marcado como dia sem trabalho. Muda-o na folha.");
      case "duracao_zero":
        return tx("hoje_duracao_zero", "O início e o fim não podem ser iguais.");
      case "apagar_na_folha":
        return tx("hoje_apagar_na_folha", "Não dá para deixar o dia sem horas. Para o tirar, remove-o na folha.");
      default:
        return tx("hoje_nao_deu", "Não dá para registar este dia aqui. Abre a folha.");
    }
  }

  /** A folha gravada entra no ecrã; o foco só anda se a pessoa ainda estiver nessa folha. */
  function porGravada(projeto: ProjectState, focoNovo?: Foco | null) {
    mudarVista((v) =>
      v
        ? {
            ...v,
            folhas: v.folhas.map((p) => (p.id === projeto.id ? projeto : p)),
            ...(focoNovo && v.projetoId === projeto.id ? { foco: focoNovo } : {}),
          }
        : v
    );
  }

  function armarAnular(a: Anulacao) {
    setAnulavel(a);
    if (anularRelogio.current) clearTimeout(anularRelogio.current);
    anularRelogio.current = setTimeout(() => setAnulavel(null), ANULAR_MS);
  }

  /**
   * Abre o acerto à mão sobre a linha (ou o dia) em foco. `fim` põe já uma hora
   * no campo do fim (a Saída que a pessoa acabou de pedir). Com que valores
   * abre — vazio numa linha que só tem as horas de nascença — é do camposDoAcerto.
   */
  function abrirAcerto(o: { nota?: string; campo?: "inicio" | "fim"; fim?: string } = {}) {
    const a = atuais();
    if (!a || ocupadoRef.current) return;
    const sit = situacaoDoFoco(a.folha, a.foco);
    const l = sit.tipo === "linha" ? sit.linha : null;
    if (!(sit.tipo === "falta" || (l && !l.semTrabalho))) return;
    setDialogo({
      tipo: "acerto",
      alvo: chaveDoAlvo(a.folha, a.foco),
      ...camposDoAcerto(l, { fim: o.fim, campo: o.campo }),
      nota: o.nota,
    });
  }

  /**
   * O que fazer com o que necessidadeDoRegisto disse: gravar, perguntar, pedir
   * a hora ou explicar. `nascenca` = a resposta já dada à pergunta da linha de
   * nascença (acompanha a escrita até ser gravada).
   */
  function seguir(nec: Necessidade, acao: AcaoRegisto, jaConfirmadas: TipoConfirmacao[], instante: Date, nascenca?: EscolhaNascenca) {
    if (nec.tipo === "impedido") {
      setDialogo(null);
      if (nec.motivo !== "sem_alteracao") setAviso({ tom: "erro", texto: textoImpedido(nec) });
      return;
    }
    if (nec.tipo === "pedir_hora") {
      const a = atuais();
      const sit = a ? situacaoDoFoco(a.folha, a.foco) : null;
      const l = sit?.tipo === "linha" ? sit.linha : null;
      setDialogo(null);
      if (nec.motivo !== "outro_dia" && l?.porOmissao) {
        // A "Entrada" desta linha é só a hora com que a folha nasce: o acerto
        // abre com os dois campos vazios, e falar da hora de uma Entrada que
        // ninguém marcou só confundia. Pedem-se as duas horas.
        abrirAcerto({ campo: "inicio" });
        return;
      }
      const nota =
        nec.motivo === "outro_dia"
          ? tx("hoje_acerto_outro_dia", "Este dia não é hoje. Escreve a hora a que entraste.")
          : nec.motivo === "antes_da_entrada"
            ? tx("hoje_acerto_antes", "Agora é mais cedo do que a Entrada ({{inicio}}). Escreve a hora a que saíste.", { inicio: l?.inicio ?? "" })
            : tx("hoje_acerto_longo", "A Entrada foi há {{duracao}}. Escreve a hora a que saíste.", {
                duracao: formatarDuracao(nec.minutos ?? 0),
              });
      abrirAcerto({ nota, campo: nec.motivo === "outro_dia" ? "inicio" : "fim" });
      return;
    }
    const faltam = perguntasEmFalta(nec, jaConfirmadas, nascenca);
    if (faltam.length) {
      setDialogo({ tipo: "pergunta", alvo: alvoAtual(), acao, confirmacoes: faltam, i: 0, jaConfirmadas, nascenca });
      return;
    }
    setDialogo(null);
    gravar(acao, jaConfirmadas, instante, nascenca);
  }

  /** O toque num dos botões grandes, ou o "Guardar" do acerto à mão. */
  function pedir(acao: AcaoRegisto) {
    const a = atuais();
    if (!a || ocupadoRef.current) return;
    const instante = new Date();
    setAgora(instante);
    seguir(necessidadeDoRegisto(a.folha, a.foco, acao, instante), acao, [], instante);
  }

  async function gravar(acao: AcaoRegisto, confirmadas: TipoConfirmacao[], instante: Date, nascenca?: EscolhaNascenca) {
    const a = atuais();
    if (!a || ocupadoRef.current) return;
    const ref = refDoFoco(a.folha, a.foco);
    if (!ref) return;
    const minha = prender();
    // Só a ÚLTIMA gravação escreve na linha de estado
    const ultima = () => vezRef.current === minha;
    limparEstado();
    setAviso({ tom: "espera", texto: tx("hoje_a_guardar", "A guardar…") });
    try {
      const r = await gravarRegisto({
        projetoId: a.folha.id,
        ref,
        acao,
        confirmadas,
        linhaDeNascenca: nascenca,
        userId,
        agora: instante,
        // Mal fica gravado neste aparelho (antes do envio, que sem rede demora):
        // a hora já está no ecrã, o "Anular" à mão e os botões soltos.
        aoGuardar: (g) => {
          leituraRef.current++;
          porGravada(g.projeto, focarLinha(g.projeto, g.indice));
          setAviso({ tom: "espera", texto: tx("hoje_a_enviar", "Guardado neste aparelho. A enviar…") });
          armarAnular(g.anular);
          soltar(minha);
        },
      });
      if (r.estado === "enviado" || r.estado === "local") {
        // (A folha gravada já entrou no ecrã no aoGuardar. Pô-la outra vez
        // agora, depois do envio, podia tapar uma cópia mais fresca que uma
        // leitura trouxe entretanto.)
        if (ultima()) {
          if (aindaEm(r.projeto.id, r.linha.data)) {
            setAviso(
              r.estado === "enviado"
                ? { tom: "ok", texto: tx("hoje_guardado", "Guardado") }
                : { tom: "local", texto: tx("hoje_guardado_local", "Guardado neste aparelho. É enviado quando abrires a app com rede.") }
            );
          } else {
            // A pessoa já está noutra folha ou noutro dia: "Guardado" ali
            // dizia-o da linha errada. Não se diz nada.
            setAviso((x) => (x?.tom === "espera" ? null : x));
          }
        }
      } else if (r.estado === "alterado") {
        // Nada foi escrito: a folha que o ecrã mostrava já não era a de agora.
        // (Primeiro relê-se: se a folha saiu, o ecrã muda de folha e limpa a
        // linha de estado — o aviso tem de vir depois, para explicar o salto.)
        await carregar("manter");
        setAviso({
          tom: "erro",
          texto:
            r.motivo === "sem_folha" || r.motivo === "arquivada" || r.motivo === "paga" || r.motivo === "aprovada"
              ? tx("hoje_folha_saiu", "Esta folha já não está disponível. Não foi escrito nada.")
              : tx("hoje_alterado", "A folha mudou entretanto. Não foi escrito nada: confirma as horas e tenta de novo."),
        });
      } else if (r.estado === "recusado") {
        // A folha lida na hora de gravar pede outra coisa (uma pergunta nova,
        // a hora escrita à mão…): mostra-se essa folha e segue-se o que ela pede.
        leituraRef.current++;
        mudarVista((v) => {
          if (!v) return v;
          const folhas = v.folhas.map((p) => (p.id === r.projeto.id ? r.projeto : p));
          return { ...v, folhas, ...(v.foco && v.projetoId === r.projeto.id ? { foco: refocar(r.projeto, v.foco) } : {}) };
        });
        setAviso(null);
        soltar(minha);
        const nec = r.necessidade;
        const semFaltas = nec.tipo === "direto" || (nec.tipo === "confirmar" && !perguntasEmFalta(nec, confirmadas, nascenca).length);
        if (semFaltas) {
          // (não devia acontecer: recusar sem faltar nada — não se insiste sozinho)
          setAviso({ tom: "erro", texto: tx("hoje_erro", "Não foi possível guardar. Tenta de novo.") });
        } else {
          seguir(nec, acao, confirmadas, new Date(), nascenca);
        }
      } else {
        await carregar("manter");
        setAviso({ tom: "erro", texto: tx("hoje_erro", "Não foi possível guardar. Tenta de novo.") });
      }
    } finally {
      soltar(minha);
    }
  }

  async function anular() {
    const a = anulavel;
    if (!a || ocupadoRef.current) return;
    const minha = prender();
    const ultima = () => vezRef.current === minha;
    limparEstado();
    setAviso({ tom: "espera", texto: tx("hoje_a_anular", "A anular…") });
    try {
      const r = await anularRegisto({
        anulacao: a,
        userId,
        aoGuardar: (projeto, indice) => {
          leituraRef.current++;
          // A linha voltou ao que era; se tinha sido criada pela escrita, saiu
          // — e se a escrita lhe tinha mudado a data ("usar esse dia"), voltou
          // à data com que nasceu. O ecrã fica no dia que se estava a marcar.
          porGravada(projeto, focoDepoisDeAnular(projeto, a, indice));
          setAviso({ tom: "espera", texto: tx("hoje_anulado_a_enviar", "Anulado neste aparelho. A enviar…") });
          soltar(minha);
        },
      });
      if (r.estado === "enviado" || r.estado === "local") {
        // (como na gravação: nem a folha outra vez, nem "Anulado" noutro sítio)
        if (ultima()) {
          if (aindaEm(r.projeto.id, a.escrito.data)) {
            setAviso(
              r.estado === "enviado"
                ? { tom: "ok", texto: tx("hoje_anulado", "Anulado") }
                : { tom: "local", texto: tx("hoje_anulado_local", "Anulado neste aparelho. É enviado quando abrires a app com rede.") }
            );
          } else {
            setAviso((x) => (x?.tom === "espera" ? null : x));
          }
        }
      } else if (r.estado === "alterado") {
        await carregar("manter");
        setAviso({ tom: "erro", texto: tx("hoje_anular_alterado", "A folha mudou entretanto. Não foi anulado.") });
      } else {
        await carregar("manter");
        setAviso({ tom: "erro", texto: tx("hoje_erro_anular", "Não foi possível anular. Abre a folha para confirmar as horas.") });
      }
    } finally {
      soltar(minha);
    }
  }

  /* ───────────────────────── Diálogos ───────────────────────── */

  /** Os minutos da pergunta da Saída de ontem com a conta de AGORA (o relógio anda com a pergunta aberta). */
  const minutosDeOntem = (c: Extract<Confirmacao, { tipo: "saida_de_ontem" }>) => (confirmacaoDe(necSaida, "saida_de_ontem") ?? c).minutos;

  /** O texto de uma pergunta e as saídas dela. `acao` = a escrita que a levantou. */
  function textoPergunta(c: Confirmacao, acao: AcaoRegisto): Pergunta {
    const continuar = tx("hoje_conf_continuar", "Continuar");
    const substituir = tx("hoje_conf_substituir_sim", "Substituir");
    switch (c.tipo) {
      case "outro_mes":
        return {
          texto: tx("hoje_conf_outro_mes", "Esta folha é de {{mes}}. Acrescentar o dia {{data}} a esta folha?", {
            mes: mesAno(c.mes, c.ano),
            data: diaMesAno(c.data),
          }),
          sim: tx("hoje_conf_acrescentar", "Acrescentar"),
          outras: [],
        };
      case "folga":
        return { texto: tx("hoje_conf_folga", "Este dia é folga. Com horas passa a ser pago a dobrar. Continuar?"), sim: continuar, outras: [] };
      case "substituir":
        return {
          texto: tx("hoje_conf_substituir", "Este dia já tem {{inicio}}–{{fim}} na folha. Substituir?", { inicio: c.inicio, fim: c.fim }),
          sim: substituir,
          outras: [],
        };
      case "entrada_ja_marcada":
        // No acerto à mão (a linha de outro dia, com a Entrada marcada) nada é
        // apagado sozinho: o que se pergunta é se é mesmo a Entrada DESSE dia
        // que se quer mudar — "marcar outra vez apaga a Saída" era mentira ali.
        if (acao.tipo === "manual") {
          return {
            texto: tx("hoje_conf_entrada_outro_dia", "Este dia ({{data}}) não é hoje e já tem a Entrada marcada às {{inicio}}. Mudar a Entrada deste dia?", {
              data: diaMes(foco?.data ?? ""),
              inicio: c.inicio || "…",
            }),
            sim: continuar,
            outras: [],
          };
        }
        return c.fim
          ? {
              texto: tx("hoje_conf_entrada_apaga", "Este dia já tem {{inicio}}–{{fim}} registado. Marcar a Entrada outra vez apaga a Saída. Continuar?", {
                inicio: c.inicio || "…",
                fim: c.fim,
              }),
              sim: continuar,
              outras: [],
            }
          : { texto: tx("hoje_conf_entrada", "A Entrada já está marcada às {{inicio}}. Substituir?", { inicio: c.inicio }), sim: substituir, outras: [] };
      case "saida_ja_marcada":
        return { texto: tx("hoje_conf_saida", "A Saída já está marcada às {{fim}}. Substituir?", { fim: c.fim }), sim: substituir, outras: [] };
      case "entrada_por_omissao":
        // "Saída agora" num dia cuja Entrada ninguém marcou: as 08:00 são só
        // a hora com que a folha nasce. Confirmar grava a Saída; senão, as horas à mão.
        return {
          texto: tx("hoje_conf_entrada_omissao", "A Entrada deste dia está como {{inicio}}, a hora com que a folha nasce. Está certa?", { inicio: c.inicio }),
          sim: tx("hoje_conf_entrada_omissao_sim", "Está certa"),
          outras: [{ rotulo: tx("hoje_conf_escrever_horas", "Escrever as horas"), aoTocar: escreverAsHoras }],
        };
      case "saida_de_ontem":
        // "Saída agora" de manhã numa linha de ontem: quase sempre é a Saída de
        // ontem que ficou por marcar. Diz-se o turno que ia ficar escrito;
        // confirmar grava a hora de agora, senão escreve-se a hora a que se saiu.
        return {
          texto: tx("hoje_conf_saida_ontem", "A Entrada foi ontem às {{inicio}}. Marcar a Saída agora dá {{duracao}} de turno.", {
            inicio: c.inicio,
            duracao: formatarDuracao(minutosDeOntem(c)),
          }),
          sim: tx("hoje_saida_agora", "Saída agora"),
          outras: [{ rotulo: tx("hoje_escrever_hora", "Escrever a hora"), aoTocar: escreverASaida }],
        };
      case "linha_de_nascenca": {
        // A folha só tem a linha com que nasceu, de outro dia. Duas respostas,
        // nenhuma mais "certa" do que a outra — por isso vão as duas por cima,
        // iguais, e ao lado do Cancelar não fica nenhuma.
        const v = { data: diaMes(c.data), inicio: c.inicio, fim: c.fim, novo: diaMes(foco?.data ?? "") };
        return {
          texto: tx("hoje_conf_nascenca", "Esta folha só tem o dia {{data}}, ainda com as horas com que nasceu ({{inicio}}–{{fim}}). Se não trabalhaste nesse dia, muda-o para {{novo}}. Se acrescentares o dia {{novo}}, o dia {{data}} continua na folha e é pago.", v),
          sim: null,
          outras: [
            { rotulo: tx("hoje_conf_nascenca_usar", "Mudar esse dia para {{novo}}", v), aoTocar: () => responder("usar") },
            { rotulo: tx("hoje_conf_nascenca_acrescentar", "Acrescentar o dia {{novo}}", v), aoTocar: () => responder("acrescentar") },
          ],
        };
      }
    }
  }

  /** A outra saída da pergunta da Entrada por omissão: não está certa — acertam-se as duas horas à mão. */
  function escreverAsHoras() {
    const d = dialogoRef.current;
    if (!d || d.tipo !== "pergunta" || alvoMudou(d)) return;
    // A Saída que a pessoa acabou de pedir fica já escrita no campo (a hora
    // deste toque) — senão o campo trazia o fim com que a folha nasceu, e
    // acertar só a Entrada gravava um 18:00 que ninguém marcou.
    const fim = d.acao.tipo === "saida" ? horaDe(new Date()) : undefined;
    setDialogo(null);
    abrirAcerto({
      campo: "inicio",
      fim,
      nota: fim
        ? tx("hoje_acerto_entrada_omissao", "Escreve a hora a que entraste. A Saída fica às {{fim}}, a hora de agora.", { fim })
        : undefined,
    });
  }

  /** A outra saída da pergunta da Saída de ontem: não foi agora — escreve-se a hora a que se saiu. */
  function escreverASaida() {
    const d = dialogoRef.current;
    if (!d || d.tipo !== "pergunta" || alvoMudou(d)) return;
    const c = d.confirmacoes.find((x): x is Extract<Confirmacao, { tipo: "saida_de_ontem" }> => x.tipo === "saida_de_ontem");
    setDialogo(null);
    abrirAcerto({
      campo: "fim",
      nota: c ? tx("hoje_acerto_longo", "A Entrada foi há {{duracao}}. Escreve a hora a que saíste.", { duracao: formatarDuracao(minutosDeOntem(c)) }) : undefined,
    });
  }

  /**
   * A resposta que deixa a escrita seguir: o "sim" ou, na pergunta da linha de
   * nascença, uma das duas escolhas (que fica guardada até à gravação).
   */
  function responder(escolha?: EscolhaNascenca) {
    const d = dialogoRef.current;
    if (!d || d.tipo !== "pergunta" || alvoMudou(d)) return;
    const nascenca = escolha ?? d.nascenca;
    if (d.i < d.confirmacoes.length - 1) {
      setDialogo({ ...d, i: d.i + 1, nascenca });
      return;
    }
    const a = atuais();
    if (!a) {
      setDialogo(null);
      return;
    }
    // A hora que se escreve é a deste "sim" — é agora que a pessoa se
    // compromete. E volta-se a classificar: entre a pergunta e a resposta a
    // folha (ou o relógio) pode ter mudado o que é preciso.
    const instante = new Date();
    const todas = [...d.jaConfirmadas, ...d.confirmacoes.map((c) => c.tipo)];
    const nec = necessidadeDoRegisto(a.folha, a.foco, d.acao, instante);
    // Respondeu-se à pergunta da linha de nascença e ela já não se põe (a
    // folha mudou por baixo): seguir com a escolha acrescentava uma linha que
    // ninguém pediu. Fecha-se sem escrever nada, como no alvoMudou.
    if (nascencaDeixouDeSePor(todas, nec)) {
      setDialogo(null);
      setAviso({ tom: "erro", texto: tx("hoje_alterado", "A folha mudou entretanto. Não foi escrito nada: confirma as horas e tenta de novo.") });
      return;
    }
    seguir(nec, d.acao, todas, instante, nascenca);
  }

  function escreverHora(campo: "inicio" | "fim", texto: string) {
    const d = dialogoRef.current;
    if (!d || d.tipo !== "acerto") return;
    // A máscara do editor da folha: "0845" → "08:45". A apagar não repõe os
    // dois pontos, senão nunca se conseguia apagar para trás deles.
    const apagando = texto.length < d[campo].length;
    setDialogo({ ...d, [campo]: mascararHora(texto, apagando), erro: undefined });
  }

  function guardarAcerto() {
    const d = dialogoRef.current;
    const a = atuais();
    if (!d || d.tipo !== "acerto" || !a || ocupadoRef.current) return;
    if (alvoMudou(d)) return;
    const inicio = normalizarHora(d.inicio);
    const fim = normalizarHora(d.fim);
    if (inicio == null || fim == null) {
      setDialogo({ ...d, erro: tx("hoje_acerto_invalida", "Hora inválida. Escreve, por exemplo, 08:30.") });
      return;
    }
    // Uma linha só com as horas de nascença abre com os campos vazios; guardar
    // sem escrever nada não é "apagar as horas" — fecha-se e não se escreve.
    const sit = situacaoDoFoco(a.folha, a.foco);
    if (acertoVazioPorRegistar(sit.tipo === "linha" ? sit.linha : null, inicio, fim)) {
      setDialogo(null);
      return;
    }
    const acao: AcaoRegisto = { tipo: "manual", inicio, fim };
    const instante = new Date();
    const nec = necessidadeDoRegisto(a.folha, a.foco, acao, instante);
    if (nec.tipo === "impedido") {
      // O que se resolve nos próprios campos fica dito ao pé deles
      if (nec.motivo === "sem_alteracao") setDialogo(null);
      else if (nec.motivo === "falta_entrada") setDialogo({ ...d, erro: tx("hoje_acerto_falta_inicio", "Falta a hora de início.") });
      else if (nec.motivo === "duracao_zero") setDialogo({ ...d, erro: tx("hoje_duracao_zero", "O início e o fim não podem ser iguais.") });
      else if (nec.motivo === "hora_invalida") setDialogo({ ...d, erro: tx("hoje_acerto_invalida", "Hora inválida. Escreve, por exemplo, 08:30.") });
      else if (nec.motivo === "apagar_na_folha") setDialogo({ ...d, erro: tx("hoje_apagar_na_folha", "Não dá para deixar o dia sem horas. Para o tirar, remove-o na folha.") });
      else seguir(nec, acao, [], instante);
      return;
    }
    seguir(nec, acao, [], instante);
  }

  /* ───────────────────────── Saídas cedo ───────────────────────── */

  const fechar = () => {
    // A meio de uma gravação não se sai: a folha ainda não ficou escrita
    if (ocupadoRef.current) return;
    // Aberto por uma notificação ou pelo atalho da PWA não há para onde voltar
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  /** "Abrir a folha" — só com a gravação feita: a meio dela, o editor abria com a cópia de antes. */
  const abrirAFolha = (id: string) => {
    if (ocupadoRef.current) return;
    router.push(`/projects/${id}`);
  };

  if (loading) {
    return (
      <SafeAreaView style={[s.raiz, s.centro]}>
        <ActivityIndicator color={COLORS.accent} />
      </SafeAreaView>
    );
  }
  if (!session) return <Redirect href="/auth/login" />;

  const cabecalho = (
    <View style={s.cabecalho}>
      <Pressable
        onPress={fechar}
        disabled={ocupado}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityState={{ disabled: ocupado }}
        style={[s.voltar, ocupado && { opacity: 0.6 }]}
      >
        <Text style={s.voltarTexto} numberOfLines={1}>
          ‹ {tx("back", "Voltar")}
        </Text>
      </Pressable>
      <Text style={s.titulo} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {tx("hoje_title", "Registo rápido")}
      </Text>
      <View style={{ width: 84 }} />
    </View>
  );

  if (vista === undefined) {
    return (
      <SafeAreaView style={s.raiz}>
        {cabecalho}
        <View style={[s.centro, { flex: 1 }]}>
          <ActivityIndicator color={COLORS.accent} />
          <Text style={s.notaCentro}>{tx("loading", "A carregar…")}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (vista === null) {
    return (
      <SafeAreaView style={s.raiz}>
        {cabecalho}
        <View style={[s.centro, s.vazio]}>
          <Text style={s.vazioTitulo}>{tx("hoje_erro_ler", "Não foi possível abrir as tuas folhas.")}</Text>
          <Pressable onPress={() => refrescar("inicio")} accessibilityRole="button" style={({ pressed }) => [s.botaoCheio, pressed && s.premido]}>
            <Text style={s.botaoCheioTexto}>{tx("hoje_tentar", "Tentar de novo")}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // Sem nenhuma folha onde registar (a de exemplo e as arquivadas não contam):
  // primeiro cria-se a folha, pelo caminho de sempre. Este ecrã nunca cria uma.
  if (!folha || !foco || !situacao) {
    return (
      <SafeAreaView style={s.raiz}>
        {cabecalho}
        <View style={[s.centro, s.vazio]}>
          <Ionicons name="document-text-outline" size={40} color={COLORS.sub} />
          <Text style={s.vazioTitulo}>{tx("hoje_sem_folhas_title", "Cria primeiro uma folha")}</Text>
          <Text style={s.vazioTexto}>
            {tx(
              "hoje_sem_folhas_msg",
              "O registo rápido marca a entrada e a saída nos dias de uma folha que já existe. Cria a folha nos Projetos e volta aqui."
            )}
          </Text>
          <Pressable onPress={() => router.push("/projects")} accessibilityRole="button" style={({ pressed }) => [s.botaoCheio, pressed && s.premido]}>
            <Text style={s.botaoCheioTexto}>{tx("hoje_ir_projetos", "Ir para os Projetos")}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  /* ───────────────────────── Desenho ───────────────────────── */

  const [diaSemana, diaEMes] = dataEmDuasLinhas(foco.data, lang);
  const eHoje = foco.data === hoje;
  const eOntem = foco.data === andarData(hoje, -1);
  const passo = proximoPasso(situacao);
  const abertos = turnosAbertos(vista.folhas, agora);
  const outrasComODia = situacao.tipo === "fora_da_semana" ? folhasComData(vista.folhas, foco.data).filter((p) => p.id !== folha.id) : [];

  // O estado do dia, por palavras
  let estadoTexto: string;
  let estadoNota: string | null = null;
  let estadoCor: string = COLORS.sub;
  if (situacao.tipo === "varias") {
    estadoTexto = tx("hoje_varias", "Há mais de uma linha neste dia. Escolhe uma na lista.");
    estadoCor = COLORS.text;
  } else if (situacao.tipo === "fora_da_semana") {
    estadoTexto = tx("hoje_fora_semana", "Este dia não faz parte desta semana.");
    estadoNota = tx("hoje_fora_semana_sub", "Muda para a folha dessa semana ou cria uma folha nova.");
    estadoCor = COLORS.text;
  } else if (situacao.tipo === "falta") {
    estadoTexto = tx("hoje_por_registar", "Por registar");
    estadoNota = tx("hoje_sem_linha", "Este dia ainda não está na folha. Ao marcar a Entrada, passa a estar.");
  } else if (situacao.linha.semTrabalho) {
    estadoTexto = tx("hoje_dia_sem_trabalho", "Este dia está marcado como dia sem trabalho. Muda-o na folha.");
  } else {
    estadoTexto = estadoDaLinha(situacao.linha, tLivre);
    if (situacao.linha.estado === "em_curso") {
      estadoCor = VERDE;
      const min = minutosDesdeEntrada({ data: situacao.linha.data, inicio: situacao.linha.inicio }, agora);
      if (min != null && min > 0) estadoTexto += ` · ${formatarDuracao(min)}`;
    } else if (situacao.linha.estado === "completo") {
      estadoCor = COLORS.text;
      if (situacao.linha.porOmissao) estadoNota = tx("hoje_predefinidas", "São as horas com que a folha nasce. Ainda não registaste este dia.");
    }
  }

  // Os dois botões grandes: o que fazem agora e o que mostram
  const botao = (nec: Necessidade | null, acao: "entrada" | "saida") => {
    const curto = acao === "entrada" ? tx("hoje_entrada", "Entrada") : tx("hoje_saida", "Saída");
    const comAgora = acao === "entrada" ? tx("hoje_entrada_agora", "Entrada agora") : tx("hoje_saida_agora", "Saída agora");
    if (!nec || nec.tipo === "impedido") {
      const dica =
        nec?.tipo === "impedido" && nec.motivo === "falta_entrada"
          ? tx("hoje_falta_entrada", "Marca primeiro a Entrada.")
          : nec?.tipo === "impedido" && nec.motivo === "duracao_zero"
            ? tx("hoje_saida_mesmo_minuto", "A Entrada foi marcada agora mesmo.")
            : null;
      return { rotulo: comAgora, hora: null as string | null, dica, ativo: false };
    }
    // Não se escreve "agora" (outro dia, turno com mais de 20 h…): o botão abre o acerto à mão
    if (nec.tipo === "pedir_hora") return { rotulo: curto, hora: null, dica: tx("hoje_escrever_hora", "Escrever a hora"), ativo: true };
    // A Saída de manhã numa linha de ontem: o toque pergunta primeiro (agora,
    // ou a hora a que se saiu) — o botão não promete a hora de agora.
    const deOntem = acao === "saida" ? confirmacaoDe(nec, "saida_de_ontem") : null;
    if (deOntem) {
      return { rotulo: curto, hora: null, dica: tx("hoje_entrada_de_ontem", "Entrada de ontem às {{inicio}}", { inicio: deOntem.inicio }), ativo: true };
    }
    return { rotulo: comAgora, hora: horaDe(agora), dica: null, ativo: true };
  };
  const bEntrada = botao(necEntrada, "entrada");
  const bSaida = botao(necSaida, "saida");

  const pergunta = dialogo?.tipo === "pergunta" ? textoPergunta(dialogo.confirmacoes[dialogo.i], dialogo.acao) : null;
  const acerto = dialogo?.tipo === "acerto" ? dialogo : null;
  // A duração do que está escrito no acerto, para se ver o que vai ficar
  // (um fim antes do início é lido como "acaba no dia seguinte")
  let acertoDuracao: string | null = null;
  if (acerto) {
    const i = normalizarHora(acerto.inicio);
    const f = normalizarHora(acerto.fim);
    const min = i && f ? duracaoMin(i, f) : null;
    if (min != null && min > 0 && i && f) {
      acertoDuracao =
        acabaNoDiaSeguinte(i, f)
          ? tx("hoje_acerto_duracao_seguinte", "Duração: {{duracao}} (acaba no dia seguinte)", { duracao: formatarDuracao(min) })
          : tx("hoje_acerto_duracao", "Duração: {{duracao}}", { duracao: formatarDuracao(min) });
    }
  }

  const corAviso = aviso?.tom === "ok" ? VERDE : aviso?.tom === "local" ? AMBAR : aviso?.tom === "erro" ? COLORS.danger : COLORS.sub;
  const mao = Platform.OS === "web" ? ({ cursor: "pointer" } as any) : null;

  return (
    <SafeAreaView style={s.raiz}>
      {cabecalho}
      <ScrollView contentContainerStyle={s.rolo} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={s.coluna}>
          {/* ── A folha: a última usada à frente, as anteriores a deslizar ── */}
          <Text style={s.rotuloSeccao}>{tx("hoje_folha", "Folha")}</Text>
          <SeletorDeFolhas
            folhas={vista.folhas}
            escolhida={folha.id}
            emCurso={new Set(abertos.map((a) => a.projetoId))}
            onEscolher={(id) => escolherFolha(id)}
            estilos={s}
            corTexto={COLORS.text}
            lang={lang}
            tx={tx}
            tLivre={tLivre}
            mao={mao}
          />

          {/* ── O dia ── */}
          <View style={s.cartaoDia}>
            <View style={s.linhaData}>
              <Pressable
                onPress={() => irParaData(andarData(foco.data, -1))}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={tx("hoje_dia_anterior", "Dia anterior")}
                style={({ pressed }) => [s.seta, mao, pressed && s.premido]}
              >
                <Ionicons name="chevron-back" size={22} color={COLORS.text} />
              </Pressable>
              <View style={s.dataCentro}>
                <Text style={s.data} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} accessibilityLabel={dataLonga(foco.data, lang)}>
                  {diaSemana}
                </Text>
                {!!diaEMes && (
                  <Text style={s.dataDia} numberOfLines={1} importantForAccessibility="no" aria-hidden>
                    {diaEMes}
                  </Text>
                )}
                <View style={s.etiquetas}>
                  {eHoje && <Etiqueta texto={tx("hoje_hoje", "Hoje")} cor={COLORS.text} cheia />}
                  {eOntem && <Etiqueta texto={tx("hoje_ontem", "Ontem")} cor={COLORS.text} />}
                  {!eHoje && !eOntem && <Etiqueta texto={diaMesAno(foco.data)} cor={COLORS.sub} />}
                  {linha?.folga && <Etiqueta texto={tx("hoje_folga", "Folga")} cor={COR_FORMATO.cinema} />}
                  {linha?.feriado && <Etiqueta texto={tx("hoje_feriado", "Feriado")} cor={COR_FORMATO.publicidade} />}
                </View>
              </View>
              <Pressable
                onPress={() => irParaData(andarData(foco.data, 1))}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={tx("hoje_dia_seguinte", "Dia seguinte")}
                style={({ pressed }) => [s.seta, mao, pressed && s.premido]}
              >
                <Ionicons name="chevron-forward" size={22} color={COLORS.text} />
              </Pressable>
            </View>

            {!eHoje && (
              <Pressable onPress={() => irParaData(hoje)} accessibilityRole="button" style={({ pressed }) => [s.irHoje, mao, pressed && s.premido]}>
                <Ionicons name="return-down-back" size={14} color={COLORS.text} />
                <Text style={s.irHojeTexto}>{tx("hoje_voltar_hoje", "Voltar a hoje")}</Text>
              </Pressable>
            )}

            <Text style={[s.estado, { color: estadoCor }]}>{estadoTexto}</Text>
            {estadoNota && <Text style={s.estadoNota}>{estadoNota}</Text>}

            {/* Cinema, dia de outra semana: nunca se cria a linha — muda-se de folha ou cria-se a dessa semana */}
            {situacao.tipo === "fora_da_semana" && (
              <View style={{ marginTop: 10 }}>
                {outrasComODia.map((p) => (
                  <Pressable
                    key={p.id}
                    onPress={() => escolherFolha(p.id, foco.data)}
                    accessibilityRole="button"
                    style={({ pressed }) => [s.botaoLinha, mao, pressed && s.premido]}
                  >
                    <Text style={s.botaoLinhaTexto} numberOfLines={1}>
                      {tx("hoje_mudar_para", "Mudar para {{folha}}", { folha: nomeDaFolha(p, lang, tLivre) })}
                    </Text>
                  </Pressable>
                ))}
                <Pressable onPress={() => router.push("/projects")} accessibilityRole="button" style={({ pressed }) => [s.botaoLinha, mao, pressed && s.premido]}>
                  <Text style={s.botaoLinhaTexto}>{tx("hoje_criar_folha", "Criar uma folha nova")}</Text>
                </Pressable>
              </View>
            )}

            {/* As horas do dia: tocar acerta-as à mão */}
            {podeAcertar && (
              <View style={s.horas}>
                {(["inicio", "fim"] as const).map((campo) => {
                  const valor = linha ? linha[campo] : "";
                  return (
                    <Pressable
                      key={campo}
                      onPress={() => abrirAcerto({ campo })}
                      disabled={ocupado}
                      accessibilityRole="button"
                      accessibilityLabel={`${campo === "inicio" ? tx("hoje_inicio", "Início") : tx("hoje_fim", "Fim")}: ${valor || "—"}. ${tx("hoje_acerto_title", "Acertar as horas")}`}
                      style={({ pressed }) => [s.hora, mao, pressed && s.premido]}
                    >
                      <Text style={s.horaRotulo}>{campo === "inicio" ? tx("hoje_inicio", "Início") : tx("hoje_fim", "Fim")}</Text>
                      <View style={{ flexDirection: "row", alignItems: "center" }}>
                        {/* as horas com que a folha nasce, que ninguém registou, vão apagadas (o acerto abre vazio) */}
                        <Text style={[s.horaValor, (!valor || linha?.porOmissao) && { color: COLORS.sub }]}>{valor || "--:--"}</Text>
                        <Ionicons name="create-outline" size={16} color={COLORS.sub} style={{ marginLeft: 8 }} />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Um toque grava. O que vai em destaque é o passo seguinte. */}
            <View style={s.botoes}>
              <BotaoGrande {...bEntrada} destaque={passo === "entrada"} ocupado={ocupado} onPress={() => pedir({ tipo: "entrada" })} estilos={s} cores={COLORS} mao={mao} />
              <BotaoGrande {...bSaida} destaque={passo === "saida"} ocupado={ocupado} onPress={() => pedir({ tipo: "saida" })} estilos={s} cores={COLORS} mao={mao} />
            </View>

            {/* O que aconteceu à gravação, e o "Anular" enquanto dura */}
            <View style={s.avisoLinha} accessibilityLiveRegion="polite">
              {aviso?.tom === "espera" && <ActivityIndicator size="small" color={COLORS.sub} style={{ marginRight: 8 }} />}
              {aviso && aviso.tom !== "espera" && (
                <Ionicons
                  name={aviso.tom === "ok" ? "checkmark-circle" : aviso.tom === "local" ? "cloud-offline-outline" : "alert-circle-outline"}
                  size={18}
                  color={corAviso}
                  style={{ marginRight: 6 }}
                />
              )}
              <Text style={[s.avisoTexto, { color: corAviso }]}>{aviso?.texto ?? " "}</Text>
              {anulavel && (
                <Pressable onPress={anular} disabled={ocupado} hitSlop={8} accessibilityRole="button" style={({ pressed }) => [s.anular, mao, pressed && s.premido]}>
                  <Ionicons name="arrow-undo" size={15} color={COLORS.text} />
                  <Text style={s.anularTexto}>{tx("hoje_anular", "Anular")}</Text>
                </Pressable>
              )}
            </View>
          </View>

          {/* ── Todos os dias da folha: tocar foca exatamente essa linha ── */}
          <Text style={s.rotuloSeccao}>{tx("hoje_dias_da_folha", "Dias desta folha")}</Text>
          <View style={s.lista}>
            {linhas.map((l, n) => {
              const focada = foco.estado === "linha" && foco.indice === l.indice;
              // dia com várias linhas e nenhuma escolhida: as candidatas ficam assinaladas
              const candidata = foco.estado === "varias" && l.data === foco.data;
              // Só as horas com que a folha nasce, sem marca: ninguém registou
              // este dia — não pode parecer um dia trabalhado.
              const porRegistar = l.porOmissao && !l.semTrabalho;
              return (
                <Pressable
                  key={`${l.indice}-${l.data}`}
                  onPress={() => tocarLinha(l.indice)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: focada }}
                  style={({ pressed, hovered }: any) => [
                    s.linhaDia,
                    n > 0 && s.linhaDiaSeparada,
                    (focada || candidata) && s.linhaDiaFocada,
                    Platform.OS === "web" && hovered && !focada && { backgroundColor: COLORS.bg },
                    mao,
                    pressed && s.premido,
                  ]}
                >
                  <View style={[s.marca, focada && { backgroundColor: COLORS.text }, candidata && { backgroundColor: AMBAR }]} />
                  <Text style={[s.linhaData2, l.data === hoje && { fontWeight: "900" }]} numberOfLines={1}>
                    {diaDaSemanaCurto(l.data, lang)} {diaMes(l.data)}
                  </Text>
                  <Text
                    style={[
                      s.linhaHoras,
                      l.estado === "em_curso" && { color: VERDE },
                      (l.estado === "por_registar" || porRegistar) && { color: COLORS.sub },
                    ]}
                    numberOfLines={1}
                  >
                    {horasDaLinha(l)}
                  </Text>
                  <View style={s.linhaEtiquetas}>
                    {porRegistar && <Etiqueta texto={tx("hoje_por_registar", "Por registar")} cor={COLORS.sub} />}
                    {l.folga && <Etiqueta texto={tx("hoje_folga", "Folga")} cor={COR_FORMATO.cinema} />}
                    {l.feriado && <Etiqueta texto={tx("hoje_feriado", "Feriado")} cor={COR_FORMATO.publicidade} />}
                    {l.semTrabalho && <Etiqueta texto={tx("hoje_sem_trabalho", "Sem trabalho")} cor={COLORS.sub} />}
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* ── O resto faz-se na folha ── */}
          <Pressable
            onPress={() => abrirAFolha(folha.id)}
            disabled={ocupado}
            accessibilityRole="button"
            accessibilityState={{ disabled: ocupado }}
            style={({ pressed }) => [s.abrirFolha, mao, ocupado && { opacity: 0.6 }, pressed && s.premido]}
          >
            <Ionicons name="document-text-outline" size={20} color={COLORS.text} style={{ marginRight: 10 }} />
            <View style={{ flex: 1 }}>
              <Text style={s.abrirFolhaTexto}>{tx("hoje_abrir_folha", "Abrir a folha")}</Text>
              <Text style={s.abrirFolhaSub}>
                {cinema
                  ? tx("hoje_abrir_folha_sub_cinema", "Refeições, horas extra, folgas e o resto fecham-se na folha.")
                  : tx("hoje_abrir_folha_sub", "Refeições, horas extra, material e o resto fecham-se na folha.")}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.sub} />
          </Pressable>
        </View>
      </ScrollView>

      {/* UM só Modal para as perguntas e para o acerto à mão: passar do acerto
          para a pergunta troca o conteúdo, não fecha um Modal para abrir outro
          (no iOS, o segundo aberto a meio da saída do primeiro pode não aparecer). */}
      <Modal transparent animationType="fade" visible={!!dialogo} onRequestClose={() => setDialogo(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
          <Pressable style={s.fundo} onPress={() => setDialogo(null)} accessible={false}>
            <Pressable style={s.caixa} onPress={() => {}} accessible={false}>
              {pergunta && (
                <>
                  <Text style={s.caixaTitulo}>
                    {dataLonga(foco.data, lang)} · {nomeDaFolha(folha, lang, tLivre)}
                  </Text>
                  <Text style={s.caixaTexto}>{pergunta.texto}</Text>
                  {pergunta.outras.map((o, n) => (
                    <Pressable
                      key={o.rotulo}
                      onPress={o.aoTocar}
                      accessibilityRole="button"
                      style={({ pressed }) => [s.botaoLinha, n === 0 && { marginTop: 14 }, mao, pressed && s.premido]}
                    >
                      <Text style={[s.botaoLinhaTexto, { textAlign: "center" }]}>{o.rotulo}</Text>
                    </Pressable>
                  ))}
                  <View style={s.caixaBotoes}>
                    <Pressable onPress={() => setDialogo(null)} accessibilityRole="button" style={({ pressed }) => [s.caixaNao, mao, pressed && s.premido]}>
                      <Text style={s.caixaNaoTexto}>{tx("cancel", "Cancelar")}</Text>
                    </Pressable>
                    {pergunta.sim != null && (
                      <Pressable onPress={() => responder()} accessibilityRole="button" style={({ pressed }) => [s.caixaSim, mao, pressed && s.premido]}>
                        <Text style={s.caixaSimTexto}>{pergunta.sim}</Text>
                      </Pressable>
                    )}
                  </View>
                </>
              )}
              {acerto && (
                <>
                  <Text style={s.caixaTitulo}>{tx("hoje_acerto_title", "Acertar as horas")}</Text>
                  <Text style={s.caixaSub}>
                    {dataLonga(foco.data, lang)} · {nomeDaFolha(folha, lang, tLivre)}
                  </Text>
                  {acerto.nota && <Text style={s.caixaNota}>{acerto.nota}</Text>}
                  <View style={s.campos}>
                    {(["inicio", "fim"] as const).map((campo) => (
                      <View key={campo} style={{ flex: 1 }}>
                        <Text style={s.campoRotulo}>{campo === "inicio" ? tx("hoje_inicio", "Início") : tx("hoje_fim", "Fim")}</Text>
                        <TextInput
                          value={acerto[campo]}
                          onChangeText={(v) => escreverHora(campo, v)}
                          placeholder="--:--"
                          placeholderTextColor={COLORS.sub}
                          keyboardType="number-pad"
                          inputMode="numeric"
                          maxLength={5}
                          autoFocus={acerto.campo === campo}
                          selectTextOnFocus
                          returnKeyType="done"
                          onSubmitEditing={guardarAcerto}
                          accessibilityLabel={campo === "inicio" ? tx("hoje_inicio", "Início") : tx("hoje_fim", "Fim")}
                          style={s.campo}
                        />
                      </View>
                    ))}
                  </View>
                  <Text style={[s.caixaAjuda, acerto.erro ? { color: COLORS.danger, fontWeight: "800" } : null]}>
                    {acerto.erro ?? acertoDuracao ?? tx("hoje_acerto_hint", "Só os números: 0830 fica 08:30. Fim vazio = saída por marcar.")}
                  </Text>
                  <View style={s.caixaBotoes}>
                    <Pressable onPress={() => setDialogo(null)} accessibilityRole="button" style={({ pressed }) => [s.caixaNao, mao, pressed && s.premido]}>
                      <Text style={s.caixaNaoTexto}>{tx("cancel", "Cancelar")}</Text>
                    </Pressable>
                    <Pressable onPress={guardarAcerto} accessibilityRole="button" style={({ pressed }) => [s.caixaSim, mao, pressed && s.premido]}>
                      <Text style={s.caixaSimTexto}>{tx("save", "Guardar")}</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </Pressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

/* ───────────────────────── Peças ───────────────────────── */

type Estilos = ReturnType<typeof criarEstilos>;

function Etiqueta({ texto, cor, cheia = false }: { texto: string; cor: string; cheia?: boolean }) {
  return (
    <View style={{ borderRadius: 999, borderWidth: 1, borderColor: cor, backgroundColor: cheia ? cor : "transparent", paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ fontSize: 11, fontWeight: "900", color: cheia ? "#fff" : cor }} numberOfLines={1}>
        {texto}
      </Text>
    </View>
  );
}

/** Os cartões das folhas, a deslizar na horizontal; um toque escolhe. */
function SeletorDeFolhas({
  folhas,
  escolhida,
  emCurso,
  onEscolher,
  estilos: s,
  corTexto,
  lang,
  tx,
  tLivre,
  mao,
}: {
  folhas: ProjectState[];
  escolhida: string;
  emCurso: Set<string>;
  onEscolher: (id: string) => void;
  estilos: Estilos;
  corTexto: string;
  lang: string;
  tx: (k: string, pt: string, o?: Record<string, unknown>) => string;
  tLivre: (k: string, o?: Record<string, unknown>) => string;
  mao: any;
}) {
  const rolo = useRef<ScrollView>(null);
  const sitios = useRef<Record<string, number>>({});
  // A folha escolhida fica sempre à vista (pode não ser a primeira: a que tem
  // um turno aberto, ou a que veio no endereço)
  const mostrar = useCallback((id: string, animado: boolean) => {
    const x = sitios.current[id];
    if (x != null) rolo.current?.scrollTo({ x: Math.max(0, x - 16), animated: animado });
  }, []);
  useEffect(() => {
    mostrar(escolhida, true);
  }, [escolhida, mostrar]);

  const uma = folhas.length === 1;
  return (
    <ScrollView
      ref={rolo}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[s.folhas, uma && { flexGrow: 1 }]}
      style={s.folhasRolo}
      keyboardShouldPersistTaps="handled"
    >
      {folhas.map((p) => {
        const sel = p.id === escolhida;
        const cinema = isCinema(p);
        const cliente = String(p.projeto?.produtora ?? "").trim();
        const formato = cinema ? tx("format_cinema_short", "Cinema") : tx("format_publicidade", "Publicidade");
        const nome = nomeDaFolha(p, lang, tLivre);
        const sub = cliente ? `${cliente} · ${periodoDaFolha(p)}` : periodoDaFolha(p);
        const aDecorrer = emCurso.has(p.id);
        return (
          <Pressable
            key={p.id}
            onPress={() => onEscolher(p.id)}
            onLayout={(e) => {
              sitios.current[p.id] = e.nativeEvent.layout.x;
              if (sel) mostrar(p.id, false);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: sel }}
            // Dito por inteiro: o "Em curso" de baixo guarda sempre o lugar
            // (invisível) e, lido pelos filhos, saía em todas as folhas
            accessibilityLabel={rotuloDaFolha({ formato, nome, sub, emCurso: aDecorrer ? tx("hoje_em_curso", "Em curso") : null })}
            style={({ pressed, hovered }: any) => [
              s.folha,
              uma && { flex: 1, width: undefined },
              sel && s.folhaEscolhida,
              Platform.OS === "web" && hovered && !sel && s.folhaPorCima,
              mao,
              pressed && s.premido,
            ]}
          >
            <View style={s.folhaTopo}>
              <View style={[s.formato, { backgroundColor: cinema ? COR_FORMATO.cinema : COR_FORMATO.publicidade }]}>
                <Text style={s.formatoTexto} numberOfLines={1}>
                  {formato}
                </Text>
              </View>
              {sel && <Ionicons name="checkmark-circle" size={18} color={corTexto} />}
            </View>
            <Text style={s.folhaNome} numberOfLines={1}>
              {nome}
            </Text>
            <Text style={s.folhaSub} numberOfLines={1}>
              {sub}
            </Text>
            <Text
              style={[s.folhaEmCurso, !aDecorrer && { opacity: 0 }]}
              numberOfLines={1}
              importantForAccessibility={aDecorrer ? "auto" : "no"}
              accessibilityElementsHidden={!aDecorrer}
              aria-hidden={!aDecorrer}
            >
              ● {tx("hoje_em_curso", "Em curso")}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function BotaoGrande({
  rotulo,
  hora,
  dica,
  ativo,
  destaque,
  ocupado,
  onPress,
  estilos: s,
  cores,
  mao,
}: {
  rotulo: string;
  /** A hora que um toque escreve; null quando o toque não escreve "agora" */
  hora: string | null;
  dica: string | null;
  ativo: boolean;
  destaque: boolean;
  ocupado: boolean;
  onPress: () => void;
  estilos: Estilos;
  cores: { text: string; bg: string; card: string; sub: string; border: string };
  mao: any;
}) {
  const cheio = destaque && ativo;
  const cor = cheio ? cores.bg : cores.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!ativo || ocupado}
      accessibilityRole="button"
      accessibilityState={{ disabled: !ativo || ocupado }}
      accessibilityLabel={[rotulo, hora, dica].filter(Boolean).join(". ")}
      style={({ pressed }) => [
        s.grande,
        cheio ? { backgroundColor: cores.text, borderColor: cores.text } : { backgroundColor: cores.card, borderColor: ativo ? cores.text : cores.border },
        ativo ? mao : null,
        ocupado && ativo && { opacity: 0.6 },
        pressed && s.premido,
      ]}
    >
      <Text style={[s.grandeRotulo, { color: ativo ? cor : cores.sub }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {rotulo}
      </Text>
      {hora ? (
        <Text style={[s.grandeHora, { color: cor }]} numberOfLines={1}>
          {hora}
        </Text>
      ) : (
        <Text style={[s.grandeDica, { color: ativo ? cor : cores.sub }]} numberOfLines={2}>
          {dica ?? "--:--"}
        </Text>
      )}
    </Pressable>
  );
}

/* ───────────────────────── Estilos ───────────────────────── */

const criarEstilos = (COLORS: { bg: string; card: string; border: string; text: string; sub: string; accent: string; danger: string; shadow: string }) =>
  StyleSheet.create({
    raiz: { flex: 1, backgroundColor: COLORS.bg },
    centro: { alignItems: "center", justifyContent: "center" },
    notaCentro: { color: COLORS.sub, marginTop: 10, fontSize: 14 },
    premido: { opacity: 0.7 },

    cabecalho: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 10,
      width: "100%",
      maxWidth: 640,
      alignSelf: "center",
    },
    voltar: { width: 84, ...(Platform.OS === "web" ? ({ cursor: "pointer" } as any) : {}) },
    voltarTexto: { color: COLORS.text, fontSize: 15, fontWeight: "800", opacity: 0.9 },
    titulo: { color: COLORS.text, fontSize: 22, fontWeight: "900", letterSpacing: -0.2, flexShrink: 1, textAlign: "center" },

    rolo: { paddingBottom: 40 },
    // Uma coluna estreita mesmo no iPad e no computador: é um ecrã de dois
    // botões, não uma tabela — esticado a 1300 px ficava um botão por margem.
    coluna: { width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 16 },
    rotuloSeccao: { color: COLORS.sub, fontSize: 12, fontWeight: "900", letterSpacing: 0.4, textTransform: "uppercase", marginTop: 8, marginBottom: 8 },

    // Seletor de folhas (sai da margem da coluna para os cartões deslizarem até à borda)
    folhasRolo: { marginHorizontal: -16, flexGrow: 0 },
    folhas: { paddingHorizontal: 16, gap: 10, paddingBottom: 4 },
    folha: {
      width: 212,
      borderRadius: 16,
      borderWidth: 2,
      borderColor: COLORS.border,
      backgroundColor: COLORS.card,
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: 8,
    },
    folhaEscolhida: { borderColor: COLORS.text },
    folhaPorCima: { borderColor: COLORS.sub },
    folhaTopo: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 20, marginBottom: 6 },
    formato: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
    formatoTexto: { color: "#fff", fontSize: 10, fontWeight: "900", letterSpacing: 0.3, textTransform: "uppercase" },
    folhaNome: { color: COLORS.text, fontSize: 16, fontWeight: "900" },
    folhaSub: { color: COLORS.sub, fontSize: 13, marginTop: 2 },
    folhaEmCurso: { color: VERDE, fontSize: 12, fontWeight: "800", marginTop: 4 },

    // O dia
    cartaoDia: {
      marginTop: 14,
      borderRadius: 16,
      borderWidth: 2,
      borderColor: COLORS.text,
      backgroundColor: COLORS.card,
      padding: 16,
    },
    linhaData: { flexDirection: "row", alignItems: "center" },
    seta: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bg,
      alignItems: "center",
      justifyContent: "center",
    },
    dataCentro: { flex: 1, alignItems: "center", paddingHorizontal: 8 },
    data: { color: COLORS.text, fontSize: 21, fontWeight: "900", textAlign: "center" },
    dataDia: { color: COLORS.text, fontSize: 16, fontWeight: "700", textAlign: "center", marginTop: 1 },
    etiquetas: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6, marginTop: 6 },
    irHoje: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "center",
      gap: 6,
      marginTop: 10,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.text,
    },
    irHojeTexto: { color: COLORS.text, fontSize: 13, fontWeight: "900" },
    estado: { fontSize: 16, fontWeight: "800", textAlign: "center", marginTop: 14 },
    estadoNota: { color: COLORS.sub, fontSize: 13, textAlign: "center", marginTop: 4 },

    horas: { flexDirection: "row", gap: 10, marginTop: 14 },
    hora: {
      flex: 1,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bg,
      paddingVertical: 10,
      paddingHorizontal: 12,
      minHeight: 60,
    },
    horaRotulo: { color: COLORS.sub, fontSize: 12, fontWeight: "900", marginBottom: 2 },
    horaValor: { color: COLORS.text, fontSize: 22, fontWeight: "900", fontVariant: ["tabular-nums"] },

    botoes: { flexDirection: "row", gap: 10, marginTop: 12 },
    grande: {
      flex: 1,
      minHeight: 112,
      borderRadius: 16,
      borderWidth: 2,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 14,
      paddingHorizontal: 8,
    },
    grandeRotulo: { fontSize: 15, fontWeight: "900" },
    grandeHora: { fontSize: 34, fontWeight: "900", marginTop: 4, fontVariant: ["tabular-nums"] },
    grandeDica: { fontSize: 13, fontWeight: "700", marginTop: 8, textAlign: "center" },

    // Com altura mesmo sem nada para dizer: a lista por baixo não salta quando a gravação escreve aqui
    avisoLinha: { flexDirection: "row", alignItems: "center", minHeight: 36, marginTop: 8 },
    avisoTexto: { flex: 1, fontSize: 14, fontWeight: "700" },
    anular: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginLeft: 10,
      paddingVertical: 9,
      paddingHorizontal: 14,
      borderRadius: 999,
      borderWidth: 2,
      borderColor: COLORS.text,
      backgroundColor: COLORS.card,
    },
    anularTexto: { color: COLORS.text, fontSize: 14, fontWeight: "900" },

    botaoLinha: {
      alignItems: "center",
      paddingVertical: 12,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bg,
      marginTop: 8,
    },
    botaoLinhaTexto: { color: COLORS.text, fontSize: 14, fontWeight: "900" },

    // A lista dos dias
    lista: { borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, overflow: "hidden" },
    linhaDia: { flexDirection: "row", alignItems: "center", minHeight: 48, paddingRight: 12 },
    linhaDiaSeparada: { borderTopWidth: 1, borderTopColor: COLORS.border },
    linhaDiaFocada: { backgroundColor: COLORS.bg },
    marca: { width: 4, alignSelf: "stretch", marginRight: 10, backgroundColor: "transparent" },
    linhaData2: { width: 92, color: COLORS.text, fontSize: 14, fontWeight: "700" },
    linhaHoras: { color: COLORS.text, fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"], minWidth: 104 },
    linhaEtiquetas: { flex: 1, flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 4, paddingVertical: 4 },

    abrirFolha: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: 14,
      padding: 16,
      borderRadius: 16,
      borderWidth: 2,
      borderColor: COLORS.border,
      backgroundColor: COLORS.card,
    },
    abrirFolhaTexto: { color: COLORS.text, fontSize: 16, fontWeight: "900" },
    abrirFolhaSub: { color: COLORS.sub, fontSize: 13, marginTop: 2 },

    // Sem folhas / erro
    vazio: { flex: 1, paddingHorizontal: 28, maxWidth: 520, width: "100%", alignSelf: "center" },
    vazioTitulo: { color: COLORS.text, fontSize: 20, fontWeight: "900", textAlign: "center", marginTop: 12 },
    vazioTexto: { color: COLORS.sub, fontSize: 15, textAlign: "center", marginTop: 8, lineHeight: 21 },
    botaoCheio: { marginTop: 18, paddingVertical: 14, paddingHorizontal: 22, borderRadius: 999, backgroundColor: COLORS.text },
    botaoCheioTexto: { color: COLORS.bg, fontSize: 15, fontWeight: "900" },

    // Diálogo (o mesmo cartão dos outros ecrãs)
    fundo: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center", paddingHorizontal: 24 },
    caixa: { width: "100%", maxWidth: 420, backgroundColor: COLORS.card, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: COLORS.border },
    caixaTitulo: { color: COLORS.text, fontSize: 16, fontWeight: "900", textAlign: "center" },
    caixaSub: { color: COLORS.sub, fontSize: 13, textAlign: "center", marginTop: 4 },
    caixaTexto: { color: COLORS.text, fontSize: 16, textAlign: "center", marginTop: 12, lineHeight: 22 },
    caixaNota: { color: COLORS.text, fontSize: 14, fontWeight: "700", textAlign: "center", marginTop: 10 },
    caixaAjuda: { color: COLORS.sub, fontSize: 13, textAlign: "center", marginTop: 10, minHeight: 18 },
    caixaBotoes: { flexDirection: "row", gap: 10, marginTop: 16 },
    caixaNao: { flex: 1, alignItems: "center", paddingVertical: 13, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.bg },
    caixaNaoTexto: { color: COLORS.text, fontWeight: "900", fontSize: 15 },
    caixaSim: { flex: 1, alignItems: "center", paddingVertical: 13, borderRadius: 999, backgroundColor: COLORS.text },
    caixaSimTexto: { color: COLORS.bg, fontWeight: "900", fontSize: 15 },
    campos: { flexDirection: "row", gap: 12, marginTop: 14 },
    campoRotulo: { color: COLORS.sub, fontSize: 12, fontWeight: "900", marginBottom: 6 },
    campo: {
      backgroundColor: "#E8EBF0",
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 12,
      paddingVertical: 12,
      fontSize: 26,
      fontWeight: "900",
      color: COLORS.text,
      textAlign: "center",
      fontVariant: ["tabular-nums"],
    },
  });
