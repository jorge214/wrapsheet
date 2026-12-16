// src/maquete/ui.tsx
//
// Peças de ecrã partilhadas pela MAQUETE "WrapSheet Produção" (só web). O
// aspeto copia o da app: monocromático, botões cheios na cor do texto com
// raio 999, cartões de raio 16 com borda, títulos 28/900, rótulos de secção
// 12/900 em maiúsculas. Verde = aprovada; âmbar = devolvida/alterações
// por enviar; o vermelho #c00000 só no selo "Publicidade".
//
// Nada aqui toca em window/document/navigator ao carregar o módulo (o `expo
// export` avalia os módulos em Node): só dentro de funções.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { fmtMoney } from "../export/buildPdfHtml";
import { useTheme } from "../theme/ThemeProvider";
import { caminhoConvite, eFase2, fmtDataHora, MAX_LUGARES, ROTULO_ESTADO, ultimoEnvio, type EstadoLugar, type Lado, type Lugar } from "./dados";
import type { TotaisFrente } from "./frente";

type NomeIcone = React.ComponentProps<typeof Ionicons>["name"];

// ─── Cores e utilitários ──────────────────────────────────────────────────────

export const COR = {
  verde: "#137a3a",
  verdeVivo: "#1a9c4e",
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

/** Estilo de um Pressable: opacidade ao carregar, cursor na web. */
export const estiloToque = (extra?: StyleProp<ViewStyle>) => ({ pressed, hovered }: any) => [
  extra,
  hovered && Platform.OS === "web" ? { opacity: 0.85 } : null,
  pressed ? { opacity: 0.7 } : null,
  cursorWeb,
];

/** Copia um texto (web). true se conseguiu. */
export async function copiarTexto(texto: string): Promise<boolean> {
  if (Platform.OS !== "web" || typeof document === "undefined") return false;
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // cai no método antigo
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = texto;
    ta.style.cssText = "position:fixed;left:-9999px;top:0;";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/** Link absoluto do convite NA MAQUETE (para copiar e abrir noutro separador). */
export function linkConviteAbsoluto(codigo: string): string {
  const origem = typeof window !== "undefined" && window.location ? window.location.origin : "https://wrapsheet-app.com";
  return origem + caminhoConvite(codigo);
}

/** Navegar (href sempre "as any": as rotas tipadas estão desatualizadas). */
export const ir = (href: string) => router.push(href as any);

// ─── Banner da maquete ────────────────────────────────────────────────────────

/** Faixa fina no topo de TODOS os ecrãs da maquete. */
export function BannerMaquete() {
  const links: { texto: string; href: string }[] = [
    { texto: "Produtora", href: "/maquete/producoes" },
    { texto: "Técnico", href: "/maquete/tecnico" },
    { texto: "Início da maquete", href: "/maquete" },
  ];
  return (
    <View style={s.banner}>
      <Text style={s.bannerTexto}>MAQUETE · dados de exemplo · nada é gravado</Text>
      <View style={s.bannerLinks}>
        {links.map((l, i) => (
          <React.Fragment key={l.href}>
            {i > 0 && <Text style={s.bannerSep}>·</Text>}
            <Pressable onPress={() => router.replace(l.href as any)} style={estiloToque()} accessibilityRole="link">
              <Text style={s.bannerLink}>{l.texto}</Text>
            </Pressable>
          </React.Fragment>
        ))}
      </View>
    </View>
  );
}

// ─── Página e coluna ──────────────────────────────────────────────────────────

/** Coluna centrada com largura máxima (1000 por omissão; a folha da frente pode ir a 1400). */
export function Coluna({ maxWidth = 1000, children, style }: { maxWidth?: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ width: "100%", maxWidth, alignSelf: "center", paddingHorizontal: 16 }, style]}>{children}</View>;
}

/**
 * Página inteira da maquete: fundo, banner, conteúdo a deslizar numa coluna
 * centrada. `sobreposto` fica por cima de tudo (toasts, modais).
 */
