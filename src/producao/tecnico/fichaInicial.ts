// src/producao/tecnico/fichaInicial.ts
//
// Com que é que o formulário da ficha de faturação abre. Quem tem dois perfis
// é a mesma pessoa nas Finanças: se este perfil ainda não tem ficha e outro tem,
// vem a desse, por confirmar.
import { fichaDoPerfil, type FichaPerfil } from "../ficha";
import type { FichaFaturacao } from "../tipos";

type PerfilDaFicha = { id: string; nome?: string; funcao?: string; nif?: string; iban?: string; faturacao?: FichaPerfil };

export function fichaInicial(perfil: PerfilDaFicha, perfis: PerfilDaFicha[]): { ficha: Partial<FichaFaturacao>; de?: PerfilDaFicha } {
  const de = perfil.faturacao ? undefined : perfis.find((p) => p.id !== perfil.id && p.faturacao);
  if (!de) return { ficha: fichaDoPerfil(perfil) };
  return { de, ficha: fichaDoPerfil({ nif: perfil.nif?.trim() || de.nif, iban: perfil.iban?.trim() || de.iban, faturacao: de.faturacao }) };
}
