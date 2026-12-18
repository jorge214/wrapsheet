// app/faturar.tsx — /faturar?id=FOLHA
import React from "react";

import { EcraFaturar } from "../src/producao/tecnico/EcraFaturar";
import { SemPesquisa } from "../src/producao/tecnico/SemPesquisa";

export default function Faturar() {
  return (
    <>
      <SemPesquisa />
      <EcraFaturar />
    </>
  );
}
