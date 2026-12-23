// app/producoes/_layout.tsx
//
// WrapSheet Produção, a área da produtora. Só existe na WEB e só em português:
// na app do iPhone e do Android estas rotas mandam para o início.
import { Redirect, Stack } from "expo-router";
import Head from "expo-router/head";
import React from "react";
import { Platform } from "react-native";

import { useAuth } from "../../src/auth/AuthContext";
import { AmbienteProducao } from "../../src/producao/contexto";
import { EcraEntrada } from "../../src/producao/produtora/EcraEntrada";

export default function ProducoesLayout() {
  const { session, loading } = useAuth();
  if (Platform.OS !== "web") return <Redirect href={"/" as any} />;
  // Ainda não se sabe se há sessão: nada, para a entrada não piscar
  if (loading) return null;
  return (
    <AmbienteProducao lingua="pt">
      <Head>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      {/* Sem sessão não se montam os ecrãs, que pediam logo dados à base */}
      {session ? <Stack screenOptions={{ headerShown: false }} /> : <EcraEntrada />}
    </AmbienteProducao>
  );
}
