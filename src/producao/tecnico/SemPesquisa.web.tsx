// src/producao/tecnico/SemPesquisa.web.tsx
//
// Páginas de uma pessoa só (um convite, a ficha dela): fora dos motores de
// busca. O vercel.json manda também o cabeçalho X-Robots-Tag.
import Head from "expo-router/head";
import React from "react";

export function SemPesquisa({ titulo }: { titulo?: string }) {
  return (
    <Head>
      {titulo ? <title>{titulo}</title> : null}
      <meta name="robots" content="noindex, nofollow" />
    </Head>
  );
}
