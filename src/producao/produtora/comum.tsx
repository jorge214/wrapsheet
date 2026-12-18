// src/producao/produtora/comum.tsx
//
// Peças pequenas que só a área da produtora usa.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Pressable, Text, View, type StyleProp, type TextStyle } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useProducao } from "../contexto";
import { Botao, Cabecalho, Cartao, estiloToque, Pagina } from "../ui/pecas";

/** Um parâmetro do endereço: repetido ("?id=a&id=b") chega como lista, e não serve. */
export const umParam = (v: string | string[] | undefined): string => (typeof v === "string" ? v : "");

/** "1 folha" · "3 folhas" */
export const quantos = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Texto corrido. `fraco` = explicação, em segundo plano. */
export function P({ children, fraco, style }: { children: React.ReactNode; fraco?: boolean; style?: StyleProp<TextStyle> }) {
  const { COLORS } = useTheme();
  return <Text style={[{ color: fraco ? COLORS.sub : COLORS.text, fontSize: fraco ? 14 : 15, lineHeight: fraco ? 20 : 22 }, style]}>{children}</Text>;
}

/** Uma pessoa ou uma folha em que se toca: "Miguel Santos ›". */
export function Pilula({ texto, detalhe, onPress }: { texto: string; detalhe?: string; onPress: () => void }) {
  const { COLORS } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      style={estiloToque({ flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%", borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card, borderRadius: 999, paddingLeft: 12, paddingRight: 8, paddingVertical: 7 })}
    >
      <Text numberOfLines={1} style={{ color: COLORS.text, fontSize: 14, fontWeight: "800", flexShrink: 1 }}>
        {texto}
        {!!detalhe && <Text style={{ color: COLORS.sub, fontWeight: "600" }}> {detalhe}</Text>}
      </Text>
      <Ionicons name="chevron-forward" size={14} color={COLORS.sub} />
    </Pressable>
  );
}

/** A produção (ou a folha) do endereço não existe: diz-se, e há por onde voltar. */
export function NaoExiste({ titulo, texto, botao, para }: { titulo: string; texto: string; botao?: string; para?: string }) {
  const { rotas, maquete } = useProducao();
  return (
    <Cartao style={{ gap: 14 }}>
      <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: "900" }}>{titulo}</Text>
      <P>{texto}{maquete ? " Na maquete nada fica gravado: o que criaste desaparece quando a página recarrega." : ""}</P>
      <Botao titulo={botao ?? "Ver as produções"} onPress={() => router.replace((para ?? rotas.producoes) as any)} />
    </Cartao>
  );
}

/** A página inteira enquanto não há dados (a carregar, erro, não existe). */
export function PaginaSemDados({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const { rotas } = useProducao();
  return (
    <Pagina>
      <Cabecalho titulo={titulo} voltarPara={rotas.producoes} voltarTexto="Voltar" />
      <View>{children}</View>
    </Pagina>
  );
}

