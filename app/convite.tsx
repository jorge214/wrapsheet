// app/convite.tsx — /convite?c=KQZTMA
//
// O convite de uma produção (src/producao/tecnico). Quem cria conta por causa
// dele faz o primeiro perfil ali mesmo: aceite o convite, as três perguntas da
// primeira entrada já não fazem falta.
import React from "react";

import { useProducao } from "../src/producao/contexto";
import { EcraConvite } from "../src/producao/tecnico/EcraConvite";
import { SemPesquisa } from "../src/producao/tecnico/SemPesquisa";
import { useSync } from "../src/sync/SyncProvider";

export default function Convite() {
  const { fecharPrimeiraEntrada } = useSync();
  const { t } = useProducao();
  return (
    <>
      <SemPesquisa titulo={t("convite.pagina")} />
      <EcraConvite aoAceitar={fecharPrimeiraEntrada} />
    </>
  );
}
