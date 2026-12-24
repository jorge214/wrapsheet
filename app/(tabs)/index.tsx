// app/(tabs)/index.tsx
import { Ionicons } from "@expo/vector-icons";
import { Redirect, router, useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../src/auth/AuthContext";
import i18n from "../../src/i18n/i18n";
import { useArea } from "../../src/producao/area";
import { getSettings } from "../../src/storage/appSettings";
import { nomeParaMostrar } from "../../src/storage/passosRegras";
import { getCurrentMonthSummary, MonthSummary } from "../../src/stats/monthSummary";
import { belongsToProfile, getProject, listProjects } from "../../src/storage/projects";
import { getActiveProfileId } from "../../src/storage/profile";
import { useTheme } from "../../src/theme/ThemeProvider";
import { HojeCartao } from "../../src/ui/HojeCartao";
import { PaginaInicial } from "../../src/ui/PaginaInicial";
import { usePrivacy } from "../../src/ui/privacy";
import { PrimeirosPassos } from "../../src/ui/PrimeirosPassos";
import { PrivacyToggle } from "../../src/ui/PrivacyToggle";
import { useIsWide } from "../../src/ui/useBreakpoint";
import { useSync } from "../../src/sync/SyncProvider";
import { WrapSheetLogo } from "../../src/ui/WrapSheetLogo";

export default function HomeHub() {
  const { COLORS } = useTheme();
  const { t } = useTranslation();
  const { session, loading } = useAuth();
  const { versaoDados } = useSync();
  const isWide = useIsWide();
  // Só na web: quem usa a área da produtora volta a abrir nela, e quem chega
  // pela primeira vez (em português, sem sessão) escolhe técnico ou produtora.
  const { area, pronta } = useArea();
  const primeiraVisitaPossivel = Platform.OS === "web" && !session && !!i18n.language?.startsWith("pt");
  const [visto, setVisto] = useState<boolean | null>(null);
  useEffect(() => {
    if (!primeiraVisitaPossivel) return;
    getSettings().then((s) => setVisto(!!s.onboardingComplete)).catch(() => setVisto(true));
  }, [primeiraVisitaPossivel]);
  // Modo privacidade: o número grande deste cartão é o que se vê primeiro ao
  // abrir a app — foi por causa dele que o modo foi pedido.
  const privacy = usePrivacy();

  // Resumo do mês atual (mesma fonte do Dashboard) + projeto ativo mais recente
  const [summary, setSummary] = useState<MonthSummary | null>(null);
  const [latest, setLatest] = useState<{ nome: string; dias: number } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!session) return;
      let alive = true;
      (async () => {
        try {
          const activeProfileId = await getActiveProfileId();
          const [sum, active] = await Promise.all([
            getCurrentMonthSummary(activeProfileId || undefined),
            listProjects(),
          ]);
          if (!alive) return;
          setSummary(sum);
          // Só os projetos do perfil ativo (legados sem profileId contam como do ativo)
          const mine = activeProfileId
            ? active.filter((p) => belongsToProfile(p, activeProfileId))
            : active;
          const top = [...mine].sort((a, b) =>
            (b.updatedAt || "").localeCompare(a.updatedAt || "")
          )[0];
          if (top) {
            const full = await getProject(top.id);
            if (!alive) return;
            setLatest({
              nome: nomeParaMostrar({ nome: top.nome, formato: full?.formato, inicio: full?.dias?.[0]?.data }, i18n.language, (k, o) => String(t(k, o as any))),
              dias: full?.dias?.length ?? 0,
            });
          } else {
            setLatest(null);
          }
        } catch {
          /* mantém o que estava */
        }
      })();
      return () => {
        alive = false;
      };
    }, [session, versaoDados])
  );

  if (loading || (session && !pronta) || (primeiraVisitaPossivel && visto === null)) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={COLORS.accent} />
      </SafeAreaView>
    );
  }

  if (!session) return primeiraVisitaPossivel && !visto ? <PaginaInicial /> : <Redirect href="/auth/login" />;
  if (area === "produtora") return <Redirect href={"/produtoras" as any} />;

  // On tablet/desktop the sidebar already provides all navigation
  if (isWide) return <Redirect href="/projects" />;

  // Rótulo do mês atual (ex.: "Julho 2026")
  const now = new Date();
  let monthLabel = `${now.getMonth() + 1}/${now.getFullYear()}`;
  try {
    const lbl = new Intl.DateTimeFormat(i18n.language, { month: "long", year: "numeric" }).format(now);
    monthLabel = lbl.charAt(0).toUpperCase() + lbl.slice(1);
  } catch {
    /* fallback numérico */
  }

  const hasData = !!summary && summary.totalProjects > 0;
  const nActive = summary?.activeProjects ?? 0;
  const activeLabel = t(
    nActive === 1 ? "home_active_projects_one" : "home_active_projects_other",
    { n: nActive, defaultValue: nActive === 1 ? "{{n}} active project" : "{{n}} active projects" }
  );

  // Subtítulo dinâmico dos Projetos: projeto ativo mais recente + nº de dias.
  // "dias" em minúscula (é a meio de frase, não um título).
  const projectsSubtitle = latest
    ? `${latest.nome} · ${latest.dias} ${t(latest.dias === 1 ? "home_days_one" : "home_days_other", { defaultValue: latest.dias === 1 ? "day" : "days" })}`
    : t("home_projects_sub", { defaultValue: "Gerir e editar relatórios" });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      {/* Header */}
      <View style={s.header}>
        <View style={{ flex: 1 }}>
          <WrapSheetLogo variant="lockup" size="md" />
        </View>

        <Pressable onPress={() => router.push("/settings")} hitSlop={10}>
          <Ionicons name="settings-outline" size={22} color={COLORS.text} />
        </Pressable>
      </View>

      {/* Menu (com scroll: o cartão dos primeiros passos não cabia num
          telemóvel pequeno por cima dos três botões) */}
      <ScrollView contentContainerStyle={s.list} showsVerticalScrollIndicator={false}>
        {/* Cartão-resumo do mês — o valor a receber é a informação que a pessoa
            mais quer ver ao abrir a app. Toca para abrir o Dashboard; o olho
            (canto) esconde/mostra os valores sem sair daqui. */}
        <View style={s.summaryWrap}>
          <Pressable
            onPress={() => router.push("/dashboard")}
            style={({ pressed }) => [s.summaryCard, pressed && { opacity: 0.92 }]}
          >
            <Text style={s.summaryMonth}>{monthLabel}</Text>
            {/* Com o modo ligado o valor nunca chega a ser escrito; enquanto o
                estado guardado não foi lido fica o mesmo branco de quando o
                resumo ainda está a carregar. */}
            {summary === null ? (
              <Text style={s.summaryFigure}> </Text>
            ) : hasData ? (
              <>
                <Text
                  style={s.summaryFigure}
                  accessibilityLabel={
                    privacy.hidden ? t("privacy_hidden_value", { defaultValue: "Valor oculto" }) : undefined
                  }
                >
                  {privacy.money(summary.totalReceberLiquido)}
                </Text>
                <Text style={s.summarySub}>
                  {t("to_receive", { defaultValue: "A Receber" })} · {activeLabel}
                </Text>
              </>
            ) : (
              <Text style={s.summaryEmpty}>
                {t("no_projects_in_month", { defaultValue: "Sem projetos neste mês" })}
              </Text>
            )}
          </Pressable>
          {/* O olho é IRMÃO do cartão, por cima dele no canto — não filho. O
              Pressable do cartão é um elemento de acessibilidade, e no iOS isso
              esconde do VoiceOver tudo o que tem dentro: lá dentro, o olho
              deixava de ser um botão e o rótulo dele era lido como parte do
              cartão, cujo toque abre o Dashboard. Fora, cada um é o seu botão
              (e na web o clique no olho já não sobe até ao cartão). */}
          <PrivacyToggle color="rgba(255,255,255,0.75)" size={20} style={s.summaryEye} />
        </View>

        {/* Registo rápido: a folha e o estado de hoje; o toque abre /hoje (não
            grava nada daqui). Esconde-se enquanto não houver uma folha. */}
        <HojeCartao />

        {/* Contas novas: registar um dia, exportar o PDF, completar o perfil */}
        <PrimeirosPassos />

        <Row
          icon="videocam-outline"
          title={t("home_projects", { defaultValue: "Projetos" })}
          subtitle={projectsSubtitle}
          onPress={() => router.push("/projects")}
        />
        <Row
          icon="stats-chart-outline"
          title={t("home_dashboard", { defaultValue: "Dashboard" })}
          subtitle={t("home_dashboard_sub", {
            defaultValue: "Resumo de horas e valores",
          })}
          onPress={() => router.push("/dashboard")}
        />
        <Row
          icon="person-outline"
          title={t("home_profile", { defaultValue: "Perfil" })}
          subtitle={t("home_profile_sub", {
            defaultValue: "Gerir perfis de técnico",
          })}
          onPress={() => router.push("/profile")}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: any;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const { COLORS } = useTheme();
  return (
    <Pressable onPress={onPress} style={[s.card, { borderColor: COLORS.border }]}>
      <Ionicons name={icon} size={22} color={COLORS.sub} style={{ marginRight: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={[s.rowTitle, { color: COLORS.text }]}>{title}</Text>
        <Text style={[s.rowSub, { color: COLORS.sub }]} numberOfLines={1}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={COLORS.sub} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 12,
  },
  list: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24 },

  // Cartão-resumo: fundo preto sólido (como o ícone da app) para ser o foco
  // visual — o valor a receber lê-se primeiro. Mesmos cantos/padding/espaço dos
  // botões; só muda o preenchimento e as cores do texto.
  summaryWrap: { marginBottom: 12 },
  summaryCard: {
    padding: 22,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: "#000",
    backgroundColor: "#000",
  },
  // Olho por cima do canto do cartão. Com os 10 de padding do botão, o ícone
  // (20) fica a 22 do topo — centro a 32, o mesmo da linha do mês, que começa
  // a 24 (2 de borda + 22) — e a 24 da direita, rente ao conteúdo do cartão.
  // Não ocupa lugar no cartão, que fica com o desenho de antes.
  summaryEye: { position: "absolute", top: 12, right: 14 },
  // paddingRight: o mês nunca passa por baixo do olho
  summaryMonth: { fontSize: 13, fontWeight: "700", color: "rgba(255,255,255,0.55)", paddingRight: 34 },
  summaryFigure: { fontSize: 34, fontWeight: "900", marginTop: 6, color: "#ffffff" },
  summarySub: { fontSize: 13, marginTop: 6, color: "rgba(255,255,255,0.6)" },
  summaryEmpty: { fontSize: 16, fontWeight: "700", marginTop: 8, color: "rgba(255,255,255,0.7)" },

  card: {
    flexDirection: "row",
    alignItems: "center",
    padding: 22,
    borderRadius: 16,
    borderWidth: 2,
    marginBottom: 12,
    backgroundColor: "transparent",
  },
  rowTitle: { fontSize: 18, fontWeight: "700" },
  rowSub: { fontSize: 13, marginTop: 2 },
});
