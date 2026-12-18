// app/maquete/_layout.tsx
//
// MAQUETE "WrapSheet Produção": os mesmos ecrãs da app a sério, com dados
// inventados em memória (src/maquete) e sem precisar de conta. Nada é gravado.
//
// Só existe na WEB: a área da produtora nunca aparece na app do iPhone/Android
// (regras 3.1.2 e 2.3.10 da Apple), por isso fora da web estas rotas mandam
// para o início. O AppShell deixa /maquete aberto sem sessão e sem a barra
// lateral; a faixa do topo faz a vez dela.
import { Redirect, Stack } from "expo-router";
import Head from "expo-router/head";
import React from "react";
import { Platform, View } from "react-native";

import { ambienteMaquete } from "../../src/maquete/ambiente";
import { FaixaMaquete } from "../../src/maquete/FaixaMaquete";
import { AmbienteProducao } from "../../src/producao/contexto";

export default function MaqueteLayout() {
  if (Platform.OS !== "web") return <Redirect href={"/" as any} />;
  return (
    <AmbienteProducao ambiente={ambienteMaquete} lingua="pt">
      {/* Maquete: fora dos motores de busca. Isto só entra depois do JS correr
          (o HTML estático traz o "index, follow" do +html.tsx), por isso o
          vercel.json manda também o cabeçalho X-Robots-Tag para /maquete. */}
      <Head>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <View style={{ flex: 1 }}>
        <FaixaMaquete />
        <View style={{ flex: 1 }}>
          <Stack screenOptions={{ headerShown: false }} />
        </View>
      </View>
    </AmbienteProducao>
  );
}
