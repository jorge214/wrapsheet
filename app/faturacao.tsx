// app/faturacao.tsx — /faturacao?perfil=ID
import React from "react";

import { EcraFaturacao } from "../src/producao/tecnico/EcraFaturacao";
import { SemPesquisa } from "../src/producao/tecnico/SemPesquisa";

export default function Faturacao() {
  return (
    <>
      <SemPesquisa />
      <EcraFaturacao />
    </>
  );
}
