// src/producao/ui/pecas.tsx
//
// As peças de ecrã da WrapSheet Produção: as mesmas na área da produtora (web),
// nos ecrãs do técnico (app e web) e na maquete. O aspeto é o da app —
// monocromático, botões cheios na cor do texto com raio 999, cartões de raio 16
// com borda, títulos 28/900, rótulos de secção 12/900 em maiúsculas. Verde =
// aprovada ou paga; âmbar = devolvida ou por resolver; o vermelho #c00000 só no
// selo "Publicidade".
//
// Os textos que as peças trazem com elas vêm de producao.*.json (useProducao):
// na área da produtora saem em português, no técnico na língua da app.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { fmtMoney } from "../../export/buildPdfHtml";
import { useTheme } from "../../theme/ThemeProvider";
import { useIsWide } from "../../ui/useBreakpoint";
import { useProducao, type Leitura } from "../contexto";
import { fmtData, lerData } from "../datas";
import { COPIA_DIRETA, copiar } from "../ficheiros";
import { desvioParcial, dizFaltam, type OrcadoReal, type TotaisFrente } from "../frente";
import { MAX_LUGARES } from "../procurar";
import type { EstadoLugar } from "../tipos";
import { marcaErro } from "./irAoErro";

export type NomeIcone = React.ComponentProps<typeof Ionicons>["name"];

// ─── Cores e utilitários ──────────────────────────────────────────────────────

export const COR = {
  verde: "#137a3a",
  verdeFundo: "#e4f6ea",
  ambar: "#8a5a00",
  ambarFundo: "#FFF4E0",
  ambarBorda: "#E8A33D",
  /** SÓ para o selo "Publicidade" */
  publicidade: "#c00000",
} as const;

/** Dinheiro como na folha ("1.234,56 €"); null/undefined → "—". */
export const dinheiro = (n: number | null | undefined) => (n == null ? "—" : fmtMoney(n));

/** Mão e sem seleção de texto nos toques, na web. */
export const cursorWeb: any = Platform.OS === "web" ? { cursor: "pointer", userSelect: "none" } : null;
const semContorno: any = Platform.OS === "web" ? { outlineStyle: "none" } : null;

/** Estilo de um Pressable: opacidade ao carregar, cursor na web. */
export const estiloToque = (extra?: StyleProp<ViewStyle>) => ({ pressed, hovered }: any) => [
  extra,
  hovered && Platform.OS === "web" ? { opacity: 0.85 } : null,
  pressed ? { opacity: 0.7 } : null,
  cursorWeb,
];

/** Navegar ("as any": as rotas tipadas do expo-router estão desatualizadas). */
export const ir = (href: string) => router.push(href as any);
/** Voltar; sem histórico (link aberto diretamente) vai para `para`. */
export const voltar = (para: string) => (router.canGoBack() ? router.back() : router.replace(para as any));

const rotulo = (cor: string) => ({ color: cor, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }) as const;

// ─── Página ───────────────────────────────────────────────────────────────────

/** Coluna centrada com largura máxima. */
export function Coluna({ maxWidth = 1000, children, style }: { maxWidth?: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ width: "100%", maxWidth, alignSelf: "center", paddingHorizontal: 16 }, style]}>{children}</View>;
}

/** Página inteira: fundo e conteúdo a deslizar numa coluna centrada.
 *  `sobreposto` fica por cima de tudo (toasts, janelas). */
export function Pagina({ children, maxWidth = 1000, sobreposto }: { children: React.ReactNode; maxWidth?: number; sobreposto?: React.ReactNode }) {
  const { COLORS } = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 20, paddingBottom: 64 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Coluna maxWidth={maxWidth}>{children}</Coluna>
      </ScrollView>
      {sobreposto}
    </SafeAreaView>
  );
}

/** Título da página, com "Voltar". */
export function Cabecalho({
  titulo, subtitulo, voltarPara, voltarTexto, direita,
}: {
  titulo: string;
  subtitulo?: string;
  /** Destino quando não há para onde voltar. Vazio = sem "Voltar". */
  voltarPara?: string;
  voltarTexto?: string;
  /** Botões à direita do título */
  direita?: React.ReactNode;
}) {
  const { COLORS } = useTheme();
  const { t } = useProducao();
  return (
    <View style={{ marginBottom: 18 }}>
      {voltarPara != null && (
        <Pressable
          onPress={() => voltar(voltarPara)}
          style={estiloToque({ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingVertical: 4, marginBottom: 6 })}
          accessibilityRole="link"
          hitSlop={8}
        >
          <Ionicons name="chevron-back" size={16} color={COLORS.sub} />
          <Text style={{ color: COLORS.sub, fontSize: 14, fontWeight: "700" }}>{voltarTexto ?? t("comum.voltar")}</Text>
        </Pressable>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <View style={{ flexShrink: 1, minWidth: 220 }}>
          <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: "900", color: COLORS.text }}>{titulo}</Text>
          {!!subtitulo && <Text style={{ fontSize: 15, lineHeight: 21, color: COLORS.sub, marginTop: 4 }}>{subtitulo}</Text>}
        </View>
        {direita ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, flexShrink: 1, maxWidth: "100%" }}>{direita}</View> : null}
      </View>
    </View>
  );
}

