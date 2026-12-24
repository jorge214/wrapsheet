// src/producao/produtora/EcraDefinicoes.tsx
//
// As definições da área da produtora: a conta, passar para o lado do técnico e
// a ajuda. Os dados da empresa estão em "A minha produtora".
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Pressable, Text, View } from "react-native";

import { useAuth } from "../../auth/AuthContext";
import { useTheme } from "../../theme/ThemeProvider";
import { Cabecalho, Cartao, estiloToque, ir, Pagina, RotuloSecao } from "../ui/pecas";

function Entrada({ titulo, texto, onPress, primeira }: { titulo: string; texto?: string; onPress: () => void; primeira?: boolean }) {
  const { COLORS } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={estiloToque({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 12, paddingHorizontal: 16, borderTopWidth: primeira ? 0 : 1, borderTopColor: COLORS.border })}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: "800" }}>{titulo}</Text>
        {!!texto && <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20 }}>{texto}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={18} color={COLORS.sub} />
    </Pressable>
  );
}

export function EcraDefinicoes() {
  const { user } = useAuth();
  return (
    <Pagina maxWidth={640}>
      <Cabecalho titulo="Definições" />
      <Cartao style={{ padding: 0 }}>
        <Entrada primeira titulo="Conta" texto={`${user?.email ?? ""} · palavra-passe, terminar sessão, apagar a conta`} onPress={() => ir("/produtoras/conta")} />
      </Cartao>
      <RotuloSecao texto="Também trabalhas como técnico?" />
      <Cartao style={{ padding: 0 }}>
        <Entrada primeira titulo="Abrir a área do técnico" texto="Com esta mesma conta, para fazeres as tuas folhas de horas." onPress={() => router.replace("/projects")} />
      </Cartao>
      <RotuloSecao texto="Ajuda" />
      <Cartao style={{ padding: 0 }}>
        <Entrada primeira titulo="Suporte" onPress={() => window.open("/support", "_blank", "noopener")} />
        <Entrada titulo="Termos" onPress={() => window.open("/terms", "_blank", "noopener")} />
        <Entrada titulo="Política de Privacidade" onPress={() => window.open("/privacy", "_blank", "noopener")} />
        <Entrada titulo="Ver a maquete" texto="Uma produção com dados inventados." onPress={() => ir("/maquete/producoes")} />
      </Cartao>
    </Pagina>
  );
}
