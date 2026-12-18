import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import { useIsWide } from "../src/ui/useBreakpoint";
import React from "react";
import { useTranslation } from "react-i18next";
import { Alert, AppState, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../src/theme/ThemeProvider";
import { useAuth } from "../src/auth/AuthContext";
import { getMaxProfiles } from "../src/lib/entitlements";
import { showsTeamPlan, storeAware } from "../src/lib/storeRules";
import { getPreset } from "../src/constants/countryPresets";
import { getSettings } from "../src/storage/appSettings";
import { canInstall, detectBrowser, isStandalone, promptInstall } from "../src/ui/pwaInstall";
import {
  abrirDefinicoesDoSistema,
  desligarLembrete,
  enviarTeste,
  estadoPermissao,
  LEMBRETE_DISPONIVEL,
  lerLembrete,
  mudarHoraLembrete,
  proximoLembrete,
  type Permissao,
} from "../src/lib/lembrete";
import { andarHora, HORA_POR_OMISSAO, horaTexto, qualDia } from "../src/lib/lembreteDatas";
import { ligarComExplicacao } from "../src/ui/lembreteAlertas";

export default function SettingsScreen() {
  const { COLORS } = useTheme();
  const { t, i18n } = useTranslation();
  const isWide = useIsWide();
  const { user } = useAuth();

  const [regionCode, setRegionCode] = React.useState<string>("pt");
  const [maxProfiles, setMaxProfiles] = React.useState(1);

  useFocusEffect(
    React.useCallback(() => {
      getSettings().then((s) => setRegionCode(s.region ?? "pt"));
    }, [])
  );

  // Android: o plano real em vez de "Plano gratuito" (iOS e web como estavam)
  useFocusEffect(
    React.useCallback(() => {
      if (!storeAware(Platform.OS) || !user?.id) return;
      let alive = true;
      getMaxProfiles(user as any).then((m) => {
        if (alive) setMaxProfiles(m);
      });
      return () => {
        alive = false;
      };
    }, [user?.id])
  );

  // Lembrete diário (só no telemóvel/tablet — ver src/lib/lembrete.ts). Relê
  // ao voltar ao ecrã: a pessoa pode ter ido às definições do sistema ligar
  // (ou tirar) a permissão das notificações.
  const [lembreteAtivo, setLembreteAtivo] = React.useState(false);
  const [lembreteHora, setLembreteHora] = React.useState(HORA_POR_OMISSAO);
  const [permissao, setPermissao] = React.useState<Permissao>("por_pedir");
  const [aLigar, setALigar] = React.useState(false);
  // O próximo lembrete AGENDADO no sistema: a prova, sem esperar pela hora,
  // de que o lembrete está mesmo marcado (e o "hoje" desaparece quando o dia
  // de hoje já foi preenchido).
  // undefined = ainda a ler; null = NADA agendado (diz-se, não fica em branco)
  const [proximo, setProximo] = React.useState<Date | null | undefined>(undefined);
  const lerProximo = React.useCallback(() => {
    // (proximoLembrete espera que o reagendar pendente acabe antes de ler)
    proximoLembrete()
      .then(setProximo)
      .catch(() => setProximo(null));
  }, []);
  // De volta à app quem reagenda é o LembreteObservador (no mesmo evento): dá-lhe a vez
  const lerProximoDepois = () => setTimeout(lerProximo, 500);
  useFocusEffect(
    React.useCallback(() => {
      if (!LEMBRETE_DISPONIVEL) return;
      let alive = true;
      const reler = () =>
        Promise.all([lerLembrete(), estadoPermissao()])
          .then(([l, p]) => {
            if (!alive) return;
            setLembreteAtivo(l.ativo);
            setLembreteHora(l.hora);
            setPermissao(p);
          })
          .catch(() => {});
      reler();
      lerProximo();
      // De volta das definições do sistema o ecrã não ganha foco de novo
      const sub = AppState.addEventListener("change", (s) => {
        if (s === "active") {
          reler();
          lerProximoDepois(); // o regresso também reagenda
        }
      });
      return () => {
        alive = false;
        sub.remove();
      };
    }, [lerProximo]) // eslint-disable-line react-hooks/exhaustive-deps
  );

  async function toggleLembrete(ligar: boolean) {
    if (aLigar) return;
    setALigar(true);
    try {
      if (ligar) {
        const ok = await ligarComExplicacao(lembreteHora);
        setLembreteAtivo(ok);
      } else {
        await desligarLembrete();
        setLembreteAtivo(false);
      }
      setPermissao(await estadoPermissao());
      lerProximo();
    } finally {
      setALigar(false);
    }
  }

  async function experimentar() {
    const p = await enviarTeste().catch((): Permissao => "bloqueada");
    setPermissao(await estadoPermissao());
    if (p === "sim") {
      Alert.alert(
        t("reminder_test", { defaultValue: "Experimentar agora" }),
        t("reminder_test_sent", {
          defaultValue: "Daqui a 5 segundos chega uma notificação de teste. Podes sair da app para a veres.",
        })
      );
    }
  }

  function textoProximo(d: Date): string {
    const hora = horaTexto({ h: d.getHours(), m: d.getMinutes() });
    const q = qualDia(d, new Date());
    const quando =
      q === "hoje"
        ? t("reminder_today_at", { hora, defaultValue: "hoje às {{hora}}" })
        : q === "amanha"
          ? t("reminder_tomorrow_at", { hora, defaultValue: "amanhã às {{hora}}" })
          : t("reminder_date_at", {
              hora,
              dia: d.toLocaleDateString(i18n.language, { weekday: "short", day: "numeric", month: "short" }),
              defaultValue: "{{dia}} às {{hora}}",
            });
    return t("reminder_next", { quando, defaultValue: "Próximo lembrete: {{quando}}" });
  }

  function mudarHora(passos: number) {
    const nova = andarHora(lembreteHora, passos);
    setLembreteHora(nova);
    setProximo(undefined);
    mudarHoraLembrete(nova)
      .then(lerProximo)
      .catch(() => {});
  }

  const preset = getPreset(regionCode);

  // Instalar a PWA. Só o Chrome/Edge dão o diálogo de um clique; nos outros
  // browsers o caminho é manual e diferente em cada um, por isso explica-se.
  async function handleInstall() {
    if (canInstall()) {
      const ok = await promptInstall();
      if (ok) return;
    }
    const b = detectBrowser();
    const how =
      b === "safari"
        ? t("install_how_safari", { defaultValue: "No Safari: menu Ficheiro → Adicionar à Dock." })
        : b === "firefox"
        ? t("install_how_firefox", {
            defaultValue:
              "O Firefox não instala aplicações web no computador. Abre a página no Chrome ou no Edge para instalar.",
          })
        : t("install_how_chrome", {
            defaultValue:
              "Na barra de endereço, carrega no ícone de instalar (à direita), ou abre o menu ⋮ → Transmitir, guardar e partilhar → Instalar página como aplicação.",
          });
    const title = t("settings_install_app", { defaultValue: "Instalar no computador" });
    if (Platform.OS === "web") (window as any).alert(`${title}\n\n${how}`);
    else Alert.alert(title, how);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Header */}
        <View style={[ss.header, { borderColor: COLORS.border }]}>
          {!isWide && (
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Ionicons name="chevron-back" size={26} color={COLORS.text} />
            </Pressable>
          )}

          <Text style={[ss.headerTitle, { color: COLORS.text }]}>
            {t("settings_title", { defaultValue: "Definições" })}
          </Text>

          {!isWide && <View style={{ width: 26 }} />}
        </View>

        {/* Conta */}
        <Section title={t("account_title")} COLORS={COLORS}>
          <Pressable
            onPress={() => router.push("/settings/account")}
            style={[ss.row, { borderColor: COLORS.border }]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Ionicons name="person-circle-outline" size={22} color={COLORS.sub} />
              <Text style={[ss.rowLabel, { color: COLORS.text }]}>{t("account_session")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={COLORS.sub} />
          </Pressable>
        </Section>

        {/* Região */}
        <Section title={t("settings_section_region")} COLORS={COLORS}>
          <Pressable
            onPress={() => router.push("/settings/region")}
            style={[ss.row, { borderColor: COLORS.border }]}
          >
            <Text style={[ss.rowLabel, { color: COLORS.text }]}>
              {t("settings_region")}
            </Text>
            <View style={ss.rowRight}>
              <Text style={[ss.rowValue, { color: COLORS.sub }]}>
                {preset.flag} {t(preset.nameKey)}
              </Text>
              <Ionicons name="chevron-forward" size={20} color={COLORS.sub} style={{ marginLeft: 4 }} />
            </View>
          </Pressable>
        </Section>

        {/* Idioma */}
        <Section title={t("settings_section_language", { defaultValue: "Idioma" })} COLORS={COLORS}>
          <Pressable
            onPress={() => router.push("/settings/language")}
            style={[ss.row, { borderColor: COLORS.border }]}
          >
            <Text style={[ss.rowLabel, { color: COLORS.text }]}>
              {t("settings_language_app", { defaultValue: "Idioma da aplicação" })}
            </Text>

            <View style={ss.rowRight}>
              <Text style={[ss.rowValue, { color: COLORS.sub }]}>
                {t("manage", { defaultValue: "Gerir" })}
              </Text>
              <Ionicons
                name="chevron-forward"
                size={20}
                color={COLORS.sub}
                style={{ marginLeft: 4 }}
              />
            </View>
          </Pressable>
        </Section>

        {/* Lembrete diário — só no telemóvel/tablet (na web não existe) */}
        {LEMBRETE_DISPONIVEL && (
          <Section title={t("reminder_section", { defaultValue: "Notificações" })} COLORS={COLORS}>
            <View style={[ss.row, { borderColor: COLORS.border }]}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[ss.rowLabel, { color: COLORS.text }]}>
                  {t("reminder_daily", { defaultValue: "Lembrete diário" })}
                </Text>
                <Text style={[ss.rowSub, { color: COLORS.sub }]}>
                  {t("reminder_daily_sub", { defaultValue: "Uma notificação para preencheres as horas do dia." })}
                </Text>
              </View>
              <Switch
                value={lembreteAtivo}
                onValueChange={toggleLembrete}
                disabled={aLigar}
                trackColor={{ true: COLORS.accent, false: undefined }}
                accessibilityLabel={t("reminder_daily", { defaultValue: "Lembrete diário" })}
              />
            </View>

            {lembreteAtivo && (
              <View style={[ss.row, { borderColor: COLORS.border }]}>
                <Text style={[ss.rowLabel, { color: COLORS.text }]}>
                  {t("reminder_time", { defaultValue: "Hora" })}
                </Text>
                <View style={ss.rowRight}>
                  <Pressable
                    onPress={() => mudarHora(-1)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t("reminder_earlier", { defaultValue: "Mais cedo" })}
                    style={[ss.stepBtn, { borderColor: COLORS.border }]}
                  >
                    <Ionicons name="remove" size={18} color={COLORS.text} />
                  </Pressable>
                  <Text style={[ss.timeValue, { color: COLORS.text }]}>{lembreteHora}</Text>
                  <Pressable
                    onPress={() => mudarHora(1)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t("reminder_later", { defaultValue: "Mais tarde" })}
                    style={[ss.stepBtn, { borderColor: COLORS.border }]}
                  >
                    <Ionicons name="add" size={18} color={COLORS.text} />
                  </Pressable>
                </View>
              </View>
            )}

            {/* O próximo agendado + uma notificação de teste daqui a 5 s */}
            {lembreteAtivo && permissao === "sim" && (
              <View style={[ss.row, { borderColor: COLORS.border }]}>
                {/* texto em cima, botão por baixo: com letra grande não se espremem */}
                <View style={{ flex: 1 }}>
                  <Text style={[ss.rowSub, { color: proximo === null ? COLORS.danger : COLORS.sub }]}>
                    {proximo
                      ? textoProximo(proximo)
                      : proximo === null
                        ? t("reminder_none", { defaultValue: "Nenhum lembrete agendado." })
                        : " "}
                  </Text>
                  <Pressable onPress={experimentar} hitSlop={8} accessibilityRole="button" style={{ alignSelf: "flex-start" }}>
                    <Text style={[ss.rowValue, { color: COLORS.accent, marginTop: 4 }]}>
                      {t("reminder_test", { defaultValue: "Experimentar agora" })}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {/* Ligado aqui mas sem permissão no sistema (tirada depois) */}
            {lembreteAtivo && permissao !== "sim" && (
              <Pressable onPress={abrirDefinicoesDoSistema} style={[ss.row, { borderColor: COLORS.border }]}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={[ss.rowSub, { color: COLORS.danger }]}>
                    {t("reminder_blocked_note", {
                      defaultValue: "As notificações do WrapSheet estão desligadas nas definições do dispositivo.",
                    })}
                  </Text>
                  <Text style={[ss.rowValue, { color: COLORS.accent, marginTop: 4 }]}>
                    {t("reminder_open_settings", { defaultValue: "Abrir definições" })}
                  </Text>
                </View>
                <Ionicons name="open-outline" size={18} color={COLORS.sub} />
              </Pressable>
            )}
          </Section>
        )}

        {/* Subscrição */}
        <Section title={t("settings_section_subscription", { defaultValue: "Subscrição" })} COLORS={COLORS}>
          <Pressable
            onPress={() => router.push("/settings/plan")}
            style={[ss.row, { borderColor: COLORS.border }]}
          >
            <View>
              <Text style={[ss.rowLabel, { color: COLORS.text }]}>
                {t("settings_current_plan", { defaultValue: "Plano atual" })}
              </Text>
              <Text style={[ss.rowSub, { color: COLORS.sub }]}>
                {showsTeamPlan(Platform.OS, maxProfiles)
                  ? t("plan_team_name", { defaultValue: "Equipa" })
                  : t("settings_plan_free", { defaultValue: "Experimental gratuito" })}
              </Text>
            </View>

            <Ionicons name="chevron-forward" size={20} color={COLORS.sub} />
          </Pressable>
        </Section>

        {/* Instalar no computador (só na web, e só se ainda não estiver
            instalada). Quem dispensa o convite ficava sem forma de instalar —
            esta é a segunda porta. Em Chrome/Edge abre o diálogo nativo; nos
            outros browsers explica onde é o botão, que muda de browser para
            browser. */}
        {Platform.OS === "web" && !isStandalone() && (
          <Section title={t("settings_section_app", { defaultValue: "Aplicação" })} COLORS={COLORS}>
            <Pressable onPress={handleInstall} style={[ss.row, { borderColor: COLORS.border }]}>
              <Text style={[ss.rowLabel, { color: COLORS.text }]}>
                {t("settings_install_app", { defaultValue: "Instalar no computador" })}
              </Text>
              <Ionicons name="download-outline" size={20} color={COLORS.sub} />
            </Pressable>
          </Section>
        )}

        {/* A área da produtora (src/producao): só no site e em português. Num
            ecrã largo está na barra lateral; no telemóvel é por aqui. */}
        {Platform.OS === "web" && !isWide && i18n.language?.startsWith("pt") && (
          <Section title="WrapSheet Produção" COLORS={COLORS}>
            <Pressable onPress={() => router.push("/producoes" as any)} style={[ss.row, { borderColor: COLORS.border }]}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[ss.rowLabel, { color: COLORS.text }]}>Para produtoras</Text>
                <Text style={[ss.rowSub, { color: COLORS.sub }]}>Junta as folhas da equipa numa só folha da frente.</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={COLORS.sub} />
            </Pressable>
          </Section>
        )}

        {/* Ajuda e Legal */}
        <Section title={t("settings_section_help", { defaultValue: "Ajuda e Informações" })} COLORS={COLORS}>
          <Pressable
            onPress={() => router.push("/settings/about")}
            style={[ss.row, { borderColor: COLORS.border }]}
          >
            <Text style={[ss.rowLabel, { color: COLORS.text }]}>
              {t("settings_contact", { defaultValue: "Suporte" })}
            </Text>
            <Ionicons name="chevron-forward" size={20} color={COLORS.sub} />
          </Pressable>

          <Pressable
            onPress={() => router.push("/settings/legal")}
            style={[ss.row, { borderColor: COLORS.border }]}
          >
            <Text style={[ss.rowLabel, { color: COLORS.text }]}>
              {t("settings_terms_privacy", { defaultValue: "Termos e Política de Privacidade" })}
            </Text>
            <Ionicons name="chevron-forward" size={20} color={COLORS.sub} />
          </Pressable>
        </Section>

        <Text style={[ss.version, { color: COLORS.sub }]}>
          {/* a versão do app.json (estava "1.0.0" fixo nas traduções). No telemóvel, a
              arrancar de uma OTA, é a do app.json do commit da OTA — pode ser maior
              que a do binário da loja; o ecrã "Sobre" junta o id da OTA. */}
          {t("settings_version", { v: Constants.expoConfig?.version ?? "", defaultValue: "Versão {{v}}" })}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({
  title,
  children,
  COLORS,
}: {
  title: string;
  children: React.ReactNode;
  COLORS: any;
}) {
  return (
    <View
      style={[
        ss.section,
        {
          backgroundColor: COLORS.card,
          borderColor: COLORS.border,
          shadowColor: COLORS.shadow,
        },
      ]}
    >
      <Text style={[ss.sectionTitle, { color: COLORS.sub }]}>{title}</Text>
      <View style={[ss.sectionBody, { borderColor: COLORS.border }]}>{children}</View>
    </View>
  );
}

const ss = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 10,
    marginBottom: 10,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: 22, fontWeight: "800" },

  section: {
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 10,
    marginHorizontal: 16,
    marginBottom: 14,
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  sectionTitle: { fontSize: 13, fontWeight: "800", marginLeft: 16, marginBottom: 6 },
  sectionBody: { borderTopWidth: 1 },

  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  rowLabel: { fontSize: 16, fontWeight: "700" },
  rowRight: { flexDirection: "row", alignItems: "center" },
  rowValue: { fontSize: 15 },
  rowSub: { fontSize: 13 },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  timeValue: { fontSize: 17, fontWeight: "700", minWidth: 64, textAlign: "center", fontVariant: ["tabular-nums"] },
  version: { textAlign: "center", marginTop: 16, fontSize: 13 },
});