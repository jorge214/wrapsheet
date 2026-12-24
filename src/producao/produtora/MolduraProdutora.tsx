// src/producao/produtora/MolduraProdutora.tsx
//
// O menu da área da produtora: barra lateral no computador, uma linha no topo no
// telemóvel. Faz a vez da barra lateral da app do técnico, que aqui não aparece
// (ver ui/AppShell.tsx).
//
// A árvore é SEMPRE a mesma (menu, conteúdo): mudar de largura, ou esconder o
// menu, não pode desmontar o ecrã e perder o que se estava a escrever.
import { Ionicons } from "@expo/vector-icons";
import { router, usePathname } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { listProfiles } from "../../storage/profile";
import { listProjects } from "../../storage/projects";
import { useSync } from "../../sync/SyncProvider";
import { useTheme } from "../../theme/ThemeProvider";
import { SIDEBAR_WIDTH, useBreakpoint } from "../../ui/useBreakpoint";
import { WrapSheetLogo } from "../../ui/WrapSheetLogo";
import { useProducao } from "../contexto";
import { estiloToque, type NomeIcone } from "../ui/pecas";

type Item = { texto: string; curto: string; icone: NomeIcone; href: string; ativo: boolean };

/** Esta conta também tem o lado do técnico (um perfil ou uma folha)? */
function useTemTecnico(): boolean {
  const { versaoDados } = useSync();
  const [tem, setTem] = useState(false);
  useEffect(() => {
    let vivo = true;
    Promise.all([listProfiles(), listProjects()])
      .then(([perfis, folhas]) => { if (vivo) setTem(perfis.length + folhas.length > 0); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [versaoDados]);
  return tem;
}

export function MolduraProdutora({ semMenu = false, children }: { semMenu?: boolean; children: React.ReactNode }) {
  const { COLORS } = useTheme();
  const { rotas, maquete } = useProducao();
  const caminho = usePathname();
  const bp = useBreakpoint();
  const largo = bp !== "phone";
  const temTecnico = useTemTecnico();

  const naFicha = caminho === rotas.produtora;
  const nasDefinicoes = !!rotas.definicoes && (caminho === rotas.definicoes || caminho === "/produtoras/conta");
  const itens: Item[] = [
    { texto: "Produções", curto: "Produções", icone: "albums-outline", href: rotas.producoes, ativo: !naFicha && !nasDefinicoes },
    { texto: "A minha produtora", curto: "Produtora", icone: "business-outline", href: rotas.produtora, ativo: naFicha },
    ...(rotas.definicoes ? [{ texto: "Definições", curto: "Definições", icone: "settings-outline", href: rotas.definicoes, ativo: nasDefinicoes } as Item] : []),
  ];
  const abrir = (href: string) => { if (href !== caminho) router.navigate(href as any); };

  const botao = (i: Item) => (
    <Pressable
      key={i.href}
      onPress={() => abrir(i.href)}
      accessibilityRole="link"
      accessibilityLabel={i.texto}
      aria-current={i.ativo ? "page" : undefined}
      style={estiloToque(
        largo
          ? { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: i.ativo ? COLORS.bg : "transparent" }
          : { alignItems: "center", justifyContent: "center", gap: 2, minWidth: 58, minHeight: 46, borderRadius: 10, backgroundColor: i.ativo ? COLORS.bg : "transparent" }
      )}
    >
      <Ionicons name={i.icone} size={19} color={i.ativo ? COLORS.text : COLORS.sub} />
      <Text numberOfLines={1} style={{ color: i.ativo ? COLORS.text : COLORS.sub, fontSize: largo ? 15 : 11, fontWeight: i.ativo ? "800" : "600" }}>{largo ? i.texto : i.curto}</Text>
    </Pressable>
  );

  const marca = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 }}>
      <WrapSheetLogo variant="icon" size="sm" />
      <View style={{ flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ color: COLORS.text, fontSize: largo ? 18 : 15, lineHeight: largo ? 21 : 18, fontWeight: "900" }}>WrapSheet</Text>
        <Text numberOfLines={1} style={{ color: COLORS.sub, fontSize: largo ? 14 : 12, lineHeight: largo ? 18 : 15, fontWeight: "700" }}>Produção</Text>
      </View>
    </View>
  );

  const menu = semMenu ? null : largo ? (
    <View role="navigation" style={{ width: SIDEBAR_WIDTH[bp === "desktop" ? "desktop" : "tablet"], backgroundColor: COLORS.card, borderRightWidth: 1, borderRightColor: COLORS.border, paddingHorizontal: 12, paddingTop: 20, paddingBottom: 16 }}>
      <View style={{ paddingHorizontal: 8, marginBottom: 24 }}>{marca}</View>
      <View style={{ gap: 4 }}>{itens.map(botao)}</View>
      <View style={{ flex: 1 }} />
      {temTecnico && !maquete && (
        <Pressable onPress={() => router.replace("/projects")} accessibilityRole="link" style={estiloToque({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 8 })}>
          <Ionicons name="swap-horizontal-outline" size={19} color={COLORS.sub} />
          <Text style={{ color: COLORS.sub, fontSize: 15, fontWeight: "600" }}>Mudar para técnico</Text>
        </Pressable>
      )}
    </View>
  ) : (
    <View role="navigation" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, backgroundColor: COLORS.card, borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingLeft: 14, paddingRight: 8, paddingVertical: 5 }}>
      {marca}
      <View style={{ flexDirection: "row", gap: 2 }}>{itens.map(botao)}</View>
    </View>
  );

  return (
    <View style={{ flex: 1, flexDirection: largo ? "row" : "column", backgroundColor: COLORS.bg }}>
      {menu}
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
    </View>
  );
}
