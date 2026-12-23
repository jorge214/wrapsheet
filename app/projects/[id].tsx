// app/projects/[id].tsx
import { Ionicons } from "@expo/vector-icons";
import dayjs from "dayjs";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { aplicarEdicaoSobre, guardadoMaisRecente } from "../../src/storage/merge";
import { eExemplo, semExemplo, temMarcaExemplo } from "../../src/storage/exemploMarca";
import { avisoTaxasZero, confirmarZeros, editarSalario, escreverTaxa, sementeTaxas, zerosSemeados, type ChaveTaxa } from "../../src/storage/taxasZero";
import { AvisoTaxasZero } from "../../src/ui/AvisoTaxasZero";
import { useIsWide } from "../../src/ui/useBreakpoint";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../src/auth/AuthContext";
import { deleteProjectFromCloud, syncProjectToCloud } from "../../src/sync/syncService";
import { useTranslation } from "react-i18next";
import i18n from "../../src/i18n/i18n";
import {
  Alert,
  AppState,
  Dimensions,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { CURRENCY, minutesToHM, ratesFor } from "../../src/calc/engine";
import { Dia } from "../../src/calc/types";
import { calcProject, isCinema } from "../../src/calc/project";
import { getPreset } from "../../src/constants/countryPresets";
import { buildPdfHtml, buildEditableSheetHtml, buildEditableDayRowsHtml, fmtMoney, getStrings, weekdayShort } from "../../src/export/buildPdfHtml";
import { buildCinemaEditableDayRowsHtml, buildCinemaEditableSheetHtml, buildCinemaPdfHtml, getCinemaStrings } from "../../src/export/buildCinemaHtml";
import { formatNumber } from "../../src/format/money";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ScreenOrientation from "expo-screen-orientation";

// WebView só no nativo (na web usamos <iframe>); evita puxá-lo para o bundle web.
// Protegido: se o módulo não estiver disponível, a app não rebenta.
let WebView: any = null;
if (Platform.OS !== "web") {
  try { WebView = require("react-native-webview").WebView; } catch { WebView = null; }
}
import { exportPDF } from "../../src/export/pdf";
import { useLivePreview } from "../../src/contexts/LivePreviewContext";
import { ProjectState } from "../../src/models/project";
import { getEffectiveFiscal, getSettings } from "../../src/storage/appSettings";
import { folhaLimpa } from "../../src/storage/folhaLimpa";
import { getActiveProfile, getProfileById } from "../../src/storage/profile";
import { registarExportacaoPdf } from "../../src/lib/eventos";
import { guardarDadosOuAdiar, lerDadosPendentes } from "../../src/storage/primeiraEntrada";
import { confirmacaoDeDados, lerMarcasRapido, marcarDadosConfirmados, marcarPasso } from "../../src/storage/primeirosPassos";
import { editarCampoDia } from "../../src/storage/diaEdicao";
import { fimNovoDiaDe, novoDia } from "../../src/storage/novoDia";
import { semRegisto } from "../../src/storage/registoMarca";
import { desnotarDiaEditado, notarDiaEditado } from "../../src/lib/lembrete";
import { avisoDaEdicaoDeHoras } from "../../src/lib/lembreteDatas";
import { atualizarFolha } from "../../src/storage/gravarRegisto";
import { avisar } from "../../src/ui/avisar";
import { esperaPorMaisTeclas } from "../../src/ui/envioDaFolha";
import { parseTimeToMinutes, problemasDosDias } from "../../src/export/validarDias";
import { sugerirLembrete } from "../../src/ui/lembreteAlertas";
import { nomeParaMostrar } from "../../src/storage/passosRegras";
import {
  CAMPOS_DADOS,
  dadosIniciais,
  novoParaOferecer,
  pedirDadosNaExportacao,
  perfilComPendentes,
  perfilFolhaComDados,
  type DadosFolha,
} from "../../src/storage/passosRegras";
import {
  deleteArchivedProject,
  deleteProject,
  duplicateProject,
  duplicateProjectNextWeek,
  getProject,
  markProjectPaidAndArchive,
  markProjectToReceive,
  saveProject,
} from "../../src/storage/projects";
import EditableSheet, { SHEET_W } from "../../src/ui/EditableSheet";
import { MonthYearModal } from "../../src/ui/MonthYearModal";
import { parseDataPT } from "../../src/export/dataPT";
import { edicaoServeALinha } from "../../src/export/edicaoDaLinha";
import { folhaFechada } from "../../src/producao/estados";
import { folhaRecomecada } from "../../src/producao/folhaDoLugar";
import { CAMPOS_DA_PRODUCAO, folhaComDadosDaProducao, folhaSoParaVer } from "../../src/producao/folhaNoEditor";
import { canceladaDaFolha, ligacaoDaFolha, useLigacoes } from "../../src/producao/ligacoes";
import { DiasPorPreencher } from "../../src/producao/tecnico/DiasPorPreencher";
import { FaixaProducao } from "../../src/producao/tecnico/FaixaProducao";

/* ---------- Paleta (manual, neutra) ---------- */
const COLORS = {
  bg: "#F6F7F9",
  card: "#FFFFFF",
  cardAlt: "#F2F3F5",
  border: "#E5E6EA",
  text: "#1C1C1E",
  sub: "#8E8E93",
  danger: "#FF3B30",
  shadow: "rgba(0,0,0,0.08)",
};

const PAGE_X = 16;

/* ---------- Helpers ---------- */
function isValidTimeStr(v: string): boolean {
  return parseTimeToMinutes(v) !== null;
}

/** Formata dígitos em HH:MM à medida que o utilizador escreve. "0800" -> "08:00". */
function maskTime(v: string): string {
  const digits = v.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return digits.slice(0, 2) + ":" + digits.slice(2);
}

/** dayjs a partir de uma string ISO (YYYY-MM-DD); null se inválida. */
function parseISO(v?: string) {
  if (!v) return null;
  const d = dayjs(v);
  return d.isValid() ? d : null;
}

/** Mostra a data de forma amigável e localizada (ex: "qua, 02/07/2026"). */
function formatDateDisplay(v: string | undefined, lang: string): string {
  const d = parseISO(v);
  if (!d) return "";
  try {
    return new Intl.DateTimeFormat(lang, {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(d.toDate());
  } catch {
    return d.format("DD/MM/YYYY");
  }
}

function monthTitle(d: dayjs.Dayjs, lang: string): string {
  try {
    const s = new Intl.DateTimeFormat(lang, { month: "long", year: "numeric" }).format(d.toDate());
    return s.charAt(0).toUpperCase() + s.slice(1);
  } catch {
    return d.format("MM/YYYY");
  }
}

/** Cabeçalhos dos dias da semana, começando à segunda-feira e localizados. */
function weekdayHeaders(lang: string): string[] {
  try {
    const fmt = new Intl.DateTimeFormat(lang, { weekday: "narrow" });
    const base = new Date(2021, 7, 2); // 2 Ago 2021 é uma segunda-feira
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      return fmt.format(d);
    });
  } catch {
    return ["S", "T", "Q", "Q", "S", "S", "D"];
  }
}

export default function ProjectEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const isWide = useIsWide();
  const { width: winW, height: winH } = useWindowDimensions();
  // "Telemóvel" = menor dimensão < 600px (distingue telemóvel de tablet/desktop
  // independentemente da orientação; um telemóvel na horizontal continua telemóvel).
  // Nativo (iPhone E iPad) usa sempre o fluxo touch: página de stats + folha
  // em WebView com pinch-zoom. A grelha de desktop (zoom −/+) fica só na web.
  const isPhone = Platform.OS !== "web" || Math.min(winW, winH) < 600;
  const isPortrait = winH >= winW;
  const { t } = useTranslation();
  const { user } = useAuth();

  const [project, setProject] = useState<ProjectState | null>(null);
  const projectRef = useRef<ProjectState | null>(null);
  // Título, filme, ou o nome automático pela data ("Semana de 16 de nov.")
  const nomeDoProjeto = (p: ProjectState) =>
    nomeParaMostrar(
      { titulo: p.projeto.titulo, filme: p.projeto.filme, formato: (p as { formato?: string }).formato, inicio: p.dias?.[0]?.data },
      i18n.language,
      (k, o) => String(t(k, o as any))
    );
  // Taxas a 0 que a folha já tinha ao ABRIR sem salário (as da semente antiga
  // do editor): só essas saem quando o salário é escrito — ver taxasZero.ts.
  const zerosSemeadosRef = useRef<ChaveTaxa[]>([]);
  const [regionCode, setRegionCode] = useState<string>("pt");

  // "Guardado ✓" indicator
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const saveTimer = useRef<any>(null);

  // menu opções (⋯)
  const [menuOpen, setMenuOpen] = useState(false);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // Título editável inline: tocar no nome transforma-o num campo de texto
  // no próprio sítio (sem diálogo); Enter/sair grava.
  const [editingTitle, setEditingTitle] = useState(false);
  const [renameVal, setRenameVal] = useState("");
  function openRenameTitle() {
    const p = projectRef.current;
    if (!p || travada()) return;
    setRenameVal(p.projeto.titulo || p.projeto.filme || "");
    setEditingTitle(true);
  }
  function saveTitleInline() {
    const p = projectRef.current;
    setEditingTitle(false);
    if (!p) return;
    const nome = renameVal.trim();
    if (!nome || nome === (p.projeto.titulo || p.projeto.filme || "")) return;
    // titulo é o que aparece na lista e na barra vermelha da folha. Dar nome à
    // folha de exemplo faz dela uma folha a sério (ver exemploMarca.ts).
    if (temMarcaExemplo(p)) { persist({ ...semExemplo(p), projeto: { ...p.projeto, titulo: nome } }); return; }
    setP("projeto", { ...p.projeto, titulo: nome });
  }

  // Toast de confirmação (ex.: "✓ Perfil aplicado")
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<any>(null);
  function showToast(msg: string, ms = 2600) {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // WrapSheet Produção (src/producao): esta folha pode ser de um lugar numa
  // produção. Aprovada pela produtora, fica só para ver; ligada e ainda aberta,
  // os dados da produção não se escrevem à mão. A ref serve quem decide fora do
  // render (persist, as mensagens da folha).
  const { minhas, atualizar: atualizarLigacoes } = useLigacoes();
  const ligacao = ligacaoDaFolha(minhas, id);
  const cancelada = ligacao ? undefined : canceladaDaFolha(minhas, id);
  const fechada = !!ligacao && folhaFechada(ligacao.estado);
  const ligadaRef = useRef<"nao" | "aberta" | "fechada">("nao");
  ligadaRef.current = fechada ? "fechada" : ligacao ? "aberta" : "nao";
  const [faixaH, setFaixaH] = useState(0);
  const conformeLigada = (html: string) =>
    ligadaRef.current === "fechada" ? folhaSoParaVer(html) : ligadaRef.current === "aberta" ? folhaComDadosDaProducao(html) : html;
  /** A folha está fechada? Se está, diz porquê. */
  function travada(): boolean {
    if (ligadaRef.current !== "fechada") return false;
    showToast(t("producao.faixa.travada"), 6000);
    return true;
  }

  // Dica "roda o telemóvel": pode ser fechada no ✕ e fica fechada para sempre.
  const [rotateHintOff, setRotateHintOff] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem("ui:rotateHintOff").then((v) => { if (v === "1") setRotateHintOff(true); }).catch(() => {});
  }, []);
  const dismissRotateHint = () => {
    setRotateHintOff(true);
    AsyncStorage.setItem("ui:rotateHintOff", "1").catch(() => {});
  };
  const [fsPreview, setFsPreview] = useState(false);
  const [editForm, setEditForm] = useState(false);
  // Opções de exportação/impressão (orientação + tamanho da letra).
  // ATENÇÃO: hooks têm de ficar ANTES do early return de loading (regras dos
  // hooks) — declará-los mais abaixo deixava o ecrã branco ao carregar.
  const [exportOpen, setExportOpen] = useState(false);
  // Export pendente: só corre depois de o diálogo fechar DE FACTO (onDismiss).
  // Apresentar o share sheet durante o fecho de um modal crashava a app no iOS.
  // No nativo o export só existe na página do projeto (sem modais empilhados).
  const pendingExportRef = useRef<null | { orientation: "landscape" | "portrait" }>(null);
  const [expOrientation, setExpOrientation] = useState<"landscape" | "portrait">("landscape");
  // Primeira exportação de uma conta nova: os dados que saem no PDF (nome,
  // NIF, IBAN…) pedem-se aqui, no próprio diálogo — a primeira entrada só
  // perguntou a função e o valor. Num diálogo à parte, abrir um Modal logo a
  // seguir a fechar outro crashava o iOS. null = não se pede (passosRegras.ts).
  const [dadosExp, setDadosExp] = useState<DadosFolha | null>(null);
  // O que o formulário mostrava ao abrir: o perfil só troca o que a pessoa mudar
  const dadosIniciaisRef = useRef<DadosFolha | null>(null);
  // O fundo escuro só fecha o diálogo se o toque COMEÇOU nele: na web,
  // selecionar texto num campo e largar o rato fora do cartão fechava-o e
  // perdia-se o que se tinha escrito.
  const toqueNoFundo = useRef(false);
  // Um toque de cada vez no "Exportar PDF" enquanto se decide o que mostrar
  const aAbrirExport = useRef(false);
  // O perfil tal como estava ao abrir o diálogo (para a confirmação desta folha)
  const donoNoDialogoRef = useRef<Partial<DadosFolha> | null>(null);
  const [editHtml, setEditHtml] = useState(false);
  // O mesmo, para quem decide fora do render (agendaUpload, o acordar da app)
  const editHtmlRef = useRef(false);
  editHtmlRef.current = editHtml;
  // Pôr as linhas do editor aberto iguais às da folha em memória (posto a
  // cada render mais abaixo, ao pé do pushRows; aqui para os efeitos o terem)
  const refrescarEditorRef = useRef<() => void>(() => {});
  const [editHtmlContent, setEditHtmlContent] = useState("");
  // Outro Modal aberto neste momento (ver o fim de abrirExportacao)
  const outroModalRef = useRef(false);
  outroModalRef.current = menuOpen || monthPickerOpen || editHtml || showPreview || fsPreview || editForm;
  const editIframeRef = useRef<any>(null);
  const editWebViewRef = useRef<any>(null);

  // Desktop (web largo): a folha editável no formato do PDF vive INLINE na
  // página — a mesma do telemóvel (contenteditable), com condições incluídas.
  const inlineSheet = Platform.OS === "web" && !isPhone;
  const inlineSheetRef = useRef<any>(null);
  const [inlineHtml, setInlineHtml] = useState("");
  // Edições vindas da própria folha não devem recarregar o iframe (perdia o foco)
  const sheetSelfEdit = useRef(false);
  const inlineRebuildTimer = useRef<any>(null);
  const [sheetZoom, setSheetZoom] = useState(() =>
    isPhone ? Math.max(0.25, Math.min(1, (winW - 2 * PAGE_X) / SHEET_W)) : 1
  );
  const fsIframeRef = useRef<any>(null);
  const { setPreviewHtml, clearPreview, zoom, setZoom, actualZoom } = useLivePreview();
  const [livePreviewEnabled, setLivePreviewEnabled] = useState(false);
  const livePreview = isWide && Platform.OS === "web" && livePreviewEnabled;

  // Clear preview when leaving this screen
  useEffect(() => { return () => clearPreview(); }, []);


  useEffect(() => {
    getSettings().then((s) => setRegionCode(s.region ?? "pt"));
  }, []);

  const loadProject = useCallback(async () => {
    let p = await getProject(id!);
    // Ao abrir logo a seguir a uma troca de conta/sync, o armazenamento local
    // pode estar a meio de uma limpeza e o projeto ainda não chegou da cloud —
    // dava "a carregar" para sempre. Tenta algumas vezes antes de desistir.
    for (let tries = 0; !p && tries < 12; tries++) {
      await new Promise((r) => setTimeout(r, 300));
      p = await getProject(id!);
    }
    if (!p) { router.replace("/projects"); return; }
    mostrarFolha(p);
  }, [id]);

  // Põe no ecrã uma folha LIDA do armazenamento (e fica a ser essa a cópia em
  // que o ecrã se baseia). Síncrono: quem acabou de verificar que pode trocar a
  // cópia do ecrã (ver porEmDiaAoAcordar) troca-a sem dar tempo a uma tecla.
  function mostrarFolha(p: NonNullable<Awaited<ReturnType<typeof getProject>>>) {
    const aj = p.tabela.ajudas ?? { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 };
    const dias = p.dias.map((d) => ({ jantarTrabalho: "00:00", tempoTransporteMin: 0, ...d })) as Dia[];
    const fiscalRaw = (p.fiscal as any) ?? {};
    const fiscal = {
      IRS_percent: Number(fiscalRaw.IRS_percent ?? fiscalRaw.irs ?? fiscalRaw.IRS ?? 0) || 0,
      IVA_percent: Number(fiscalRaw.IVA_percent ?? fiscalRaw.iva ?? fiscalRaw.IVA ?? 0) || 0,
      // Segurança Social: só nas folhas de cinema (ausente = sem linha)
      ...(fiscalRaw.SS_percent != null ? { SS_percent: Number(fiscalRaw.SS_percent) || 0 } : {}),
      nota: fiscalRaw.nota ?? "",
    };
    // Condições são só as que o projeto tem (herdadas do perfil). Sem defaults
    // automáticos: se vazias, a folha não mostra secção de condições.
    const condBoxes = Array.isArray(p.condBoxes) ? p.condBoxes : undefined;
    const normalized: ProjectState = {
      ...p,
      tabela: { multHEA: 1.5, multHEB: 2.0, multHR: 3.0, limiar_A: 11, limiar_B: 18, ...p.tabela, ajudas: aj },
      dias,
      fiscal: fiscal as any,
      condBoxes,
    };
    setProject(normalized);
    projectRef.current = normalized;
    baseStampRef.current = normalized.updatedAt;
    zerosSemeadosRef.current = zerosSemeados(normalized.tabela as any);
  }

  useEffect(() => {
    loadProject().catch(() => {
      avisar(t("oops"), t("proj_not_found"));
      router.replace("/projects");
    });
  }, [loadProject]);

  // Reload from storage when returning from the table editor page — e também
  // do registo rápido (/hoje), que grava nesta mesma folha: ao voltar, o ecrã
  // mostra as horas marcadas lá.
  // Ao PERDER o foco vai já o envio que estava à espera dos 800 ms: se ficasse
  // para depois, chegava à cloud a seguir a uma gravação do registo rápido e
  // punha lá a cópia de antes dela (a cloud fica com o último que chega).
  const focadoRef = useRef(true);
  useFocusEffect(useCallback(() => {
    focadoRef.current = true;
    // Com o editor ainda aberto por cima (tocou-se no lembrete a meio da
    // escrita e voltou-se do registo rápido), as linhas dele têm de ser as da
    // folha relida: os índices das edições são os da lista.
    loadProject().then(() => { if (editHtmlRef.current) refrescarEditorRef.current(); }).catch(() => {});
    void atualizarLigacoes();
    return () => {
      focadoRef.current = false;
      flushUpload();
    };
  }, [loadProject]));

  // Ajusta o zoom para caber a tabela toda em ecrã inteiro — em qualquer
  // orientação (ao rodar para horizontal, o telemóvel fica >= 768px e passava
  // a "wide", deixando de reajustar; por isso NÃO dependemos de isWide aqui).
  useEffect(() => {
    if (fsPreview) {
      const fit = Math.max(0.2, Math.min(1, (winW - 24) / SHEET_W));
      setSheetZoom(fit);
    }
  }, [fsPreview, winW]);

  // Editor HTML (formato PDF, editável): ouve as edições vindas do iframe
  // (modal do telemóvel/web E folha inline do desktop)
  useEffect(() => {
    if (Platform.OS !== "web" || (!editHtml && !inlineSheet)) return;
    const handler = (e: any) => handleEditMessage(e);
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [editHtml, inlineSheet]);

  // Folha inline do desktop: constrói ao carregar e reconstrói (com atraso,
  // para não recarregar a cada tecla) quando o projeto muda FORA da folha
  // (parâmetros avançados, fiscal, aplicar perfil…). Edições feitas na própria
  // folha não recarregam — o iframe atualiza-se a si próprio.
  useEffect(() => {
    if (!inlineSheet || !project) return;
    if (sheetSelfEdit.current) { sheetSelfEdit.current = false; return; }
    if (!inlineHtml) {
      setInlineHtml(buildEditSheet(project));
      return;
    }
    if (inlineRebuildTimer.current) clearTimeout(inlineRebuildTimer.current);
    inlineRebuildTimer.current = setTimeout(() => {
      const p = projectRef.current;
      if (p) setInlineHtml(buildEditSheet(p));
    }, 600);
    return () => { if (inlineRebuildTimer.current) clearTimeout(inlineRebuildTimer.current); };
  }, [inlineSheet, project]);

  // A produtora aprovou (ou reabriu) com a folha à vista: passa a ser só para
  // ver (ou volta a deixar escrever)
  useEffect(() => {
    const p = projectRef.current;
    if (!p) return;
    if (inlineSheet) setInlineHtml(buildEditSheet(p));
    if (editHtmlRef.current) setEditHtmlContent(buildEditSheet(p));
  }, [fechada, !!ligacao]); // eslint-disable-line react-hooks/exhaustive-deps

  // Web: o "voltar" do telemóvel/browser fecha o editor em vez de sair da
  // página (senão o gesto de recuar levava-te para a lista de projetos).
  useEffect(() => {
    if (Platform.OS !== "web" || !editHtml) return;
    // Mantém o estado do React Navigation (o `id` da entrada): sem ele o
    // router perdia o sítio no histórico e podia remontar o ecrã a meio.
    window.history.pushState({ ...(window.history.state || {}), wsEditor: true }, "");
    const onPop = () => fecharEditor();
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if ((window.history.state as any)?.wsEditor) window.history.back();
    };
  }, [editHtml]);

  // Ao fechar o editor em ecrã inteiro (desktop), ressincroniza a folha inline
  // (os campos de texto editados no modal não chegam por mensagens)
  useEffect(() => {
    if (!inlineSheet || editHtml) return;
    const p = projectRef.current;
    if (p) setInlineHtml(buildEditSheet(p));
  }, [editHtml]);

  // Ao sair do editor: iPhone volta ao vertical (a app é portrait-only no
  // telemóvel); iPad volta a rodar livremente.
  const restoreOrientation = () => {
    const scr = Dimensions.get("screen");
    if (Math.min(scr.width, scr.height) < 600) {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    } else {
      ScreenOrientation.unlockAsync().catch(() => {});
    }
  };

  // Nativo (app): o editor abre na orientação ATUAL (retrato) e a rotação fica
  // LIVRE — SEM forçar horizontal. Quem quiser a folha maior roda o telemóvel;
  // ao fechar volta ao normal (retrato no telemóvel).
  useEffect(() => {
    if (Platform.OS === "web" || !editHtml) return;
    ScreenOrientation.unlockAsync().catch(() => {});
    return () => { restoreOrientation(); };
  }, [editHtml]);

  // "Ver" (preview) no nativo: também deixa rodar livremente, sem forçar
  // horizontal — abre em retrato e roda-se à mão se se quiser.
  useEffect(() => {
    if (Platform.OS === "web" || !showPreview) return;
    ScreenOrientation.unlockAsync().catch(() => {});
    return () => { restoreOrientation(); };
  }, [showPreview]);

  // Fechar o editor: primeiro manda a folha gravar a célula que ainda está
  // aberta (a data/hora só se envia ao sair da célula — fechar com o teclado
  // aberto perdia o que se tinha escrito), e só depois desmonta.
  function fecharEditor() {
    try {
      if (Platform.OS === "web") editIframeRef.current?.contentWindow?.postMessage({ type: "ws:flush" }, "*");
      else editWebViewRef.current?.injectJavaScript("window.__wsFlush && window.__wsFlush(); true;");
    } catch {}
    setTimeout(() => setEditHtml(false), 150);
  }

  // Carimbo da versão em que este ecrã se baseia (a que carregou ou gravou por
  // último). Se o armazenamento tiver uma mais recente — o sync descarregou-a
  // do outro aparelho enquanto a app estava no fundo, p.ex. a PWA no Dock do
  // Mac — a edição aplica-se por cima dessa, em vez de a apagar com a cópia
  // velha inteira (os italianos perdiam o título e as horas, 12/10/2026).
  const baseStampRef = useRef<string | number | undefined>(undefined);
  // Envio para a cloud com atraso: a folha grava a cada tecla e N envios em
  // simultâneo chegavam ao servidor por qualquer ordem (o último a chegar
  // ganhava, mesmo sendo um título a meio). Um envio por pausa de escrita; ao
  // sair do ecrã vai o que estiver pendente.
  const uploadTimer = useRef<any>(null);
  const uploadPending = useRef<ProjectState | null>(null);
  // Gravações (persist) a meio neste momento
  const gravacoesRef = useRef(0);
  const userRef = useRef(user);
  userRef.current = user;
  function flushUpload() {
    if (uploadTimer.current) { clearTimeout(uploadTimer.current); uploadTimer.current = null; }
    const p = uploadPending.current;
    uploadPending.current = null;
    if (p && userRef.current) syncProjectToCloud(userRef.current.id, p as any);
  }
  function agendaUpload(p: ProjectState) {
    uploadPending.current = p;
    // Sem foco (o ecrã ficou por baixo de outro — p.ex. o registo rápido — e
    // uma gravação ainda vinha a caminho): não há mais teclas por que esperar,
    // vai já. Ver o useFocusEffect lá em cima.
    // Só se o editor estiver FECHADO: com ele ainda aberto por cima (tocou-se
    // no lembrete a meio da escrita) continuam a chegar teclas, e cada uma
    // subia sozinha para a cloud — os envios em simultâneo que o atraso existe
    // para evitar. Aí vale o atraso de sempre.
    if (!esperaPorMaisTeclas(focadoRef.current, editHtmlRef.current)) { flushUpload(); return; }
    if (uploadTimer.current) clearTimeout(uploadTimer.current);
    uploadTimer.current = setTimeout(flushUpload, 800);
  }
  useEffect(() => () => flushUpload(), []);

  // Antes de ir enviar a folha à produção: a célula que ainda está aberta
  // grava-se primeiro (a hora e a data só seguem ao sair dela)
  async function acabarDeGravar() {
    const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    inlineSheetRef.current?.contentWindow?.postMessage({ type: "ws:flush" }, "*");
    await pausa(150);
    for (let i = 0; i < 40 && gravacoesRef.current > 0; i++) await pausa(50);
  }

  // Um dia da produção preenchido (ou tirado) na faixa: por cima da folha como
  // está agora, já com a célula aberta gravada (senão as linhas mudavam de lugar
  // e a hora que se estava a escrever ia parar a outro dia)
  async function mudarDiasDaProducao(mudar: (p: any) => any, acrescentou: boolean) {
    if (travada()) return;
    await acabarDeGravar();
    const p = projectRef.current;
    if (!p) return;
    const next = mudar(p) as ProjectState;
    sheetSelfEdit.current = true; // as linhas trocam-se com pushRows, sem recarregar a folha
    const gravar = persist(next);
    pushRows(next);
    if (acrescentou) marcarDia(next);
    await gravar;
  }

  // Primeiros passos: o 1.º dia registado numa folha SUA (não na de exemplo).
  // Só a primeira vez faz alguma coisa (ver storage/primeirosPassos.ts).
  const marcarDia = (p: ProjectState) => {
    if (!eExemplo(p)) marcarPasso(userRef.current?.id, "dia").catch(() => {});
  };

  // Os dados do diálogo de exportação vão para a folha já (é ela que sai no
  // PDF) e para o perfil dono — só para os campos que lá estão VAZIOS, nunca
  // se troca o que existe. As folhas seguintes nascem com eles.
  function aplicarDadosExp(dados: DadosFolha) {
    const p = projectRef.current;
    if (!p) return;
    const perfil = perfilFolhaComDados(p.perfil as any, dados);
    // persist muda o projectRef já (antes de qualquer await): o export lê-o
    if (JSON.stringify(perfil) !== JSON.stringify(p.perfil)) persist({ ...p, perfil });
    // O perfil: o que faltava e o que se mudou aqui, sobre a cópia mais
    // recente; sem perfil nenhum, cria-se o primeiro. Sem rede fica PENDENTE
    // e grava-se na próxima sincronização (ver primeiraEntrada.ts).
    const uid = userRef.current?.id;
    if (uid) {
      marcarDadosConfirmados(uid, p.id, donoNoDialogoRef.current ?? {}).catch(() => {});
      guardarDadosOuAdiar(uid, (p as { profileId?: string }).profileId, dados, dadosIniciaisRef.current, p as any).catch(() => {});
    }
  }

  // Decide ANTES de abrir se o diálogo pede os dados: abrir e decidir depois
  // fazia o diálogo crescer a meio da animação, mostrava por instantes o
  // formulário da vez anterior, e um toque rápido exportava sem perguntar.
  // Nada aqui espera pela rede: sem rede e com o token expirado, o
  // getSession do Supabase tenta renovar durante ~25 s e o botão parecia
  // morto no décor (o PDF em si faz-se sem rede). Ver lerMarcasRapido.
  async function abrirExportacao() {
    if (aAbrirExport.current) return;
    aAbrirExport.current = true;
    const p = projectRef.current;
    let dados: DadosFolha | null = null;
    try {
      // A folha de exemplo nunca leva os dados de ninguém
      // (nem uma folha já aprovada: está fechada, não se lhe põe mais nada)
      if (p && user && !eExemplo(p) && ligadaRef.current !== "fechada") {
        const donoId = (p as { profileId?: string }).profileId;
        const perfilDono = (donoId ? await getProfileById(donoId) : null) ?? (await getActiveProfile().catch(() => null));
        // Os dados escritos numa exportação SEM REDE ainda não chegaram ao
        // perfil (ficaram pendentes): contam como se já lá estivessem — senão
        // a folha seguinte, feita no mesmo décor sem rede, saía sem NIF/IBAN
        const dono = perfilComPendentes(perfilDono as any, await lerDadosPendentes(user.id), donoId);
        donoNoDialogoRef.current = dono;
        // Numa folha onde a pessoa já confirmou os dados, só se volta a
        // perguntar se o perfil tiver algo NOVO para um campo vazio da folha
        // (senão um campo apagado de propósito voltava a cada exportação)
        const confirmacao = (await confirmacaoDeDados(user.id)).get(p.id);
        const outraVez = !confirmacao || novoParaOferecer(p.perfil as any, dono, confirmacao);
        if (outraVez && pedirDadosNaExportacao(p.perfil as any, await lerMarcasRapido(user.id), dono)) {
          dados = dadosIniciais(p.perfil as any, dono, user.email ?? undefined);
        }
      }
    } catch {
      dados = null;
    } finally {
      aAbrirExport.current = false;
    }
    // Nativo: se entretanto se abriu outro Modal (o "⋯" mesmo ao lado, o mês,
    // o editor…), o diálogo não pode ser apresentado — no iOS o UIKit recusa
    // e o botão ficava morto até sair da folha. Não abre; o toque seguinte
    // abre normalmente. (Na web os modais empilham-se.) Revisão de 18/11.
    if (Platform.OS !== "web" && outroModalRef.current) return;
    dadosIniciaisRef.current = dados;
    setDadosExp(dados);
    setExportOpen(true);
  }

  async function persist(next: ProjectState) {
    // Aprovada pela produtora: nada se grava, e a folha à vista volta ao que era
    if (travada()) {
      sheetSelfEdit.current = false;
      refrescarEditorRef.current();
      return;
    }
    const anterior = projectRef.current;
    // A edição veio da própria folha (tecla)? Se a gravação abaixo tiver de
    // juntar, essa junção também é "da folha": a folha inline não pode
    // recarregar a meio da escrita. Com teclas rápidas, a gravação seguinte
    // lia a que a anterior acabara de gravar antes de o carimbo do ecrã mudar,
    // tomava-a por uma versão mais recente e juntava — e a folha recarregava
    // 600 ms depois, a meio do número ("220" ficava 0,22).
    const daFolha = sheetSelfEdit.current;
    setProject(next);
    projectRef.current = next;
    setSaveStatus("saving");
    gravacoesRef.current++;
    try {
      // (`any`: o ProjectState de models/ e o de storage/ ainda são dois tipos)
      const guardado: any = await getProject(next.id);
      if (anterior && guardado && guardadoMaisRecente({ updatedAt: baseStampRef.current ?? anterior.updatedAt }, guardado)) {
        const linhasNoEcra = next.dias.length;
        next = aplicarEdicaoSobre(anterior, next, guardado as ProjectState);
        if (daFolha) sheetSelfEdit.current = true;
        setProject(next);
        projectRef.current = next;
        // A fotografia dos zeros semeados era da cópia velha: refaz-se sobre o
        // que ficou (a versão do outro aparelho já pode ter salário)
        zerosSemeadosRef.current = zerosSemeados(next.tabela as any);
        // A lista de dias ficou com outro tamanho (o registo rápido ou outro
        // aparelho acrescentou ou tirou um dia): as linhas da folha aberta
        // têm de passar a ser estas — as edições vêm com o ÍNDICE da linha, e
        // com a lista antiga à frente a próxima ia parar ao dia errado.
        if (next.dias.length !== linhasNoEcra) pushRows(next);
      }
      const gravado: any = await saveProject(next as any);
      baseStampRef.current = gravado.updatedAt;
      agendaUpload(gravado);
      setSaveStatus("saved");
    } catch {
      setSaveStatus("idle");
    } finally {
      gravacoesRef.current--;
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => setSaveStatus("idle"), 1500);
  }

  // A app (ou o separador) voltou à frente com este ecrã aberto. Enquanto
  // esteve escondida, a folha pode ter mudado: o registo rápido (/hoje) noutro
  // separador ou noutro aparelho marcou a Entrada de hoje. A folha inline do
  // desktop ficava a mostrar a cópia SEM a linha de hoje até se sair do ecrã —
  // e quem mexia nela mexia numa lista velha. Se o armazenamento tem uma cópia
  // mais nova do que a do ecrã, e não há nada deste ecrã por gravar ou por
  // enviar (aí é o persist que junta, linha a linha), recarrega-se.
  // Primeiro olha-se para o armazenamento (outro separador do mesmo browser já
  // lá escreveu); depois, com sessão, confronta-se esta folha com a cloud —
  // a sincronização do acordar só corre de 30 em 30 s e ainda vem a caminho.
  const aAcordar = useRef(false);
  async function porEmDiaAoAcordar() {
    if (aAcordar.current) return;
    aAcordar.current = true;
    try {
      const parado = () => focadoRef.current && gravacoesRef.current === 0 && !uploadPending.current;
      // A cópia do armazenamento, se for mais nova do que a do ecrã e o ecrã
      // estiver parado NESTE instante (a verificação e a troca, mais abaixo,
      // são seguidas: uma tecla não cabe no meio)
      const maisNova = async () => {
        const p = projectRef.current;
        if (!p || !parado()) return null;
        const guardado = await getProject(p.id).catch(() => null);
        const serve = !!guardado && parado() && projectRef.current?.id === guardado.id &&
          guardadoMaisRecente({ updatedAt: baseStampRef.current ?? projectRef.current.updatedAt }, guardado);
        return serve ? guardado : null;
      };
      let nova = await maisNova();
      const p = projectRef.current;
      if (!nova && p && userRef.current && parado()) {
        await atualizarFolha(userRef.current.id, p.id);
        nova = await maisNova();
      }
      if (!nova) return;
      mostrarFolha(nova);
      // A folha inline reconstrói-se sozinha (o projeto mudou fora dela), mas
      // só daqui a 600 ms; ela e o editor em ecrã inteiro, se estiver aberto,
      // recebem já as linhas novas — as edições vêm com o índice da linha
      refrescarEditorRef.current();
    } catch {
      /* fica com o que o ecrã tem: o persist junta na próxima edição */
    } finally {
      aAcordar.current = false;
    }
  }
  const porEmDiaRef = useRef(porEmDiaAoAcordar);
  porEmDiaRef.current = porEmDiaAoAcordar;
  useEffect(() => {
    const acordou = () => { porEmDiaRef.current(); void atualizarLigacoes(); };
    // (na web o AppState segue a visibilidade do separador; uma janela que só
    // perdeu e recuperou o foco — a PWA ao lado do browser — não muda de
    // visibilidade, por isso ouve-se também o foco da janela)
    const sub = AppState.addEventListener("change", (estado) => { if (estado === "active") acordou(); });
    if (Platform.OS === "web") window.addEventListener("focus", acordou);
    return () => {
      sub.remove();
      if (Platform.OS === "web") window.removeEventListener("focus", acordou);
    };
  }, []);

  // As duas respostas ao aviso das "horas pagas a 0 €". Leem o estado ATUAL
  // (ref) e refazem a conta: entre o aviso aparecer e o toque, a folha pode
  // ter mudado. E se o armazenamento já tiver uma versão MAIS RECENTE (o sync
  // trouxe-a de outro aparelho com este ecrã aberto), não se responde sobre a
  // cópia velha: a tabela inteira dela ia por cima da nova (o persist funde só
  // por chave de topo) — desfazia um salário novo e repunha um 0 já corrigido,
  // calado para sempre pelo "Está certo assim". Recarrega-se o ecrã: se o
  // aviso ainda valer, volta a aparecer com as contas certas. Revisão de 18/11.
  const aResponderAviso = useRef(false);
  async function responderAviso(resposta: (p: ProjectState, a: NonNullable<ReturnType<typeof avisoTaxasZero>>) => ProjectState) {
    if (aResponderAviso.current) return;
    aResponderAviso.current = true;
    try {
      const atual = projectRef.current;
      if (!atual) return;
      const guardado: any = await getProject(atual.id).catch(() => null);
      if (guardado && guardadoMaisRecente({ updatedAt: baseStampRef.current ?? atual.updatedAt }, guardado)) {
        await loadProject();
        return;
      }
      const p = projectRef.current;
      const a = avisoTaxasZero(p as any);
      if (!p || !a) return;
      const next = resposta(p, a);
      persist(next);
      postEditCalc(next); // a folha aberta (editor ou inline) mostra já as taxas novas
    } finally {
      aResponderAviso.current = false;
    }
  }
  // Mexe em dinheiro: uma folha de exemplo passa a ser uma folha a sério
  const usarTaxaAutomatica = () => responderAviso((p, a) => semExemplo({ ...p, tabela: a.tabela as any }));
  const manterTaxasZero = () => responderAviso((p, a) => ({ ...p, tabela: confirmarZeros(p.tabela as any, a.chaves) as any }));

  function setP<K extends keyof ProjectState>(key: K, value: ProjectState[K]) {
    if (!projectRef.current) return;
    const next = { ...projectRef.current, [key]: value };
    persist(next);
  }

  // Move o projeto para outro mês/ano (o mês a que "pertence" no painel/lista,
  // independente das datas dos dias). Atualiza projeto.mes/ano e regrava — o
  // índice (ex.: "05/2026") é regenerado no saveProject.
  function changeProjectMonth(mes: number, ano: number) {
    if (!projectRef.current) return;
    const next = {
      ...projectRef.current,
      projeto: { ...projectRef.current.projeto, mes, ano },
    };
    persist(next);
  }

  // Cálculo único — o motor (publicidade ou cinema) é escolhido pelo próprio
  // projeto; a página nunca decide o formato por si.
  const projCalc = useMemo(() => (project ? calcProject(project as any) : null), [project]);
  const calculos = projCalc?.calc ?? [];
  const totais = projCalc?.totais ?? { ValorBruto: 0, IRS_valor: 0, IVA_valor: 0, SS_valor: 0, ValorFinal: 0 };
  // Horas pagas a 0 € por uma taxa gravada a 0 (storage/taxasZero.ts): a app
  // não adivinha se o 0 é de propósito — pergunta, na página e ao exportar.
  const avisoTaxas = useMemo(() => (fechada ? null : avisoTaxasZero(project as any)), [project, fechada]);
  const [avisoTaxasH, setAvisoTaxasH] = useState(0);

  const totalDias = useMemo(
    () =>
      project
        ? project.dias.reduce(
            // Cinema: uma FOLGA sem horas é descanso, não conta como dia
            (s, d) => s + (d.diaSemTrabalho || (d.folga && !d.inicio && !d.fim) ? 0 : d.meioDia ? 0.5 : 1),
            0
          )
        : 0,
    [project?.dias]
  );

  const taxLabels = getPreset(regionCode).taxLabels;

  const anyPreview = livePreview || showPreview;

  const previewHtml = useMemo(() => {
    if (!project || !anyPreview) return "";
    const rPreset = getPreset(regionCode);
    const html = buildPdfHtml(
      project.perfil,
      project.projeto,
      project.dias,
      calculos,
      totais,
      project.tabela as any,
      project.notas,
      i18n.language,
      regionCode,
      rPreset.currency,
      t("tax_disclaimer"),
      project.condicoes,
      { fiscal: project.fiscal as any, condTitulo: project.condTitulo, condBoxes: project.condBoxes }
    );
    return html.replace(
      "</body>",
      `<script>
(function(){
  function fit(){
    // Repõe zoom a 1 antes de medir — senão mede no espaço já ampliado e corta.
    document.documentElement.style.zoom = '1';
    var w = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0);
    var z = w > 0 ? Math.min(1, window.innerWidth / w) : 1;
    document.documentElement.style.zoom = String(z);
    try { window.parent.postMessage({ type: 'wrapsheet:zoom-actual', zoom: z }, '*'); } catch(e){}
  }
  window.addEventListener('message', function(e){
    if(e.data && e.data.type === 'wrapsheet:zoom'){
      if(e.data.zoom === 'auto'){ fit(); }
      else { document.documentElement.style.zoom = String(e.data.zoom); }
    }
  });
  document.addEventListener('DOMContentLoaded', function(){ fit(); setTimeout(fit, 60); setTimeout(fit, 300); });
  if(!window.ReactNativeWebView){ window.addEventListener('resize', fit); }
  window.addEventListener('orientationchange', function(){ setTimeout(fit, 250); });
  fit(); setTimeout(fit, 60);
})();
</script></body>`
    );
  }, [project, calculos, totais, regionCode, anyPreview]);

  // Pré-visualização do diálogo de exportação (a forma vertical/horizontal
  // vem do rácio A4 do contentor; table-layout fixed faz refluir como no print)
  const exportPreviewHtml = useMemo(() => {
    if (!exportOpen || !project) return "";
    const rPreset = getPreset(regionCode);
    // A miniatura tem de ser a folha do FORMATO do projeto: um projeto de cinema
    // mostrava a folha de publicidade (visto no Samsung, 28/09).
    const pcThumb = calcProject(project as any);
    const buildThumb = pcThumb.formato === "cinema" ? buildCinemaPdfHtml : buildPdfHtml;
    const html = buildThumb(
      project.perfil, project.projeto, project.dias, pcThumb.calc as any, pcThumb.totais as any, project.tabela as any,
      project.notas, i18n.language, regionCode, rPreset.currency, t("tax_disclaimer"), project.condicoes,
      { fiscal: project.fiscal as any, condTitulo: project.condTitulo, condBoxes: project.condBoxes, ...cinemaExtra(project, pcThumb) }
    );
    // Mesmo auto-ajuste do preview real: encolhe a folha para caber na largura
    // da miniatura (representa o print, que também encolhe uniformemente)
    // transform:scale funciona igual na web e no WKWebView (o zoom por CSS e o
    // viewport dinâmico não — o iOS trava a escala mínima em 0,25).
    return html.replace(
      // Sem viewport, o WKWebView assume 980px de largura — no telemóvel as
      // miniaturas ficavam com escala e centragem erradas (innerWidth mentia)
      "<head>",
      `<head><meta name="viewport" content="width=device-width, initial-scale=1">`
    ).replace(
      "</body>",
      `<style>html{overflow:hidden} body{padding:6px}</style><script>
(function(){
  function fit(){
    var b = document.body, d = document.documentElement;
    if(!b) return;
    b.style.transform = ''; b.style.width = '';
    var w = Math.max(d.scrollWidth, b.scrollWidth);
    if(w <= 0) return;
    if(window.ReactNativeWebView){
      // Nativo: NADA de truques de viewport (o WKWebView amplia quando a
      // página é mais estreita que o frame e o conteúdo transborda do cartão).
      // Em vez disso reporta-se o tamanho real à app — o RN faz a escala.
      try{
        window.ReactNativeWebView.postMessage(JSON.stringify({
          t: 'pv', w: w, h: Math.max(d.scrollHeight, b.scrollHeight)
        }));
      }catch(err){}
      return;
    }
    // Web: 0.9 = folga à volta; translateX centra a folha no cartão
    var z = Math.min(1, window.innerWidth / w) * 0.9;
    var tx = Math.max(0, (window.innerWidth - w * z) / 2);
    b.style.width = w + 'px';
    b.style.transformOrigin = '0 0';
    b.style.transform = 'translate(' + tx + 'px, 4px) scale(' + z + ')';
  }
  document.addEventListener('DOMContentLoaded', function(){ fit(); setTimeout(fit, 60); setTimeout(fit, 300); });
  fit();
})();
</script></body>`
    );
  }, [exportOpen, project, calculos, totais, regionCode]);

  // Sync to context whenever previewHtml changes
  useEffect(() => {
    if (livePreview && previewHtml) setPreviewHtml(previewHtml);
    else if (!livePreview) clearPreview();
  }, [previewHtml, livePreview]);

  // Send zoom to fullscreen iframe when zoom changes
  useEffect(() => {
    if (!fsPreview) return;
    const win = fsIframeRef.current?.contentWindow;
    if (!win) return;
    if (zoom === null) {
      win.postMessage({ type: "wrapsheet:zoom", zoom: "auto" }, "*");
    } else {
      win.postMessage({ type: "wrapsheet:zoom", zoom }, "*");
    }
  }, [zoom, fsPreview]);

  if (!project) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Text>{t("loading")}</Text>
      </View>
    );
  }

  const paddingTop =
    Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) + 8 : 8;

  function handleBack() {
    router.back();
  }

  // Ecrã inteiro + tentativa de bloquear em horizontal (best-effort na web).
  // No iOS Safari o browser não permite forçar a orientação — aí o utilizador
  // roda o telemóvel e a folha reajusta-se sozinha para caber tudo.
  function enterLandscape() {
    if (Platform.OS !== "web") return;
    try {
      const el: any = document.documentElement;
      const so: any = (window.screen as any)?.orientation;
      const lock = () => { try { so?.lock?.("landscape"); } catch {} };
      const p = el?.requestFullscreen?.();
      if (p && typeof p.then === "function") p.then(lock).catch(lock);
      else lock();
    } catch {}
  }
  function exitLandscape() {
    if (Platform.OS !== "web") return;
    try {
      (window.screen as any)?.orientation?.unlock?.();
      if ((document as any).fullscreenElement) (document as any).exitFullscreen?.();
    } catch {}
  }
  function openFullscreenSheet() {
    setFsPreview(true);
    enterLandscape();
  }
  function closeFullscreenSheet() {
    exitLandscape();
    setFsPreview(false);
  }

  // ── Editor HTML (formato do PDF, editável): web = <iframe>, nativo = WebView ──
  function postEditCalc(p: ProjectState) {
    const pc = calcProject(p as any);
    const calc = pc.calc;
    const tot = pc.totais;
    const cur = getPreset(regionCode).currency;
    const fmt = (n: number) => fmtMoney(Number(n) || 0, cur);
    const R = ratesFor(p.tabela as any);
    const salG = R.salarioDia;
    // Total de dias: o valor editado à mão tem prioridade sobre a contagem
    const totalDias = (p.projeto as any).totalDias ??
      p.dias.reduce((a, x) => a + (x.diaSemTrabalho || (x.folga && !x.inicio && !x.fim) ? 0 : x.meioDia ? 0.5 : 1), 0);
    const dec = (min: number) => (Math.max(0, min) / 60).toFixed(1).replace(".", ",");
    const days = p.dias.map((x: any, i) => {
      const c: any = calc[i] || {};
      return {
        // Cinema: folga sem horas mostra 0; folga trabalhada/feriado mostra o dia a dobrar
        sal: fmt(x.salarioDia ?? (pc.formato === "cinema" ? (c.descanso ? 0 : (c.salarioDia ?? salG)) : salG)),
        wd: weekdayShort(x.data, i18n.language),
        // Folga sem horas (cinema): em branco — o descanso está no último dia trabalhado
        ht: c.descanso ? "" : minutesToHM(c.HT_min || 0), hd: c.descanso ? "" : minutesToHM(c.HD_min || 0),
        // Ajudas efetivas do dia (override do dia ?? global) vêm do motor
        d_ref: fmt(c.ajRef || 0), d_per: fmt(c.ajPer || 0), d_tel: fmt(c.ajTel || 0), d_viat: fmt(c.ajViat || 0), d_mat: fmt(c.ajMat || 0),
        hea_h: dec(c.HEA_min || 0), hea_v: fmt(c.HEA_valor || 0),
        heb_h: dec(c.HEB_min || 0), heb_v: fmt(c.HEB_valor || 0),
        hr_h: dec(c.HR_min || 0), hr_v: fmt(c.HR_valor || 0),
        tot: fmt(c.totalDia || 0),
      };
    });
    // Linha das taxas globais: número com 2 casas (o símbolo € é um span à
    // parte nessas células) — "7" volta como "7,00" ao sair da célula
    const dec2 = (n: any) => formatNumber(Number(n) || 0, 2);
    const g: Record<string, string> = {
      g_sal: dec2(salG),
      g_hea: dec2(R.rateHEA),
      g_heb: dec2(R.rateHEB),
      g_hr: dec2(R.rateHR),
      g_ref: dec2(p.tabela.ajudas?.refeicao),
      g_viat: dec2(p.tabela.ajudas?.viatura),
      g_tel: dec2(p.tabela.ajudas?.telefone),
      g_mat: dec2(p.tabela.ajudas?.material),
      g_per: dec2(p.tabela.ajudas?.perDiem),
    };
    if (pc.formato === "cinema" && pc.semana) {
      // Folha de cinema: salário à semana, tarifas de folga (a dobrar), SS e o
      // bloco do descanso entre semanas — tudo por data-c, como o resto.
      const mf = R.multFolga;
      const w = pc.semana;
      Object.assign(g, {
        // Dia da semana da data de início da semana seguinte (linha B)
        w_wd: weekdayShort((p as any).cinema?.proximaSemana?.data, i18n.language),
        g_sem: dec2(p.tabela.salarioSemana),
        g_fsal: fmt(salG * mf), g_fhea: fmt(R.rateHEA * mf), g_fheb: fmt(R.rateHEB * mf), g_fhr: fmt(R.rateHR * mf),
        bss: fmt(tot.SS_valor ?? 0),
        w_hd: minutesToHM(w.descanso_min), w_saldo: minutesToHM(w.saldo_min), w_seg: minutesToHM(w.segmento_min),
        w_hr_h: dec(w.HR_h * 60), w_hr_v: fmt(w.HR_valor),
      });
    }
    const payload = { type: "ws:calc", totalDias: String(totalDias).replace(".", ","), vb: fmt(tot.ValorBruto), irs: fmt(tot.IRS_valor), iva: fmt(tot.IVA_valor), vf: fmt(tot.ValorFinal), g, days };
    if (Platform.OS === "web") {
      editIframeRef.current?.contentWindow?.postMessage(payload, "*");
      inlineSheetRef.current?.contentWindow?.postMessage(payload, "*");
    } else {
      editWebViewRef.current?.injectJavaScript(`window.__wsApply(${JSON.stringify(payload)}); true;`);
    }
  }

  // Bloco `extra.cinema` para os construtores de folha (só em cinema)
  function cinemaExtra(p: ProjectState, pc: ReturnType<typeof calcProject>) {
    return pc.formato === "cinema" && pc.semana
      ? { cinema: { semana: pc.semana, info: p.cinema, diasSemana: Number(p.tabela.diasSemana) || 5 } }
      : {};
  }

  function buildEditSheet(p: ProjectState) {
    const rPreset = getPreset(regionCode);
    const pc = calcProject(p as any);
    const build = pc.formato === "cinema" ? buildCinemaEditableSheetHtml : buildEditableSheetHtml;
    return conformeLigada(build(
      p.perfil as any, p.projeto as any, p.dias, pc.calc as any, pc.totais as any, p.tabela as any,
      p.notas, i18n.language, regionCode, rPreset.currency, t("tax_disclaimer"), p.condicoes,
      { fiscal: p.fiscal as any, condTitulo: p.condTitulo, condBoxes: p.condBoxes, ...cinemaExtra(p, pc) }
    ));
  }

  async function openEditHtml() {
    let p0 = projectRef.current;
    if (!p0) return;
    // Ecrã com a cópia velha (o sync trouxe uma versão mais recente de outro
    // aparelho): a semente e o editor partem da versão atual. Semear a cópia
    // velha gravava-a por cima da nova, com taxas do salário antigo.
    try {
      const guardado: any = await getProject(p0.id);
      if (guardado && guardadoMaisRecente({ updatedAt: baseStampRef.current ?? p0.updatedAt }, guardado)) {
        await loadProject();
        p0 = projectRef.current;
        if (!p0) return;
      }
    } catch {
      /* segue com o que o ecrã tem */
    }
    if (!p0) return;
    // Semeia as taxas HE se ainda não existirem, para o input e o cálculo
    // coincidirem (e mudar o salário depois já não as altera).
    // Pelo MOTOR (ratesFor), que sabe a base dos dois formatos: publicidade =
    // salário-dia ÷ horas; cinema = semana ÷ dias ÷ horasBase. A fórmula antiga
    // usava salarioDia, que no cinema é undefined → base 0 → as três taxas
    // ficavam gravadas a 0,00 € e ganhavam ao multiplicador. Era o "os valores
    // estão sempre a 0" que o Jorge viu nas folhas de cinema (30/09).
    // HE-A/HE-B a × 1 (escolha "hora normal" do perfil) não se semeiam: ver
    // semeiaTaxaHE — presas e arredondadas pagavam menos e não seguiam o salário.
    // Sem salário (folha acabada de criar, perfil sem valor) não se semeia
    // nada: as taxas ficavam gravadas a 0,00 € e, na publicidade, um 0
    // gravado paga 0 — escrever o salário depois já não as mudava e as horas
    // extra saíam a 0 € no PDF. Vazias, seguem o salário quando for escrito.
    // A regra vive em storage/taxasZero.ts (sementeTaxas), com testes.
    // (numa folha aprovada não se semeia nada: está fechada)
    const patch = ligadaRef.current === "fechada" ? {} : sementeTaxas(p0.tabela as any);
    let p = p0;
    if (Object.keys(patch).length) { p = { ...p0, tabela: { ...p0.tabela, ...patch } }; persist(p); }

    setEditHtmlContent(buildEditSheet(p));
    setEditHtml(true);
  }

  // As LINHAS dos dias da folha aberta (o editor em ecrã inteiro e, na web, a
  // folha inline) passam a ser as de `next`, sem recarregar a folha. Depois de
  // acrescentar/duplicar/remover um dia no editor — e sempre que a lista de
  // dias muda por fora dele (o persist juntou a cópia mais nova; o ecrã
  // recarregou com o editor aberto): as edições vêm com o ÍNDICE da linha.
  function pushRows(next: ProjectState) {
    const pcN = calcProject(next as any);
    const cur = getPreset(regionCode).currency;
    const rowsHtml = conformeLigada(pcN.formato === "cinema"
      ? buildCinemaEditableDayRowsHtml(next.dias, pcN.calc as any, next.tabela as any, cur, i18n.language, regionCode)
      : buildEditableDayRowsHtml(next.dias, pcN.calc as any, next.tabela as any, cur, i18n.language));
    if (Platform.OS === "web") {
      const msg = { type: "ws:setRows", html: rowsHtml };
      editIframeRef.current?.contentWindow?.postMessage(msg, "*");
      inlineSheetRef.current?.contentWindow?.postMessage(msg, "*");
    } else {
      editWebViewRef.current?.injectJavaScript(`window.__wsSetRows(${JSON.stringify(rowsHtml)}); true;`);
    }
    postEditCalc(next);
  }
  refrescarEditorRef.current = () => {
    const p = projectRef.current;
    if (p) pushRows(p);
  };

  function handleEditMessage(ev: MessageEvent) {
    const d: any = ev.data;
    if (!d || !d.type) return;
    // Web: só mensagens das folhas DESTE ecrã. Depois de "Duplicar" (ou de
    // qualquer outra navegação para outro projeto) o ecrã do projeto anterior
    // fica montado por baixo, escondido, com o ouvinte vivo — e aplicava ao
    // SEU projeto cada edição feita na folha do novo, e enviava-a para a
    // cloud. Era o "um projeto passou para o outro / dois projetos iguais"
    // dos italianos (12/10/2026). No nativo o WebView entrega só ao seu ecrã.
    if (Platform.OS === "web") {
      const src = (ev as any).source;
      const minhas = [editIframeRef.current?.contentWindow, inlineSheetRef.current?.contentWindow].filter(Boolean);
      if (!src || !minhas.includes(src)) return;
    }
    const p = projectRef.current;
    if (!p) return;
    if (d.type === "ws:ready") { postEditCalc(p); return; }
    // Saiu de uma célula: re-push dos valores formatados (a célula já não está
    // focada, o ws:calc pode reescrevê-la — "12" → "12,00 €", vazio → automático)
    if (d.type === "ws:blur") { postEditCalc(p); return; }
    // Aprovada com a folha já aberta: o que ainda vier dela não muda nada
    if (ligadaRef.current === "fechada") { pushRows(p); return; }

    // Uma mudança A SÉRIO na folha de exemplo faz dela uma folha a sério (as
    // horas e os valores escritos por cima têm de contar nos totais — ver
    // exemploMarca.ts): cada ramo que muda a folha passa por semExemplo. Só
    // entrar e sair de uma célula (a folha manda a hora/data ao sair, mesmo
    // sem mudança) não pode: o exemplo passava a contar 750 € inventados.

    // Tudo o que segue vem da própria folha e persiste o projeto — marca para
    // o efeito da folha inline NÃO a recarregar (perdia o foco/scroll)
    sheetSelfEdit.current = true;

    // Atualiza SÓ as linhas da tabela de dias (sem recarregar a folha — mantém
    // scroll, zoom e foco). A folha troca as <tr> via window.__wsSetRows.
    if (d.type === "ws:addDay") {
      // Novo dia DO ZERO (duplicar é o outro botão): data +1 e tudo a zeros —
      // as ajudas e horas extra só entram quando forem cobradas/negociadas.
      // Para voltar ao automático numa célula, basta apagá-la.
      const last = p.dias[p.dias.length - 1];
      const nextDate =
        last?.data && dayjs(last.data).isValid()
          ? dayjs(last.data).add(1, "day").format("YYYY-MM-DD")
          : dayjs().format("YYYY-MM-DD");
      // Os valores do dia novo (08:00–18:00, cinema 08:00–19:00, ajudas a 0 —
      // só entram quando negociadas —, horas extra sem override e, no cinema
      // da região PT, o feriado obrigatório marcado a dobrar) vivem num sítio
      // só: storage/novoDia.ts, partilhado com a folha nova e o registo rápido.
      const novo: Dia = novoDia(nextDate, {
        descricao: t("day_description_default", { defaultValue: "Filmagem" }),
        cinema: isCinema(p),
        regiaoPT: regionCode === "pt",
        fim: isCinema(p) ? undefined : fimNovoDiaDe(p),
      });
      const next = semExemplo({ ...p, dias: [...p.dias, novo] });
      persist(next);
      pushRows(next);
      marcarDia(next);
      // (o lembrete diário NÃO conta um dia acrescentado: nasce com as horas por omissão)
      return;
    }
    if (d.type === "ws:toggleFolga" || d.type === "ws:toggleFeriado") {
      // Interruptores por linha da folha de cinema. Folga: mantém as horas que
      // lá estiverem (com horas = folga trabalhada, a dobrar; sem horas =
      // descanso); só troca a descrição se ainda for a predefinida.
      const i = Number(d.i);
      const src = p.dias[i];
      if (!src) return;
      const key = d.type === "ws:toggleFolga" ? "folga" : "feriado";
      const on = !(src as any)[key];
      const patch: any = { [key]: on || undefined };
      if (key === "folga") {
        const defDesc = t("day_description_default", { defaultValue: "Filmagem" });
        const folgaDesc = t("cinema_day_off", { defaultValue: "FOLGA" });
        const cur = String(src.descricao || "").trim();
        if (on && (!cur || cur === defDesc)) patch.descricao = folgaDesc;
        if (!on && cur === folgaDesc) patch.descricao = defDesc;
      }
      const next = semExemplo({ ...p, dias: p.dias.map((x, ix) => (ix === i ? { ...x, ...patch } : x)) });
      persist(next);
      pushRows(next);
      return;
    }
    if (d.type === "ws:dupDay") {
      const i = Number(d.i);
      const src = p.dias[i];
      if (!src) return;
      // A cópia não leva a marca do registo rápido: as horas dela são as de
      // outro dia, ninguém as registou ali (ver storage/registoMarca.ts)
      const clone: Dia = { ...semRegisto(src), pago: false } as Dia;
      const dias = [...p.dias.slice(0, i + 1), clone, ...p.dias.slice(i + 1)];
      const next = semExemplo({ ...p, dias });
      persist(next);
      pushRows(next);
      marcarDia(next);
      // (nem um dia duplicado: são as horas de outro dia)
      return;
    }
    if (d.type === "ws:removeDay") {
      const i = Number(d.i);
      if (p.dias.length <= 1 || !p.dias[i]) return; // um projeto precisa de ≥1 dia
      const next = semExemplo({ ...p, dias: p.dias.filter((_, ix) => ix !== i) });
      persist(next);
      pushRows(next);
      return;
    }
    if (d.type !== "ws:edit") return;
    const num = (v: any) => Number(String(v).replace(",", ".")) || 0;
    // Números escritos na folha podem vir formatados ("250,00 €"). Vazio =
    // volta ao automático (override removido).
    const numOpt = (v: any): number | undefined => {
      const raw = String(v ?? "").replace(/[^\d,.-]/g, "").replace(/\./g, (m, off, str) =>
        // último separador é o decimal; pontos de milhar caem
        str.lastIndexOf(",") > str.lastIndexOf(".") ? "" : m
      ).replace(",", ".");
      if (raw === "" || raw === "-" || raw === ".") return undefined;
      const n = Number(raw);
      return Number.isFinite(n) ? n : undefined;
    };
    // Campos de UMA linha: quebras de linha coladas/inseridas no contenteditable
    // ficavam gravadas e rendiam uma linha fantasma no cabeçalho (o browser dá
    // white-space:pre-wrap a contenteditable). Achata para espaço único.
    const oneLine = (v: any) =>
      String(v ?? "").replace(/\s*[\r\n\u2028\u2029\u0085]+\s*/g, " ").trim();
    // Campos numéricos por-dia editáveis diretamente na folha
    const DIA_NUM = new Set([
      "salarioDia", "ajRefeicao", "ajViatura", "ajTelefone", "ajMaterial", "ajPerDiem",
      "heaHoras", "hebHoras", "hrHoras", "heaValor", "hebValor", "hrValor", "totalDia",
    ]);
    // Campos da folha de cinema (linha B, overrides da semana, tipo). Os
    // <input> de hora/data da linha B postam como k:"dia" SEM índice (o script
    // é partilhado com a folha de publicidade), por isso o case "dia" também
    // cai aqui quando não há índice.
    const applyCinema = (f: string, value: any): ProjectState | null => {
      const c: any = { ...(p.cinema ?? {}) };
      if (f === "proxData" || f === "data") {
        const iso = parseDataPT(value);
        if (!iso) return null;
        c.proximaSemana = { ...(c.proximaSemana ?? {}), data: iso };
      } else if (f === "proxInicio") {
        c.proximaSemana = { ...(c.proximaSemana ?? {}), inicio: String(value ?? "") };
      } else if (f === "proxNumero") {
        c.proximaSemana = { ...(c.proximaSemana ?? {}), numero: oneLine(value) };
      } else if (f === "hrSemanaHoras" || f === "hrSemanaValor") {
        c[f] = numOpt(value);
      } else if (f === "tipoProducao" || f === "semanaDatas") {
        c[f] = oneLine(value);
      } else return null;
      return { ...p, cinema: c };
    };
    let next: ProjectState = p;
    switch (d.k) {
      case "perfil": next = { ...p, perfil: { ...p.perfil, [d.f]: oneLine(d.value) } }; break;
      case "projeto": {
        // Numa folha ligada são os da produção (a folha já os mostra sem campo)
        if (ligadaRef.current !== "nao" && CAMPOS_DA_PRODUCAO.has(d.f)) { sheetSelfEdit.current = false; return; }
        const val = d.f === "totalDias" ? numOpt(d.value) : oneLine(d.value);
        next = { ...p, projeto: { ...p.projeto, [d.f]: val } };
        break;
      }
      case "fiscal": next = { ...p, fiscal: { ...p.fiscal, [d.f]: num(d.value) } }; break;
      case "cinema": {
        const r = applyCinema(d.f, d.value);
        if (!r) return;
        next = r;
        break;
      }
      case "tabela": {
        // Taxas €/h apagadas na folha = volta ao automático (hora normal × 1,5 /
        // × 2 / × 3). Antes ficava 0 gravado e pagava 0 € por cada hora extra.
        const taxa = d.f === "rateHEA" || d.f === "rateHEB" || d.f === "rateHR";
        let tabela: any = { ...p.tabela, [d.f]: taxa ? numOpt(d.value) : num(d.value) };
        // O salário: os zeros que a folha tinha ao ABRIR sem salário (a semente
        // antiga do editor) saem quando ele é escrito — só esses, e uma vez.
        // Não se decide pela tecla anterior: a folha manda cada tecla, e apagar
        // para reescrever passava por 0 e tirava um 0 posto de propósito.
        if (d.f === "salarioDia") {
          const r = editarSalario(p.tabela as any, num(d.value), zerosSemeadosRef.current);
          zerosSemeadosRef.current = r.semeados;
          tabela = r.tabela;
        }
        // Uma taxa escrita aqui (também um 0) é escolha de quem a escreveu: a
        // tabela fica marcada e os outros zeros da semente antiga saem já (ver
        // escreverTaxa) — um 0 escrito antes do salário já não sai depois
        if (taxa && !isCinema(p)) {
          const r = escreverTaxa(p.tabela as any, d.f, numOpt(d.value), zerosSemeadosRef.current);
          zerosSemeadosRef.current = r.semeados;
          tabela = r.tabela;
        }
        next = { ...p, tabela };
        break;
      }
      case "ajudas": next = { ...p, tabela: { ...p.tabela, ajudas: { ...(p.tabela.ajudas as any), [d.f]: num(d.value) } } }; break;
      case "dia": {
        if (d.i == null || Number.isNaN(Number(d.i))) {
          // Sem índice = linha B da folha de cinema (ver applyCinema)
          const r = applyCinema(d.f, d.value);
          if (!r) return;
          next = r;
          break;
        }
        // A linha i ainda é a do dia que a folha tinha à frente? A lista pode
        // ter mudado por fora (registo rápido, sync, recarga) e esta edição ser
        // o blur do __wsSetRows, com o índice VELHO: aplicada, ia parar a outro
        // dia. Deita-se fora e a folha recebe as linhas de agora outra vez.
        if (!edicaoServeALinha(p.dias, Number(d.i), d.dd)) {
          sheetSelfEdit.current = false; // não houve gravação
          pushRows(p);
          return;
        }
        let val: any = d.value;
        if (d.f === "data") {
          const iso = parseDataPT(d.value);
          if (!iso) return; // data inválida — a folha já a reverteu ao sair da célula
          val = iso;
        } else if (d.f === "pago") {
          val = !!d.value;
        } else if (DIA_NUM.has(d.f)) {
          val = numOpt(d.value); // undefined = volta ao automático
        }
        next = {
          ...p,
          // Cinema (região PT): mudar a data re-avalia o feriado — só se a
          // data mudar mesmo (ver storage/diaEdicao.ts)
          dias: p.dias.map((x, ix) => (ix !== d.i ? x : editarCampoDia(x, d.f, val, isCinema(p) && regionCode === "pt"))),
        };
        break;
      }
      case "notas": next = { ...p, notas: d.value }; break;
      case "condicoes": next = { ...p, condicoes: d.value }; break;
      case "condTitulo": next = { ...p, condTitulo: oneLine(d.value) }; break;
      case "condBox": {
        const boxes = Array.isArray(p.condBoxes) ? [...p.condBoxes] : [];
        if (!boxes[d.i]) return;
        boxes[d.i] = { ...boxes[d.i], [d.f]: d.value };
        next = { ...p, condBoxes: boxes };
        break;
      }
      default: return;
    }
    // Nada mudou (a folha manda a hora/data ao sair da célula mesmo sem
    // alteração): não se grava nada — e a folha de exemplo continua exemplo.
    if (JSON.stringify(next) === JSON.stringify(p)) {
      sheetSelfEdit.current = false; // não houve gravação: a próxima recarga conta
      postEditCalc(p);
      return;
    }
    next = semExemplo(next);
    persist(next);
    postEditCalc(next);
    // Uma linha de dia (com índice; sem ele é a linha B do cinema)
    if (d.k === "dia" && d.i != null && !Number.isNaN(Number(d.i))) {
      marcarDia(next);
      // Lembrete diário: as HORAS da linha de hoje foram mexidas — o lembrete de
      // hoje cala-se (só os campos de horas; ver eCampoDeHoras e src/lib/lembrete.ts).
      // Menos se a linha ficou com um turno ABERTO (acertou-se a Entrada e a
      // Saída continua por marcar): o dia vale 0 € até haver Saída e o
      // lembrete dessa noite tem de tocar — desfaz-se o aviso, se o havia.
      const linha = next.dias[Number(d.i)];
      const aviso = avisoDaEdicaoDeHoras(d.f, linha);
      if (aviso === "desnotar") desnotarDiaEditado(linha?.data);
      else if (aviso === "notar") notarDiaEditado(linha?.data);
    }
  }

  // ✅ Export robusto: usa SEMPRE o estado atual em memória (ref)
  async function handleExportPDF(opts?: { orientation: "landscape" | "portrait"; fontScale?: number }) {
    const noEcra = projectRef.current;

    if (!noEcra) {
      avisar(t("error"), t("proj_not_ready"));
      return;
    }

    // O mesmo cuidado do openEditHtml: se o armazenamento tem uma cópia mais
    // nova do que a do ecrã (o registo rápido marcou a Entrada de hoje noutro
    // separador ou noutro aparelho, e este ecrã não deu por isso), o PDF sai
    // dessa — senão saía sem o dia de hoje, e é com ele que se fatura. Com uma
    // gravação deste ecrã a meio não se troca nada: a cópia do ecrã é a que
    // está a ser gravada (e o persist junta-a à mais nova).
    try {
      if (gravacoesRef.current === 0) {
        const guardado = await getProject(noEcra.id);
        if (guardado && gravacoesRef.current === 0 && guardadoMaisRecente({ updatedAt: baseStampRef.current ?? noEcra.updatedAt }, guardado)) {
          mostrarFolha(guardado);
          refrescarEditorRef.current();
        }
      }
    } catch {
      /* segue com o que o ecrã tem */
    }
    const p = projectRef.current ?? noEcra;

    // Exports de PDF são ilimitados no plano gratuito (o PDF é o recibo com
    // que o técnico é pago — nunca se bloqueia).
    const pcLocal = calcProject(p as any);
    const calculosLocal = pcLocal.calc;
    const totaisLocal = pcLocal.totais;

    // valida horas
    const erros = problemasDosDias(p.dias, isCinema(p), t as any);
    if (erros.length > 0) {
      avisar(t("check_data"), erros.join("\n"));
      return;
    }

    try {
      const rPreset = getPreset(regionCode);
      // Marca no PDF: a escolha do perfil DONO da folha (projetos antigos sem
      // perfil → o ativo). Se não se conseguir ler, fica ligada, como de origem.
      // (o ProjectState deste ecrã é o de models/, que não declara o profileId)
      const donoId = (p as { profileId?: string }).profileId;
      const dono = await (donoId ? getProfileById(donoId) : getActiveProfile()).catch(() => null);
      const semMarca = dono?.pdfMarca === false;
      await exportPDF(
        p.perfil,
        p.projeto,
        p.dias,
        calculosLocal,
        totaisLocal,
        p.tabela,
        undefined,
        p.notas,
        i18n.language,
        regionCode,
        rPreset.currency,
        t("tax_disclaimer"),
        p.condicoes,
        {
          fiscal: p.fiscal as any,
          condTitulo: p.condTitulo,
          condBoxes: p.condBoxes,
          orientation: opts?.orientation ?? "landscape",
          fontScale: opts?.fontScale ?? 1,
          semMarca,
          ...cinemaExtra(p, pcLocal),
        }
      );
      // Medir a ativação (lib/eventos.ts) e o passo "Exportar o PDF" (só uma
      // folha a sério conta). Em silêncio: nunca atrasa nem estraga o export.
      const exemploFolha = eExemplo(p);
      registarExportacaoPdf(userRef.current?.id, {
        formato: pcLocal.formato === "cinema" ? "cinema" : "publicidade",
        orientacao: opts?.orientation ?? "landscape",
        exemplo: exemploFolha,
      }).catch(() => {});
      if (!exemploFolha) marcarPasso(userRef.current?.id, "pdf").catch(() => {});
      // Lembrete diário: a sugestão única (uma vez por aparelho), depois do
      // PDF de uma folha a sério. No telemóvel/tablet; na web não faz nada.
      if (!exemploFolha) sugerirLembrete().catch(() => {});
    } catch (e) {
      console.error(e);
      avisar(t("error"), t("pdf_error"));
    }
  }

  // ("Aplicar perfil ativo" foi removido: o perfil ativo aplica-se sozinho a
  // cada projeto NOVO no createProject — dados pessoais, condições, salário,
  // taxas €/h, regras de HE e ajudas. Tudo continua editável na folha.)

  // Write-through: editar um multiplicador recalcula a taxa €/h a partir do salário atual
  function applyMult(
    multKey: "multHEA" | "multHEB" | "multHR",
    rateKey: "rateHEA" | "rateHEB" | "rateHR",
    m: number
  ) {
    const cur = projectRef.current!.tabela;
    const base = (cur.salarioDia || 0) / (cur.H_dia || 11);
    setP("tabela", { ...cur, [multKey]: m, [rateKey]: Math.round(base * m * 100) / 100 });
  }

  function addDia() {
    const p = projectRef.current!;
    const last = p.dias[p.dias.length - 1];
    const nextDate = last
      ? dayjs(last.data).add(1, "day").format("YYYY-MM-DD")
      : dayjs().format("YYYY-MM-DD");

    const novo: Dia = {
      descricao: t("day_description_default"),
      data: nextDate,
      continuo: false,
      inicio: "08:00",
      refeicaoTrabalho: "00:00",
      jantarTrabalho: "00:00",
      fim: fimNovoDiaDe(p) ?? "18:00",
      meioDia: false,
      tempoTransporteMin: 0,
      diaSemTrabalho: false,
    };
    setP("dias", [...p.dias, novo]);
  }

  function updateDia(i: number, patch: Partial<Dia>) {
    const p = projectRef.current!;
    const dias = p.dias.map((d, idx) => (idx === i ? { ...d, ...patch } : d));
    setP("dias", dias);
  }

  // Duplica um dia logo a seguir, com a data avançada +1 dia (estilo "arrastar" do Excel)
  function duplicateDia(i: number) {
    const p = projectRef.current!;
    const src = p.dias[i];
    const copy: Dia = {
      ...semRegisto(src), // a cópia não leva a marca do registo rápido
      data: dayjs(src.data).add(1, "day").format("YYYY-MM-DD"),
    };
    const dias = [...p.dias.slice(0, i + 1), copy, ...p.dias.slice(i + 1)];
    setP("dias", dias);
  }

  function removeDia(i: number) {
    const p = projectRef.current!;
    if (p.dias.length <= 1) {
      if (Platform.OS === "web") {
        window.alert(t("min_one_day"));
      } else {
        Alert.alert(t("days"), t("min_one_day"));
      }
      return;
    }

    if (Platform.OS === "web") {
      if (window.confirm(t("remove_day_confirm"))) {
        const next = p.dias.filter((_, idx) => idx !== i);
        setP("dias", next);
      }
    } else {
      Alert.alert(t("remove_day"), t("remove_day_confirm"), [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("delete"),
          style: "destructive",
          onPress: () => {
            const next = p.dias.filter((_, idx) => idx !== i);
            setP("dias", next);
          },
        },
      ]);
    }
  }

  // ------- Menu ⋯ (itens IDÊNTICOS ao menu da lista de projetos) -------

  function askConfirm(title: string, msg: string, onYes: () => void, yesLabel: string, destructive = false) {
    if (Platform.OS === "web") {
      if ((window as any).confirm(`${title}\n\n${msg}`)) onYes();
      return;
    }
    Alert.alert(title, msg, [
      { text: t("cancel"), style: "cancel" },
      { text: yesLabel, style: destructive ? "destructive" : "default", onPress: onYes },
    ]);
  }

  // pago ⟺ arquivado: marcar como pago arquiva; "a receber" desarquiva
  function handleTogglePaid() {
    const p = projectRef.current!;
    if (p.pago) {
      askConfirm(
        t("mark_to_receive", { defaultValue: "Marcar como a receber" }),
        t("unarchive_msg", { defaultValue: "Volta para 'A Receber' como não pago. Podes voltar a marcar como pago depois." }),
        async () => {
          await markProjectToReceive(p.id);
          await loadProject();
          // Empurra já o estado novo para a cloud (o outro aparelho não
          // pode ficar à espera do sync de foreground)
          const cur = projectRef.current;
          if (cur && user) syncProjectToCloud(user.id, cur as any);
          showToast(t("toast_unarchived", { defaultValue: "✓ Projeto de volta a 'A Receber'" }));
        },
        t("mark_to_receive", { defaultValue: "Marcar como a receber" })
      );
    } else {
      askConfirm(
        t("mark_paid_title", { defaultValue: "Marcar como pago" }),
        t("mark_paid_archive_msg", { defaultValue: "O projeto passa a Pago e vai para Arquivados. Podes reverter em Arquivados › Desarquivar." }),
        async () => {
          await markProjectPaidAndArchive(p.id);
          await loadProject();
          const cur = projectRef.current;
          if (cur && user) syncProjectToCloud(user.id, cur as any);
          showToast(t("toast_paid_archived", { defaultValue: "✓ Projeto marcado como pago e arquivado" }));
        },
        t("mark_paid", { defaultValue: "Marcar como pago" })
      );
    }
  }

  // Cinema: a folha da semana seguinte, com o mesmo cabeçalho e as datas +7
  async function handleDuplicateNextWeek() {
    try {
      const newId = await duplicateProjectNextWeek(projectRef.current!.id);
      router.push(`/projects/${newId}`);
    } catch (e) {
      console.error("Erro ao duplicar para a semana seguinte", e);
      avisar(t("error"), t("duplicate_error"));
    }
  }

  async function handleDuplicate() {
    try {
      const newId = await duplicateProject(projectRef.current!.id);
      router.push(`/projects/${newId}`);
    } catch (e) {
      console.error("Erro ao duplicar projeto", e);
      avisar(t("error"), t("duplicate_error"));
    }
  }

  function handleDeleteProject() {
    const p = projectRef.current!;
    askConfirm(
      t("delete_project_title"),
      ligacao ? t("producao.lista.apagar_ligada", { producao: ligacao.producao.nome }) : t("delete_project_msg"),
      async () => {
        // idempotentes: cobre o projeto esteja onde estiver (ativo/arquivado)
        await deleteProject(p.id).catch(() => {});
        await deleteArchivedProject(p.id).catch(() => {});
        if (user) await deleteProjectFromCloud(user.id, p.id);
        router.replace("/projects");
      },
      t("delete"),
      true
    );
  }

  async function handleClearAll() {
    if (travada()) return;
    const p = projectRef.current!;
    askConfirm(
      t("clear_project", { defaultValue: "Limpar projeto" }),
      t("clear_project_msg", { defaultValue: "Apaga o título, os dias, as horas, as notas e os dados da produção. Os impostos voltam aos da tua região. O teu nome, NIF, IBAN, salário e valores de horas extra ficam." }),
      async () => {
          const empty = folhaLimpa(p, {
            descricao: t("day_description_default"),
            fiscal: await getEffectiveFiscal(),
          });
          await persist(ligacao ? (folhaRecomecada(empty as any, ligacao) as any) : empty);
      },
      t("delete"),
      true
    );
  }


  // (As secções "Parâmetros da tabela" e "Fiscal" saíram daqui: todos os
  // valores editam-se diretamente na folha; os parâmetros de base vêm do
  // perfil aplicado.)

  // Diálogo de exportação (orientação + previews). É renderizado DENTRO do
  // modal que estiver aberto (editor/preview): no iOS, um Modal irmão de outro
  // Modal apresentado nunca chega a aparecer — tem de ser filho.
  const runPendingExport = () => {
    const job = pendingExportRef.current;
    if (!job) return;
    pendingExportRef.current = null;
    handleExportPDF(job);
  };

  const renderExportDialog = () => (
    <Modal
      transparent
      animationType="fade"
      visible={exportOpen}
      onRequestClose={() => setExportOpen(false)}
      onDismiss={() => {
        // iOS: dispara quando o diálogo terminou mesmo de fechar — só aqui é
        // seguro apresentar o share sheet.
        if (Platform.OS === "ios" && pendingExportRef.current) setTimeout(runPendingExport, 300);
      }}
    >
      <Pressable
        style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center", paddingHorizontal: 24 }}
        onPressIn={() => {
          toqueNoFundo.current = true;
        }}
        onPress={() => {
          if (toqueNoFundo.current) setExportOpen(false);
          toqueNoFundo.current = false;
        }}
      >
        <Pressable
          style={{ width: "100%", maxWidth: 460, backgroundColor: COLORS.card, borderRadius: 18, borderWidth: 1, borderColor: COLORS.border, overflow: "hidden" }}
          onPress={() => {}}
        >
          {/* Com scroll: com os dados da 1.ª exportação e o teclado aberto, o
              diálogo não cabia num telemóvel */}
          <ScrollView style={{ maxHeight: winH * 0.88 }} contentContainerStyle={{ padding: 18 }} keyboardShouldPersistTaps="handled" bounces={false}>
          <Text style={{ fontSize: 17, fontWeight: "900", color: COLORS.text, textAlign: "center", marginBottom: 14 }}>
            {t("export_pdf", { defaultValue: "Exportar PDF" })}
          </Text>

          {/* Último sítio antes de o PDF seguir: horas pagas a 0 € */}
          {avisoTaxas && (
            <AvisoTaxasZero
              aviso={avisoTaxas}
              valor={fmtMoney(avisoTaxas.diferenca, getPreset(regionCode).currency)}
              onCorrigir={usarTaxaAutomatica}
              onManter={manterTaxasZero}
              style={{ marginBottom: 14 }}
            />
          )}

          {dadosExp && (
            <View style={{ marginBottom: 16 }}>
              <Text style={{ fontSize: 15, fontWeight: "900", color: COLORS.text }}>
                {t("exp_data_title", { defaultValue: "Os teus dados na folha" })}
              </Text>
              <Text style={{ fontSize: 12, color: COLORS.sub, marginTop: 2, marginBottom: 10, lineHeight: 17 }}>
                {t("exp_data_hint", { defaultValue: "Saem no PDF e ficam no teu perfil para as próximas folhas." })}
              </Text>
              {CAMPOS_DADOS.map((k) => (
                <View key={k} style={{ marginBottom: 8 }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: COLORS.sub, marginBottom: 4 }}>
                    {k === "nome"
                      ? t("name", { defaultValue: "Nome" })
                      : k === "email"
                      ? t("email", { defaultValue: "Email" })
                      : k === "telefone"
                      ? t("phone", { defaultValue: "Telefone" })
                      : k === "nif"
                      ? t("nif", { defaultValue: "NIF" })
                      : t("iban", { defaultValue: "IBAN" })}
                  </Text>
                  <TextInput
                    value={dadosExp[k]}
                    onChangeText={(v) => setDadosExp((d) => (d ? { ...d, [k]: v } : d))}
                    autoCapitalize={k === "nome" ? "words" : k === "iban" || k === "nif" ? "characters" : "none"}
                    autoCorrect={false}
                    // NIF com teclado completo: o NIF espanhol, o codice fiscale
                    // italiano ou o BTW-nr holandês têm letras
                    keyboardType={k === "email" ? "email-address" : k === "telefone" ? "phone-pad" : "default"}
                    style={{ backgroundColor: "#E8EBF0", borderRadius: 10, paddingHorizontal: 12, paddingVertical: Platform.OS === "web" ? 9 : 8, fontSize: 15, color: COLORS.text }}
                  />
                </View>
              ))}
            </View>
          )}

          {/* Orientação com pré-visualização real de ambas. Larguras 2:1 —
              com os rácios A4 (√2 e 1/√2) as duas miniaturas ficam com a
              MESMA altura, alinhadas e centradas (antes o horizontal era um
              cartãozinho baixo ao lado de um vertical gigante). */}
          <View style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", justifyContent: "center", marginBottom: 14 }}>
            {([
              { k: "landscape", label: t("print_landscape", { defaultValue: "Horizontal" }), ratio: 297 / 210, flex: 2 },
              { k: "portrait", label: t("print_portrait", { defaultValue: "Vertical" }), ratio: 210 / 297, flex: 1 },
            ] as const).map((o) => {
              const on = expOrientation === o.k;
              return (
                <Pressable key={o.k} onPress={() => setExpOrientation(o.k)} style={{ flex: o.flex }}>
                  <View
                    style={{
                      width: "100%",
                      aspectRatio: o.ratio,
                      borderWidth: 2,
                      borderColor: on ? COLORS.text : COLORS.border,
                      borderRadius: 10,
                      overflow: "hidden",
                      backgroundColor: "#fff",
                    }}
                  >
                    {Platform.OS === "web" ? (
                      // @ts-ignore — iframe web-only
                      <iframe
                        srcDoc={exportPreviewHtml}
                        scrolling="no"
                        style={{ width: "100%", height: "100%", border: "none", pointerEvents: "none", overflow: "hidden" } as any}
                        title={o.label}
                      />
                    ) : WebView ? (
                      <NativeThumb html={exportPreviewHtml} />
                    ) : null}
                    {/* overlay: o clique seleciona o cartão (o iframe engolia-o) */}
                    <Pressable
                      onPress={() => setExpOrientation(o.k)}
                      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
                    />
                  </View>
                  <Text style={{ textAlign: "center", marginTop: 6, fontWeight: "900", fontSize: 13, color: on ? COLORS.text : COLORS.sub }}>
                    {on ? "● " : "○ "}{o.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => {
              // Os dados escritos aqui entram na folha ANTES do PDF sair
              if (dadosExp) aplicarDadosExp(dadosExp);
              if (Platform.OS === "web") {
                setExportOpen(false);
                handleExportPDF({ orientation: expOrientation });
                return;
              }
              // Nativo: agenda; o onDismiss do diálogo (iOS) dispara quando o
              // fecho termina. Timer = rede de segurança / Android.
              pendingExportRef.current = { orientation: expOrientation };
              setExportOpen(false);
              setTimeout(runPendingExport, Platform.OS === "ios" ? 2500 : 1200);
            }}
            style={({ pressed }) => [{ alignItems: "center", paddingVertical: 13, borderRadius: 999, backgroundColor: COLORS.text }, pressed && { opacity: 0.85 }]}
          >
            <Text style={{ color: COLORS.bg, fontWeight: "900", fontSize: 15 }}>{t("export_pdf", { defaultValue: "Exportar PDF" })}</Text>
          </Pressable>
          <Pressable onPress={() => setExportOpen(false)} style={({ pressed }) => [{ alignItems: "center", paddingVertical: 10, marginTop: 4 }, pressed && { opacity: 0.7 }]}>
            <Text style={{ color: COLORS.sub, fontWeight: "800", fontSize: 13 }}>{t("cancel", { defaultValue: "Cancelar" })}</Text>
          </Pressable>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );

  // Página do projeto no telemóvel: só os stats + botão para abrir a folha
  const renderMobileStats = () => {
    const gs = getStrings(i18n.language, regionCode);
    const currency = getPreset(regionCode).currency;
    const money = (n: number) => fmtMoney(Number(n) || 0, currency);
    const mName = new Intl.DateTimeFormat(i18n.language, { month: "long" }).format(new Date(2000, (project!.projeto.mes || 1) - 1, 1));
    const monthCap = mName.charAt(0).toUpperCase() + mName.slice(1);
    return (
      <View>
        {/* Título editável no próprio sítio: tocar → escrever → Enter/sair grava */}
        {editingTitle ? (
          <TextInput
            value={renameVal}
            onChangeText={setRenameVal}
            style={[ss.mStatsTitle, { borderBottomWidth: 2, borderColor: COLORS.border, paddingVertical: 2 }]}
            placeholder={t("project_name", { defaultValue: "Nome do projeto" })}
            placeholderTextColor={COLORS.sub}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={saveTitleInline}
            onBlur={saveTitleInline}
          />
        ) : (
          <Pressable onPress={openRenameTitle} hitSlop={6}>
            <Text style={ss.mStatsTitle} numberOfLines={2}>
              {nomeDoProjeto(project!)}
              {"  "}<Ionicons name="pencil-outline" size={16} color={COLORS.sub} />
            </Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => { if (!travada()) setMonthPickerOpen(true); }}
          hitSlop={6}
          style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" }, pressed && { opacity: 0.6 }]}
        >
          <Text style={ss.mStatsSub}>{monthCap} {project!.projeto.ano}</Text>
          <Ionicons name="chevron-down" size={14} color={COLORS.sub} />
        </Pressable>

        {/* Só "Editar folha" — o export vive dentro do editor (botão Export PDF) */}
        <Pressable onPress={openEditHtml} style={({ pressed }) => [ss.mOpenBtn, pressed && { opacity: 0.9 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name={fechada ? "eye-outline" : "create-outline"} size={17} color="#fff" />
            <Text style={ss.mOpenBtnText}>{fechada ? t("producao.faixa.ver") : t("edit_sheet", { defaultValue: "Editar folha" })}</Text>
          </View>
        </Pressable>

        {avisoTaxas && (
          <AvisoTaxasZero
            aviso={avisoTaxas}
            valor={money(avisoTaxas.diferenca)}
            onCorrigir={usarTaxaAutomatica}
            onManter={manterTaxasZero}
            style={{ marginBottom: 10 }}
          />
        )}

        <View style={ss.mStatsPanel}>
          <StatLine label={gs.totalDays} value={String(totalDias)} />
          <StatLine label={gs.vb} value={money(totais.ValorBruto)} />
          <StatLine label={gs.irs} value={money(totais.IRS_valor)} />
          <StatLine label={gs.iva} value={money(totais.IVA_valor)} />
          {isCinema(project) && (
            <StatLine label={getCinemaStrings(i18n.language, regionCode).ss} value={money((totais as any).SS_valor ?? 0)} />
          )}
          <StatLine label={gs.vf} value={money(totais.ValorFinal)} strong last />
        </View>

      </View>
    );
  };

  // Formulário de edição para telemóvel (tátil, sem tabela/zoom).
  const renderMobileForm = () => {
    const p = project!;
    const gs = getStrings(i18n.language, regionCode);
    const L = (x: string) => x.replace(/\s*:$/, "");
    const currency = getPreset(regionCode).currency;
    const money = (n: number) => fmtMoney(Number(n) || 0, currency);
    const curSym = getPreset(regionCode).currencySymbol;
    const aj = p.tabela.ajudas ?? {};
    const setTabela = (patch: any) => setP("tabela", { ...p.tabela, ...patch });
    const setAj = (patch: any) => setP("tabela", { ...p.tabela, ajudas: { ...aj, ...patch } });
    // Taxas efetivas (publicidade: salário/dia ÷ H_dia; cinema: semana ÷ 5 ÷ 10)
    const RR = ratesFor(p.tabela as any);
    const salaryGlobal = RR.salarioDia;
    const vHEA = RR.rateHEA;
    const vHEB = RR.rateHEB;
    const vHR = RR.rateHR;

    return (
      <View>
        <Section title={t("title_placeholder", { defaultValue: "Título" })}>
          <Input value={p.projeto.titulo ?? ""} onChangeText={(v) => setP("projeto", { ...p.projeto, titulo: v })} placeholder={t("title_placeholder", { defaultValue: "Título" })} compact />
        </Section>

        <Section
          title={L(gs.personalData)}
          collapsible
          defaultCollapsed
        >
          <Input label={L(gs.name)} value={p.perfil.nome} onChangeText={(v) => setP("perfil", { ...p.perfil, nome: v })} />
          <Input label={L(gs.role)} value={p.perfil.funcao} onChangeText={(v) => setP("perfil", { ...p.perfil, funcao: v })} />
          <Input label={L(gs.phone)} value={p.perfil.telefone} onChangeText={(v) => setP("perfil", { ...p.perfil, telefone: v })} />
          <Input label={L(gs.email)} value={p.perfil.email} onChangeText={(v) => setP("perfil", { ...p.perfil, email: v })} />
          <Input label={L(gs.nif)} value={p.perfil.nif ?? ""} onChangeText={(v) => setP("perfil", { ...p.perfil, nif: v })} />
          <Input label={L(gs.iban)} value={p.perfil.iban ?? ""} onChangeText={(v) => setP("perfil", { ...p.perfil, iban: v })} />
          <Input label={L(gs.swift)} value={p.perfil.swift ?? ""} onChangeText={(v) => setP("perfil", { ...p.perfil, swift: v })} />
          <Input label={L(gs.companyLabel)} value={p.perfil.empresa ?? ""} onChangeText={(v) => setP("perfil", { ...p.perfil, empresa: v })} />
        </Section>

        <Section title={L(gs.productionSection)} collapsible defaultCollapsed>
          <Input label={L(gs.film)} value={p.projeto.filme} onChangeText={(v) => setP("projeto", { ...p.projeto, filme: v })} />
          <Input label={L(gs.productionLabel)} value={p.projeto.produtora} onChangeText={(v) => setP("projeto", { ...p.projeto, produtora: v })} />
          <Input label={L(gs.productionNif)} value={p.projeto.nifProdutora ?? ""} onChangeText={(v) => setP("projeto", { ...p.projeto, nifProdutora: v })} />
        </Section>

        <Section title={t("fixed_conditions", { defaultValue: "Condições fixas (taxas)" })} collapsible defaultCollapsed>
          <Grid2>
            {isCinema(p) ? (
              <Num label={`${L(gs.salary)} · ${getCinemaStrings(i18n.language, regionCode).weekWord} (${curSym})`} value={Number(p.tabela.salarioSemana ?? 0)} onChange={(n) => setTabela({ salarioSemana: n })} />
            ) : (
              <Num label={`${L(gs.salary)} (${curSym})`} value={salaryGlobal} onChange={(n) => setTabela({ salarioDia: n })} />
            )}
            <Num label={`${L(gs.overtimeA)} (${curSym}/h)`} value={vHEA} onChange={(n) => setTabela({ rateHEA: n })} />
            <Num label={`${L(gs.overtimeB)} (${curSym}/h)`} value={vHEB} onChange={(n) => setTabela({ rateHEB: n })} />
            <Num label={`${L(gs.recoveryHours)} (${curSym}/h)`} value={vHR} onChange={(n) => setTabela({ rateHR: n })} />
            <Num label={`${L(gs.meal)} (${curSym})`} value={Number(aj.refeicao ?? 0)} onChange={(n) => setAj({ refeicao: n })} />
            <Num label={`${L(gs.telephone)} (${curSym})`} value={Number(aj.telefone ?? 0)} onChange={(n) => setAj({ telefone: n })} />
            <Num label={`${L(gs.vehicle)} (${curSym})`} value={Number(aj.viatura ?? 0)} onChange={(n) => setAj({ viatura: n })} />
            <Num label={`${L(gs.material)} (${curSym})`} value={Number(aj.material ?? 0)} onChange={(n) => setAj({ material: n })} />
            <Num label={`${L(gs.perDiem)} (${curSym})`} value={Number(aj.perDiem ?? 0)} onChange={(n) => setAj({ perDiem: n })} />
          </Grid2>
        </Section>

        <Section title={t("days", { defaultValue: "Dias" })}>
          {p.dias.map((d, i) => {
            const c = calculos[i] ?? ({} as any);
            return (
              <View key={i} style={[ss.dayCard, d.pago && ss.dayCardPaid]}>
                <View style={ss.dayHeader}>
                  <Text style={ss.dayHeaderTitle}>
                    {t("day", { defaultValue: "Dia" })} {i + 1}
                    {d.data ? `  ·  ${formatDateDisplay(d.data, i18n.language)}` : ""}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                    <Pressable onPress={() => updateDia(i, { pago: !d.pago } as any)} style={[ss.pagoChip, d.pago && ss.pagoChipOn]}>
                      <Text style={[ss.pagoChipText, d.pago && ss.pagoChipTextOn]}>{d.pago ? "✓ " : ""}{t("paid", { defaultValue: "Pago" })}</Text>
                    </Pressable>
                    <Pressable onPress={() => duplicateDia(i)} style={({ pressed }) => [ss.pillGhost, pressed && { opacity: 0.85 }]}>
                      <Text style={ss.pillGhostText}>⧉</Text>
                    </Pressable>
                    {p.dias.length > 1 && (
                      <Pressable onPress={() => removeDia(i)} style={({ pressed }) => [ss.pillGhost, { borderColor: COLORS.danger }, pressed && { opacity: 0.85 }]}>
                        <Text style={[ss.pillGhostText, { color: COLORS.danger }]}>✕</Text>
                      </Pressable>
                    )}
                  </View>
                </View>

                <DateField label={L(gs.date)} value={d.data} onChangeText={(v) => updateDia(i, { data: v })} />
                <Input label={L(gs.description)} value={d.descricao ?? ""} onChangeText={(v) => updateDia(i, { descricao: v })} />
                <Grid3>
                  <TimeField label={L(gs.start)} value={d.inicio} onChangeText={(v) => updateDia(i, { inicio: v })} />
                  <TimeField label={L(gs.mealBreak)} value={d.refeicaoTrabalho} onChangeText={(v) => updateDia(i, { refeicaoTrabalho: v })} />
                  <TimeField label={L(gs.end)} value={d.fim} onChangeText={(v) => updateDia(i, { fim: v })} />
                </Grid3>
                <Grid2>
                  <Num label={t("transport_min", { defaultValue: "Transporte (min)" })} value={d.tempoTransporteMin ?? 0} onChange={(n) => updateDia(i, { tempoTransporteMin: Math.max(0, Math.round(n)) })} />
                  <Input
                    label={`${L(gs.salary)}/${t("day", { defaultValue: "dia" }).toLowerCase()} (${curSym})`}
                    keyboardType="numeric"
                    value={d.salarioDia != null ? String(d.salarioDia) : ""}
                    placeholder={money(salaryGlobal)}
                    onChangeText={(v) => updateDia(i, { salarioDia: v.trim() === "" ? undefined : Number(v.replace(",", ".")) || 0 } as any)}
                  />
                </Grid2>

                <View style={ss.metricsRow}>
                  <Metric label={L(gs.workHours)} value={minutesToHM(c.HT_min ?? 0)} />
                  <Metric label={L(gs.restHours)} value={minutesToHM(c.HD_min ?? 0)} />
                  <Metric label={L(gs.overtimeA)} value={`${((c.HEA_min ?? 0) / 60).toFixed(1)}h · ${money(c.HEA_valor ?? 0)}`} />
                  <Metric label={L(gs.overtimeB)} value={`${((c.HEB_min ?? 0) / 60).toFixed(1)}h · ${money(c.HEB_valor ?? 0)}`} />
                  <Metric label={L(gs.recoveryHours)} value={`${((c.HR_min ?? 0) / 60).toFixed(1)}h · ${money(c.HR_valor ?? 0)}`} />
                  <Metric label={L(gs.total)} value={money(c.totalDia ?? 0)} highlight />
                </View>
              </View>
            );
          })}

          <Pressable onPress={addDia} style={({ pressed }) => [ss.addRowBtn, pressed && { opacity: 0.85 }]}>
            <Text style={ss.addRowText}>+ {t("add_day")}</Text>
          </Pressable>
        </Section>

        <Section title={L(gs.notes)}>
          <Input value={p.notas || ""} onChangeText={(v) => setP("notas", v)} multiline placeholder="…" compact />
        </Section>

        <Section title={L(gs.workConditions)}>
          <Input value={p.condicoes || ""} onChangeText={(v) => setP("condicoes", v)} multiline placeholder="…" compact />
        </Section>

        <Section title={t("totals", { defaultValue: "Totais" })}>
          <View style={ss.metricsRow}>
            <Metric label={L(gs.gross)} value={money(totais.ValorBruto)} />
            <Metric label={gs.irs} value={money(totais.IRS_valor)} />
            <Metric label={gs.iva} value={money(totais.IVA_valor)} />
            <Metric label={L(gs.net)} value={money(totais.ValorFinal)} highlight />
          </View>
        </Section>
      </View>
    );
  };

  const renderSheet = () => (
    <EditableSheet
      perfil={project!.perfil as any}
      projeto={project!.projeto as any}
      tabela={project!.tabela as any}
      dias={project!.dias}
      calculos={calculos as any}
      totais={totais as any}
      notas={project!.notas || ""}
      condicoes={project!.condicoes || ""}
      locale={i18n.language}
      region={regionCode}
      currency={getPreset(regionCode).currency}
      taxDisclaimer={t("tax_disclaimer")}
      applyLabel={t("apply_profile")}
      addLabel={t("add_day")}
      duplicateLabel={t("duplicate_day")}
      removeLabel={t("remove_day")}
      titlePlaceholder={t("title_placeholder", { defaultValue: "Título" })}
      onPerfil={(patch) => setP("perfil", { ...project!.perfil, ...patch })}
      onProjeto={(patch) => setP("projeto", { ...project!.projeto, ...patch })}
      onTabela={(patch) => setP("tabela", { ...project!.tabela, ...patch })}
      onDia={updateDia}
      onAddDia={addDia}
      onDuplicateDia={duplicateDia}
      onRemoveDia={removeDia}
      onNotas={(v) => setP("notas", v)}
      onCondicoes={(v) => setP("condicoes", v)}
    />
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView
        // Desktop (folha inline): a página exterior NÃO faz scroll — a folha
        // ocupa a janela e só existe a barra interna da própria folha.
        // (Os 160px de fundo são para o scroll do telemóvel.)
        contentContainerStyle={{ paddingBottom: inlineSheet ? 0 : 160 }}
        scrollEnabled={!inlineSheet}
        showsVerticalScrollIndicator={!inlineSheet}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
      >
        {/* Header */}
        <View style={{ paddingTop: paddingTop, paddingHorizontal: PAGE_X }}>
          <View style={ss.topbar}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 }}>
              <Pressable onPress={handleBack} hitSlop={10}>
                <Text style={ss.backLink}>‹ {t("projects")}</Text>
              </Pressable>
              {saveStatus !== "idle" && (
                <Text
                  style={[
                    ss.saveStatus,
                    saveStatus === "saved" && { color: "#1a9c4e" },
                  ]}
                  numberOfLines={1}
                >
                  {saveStatus === "saving" ? t("saving") : `✓ ${t("saved")}`}
                </Text>
              )}
            </View>

            <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
              {/* Zoom da folha inline (envia para o iframe) */}
              {!isPhone && (
                <View style={ss.zoomRow}>
                  <Pressable
                    onPress={() => {
                      const z = Math.max(0.25, Math.round((sheetZoom - 0.1) * 10) / 10);
                      setSheetZoom(z);
                      inlineSheetRef.current?.contentWindow?.postMessage({ type: "ws:zoom", zoom: z }, "*");
                    }}
                    style={({ pressed }) => [ss.zoomBtn, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={ss.zoomBtnText}>−</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setSheetZoom(1);
                      inlineSheetRef.current?.contentWindow?.postMessage({ type: "ws:zoom", zoom: "auto" }, "*");
                    }}
                    style={({ pressed }) => [ss.zoomBtnMid, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={ss.zoomBtnText}>{Math.round(sheetZoom * 100)}%</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      const z = Math.min(2, Math.round((sheetZoom + 0.1) * 10) / 10);
                      setSheetZoom(z);
                      inlineSheetRef.current?.contentWindow?.postMessage({ type: "ws:zoom", zoom: z }, "*");
                    }}
                    style={({ pressed }) => [ss.zoomBtn, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={ss.zoomBtnText}>+</Text>
                  </Pressable>
                </View>
              )}

              {!isPhone && (
                <Pressable
                  onPress={openEditHtml}
                  style={({ pressed }) => [ss.exportBtn, pressed && { opacity: 0.85 }]}
                >
                  {/* Fullscreen: abre a MESMA folha em ecrã inteiro (modal).
                      Ícone do pacote — o carácter ⛶ não existia nas fontes do macOS */}
                  <Ionicons name="expand-outline" size={15} color="#fff" />
                </Pressable>
              )}

              <Pressable
                onPress={abrirExportacao}
                style={({ pressed }) => [
                  ss.exportBtn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={ss.exportBtnText}>{t("export_pdf")}</Text>
              </Pressable>

              <Pressable
                onPress={() => setMenuOpen(true)}
                hitSlop={10}
                style={({ pressed }) => [ss.moreBtn, pressed && { opacity: 0.85 }]}
              >
                <Text style={ss.moreBtnText}>⋯</Text>
              </Pressable>
            </View>
          </View>

        </View>

        {(ligacao || cancelada) && (
          <View
            style={{ marginTop: 10, marginBottom: 12, borderTopWidth: 1, borderColor: COLORS.border }}
            onLayout={(e) => setFaixaH(Math.ceil(e.nativeEvent.layout.height) + 22)}
          >
            <FaixaProducao folha={project as any} ligacao={ligacao} cancelada={cancelada} antesDeSair={acabarDeGravar} />
            <DiasPorPreencher
              folha={project as any}
              ligacao={ligacao}
              descricao={t("day_description_default", { defaultValue: "Filmagem" })}
              mudarFolha={mudarDiasDaProducao}
            />
          </View>
        )}

        <View style={{ paddingHorizontal: PAGE_X }}>
          {isPhone ? (
            renderMobileStats()
          ) : (
            <>
              {/* Folha editável no formato do PDF — exatamente a mesma do
                  telemóvel (contenteditable, com condições), inline na página */}
              {avisoTaxas && (
                <View onLayout={(e) => setAvisoTaxasH(Math.ceil(e.nativeEvent.layout.height))}>
                  <AvisoTaxasZero
                    aviso={avisoTaxas}
                    valor={fmtMoney(avisoTaxas.diferenca, getPreset(regionCode).currency)}
                    onCorrigir={usarTaxaAutomatica}
                    onManter={manterTaxasZero}
                    style={{ marginBottom: 10 }}
                  />
                </View>
              )}
              {/* @ts-ignore — iframe é web-only (desktop implica web aqui) */}
              <iframe
                ref={inlineSheetRef}
                srcDoc={inlineHtml}
                style={{
                  width: "100%",
                  // Folha até ao fundo da janela (cabeçalho + margens ~96px);
                  // o scroll exterior está desativado, por isso isto tem de
                  // caber certinho na janela
                  // (menos o aviso das taxas a 0 e a faixa da produção, quando
                  // aparecem por cima)
                  height: Math.max(560, winH - 96) - (avisoTaxas ? avisoTaxasH : 0) - (ligacao || cancelada ? faixaH : 0),
                  border: "1px solid #E5E6EA",
                  borderRadius: 10,
                  backgroundColor: "#fff",
                } as any}
                title="Folha editável"
              />
            </>
          )}
        </View>
      </ScrollView>

      {/* Mover o projeto para outro mês. Fora do bloco de stats do telemóvel:
          no desktop essa zona não é desenhada (a página mostra a folha), e o
          menu ⋯ — que existe em todos os tamanhos — precisa deste modal. */}
      <MonthYearModal
        visible={monthPickerOpen}
        mes={project.projeto.mes || 1}
        ano={project.projeto.ano}
        title={t("move_to_month", { defaultValue: "Mover para outro mês" })}
        onClose={() => setMonthPickerOpen(false)}
        onPick={(m, y) => { changeProjectMonth(m, y); setMonthPickerOpen(false); }}
      />

      {/* Menu ⋯ */}
      <Modal
        transparent
        animationType="fade"
        visible={menuOpen}
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable
          style={[ss.menuBackdrop, isWide && { justifyContent: "center", alignItems: "center", padding: 24 }]}
          onPress={() => setMenuOpen(false)}
        >
          <Pressable
            style={[ss.menuCard, isWide && { width: 360, alignSelf: "auto" }]}
            onPress={() => {}}
          >
            <Text style={ss.menuTitle}>{t("options")}</Text>

            {/* Itens idênticos ao menu ⋯ da lista de projetos. "Aplicar perfil
                ativo" saiu daqui: já existe como botão na própria página.
                Nota iOS: Alerts durante o fecho de um modal são engolidos —
                daí o setTimeout de 450ms em tudo o que confirma. */}
            <MenuItem
              label={project.pago
                ? t("mark_to_receive", { defaultValue: "Marcar como a receber" })
                : t("mark_paid", { defaultValue: "Marcar como pago" })}
              onPress={() => {
                setMenuOpen(false);
                setTimeout(() => handleTogglePaid(), 450);
              }}
            />

            <MenuItem
              label={t("rename")}
              onPress={() => {
                setMenuOpen(false);
                setTimeout(() => openRenameTitle(), 450);
              }}
            />

            <MenuItem
              label={t("move_to_month", { defaultValue: "Mover para outro mês" })}
              onPress={() => {
                setMenuOpen(false);
                setTimeout(() => { if (!travada()) setMonthPickerOpen(true); }, 450);
              }}
            />

            <MenuItem
              label={t("duplicate")}
              onPress={() => {
                setMenuOpen(false);
                setTimeout(() => handleDuplicate(), 450);
              }}
            />

            {isCinema(project) && (
              <MenuItem
                label={t("duplicate_next_week", { defaultValue: "Duplicar para a semana seguinte" })}
                onPress={() => {
                  setMenuOpen(false);
                  setTimeout(() => handleDuplicateNextWeek(), 450);
                }}
              />
            )}

            <MenuItem
              label={t("clear_project")}
              tone="danger"
              onPress={() => {
                setMenuOpen(false);
                setTimeout(() => handleClearAll(), 450);
              }}
            />

            <MenuItem
              label={t("delete")}
              tone="danger"
              onPress={() => {
                setMenuOpen(false);
                setTimeout(() => handleDeleteProject(), 450);
              }}
            />

            <Pressable
              onPress={() => setMenuOpen(false)}
              style={({ pressed }) => [ss.menuClose, pressed && { opacity: 0.85 }]}
            >
              <Text style={ss.menuCloseText}>{t("close")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Fullscreen editable sheet */}
      <Modal
        animationType="fade"
        visible={fsPreview}
        supportedOrientations={["portrait", "landscape"]}
        onRequestClose={closeFullscreenSheet}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
          <View style={ss.previewHeader}>
            <Text style={ss.previewTitle} numberOfLines={1}>
              {nomeDoProjeto(project)}
            </Text>
            <View style={ss.zoomRow}>
              <Pressable
                onPress={() => setSheetZoom((z) => Math.max(0.25, Math.round((z - 0.1) * 10) / 10))}
                style={({ pressed }) => [ss.zoomBtn, pressed && { opacity: 0.7 }]}
              >
                <Text style={ss.zoomBtnText}>−</Text>
              </Pressable>
              <Pressable
                onPress={() => setSheetZoom(1)}
                style={({ pressed }) => [ss.zoomBtnMid, pressed && { opacity: 0.7 }]}
              >
                <Text style={ss.zoomBtnText}>{Math.round(sheetZoom * 100)}%</Text>
              </Pressable>
              <Pressable
                onPress={() => setSheetZoom((z) => Math.min(2, Math.round((z + 0.1) * 10) / 10))}
                style={({ pressed }) => [ss.zoomBtn, pressed && { opacity: 0.7 }]}
              >
                <Text style={ss.zoomBtnText}>+</Text>
              </Pressable>
            </View>
            <Pressable
              onPress={closeFullscreenSheet}
              hitSlop={12}
              style={({ pressed }) => [ss.previewCloseBtn, pressed && { opacity: 0.7 }]}
            >
              <Text style={ss.previewCloseText}>✕ {t("close", { defaultValue: "Fechar" })}</Text>
            </Pressable>
          </View>
          {isPhone && isPortrait && !rotateHintOff && (
            <View style={ss.rotateHintRow}>
              <Text style={[ss.rotateHint, { flex: 1 }]}>
                {t("rotate_hint", { defaultValue: "Roda o telemóvel para a horizontal para veres a folha maior." })}
              </Text>
              <Pressable onPress={dismissRotateHint} hitSlop={10} style={ss.rotateHintX}>
                <Text style={ss.rotateHintXText}>✕</Text>
              </Pressable>
            </View>
          )}
          <ScrollView
            contentContainerStyle={{ padding: 12, paddingBottom: 160 }}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
          >
            <ScrollView horizontal>
              <ZoomWrap zoom={sheetZoom}>{renderSheet()}</ZoomWrap>
            </ScrollView>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Editar (formulário tátil) — telemóvel */}
      <Modal
        animationType="slide"
        visible={editForm}
        onRequestClose={() => setEditForm(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
          <View style={ss.previewHeader}>
            <Text style={ss.previewTitle} numberOfLines={1}>
              {nomeDoProjeto(project)}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable
                onPress={() => setShowPreview(true)}
                hitSlop={10}
                style={({ pressed }) => [ss.previewCloseBtn, pressed && { opacity: 0.7 }]}
              >
                <Text style={ss.previewCloseText}>👁 {t("view_sheet_short", { defaultValue: "Ver" })}</Text>
              </Pressable>
              <Pressable
                onPress={() => setEditForm(false)}
                hitSlop={12}
                style={({ pressed }) => [ss.previewCloseBtn, pressed && { opacity: 0.7 }]}
              >
                <Text style={ss.previewCloseText}>✕ {t("close", { defaultValue: "Fechar" })}</Text>
              </Pressable>
            </View>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 200 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}>
            {renderMobileForm()}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Editar no formato do PDF (iframe editável) — web */}
      <Modal
        animationType="slide"
        visible={editHtml}
        supportedOrientations={["portrait", "landscape"]}
        onRequestClose={() => fecharEditor()}
      >
        {/* SafeAreaProvider PRÓPRIO dentro do modal: mede a janela do modal e
            acompanha a rotação (os insets do ecrã por trás ficam em portrait
            quando forçamos landscape — era isso que cortava a folha à esquerda,
            debaixo do notch) */}
        <SafeAreaProvider>
        <SafeAreaView edges={["top", "bottom", "left", "right"]} style={{ flex: 1, backgroundColor: COLORS.bg }}>
          <View style={ss.previewHeader}>
            <Text style={ss.previewTitle} numberOfLines={1}>
              {nomeDoProjeto(project)}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {/* Sem "A guardar/Guardado" aqui: aparecia/desaparecia a cada tecla
                  e, ao entrar na linha, espremia o título (flex:1) que encolhia e
                  voltava — parecia que o título "mexia" ao editar a barra vermelha.
                  A folha grava sozinha; o indicador fica na página do projeto. */}
              {/* Exportar vive na página do projeto: no nativo, abrir o share
                  sheet por cima deste modal crashava o iOS (web mantém) */}
              {Platform.OS === "web" && (
                <Pressable onPress={abrirExportacao} hitSlop={8} style={({ pressed }) => [ss.exportBtn, pressed && { opacity: 0.85 }]}>
                  <Text style={ss.exportBtnText}>{t("export_pdf")}</Text>
                </Pressable>
              )}
              <Pressable onPress={() => fecharEditor()} hitSlop={12} style={({ pressed }) => [ss.previewCloseBtn, pressed && { opacity: 0.7 }]}>
                <Text style={ss.previewCloseText}>✕ {t("close", { defaultValue: "Fechar" })}</Text>
              </Pressable>
            </View>
          </View>
          {isPhone && isPortrait && !rotateHintOff && (
            <View style={ss.rotateHintRow}>
              <Text style={[ss.rotateHint, { flex: 1 }]}>
                {t("rotate_hint", { defaultValue: "Roda o telemóvel para a horizontal para veres a folha maior." })}
              </Text>
              <Pressable onPress={dismissRotateHint} hitSlop={10} style={ss.rotateHintX}>
                <Text style={ss.rotateHintXText}>✕</Text>
              </Pressable>
            </View>
          )}
          {Platform.OS === "web" ? (
            // @ts-ignore — iframe é web-only
            <iframe
              ref={editIframeRef}
              srcDoc={editHtmlContent}
              style={{ flex: 1, border: "none", width: "100%", height: "100%" } as any}
              title="Editar folha"
            />
          ) : WebView ? (
            <WebView
              ref={editWebViewRef}
              originWhitelist={["*"]}
              // iPad usa "desktop-class browsing" por defeito, que liga o
              // text-autosizing do WebKit e ignora o -webkit-text-size-adjust
              // (daí o glitch das fontes/colunas só no iPad). "mobile" força o
              // iPad a comportar-se como o iPhone. (WebKit bug 212122)
              contentMode="mobile"
              source={{ html: editHtmlContent }}
              onMessage={(e: any) => {
                try { handleEditMessage({ data: JSON.parse(e.nativeEvent.data) } as any); } catch {}
              }}
              javaScriptEnabled
              domStorageEnabled
              keyboardDisplayRequiresUserAction={false}
              // Barra nativa do teclado com "OK" — é o botão para o baixar
              style={{ flex: 1, backgroundColor: "#fff" }}
            />
          ) : (
            // Fallback (WebView indisponível): formulário tátil
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 200 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}>
              {renderMobileForm()}
            </ScrollView>
          )}
          {Platform.OS === "web" && renderExportDialog()}
        </SafeAreaView>
        </SafeAreaProvider>
      </Modal>

      {/* Preview overlay */}
      <Modal
        transparent
        animationType="slide"
        visible={showPreview}
        supportedOrientations={["portrait", "landscape"]}
        onRequestClose={() => setShowPreview(false)}
      >
        <SafeAreaProvider>
        <SafeAreaView edges={["top", "bottom", "left", "right"]} style={ss.previewOverlay}>
          <View style={ss.previewHeader}>
            <Text style={ss.previewTitle} numberOfLines={1}>
              {nomeDoProjeto(project)}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {Platform.OS === "web" && (
                <Pressable
                  onPress={abrirExportacao}
                  hitSlop={8}
                  style={({ pressed }) => [ss.exportBtn, pressed && { opacity: 0.85 }]}
                >
                  <Text style={ss.exportBtnText}>{t("export_pdf")}</Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => setShowPreview(false)}
                hitSlop={12}
                style={({ pressed }) => [ss.previewCloseBtn, pressed && { opacity: 0.7 }]}
              >
                <Text style={ss.previewCloseText}>✕ {t("close", { defaultValue: "Fechar" })}</Text>
              </Pressable>
            </View>
          </View>

          {Platform.OS === "web" ? (
            // @ts-ignore — iframe is web-only
            <iframe
              srcDoc={previewHtml}
              style={{ flex: 1, border: "none", width: "100%", height: "100%" } as any}
              title="PDF Preview"
            />
          ) : WebView ? (
            <WebView
              originWhitelist={["*"]}
              contentMode="mobile"
              source={{ html: previewHtml }}
              javaScriptEnabled
              style={{ flex: 1, backgroundColor: "#fff" }}
            />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
              <Text style={{ color: COLORS.sub, textAlign: "center", fontSize: 16, lineHeight: 24 }}>
                {t("preview_web_only", { defaultValue: "O preview está disponível na versão web da aplicação." })}
              </Text>
            </View>
          )}
          {Platform.OS === "web" && renderExportDialog()}
        </SafeAreaView>
        </SafeAreaProvider>
      </Modal>

      {/* Opções de exportação/impressão do PDF — na página do projeto (sem
          outro modal aberto); dentro do editor/preview vai a instância nested */}
      {!editHtml && !showPreview && renderExportDialog()}

      {/* Toast de confirmação */}
      {toast && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute", bottom: 30, left: 16, right: 16,
            backgroundColor: "#137a3a", borderRadius: 12, paddingVertical: 12,
            paddingHorizontal: 16, alignItems: "center",
            shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 8, elevation: 6,
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "900", fontSize: 14 }}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

/* ---------- UI helpers ---------- */
function ZoomWrap({ zoom, children }: { zoom: number; children: React.ReactNode }) {
  if (Platform.OS === "web") {
    // @ts-ignore — raw div + CSS zoom is web-only and reflows the layout correctly
    return <div style={{ zoom: String(zoom) }}>{children}</div>;
  }
  return <View style={{ transform: [{ scale: zoom }] }}>{children}</View>;
}

function StatLine({
  label,
  value,
  strong,
  last,
}: {
  label: string;
  value: string;
  strong?: boolean;
  last?: boolean;
}) {
  return (
    <View style={[ss.mStatRow, last && { borderBottomWidth: 0 }]}>
      <Text style={ss.mStatLabel}>{label}</Text>
      <Text style={[ss.mStatValue, strong && ss.mStatValueStrong]}>{value}</Text>
    </View>
  );
}

function MenuItem({
  label,
  onPress,
  tone = "neutral",
}: {
  label: string;
  onPress: () => void;
  tone?: "neutral" | "danger";
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [ss.menuItem, pressed && { opacity: 0.85 }]}
    >
      <Text style={[ss.menuItemText, tone === "danger" && { color: COLORS.danger }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/* ---------- Grids ---------- */
function Grid2({ children }: { children: React.ReactNode }) {
  return (
    <View style={ss.gridRow}>
      {React.Children.map(children, (child, i) => (
        <View key={i} style={ss.col2}>
          {child}
        </View>
      ))}
    </View>
  );
}
function Grid3({ children }: { children: React.ReactNode }) {
  return (
    <View style={ss.gridRow}>
      {React.Children.map(children, (child, i) => (
        <View key={i} style={ss.col3}>
          {child}
        </View>
      ))}
    </View>
  );
}
// Miniatura nativa do Exportar PDF: a app mede a caixinha e encolhe uma
// folha em tamanho real com transform do RN — o encaixe deixa de depender
// do WKWebView, que informa mal a largura em frames pequenos.
function NativeThumb({ html }: { html: string }) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  // Largura REAL do conteúdo, reportada pela própria página (postMessage
  // 'pv') — a escala fica exata e nada transborda do cartão
  const [cw, setCw] = useState<number | null>(null);
  const PW = cw ?? 1500;
  const scale = box ? box.w / PW : 1;
  return (
    <View
      pointerEvents="none"
      style={{ flex: 1, overflow: "hidden" }}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {box && WebView ? (
        <View
          style={{
            width: PW,
            height: box.h / scale,
            transform: [{ scale }],
            transformOrigin: "top left",
          } as any}
        >
          <WebView
            source={{ html }}
            contentMode="mobile"
            scrollEnabled={false}
            javaScriptEnabled
            // Android: a miniatura vertical saía em branco (28/09). O cartão é
            // uma WebView escalada por transform; em hardware o Android limita o
            // tamanho da textura e a mais alta (a vertical) ficava vazia.
            androidLayerType={Platform.OS === "android" ? "software" : undefined}
            onMessage={(e: any) => {
              try {
                const d = JSON.parse(e?.nativeEvent?.data ?? "{}");
                if (d?.t === "pv" && d.w > 0) setCw(d.w + 16);
              } catch {}
            }}
            style={{ flex: 1, backgroundColor: "#fff" }}
          />
        </View>
      ) : null}
    </View>
  );
}

function Grid4({ children }: { children: React.ReactNode }) {
  return (
    <View style={ss.gridRow}>
      {React.Children.map(children, (child, i) => (
        <View key={i} style={ss.col4}>
          {child}
        </View>
      ))}
    </View>
  );
}

/* ---------- Primitivos ---------- */
function Section({
  title,
  children,
  right,
  collapsible,
  defaultCollapsed,
  summary,
}: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  summary?: string;
}) {
  const [open, setOpen] = useState(!defaultCollapsed);
  const showBody = collapsible ? open : true;
  return (
    <View style={ss.section}>
      <View style={ss.sectionHeader}>
        {collapsible ? (
          <Pressable
            onPress={() => setOpen((v) => !v)}
            hitSlop={8}
            style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, marginRight: 8 }}
          >
            <Text style={ss.sectionChevron}>{open ? "▾" : "▸"}</Text>
            <Text style={ss.sectionTitle} numberOfLines={1}>{title}</Text>
            {!open && summary ? (
              <Text style={ss.sectionSummary} numberOfLines={1}>{summary}</Text>
            ) : null}
          </Pressable>
        ) : (
          <Text style={ss.sectionTitle}>{title}</Text>
        )}
        {right}
      </View>
      {showBody && children}
    </View>
  );
}

function Input({
  label,
  value,
  onChangeText,
  keyboardType,
  multiline,
  placeholder,
  compact,
}: {
  label?: string;
  value: string;
  onChangeText: (v: string) => void;
  keyboardType?: "default" | "numeric";
  multiline?: boolean;
  placeholder?: string;
  compact?: boolean;
}) {
  // Estado local + tracking de foco → mantém o cursor estável e não fica em branco
  const [text, setText] = useState(value ?? "");
  const focused = useRef(false);
  useEffect(() => { if (!focused.current && (value ?? "") !== text) setText(value ?? ""); }, [value]);
  return (
    <View style={{ marginBottom: compact ? 0 : 8, flex: 1 }}>
      {label ? <Text style={ss.label}>{label}</Text> : null}
      <TextInput
        style={[
          ss.input,
          { width: "100%" },
          multiline && { minHeight: 90, textAlignVertical: "top" },
        ]}
        value={text}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; setText(value ?? ""); }}
        onChangeText={(v) => { setText(v); onChangeText(v); }}
        keyboardType={keyboardType}
        multiline={multiline}
        placeholder={placeholder}
        placeholderTextColor={COLORS.sub}
      />
    </View>
  );
}

function Num({
  label,
  value,
  onChange,
  compact,
}: {
  label?: string;
  value: number;
  onChange: (n: number) => void;
  compact?: boolean;
}) {
  // Estado local: dá para apagar o "0" e escrever à vontade; normaliza ao sair
  const [text, setText] = useState(String(value ?? 0));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current && Number(text.replace(",", ".")) !== Number(value)) setText(String(value ?? 0));
  }, [value]);
  return (
    <View style={{ marginBottom: compact ? 0 : 8, flex: 1 }}>
      {label ? <Text style={ss.label}>{label}</Text> : null}
      <TextInput
        style={[ss.input, { width: "100%" }]}
        keyboardType="numeric"
        value={text}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; setText(String(Number(text.replace(",", ".")) || 0)); }}
        onChangeText={(v) => { setText(v); onChange(Number(v.replace(",", ".")) || 0); }}
        placeholderTextColor={COLORS.sub}
      />
    </View>
  );
}