export function PaginaMaquete({
  children,
  maxWidth = 1000,
  sobreposto,
  scroll = true,
}: {
  children: React.ReactNode;
  maxWidth?: number;
  sobreposto?: React.ReactNode;
  /** false = o conteúdo gere o espaço (ex.: iframe da folha a ocupar a altura) */
  scroll?: boolean;
}) {
  const { COLORS } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <BannerMaquete />
      {scroll ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 20, paddingBottom: 64 }}>
          <Coluna maxWidth={maxWidth}>{children}</Coluna>
        </ScrollView>
      ) : (
        <View style={{ flex: 1, paddingTop: 20 }}>
          <Coluna maxWidth={maxWidth} style={{ flex: 1 }}>{children}</Coluna>
        </View>
      )}
      {sobreposto}
    </View>
  );
}

/** Título da página, com "Voltar" (volta atrás; sem histórico vai para `voltarPara`). */
export function Cabecalho({
  titulo,
  subtitulo,
  voltarPara,
  voltarTexto = "Voltar",
  direita,
}: {
  titulo: string;
  subtitulo?: string;
  /** Destino quando não há para onde voltar (link aberto diretamente). Vazio = sem "Voltar". */
  voltarPara?: string;
  voltarTexto?: string;
  /** Botões à direita do título */
  direita?: React.ReactNode;
}) {
  const { COLORS } = useTheme();
  return (
    <View style={{ marginBottom: 18 }}>
      {voltarPara != null && (
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace(voltarPara as any))}
          style={estiloToque({ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginBottom: 10 })}
          accessibilityRole="link"
        >
          <Ionicons name="chevron-back" size={16} color={COLORS.sub} />
          <Text style={{ color: COLORS.sub, fontSize: 14, fontWeight: "700" }}>{voltarTexto}</Text>
        </Pressable>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <View style={{ flexShrink: 1, minWidth: 220 }}>
          <Text style={{ fontSize: 28, fontWeight: "900", color: COLORS.text }}>{titulo}</Text>
          {!!subtitulo && <Text style={{ fontSize: 15, color: COLORS.sub, marginTop: 4 }}>{subtitulo}</Text>}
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
      <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", letterSpacing: 0.4, textTransform: "uppercase" }}>{texto}</Text>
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

/** Mosaico de resumo: um número grande e um rótulo. */
export function Indicador({ rotulo, valor, cor, style }: { rotulo: string; valor: string; cor?: string; style?: StyleProp<ViewStyle> }) {
  const { COLORS } = useTheme();
  return (
    <View style={[{ flexGrow: 1, flexBasis: 150, backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 14 }, style]}>
      <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4 }}>{rotulo}</Text>
      <Text style={{ color: cor ?? COLORS.text, fontSize: 24, fontWeight: "900", marginTop: 6 }} numberOfLines={1}>{valor}</Text>
    </View>
  );
}

/**
 * O dinheiro da produtora, igual na lista, na produção e na folha da frente:
 * em destaque o custo da equipa SEM IVA (antes de IRS e IVA); por baixo, em
 * segundo plano, o que se transfere, o IRS e o IVA. As folhas devolvidas vão à
 * parte ("por corrigir"), porque não entram em nenhum destes números.
 */
