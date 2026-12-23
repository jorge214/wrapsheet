// src/producao/ficha.ts
//
// A FICHA DE FATURAÇÃO do técnico: preenche-se uma vez e serve para todas as
// produções. Vive no perfil dele (o NIF e o IBAN são os que o perfil já tinha;
// o resto é o campo novo `faturacao`, aditivo no blob) e só chega a uma
// produtora dentro de um envio.
import { REGRAS_FISCAIS, taxaIvaDaFolha } from "./fiscal";
import type { FichaFaturacao } from "./tipos";

/** O que se guarda em Profile.faturacao. As duas perguntas de sim/não não têm
 *  valor por omissão: adivinhar o regime de alguém é cobrar-lhe IVA a mais ou a
 *  menos. A taxa tem (23 %). */
export type FichaPerfil = {
  nomeFiscal?: string;
  morada?: string;
  isento53?: boolean;
  dispensaRetencao?: boolean;
  taxaRetencao?: number;
};

type PerfilComFicha = { nome?: string; nif?: string; iban?: string; faturacao?: FichaPerfil } | null | undefined;

export const soAlgarismos = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "");
const semEspacos = (s: string | null | undefined) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** A ficha com o que o perfil já tem. `ivaDaFolha` = a taxa de IVA da folha
 *  (Madeira e Açores não são 23 %). */
export function fichaDoPerfil(p: PerfilComFicha, ivaDaFolha?: number): Partial<FichaFaturacao> {
  const f = p?.faturacao ?? {};
  const taxa = Number(f.taxaRetencao);
  return {
    nomeFiscal: f.nomeFiscal?.trim() || undefined,
    nif: p?.nif?.trim() || undefined,
    morada: f.morada?.trim() || undefined,
    iban: p?.iban?.trim() || undefined,
    isento53: typeof f.isento53 === "boolean" ? f.isento53 : undefined,
    dispensaRetencao: typeof f.dispensaRetencao === "boolean" ? f.dispensaRetencao : undefined,
    taxaRetencao: f.taxaRetencao != null && Number.isFinite(taxa) ? taxa : REGRAS_FISCAIS.retencaoPorOmissao,
    taxaIva: taxaIvaDaFolha(ivaDaFolha),
  };
}

export type CampoFicha = keyof FichaFaturacao;

/** Os campos que faltam ou que não servem (a base de dados recusa-os também). */
export function faltasNaFicha(f: Partial<FichaFaturacao>): CampoFicha[] {
  const falta: CampoFicha[] = [];
  if (!f.nomeFiscal?.trim()) falta.push("nomeFiscal");
  if (!/^[A-Z0-9]{5,20}$/.test(semEspacos(f.nif))) falta.push("nif");
  if (!f.morada?.trim()) falta.push("morada");
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{8,30}$/.test(semEspacos(f.iban))) falta.push("iban");
  if (typeof f.isento53 !== "boolean") falta.push("isento53");
  if (typeof f.dispensaRetencao !== "boolean") falta.push("dispensaRetencao");
  const t = Number(f.taxaRetencao);
  if (f.taxaRetencao == null || !Number.isFinite(t) || t < 0 || t > 100) falta.push("taxaRetencao");
  return falta;
}

/** Uma ficha sem faltas, pronta a seguir num envio (null = ainda falta algo). */
export function fichaCompleta(f: Partial<FichaFaturacao>): FichaFaturacao | null {
  if (faltasNaFicha(f).length) return null;
  return {
    nomeFiscal: f.nomeFiscal!.trim(),
    nif: semEspacos(f.nif),
    morada: f.morada!.trim(),
    iban: semEspacos(f.iban),
    isento53: f.isento53!,
    dispensaRetencao: f.dispensaRetencao!,
    taxaRetencao: Number(f.taxaRetencao),
    taxaIva: taxaIvaDaFolha(f.taxaIva),
  };
}

/** NIF português: 9 algarismos com o último de controlo. */
export function nifValido(nif: string | null | undefined): boolean {
  const d = soAlgarismos(nif);
  if (d.length !== 9 || d !== semEspacos(nif).replace(/^PT/, "")) return false;
  const soma = [...d.slice(0, 8)].reduce((s, c, i) => s + Number(c) * (9 - i), 0);
  const resto = 11 - (soma % 11);
  return Number(d[8]) === (resto >= 10 ? 0 : resto);
}

/** Um NIF português com o algarismo de controlo errado: 9 algarismos, com ou sem
 *  "PT", é de certeza um engano, e recusa-se. Os de outros países (letras, outra
 *  sigla, outro tamanho) passam, só com um aviso. */
export const nifErrado = (nif: string | null | undefined): boolean => /^(PT)?\d{9}$/.test(semEspacos(nif)) && !nifValido(nif);

/** IBAN (qualquer país): comprimento razoável e o resto 97 da norma. */
export function ibanValido(iban: string | null | undefined): boolean {
  const s = semEspacos(iban);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  if (s.startsWith("PT") && s.length !== 25) return false;
  let resto = 0;
  for (const c of s.slice(4) + s.slice(0, 4)) {
    const v = /\d/.test(c) ? c : String(c.charCodeAt(0) - 55);
    for (const x of v) resto = (resto * 10 + Number(x)) % 97;
  }
  return resto === 1;
}

/** Campos preenchidos que parecem enganos. Só avisa, não trava: há NIF de
 *  outros países, e quem sabe se está certo é a pessoa. (Um NIF português
 *  errado recusa-se nos formulários: ver nifErrado.) */
export function avisosDaFicha(f: Partial<FichaFaturacao>): ("nif" | "iban")[] {
  const out: ("nif" | "iban")[] = [];
  if (f.nif && !nifValido(f.nif)) out.push("nif");
  if (f.iban && !ibanValido(f.iban)) out.push("iban");
  return out;
}

/** "PT50000201231234567890154" → "PT50 0002 0123 1234 5678 9015 4" */
export const fmtIban = (iban: string | null | undefined) => semEspacos(iban).replace(/(.{4})(?=.)/g, "$1 ");

/** "200000001" → "200 000 001" (só os portugueses; os outros ficam como estão) */
export function fmtNif(nif: string | null | undefined): string {
  const s = semEspacos(nif);
  return /^\d{9}$/.test(s) ? s.replace(/(\d{3})(?=\d)/g, "$1 ") : s;
}