/** Campo de hora com máscara HH:MM (teclado numérico) + validação inline. */
function TimeField({
  label,
  value,
  onChangeText,
  invalid,
  compact,
  placeholder,
}: {
  label?: string;
  value: string;
  onChangeText: (v: string) => void;
  invalid?: boolean;
  compact?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState(value ?? "");
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(value ?? ""); }, [value]);
  const showError = invalid ?? (text.trim().length > 0 && !isValidTimeStr(text));
  // Campo de texto (00:00, sem relógio). Edição dígito a dígito; formata ao sair.
  const norm = (t: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
    return m ? `${m[1].padStart(2, "0")}:${m[2]}` : maskTime(t);
  };
  return (
    <View style={{ marginBottom: compact ? 0 : 8, flex: 1 }}>
      {label ? <Text style={ss.label}>{label}</Text> : null}
      <TextInput
        style={[ss.input, { width: "100%" }, showError && ss.inputError]}
        value={text}
        onFocus={() => { focused.current = true; }}
        onBlur={() => { focused.current = false; const n = norm(text); setText(n); onChangeText(n); }}
        onChangeText={(v) => { setText(v); onChangeText(v); }}
        keyboardType="numbers-and-punctuation"
        placeholder={placeholder ?? "00:00"}
        placeholderTextColor={COLORS.sub}
        maxLength={5}
      />
    </View>
  );
}

