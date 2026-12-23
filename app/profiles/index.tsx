// app/profiles/index.tsx
import { router, useFocusEffect } from "expo-router";
import { useIsWide } from "../../src/ui/useBreakpoint";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  Profile,
  createProfile,
  deleteProfile,
  getActiveProfileId,
  listProfiles,
  setActiveProfileId,
} from "../../src/storage/profile";
import {
  backfillProfileIds,
  listArchivedProjects,
  listProjects,
} from "../../src/storage/projects";
import { useAuth } from "../../src/auth/AuthContext";
import { getMaxProfiles, HARD_MAX_PROFILES, waitForServerEntitlement } from "../../src/lib/entitlements";
import { getActiveEntitlement } from "../../src/lib/purchases";
import { rejectedProfileNotice, storeAware } from "../../src/lib/storeRules";
import { consumeProfileRejected, deleteProfileFromCloud } from "../../src/sync/syncService";
import { useSync } from "../../src/sync/SyncProvider";
import { useTheme } from "../../src/theme/ThemeProvider";

// Android: o aviso de perfil recusado a quem JÁ pagou mostra-se uma vez por
// sessão — o servidor volta a recusar a cada sincronização até a linha chegar
// (ou nunca, numa compra de teste), e repetir o aviso era um ciclo de erros.
let paidNoticeShown = false;

