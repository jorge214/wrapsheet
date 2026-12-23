// app/dashboard/index.tsx
import dayjs from "dayjs";
import { useFocusEffect, useRouter } from "expo-router";
import { useIsWide } from "../../src/ui/useBreakpoint";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CURRENCY } from "../../src/calc/engine";
import { formatNumber } from "../../src/format/money";
import { getPreset } from "../../src/constants/countryPresets";
import { effectiveFiscalOf, getSettings } from "../../src/storage/appSettings";
import i18n from "../../src/i18n/i18n";
import { nomeParaMostrar } from "../../src/storage/passosRegras";
import { getMonthSummary, getYearSummary, MonthSummary, projectFinalValue, YearSummary } from "../../src/stats/monthSummary";
import {
  belongsToProfile,
  listAllProjectsFull,
  listArchivedProjects,
  listProjects,
  ProjectListItem,
} from "../../src/storage/projects";
import { eExemplo } from "../../src/storage/exemploMarca";
import { getActiveProfileId } from "../../src/storage/profile";
import { useSync } from "../../src/sync/SyncProvider";
import { useTheme } from "../../src/theme/ThemeProvider";
import { MonthYearPicker } from "../../src/ui/MonthYearPicker";
import { usePrivacy } from "../../src/ui/privacy";
import { PrivacyToggle } from "../../src/ui/PrivacyToggle";

type RecentItem = ProjectListItem & { status: "active" | "archived" };

