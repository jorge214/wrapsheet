// src/ui/AppShell.tsx
//
// Adaptive layout shell.
//   • Phone  (<768 px)  → transparent wrapper, full-screen stack navigation unchanged
//   • Tablet (768–1099) → 220 px left sidebar + content area
//   • Desktop (≥1100)   → 256 px left sidebar + content area
//
import { Ionicons } from "@expo/vector-icons";
import { Redirect, usePathname } from "expo-router";
import { router } from "expo-router";
import React, { useEffect, useRef } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTranslation } from "react-i18next";

import { useAuth } from "../auth/AuthContext";
import { useLivePreview } from "../contexts/LivePreviewContext";
import { marcarArea, useArea } from "../producao/area";
import { eDaProdutora, eDoTecnico } from "../producao/areaRegras";
import { guardarDestino } from "../producao/destino";
import { completeOnboarding, getSettings } from "../storage/appSettings";
import { useTheme } from "../theme/ThemeProvider";
import { useSync } from "../sync/SyncProvider";
import { InstallPrompt } from "./InstallPrompt";
import { PrimeiraEntrada } from "./PrimeiraEntrada";
import { runNavGuard } from "./navGuard";
import {
  SIDEBAR_WIDTH,
  useBreakpoint,
  useIsWide,
} from "./useBreakpoint";
import { WrapSheetLogo } from "./WrapSheetLogo";

// ─── Nav items ────────────────────────────────────────────────────────────────

type NavItem = {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  route: string;
  /** Pathname prefix used to decide active state. */
  match: string;
};

// ─── Shell ────────────────────────────────────────────────────────────────────