export function CustoEquipa({
  totais: t,
  detalhe,
  compacto = false,
  style,
}: {
  totais: Pick<TotaisFrente, "bruto" | "irs" | "iva" | "valorFinal" | "contadas" | "porCorrigir">;
  /** Texto curto ao lado do rótulo (ex.: o departamento) */
  detalhe?: string;
  /** Dentro de um cartão (lista de produções): sem caixa própria */
  compacto?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { COLORS } = useTheme();
  const val = (n: number) => (t.contadas ? dinheiro(n) : "—");
  const segundos: [string, string][] = [
    ["A transferir aos técnicos", val(t.valorFinal)],
    ["IRS a reter", val(t.irs)],
    ["IVA", val(t.iva)],
  ];
  const rotulo = (
    <Text style={{ color: COLORS.sub, fontSize: 12, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.4, flexShrink: 1 }}>
      Custo da equipa (sem IVA){detalhe ? ` · ${detalhe}` : ""}
    </Text>
  );
  const pc = t.porCorrigir;
  const nFora = `${pc.folhas} ${pc.folhas === 1 ? "folha devolvida" : "folhas devolvidas"}`;
  const corrigir = pc.folhas > 0 && !compacto && (
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 8, rowGap: 4, backgroundColor: COR.ambarFundo, borderColor: COR.ambarBorda, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 }}>
      <Ionicons name="return-down-back" size={14} color={COR.ambar} />
      <Text style={{ color: COR.ambar, fontSize: 13, fontWeight: "800", flexShrink: 1 }}>
        Por corrigir: {dinheiro(pc.bruto)} sem IVA ({nFora}, fora dos totais)
      </Text>
      <TagFase2 />
    </View>
  );

  if (compacto) {
    return (
      <View style={[{ gap: 8 }, style]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
          {rotulo}
          <Text style={{ fontSize: 20, fontWeight: "900", color: COLORS.text }}>{val(t.bruto)}</Text>
        </View>
        <View style={{ gap: 3 }}>
          {segundos.map(([r, v]) => (
            <View key={r} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
              <Text style={{ color: COLORS.sub, fontSize: 13 }}>{r}</Text>
              <Text style={{ color: COLORS.sub, fontSize: 13, fontWeight: "700" }}>{v}</Text>
            </View>
          ))}
        </View>
        {pc.folhas > 0 && (
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, backgroundColor: COR.ambarFundo, borderColor: COR.ambarBorda, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 }}>
            <View style={{ flexShrink: 1 }}>
              <Text style={{ color: COR.ambar, fontSize: 13, fontWeight: "800" }}>Por corrigir</Text>
              <Text style={{ color: COR.ambar, fontSize: 12 }}>{nFora}, fora dos totais</Text>
            </View>
            <Text style={{ color: COR.ambar, fontSize: 14, fontWeight: "900" }}>{dinheiro(pc.bruto)}</Text>
          </View>
        )}
      </View>
    );
  }
  return (
    <View style={[{ backgroundColor: COLORS.card, borderColor: COLORS.text, borderWidth: 1.5, borderRadius: 16, padding: 18, gap: 12 }, style]}>
      <View>
        {rotulo}
        <Text style={{ color: COLORS.text, fontSize: 36, fontWeight: "900", marginTop: 4 }} numberOfLines={1}>{val(t.bruto)}</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 32, rowGap: 10, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 12 }}>
        {segundos.map(([r, v]) => (
          <View key={r}>
            <Text style={{ color: COLORS.sub, fontSize: 13 }}>{r}</Text>
            <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: "700", marginTop: 2 }}>{v}</Text>
          </View>
        ))}
      </View>
      {corrigir}
    </View>
  );
}

// ─── Etiquetas ────────────────────────────────────────────────────────────────

/** Etiqueta redonda (o padrão "Etiqueta" do /hoje). `fundo` pinta o interior sem a encher. */
export function Etiqueta({ texto, cor, cheia = false, fundo, icone }: { texto: string; cor: string; cheia?: boolean; fundo?: string; icone?: NomeIcone }) {
  const corTexto = cheia ? "#fff" : cor;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", borderRadius: 999, borderWidth: 1, borderColor: cor, backgroundColor: cheia ? cor : fundo ?? "transparent", paddingHorizontal: 8, paddingVertical: 2 }}>
      {icone && <Ionicons name={icone} size={11} color={corTexto} />}
      <Text style={{ fontSize: 11, fontWeight: "900", color: corTexto }} numberOfLines={1}>{texto}</Text>
    </View>
  );
}