/** Rótulo de secção (12/900, maiúsculas, cinzento). */
export function RotuloSecao({ texto, direita }: { texto: string; direita?: React.ReactNode }) {
  const { COLORS } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 18, marginBottom: 8, gap: 8 }}>
      <Text style={[rotulo(COLORS.sub), { flexShrink: 1 }]}>{texto}</Text>
      {direita}
    </View>
  );
}

/** Cartão (raio 16, borda). Com onPress fica tocável — então NÃO pôr botões lá dentro. */
export function Cartao({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const { COLORS } = useTheme();
  const base: StyleProp<ViewStyle> = [{ backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 16 }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed, hovered }: any) => [base, hovered && { borderColor: COLORS.sub }, pressed && { opacity: 0.8 }, cursorWeb]}>
      {children}
    </Pressable>
  );
}

/** Dentro de uma <Fila> os campos repartem a largura; fora dela ocupam a altura
 *  que têm (crescer numa coluna punha-lhes a altura a zero na web e o que vinha
 *  a seguir ficava por cima). */
const EmFila = createContext(false);

/** Dois campos lado a lado no computador, um por baixo do outro no telemóvel. */
export function Fila({ children, gap = 14 }: { children: React.ReactNode; gap?: number }) {
  const largo = useIsWide();
  return (
    <EmFila.Provider value={largo}>
      <View style={{ flexDirection: largo ? "row" : "column", gap }}>{children}</View>
    </EmFila.Provider>
  );
}

/** Para o que está dentro de uma <Fila> mas empilhado (um campo com uma nota por
 *  baixo): os campos lá dentro voltam a ter a altura deles. */
export function ForaDaFila({ children }: { children: React.ReactNode }) {
  return <EmFila.Provider value={false}>{children}</EmFila.Provider>;
}

/** "Rótulo ........ valor", numa linha. `forte` = a linha do total. */
export function Linha({ rotulo: r, valor, forte, cor, ajuda, ultima }: { rotulo: string; valor: string; forte?: boolean; cor?: string; ajuda?: string; ultima?: boolean }) {
  const { COLORS } = useTheme();
  return (
    <View style={{ paddingVertical: 9, borderBottomWidth: ultima ? 0 : 1, borderBottomColor: COLORS.border }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
        <Text style={{ fontSize: forte ? 15 : 14, fontWeight: forte ? "900" : "400", color: forte ? COLORS.text : COLORS.sub, flexShrink: 1 }}>{r}</Text>
        <Text selectable style={{ fontSize: forte ? 18 : 14, fontWeight: forte ? "900" : "800", color: cor ?? COLORS.text, flexShrink: 1, textAlign: "right" }}>{valor}</Text>
      </View>
      {!!ajuda && <Text style={{ fontSize: 12, lineHeight: 17, color: COLORS.sub, marginTop: 2 }}>{ajuda}</Text>}
    </View>
  );
}

// ─── Números ──────────────────────────────────────────────────────────────────

/** Mosaico de resumo: um rótulo e um número grande. `forte` = fundo escuro. */
export function Indicador({ rotulo: r, valor, cor, forte, style }: { rotulo: string; valor: string; cor?: string; forte?: boolean; style?: StyleProp<ViewStyle> }) {
  const { COLORS } = useTheme();
  return (
    <View style={[{ flexGrow: 1, flexBasis: 140, backgroundColor: forte ? COLORS.text : COLORS.card, borderColor: forte ? COLORS.text : COLORS.border, borderWidth: 1, borderRadius: 16, padding: 14 }, style]}>
      <Text style={[rotulo(forte ? COLORS.bg : COLORS.sub), forte ? { opacity: 0.75 } : null]}>{r}</Text>
      <Text style={{ color: cor ?? (forte ? COLORS.bg : COLORS.text), fontSize: 22, fontWeight: "900", marginTop: 6 }} numberOfLines={1}>{valor}</Text>
    </View>
  );
}

type TotaisCusto = Pick<TotaisFrente, "base" | "retencao" | "iva" | "transferir" | "reembolsos" | "contadas" | "porCorrigir">;

/**
 * O dinheiro da produtora, igual na lista, na produção e na folha da frente: em
 * destaque o custo da equipa SEM IVA; por baixo, em segundo plano, o que se
 * transfere, o IRS e o IVA. As folhas devolvidas vão à parte ("por corrigir"),
 * porque não entram em nenhum destes números. (Área da produtora: português.)
 */
export function CustoEquipa({
  totais: t, detalhe, compacto = false, style,
}: {
  totais: Omit<TotaisCusto, "porCorrigir"> & { porCorrigir: { folhas: number; base: number } };
  /** Texto curto ao lado do rótulo (ex.: o departamento) */
  detalhe?: string;
  /** Dentro de um cartão (lista de produções): sem caixa própria */
  compacto?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { COLORS } = useTheme();
  const val = (n: number) => (t.contadas ? dinheiro(n) : "—");
  const inclui = t.contadas && t.reembolsos > 0 ? `inclui ${dinheiro(t.reembolsos)} de reembolsos` : "";
  const segundos: { r: string; v: string; nota?: string }[] = [
    { r: "A transferir aos técnicos", v: val(t.transferir), nota: inclui },
    { r: "IRS a reter", v: val(t.retencao) },
    { r: "IVA", v: val(t.iva) },
  ];
  const tituloCusto = <Text style={[rotulo(COLORS.sub), { flexShrink: 1 }]}>Custo da equipa (sem IVA){detalhe ? ` · ${detalhe}` : ""}</Text>;
  const pc = t.porCorrigir;
  const nFora = `${pc.folhas} ${pc.folhas === 1 ? "folha devolvida" : "folhas devolvidas"}, fora dos totais`;
  const corrigir = pc.folhas > 0 && (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, backgroundColor: COR.ambarFundo, borderColor: COR.ambarBorda, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 }}>
      <View style={{ flexShrink: 1 }}>
        <Text style={{ color: COR.ambar, fontSize: 13, fontWeight: "800" }}>Por corrigir</Text>
        <Text style={{ color: COR.ambar, fontSize: 12 }}>{nFora}</Text>
      </View>
      <Text style={{ color: COR.ambar, fontSize: 14, fontWeight: "900" }}>{dinheiro(pc.base)}</Text>
    </View>
  );

  if (compacto) {
    return (
      <View style={[{ gap: 8 }, style]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
          {tituloCusto}
          <Text style={{ fontSize: 20, fontWeight: "900", color: COLORS.text }}>{val(t.base)}</Text>
        </View>
        <View style={{ gap: 3 }}>
          {segundos.map(({ r, v, nota }) => (
            <View key={r} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
              <Text style={{ color: COLORS.sub, fontSize: 13, flexShrink: 1 }}>{r}{nota ? ` (${nota})` : ""}</Text>
              <Text style={{ color: COLORS.sub, fontSize: 13, fontWeight: "700" }}>{v}</Text>
            </View>
          ))}
        </View>
        {corrigir}
      </View>
    );
  }
  return (
    <View style={[{ backgroundColor: COLORS.card, borderColor: COLORS.text, borderWidth: 1.5, borderRadius: 16, padding: 18, gap: 12 }, style]}>
      <View>
        {tituloCusto}
        <Text style={{ color: COLORS.text, fontSize: 36, fontWeight: "900", marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>{val(t.base)}</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 32, rowGap: 10, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12 }}>
        {segundos.map(({ r, v, nota }) => (
          <View key={r}>
            <Text style={{ color: COLORS.sub, fontSize: 13 }}>{r}</Text>
            <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: "700", marginTop: 2 }}>{v}</Text>
            {!!nota && <Text style={{ color: COLORS.sub, fontSize: 12, marginTop: 1 }}>{nota}</Text>}
          </View>
        ))}
      </View>
      {corrigir}
    </View>
  );
}

