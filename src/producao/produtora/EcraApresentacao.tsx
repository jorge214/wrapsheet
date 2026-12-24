// src/producao/produtora/EcraApresentacao.tsx
//
// /produtoras sem sessão: o que isto é, como funciona, um exemplo para ver sem
// conta, e as duas portas (criar conta, entrar). É para aqui que se manda uma
// produtora.
//
// Os textos dizem só o que a app faz. Sem clientes, testemunhos, números nem
// preços: o preço ainda não está decidido. O que o Google lê (título, descrição
// e este texto) é escrito no HTML por scripts/pagina-produtoras.mjs: mudar uma
// frase aqui é mudá-la em textosApresentacao.json.
import { router } from "expo-router";
import Head from "expo-router/head";
import React from "react";
import { Image, Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeProvider";
import { useIsWide } from "../../ui/useBreakpoint";
import { WrapSheetLogo } from "../../ui/WrapSheetLogo";
import { Botao, Cartao, ir, LinkTexto, Pagina } from "../ui/pecas";
import { P } from "./comum";
import T from "./textosApresentacao.json";

const IMAGENS = [
  { src: "/img/produtoras-frente.png", proporcao: 1200 / 760, ...T.imagens.frente },
  { src: "/img/produtoras-aprovar.png", proporcao: 1200 / 760, ...T.imagens.aprovar },
];

export function EcraApresentacao() {
  const { COLORS } = useTheme();
  const largo = useIsWide();
  // Com area=produtora, depois de entrar (ou de criar a conta) volta para aqui
  const seguir = (para: "/auth/register" | "/auth/login") => router.push(`${para}?area=produtora` as any);
  const titulo = (texto: string) => (
    <Text role="heading" aria-level={2} style={{ color: COLORS.text, fontSize: largo ? 26 : 22, lineHeight: largo ? 32 : 28, fontWeight: "900", marginTop: 44, marginBottom: 14 }}>{texto}</Text>
  );
  const portas = (
    <View style={{ flexDirection: largo ? "row" : "column", alignItems: largo ? "center" : "stretch", gap: 12 }}>
      <Botao titulo={T.criar} larguraToda={!largo} onPress={() => seguir("/auth/register")} />
      <Botao titulo={T.entrar} tipo="contorno" larguraToda={!largo} onPress={() => seguir("/auth/login")} />
    </View>
  );
  return (
    <Pagina maxWidth={980}>
      <Head>
        <title>{T.seo.titulo}</title>
      </Head>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: largo ? 48 : 32 }}>
        <WrapSheetLogo variant="icon" size="sm" />
        <Text style={{ color: COLORS.text, fontSize: 17, fontWeight: "900" }}>WrapSheet Produção</Text>
      </View>

      <Text role="heading" aria-level={1} style={{ color: COLORS.text, fontSize: largo ? 44 : 32, lineHeight: largo ? 50 : 38, fontWeight: "900", maxWidth: 760 }}>{T.titulo}</Text>
      <Text style={{ color: COLORS.sub, fontSize: largo ? 19 : 17, lineHeight: largo ? 28 : 25, marginTop: 14, marginBottom: 24, maxWidth: 680 }}>{T.resumo}</Text>
      {portas}
      <View style={{ marginTop: 18 }}>
        <LinkTexto texto={T.exemplo} tamanho={16} onPress={() => ir("/maquete/producoes")} />
      </View>

      {titulo(T.comoFunciona)}
      <View style={{ flexDirection: largo ? "row" : "column", gap: 12 }}>
        {T.passos.map((p, i) => (
          <Cartao key={p.titulo} style={{ flex: largo ? 1 : undefined, gap: 8, padding: 20 }}>
            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: COLORS.text, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: COLORS.bg, fontSize: 15, fontWeight: "900" }}>{i + 1}</Text>
            </View>
            <Text role="heading" aria-level={3} style={{ color: COLORS.text, fontSize: 18, lineHeight: 23, fontWeight: "900" }}>{p.titulo}</Text>
            <P fraco>{p.texto}</P>
          </Cartao>
        ))}
      </View>

      {IMAGENS.map((x) => (
        <View key={x.src}>
          {titulo(x.titulo)}
          <P style={{ marginBottom: 14, maxWidth: 680 }}>{x.texto}</P>
          <Image source={{ uri: x.src }} accessibilityLabel={x.alt} resizeMode="cover" style={{ width: "100%", aspectRatio: x.proporcao, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card }} />
          <P fraco style={{ marginTop: 6 }}>{T.legenda}</P>
        </View>
      ))}

      {titulo(T.quemVe)}
      <Cartao style={{ gap: 12, padding: 20 }}>
        {T.garantias.map((g) => <P key={g}>{g}</P>)}
      </Cartao>

      {titulo(T.comecar)}
      {portas}
      <View style={{ marginTop: 20, gap: 12 }}>
        <P fraco>{T.jaTecnico}</P>
        <LinkTexto texto="Recebi um código de convite" onPress={() => ir("/convite")} />
        <LinkTexto texto="Sou técnico, quero a minha folha de horas" onPress={() => ir("/auth/register")} />
        <View style={{ flexDirection: "row", gap: 18, marginTop: 14 }}>
          <LinkTexto texto="Termos" cor={COLORS.sub} onPress={() => window.open("/terms", "_blank", "noopener")} />
          <LinkTexto texto="Privacidade" cor={COLORS.sub} onPress={() => window.open("/privacy", "_blank", "noopener")} />
        </View>
      </View>
    </Pagina>
  );
}