/** Selo pequeno "Fase 2": isto mostra-se na maquete mas só chega depois. */
export function TagFase2() {
  const { COLORS } = useTheme();
  return (
    <View style={{ alignSelf: "flex-start", borderRadius: 6, borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.sub, paddingHorizontal: 5, paddingVertical: 1 }}>
      <Text style={{ fontSize: 9, fontWeight: "900", color: COLORS.sub, letterSpacing: 0.4, textTransform: "uppercase" }}>Fase 2</Text>
    </View>
  );
}

/** Cores e ícone de cada estado do lugar. */
export function corDoEstado(estado: EstadoLugar, COLORS: { text: string; sub: string }) {
  switch (estado) {
    case "convidado": return { cor: COLORS.sub, cheia: false, fundo: undefined, icone: "mail-outline" as NomeIcone };
    case "aceite": return { cor: COLORS.text, cheia: false, fundo: undefined, icone: "person-outline" as NomeIcone };
    case "enviada": return { cor: COLORS.text, cheia: true, fundo: undefined, icone: "paper-plane-outline" as NomeIcone };
    case "aprovada": return { cor: COR.verde, cheia: false, fundo: COR.verdeFundo, icone: "checkmark-done" as NomeIcone };
    case "devolvida": return { cor: COR.ambar, cheia: false, fundo: COR.ambarFundo, icone: "return-down-back" as NomeIcone };
  }
}

/** Etiqueta do estado do lugar; nos estados da Fase 2 junta o selo "Fase 2". */
export function EstadoChip({ estado, semFase2 = false }: { estado: EstadoLugar; semFase2?: boolean }) {
  const { COLORS } = useTheme();
  const m = corDoEstado(estado, COLORS);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Etiqueta texto={ROTULO_ESTADO[estado]} cor={m.cor} cheia={m.cheia} fundo={m.fundo} icone={m.icone} />
      {!semFase2 && eFase2(estado) && <TagFase2 />}
    </View>
  );
}

/**
 * As duas aprovações de uma folha, lado a lado: o técnico e a produtora, quem
 * já aprovou e quando. Igual nos dois lados; `eu` só muda a forma de dizer.
 */
export function Aprovacoes({ lugar, eu }: { lugar: Lugar; eu: Lado }) {
  const { COLORS } = useTheme();
  const env = ultimoEnvio(lugar);
  if (!env || lugar.estado === "devolvida") return null;
  const lado = (de: Lado, quando?: string) => {
    const nome = de === eu ? (eu === "tecnico" ? "Tu" : "A produtora") : de === "tecnico" ? "O técnico" : "A produtora";
    return (
      <View key={de} style={{ flexGrow: 1, flexBasis: 200, flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: quando ? COR.verde : COLORS.border, backgroundColor: quando ? COR.verdeFundo : COLORS.card, borderRadius: 12, padding: 12 }}>
        <Ionicons name={quando ? "checkmark-circle" : "ellipse-outline"} size={22} color={quando ? COR.verde : COLORS.sub} />
        <View style={{ flex: 1 }}>
          {/* O fundo verde é sempre claro: o texto vai na cor dele, não na do tema */}
          <Text style={{ color: quando ? COR.verde : COLORS.text, fontSize: 14, fontWeight: "900" }}>{nome}</Text>
          <Text style={{ color: quando ? COR.verde : COLORS.sub, fontSize: 13, marginTop: 1 }}>
            {quando ? `${nome === "Tu" ? "Aprovaste" : "Aprovou"} a ${fmtDataHora(quando)}` : nome === "Tu" ? "Falta aprovares" : "Falta aprovar"}
          </Text>
        </View>
      </View>
    );
  };
  return (
    <View>
      <RotuloSecao texto={`Aprovações da v${env.versao}`} direita={<TagFase2 />} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {lado("tecnico", lugar.tecnicoAprovou)}
        {lado("produtora", lugar.produtoraAprovou)}
      </View>
    </View>
  );
}

/** "Alterações por enviar" (âmbar) — só no lado do técnico. */
export function EtiquetaPorEnviar() {
  return <Etiqueta texto="Alterações por enviar" cor={COR.ambar} fundo={COR.ambarFundo} icone="create-outline" />;
}