const pct = (n: number) => `${n > 0 ? "+" : ""}${String(n).replace(".", ",")} %`;

/** "Orçado · Real · Desvio". O desvio diz-se também por palavras: a cor não
 *  chega a toda a gente. `faltam` = folhas por chegar: abaixo do orçado ainda
 *  não há desvio nenhum, só um valor parcial. `nota` explica o que ficou de fora. */
export function OrcadoRealLinha({ o, faltam, nota, compacto = false, style }: { o: OrcadoReal; faltam: number; nota?: string; compacto?: boolean; style?: StyleProp<ViewStyle> }) {
  const { COLORS } = useTheme();
  const acima = o.desvio > 0;
  const parcial = desvioParcial(o, faltam);
  const cor = acima ? COR.ambar : parcial ? undefined : COR.verde;
  const desvio = parcial ? `parcial, ${dizFaltam(faltam)}` : `${acima ? "+" : ""}${dinheiro(o.desvio)}${o.desvioPct != null ? ` (${pct(o.desvioPct)})` : ""}`;
  const diz = o.desvio === 0 ? "igual ao orçado" : acima ? `acima do orçado${faltam ? `, e ainda ${dizFaltam(faltam)}` : ""}` : "abaixo do orçado";
  const par = (r: string, v: string, c?: string) => (
    <View key={r} style={{ minWidth: compacto ? 0 : 110 }}>
      <Text style={{ color: COLORS.sub, fontSize: 12 }}>{r}</Text>
      <Text style={{ color: c ?? COLORS.text, fontSize: compacto ? 14 : 16, fontWeight: "800", marginTop: 1 }}>{v}</Text>
    </View>
  );
  return (
    <View style={[{ gap: 4 }, style]}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: compacto ? 18 : 32, rowGap: 8 }}>
        {par("Orçado", dinheiro(o.orcado))}
        {par("Real (sem IVA)", dinheiro(o.real))}
        {par(parcial ? "Desvio" : `Desvio, ${diz}`, desvio, cor)}
      </View>
      {!!nota && <Text style={{ color: COLORS.sub, fontSize: 12, lineHeight: 17 }}>{nota}</Text>}
    </View>
  );
}

