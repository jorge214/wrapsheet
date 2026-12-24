import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, usePathname } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type AlertButton,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../src/auth/AuthContext";
import { getMaxProfiles } from "../../src/lib/entitlements";
import { getActiveEntitlement } from "../../src/lib/purchases";
import {
  deleteAccountNote,
  playManageUrl,
  showsTeamPlan,
  storeAware,
  type RcEntitlement,
} from "../../src/lib/storeRules";
import { supabase } from "../../src/lib/supabase";
import { eDaProdutora } from "../../src/producao/areaRegras";
import { repoSupabase } from "../../src/producao/repoSupabase";
import { clearLocalUserData, forgetLastUser } from "../../src/storage/clearLocal";
import { useTheme } from "../../src/theme/ThemeProvider";

export default function AccountScreen() {
  const { COLORS, mode } = useTheme();
  const { t, i18n } = useTranslation();
  const { user, signOut } = useAuth();
  // Este ecrã também abre dentro da área da produtora (app/produtoras/conta.tsx)
  const naProdutora = eDaProdutora(usePathname());
  const saida = (naProdutora ? "/produtoras" : "/auth/login") as any;

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const s = styles(COLORS, mode);

  // Android: o plano real (e a loja onde foi comprado) — para a secção
  // Subscrição e para o aviso ao apagar a conta. iOS e web ficam como estavam.
  const [maxProfiles, setMaxProfiles] = useState(1);
  const [ent, setEnt] = useState<RcEntitlement | null>(null);
  useFocusEffect(
    React.useCallback(() => {
      if (!storeAware(Platform.OS) || !user?.id) return;
      let alive = true;
      (async () => {
        const [max, e] = await Promise.all([getMaxProfiles(user as any), getActiveEntitlement()]);
        if (!alive) return;
        setMaxProfiles(max);
        setEnt(e);
      })();
      return () => {
        alive = false;
      };
    }, [user?.id])
  );
  const team = showsTeamPlan(Platform.OS, maxProfiles);

  async function handleChangePassword() {
    if (!newPassword || newPassword.length < 6) {
      setPasswordMsg({ text: t("auth_password_too_short"), ok: false });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ text: t("auth_password_mismatch"), ok: false });
      return;
    }
    setChangingPassword(true);
    setPasswordMsg(null);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setChangingPassword(false);
    if (error) {
      setPasswordMsg({ text: error.message, ok: false });
    } else {
      setPasswordMsg({ text: t("auth_password_changed"), ok: true });
      setNewPassword("");
      setConfirmPassword("");
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    // Limpa os dados locais ao terminar sessão — senão a conta seguinte a entrar
    // neste aparelho/browser herdava os projetos e perfis da anterior (chaves são
    // globais, não por utilizador) e o sync podia enviá-los para a cloud dela.
    // Tudo é sincronizado para a cloud a cada gravação, por isso não se perde
    // nada: na próxima sessão descarrega-se o que é da conta certa.
    await clearLocalUserData();
    await forgetLastUser();
    await signOut();
    router.replace(saida);
  }

  // Popup próprio (não o confirm() do browser): a app instalada do Chrome
  // bloqueia os diálogos nativos da web e o botão parecia não fazer nada.
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Quem é a única pessoa de uma produtora leva-a consigo, com as produções:
  // tem de o saber antes. Os outros não veem nada (nem se a rede falhar).
  const [avisoProdutora, setAvisoProdutora] = useState<string | null>(null);
  async function lerAvisoProdutora(): Promise<string | null> {
    const p = await Promise.race([
      repoSupabase.minhaProdutora().catch(() => null),
      new Promise<null>((res) => setTimeout(() => res(null), 4000)),
    ]);
    if (!p?.sozinha || !p.producoes) return null;
    return t("auth_delete_producer_note", {
      name: p.nome,
      n: p.producoes,
      defaultValue: "Apaga também a produtora {{name}} e todas as produções dela ({{n}}), com as folhas que a equipa enviou.",
    });
  }

  async function handleDeleteAccount() {
    const produtora = await lerAvisoProdutora();
    if (Platform.OS === "web") {
      setAvisoProdutora(produtora);
      setDeleteError(null);
      setConfirmDeleteOpen(true);
      return;
    }
    // Android: apagar a conta não cancela a subscrição na loja (a Google
    // continuava a cobrar) — avisa e, com a Google Play, dá logo o caminho.
    const note = deleteAccountNote(Platform.OS, maxProfiles, ent);
    const extra =
      note === "google"
        ? t("auth_delete_sub_note_play", {
            defaultValue:
              "Apagar a conta não cancela a subscrição do Google Play. Cancela-a primeiro na app Play Store, em Pagamentos e subscrições › Subscrições.",
          })
        : note === "elsewhere"
        ? t("auth_delete_sub_note", {
            defaultValue: "Apagar a conta não cancela a subscrição. Cancela-a primeiro onde a fizeste.",
          })
        : null;
    const buttons: AlertButton[] = [
      { text: t("cancel"), style: "cancel" },
      { text: t("delete"), style: "destructive", onPress: doDeleteAccount },
    ];
    if (note === "google") {
      buttons.unshift({
        text: t("plan_manage_cta", { defaultValue: "Gerir subscrição" }),
        onPress: () => {
          Linking.openURL(playManageUrl(ent?.productId)).catch(() => {});
        },
      });
    }
    Alert.alert(
      t("auth_delete_account"),
      [t("auth_delete_account_confirm"), produtora, extra].filter(Boolean).join("\n\n"),
      buttons
    );
  }

  async function doDeleteAccount() {
    setDeleting(true);
    // A língua atual da app segue no pedido — o email de confirmação da
    // eliminação sai nessa língua (binários antigos sem este campo caem
    // na língua guardada nos metadados da conta).
    const { error } = await supabase.rpc("delete_user", { p_lang: i18n.language });
    setDeleting(false);
    if (error) {
      // Na web o Alert nativo não existe — o erro aparece no próprio popup
      setDeleteError(t("auth_delete_account_error"));
      Alert.alert(t("error"), t("auth_delete_account_error"));
      return;
    }
    setConfirmDeleteOpen(false);
    // A conta morreu — os dados locais também: senão ficavam no aparelho e
    // a próxima conta a entrar herdava-os (e o sync enviava-os para ela).
    await clearLocalUserData();
    await forgetLastUser();
    await signOut();
    router.replace(saida);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <View style={s.header}>
        <Pressable onPress={() => (naProdutora ? router.replace("/produtoras/definicoes" as any) : router.back())} hitSlop={10}>
          <Text style={s.backLink} numberOfLines={1}>‹ {t("back", { defaultValue: "Voltar" })}</Text>
        </Pressable>
        <Text style={[s.headerTitle, { flexShrink: 1, textAlign: "center" }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{t("account_title")}</Text>
        <View style={{ width: 84 }} />
      </View>

      <ScrollView contentContainerStyle={s.scroll}>

        {/* Email */}
        <View style={s.section}>
          <Text style={s.sectionLabel}>{t("account_section_email")}</Text>
          <View style={s.row}>
            <Ionicons name="mail-outline" size={20} color={COLORS.sub} style={{ marginRight: 10 }} />
            <Text style={s.emailText}>{user?.email ?? "—"}</Text>
          </View>
        </View>

        {/* Subscrição (a dos perfis: é do lado do técnico) */}
        {!naProdutora && <View style={s.section}>
          <Text style={s.sectionLabel}>{t("account_section_subscription")}</Text>
          <View style={s.row}>
            <Ionicons name="star-outline" size={20} color={COLORS.sub} style={{ marginRight: 10 }} />
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>
                {team ? t("plan_team_name", { defaultValue: "Equipa" }) : t("account_free_plan")}
              </Text>
              <Text style={s.rowSub}>
                {team
                  ? t("plan_team_active_desc", {
                      n: maxProfiles,
                      defaultValue: "Podes ter até {{n}} perfis nesta conta.",
                    })
                  : t("account_pro_soon")}
              </Text>
            </View>
            <Pressable
              onPress={() => router.push("/settings/plan")}
              style={({ pressed }) => [s.planBtn, pressed && { opacity: 0.8 }]}
            >
              <Text style={s.planBtnText}>{t("account_see_plans")}</Text>
            </Pressable>
          </View>
        </View>}

        {/* Alterar password */}
        <View style={s.section}>
          <Text style={s.sectionLabel}>{t("account_section_password")}</Text>
          <View style={s.inputWrap}>
            <Text style={s.inputLabel}>{t("auth_new_password")}</Text>
            <TextInput
              style={s.input}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder={t("auth_password_placeholder")}
              placeholderTextColor={COLORS.sub}
              secureTextEntry
              autoComplete="new-password"
            />
          </View>
          <View style={s.inputWrap}>
            <Text style={s.inputLabel}>{t("auth_confirm_new_password")}</Text>
            <TextInput
              style={s.input}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder={t("auth_password_confirm_placeholder")}
              placeholderTextColor={COLORS.sub}
              secureTextEntry
            />
          </View>
          {passwordMsg && (
            <Text style={[s.msg, { color: passwordMsg.ok ? COLORS.accent : COLORS.danger }]}>
              {passwordMsg.text}
            </Text>
          )}
          <Pressable
            style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }, changingPassword && { opacity: 0.6 }]}
            onPress={handleChangePassword}
            disabled={changingPassword}
          >
            {changingPassword
              ? <ActivityIndicator color="#fff" />
              : <Text style={s.btnText}>{t("auth_save_password")}</Text>
            }
          </Pressable>
        </View>

        {/* Sair */}
        <Pressable
          style={({ pressed }) => [s.outlineBtn, { borderColor: COLORS.border }, pressed && { opacity: 0.8 }]}
          onPress={handleSignOut}
          disabled={signingOut}
        >
          <Ionicons name="log-out-outline" size={20} color={COLORS.text} style={{ marginRight: 8 }} />
          <Text style={[s.outlineBtnText, { color: COLORS.text }]}>
            {signingOut ? t("auth_signing_out") : t("auth_sign_out")}
          </Text>
        </Pressable>

        {/* Zona de perigo */}
        <View style={[s.section, { borderColor: COLORS.danger + "40" }]}>
          <Text style={[s.sectionLabel, { color: COLORS.danger }]}>{t("account_section_danger")}</Text>
          <Pressable
            style={({ pressed }) => [s.dangerBtn, pressed && { opacity: 0.8 }]}
            onPress={handleDeleteAccount}
          >
            <Ionicons name="trash-outline" size={18} color={COLORS.danger} style={{ marginRight: 8 }} />
            <Text style={[s.dangerBtnText, { color: COLORS.danger }]}>{t("auth_delete_account")}</Text>
          </Pressable>
        </View>

      </ScrollView>

      {/* Confirmação de eliminação de conta (web) — popup próprio */}
      <Modal transparent animationType="fade" visible={confirmDeleteOpen} onRequestClose={() => setConfirmDeleteOpen(false)}>
        <Pressable style={s.modalBackdrop} onPress={() => !deleting && setConfirmDeleteOpen(false)}>
          <Pressable style={s.modalCard} onPress={() => {}}>
            <Text style={s.modalTitle}>{t("auth_delete_account")}</Text>
            <Text style={s.modalMsg}>{t("auth_delete_account_confirm")}</Text>
            {avisoProdutora && <Text style={s.modalError}>{avisoProdutora}</Text>}
            {deleteError && <Text style={s.modalError}>{deleteError}</Text>}
            <Pressable
              style={({ pressed }) => [s.modalDeleteBtn, pressed && { opacity: 0.85 }, deleting && { opacity: 0.6 }]}
              onPress={doDeleteAccount}
              disabled={deleting}
            >
              {deleting
                ? <ActivityIndicator color="#fff" />
                : <Text style={s.modalDeleteText}>{t("delete")}</Text>}
            </Pressable>
            <Pressable
              style={({ pressed }) => [s.modalCancelBtn, pressed && { opacity: 0.7 }]}
              onPress={() => setConfirmDeleteOpen(false)}
              disabled={deleting}
            >
              <Text style={s.modalCancelText}>{t("cancel")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = (COLORS: any, mode: "light" | "dark") =>
  StyleSheet.create({
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderColor: COLORS.border,
    },
    backLink: { color: COLORS.text, fontSize: 15, fontWeight: "800", width: 84, opacity: 0.9 },
    headerTitle: { fontSize: 22, fontWeight: "700", color: COLORS.text },
    scroll: { padding: 16, gap: 16, paddingBottom: 40 },

    section: {
      backgroundColor: COLORS.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: COLORS.border,
      padding: 16,
      gap: 12,
    },
    sectionLabel: { fontSize: 11, fontWeight: "700", color: COLORS.sub, letterSpacing: 0.8 },

    row: { flexDirection: "row", alignItems: "center" },
    emailText: { fontSize: 16, color: COLORS.text, flex: 1 },
    rowTitle: { fontSize: 15, fontWeight: "700", color: COLORS.text },
    rowSub: { fontSize: 13, color: COLORS.sub, marginTop: 2 },

    planBtn: {
      borderWidth: 1,
      borderColor: COLORS.accent,
      borderRadius: 999,
      paddingVertical: 6,
      paddingHorizontal: 12,
    },
    planBtnText: { color: COLORS.accent, fontWeight: "700", fontSize: 13 },

    inputWrap: { gap: 6 },
    inputLabel: { fontSize: 12, fontWeight: "700", color: COLORS.sub },
    input: {
      backgroundColor: mode === "dark" ? COLORS.bg : "#E8EBF0",
      borderRadius: 12,
      borderWidth: 1,
      borderColor: COLORS.border,
      paddingHorizontal: 12,
      paddingVertical: 12,
      fontSize: 16,
      color: COLORS.text,
    },
    msg: { fontSize: 13, fontWeight: "600" },
    btn: {
      backgroundColor: COLORS.accent,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: "center",
    },
    btnText: { color: "#fff", fontWeight: "900", fontSize: 15 },

    outlineBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderRadius: 12,
      paddingVertical: 14,
      backgroundColor: "transparent",
    },
    outlineBtnText: { fontWeight: "700", fontSize: 15 },

    dangerBtn: { flexDirection: "row", alignItems: "center" },
    dangerBtnText: { fontWeight: "700", fontSize: 15 },

    modalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: 24,
    },
    modalCard: {
      width: "100%",
      maxWidth: 420,
      backgroundColor: COLORS.card,
      borderRadius: 18,
      padding: 20,
      borderWidth: 1,
      borderColor: COLORS.border,
    },
    modalTitle: { fontSize: 17, fontWeight: "900", color: COLORS.text, textAlign: "center", marginBottom: 8 },
    modalMsg: { fontSize: 14, color: COLORS.sub, textAlign: "center", marginBottom: 16, lineHeight: 20 },
    modalError: { fontSize: 13, color: COLORS.danger, textAlign: "center", marginBottom: 12, fontWeight: "700" },
    modalDeleteBtn: {
      backgroundColor: COLORS.danger,
      borderRadius: 999,
      paddingVertical: 13,
      alignItems: "center",
    },
    modalDeleteText: { color: "#fff", fontWeight: "900", fontSize: 15 },
    modalCancelBtn: { alignItems: "center", paddingVertical: 12, marginTop: 4 },
    modalCancelText: { color: COLORS.sub, fontWeight: "800", fontSize: 13 },
  });
