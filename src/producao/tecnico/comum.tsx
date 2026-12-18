// src/producao/tecnico/comum.tsx
//
// Peças pequenas, partilhadas pelos ecrãs do técnico (convite, enviar,
// despesas, ficha, pronto a faturar), por cima das de ui/pecas.tsx.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useAcao, useProducao } from "../contexto";
import { ePortugues } from "../datas";
import { abrirQuando } from "../ficheiros";
import type { Documento } from "../tipos";
import { Aviso, Botao, COR, cursorWeb, type NomeIcone } from "../ui/pecas";

/** Um parâmetro do link (o router pode dar uma lista: aí não serve). */
export const lerParam = (v: unknown): string => (typeof v === "string" ? v : "");

/** 10.5 → "10,5" (em inglês, "10.5") */
export const numero = (n: number, lang: string) => (ePortugues(lang) ? String(n).replace(".", ",") : String(n));
/** 23 → "23 %" (em inglês, "23%") */
export const percentagem = (n: number, lang: string) => `${numero(n, lang)}${ePortugues(lang) ? " " : ""}%`;

/** Voltar a um ecrã que pode já estar aberto por baixo, sem abrir outro por
 *  cima (vindo de um link, não está lá nenhum: abre-o). */
export const regressar = (href: string) => router.dismissTo(href as any);

export function Texto({ children, forte, pequeno, cor }: { children: React.ReactNode; forte?: boolean; pequeno?: boolean; cor?: string }) {
  const { COLORS } = useTheme();
  return (
    <Text style={{ color: cor ?? (forte ? COLORS.text : COLORS.sub), fontSize: pequeno ? 13 : 15, lineHeight: pequeno ? 18 : 21, fontWeight: forte ? "800" : "400" }}>
      {children}
    </Text>
  );
}

/** Uma frase com um ícone à esquerda ou, em passos, um número. */
export function Ponto({ icone, n, texto }: { icone?: NomeIcone; n?: number; texto: string }) {
  const { COLORS } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
      {icone ? (
        <Ionicons name={icone} size={18} color={COLORS.text} style={{ marginTop: 1 }} />
      ) : (
        <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: COLORS.text, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: COLORS.text, fontSize: 12, fontWeight: "900" }}>{n}</Text>
        </View>
      )}
      <Text style={{ flex: 1, color: COLORS.text, fontSize: 14, lineHeight: 20 }}>{texto}</Text>
    </View>
  );
}

/** Uma opção com explicação (o perfil, o tipo da despesa). Dentro de um
 *  <View accessibilityRole="radiogroup">. */
export function OpcaoCartao({ titulo, texto, ativo, onPress }: { titulo: string; texto?: string; ativo: boolean; onPress: () => void }) {
  const { COLORS } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: ativo }}
      accessibilityLabel={texto ? `${titulo}. ${texto}` : titulo}
      style={({ pressed, hovered }: any) => [
        { flexDirection: "row", alignItems: "flex-start", gap: 12, borderRadius: 14, borderWidth: 1.5, borderColor: ativo ? COLORS.text : COLORS.border, backgroundColor: COLORS.card, padding: 14 },
        hovered && !ativo && Platform.OS === "web" ? { borderColor: COLORS.sub } : null,
        pressed ? { opacity: 0.7 } : null,
        cursorWeb,
      ]}
    >
      <Ionicons name={ativo ? "radio-button-on" : "radio-button-off"} size={20} color={ativo ? COLORS.text : COLORS.sub} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "900" }}>{titulo}</Text>
        {!!texto && <Text style={{ color: COLORS.sub, fontSize: 14, lineHeight: 20 }}>{texto}</Text>}
      </View>
    </Pressable>
  );
}


/** Uma chamada de atenção por baixo de um campo, que não trava nada. */
export function NotaCampo({ texto }: { texto: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start", marginTop: -6 }}>
      <Ionicons name="alert-circle-outline" size={16} color={COR.ambar} style={{ marginTop: 1 }} />
      <Text style={{ flex: 1, color: COR.ambar, fontSize: 13, lineHeight: 18, fontWeight: "700" }}>{texto}</Text>
    </View>
  );
}

/** Abre um documento já gravado (noutro separador, ou fora da app). */
export function VerDocumento({ documento, titulo }: { documento: Documento; titulo: string }) {
  const { repo } = useProducao();
  const a = useAcao();
  return (
    <View style={{ gap: 6, maxWidth: "100%" }}>
      <Botao titulo={titulo} icone="document-text-outline" tipo="contorno" pequeno ocupado={a.ocupado} onPress={() => a.correr(() => abrirQuando(repo.linkDocumento(documento)))} />
      {!!a.erro && <Aviso tom="erro" texto={a.erro} />}
    </View>
  );
}

/** "A produtora cancelou o teu convite…": com o nome da produção, ou sem ele se
 *  a produção foi apagada entretanto. */
export const fraseCancelada = (c: { producao?: string | null }, t: (k: string, v?: Record<string, string | number>) => string) =>
  c.producao ? t("faixa.cancelada", { producao: c.producao }) : t("faixa.cancelada_sem_nome");
