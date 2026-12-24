// src/producao/produtora/contextoFicha.tsx
//
// A ficha da produtora (nome, NIF, logótipo), lida uma vez para a área toda.
import React, { createContext, useContext } from "react";

import { useLeitura, useProducao, type Leitura } from "../contexto";
import type { FichaProdutora } from "../tipos";

const Ctx = createContext<Leitura<FichaProdutora | null> | null>(null);

export function FichaProvider({ children }: { children: React.ReactNode }) {
  const { repo } = useProducao();
  const leitura = useLeitura(() => repo.minhaProdutora(), "minha-produtora");
  return <Ctx.Provider value={leitura}>{children}</Ctx.Provider>;
}

export function useFicha(): Leitura<FichaProdutora | null> {
  const f = useContext(Ctx);
  if (!f) throw new Error("useFicha fora da área da produtora");
  return f;
}
