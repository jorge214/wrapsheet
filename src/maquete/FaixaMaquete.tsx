// src/maquete/FaixaMaquete.tsx
//
// A faixa fina no topo de todos os ecrãs da maquete: diz que os dados são
// inventados e faz de menu (a maquete não tem a barra lateral da app).
import { router } from "expo-router";
import React from "react";
import { Pressable, Text, View } from "react-native";

import { estiloToque } from "../producao/ui/pecas";

const LINKS = [
  { texto: "Produtora", href: "/maquete/producoes" },
  { texto: "Técnico", href: "/maquete/tecnico" },
  { texto: "Início da maquete", href: "/maquete" },
];

export function FaixaMaquete() {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 16, rowGap: 4, backgroundColor: "#1C1C1E", paddingHorizontal: 16, paddingVertical: 8 }}>
      <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800", letterSpacing: 0.3 }}>MAQUETE · dados inventados · nada é gravado</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 4 }}>
        {LINKS.map((l) => (
          <Pressable key={l.href} onPress={() => router.replace(l.href as any)} style={estiloToque()} accessibilityRole="link" hitSlop={6}>
            <Text style={{ color: "#fff", fontSize: 13, fontWeight: "700", textDecorationLine: "underline" }}>{l.texto}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