/** Selo vermelho "Publicidade" (o formato da folha). */
export function SeloPublicidade() {
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: COR.publicidade, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 }}>
      <Text style={{ color: "#fff", fontSize: 10, fontWeight: "900", letterSpacing: 0.3, textTransform: "uppercase" }}>Publicidade</Text>
    </View>
  );
}

// ─── Botões ───────────────────────────────────────────────────────────────────

/** Botão da app: "cheio" (cor do texto, letras na cor do fundo) ou "contorno". */
export function Botao({
  titulo,
  onPress,
  tipo = "cheio",
  icone,
  desativado = false,
  fase2 = false,
  pequeno = false,
  larguraToda = false,
  cor,
}: {
  titulo: string;
  onPress: () => void;
  tipo?: "cheio" | "contorno";
  icone?: NomeIcone;
  desativado?: boolean;
  /** Mostra o selo "Fase 2" dentro do botão */
  fase2?: boolean;
  pequeno?: boolean;
  larguraToda?: boolean;
  /** Cor do botão (por omissão a do texto). Ex.: COR.verde para "Aprovar". */
  cor?: string;
}) {
  const { COLORS } = useTheme();
  const base = cor ?? COLORS.text;
  const cheio = tipo === "cheio";
  const corTexto = cheio ? COLORS.bg : base;
  return (
    <Pressable
      onPress={desativado ? undefined : onPress}
      disabled={desativado}
      accessibilityRole="button"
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
          opacity: desativado ? 0.4 : 1,
        },
        hovered && !desativado && Platform.OS === "web" ? { opacity: 0.86 } : null,
        pressed && !desativado ? { opacity: 0.7 } : null,
        desativado ? null : cursorWeb,
      ]}
    >
      {icone && <Ionicons name={icone} size={pequeno ? 15 : 18} color={corTexto} />}
      <Text style={{ color: corTexto, fontSize: pequeno ? 13 : 15, fontWeight: "800" }}>{titulo}</Text>
      {fase2 && (
        <View style={{ borderRadius: 6, borderWidth: 1, borderStyle: "dashed", borderColor: corTexto, paddingHorizontal: 4, paddingVertical: 0 }}>
          <Text style={{ fontSize: 9, fontWeight: "900", color: corTexto, textTransform: "uppercase" }}>Fase 2</Text>
        </View>
      )}
    </Pressable>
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

