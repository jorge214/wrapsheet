// app/enviar.tsx — /enviar?id=FOLHA (e &so=despesas)
import React from "react";

import { EcraEnviar } from "../src/producao/tecnico/EcraEnviar";
import { SemPesquisa } from "../src/producao/tecnico/SemPesquisa";

export default function Enviar() {
  return (
    <>
      <SemPesquisa />
      <EcraEnviar />
    </>
  );
}
