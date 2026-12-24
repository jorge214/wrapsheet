import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../src/auth/AuthContext";
import { useDepoisDeEntrar } from "../../src/auth/useDepoisDeEntrar";
import { applyLangFromUrl } from "../../src/i18n/i18n";
import { useTheme } from "../../src/theme/ThemeProvider";
import { LanguagePicker } from "../../src/ui/LanguagePicker";
import { WrapSheetLogo } from "../../src/ui/WrapSheetLogo";

export default function LoginScreen() {
  const { COLORS, mode } = useTheme();
  const { t, i18n } = useTranslation();
  // Vem da página das produtoras (só web): o registo a seguir é o de produtora
  const { area } = useLocalSearchParams();
  const produtora = Platform.OS === "web" && area === "produtora";
  const { signIn } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justConfirmed, setJustConfirmed] = useState(false);

  // Página de aterragem do email de confirmação: aplica a língua do registo
  // (?lang=) e mostra o aviso "email confirmado" (?confirmed=1)
  useEffect(() => {
    applyLangFromUrl();
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search);
      if (q.get("confirmed") === "1") setJustConfirmed(true);
    }
  }, []);

  useDepoisDeEntrar(produtora);

  async function handleLogin() {
    if (!email.trim() || !password) return;
    setLoading(true);
    setError(null);
    const err = await signIn(email.trim(), password);
    if (err) {
      setError(err);
      setLoading(false);
    }
  }

  const s = styles(COLORS, mode);

  return (
    <SafeAreaView style={s.root}>
      <View style={s.topBar}>
        <LanguagePicker />
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <View style={s.logoWrap}>
            <WrapSheetLogo variant="lockup" size="lg" />
          </View>

          <Text style={s.title}>{t("auth_login_title")}</Text>

          {justConfirmed && (
            <View style={{ backgroundColor: "#e4f6ea", borderColor: "#1a9c4e", borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 14 }}>
              <Text style={{ color: "#137a3a", fontWeight: "800", fontSize: 14 }}>
                ✓ {t("auth_email_confirmed", { defaultValue: "Email confirmado! Já podes iniciar sessão." })}
              </Text>
            </View>
          )}

          {error && <Text style={s.errorText}>{error}</Text>}

          <View style={s.card}>
            <Text style={s.label}>{t("email")}</Text>
            <TextInput
              style={s.input}
              value={email}
              onChangeText={setEmail}
              placeholder={t("email_placeholder")}
              placeholderTextColor={COLORS.sub}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
            />
            <Text style={s.label}>{t("auth_password")}</Text>
            <TextInput
              style={s.input}
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={COLORS.sub}
              secureTextEntry
              autoComplete="password"
            />
          </View>

          <Pressable
            style={({ pressed }) => [s.btn, pressed && { opacity: 0.85 }, loading && { opacity: 0.6 }]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>{t("auth_login_title")}</Text>}
          </Pressable>

          <Pressable onPress={() => router.push("/auth/forgot")} style={s.link}>
            <Text style={s.linkText}>{t("auth_forgot_link")}</Text>
          </Pressable>

          <View style={s.divider} />

          <Pressable onPress={() => router.push((produtora ? "/auth/register?area=produtora" : "/auth/register") as any)} style={s.link}>
            <Text style={s.linkText}>
              {t("auth_no_account")} <Text style={{ fontWeight: "900" }}>{t("auth_register_link")}</Text>
            </Text>
          </Pressable>

          {/* A área da produtora só existe no site e em português */}
          {Platform.OS === "web" && !produtora && i18n.language?.startsWith("pt") && (
            <Pressable onPress={() => router.push("/produtoras" as any)} style={s.link} accessibilityRole="link">
              <Text style={s.linkText}>És uma produtora? <Text style={{ fontWeight: "900" }}>Entra aqui</Text></Text>
            </Pressable>
          )}

          {/* Só no site: dentro da app do iPhone não se fala de outras plataformas (regra 2.3.10 da Apple) */}
          {Platform.OS === "web" && (
            <Text style={[s.linkText, { textAlign: "center", fontSize: 13, marginTop: 16 }]}>{t("web_available_on")}</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = (COLORS: any, mode: "light" | "dark") =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: COLORS.bg },
    topBar: { alignItems: "flex-end", paddingHorizontal: 20, paddingTop: 8 },
    scroll: { padding: 24, paddingTop: 16 },
    logoWrap: { alignItems: "center", marginBottom: 32 },
    title: { fontSize: 28, fontWeight: "900", color: COLORS.text, marginBottom: 20 },
    errorText: { color: COLORS.danger, fontSize: 14, marginBottom: 12, fontWeight: "600" },
    card: { backgroundColor: COLORS.card, borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, padding: 16, marginBottom: 16 },
    label: { color: COLORS.sub, fontSize: 12, fontWeight: "900", marginBottom: 6, marginTop: 10 },
    input: { backgroundColor: mode === "dark" ? COLORS.bg : "#E8EBF0", borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, color: COLORS.text },
    btn: { backgroundColor: COLORS.accent, borderRadius: 14, paddingVertical: 16, alignItems: "center", marginBottom: 12 },
    btnText: { color: "#fff", fontWeight: "900", fontSize: 16 },
    divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 16 },
    link: { alignItems: "center", paddingVertical: 8 },
    linkText: { color: COLORS.sub, fontSize: 14 },
  });
