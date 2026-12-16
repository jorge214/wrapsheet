// src/maquete/logos.tsx
//
// Os logótipos de uma produção (MAQUETE, só web): escolher até três imagens
// (produtora, agência, cliente/produto), ao criar ou mais tarde, e mostrá-las.
// As imagens ficam em memória (data URI), como o resto da maquete.
//
// Nada aqui toca em document ao carregar o módulo: só dentro de funções.
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Image, Platform, Text, View } from "react-native";

import { useTheme } from "../theme/ThemeProvider";
import { DONOS_LOGO, logosDaProducao, type DonoLogo, type Logos, type Producao } from "./dados";
import { Botao, LinkTexto } from "./ui";

const MAX_BYTES = 2_000_000;

function escolherImagem(aoEscolher: (dataUri: string) => void, aoFalhar: (msg: string) => void) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.onchange = () => {
    const f = input.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) return aoFalhar("Este ficheiro não é uma imagem.");
    if (f.size > MAX_BYTES) return aoFalhar("A imagem é grande demais (máximo 2 MB).");
    const r = new FileReader();
    r.onload = () => aoEscolher(String(r.result));
    r.onerror = () => aoFalhar("Não foi possível ler a imagem.");
    r.readAsDataURL(f);
  };
  input.click();
}

/** Os três espaços para logótipos. `mudar` recebe uma função, porque a leitura
 *  do ficheiro acaba mais tarde e não pode apagar outro logótipo entretanto posto. */
export function EscolherLogos({ logos, mudar }: { logos: Logos; mudar: (f: (antes: Logos) => Logos) => void }) {
  const { COLORS } = useTheme();
  const [erro, setErro] = useState<string | null>(null);
  const por = (dono: DonoLogo, uri?: string) =>
    mudar((antes) => {
      const novo = { ...antes };
      if (uri) novo[dono] = uri;
      else delete novo[dono];
      return novo;
    });
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {DONOS_LOGO.map(({ dono, rotulo }) => {
          const uri = logos[dono];
          return (
            <View key={dono} style={{ flexGrow: 1, flexBasis: 140, alignItems: "center", gap: 8, borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, padding: 12 }}>
              <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "800" }}>{rotulo}</Text>
              {uri ? (
                <Image source={{ uri }} accessibilityLabel={`Logótipo: ${rotulo}`} style={{ width: 120, height: 48 }} resizeMode="contain" />
              ) : (
                <View style={{ width: 120, height: 48, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.sub, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name="image-outline" size={20} color={COLORS.sub} />
                </View>
              )}
              <View style={{ alignSelf: "center" }}>
                <Botao
                  titulo={uri ? "Trocar" : "Escolher"}
                  tipo="contorno"
                  pequeno
                  onPress={() => {
                    setErro(null);
                    escolherImagem((u) => por(dono, u), setErro);
                  }}
                />
              </View>
              {uri && (
                <View style={{ alignSelf: "center" }}>
                  <LinkTexto texto="Tirar" cor={COLORS.sub} onPress={() => por(dono)} />
                </View>
              )}
            </View>
          );
        })}
      </View>
      <Text style={{ color: erro ? COLORS.danger : COLORS.sub, fontSize: 13, lineHeight: 18 }}>
        {erro ?? "Vão no cimo da folha da frente. Sem nenhum, vai o nome da produção. Pode pôr ou trocar mais tarde."}
      </Text>
    </View>
  );
}

/** Os logótipos da produção, lado a lado. Nada se não houver nenhum. */
export function LogosProducao({ p, altura = 40 }: { p: Producao; altura?: number }) {
  const { COLORS } = useTheme();
  const lista = logosDaProducao(p);
  if (!lista.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
      {lista.map(({ dono, rotulo, uri }) => (
        <View key={dono} style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, backgroundColor: "#fff", paddingHorizontal: 8, paddingVertical: 5 }}>
          <Image source={{ uri }} accessibilityLabel={`Logótipo: ${rotulo}`} style={{ width: altura * 2.5, height: altura }} resizeMode="contain" />
        </View>
      ))}
    </View>
  );
}