/** − n + (nº de lugares) */
export function Contador({ valor, mudar }: { valor: number; mudar: (n: number) => void }) {
  const { COLORS } = useTheme();
  const botao = (icone: "remove" | "add", alvo: number, desligado: boolean, rotulo: string) => (
    <Pressable
      onPress={desligado ? undefined : () => mudar(alvo)}
      disabled={desligado}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      style={desligado ? { width: 36, height: 36, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", justifyContent: "center", opacity: 0.4 } : estiloToque({ width: 36, height: 36, borderRadius: 999, borderWidth: 1, borderColor: COLORS.text, alignItems: "center", justifyContent: "center" })}
    >
      <Ionicons name={icone} size={18} color={COLORS.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {botao("remove", valor - 1, valor <= 1, "Menos um lugar")}
      <View style={{ minWidth: 74, alignItems: "center" }}>
        <Text style={{ fontSize: 18, fontWeight: "900", color: COLORS.text }}>{valor}</Text>
        <Text style={{ fontSize: 11, color: COLORS.sub, fontWeight: "700" }}>{valor === 1 ? "lugar" : "lugares"}</Text>
      </View>
      {botao("add", valor + 1, valor >= MAX_LUGARES, "Mais um lugar")}
    </View>
  );
}

/** Link de texto sublinhado. */
export function LinkTexto({ texto, onPress, cor }: { texto: string; onPress: () => void; cor?: string }) {
  const { COLORS } = useTheme();
  return (
    <Pressable onPress={onPress} style={estiloToque({ alignSelf: "flex-start" })} accessibilityRole="link">
      <Text style={{ color: cor ?? COLORS.text, fontWeight: "800", textDecorationLine: "underline" }}>{texto}</Text>
    </Pressable>
  );
}

// ─── Toast ────────────────────────────────────────────────────────────────────

/** Mensagem curta em baixo, ao centro. */
export function Toast({ texto }: { texto: string | null }) {
  const { COLORS } = useTheme();
  if (!texto) return null;
  return (
    <View pointerEvents="none" style={s.toastFora}>
      <View style={[s.toast, { backgroundColor: COLORS.text }]}>
        <Ionicons name="checkmark-circle" size={18} color={COLORS.bg} />
        <Text style={{ color: COLORS.bg, fontWeight: "800", fontSize: 14 }}>{texto}</Text>
      </View>
    </View>
  );
}

/**
 * const toast = useToast();  toast.mostrar("Link copiado");
 * e pôr {toast.elemento} no `sobreposto` da PaginaMaquete.
 */
export function useToast(duracaoMs = 2200): { mostrar: (texto: string) => void; elemento: React.ReactNode } {
  const [texto, setTexto] = useState<string | null>(null);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (t.current) clearTimeout(t.current); }, []);
  const mostrar = useCallback((novo: string) => {
    if (t.current) clearTimeout(t.current);
    setTexto(novo);
    t.current = setTimeout(() => setTexto(null), duracaoMs);
  }, [duracaoMs]);
  return { mostrar, elemento: <Toast texto={texto} /> };
}

// ─── Janela (modal) ───────────────────────────────────────────────────────────

/** Janela por cima do ecrã (confirmação de envio, "Devolver com nota"…). */
export function JanelaMaquete({
  visivel,
  onFechar,
  titulo,
  children,
  aviso,
  botoes,
}: {
  visivel: boolean;
  onFechar: () => void;
  titulo: string;
  children?: React.ReactNode;
  /** Resposta a uma ação ("Link copiado."): fica sempre à vista, junto aos botões */
  aviso?: string | null;
  /** Botões no fundo (ex.: <Botao tipo="contorno" titulo="Cancelar"/> <Botao titulo="Enviar"/>) */
  botoes?: React.ReactNode;
}) {
  const { COLORS } = useTheme();
  return (
    <Modal visible={visivel} transparent animationType="fade" onRequestClose={onFechar}>
      <View style={s.janelaFundo}>
        {/* O fundo fecha; a caixa fica por cima dele (irmãos — nada de Pressables aninhados) */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onFechar} accessibilityLabel="Fechar" />
        <View style={[s.janela, { backgroundColor: COLORS.card, borderColor: COLORS.border }]}>
          <Text style={{ fontSize: 20, fontWeight: "900", color: COLORS.text, marginBottom: 12 }}>{titulo}</Text>
          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 10 }}>{children}</ScrollView>
          {!!aviso && <Text style={{ color: COLORS.text, fontSize: 14, fontWeight: "800", marginTop: 12 }}>{aviso}</Text>}
          {botoes ? <View style={{ flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 10, marginTop: 18 }}>{botoes}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

// ─── Estilos ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  banner: {
    backgroundColor: "#1C1C1E",
    paddingHorizontal: 14,
    paddingVertical: 7,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    columnGap: 14,
    rowGap: 2,
  },
  bannerTexto: { color: "#fff", fontSize: 11, fontWeight: "900", letterSpacing: 0.6 },
  bannerLinks: { flexDirection: "row", alignItems: "center", gap: 6 },
  bannerSep: { color: "#8E8E93", fontSize: 11 },
  bannerLink: { color: "#fff", fontSize: 11, fontWeight: "700", textDecorationLine: "underline" },
  toastFora: { position: "absolute", left: 0, right: 0, bottom: 28, alignItems: "center" },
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
  janela: { width: "100%", maxWidth: 520, borderRadius: 16, borderWidth: 1, padding: 20 },
});
