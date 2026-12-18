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

export default function ProducoesLayout() {
  const { session } = useAuth();
  if (Platform.OS !== "web") return <Redirect href={"/" as any} />;
  // Sem sessão o AppShell leva ao login (e volta aqui depois); até lá nada de
  // montar os ecrãs, que pediam logo dados à base sem ninguém ter entrado.
  if (!session) return null;
  return (
    <AmbienteProducao lingua="pt">
      <Head>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <Stack screenOptions={{ headerShown: false }} />
    </AmbienteProducao>
  );
}