export default function ProfilesListScreen() {
  const { COLORS, mode } = useTheme();
  const { t } = useTranslation();
  const isWide = useIsWide();
  const s = useMemo(() => createStyles(COLORS, mode), [COLORS, mode]);

  const { user } = useAuth();
  const [items, setItems] = useState<Profile[]>([]);
  const [activeId, setActiveId] = useState("");
  // Relance por perfil: nº de folhas do mês corrente e quantas por fechar
  const [glance, setGlance] = useState<Record<string, { total: number; open: number }>>({});

  // modal opções
  const [optsId, setOptsId] = useState<string | null>(null);
  const selected = useMemo(
    () => items.find((x) => x.id === optsId) || null,
    [items, optsId]
  );

  async function refresh() {
    // Carimba legados primeiro para as contagens por perfil serem exatas
    await backfillProfileIds().catch(() => {});
    const [list, active, projs, arch] = await Promise.all([
      listProfiles(),
      getActiveProfileId(),
      listProjects(),
      listArchivedProjects(),
    ]);
    list.sort((a, b) => Number(b.id) - Number(a.id));
    setItems(list);
    setActiveId(active);

    // Folhas do mês corrente por perfil: total + por fechar (não pagas)
    const now = new Date();
    const monthKey = `${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
    const map: Record<string, { total: number; open: number }> = {};
    for (const it of [...projs, ...arch]) {
      if (it.mes !== monthKey || !it.profileId) continue;
      const g = map[it.profileId] ?? (map[it.profileId] = { total: 0, open: 0 });
      g.total++;
      if (!it.pago) g.open++;
    }
    setGlance(map);

    // O servidor recusou algum perfil (acima do plano)? Sem isto, o perfil
    // ficava a funcionar só neste aparelho e o utilizador não percebia porquê.
    if (consumeProfileRejected()) {
      // Já pagou (RevenueCat ativo no aparelho) e a BD ainda não confirmou?
      // Então não se manda subscrever outra vez (ver storeRules.ts).
      const ent = storeAware(Platform.OS) ? await getActiveEntitlement() : null;
      const kind = rejectedProfileNotice(Platform.OS, ent);
      if (kind === "subscribe" || !paidNoticeShown) {
        if (kind !== "subscribe") paidNoticeShown = true;
        const title = t("profile_not_synced_title", { defaultValue: "Perfil não sincronizado" });
        const msg =
          kind === "sandbox"
            ? t("profile_not_synced_sandbox_msg", {
                defaultValue:
                  "Com uma compra de teste, os perfis extra ficam só neste dispositivo e não sobem para a tua conta.",
              })
            : kind === "pending_server"
            ? t("profile_not_synced_pending_msg", {
                defaultValue:
                  "Este perfil está, para já, só neste dispositivo: a confirmação da tua subscrição ainda não chegou à conta. Sobe sozinho assim que chegar.",
              })
            : t("profile_not_synced_msg", {
                defaultValue:
                  "Um perfil ficou só neste dispositivo porque o teu plano não o permite. Subscreve para o guardar na tua conta e o veres nos outros dispositivos.",
              });
        if (Platform.OS === "web") (window as any).alert(`${title}\n${msg}`);
        else Alert.alert(title, msg);
      }
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  // Regresso do pagamento na web (?checkout=success): o Stripe já cobrou, mas o
  // direito só existe quando o webhook escrever em `entitlements` — e é isso que
  // o servidor verifica ao criar perfis. Esperamos por ele antes de recarregar,
  // senão o utilizador acabava de pagar e continuava a ver o limite antigo.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("checkout") !== "success" || !user?.id) return;
    (async () => {
      await waitForServerEntitlement(user.id);
      await refresh();
      // Limpa o parâmetro para não repetir a espera em cada recarregamento
      // (mantendo o estado do router, que guarda aqui o id da entrada)
      window.history.replaceState(window.history.state, "", window.location.pathname);
    })();
  }, [user?.id]);

  const { versaoDados } = useSync();
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [versaoDados])
  );

  async function handleNew() {
    // Limite de perfis lido da BD (entitlements.max_profiles; fallback ao
    // app_metadata antigo; gratuito = 1) — ver src/lib/entitlements.ts.
    // Atingido o limite, abre o ecrã de desbloqueio. O limite só trava a
    // CRIAÇÃO de novos perfis, nunca a edição/uso dos existentes.
    const [max, existing] = await Promise.all([
      getMaxProfiles(user as any),
      listProfiles(),
    ]);
    if (existing.length >= max) {
      if (max >= HARD_MAX_PROFILES) {
        // Já tem o plano completo: não há upsell — é o teto do produto.
        const title = t("profile_hard_cap_title", { defaultValue: "Limite máximo" });
        const msg = t("profile_hard_cap_msg", {
          defaultValue: "Uma conta pode ter no máximo 10 perfis.",
        });
        if (Platform.OS === "web") (window as any).alert(`${title}\n${msg}`);
        else Alert.alert(title, msg);
        return;
      }
      router.push("/profiles/unlock");
      return;
    }
    const p = await createProfile();
    await setActiveProfileId(p.id);
    router.push(`/profiles/${p.id}?edit=1`);
  }

  async function handleDelete(id: string) {
    // Multi-perfil: perfil com folhas não se apaga (ficariam órfãs/invisíveis)
    const [projs, arch] = await Promise.all([listProjects(), listArchivedProjects()]);
    const nOwned = [...projs, ...arch].filter((i) => i.profileId === id).length;
    if (nOwned > 0) {
      const title = t("profile_has_sheets_title", { defaultValue: "Perfil com folhas" });
      const msg = t("profile_has_sheets_msg", {
        n: nOwned,
        defaultValue:
          "Este perfil tem {{n}} folha(s). Apaga-as ou duplica-as para outro perfil antes de apagares o perfil.",
      });
      if (Platform.OS === "web") (window as any).alert(`${title}\n${msg}`);
      else Alert.alert(title, msg);
      setOptsId(null);
      return;
    }

    if (Platform.OS === "web") {
      const ok = (window as any).confirm(
        `${t("profile_delete_title", { defaultValue: "Apagar perfil" })}\n${t("profile_delete_msg", { defaultValue: "Tens a certeza que queres apagar?" })}`
      );
      if (ok) {
        await deleteProfile(id);
        if (user) await deleteProfileFromCloud(user.id, id);
        setOptsId(null);
        await refresh();
      }
      return;
    }

    Alert.alert(
      t("profile_delete_title", { defaultValue: "Apagar perfil" }),
      t("profile_delete_msg", { defaultValue: "Tens a certeza que queres apagar?" }),
      [
        { text: t("cancel", { defaultValue: "Cancelar" }), style: "cancel" },
        {
          text: t("delete", { defaultValue: "Apagar" }),
          style: "destructive",
          onPress: async () => {
            await deleteProfile(id);
            if (user) await deleteProfileFromCloud(user.id, id);
            setOptsId(null);
            await refresh();
          },
        },
      ]
    );
  }

  async function handleSetActive(id: string) {
    await setActiveProfileId(id);
    setActiveId(id);
    setOptsId(null);
  }

  function handleEdit(id: string) {
    setOptsId(null);
    router.push(`/profiles/${id}`);
  }

  // "3 folhas este mês · 1 por fechar" / "… · tudo fechado ✓" / "Sem folhas este mês"
  function glanceText(g?: { total: number; open: number }): string {
    if (!g || g.total === 0)
      return t("profile_glance_none", { defaultValue: "Sem folhas este mês" });
    const total =
      g.total === 1
        ? t("profile_glance_one", { defaultValue: "1 folha este mês" })
        : t("profile_glance_many", { n: g.total, defaultValue: "{{n}} folhas este mês" });
    const state =
      g.open > 0
        ? t("profile_glance_open", { n: g.open, defaultValue: "{{n}} por fechar" })
        : t("profile_glance_done", { defaultValue: "tudo fechado ✓" });
    return `${total} · ${state}`;
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      {/* HEADER (igual aos Projetos) */}
      <View style={s.header}>
        {!isWide && (
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <Text style={s.backLink} numberOfLines={1}>
              ‹ {t("back", { defaultValue: "Voltar" })}
            </Text>
          </Pressable>
        )}

        <Text style={[s.headerTitle, { flexShrink: 1, textAlign: "center" }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {t("profiles_title", { defaultValue: "Perfis" })}
        </Text>

        <Pressable
          onPress={handleNew}
          hitSlop={8}
          style={({ pressed }) => [s.newBtn, pressed && { opacity: 0.85 }]}
        >
          <Text style={s.newBtnText}>
            {t("new", { defaultValue: "Novo" })}
          </Text>
        </Pressable>
      </View>

      <FlatList
        data={items}
        keyExtractor={(it) => it.id}
        contentContainerStyle={s.list}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => {
          const isActive = activeId === item.id;

          return (
            <Pressable
              onPress={() => handleEdit(item.id)}
              style={({ pressed }) => [pressed && { opacity: 0.93 }]}
            >
              <View style={s.card}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <View style={s.titleRow}>
                    <Text style={s.title}>{item.nome || t("no_name", { defaultValue: "Sem nome" })}</Text>

                    {isActive ? (
                      <View style={s.badgePill}>
                        <Text style={s.badgeText}>
                          {t("active", { defaultValue: "Ativo" })}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <Text style={s.sub}>{item.email || "—"}</Text>
                  <Text style={s.glance}>{glanceText(glance[item.id])}</Text>
                </View>

                {/* Troca rápida: ativar com 1 toque, sem abrir o menu */}
                {!isActive && (
                  <Pressable
                    onPress={() => handleSetActive(item.id)}
                    hitSlop={8}
                    style={({ pressed }) => [
                      s.activateBtn,
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text style={s.activateBtnText}>
                      {t("activate", { defaultValue: "Ativar" })}
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => setOptsId(item.id)}
                  hitSlop={10}
                  style={({ pressed }) => [
                    s.moreBtn,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text style={s.moreText}>…</Text>
                </Pressable>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={s.emptyBox}>
            <Text style={s.emptyText}>
              {t("profiles_empty", {
                defaultValue: "Ainda não tens perfis. Cria o primeiro.",
              })}
            </Text>
          </View>
        }
      />

      {/* MODAL OPÇÕES (igual ideia aos Projetos/Arquivados) */}
      <Modal transparent animationType="fade" visible={!!optsId}>
        <Pressable style={s.modalBackdrop} onPress={() => setOptsId(null)}>
          <Pressable style={s.modalCard} onPress={() => {}}>
            <Text style={s.modalTitle}>
              {selected?.nome ||
                t("profile", { defaultValue: "Perfil" })}
            </Text>

            <Pressable
              style={({ pressed }) => [s.optRow, pressed && { opacity: 0.85 }]}
              onPress={() => selected && handleEdit(selected.id)}
            >
              <Text style={s.optText}>
                {t("edit", { defaultValue: "Editar" })}
              </Text>
            </Pressable>

            {selected ? (
              activeId === selected.id ? (
                <View style={[s.optRow, { opacity: 0.55 }]}>
                  <Text style={s.optText}>
                    {t("active", { defaultValue: "Ativo" })}
                  </Text>
                </View>
              ) : (
                <Pressable
                  style={({ pressed }) => [
                    s.optRow,
                    pressed && { opacity: 0.85 },
                  ]}
                  onPress={() => handleSetActive(selected.id)}
                >
                  <Text style={s.optText}>
                    {t("activate", { defaultValue: "Ativar" })}
                  </Text>
                </Pressable>
              )
            ) : null}

            <Pressable
              style={({ pressed }) => [s.optRow, pressed && { opacity: 0.85 }]}
              onPress={() => selected && handleDelete(selected.id)}
            >
              <Text style={s.optTextDanger}>
                {t("delete", { defaultValue: "Apagar" })}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                s.closeBtn,
                pressed && { opacity: 0.85 },
              ]}
              onPress={() => setOptsId(null)}
            >
              <Text style={s.closeBtnText}>
                {t("close", { defaultValue: "Fechar" })}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (COLORS: any, mode: "light" | "dark") =>
  StyleSheet.create({
    header: {
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 20,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    backLink: {
      color: COLORS.text, // ✅ neutro (igual ideia aos Projetos)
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
    newBtn: {
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: "transparent",
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 999,
      minWidth: 70,
      alignItems: "center",
    },
    newBtnText: {
      color: COLORS.text,
      fontWeight: "900",
      fontSize: 14,
    },

    list: {
      paddingHorizontal: 16,
      paddingTop: 6,
      paddingBottom: 30,
      gap: 10,
    },

    card: {
      backgroundColor: COLORS.card,
      borderWidth: 1,
      borderColor: COLORS.border,
      borderRadius: 16,
      padding: 14,
      flexDirection: "row",
      alignItems: "center",
      shadowColor: COLORS.shadow,
      shadowOpacity: mode === "dark" ? 0.28 : 0.12,
      shadowRadius: 6,
    },

    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      flexWrap: "wrap",
    },
    title: {
      color: COLORS.text,
      fontSize: 18, // ✅ igual aos cards dos Projetos
      fontWeight: "900",
    },
    sub: {
      color: COLORS.sub,
      fontSize: 13,
      marginTop: 4,
    },
    glance: {
      color: COLORS.sub,
      fontSize: 12,
      marginTop: 6,
      fontWeight: "700",
      opacity: 0.9,
    },

    badgePill: {
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bg,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    badgeText: {
      color: COLORS.text,
      fontWeight: "900",
      fontSize: 12,
    },

    activateBtn: {
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bg,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 999,
      marginRight: 8,
    },
    activateBtnText: {
      color: COLORS.text,
      fontWeight: "900",
      fontSize: 13,
    },
    moreBtn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: COLORS.bg,
      alignItems: "center",
      justifyContent: "center",
    },
    moreText: {
      color: COLORS.text,
      fontSize: 22,
      fontWeight: "900",
      marginTop: -4,
    },

    emptyBox: {
      paddingTop: 20,
      alignItems: "center",
    },
    emptyText: {
      color: COLORS.sub,
      fontSize: 13,
      textAlign: "center",
    },

    // modal
    modalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.35)",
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
      textAlign: "center",
      marginBottom: 10,
    },
    optRow: {
      paddingVertical: 12,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      marginTop: 10,
      backgroundColor: COLORS.bg,
      alignItems: "center",
    },
    optText: {
      color: COLORS.text,
      fontWeight: "900",
      fontSize: 14,
    },
    optTextDanger: {
      color: COLORS.danger,
      fontWeight: "900",
      fontSize: 14,
    },
    closeBtn: {
      marginTop: 12,
      alignSelf: "center",
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: COLORS.border,
      backgroundColor: "transparent",
    },
    closeBtnText: {
      color: COLORS.text,
      fontWeight: "900",
      fontSize: 13,
    },
  });