// ─── Etiquetas ────────────────────────────────────────────────────────────────

/** Etiqueta redonda. `fundo` pinta o interior sem a encher. */
export function Etiqueta({ texto, cor, cheia = false, fundo, icone }: { texto: string; cor: string; cheia?: boolean; fundo?: string; icone?: NomeIcone }) {
  const corTexto = cheia ? "#fff" : cor;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", borderRadius: 999, borderWidth: 1, borderColor: cor, backgroundColor: cheia ? cor : fundo ?? "transparent", paddingHorizontal: 8, paddingVertical: 2, maxWidth: "100%" }}>
      {icone && <Ionicons name={icone} size={11} color={corTexto} />}
      <Text style={{ fontSize: 11, fontWeight: "900", color: corTexto, flexShrink: 1 }} numberOfLines={1}>{texto}</Text>
    </View>
  );
}

/** Cores e ícone de cada estado. */
export function corDoEstado(estado: EstadoLugar, COLORS: { text: string; sub: string }): { cor: string; cheia: boolean; fundo?: string; icone: NomeIcone } {
  switch (estado) {
    case "convidado": return { cor: COLORS.sub, cheia: false, icone: "mail-outline" };
    case "aceite": return { cor: COLORS.text, cheia: false, icone: "person-outline" };
    case "enviada": return { cor: COLORS.text, cheia: true, icone: "paper-plane-outline" };
    case "devolvida": return { cor: COR.ambar, cheia: false, fundo: COR.ambarFundo, icone: "return-down-back" };
    case "aprovada": return { cor: COR.verde, cheia: false, fundo: COR.verdeFundo, icone: "checkmark-done" };
    case "paga": return { cor: COR.verde, cheia: true, icone: "cash-outline" };
  }
}

/** Etiqueta do estado de um lugar ou de uma folha. */
export function EstadoChip({ estado, semIcone }: { estado: EstadoLugar; /** Onde não há largura para os dois */ semIcone?: boolean }) {
  const { COLORS } = useTheme();
  const { t } = useProducao();
  const m = corDoEstado(estado, COLORS);
  return <Etiqueta texto={t(`estado.${estado}`)} cor={m.cor} cheia={m.cheia} fundo={m.fundo} icone={semIcone ? undefined : m.icone} />;
}

/** Selo vermelho "Publicidade" (o formato da folha). */
export function SeloPublicidade() {
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: COR.publicidade, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 }}>
      <Text style={{ color: "#fff", fontSize: 10, fontWeight: "900", letterSpacing: 0.3, textTransform: "uppercase" }}>Publicidade</Text>
    </View>
  );
}

// ─── Avisos ───────────────────────────────────────────────────────────────────

export type TomAviso = "nota" | "ok" | "alerta" | "erro";

