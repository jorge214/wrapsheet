// src/producao/produtora/EcraEntrada.tsx
//
// /producoes sem sessão (só web, só em português): diz à produtora o que isto é
// e leva-a a criar conta ou a entrar. Antes caía no login da app do técnico, que
// não falava de produções. Depois de entrar volta ao link que abriu.
import { router } from "expo-router";
import React from "react";
import { View } from "react-native";

import { useIsWide } from "../../ui/useBreakpoint";
import { WrapSheetLogo } from "../../ui/WrapSheetLogo";
import { guardarDestino } from "../destino";
import { Ponto } from "../tecnico/comum";
import { Botao, Cabecalho, Cartao, ir, LinkTexto, Pagina, RotuloSecao } from "../ui/pecas";
import { P } from "./comum";

export function EcraEntrada() {
  const largo = useIsWide();
  const seguir = async (para: "/auth/register" | "/auth/login") => {
    const { pathname, search } = window.location;
    await guardarDestino(pathname + search);
    router.push(para as any);
  };
  return (
    <Pagina maxWidth={640}>
      <View style={{ marginBottom: 20 }}>
        <WrapSheetLogo size="sm" />
      </View>
      <Cabecalho titulo="WrapSheet Produção" subtitulo="As folhas de horas da equipa num só sítio, e a folha da frente feita sozinha." />

      <View style={{ flexDirection: largo ? "row" : "column", gap: 10 }}>
        <Botao titulo="Criar conta" onPress={() => void seguir("/auth/register")} />
        <Botao titulo="Entrar" tipo="contorno" onPress={() => void seguir("/auth/login")} />
      </View>
      <P fraco style={{ marginTop: 10 }}>Quem já usa a WrapSheet como técnico entra com a mesma conta.</P>

      <RotuloSecao texto="Como funciona" />
      <Cartao style={{ gap: 12 }}>
        <Ponto n={1} texto="Crias a produção, com os departamentos e as horas combinadas." />
        <Ponto n={2} texto="Mandas um convite a cada técnico. Ele preenche a folha na WrapSheet, com os valores dele." />
        <Ponto n={3} texto="Recebes as folhas, aprovas ou devolves com uma nota, e vês logo quanto custa a equipa." />
        <Ponto n={4} texto="Exportas a folha da frente em PDF e em Excel para a contabilidade." />
      </Cartao>

      <View style={{ marginTop: 18, gap: 12 }}>
        <LinkTexto texto="Ver com dados inventados, sem criar conta" onPress={() => ir("/maquete")} />
        <LinkTexto texto="Recebi um código de convite" onPress={() => ir("/convite")} />
      </View>
    </Pagina>
  );
}
