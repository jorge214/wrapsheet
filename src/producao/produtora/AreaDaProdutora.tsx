// src/producao/produtora/AreaDaProdutora.tsx
//
// À volta de todos os ecrãs da produtora com sessão: lê a ficha dela, põe o menu
// e, a quem ainda não a tem, pede-a antes de mais nada.
import { usePathname } from "expo-router";
import React, { useEffect } from "react";

import { useAuth } from "../../auth/AuthContext";
import { marcarArea } from "../area";
import { eDaProdutora } from "../areaRegras";
import { Carregar, Pagina } from "../ui/pecas";
import { FichaProvider, useFicha } from "./contextoFicha";
import { EcraRegisto } from "./EcraFicha";
import { MolduraProdutora } from "./MolduraProdutora";

export function AreaDaProdutora({ children }: { children: React.ReactNode }) {
  return (
    <FichaProvider>
      <Porta>{children}</Porta>
    </FichaProvider>
  );
}

function Porta({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const ficha = useFicha();
  const caminho = usePathname();
  const tem = !!ficha.dados;
  // Abrir a área é passar para este lado: da próxima vez, o site abre aqui
  // (o caminho confere-se: este ecrã pode ficar montado por baixo de outro)
  useEffect(() => {
    if (tem && user && eDaProdutora(caminho)) void marcarArea(user, "produtora");
  }, [tem, user, caminho]);

  if (tem) return <MolduraProdutora>{children}</MolduraProdutora>;
  if (ficha.dados === null) {
    // Sem ficha ainda se chega à conta (terminar a sessão, apagá-la)
    if (caminho === "/produtoras/conta") return <MolduraProdutora semMenu>{children}</MolduraProdutora>;
    return <EcraRegisto />;
  }
  return (
    <Pagina>
      <Carregar leitura={ficha}>{() => null}</Carregar>
    </Pagina>
  );
}