/** Caixa de aviso: nota (cinzenta), ok (verde), alerta (âmbar) ou erro. */
export function Aviso({ tom = "nota", titulo, texto, icone, children, style }: { tom?: TomAviso; titulo?: string; texto?: string; icone?: NomeIcone; children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { COLORS } = useTheme();
  const m: { cor: string; fundo: string; borda: string; icone: NomeIcone } = {
    nota: { cor: COLORS.text, fundo: COLORS.card, borda: COLORS.border, icone: "information-circle-outline" as NomeIcone },
    ok: { cor: COR.verde, fundo: COR.verdeFundo, borda: COR.verde, icone: "checkmark-circle" as NomeIcone },
    alerta: { cor: COR.ambar, fundo: COR.ambarFundo, borda: COR.ambarBorda, icone: "alert-circle-outline" as NomeIcone },
    erro: { cor: "#B3261E", fundo: "#FDECEA", borda: "#F2B8B5", icone: "alert-circle" as NomeIcone },
  }[tom];
  return (
    <View
      accessibilityRole={tom === "erro" ? "alert" : undefined}
      style={[{ flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: m.fundo, borderColor: m.borda, borderWidth: 1, borderRadius: 14, padding: 14 }, style]}
    >
      <Ionicons name={icone ?? m.icone} size={20} color={m.cor} />
      <View style={{ flex: 1, gap: 4 }}>
        {!!titulo && <Text style={{ color: m.cor, fontSize: 15, fontWeight: "900" }}>{titulo}</Text>}
        {!!texto && <Text style={{ color: tom === "nota" && titulo ? COLORS.sub : tom === "ok" ? COLORS.text : m.cor, fontSize: 14, lineHeight: 20 }}>{texto}</Text>}
        {children}
      </View>
    </View>
  );
}

// ─── Botões ───────────────────────────────────────────────────────────────────

/** Botão da app: "cheio" (cor do texto, letras na cor do fundo) ou "contorno". */
export function Botao({
  titulo, onPress, tipo = "cheio", icone, desativado = false, ocupado = false, pequeno = false, larguraToda = false, cor, rotuloAcessivel,
}: {
  titulo: string;
  /** O que um leitor de ecrã diz, quando o título sozinho não chega ("Copiar" o quê?) */
  rotuloAcessivel?: string;
  onPress: () => void;
  tipo?: "cheio" | "contorno";
  icone?: NomeIcone;
  desativado?: boolean;
  /** A trabalhar: roda o indicador e não aceita outro toque */
  ocupado?: boolean;
  pequeno?: boolean;
  larguraToda?: boolean;
  /** Cor do botão (por omissão a do texto). Ex.: COR.verde para "Aprovar". */
  cor?: string;
}) {
  const { COLORS } = useTheme();
  const base = cor ?? COLORS.text;
  const cheio = tipo === "cheio";
  const corTexto = cheio ? COLORS.bg : base;
  const parado = desativado || ocupado;
  return (
    <Pressable
      onPress={parado ? undefined : onPress}
      disabled={parado}
      accessibilityRole="button"
      accessibilityLabel={rotuloAcessivel}
      accessibilityState={{ disabled: parado, busy: ocupado }}
      style={({ pressed, hovered }: any) => [
        {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          borderRadius: 999,
          borderWidth: 1.5,
          borderColor: base,
          backgroundColor: cheio ? base : COLORS.card,
          paddingHorizontal: pequeno ? 14 : 20,
          paddingVertical: pequeno ? 7 : 12,
          alignSelf: larguraToda ? "stretch" : "flex-start",
          maxWidth: "100%",
          opacity: desativado ? 0.4 : 1,
        },
        hovered && !parado && Platform.OS === "web" ? { opacity: 0.86 } : null,
        pressed && !parado ? { opacity: 0.7 } : null,
        parado ? null : cursorWeb,
      ]}
    >
      {ocupado ? <ActivityIndicator size="small" color={corTexto} /> : icone ? <Ionicons name={icone} size={pequeno ? 15 : 18} color={corTexto} /> : null}
      <Text style={{ color: corTexto, fontSize: pequeno ? 13 : 15, fontWeight: "800", flexShrink: 1, textAlign: "center" }}>{titulo}</Text>
    </Pressable>
  );
}

/** Copia um texto e diz no próprio botão se ficou copiado. Na app das lojas
 *  abre a partilha, que tem "Copiar" (ver ficheiros.ts). */
export function BotaoCopiar({ texto, titulo, pequeno = true, tipo = "contorno", larguraToda, oQue }: { texto: string; titulo?: string; pequeno?: boolean; tipo?: "cheio" | "contorno"; larguraToda?: boolean; /** O que se copia, para o leitor de ecrã: "Copiar: IBAN" */ oQue?: string }) {
  const { t } = useProducao();
  const [fim, setFim] = useState<"ok" | "mau" | null>(null);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (relogio.current) clearTimeout(relogio.current); }, []);
  const tocar = async () => {
    const ok = await copiar(texto);
    if (!COPIA_DIRETA) return;
    if (relogio.current) clearTimeout(relogio.current);
    setFim(ok ? "ok" : "mau");
    relogio.current = setTimeout(() => setFim(null), 2000);
  };
  const parado = titulo ?? t(COPIA_DIRETA ? "comum.copiar" : "comum.partilhar");
  const visivel = fim === "ok" ? t("comum.copiado") : fim === "mau" ? t("comum.nao_copiou") : parado;
  return (
    <Botao
      titulo={visivel}
      rotuloAcessivel={oQue ? `${visivel}: ${oQue}` : undefined}
      icone={fim === "ok" ? "checkmark" : COPIA_DIRETA ? "copy-outline" : "share-outline"}
      tipo={tipo}
      pequeno={pequeno}
      larguraToda={larguraToda}
      onPress={tocar}
    />
  );
}

/** Um toque para juntar uma coisa: "+ Iluminação". */
export function BotaoJuntar({ texto, onPress, tracejado = false }: { texto: string; onPress: () => void; tracejado?: boolean }) {
  const { COLORS } = useTheme();
  const cor = tracejado ? COLORS.sub : COLORS.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={estiloToque({
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        borderRadius: 999,
        borderWidth: 1,
        borderStyle: tracejado ? "dashed" : "solid",
        borderColor: tracejado ? COLORS.sub : COLORS.border,
        backgroundColor: tracejado ? undefined : COLORS.card,
        paddingHorizontal: 12,
        paddingVertical: 7,
      })}
    >
      <Ionicons name="add" size={15} color={cor} />
      <Text style={{ color: cor, fontWeight: "800", fontSize: 13 }}>{texto}</Text>
    </Pressable>
  );
}

