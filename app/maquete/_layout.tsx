// app/maquete/_layout.tsx
//
// MAQUETE "WrapSheet Produção": só existe na WEB. A área da produtora nunca
// aparece na app do iPhone/Android (regras 3.1.2 e 2.3.10 da Apple), por isso
// fora da web estas rotas mandam para o início.
//
// Dados de exemplo, em memória (src/maquete/estado.ts): nada é gravado.
// O AppShell deixa /maquete aberto sem sessão e sem a barra lateral.
import Head from "expo-router/head";
import { Redirect, Stack } from "expo-router";
import React from "react";
import { Platform } from "react-native";

export default function MaqueteLayout() {
  if (Platform.OS !== "web") return <Redirect href={"/" as any} />;
  return (
    <>
      {/* Maquete: fora dos motores de busca. Isto só entra depois do JS correr
          (o HTML estático traz o "index, follow" do +html.tsx), por isso o
          vercel.json manda também o cabeçalho X-Robots-Tag para /maquete. */}
      <Head>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
