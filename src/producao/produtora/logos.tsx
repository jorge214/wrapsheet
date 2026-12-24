// src/producao/produtora/logos.tsx
//
// Os logótipos de uma produção (produtora, agência e cliente): escolher e mostrar.
// Vão no cimo da folha da frente.
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Image, Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useAcao } from "../contexto";
import { escolherLogo } from "../ficheiros";
import type { DonoLogo, Logos } from "../tipos";
import { Botao, LinkTexto } from "../ui/pecas";

const DONOS: { dono: DonoLogo; rotulo: string }[] = [
  { dono: "produtora", rotulo: "Produtora" },
  { dono: "agencia", rotulo: "Agência" },
  { dono: "cliente", rotulo: "Cliente" },
];

/** `mudar` recebe uma função: escolher o ficheiro demora, e não pode apagar
 *  outro logótipo posto entretanto. */
export function EscolherLogos({ logos, mudar, donos, nota }: {
  logos: Logos;
  mudar: (f: (antes: Logos) => Logos) => void;
  /** Só estes (por omissão, os três) */
  donos?: DonoLogo[];
  nota?: string;
}) {
  const { COLORS } = useTheme();
  const acao = useAcao();
  const por = (dono: DonoLogo, uri?: string) =>
    mudar((antes) => {
      const { [dono]: _fora, ...resto } = antes;
      return uri ? { ...resto, [dono]: uri } : resto;
    });
  const escolher = (dono: DonoLogo) =>
    acao.correr(async () => {
      const uri = await escolherLogo();
      if (uri) por(dono, uri);
    });
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {DONOS.filter((x) => !donos || donos.includes(x.dono)).map(({ dono, rotulo }) => {
          const uri = logos[dono];
          return (
            <View key={dono} style={{ flexGrow: 1, flexBasis: 140, alignItems: "center", gap: 8, borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, padding: 12 }}>
              <Text style={{ color: COLORS.sub, fontSize: 13, fontWeight: "800" }}>{rotulo}</Text>
              {uri ? (
                <Image source={{ uri }} accessibilityLabel={`Logótipo: ${rotulo}`} style={{ width: 120, height: 48 }} resizeMode="contain" />
              ) : (
                <View style={{ width: 120, height: 48, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.sub, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name="image-outline" size={20} color={COLORS.sub} />
                </View>
              )}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Botao titulo={uri ? "Trocar" : "Escolher"} tipo="contorno" pequeno onPress={() => escolher(dono)} />
                {!!uri && <View><LinkTexto texto="Tirar" cor={COLORS.sub} onPress={() => por(dono)} /></View>}
              </View>
            </View>
          );
        })}
      </View>
      <Text accessibilityRole={acao.erro ? "alert" : undefined} style={{ color: acao.erro ? COLORS.danger : COLORS.sub, fontSize: 13, lineHeight: 18 }}>
        {acao.erro ?? nota ?? "Vão no cimo da folha da frente. Sem nenhum, vai o nome da produção. Podes pô-los ou trocá-los mais tarde."}
      </Text>
    </View>
  );
}

/** Os logótipos, lado a lado. Nada, se não houver nenhum. */
export function LogosProducao({ logos, altura = 30 }: { logos?: Logos; altura?: number }) {
  const { COLORS } = useTheme();
  const com = DONOS.filter(({ dono }) => logos?.[dono]);
  if (!com.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {com.map(({ dono, rotulo }) => (
        <View key={dono} style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, backgroundColor: "#fff", paddingHorizontal: 8, paddingVertical: 4 }}>
          <Image source={{ uri: logos![dono]! }} accessibilityLabel={`Logótipo: ${rotulo}`} style={{ width: altura * 2.5, height: altura }} resizeMode="contain" />
        </View>
      ))}
    </View>
  );
}