/** − n + (nº de lugares; área da produtora) */
export function Contador({ valor, mudar, min = 1, max = MAX_LUGARES }: { valor: number; mudar: (n: number) => void; min?: number; max?: number }) {
  const { COLORS } = useTheme();
  const botao = (icone: "remove" | "add", alvo: number, desligado: boolean, r: string) => (
    <Pressable
      onPress={desligado ? undefined : () => mudar(alvo)}
      disabled={desligado}
      accessibilityRole="button"
      accessibilityLabel={r}
      style={desligado ? [s.redondo, { borderColor: COLORS.border, opacity: 0.4 }] : estiloToque([s.redondo, { borderColor: COLORS.text }])}
    >
      <Ionicons name={icone} size={18} color={COLORS.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {botao("remove", valor - 1, valor <= min, "Menos um lugar")}
      <View style={{ minWidth: 74, alignItems: "center" }}>
        <Text style={{ fontSize: 18, fontWeight: "900", color: COLORS.text }}>{valor}</Text>
        <Text style={{ fontSize: 11, color: COLORS.sub, fontWeight: "700" }}>{valor === 1 ? "lugar" : "lugares"}</Text>
      </View>
      {botao("add", valor + 1, valor >= max, "Mais um lugar")}
    </View>
  );
}

/** Link de texto sublinhado. */
export function LinkTexto({ texto, onPress, cor, tamanho = 14 }: { texto: string; onPress: () => void; cor?: string; tamanho?: number }) {
  const { COLORS } = useTheme();
  return (
    <Pressable onPress={onPress} style={estiloToque({ alignSelf: "flex-start" })} accessibilityRole="link" hitSlop={6}>
      <Text style={{ color: cor ?? COLORS.text, fontSize: tamanho, fontWeight: "800", textDecorationLine: "underline" }}>{texto}</Text>
    </Pressable>
  );
}

// ─── Campos ───────────────────────────────────────────────────────────────────

/** O rótulo por cima, o campo, e por baixo o erro ou a ajuda. */
function Moldura({ rotulo: r, erro, ajuda, children, style }: { rotulo: string; erro?: string | null; ajuda?: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { COLORS } = useTheme();
  const repartir = useContext(EmFila);
  return (
    <View {...marcaErro(erro)} style={[{ gap: 6, minWidth: 0, flexGrow: repartir ? 1 : 0, flexBasis: repartir ? 0 : "auto" }, style]}>
      <Text style={rotulo(COLORS.sub)}>{r}</Text>
      {children}
      {erro ? (
        <Text accessibilityRole="alert" style={{ color: COLORS.danger, fontSize: 13, fontWeight: "700", lineHeight: 18 }}>{erro}</Text>
      ) : ajuda ? (
        <Text style={{ color: COLORS.sub, fontSize: 13, lineHeight: 18 }}>{ajuda}</Text>
      ) : null}
    </View>
  );
}

/** O aspeto de uma caixa de texto (para quem precisar de uma sem rótulo). */
export const estiloCampo = (COLORS: { border: string; text: string; card: string }) => ({
  borderWidth: 1,
  borderColor: COLORS.border,
  borderRadius: 12,
  backgroundColor: COLORS.card,
  color: COLORS.text,
  fontSize: 16,
  paddingHorizontal: 12,
  paddingVertical: 10,
  minWidth: 0,
});

export type TecladoCampo = "decimal" | "numeric" | "email" | "text";

/** Um campo de texto com rótulo. `sufixo` ("€", "%", "h") fica dentro da caixa. */
export function Campo({
  rotulo: r, valor, mudar, exemplo, erro, ajuda, foco = false, teclado, multilinha = false, confirmar, maximo, sufixo, desativado = false, maiusculas, aoSair, style,
}: {
  rotulo: string;
  valor: string;
  mudar: (v: string) => void;
  exemplo?: string;
  erro?: string | null;
  ajuda?: string;
  foco?: boolean;
  teclado?: TecladoCampo;
  multilinha?: boolean;
  /** Enter no teclado */
  confirmar?: () => void;
  maximo?: number;
  sufixo?: string;
  desativado?: boolean;
  maiusculas?: boolean;
  aoSair?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { COLORS } = useTheme();
  const [ativo, setAtivo] = useState(false);
  return (
    <Moldura rotulo={r} erro={erro} ajuda={ajuda} style={style}>
      <View style={[estiloCampo(COLORS), { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 0, paddingVertical: 0, borderColor: erro ? COLORS.danger : ativo ? COLORS.text : COLORS.border, backgroundColor: desativado ? COLORS.bg : COLORS.card }]}>
        <TextInput
          value={valor}
          onChangeText={mudar}
          placeholder={exemplo}
          placeholderTextColor={COLORS.sub}
          accessibilityLabel={r}
          aria-invalid={!!erro}
          autoFocus={foco}
          editable={!desativado}
          inputMode={teclado}
          keyboardType={teclado === "decimal" ? "decimal-pad" : teclado === "numeric" ? "number-pad" : teclado === "email" ? "email-address" : undefined}
          autoCapitalize={maiusculas ? "characters" : teclado === "email" ? "none" : undefined}
          autoCorrect={maiusculas || teclado === "email" ? false : undefined}
          multiline={multilinha}
          maxLength={maximo}
          onSubmitEditing={multilinha ? undefined : confirmar}
          onFocus={() => setAtivo(true)}
          onBlur={() => { setAtivo(false); aoSair?.(); }}
          style={[
            { flex: 1, minWidth: 0, color: desativado ? COLORS.sub : COLORS.text, fontSize: 16, paddingLeft: 12, paddingRight: sufixo ? 0 : 12, paddingVertical: 10 },
            multilinha ? { minHeight: 92, textAlignVertical: "top" } : null,
            semContorno,
          ]}
        />
        {!!sufixo && <Text style={{ color: COLORS.sub, fontSize: 15, fontWeight: "700", paddingRight: 12 }}>{sufixo}</Text>}
      </View>
    </Moldura>
  );
}

/** Uma data ("YYYY-MM-DD", "" = vazia). Na web abre o calendário do browser; na
 *  app escreve-se dd/mm/aaaa. */
export function CampoData({ rotulo: r, valor, mudar, erro, ajuda, min, max, style }: { rotulo: string; valor: string; mudar: (iso: string) => void; erro?: string | null; ajuda?: string; min?: string; max?: string; style?: StyleProp<ViewStyle> }) {
  const { COLORS } = useTheme();
  const { t } = useProducao();
  const [texto, setTexto] = useState(valor ? fmtData(valor) : "");
  useEffect(() => {
    // O valor mudou por fora (não por causa do que se está a escrever aqui)
    if (valor) setTexto((x) => (lerData(x) === valor ? x : fmtData(valor)));
  }, [valor]);
  return (
    <Moldura rotulo={r} erro={erro} ajuda={ajuda} style={style}>
      {Platform.OS === "web" ? (
        React.createElement("input", {
          type: "date",
          value: valor,
          min,
          max,
          "aria-label": r,
          "aria-invalid": !!erro,
          onChange: (e: any) => mudar(String(e.target.value ?? "")),
          style: {
            boxSizing: "border-box", width: "100%", minWidth: 0, height: 43, borderRadius: 12,
            border: `1px solid ${erro ? COLORS.danger : COLORS.border}`, background: COLORS.card, color: valor ? COLORS.text : COLORS.sub,
            // A letra do sistema, como os campos de texto (o "inherit" dava serifa)
            fontSize: 16, fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif', padding: "0 12px",
          },
        })
      ) : (
        <TextInput
          value={texto}
          onChangeText={(x) => { setTexto(x); mudar(lerData(x) ?? ""); }}
          placeholder={t("comum.data_exemplo")}
          placeholderTextColor={COLORS.sub}
          accessibilityLabel={r}
          keyboardType="numbers-and-punctuation"
          style={[estiloCampo(COLORS), erro ? { borderColor: COLORS.danger } : null]}
        />
      )}
    </Moldura>
  );
}

export type Opcao<T extends string | number> = { valor: T; texto: string; icone?: NomeIcone };

/** Escolher uma de poucas opções, com um toque. */
export function Escolhas<T extends string | number>({ opcoes, valor, mudar, rotulo: r, desativado }: { opcoes: Opcao<T>[]; valor: T | null | undefined; mudar: (v: T) => void; rotulo?: string; desativado?: boolean }) {
  const { COLORS } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {!!r && <Text style={rotulo(COLORS.sub)}>{r}</Text>}
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {opcoes.map((o) => {
          const ativo = o.valor === valor;
          return (
            <Pressable
              key={String(o.valor)}
              onPress={desativado ? undefined : () => mudar(o.valor)}
              disabled={desativado}
              accessibilityRole="radio"
              accessibilityState={{ checked: ativo, disabled: desativado }}
              style={({ pressed, hovered }: any) => [
                { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1.5, borderColor: ativo ? COLORS.text : COLORS.border, backgroundColor: ativo ? COLORS.text : COLORS.card, paddingHorizontal: 14, paddingVertical: 8, opacity: desativado ? 0.5 : 1 },
                hovered && !ativo ? { borderColor: COLORS.sub } : null,
                pressed ? { opacity: 0.7 } : null,
                desativado ? null : cursorWeb,
              ]}
            >
              {o.icone && <Ionicons name={o.icone} size={14} color={ativo ? COLORS.bg : COLORS.text} />}
              <Text style={{ color: ativo ? COLORS.bg : COLORS.text, fontSize: 14, fontWeight: "800" }}>{o.texto}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Uma pergunta de sim ou não, sem resposta posta de antemão. */
export function SimNao({ pergunta, valor, mudar, ajuda, erro }: { pergunta: string; valor: boolean | undefined; mudar: (v: boolean) => void; ajuda?: string; erro?: string | null }) {
  const { COLORS } = useTheme();
  const { t } = useProducao();
  return (
    <View {...marcaErro(erro)} style={{ gap: 8 }}>
      <Text style={{ color: COLORS.text, fontSize: 15, fontWeight: "800", lineHeight: 21 }}>{pergunta}</Text>
      {!!ajuda && <Text style={{ color: COLORS.sub, fontSize: 13, lineHeight: 18, marginTop: -4 }}>{ajuda}</Text>}
      <Escolhas
        opcoes={[{ valor: "sim", texto: t("comum.sim") }, { valor: "nao", texto: t("comum.nao") }]}
        valor={valor === undefined ? null : valor ? "sim" : "nao"}
        mudar={(v) => mudar(v === "sim")}
      />
      {!!erro && <Text accessibilityRole="alert" style={{ color: COLORS.danger, fontSize: 13, fontWeight: "700" }}>{erro}</Text>}
    </View>
  );
}

// ─── A carregar, erro, não existe ─────────────────────────────────────────────

/** O que se mostra enquanto uma leitura não chega, se falhar ou se não existir.
 *  Com dados antigos à vista, mostra-os e atualiza por trás. */
export function Carregar<T>({ leitura, naoExiste, children }: { leitura: Leitura<T>; naoExiste?: React.ReactNode; children: (dados: NonNullable<T>) => React.ReactNode }) {
  const { COLORS } = useTheme();
  const { t } = useProducao();
  const { dados, erro, aCarregar, recarregar } = leitura;
  if (dados != null) return <>{children(dados as NonNullable<T>)}</>;
  if (dados === null && !aCarregar) return <>{naoExiste ?? <Aviso tom="alerta" titulo={t("comum.erro_titulo")} texto={t("erros.nao_encontrada")} />}</>;
  if (erro)
    return (
      <Aviso tom="alerta" titulo={t("comum.erro_titulo")} texto={t(`erros.${erro}`)}>
        {erro !== "sem_servico" && (
          <View style={{ marginTop: 8 }}>
            <Botao titulo={t("comum.tentar")} icone="refresh" tipo="contorno" pequeno ocupado={aCarregar} onPress={() => void recarregar()} />
          </View>
        )}
      </Aviso>
    );
  return (
    <View accessibilityLabel={t("comum.a_carregar")} style={{ paddingVertical: 48, alignItems: "center", gap: 10 }}>
      <ActivityIndicator color={COLORS.text} />
      <Text style={{ color: COLORS.sub, fontSize: 14 }}>{t("comum.a_carregar")}</Text>
    </View>
  );
}

// ─── Toast ────────────────────────────────────────────────────────────────────

/** Mensagem curta em baixo, ao centro. */
export function Toast({ texto }: { texto: string | null }) {
  const { COLORS } = useTheme();
  if (!texto) return null;
  return (
    <View pointerEvents="none" style={s.toastFora}>
      <View accessibilityLiveRegion="polite" style={[s.toast, { backgroundColor: COLORS.text }]}>
        <Ionicons name="checkmark-circle" size={18} color={COLORS.bg} />
        <Text style={{ color: COLORS.bg, fontWeight: "800", fontSize: 14, flexShrink: 1 }}>{texto}</Text>
      </View>
    </View>
  );
}

/**
 * const toast = useToast();  toast.mostrar("Link copiado");
 * e pôr {toast.elemento} no `sobreposto` da Pagina.
 */
export function useToast(duracaoMs = 2600): { mostrar: (texto: string) => void; elemento: React.ReactNode } {
  const [texto, setTexto] = useState<string | null>(null);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (relogio.current) clearTimeout(relogio.current); }, []);
  const mostrar = useCallback((novo: string) => {
    if (relogio.current) clearTimeout(relogio.current);
    setTexto(novo);
    relogio.current = setTimeout(() => setTexto(null), duracaoMs);
  }, [duracaoMs]);
  return { mostrar, elemento: <Toast texto={texto} /> };
}

// ─── Janela (modal) ───────────────────────────────────────────────────────────

/** Janela por cima do ecrã. Monta-se só quando aberta (o estado nasce limpo). */
export function Janela({
  onFechar, titulo, children, aviso, erro, botoes, larga = false,
}: {
  onFechar: () => void;
  titulo: string;
  children?: React.ReactNode;
  /** Resposta a uma ação ("Link copiado."): fica sempre à vista, junto aos botões */
  aviso?: string | null;
  /** O erro da ação (useAcao().erro) */
  erro?: string | null;
  /** Botões no fundo (ex.: <Botao tipo="contorno" titulo="Cancelar"/> <Botao titulo="Guardar"/>) */
  botoes?: React.ReactNode;
  larga?: boolean;
}) {
  const { COLORS } = useTheme();
  const { t } = useProducao();
  const { height } = useWindowDimensions();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onFechar}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.janelaFundo}>
        {/* O fundo fecha; a caixa fica por cima dele (irmãos — nada de Pressables aninhados) */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onFechar} accessibilityLabel={t("comum.fechar")} />
        <View style={[s.janela, { backgroundColor: COLORS.card, borderColor: COLORS.border, maxWidth: larga ? 720 : 520 }]}>
          <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: "900", color: COLORS.text, marginBottom: 12 }}>{titulo}</Text>
          <ScrollView style={{ maxHeight: Math.max(200, height - 250) }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {!!aviso && <Text accessibilityLiveRegion="polite" style={{ color: COLORS.text, fontSize: 14, fontWeight: "800", marginTop: 12 }}>{aviso}</Text>}
          {!!erro && <Text accessibilityRole="alert" style={{ color: COLORS.danger, fontSize: 14, fontWeight: "700", lineHeight: 20, marginTop: 12 }}>{erro}</Text>}
          {botoes ? <View style={{ flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 10, marginTop: 18 }}>{botoes}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  redondo: { width: 36, height: 36, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  toastFora: { position: "absolute", left: 16, right: 16, bottom: 28, alignItems: "center" },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
    maxWidth: 520,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  janelaFundo: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 16 },
  janela: { width: "100%", borderRadius: 16, borderWidth: 1, padding: 20 },
});