/** Campo de data com calendário (funciona igual na web/iOS/Android, sem dependências). */
function DateField({
  label,
  value,
  onChangeText,
  invalid,
  compact,
}: {
  label?: string;
  value: string;
  onChangeText: (v: string) => void;
  invalid?: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const display = formatDateDisplay(value, i18n.language) || value || "";
  const showError = invalid ?? (!!value && parseISO(value) === null);
  return (
    <View style={{ marginBottom: compact ? 0 : 8, flex: 1 }}>
      {label ? <Text style={ss.label}>{label}</Text> : null}
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [ss.input, ss.dateField, showError && ss.inputError, pressed && { opacity: 0.85 }]}
      >
        <Text style={[ss.dateFieldText, !display && { color: COLORS.sub }]} numberOfLines={1}>
          {display || t("pick_date")}
        </Text>
        <Text style={ss.dateFieldIcon}>▾</Text>
      </Pressable>
      <CalendarModal
        visible={open}
        value={value}
        onClose={() => setOpen(false)}
        onPick={(iso) => {
          onChangeText(iso);
          setOpen(false);
        }}
      />
    </View>
  );
}

function CalendarModal({
  visible,
  value,
  onClose,
  onPick,
}: {
  visible: boolean;
  value: string;
  onClose: () => void;
  onPick: (iso: string) => void;
}) {
  const { t } = useTranslation();
  const lang = i18n.language;
  const [view, setView] = useState(() => (parseISO(value) ?? dayjs()).startOf("month"));
  useEffect(() => {
    if (visible) setView((parseISO(value) ?? dayjs()).startOf("month"));
  }, [visible]);

  const daysInMonth = view.daysInMonth();
  const firstWeekday = (view.startOf("month").day() + 6) % 7; // segunda-feira primeiro
  const selected = parseISO(value);
  const selectedIso = selected ? selected.format("YYYY-MM-DD") : "";
  const todayStr = dayjs().format("YYYY-MM-DD");
  const headers = weekdayHeaders(lang);

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Pressable style={ss.calBackdrop} onPress={onClose}>
        <Pressable style={ss.calCard} onPress={() => {}}>
          <View style={ss.calHeader}>
            <Pressable onPress={() => setView(view.subtract(1, "month"))} hitSlop={10} style={ss.calNav}>
              <Text style={ss.calNavText}>‹</Text>
            </Pressable>
            <Text style={ss.calTitle}>{monthTitle(view, lang)}</Text>
            <Pressable onPress={() => setView(view.add(1, "month"))} hitSlop={10} style={ss.calNav}>
              <Text style={ss.calNavText}>›</Text>
            </Pressable>
          </View>
          <View style={ss.calWeekRow}>
            {headers.map((h, i) => (
              <Text key={i} style={ss.calWeekday}>{h}</Text>
            ))}
          </View>
          <View style={ss.calGrid}>
            {cells.map((d, i) => {
              if (d === null) return <View key={i} style={ss.calCell} />;
              const iso = view.date(d).format("YYYY-MM-DD");
              const isSel = iso === selectedIso;
              const isToday = iso === todayStr;
              return (
                <Pressable
                  key={i}
                  onPress={() => onPick(iso)}
                  style={({ pressed }) => [
                    ss.calCell,
                    ss.calCellDay,
                    isSel && ss.calCellSel,
                    !isSel && isToday && ss.calCellToday,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Text style={[ss.calCellText, isSel && ss.calCellTextSel]}>{d}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={ss.calActions}>
            <Pressable onPress={() => onPick(todayStr)} style={({ pressed }) => [ss.calTodayBtn, pressed && { opacity: 0.85 }]}>
              <Text style={ss.calTodayText}>{t("today")}</Text>
            </Pressable>
            <Pressable onPress={onClose} style={({ pressed }) => [ss.calCloseBtn, pressed && { opacity: 0.85 }]}>
              <Text style={ss.calCloseText}>{t("close")}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Pill({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [ss.pill, pressed && { opacity: 0.85 }]}>
      <Text style={ss.pillText}>{label}</Text>
    </Pressable>
  );
}

function CardStat({ k, v, big }: { k: string; v: string; big?: boolean }) {
  return (
    <View style={[ss.card, big && { borderColor: COLORS.text }]}>
      <Text style={ss.cardK}>{k}</Text>
      <Text style={[ss.cardV, big && { fontSize: 22 }]}>{v}</Text>
    </View>
  );
}

function Metric({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <View style={[ss.metric, highlight && { borderColor: COLORS.text }]}>
      <Text style={ss.metricK}>{label}</Text>
      <Text style={ss.metricV}>{value}</Text>
    </View>
  );
}

/* ---------- Styles ---------- */
const ss = StyleSheet.create({
  topbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },

  backLink: {
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 15,
  },

  exportBtn: {
    borderWidth: 1,
    borderColor: COLORS.text,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: COLORS.text,
  },
  exportBtnText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 13,
  },
  applyBtn: {
    borderWidth: 1,
    borderColor: COLORS.text,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "transparent",
  },
  applyBtnText: {
    color: COLORS.text,
    fontWeight: "900",
    fontSize: 13,
  },

  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.card,
  },
  moreBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.card,
  },
  moreBtnText: {
    color: COLORS.text,
    fontWeight: "900",
    fontSize: 22,
    marginTop: -8,
  },

  titleInput: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 2,
    paddingVertical: 6,
  },
  subtitle: { color: COLORS.sub, fontSize: 12, marginBottom: 2 },
  producerSubtitle: { color: COLORS.sub, fontSize: 13, fontWeight: "600", marginBottom: 12 },

  cardsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 12,
  },
  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 12,
    width: "48%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  cardK: { color: COLORS.sub, fontSize: 12, marginBottom: 6 },
  cardV: { color: COLORS.text, fontSize: 18, fontWeight: "900" },

  section: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  sectionTitle: { color: COLORS.text, fontSize: 16, fontWeight: "900" },

  helperTitle: {
    width: "100%",
    marginTop: 14,
    marginBottom: 6,
    color: COLORS.sub,
    fontSize: 13,
    fontWeight: "700",
  },
  blockTitle: {
    width: "100%",
    marginTop: 18,
    marginBottom: 10,
    fontWeight: "900",
    color: COLORS.text,
    fontSize: 14,
  },

  gridRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  col2: { flexBasis: "48%", minWidth: "48%", flexGrow: 1 },
  col3: { flexBasis: "31%", minWidth: "31%", flexGrow: 1 },
  col4: { flexBasis: "23%", minWidth: "23%", flexGrow: 1 },

  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.text,
    fontSize: 15,
  },
  label: { color: COLORS.sub, fontSize: 12, marginBottom: 6, fontWeight: "800" },

  pill: {
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "transparent",
  },
  pillText: { color: COLORS.text, fontWeight: "900", fontSize: 13 },

  pillDanger: {
    borderWidth: 1.5,
    borderColor: COLORS.danger,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "transparent",
  },
  pillDangerText: { color: COLORS.danger, fontWeight: "900", fontSize: 13 },

  dayCard: {
    backgroundColor: COLORS.cardAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },

  dayHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  dayHeaderTitle: {
    fontWeight: "900",
    color: COLORS.text,
    fontSize: 14,
  },

  metricsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  metric: {
    flexGrow: 1,
    minWidth: "31%",
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 10,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  metricK: { color: COLORS.sub, fontSize: 11, fontWeight: "700" },
  metricV: { color: COLORS.text, fontSize: 15, fontWeight: "900", marginTop: 2 },

  viewToggle: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    overflow: "hidden",
  },
  viewToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: "transparent",
  },
  viewToggleBtnActive: {
    backgroundColor: COLORS.text,
  },
  viewToggleText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.sub,
  },
  viewToggleTextActive: {
    color: COLORS.bg,
  },
  expandBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  expandBtnText: {
    fontSize: 14,
    color: COLORS.text,
  },

  menuBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "flex-end",
    padding: 14,
  },
  menuCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 12,
  },
  menuTitle: {
    color: COLORS.text,
    fontWeight: "900",
    fontSize: 14,
    textAlign: "center",
    marginBottom: 8,
  },
  menuItem: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginBottom: 8,
    backgroundColor: "transparent",
  },
  menuItemText: {
    color: COLORS.text,
    fontWeight: "900",
    fontSize: 14,
    textAlign: "center",
  },
  menuClose: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: COLORS.cardAlt,
  },
  menuCloseText: {
    color: COLORS.text,
    fontWeight: "900",
    fontSize: 14,
    textAlign: "center",
  },
  disclaimerBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: COLORS.cardAlt,
  },
  disclaimerText: {
    fontSize: 11,
    color: COLORS.sub,
    lineHeight: 16,
  },

  splitRow: {
    flex: 1,
    flexDirection: "row",
  },
  formPane: {
    flex: 6,
    minWidth: 0,
    overflow: "hidden" as const,
  },
  previewPanel: {
    flex: 5,
    borderLeftWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: "#fff",
  },

  previewOverlay: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  previewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  previewTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: "900",
    color: COLORS.text,
    marginRight: 12,
  },
  previewCloseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  previewCloseText: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.text,
  },

  zoomRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: COLORS.card,
  },
  zoomBtn: {
    width: 30,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  zoomBtnMid: {
    height: 34,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 48,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: COLORS.border,
  },
  zoomBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.text,
  },

  /* ---- Save status ---- */
  saveStatus: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.sub,
  },

  /* ---- Inline validation ---- */
  inputError: {
    borderColor: COLORS.danger,
    borderWidth: 1.5,
    backgroundColor: "#FFF5F5",
  },

  /* ---- Field hint (meal/dinner clarification) ---- */
  fieldHint: {
    fontSize: 11,
    color: COLORS.sub,
    marginTop: -2,
    marginBottom: 4,
    fontStyle: "italic",
  },

  /* ---- Date field (opens calendar) ---- */
  dateField: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dateFieldText: { color: COLORS.text, fontSize: 15, flex: 1 },
  dateFieldIcon: { color: COLORS.sub, fontSize: 11, marginLeft: 6 },

  /* ---- Calendar modal ---- */
  calBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  calCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
  },
  calHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  calNav: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.cardAlt,
  },
  calNavText: { fontSize: 20, fontWeight: "900", color: COLORS.text },
  calTitle: { fontSize: 15, fontWeight: "900", color: COLORS.text },
  calWeekRow: { flexDirection: "row", marginBottom: 6 },
  calWeekday: {
    flex: 1,
    textAlign: "center",
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.sub,
    textTransform: "uppercase",
  },
  calGrid: { flexDirection: "row", flexWrap: "wrap" },
  calCell: {
    width: "14.2857%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 2,
  },
  calCellDay: { borderRadius: 10 },
  calCellSel: { backgroundColor: COLORS.text, borderRadius: 10 },
  calCellToday: {
    borderWidth: 1.5,
    borderColor: COLORS.text,
    borderRadius: 10,
  },
  calCellText: { fontSize: 14, fontWeight: "700", color: COLORS.text },
  calCellTextSel: { color: "#fff", fontWeight: "900" },
  calActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  calTodayBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    backgroundColor: COLORS.cardAlt,
  },
  calTodayText: { fontSize: 14, fontWeight: "900", color: COLORS.text },
  calCloseBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: COLORS.text,
  },
  calCloseText: { fontSize: 14, fontWeight: "900", color: "#fff" },

  /* ---- Day card: chevron + summary ---- */
  dayChevron: { fontSize: 13, color: COLORS.sub, fontWeight: "900", width: 14 },
  daySummary: { fontSize: 12, color: COLORS.sub, fontWeight: "600", flexShrink: 1 },

  /* ---- Ghost pill (Duplicate day) ---- */
  pillGhost: {
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: COLORS.card,
  },
  pillGhostText: { color: COLORS.text, fontWeight: "800", fontSize: 12 },

  /* ---- Desktop table view ---- */
  tRowHead: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderBottomWidth: 2,
    borderColor: COLORS.border,
  },
  tCellHead: {
    fontSize: 11,
    fontWeight: "900",
    color: COLORS.sub,
    textTransform: "uppercase",
    paddingHorizontal: 4,
  },
  tRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
  },
  tRowAlt: { backgroundColor: COLORS.cardAlt },
  tCellNum: { fontSize: 13, fontWeight: "900", color: COLORS.text, textAlign: "center" },
  tCellVal: { fontSize: 13, fontWeight: "700", color: COLORS.text, paddingHorizontal: 4 },
  tIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.card,
  },
  tIconText: { fontSize: 13, fontWeight: "900", color: COLORS.text },
  tcNum: { width: 34 },
  tcDate: { width: 150, paddingHorizontal: 4 },
  tcDesc: { width: 170, paddingHorizontal: 4 },
  tcTime: { width: 82, paddingHorizontal: 4 },
  tcTransp: { width: 78, paddingHorizontal: 4 },
  tcHt: { width: 72 },
  tcTotal: { width: 104 },
  tcAct: { width: 76 },
  tcExtra: { width: 60 },

  /* ---- Section collapse ---- */
  sectionChevron: { fontSize: 13, color: COLORS.sub, fontWeight: "900", width: 14 },
  sectionSummary: { fontSize: 13, color: COLORS.sub, fontWeight: "600", flexShrink: 1 },

  /* ---- Pago (dia) ---- */
  dayCardPaid: { borderLeftWidth: 4, borderLeftColor: "#1a9c4e" },
  pagoChip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: COLORS.card },
  pagoChipOn: { borderColor: "#1a9c4e", backgroundColor: "#e4f6ea" },
  pagoChipText: { fontSize: 12, fontWeight: "900", color: COLORS.sub },
  pagoChipTextOn: { color: "#137a3a" },

  /* ---- Mobile fullscreen CTA ---- */
  fsCta: {
    borderWidth: 1.5,
    borderColor: COLORS.text,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: COLORS.card,
    marginBottom: 10,
    alignItems: "center",
  },
  fsCtaText: { color: COLORS.text, fontWeight: "900", fontSize: 15 },
  fsCtaHint: { color: COLORS.sub, fontSize: 12, marginTop: 3, textAlign: "center" },
  rotateHint: { color: COLORS.sub, fontSize: 12, textAlign: "center", paddingHorizontal: 16, paddingBottom: 6 },
  rotateHintRow: { flexDirection: "row", alignItems: "center", paddingRight: 10 },
  rotateHintX: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  rotateHintXText: { color: COLORS.sub, fontSize: 13, fontWeight: "800" },

  /* ---- Mobile project stats ---- */
  mStatsTitle: { color: COLORS.text, fontSize: 22, fontWeight: "900", marginTop: 4 },
  mStatsSub: { color: COLORS.sub, fontSize: 14, fontWeight: "700", marginBottom: 14 },
  mOpenBtn: { backgroundColor: COLORS.text, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 16, alignItems: "center", marginBottom: 10 },
  mOpenBtnText: { color: "#fff", fontWeight: "900", fontSize: 16 },
  mOpenBtnHint: { color: "rgba(255,255,255,0.8)", fontSize: 12, marginTop: 3 },
  mOpenBtnGhost: { borderWidth: 1.5, borderColor: COLORS.text, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, alignItems: "center", marginBottom: 16, backgroundColor: COLORS.card },
  mOpenBtnGhostText: { color: COLORS.text, fontWeight: "900", fontSize: 15 },
  mStatsPanel: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 16, backgroundColor: COLORS.card, paddingHorizontal: 14 },
  mStatRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 13, borderBottomWidth: 1, borderColor: COLORS.border },
  mStatLabel: { color: COLORS.sub, fontSize: 14, fontWeight: "700" },
  mStatValue: { color: COLORS.text, fontSize: 16, fontWeight: "800" },
  mStatValueStrong: { fontSize: 18, fontWeight: "900" },

  /* ---- Add day (grid footer) ---- */
  addRowBtn: {
    marginTop: 12,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: COLORS.text,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: COLORS.card,
  },
  addRowText: { color: COLORS.text, fontWeight: "900", fontSize: 14 },
});
