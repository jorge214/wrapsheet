// src/ui/PaginaInicial.tsx
//
// A porta do site para quem chega a wrapsheet-app.com pela primeira vez: técnico
// ou produtora. Só na web, em português e sem sessão (app/(tabs)/index.tsx);
// quem já usou o site neste browser vai direito ao login, e na app do iPhone e
// do Android nada disto aparece.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { completeOnboarding } from "../storage/appSettings";
import { useTheme } from "../theme/ThemeProvider";
import { LanguagePicker } from "./LanguagePicker";
import { useIsWide } from "./useBreakpoint";
import { WrapSheetLogo } from "./WrapSheetLogo";

type Porta = { icone: React.ComponentProps<typeof Ionicons>["name"]; titulo: string; texto: string; href: string };
const PORTAS: Porta[] = [
  { icone: "time-outline", titulo: "Sou técnico", texto: "Faço a minha folha de horas.", href: "/onboarding" },
  { icone: "business-outline", titulo: "Sou produtora", texto: "Recebo e aprovo as folhas da equipa.", href: "/produtoras" },
];

export function PaginaInicial() {
  const { COLORS } = useTheme();
  const largo = useIsWide();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <View style={{ alignItems: "flex-end", paddingHorizontal: 20, paddingTop: 8 }}>
        <LanguagePicker />
      </View>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 20, paddingBottom: 60 }}>
        <View style={{ width: "100%", maxWidth: 720, alignSelf: "center" }}>
          <View style={{ alignItems: "center", marginBottom: 28 }}>
            <WrapSheetLogo variant="lockup" size="lg" />
          </View>
          <Text role="heading" aria-level={1} style={{ color: COLORS.text, fontSize: largo ? 32 : 26, lineHeight: largo ? 39 : 32, fontWeight: "900", textAlign: "center", marginBottom: 24 }}>
            Folhas de horas para cinema e publicidade
          </Text>
          <View style={{ flexDirection: largo ? "row" : "column", gap: 14 }}>
            {PORTAS.map((p) => (
              <Pressable
                key={p.href}
                onPress={() => router.push(p.href as any)}
                accessibilityRole="link"
                accessibilityLabel={`${p.titulo}: ${p.texto}`}
                style={({ pressed, hovered }: any) => ({
                  flex: largo ? 1 : undefined, backgroundColor: COLORS.card, borderWidth: 1, borderColor: hovered ? COLORS.text : COLORS.border,
                  borderRadius: 18, padding: 22, gap: 8, opacity: pressed ? 0.8 : 1, cursor: "pointer",
                }) as any}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Ionicons name={p.icone} size={28} color={COLORS.text} />
                  <Ionicons name="arrow-forward" size={20} color={COLORS.sub} />
                </View>
                <Text style={{ color: COLORS.text, fontSize: 21, fontWeight: "900" }}>{p.titulo}</Text>
                <Text style={{ color: COLORS.sub, fontSize: 16, lineHeight: 23 }}>{p.texto}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            onPress={async () => { await completeOnboarding(); router.push("/auth/login"); }}
            accessibilityRole="link"
            style={{ alignSelf: "center", paddingVertical: 14, paddingHorizontal: 12, marginTop: 14 }}
          >
            <Text style={{ color: COLORS.sub, fontSize: 16 }}>
              Já tenho conta: <Text style={{ color: COLORS.text, fontWeight: "900" }}>Entrar</Text>
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