function fmtMonthLabel(m: number, y: number, locale: string) {
  const date = new Date(y, m - 1, 1);
  const name = new Intl.DateTimeFormat(locale, { month: "long" }).format(date);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${y}`;
}

function toMMYYYY(m: number, y: number) {
  const mm = String(m).padStart(2, "0");
  return `${mm}/${y}`;
}

// Formatação centralizada (agrupa milhares mesmo no Hermes do telemóvel — o
// Intl não agrupava lá). Mesma função usada no ecrã inicial, para os números
// coincidirem.
function formatNumberPT(n: number, digits = 0) {
  return formatNumber(n ?? 0, digits);
}

export default function DashboardScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { COLORS, mode } = useTheme();
  const isWide = useIsWide();
  const s = useMemo(() => createStyles(COLORS, mode), [COLORS, mode]);

  // Modo privacidade (o mesmo da página inicial e da lista): todo o dinheiro
  // deste ecrã passa pela máscara; horas e contagens ficam à vista.
  const privacy = usePrivacy();
  const formatMoneyPT = (n: number) => privacy.money(n ?? 0, CURRENCY);
  const hiddenA11y = privacy.hidden
    ? t("privacy_hidden_value", { defaultValue: "Valor oculto" })
    : undefined;

  const [mes, setMes] = useState(() => new Date().getMonth() + 1); // 1..12
  const [ano, setAno] = useState(() => new Date().getFullYear());
  // Vista do mês (a de sempre) ou do ANO inteiro. O resumo do ano já existia,
  // mas vivia por baixo dos 12 cartões do mês, fora do ecrã de um telemóvel —
  // houve quem não o encontrasse. O seletor no topo diz logo que existe.
  const [vista, setVista] = useState<"mes" | "ano">("mes");

  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [archived, setArchived] = useState<ProjectListItem[]>([]);
  const [valores, setValores] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [monthSummary, setMonthSummary] = useState<MonthSummary | null>(null);
  const [yearSummary, setYearSummary] = useState<YearSummary | null>(null);

  const [pickerVisible, setPickerVisible] = useState(false);

  // Nomes dos impostos seguem a REGIÃO FISCAL (não a língua da app)
  const [taxLabels, setTaxLabels] = useState({ incomeTax: "IRS", vat: "IVA" });
  useEffect(() => {
    getSettings()
      .then((s: any) => setTaxLabels(getPreset(s.region).taxLabels))
      .catch(() => {});
  }, []);

  const locale = i18n.language;
  const labelMes = useMemo(() => fmtMonthLabel(mes, ano, locale), [mes, ano, locale]);

  const { versaoDados } = useSync();
  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Multi-perfil: os totais e listas são do PERFIL ATIVO (legados sem
      // profileId contam como do ativo). Sem perfil ativo → tudo da conta.
      const activeId = await getActiveProfileId();
      const [activeRaw, archivedRaw, summary, ySummary, full, settings] = await Promise.all([
        listProjects(),
        listArchivedProjects(),
        getMonthSummary(mes, ano, activeId || undefined),
        getYearSummary(ano, activeId || undefined),
        listAllProjectsFull(),
        getSettings(),
      ]);
      const forActive = (arr: ProjectListItem[]) =>
        activeId ? arr.filter((p) => belongsToProfile(p, activeId)) : arr;
      // Sem a folha de exemplo, como nos totais (getMonthSummary): senão o
      // painel contava-a nos projetos do mês e mostrava-a nos recentes com um
      // valor "A receber" que não está no total ao lado.
      const exemplos = new Set(full.filter((p) => eExemplo(p)).map((p) => p.id));
      const activeList = forActive(activeRaw).filter((p) => !exemplos.has(p.id));
      const archivedList = forActive(archivedRaw).filter((p) => !exemplos.has(p.id));
      // Valor final por projeto (mesma regra fiscal do resumo/lista)
      const eff = effectiveFiscalOf(settings);
      const vmap: Record<string, number> = {};
      for (const p of full) vmap[p.id] = projectFinalValue(p, eff);
      setValores(vmap);

      const sortByUpdated = (arr: ProjectListItem[]) =>
        [...arr].sort((a, b) => {
          const ta = a.updatedAt ? dayjs(a.updatedAt).valueOf() : 0;
          const tb = b.updatedAt ? dayjs(b.updatedAt).valueOf() : 0;
          return tb - ta;
        });

      setProjects(sortByUpdated(activeList));
      setArchived(sortByUpdated(archivedList));
      setMonthSummary(summary);
      setYearSummary(ySummary);
    } finally {
      setLoading(false);
    }
  }, [mes, ano]);

  // Recarrega sempre que o ecrã fica em foco (ex.: voltar depois de apagar ou
  // editar projetos) — senão os totais do mês/ano ficavam em cache antiga.
  // E quando a sincronização traz dados com ele aberto (versaoDados).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, versaoDados])
  );

  // Limites de ano do seletor: do ano mais antigo com dados até 2050
  // (projetos podem ser planeados com muita antecedência)
  const yearBounds = useMemo(() => {
    const nowY = new Date().getFullYear();
    const dataYears = [...projects, ...archived]
      .map((p) => Number((p.mes || "").split("/")[1]))
      .filter((y) => !!y);
    return {
      minY: Math.min(nowY, ...(dataYears.length ? dataYears : [nowY])),
      maxY: 2050,
    };
  }, [projects, archived]);

  const monthKey = toMMYYYY(mes, ano);

  const recentItems = useMemo(() => {
    const map = (arr: ProjectListItem[], status: "active" | "archived") =>
      arr
        .filter((p) => (p.mes || "") === monthKey)
        .map((p) => ({ ...p, status }));

    const merged: RecentItem[] = [
      ...map(projects, "active"),
      ...map(archived, "archived"),
    ];

    merged.sort((a, b) => {
      const ta = a.updatedAt ? dayjs(a.updatedAt).valueOf() : 0;
      const tb = b.updatedAt ? dayjs(b.updatedAt).valueOf() : 0;
      return tb - ta;
    });

    return merged.slice(0, 3);
  }, [projects, archived, monthKey]);

  const stats = useMemo(() => {
  const totalProjetosMes = projects.filter((p) => (p.mes || "") === monthKey).length;
  const totalArquivados = archived.length;

  const dias = monthSummary?.totalDiasTrabalho ?? 0;
  const horas = monthSummary?.totalHoras ?? 0;

  return {
    totalProjetosMes,
    totalAtualizadosMes: monthSummary?.totalProjects ?? totalProjetosMes,
    totalArquivados,
    horasMes: horas,
    diasTrabalhoMes: dias,
    valorBrutoMes: monthSummary?.totalValorBruto ?? 0,
    valorLiquidoMes: monthSummary?.totalValorFinal ?? 0,
    // LÍQUIDO, como a página inicial e como o "Pago" ao lado (antes mostrava o
    // bruto: 3.631 € aqui contra 2.868 € na página inicial, o mesmo "A receber").
    receberMes: monthSummary?.totalReceberLiquido ?? 0,
    pagoMes: monthSummary?.totalPago ?? 0,
    irsMes: monthSummary?.totalIRS ?? 0,
    ivaMes: monthSummary?.totalIVA ?? 0,
    horasExtraMes: monthSummary?.totalHorasExtra ?? 0,
    mediaHorasDia: dias > 0 ? horas / dias : 0,
    anoLabel: ano,
    horasAno: yearSummary?.totalHoras ?? 0,
    diasTrabalhoAno: yearSummary?.totalDiasTrabalho ?? 0,
    mediaHorasDiaAno:
      (yearSummary?.totalDiasTrabalho ?? 0) > 0
        ? (yearSummary!.totalHoras ?? 0) / yearSummary!.totalDiasTrabalho
        : 0,
    valorBrutoAno: yearSummary?.totalValorBruto ?? 0,
    valorLiquidoAno: yearSummary?.totalValorFinal ?? 0,
    receberAno: yearSummary?.totalReceberLiquido ?? 0,
    pagoAno: yearSummary?.totalPago ?? 0,
    irsAno: yearSummary?.totalIRS ?? 0,
    ivaAno: yearSummary?.totalIVA ?? 0,
    horasExtraAno: yearSummary?.totalHorasExtra ?? 0,
  };
}, [projects, archived, monthSummary, yearSummary, ano, monthKey]);


  function openProject(id: string) {
    router.push(`/projects/${id}`);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      {/* HEADER (igual a Projects/Archived) */}
      <View style={s.header}>
        {!isWide && (
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <Text style={s.backLink} numberOfLines={1}>
              ‹ {t("back", { defaultValue: "Voltar" })}
            </Text>
          </Pressable>
        )}

        <Text style={[s.headerTitle, { flexShrink: 1, textAlign: "center" }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {t("dashboard_title", { defaultValue: "Dashboard" })}
        </Text>

        {/* Olho do modo privacidade no lugar do espaçador (que só servia para
            centrar o título); na web larga fica à direita do título. */}
        <View style={[s.headerSide, !isWide && { width: 84 }]}>
          <PrivacyToggle color={COLORS.text} style={{ marginVertical: -10, marginRight: -10 }} />
        </View>
      </View>

      {/* Vista: Mês | Ano — mesmas pílulas das pastas da lista de projetos */}
      <View style={s.viewRow}>
        {([
          { key: "mes", label: t("month", { defaultValue: "Mês" }) },
          { key: "ano", label: t("year", { defaultValue: "Ano" }) },
        ] as const).map((v) => {
          const on = vista === v.key;
          return (
            <Pressable
              key={v.key}
              onPress={() => setVista(v.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={({ pressed }) => [s.viewTab, on && s.viewTabOn, pressed && { opacity: 0.85 }]}
            >
              <Text style={[s.viewTabText, on && s.viewTabTextOn]} numberOfLines={1}>
                {v.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* MÊS (ou ANO) com setas de navegação. Na vista do ano as setas andam de
          ano em ano e o rótulo do meio não abre o seletor: ele escolhe um MÊS
          (grelha de 12, "Selecionar mês") e tirava a pessoa da vista do ano —
          quem tocava em "2026" para ver 2025 acabava em "Janeiro 2025". Para
          descer a um mês há a pílula "Mês". */}
      <View style={s.monthNav}>
        <Pressable
          hitSlop={12}
          onPress={() => {
            if (vista === "ano") setAno(ano - 1);
            else if (mes === 1) { setMes(12); setAno(ano - 1); }
            else setMes(mes - 1);
          }}
          style={({ pressed }) => [s.navArrow, pressed && { opacity: 0.5 }]}
        >
          <Text style={s.navArrowText}>‹</Text>
        </Pressable>

        {vista === "ano" ? (
          // Mesma altura das duas linhas do mês, para a grelha não saltar ao
          // trocar de vista; a segunda linha diz o que se está a ver.
          <View style={s.monthCenter}>
            <Text style={s.monthLabel}>{String(ano)}</Text>
            <Text style={s.monthHint}>{t("dash_year_section", { defaultValue: "Acumulado do ano" })}</Text>
          </View>
        ) : (
          <Pressable onPress={() => setPickerVisible(true)} style={s.monthCenter}>
            <Text style={s.monthLabel}>{labelMes}</Text>
            <Text style={s.monthHint}>{t("tap_to_select_month", { defaultValue: "Toque para selecionar o mês" })}</Text>
          </Pressable>
        )}

        <Pressable
          hitSlop={12}
          onPress={() => {
            if (vista === "ano") setAno(ano + 1);
            else if (mes === 12) { setMes(1); setAno(ano + 1); }
            else setMes(mes + 1);
          }}
          style={({ pressed }) => [s.navArrow, pressed && { opacity: 0.5 }]}
        >
          <Text style={s.navArrowText}>›</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={{ paddingTop: 6, paddingBottom: 10 }}>
            <ActivityIndicator />
          </View>
        ) : null}

        {vista === "mes" ? (
          <>
            {/* STATS GRID */}
            <View style={s.statsGrid}>
              <StatCard
                s={s}
                value={formatNumberPT(stats.totalProjetosMes, 0)}
                label={t("dash_projects_month", { defaultValue: "Projetos (mês)" })}
              />
              <StatCard
                s={s}
                value={formatNumberPT(stats.totalArquivados, 0)}
                label={t("dash_archived_total", { defaultValue: "Pagos (total)" })}
              />
              <StatCard
                s={s}
                value={formatNumberPT(stats.horasMes, 1)}
                label={t("dash_hours_month", { defaultValue: "Horas (mês)" })}
              />
              <StatCard
                s={s}
                value={formatNumberPT(stats.diasTrabalhoMes, 0)}
                label={t("dash_workdays_month", { defaultValue: "Dias trabalho (mês)" })}
              />
              <StatCard
                s={s}
                value={formatMoneyPT(stats.valorBrutoMes)}
                label={t("dash_gross_month", { defaultValue: "Valor bruto (mês)" })}
                isMoney
              />
              <StatCard
                s={s}
                value={formatMoneyPT(stats.valorLiquidoMes)}
                label={t("dash_net_month", { defaultValue: "Valor líquido (mês)" })}
                isMoney
              />
              <StatCard
                s={s}
                value={formatMoneyPT(stats.receberMes)}
                label={t("dash_receive_month", { defaultValue: "A Receber (mês)" })}
                isMoney
              />
              <StatCard
                s={s}
                value={formatMoneyPT(stats.pagoMes)}
                label={t("dash_paid_month", { defaultValue: "Pago (mês)" })}
                isMoney
              />
              <StatCard
                s={s}
                value={formatMoneyPT(stats.irsMes)}
                label={t("dash_irs_month", { defaultValue: "{{tax}} retido (mês)", tax: taxLabels.incomeTax })}
                isMoney
              />
              <StatCard
                s={s}
                value={formatMoneyPT(stats.ivaMes)}
                label={t("dash_iva_month", { defaultValue: "{{tax}} (mês)", tax: taxLabels.vat })}
                isMoney
              />
              <StatCard
                s={s}
                value={formatNumberPT(stats.horasExtraMes, 1)}
                label={t("dash_overtime_month", { defaultValue: "Horas extra (mês)" })}
              />
              <StatCard
                s={s}
                value={formatNumberPT(stats.mediaHorasDia, 1)}
                label={t("dash_avg_hours_day", { defaultValue: "Média horas/dia" })}
              />
            </View>

            {/* ACUMULADO DO ANO */}
            <Text style={s.sectionTitle}>
              {t("dash_year_section", { defaultValue: "Acumulado do ano" })} {stats.anoLabel}
            </Text>
            <View style={s.statsGrid}>
              <StatCard
                s={s}
                value={formatNumberPT(stats.horasAno, 1)}
                label={t("dash_hours_year", { defaultValue: "Horas (ano)" })}
              />
              <StatCard
                s={s}
                value={formatMoneyPT(stats.valorBrutoAno)}
                label={t("dash_gross_year", { defaultValue: "Valor bruto (ano)" })}
                isMoney
              />
              <StatCard
                s={s}
                value={formatMoneyPT(stats.valorLiquidoAno)}
                label={t("dash_net_year", { defaultValue: "Valor líquido (ano)" })}
                isMoney
              />
              <StatCard
                s={s}
                value={formatMoneyPT(stats.receberAno)}
                label={t("dash_receive_year", { defaultValue: "A Receber (ano)" })}
                isMoney
              />
              <StatCard
                s={s}
                value={formatMoneyPT(stats.pagoAno)}
                label={t("dash_paid_year", { defaultValue: "Pago (ano)" })}
                isMoney
              />
            </View>

            {/* RECENTES */}
            <Text style={s.sectionTitle}>
              {t("dash_recent_month", { defaultValue: "Recentes no mês" })}
            </Text>

            {recentItems.length === 0 ? (
              <Text style={s.emptyText}>
                {t("dash_no_recent", { defaultValue: "Sem projetos recentes neste mês." })}
              </Text>
            ) : (
              <View style={{ gap: 10 }}>
                {recentItems.map((p) => {
                  const updated =
                    p.updatedAt && dayjs(p.updatedAt).isValid()
                      ? dayjs(p.updatedAt).format("DD/MM/YYYY HH:mm")
                      : "--/--/---- --:--";

                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => openProject(p.id)}
                      style={({ pressed, hovered }: any) => [
                        pressed && { opacity: 0.92 },
                        Platform.OS === "web" && hovered && { opacity: 0.88 },
                      ]}
                    >
                      <View style={[s.recentCard, p.status === "archived" && s.recentCardPaid]}>
                        <Text style={s.recentTitle} numberOfLines={2}>
                          {nomeParaMostrar(p as any, i18n.language, (k, o) => String(t(k, o as any)))}
                        </Text>
                        <Text style={s.recentSub} numberOfLines={1}>
                          {(p.cliente || "—") + " · " + (p.mes || "--/----")}
                        </Text>

                        {/* Mesmo formato da lista de projetos: estado (a receber /
                            ✓ pago em verde) + valor do trabalho na mesma linha */}
                        <View style={s.recentStatusRow}>
                          <View style={[s.payBtn, p.status === "archived" && s.payBtnOn]}>
                            <Text style={[s.payBtnText, p.status === "archived" && s.payBtnTextOn]}>
                              {p.status === "archived"
                                ? "✓ " + t("paid", { defaultValue: "Pago" })
                                : t("to_receive", { defaultValue: "A Receber" })}
                            </Text>
                          </View>
                          <Text style={s.recentValue} numberOfLines={1} accessibilityLabel={hiddenA11y}>
                            {formatMoneyPT(valores[p.id] ?? 0)}
                          </Text>
                        </View>

                        <Text style={[s.recentSub, { marginTop: 8 }]} numberOfLines={1}>
                          {t("updated_at", { defaultValue: "Atualizado:" })}{" "}
                          <Text style={s.recentSubStrong}>{updated}</Text>
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        ) : (
          // ANO INTEIRO: o mesmo resumo que já vinha em "Acumulado do ano",
          // agora com a sua vista e com os dias de trabalho e a média — os
          // números que o mês mostra e que o ano já calculava. Mesma ordem dos
          // pares da grelha do mês (horas/dias, bruto/líquido, receber/pago,
          // impostos, horas extra/média): 10 cartões, 5 linhas cheias.
          // O imposto retido e o IVA do ano servem de referência para conferir
          // com as faturas do ano; os nomes seguem a REGIÃO FISCAL, como no mês.
          <View style={s.statsGrid}>
            <StatCard
              s={s}
              value={formatNumberPT(stats.horasAno, 1)}
              label={t("dash_hours_year", { defaultValue: "Horas (ano)" })}
            />
            <StatCard
              s={s}
              value={formatNumberPT(stats.diasTrabalhoAno, 0)}
              label={t("dash_workdays_year", { defaultValue: "Dias trabalho (ano)" })}
            />
            <StatCard
              s={s}
              value={formatMoneyPT(stats.valorBrutoAno)}
              label={t("dash_gross_year", { defaultValue: "Valor bruto (ano)" })}
              isMoney
            />
            <StatCard
              s={s}
              value={formatMoneyPT(stats.valorLiquidoAno)}
              label={t("dash_net_year", { defaultValue: "Valor líquido (ano)" })}
              isMoney
            />
            <StatCard
              s={s}
              value={formatMoneyPT(stats.receberAno)}
              label={t("dash_receive_year", { defaultValue: "A Receber (ano)" })}
              isMoney
            />
            <StatCard
              s={s}
              value={formatMoneyPT(stats.pagoAno)}
              label={t("dash_paid_year", { defaultValue: "Pago (ano)" })}
              isMoney
            />
            <StatCard
              s={s}
              value={formatMoneyPT(stats.irsAno)}
              label={t("dash_irs_year", { defaultValue: "{{tax}} retido (ano)", tax: taxLabels.incomeTax })}
              isMoney
            />
            <StatCard
              s={s}
              value={formatMoneyPT(stats.ivaAno)}
              label={t("dash_iva_year", { defaultValue: "{{tax}} (ano)", tax: taxLabels.vat })}
              isMoney
            />
            <StatCard
              s={s}
              value={formatNumberPT(stats.horasExtraAno, 1)}
              label={t("dash_overtime_year", { defaultValue: "Horas extra (ano)" })}
            />
            <StatCard
              s={s}
              value={formatNumberPT(stats.mediaHorasDiaAno, 1)}
              label={t("dash_avg_hours_day", { defaultValue: "Média horas/dia" })}
            />
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Seletor de Mês + Ano */}
      <MonthYearPicker
        visible={pickerVisible}
        locale={locale}
        year={ano}
        month={mes}
        minYear={yearBounds.minY}
        maxYear={yearBounds.maxY}
        onClose={() => setPickerVisible(false)}
        // Só abre na vista do mês (na do ano o rótulo não é botão)
        onSelect={(m, y) => { setMes(m); setAno(y); setPickerVisible(false); }}
      />
    </SafeAreaView>
  );
}

function StatCard({
  s,
  value,
  label,
  isMoney,
}: {
  s: any;
  value: string;
  label: string;
  isMoney?: boolean;
}) {
  // Com o modo privacidade, o leitor de ecrã diz "Valor oculto" em vez de
  // soletrar os pontos da máscara.
  const { t } = useTranslation();
  const { hidden } = usePrivacy();
  const masked = !!isMoney && hidden;
  return (
    <View style={s.statCard}>
      <Text
        style={[s.statValue, isMoney && s.statValueMoney]}
        numberOfLines={1}
        accessibilityLabel={masked ? t("privacy_hidden_value", { defaultValue: "Valor oculto" }) : undefined}
      >
        {value}
      </Text>
      <Text style={s.statLabel} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

const createStyles = (COLORS: any, mode: "light" | "dark") =>
  StyleSheet.create({
    header: {
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 22,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    backLink: {
      color: COLORS.text, // ✅ neutro (igual aos projetos)
      fontSize: 15,
      fontWeight: "800",
      width: 84,
    },
    headerTitle: {
      color: COLORS.text,
      fontSize: 28,
      fontWeight: "900",
      letterSpacing: -0.2,
    },
    headerSide: { alignItems: "flex-end", justifyContent: "center" },

    // Vista Mês | Ano: as pílulas preenchidas das pastas da lista de projetos
    // (escolha principal do ecrã, não um recorte discreto). Mais altas do que
    // as pastas (11 em vez de 8 de padding, ~40 pt): são o controlo que faz
    // encontrar a vista do ano. Crescem para baixo — o topo fica onde estava,
    // logo abaixo da área de toque do olho do cabeçalho (sem hitSlop para
    // cima, que chocava com ela).
    viewRow: {
      flexDirection: "row",
      gap: 8,
      paddingHorizontal: 16,
      marginTop: -10,
      marginBottom: 4,
    },
    viewTab: {
      flex: 1,
      paddingVertical: 11,
      paddingHorizontal: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.card,
      alignItems: "center",
      ...(Platform.OS === "web" ? ({ cursor: "pointer", userSelect: "none" } as any) : {}),
    },
    viewTabOn: { backgroundColor: COLORS.text, borderColor: COLORS.text },
    viewTabText: { color: COLORS.text, fontWeight: "900", fontSize: 13 },
    viewTabTextOn: { color: COLORS.bg },

    monthNav: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 8,
      marginTop: 2,
      marginBottom: 10,
    },
    navArrow: { paddingHorizontal: 12, paddingVertical: 4 },
    navArrowText: { fontSize: 28, fontWeight: "900", color: COLORS.text, lineHeight: 32 },
    monthCenter: { alignItems: "center", flex: 1 },
    monthDisplay: { alignItems: "center", marginTop: 10, marginBottom: 6 },
    monthLabel: { fontSize: 18, fontWeight: "900", color: COLORS.text },
    monthHint: { marginTop: 2, color: COLORS.sub, fontSize: 12 },

    content: {
      paddingHorizontal: 16,
      paddingTop: 6,
      paddingBottom: 30,
    },

    statsGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    statCard: {
      width: "48%",
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 13,
      shadowColor: COLORS.shadow,
      shadowOpacity: mode === "dark" ? 0.28 : 0.12,
      shadowRadius: 6,
    },
    statValue: {
      fontSize: 22,
      fontWeight: "900",
      color: COLORS.text,
      letterSpacing: -0.3,
    },
    statValueMoney: {
      fontSize: 22,
    },
    statLabel: {
      marginTop: 6,
      fontSize: 13,
      color: COLORS.sub,
      fontWeight: "700",
    },

    sectionTitle: {
      marginTop: 18,
      marginBottom: 10,
      fontSize: 20,
      fontWeight: "900",
      color: COLORS.text,
    },
    emptyText: {
      color: COLORS.sub,
      fontSize: 14,
      marginBottom: 8,
    },

    recentCard: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 14,
      shadowColor: COLORS.shadow,
      shadowOpacity: mode === "dark" ? 0.28 : 0.12,
      shadowRadius: 6,
    },
    recentTitle: {
      fontSize: 18,
      fontWeight: "900",
      color: COLORS.text,
    },
    recentSub: {
      marginTop: 4,
      fontSize: 13,
      color: COLORS.sub,
    },
    recentSubStrong: { color: COLORS.text, fontWeight: "900" },

    // Cartão de projeto no Dashboard — mesmo formato da lista de Projetos
    recentCardPaid: { borderLeftWidth: 5, borderLeftColor: "#1a9c4e" },
    recentStatusRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 12,
      gap: 10,
    },
    recentValue: { color: COLORS.text, fontWeight: "900", fontSize: 17 },
    payBtn: {
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.card,
    },
    payBtnOn: { borderColor: "#1a9c4e", backgroundColor: "#e4f6ea" },
    payBtnText: { color: COLORS.sub, fontWeight: "900", fontSize: 12 },
    payBtnTextOn: { color: "#137a3a" },

    /* Modal (igual aos projetos) */
    modalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.4)",
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: 24,
    },
    modalCard: {
      width: "100%",
      maxWidth: 420,
      backgroundColor: COLORS.card,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    modalTitle: {
      fontSize: 16,
      fontWeight: "900",
      color: COLORS.text,
      marginBottom: 10,
      textAlign: "center",
    },

    monthOption: {
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderRadius: 10,
    },
    monthOptionSelected: {
      backgroundColor: COLORS.bg,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    monthOptionText: {
      fontSize: 15,
      color: COLORS.text,
      textTransform: "capitalize",
      textAlign: "center",
    },
    monthOptionTextSelected: {
      fontWeight: "900",
      color: COLORS.text,
    },

    modalCloseBtn: {
      marginTop: 10,
      alignSelf: "center",
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bg,
    },
    modalCloseText: {
      color: COLORS.text,
      fontWeight: "900",
      fontSize: 13,
    },
    overlayRoot: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 100,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: 24,
    },
    overlayBackdrop: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(0,0,0,0.35)",
    },
  });
