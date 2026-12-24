// app/produtoras/_layout.tsx
//
// WrapSheet Produção, a área da produtora. Só existe na WEB e só em português:
// na app do iPhone e do Android estas rotas mandam para o início.
//
// Sem sessão, /produtoras é a página de apresentação (pública) e os outros
// endereços passam pelo login (AppShell). Com sessão, o menu e a ficha da
// produtora estão em AreaDaProdutora.
import { Redirect, Stack } from "expo-router";
import React from "react";
import { Platform } from "react-native";

import { useAuth } from "../../src/auth/AuthContext";
import { AmbienteProducao } from "../../src/producao/contexto";
import { AreaDaProdutora } from "../../src/producao/produtora/AreaDaProdutora";
import { EcraApresentacao } from "../../src/producao/produtora/EcraApresentacao";

export default function ProdutorasLayout() {
  const { session, loading } = useAuth();
  if (Platform.OS !== "web") return <Redirect href={"/" as any} />;
  // Ainda não se sabe se há sessão: nada, para a apresentação não piscar
  if (loading) return null;
  return (
    <AmbienteProducao lingua="pt">
      {/* Sem sessão não se montam os ecrãs, que pediam logo dados à base */}
      {session ? (
        <AreaDaProdutora>
          <Stack screenOptions={{ headerShown: false }} />
        </AreaDaProdutora>
      ) : (
        <EcraApresentacao />
      )}
    </AmbienteProducao>
  );
}