export function AppShell({ children }: { children: React.ReactNode }) {
  const isWide = useIsWide();
  const { height } = useWindowDimensions();
  const { previewHtml, zoom, setActualZoom, clearPreview } = useLivePreview();
  const pathname = usePathname();
  const { i18n } = useTranslation();
  const { session, user, loading } = useAuth();
  const { area } = useArea();
  const { primeiraEntrada, fecharPrimeiraEntrada } = useSync();
  const isProjectEditor = /^\/projects\/[^/]+$/.test(pathname);
  const showPreviewPanel = isWide && Platform.OS === "web" && !!previewHtml;
  const iframeRef = useRef<any>(null);

  // Nos ecrãs de autenticação a app "desaparece": sem sidebar (senão dava para
  // saltar para os Projetos a meio do login/reset).
  const isAuthScreen = pathname.startsWith("/auth");

  // Maquete "WrapSheet Produção" (/maquete…, só web): dados de exemplo em
  // memória, para mostrar a quem não tem conta. Fica pública (sem login nem
  // slides de introdução), sem a barra lateral e sem o convite para instalar
  // — tem a sua própria faixa de navegação no topo.
  const isMaquete = pathname.startsWith("/maquete");

  // Convite de uma produção (WrapSheet Produção): abre-se por um link do
  // WhatsApp, quase sempre por quem ainda não tem conta. É o ecrã que diz o que
  // fazer: nem slides, nem login forçado, nem mais nada por cima.
  const isConvite = pathname === "/convite";
  // Links de email e de outras pessoas (faturar, a produção…): sem sessão vão
  // direitos ao login, e depois de entrar voltam aqui.
  const isLigacaoProducao = /^\/(enviar|faturar|faturacao|produtoras)(\/|$)/.test(pathname);
  // A área da produtora (só web) tem o seu próprio menu (MolduraProdutora), e
  // para quem não tem sessão /produtoras é uma página pública, de apresentação
  // (app/produtoras/_layout.tsx). Os endereços lá dentro pedem o login.
  const isAreaProdutora = Platform.OS === "web" && eDaProdutora(pathname);
  const isEntradaProdutora = Platform.OS === "web" && !session && pathname === "/produtoras";
  // No site em português a primeira visita começa por "técnico ou produtora?"
  // (PaginaInicial, em app/(tabs)/index.tsx); os slides vêm a seguir, só para o
  // técnico. Na app e nas outras línguas, os slides são o começo.
  const comPaginaInicial = Platform.OS === "web" && !!i18n.language?.startsWith("pt");
  const isPaginaInicial = comPaginaInicial && !session && pathname === "/";

  // Primeira abertura: slides de introdução antes do login. Relê a flag a cada
  // navegação (depois do "Começar" fica true e não volta a aparecer). Os ecrãs
  // /auth/* ficam de fora para não sequestrar links de email (reset/confirmação).
  const [onbComplete, setOnbComplete] = React.useState<boolean | null>(null);
  useEffect(() => {
    getSettings()
      .then((s) => setOnbComplete(!!s.onboardingComplete))
      .catch(() => setOnbComplete(true));
  }, [pathname]);
  // Quem já entrou neste browser não volta a ver a página inicial: vai ao login
  useEffect(() => {
    if (comPaginaInicial && session && onbComplete === false) void completeOnboarding().then(() => setOnbComplete(true));
  }, [comPaginaInicial, session, onbComplete]);
  // Guard global: sem sessão só se veem os ecrãs públicos. Os dados são locais,
  // por isso sem isto qualquer rota abria os projetos mesmo sem login.
  const isPublic =
    isAuthScreen ||
    isMaquete ||
    isConvite ||
    isEntradaProdutora ||
    pathname === "/" ||
    pathname === "/onboarding" ||
    pathname === "/privacy" ||
    pathname === "/terms";

  // A app abriu num link destes (ou no de uma folha, que é para onde os emails
  // mandam) sem sessão: guarda-se o caminho, para o login lá voltar. Só no
  // ARRANQUE: quem termina a sessão a meio não quer voltar ao mesmo sítio.
  const arrancou = useRef(false);
  useEffect(() => {
    if (loading || arrancou.current) return;
    arrancou.current = true;
    if (session || Platform.OS !== "web" || !(isLigacaoProducao || isProjectEditor) || isEntradaProdutora) return;
    void guardarDestino(window.location.pathname + window.location.search);
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quem tem os dois lados e abre o do técnico: da próxima vez o site abre aqui.
  // Quem nunca foi produtora (area null) fica como sempre esteve, sem nada escrito.
  useEffect(() => {
    if (user && area && eDoTecnico(pathname)) void marcarArea(user, "tecnico");
  }, [pathname, user, area]);

  // Close the live PDF preview whenever we leave the project editor,
  // so it never lingers over other screens (Projects list, Archived, etc.).
  useEffect(() => {
    if (!isProjectEditor && previewHtml) clearPreview();
  }, [isProjectEditor]); // eslint-disable-line react-hooks/exhaustive-deps

  const innerStyle = showPreviewPanel
    ? styles.contentInnerNarrow
    : styles.contentInnerWide;

  // Receive the real rendered zoom from the iframe after auto-fit and store in context
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const handler = (e: any) => {
      if (e.data?.type === "wrapsheet:zoom-actual") {
        setActualZoom(e.data.zoom);
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [setActualZoom]);

  // Send zoom via postMessage to iframe whenever it changes
  useEffect(() => {
    if (!iframeRef.current?.contentWindow) return;
    if (zoom === null) {
      iframeRef.current.contentWindow.postMessage({ type: "wrapsheet:zoom", zoom: "auto" }, "*");
    } else {
      iframeRef.current.contentWindow.postMessage({ type: "wrapsheet:zoom", zoom }, "*");
    }
  }, [zoom]);

  // Primeira entrada aberta: a app por baixo fica fora do alcance do teclado
  // (web: inert) e dos leitores de ecrã (aria-hidden / importantForAccessibility)
  // — sem isto o TalkBack e o Tab chegavam à lista e ao "+" por baixo dela.
  // (nem por cima da maquete: lá não há folhas a sério para criar; nem do
  // convite: aceitá-lo já cria o perfil e a primeira folha; nem nos ecrãs das
  // produções, onde quem chega vem criar uma produção, enviar ou faturar — a
  // pergunta fica guardada para quando abrir os projetos)
  const peVisivel = primeiraEntrada && !!session && !isAuthScreen && !isMaquete && !isConvite && !isLigacaoProducao && pathname !== "/onboarding";
  const conteudoRef = useRef<any>(null);
  const sidebarRef = useRef<any>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    for (const r of [conteudoRef, sidebarRef]) {
      const el = r.current as any;
      if (el && "inert" in el) el.inert = peVisivel;
    }
  }, [peVisivel, isWide]);

  // (depois de TODOS os hooks — regra dos hooks)
  // 1º arranque sem sessão → introdução (slides); só depois o login.
  if (
    !loading &&
    !session &&
    onbComplete === false &&
    !isAuthScreen &&
    !isMaquete &&
    !isConvite &&
    !isLigacaoProducao &&
    !isPaginaInicial &&
    pathname !== "/onboarding" &&
    pathname !== "/privacy" &&
    pathname !== "/terms"
  ) {
    return <Redirect href={comPaginaInicial ? "/" : "/onboarding"} />;
  }
  if (!loading && !session && !isPublic) return <Redirect href="/auth/login" />;

  // IMPORTANTE: a árvore é SEMPRE a mesma (sidebar só aparece em ecrãs largos).
  // Se a estrutura mudasse entre estreito/largo, rodar o telemóvel para
  // horizontal remontava o ecrã inteiro e perdia o estado (ex.: o editor da
  // folha abria e fechava logo ao forçar landscape).
  return (
    <View style={[styles.root, Platform.OS === "web" ? { height } : { flex: 1 }]}>
      {isWide && !isAuthScreen && !isMaquete && !(isConvite && !session) && !isAreaProdutora && !isPaginaInicial && <Sidebar raizRef={sidebarRef} escondida={peVisivel} />}
      <View ref={conteudoRef} style={styles.content} {...escondidoDosLeitores(peVisivel)}>
        <View style={isWide ? innerStyle : styles.contentInnerWide}>
          {children}
        </View>
      </View>
      {/* Convite para instalar a app (web, fora dos ecrãs de auth) */}
      {Platform.OS === "web" && !isAuthScreen && !isMaquete && !isConvite && !isEntradaProdutora && !isPaginaInicial && <InstallPrompt />}
      {/* Contas novas: três perguntas e a primeira folha criada (por cima de
          qualquer ecrã; quem decide quando é o SyncProvider) */}
      <PrimeiraEntrada visible={peVisivel} onClose={fecharPrimeiraEntrada} />
      {showPreviewPanel && (
        <View style={styles.previewPane}>
          {/* @ts-ignore — iframe is web-only */}
          <iframe
            ref={iframeRef}
            srcDoc={previewHtml}
            onLoad={() => {
              if (iframeRef.current?.contentWindow && zoom !== null) {
                iframeRef.current.contentWindow.postMessage({ type: "wrapsheet:zoom", zoom }, "*");
              }
            }}
            style={{ width: "100%", height: "100%", border: "none" } as any}
            title="Live PDF Preview"
          />
        </View>
      )}
    </View>
  );
}

// ─── Sidebar ──────────────────────────────────────────────────────────────────

// Escondido dos leitores de ecrã (Android: importantForAccessibility; iOS e
// web: aria-hidden) enquanto a primeira entrada está aberta por cima
function escondidoDosLeitores(escondido: boolean) {
  return escondido ? ({ importantForAccessibility: "no-hide-descendants", "aria-hidden": true } as const) : {};
}

function Sidebar({ raizRef, escondida = false }: { raizRef?: React.Ref<any>; escondida?: boolean }) {
  const { COLORS, mode } = useTheme();
  const { t } = useTranslation();
  const { area } = useArea();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const bp = useBreakpoint();
  const width =
    bp === "desktop" ? SIDEBAR_WIDTH.desktop : SIDEBAR_WIDTH.tablet;

  const navMain: NavItem[] = [
    {
      label: t("home.projects", { defaultValue: "Projects" }),
      icon: "videocam-outline",
      route: "/projects",
      match: "/projects",
    },
    {
      label: t("home.dashboard", { defaultValue: "Dashboard" }),
      icon: "stats-chart-outline",
      route: "/dashboard",
      match: "/dashboard",
    },
    {
      label: t("home.profiles", { defaultValue: "Profiles" }),
      icon: "person-outline",
      route: "/profiles",
      match: "/profiles",
    },
  ];

  const navSettings: NavItem = {
    label: t("home.settings", { defaultValue: "Settings" }),
    icon: "settings-outline",
    route: "/settings",
    match: "/settings",
  };

  // Só para quem tem os dois lados (na app do telemóvel a area é sempre null)
  const navProdutora: NavItem = { label: "Mudar para produtora", icon: "swap-horizontal-outline", route: "/produtoras", match: "/produtoras" };

  return (
    <View
      ref={raizRef}
      {...escondidoDosLeitores(escondida)}
      style={[
        styles.sidebar,
        {
          width,
          backgroundColor: COLORS.card,
          borderRightColor: COLORS.border,
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 16,
        },
      ]}
    >
      {/* ── Brand ─────────────────────────────────────────────────────── */}
      <View style={styles.brand}>
        <WrapSheetLogo variant="lockup" size={bp === "desktop" ? "md" : "sm"} />
      </View>

      {/* ── Main nav ──────────────────────────────────────────────────── */}
      <View style={styles.navSection}>
        {navMain.map((item) => (
          <NavButton
            key={item.route}
            item={item}
            active={pathname.startsWith(item.match)}
            COLORS={COLORS}
            mode={mode}
          />
        ))}
      </View>

      <View style={{ flex: 1 }} />

      {/* ── Separator ─────────────────────────────────────────────────── */}
      <View style={[styles.separator, { backgroundColor: COLORS.border }]} />

      {/* ── Settings at bottom ────────────────────────────────────────── */}
      <View style={{ marginTop: 8 }}>
        {area && <NavButton item={navProdutora} active={false} COLORS={COLORS} mode={mode} />}
        <NavButton
          item={navSettings}
          active={pathname.startsWith(navSettings.match)}
          COLORS={COLORS}
          mode={mode}
        />
      </View>
    </View>
  );
}

// ─── Individual nav button ────────────────────────────────────────────────────

function NavButton({
  item,
  active,
  COLORS,
  mode,
}: {
  item: NavItem;
  active: boolean;
  COLORS: any;
  mode: "light" | "dark";
}) {
  return (
    <Pressable
      // O guard deixa ecrãs com alterações por gravar (Perfil) mostrar o
      // popup Guardar/Ignorar antes de sair — para qualquer destino do menu
      onPress={() => runNavGuard(() => router.push(item.route as any))}
      style={({ pressed, hovered }: any) => [
        styles.navItem,
        active && {
          backgroundColor: mode === "dark" ? COLORS.bg : "#ECEEF2",
        },
        Platform.OS === "web" && hovered && !active && {
          backgroundColor: mode === "dark" ? "rgba(255,255,255,0.06)" : "#F0F1F4",
        },
        pressed && { opacity: 0.72 },
        Platform.OS === "web" && ({ cursor: "pointer" } as any),
      ]}
    >
      <Ionicons
        name={item.icon}
        size={19}
        color={active ? COLORS.text : COLORS.sub}
      />
      <Text
        style={[
          styles.navLabel,
          {
            color: active ? COLORS.text : COLORS.sub,
            fontWeight: active ? "800" : "500",
          },
        ]}
      >
        {item.label}
      </Text>
    </Pressable>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: "row",
  },
  sidebar: {
    borderRightWidth: 1,
    paddingHorizontal: 12,
    // Stretch to full height on web (flex row container)
    alignSelf: "stretch",
  },
  content: {
    flex: 1,
    overflow: "hidden",
  },
  contentInner: {
    flex: 1,
    maxWidth: 960,
    width: "100%",
    alignSelf: "center",
  },
  contentInnerNarrow: {
    flex: 1,
    maxWidth: 600,
    width: "100%",
    alignSelf: "flex-start",
  },
  // Fill the whole available width on desktop (no centred 960px column,
  // no white side bands) so every screen uses the full space.
  contentInnerWide: {
    flex: 1,
    width: "100%",
    alignSelf: "stretch",
  },
  previewPane: {
    flex: 1,
    borderLeftWidth: 1,
    borderColor: "#E5E6EA",
    backgroundColor: "#fff",
  },
  previewToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderColor: "#E5E6EA",
    backgroundColor: "#F6F7F9",
  },
  zoomBtn: {
    width: 30,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#E5E6EA",
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  zoomBtnMid: {
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#E5E6EA",
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    minWidth: 52,
  },
  zoomBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1C1C1E",
  },
  brand: {
    paddingHorizontal: 4,
    paddingBottom: 24,
  },
  navSection: {
    gap: 2,
  },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  navLabel: {
    fontSize: 14,
  },
  separator: {
    height: 1,
    marginHorizontal: 8,
  },
});
