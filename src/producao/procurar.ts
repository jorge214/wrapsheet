// src/producao/procurar.ts
//
// Procurar na lista de produções, comparar nomes de departamentos e a "equipa
// habitual" (quem já trabalhou com a mesma produtora).
import { fmtPeriodo, MESES, partesData } from "./datas";
import type { Departamento, PessoaAnterior, Producao } from "./tipos";

/** Minúsculas, sem acentos nem pontuação: "Maré Alta" encontra-se com "mare", e
 *  "Doce Lua — Natal" escrito com um hífen normal. */
const simples = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ");

/** Para comparar nomes: "iluminacao" = "Iluminação". Um nome noutro alfabeto
 *  não tem letras a–z, e compara-se como está. */
export const chaveNome = (nome: string) => simples(nome).trim() || nome.trim().toLowerCase();

/** O departamento da produção com este nome. */
export const departamentoComNome = (p: Pick<Producao, "departamentos">, nome: string): Departamento | undefined =>
  p.departamentos.find((d) => chaveNome(d.nome) === chaveNome(nome));

type Procuravel = { nome: string; produtora: string; inicio: string; fim: string; agencia?: string | null; cliente?: string | null };

/** Procurar na lista: filme, produtora, agência, cliente/produto e datas.
 *  Todas as palavras têm de aparecer; vazio = todas as produções. */
export function procurarProducoes<T extends Procuravel>(producoes: T[], texto: string): T[] {
  const palavras = simples(texto).split(/\s+/).filter(Boolean);
  if (!palavras.length) return producoes;
  return producoes.filter((p) => {
    const mes = (iso: string) => `${MESES[partesData(iso).m - 1] ?? ""} ${partesData(iso).a}`;
    const onde = simples([p.nome, p.produtora, p.agencia, p.cliente, fmtPeriodo(p.inicio, p.fim), mes(p.inicio), mes(p.fim)].filter(Boolean).join(" "));
    return palavras.every((w) => onde.includes(w));
  });
}

/** Os departamentos que se oferecem com um toque (qualquer outro escreve-se). */
export const DEPARTAMENTOS_SUGERIDOS = ["Imagem", "Iluminação", "Maquinaria", "Arte", "Guarda-roupa", "Caracterização", "Som", "Produção"];

/** Quantos lugares se juntam de uma vez, no máximo. */
export const MAX_LUGARES = 30;

// ─── Equipa habitual ──────────────────────────────────────────────────────────

export type PessoaHabitual = {
  nome: string;
  funcao: string;
  departamento: string;
  /** Em quantas produções desta produtora já esteve */
  vezes: number;
  ultima: { producao: string; fim: string };
};

const nifDe = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "");

/** É a mesma produtora? Pelo NIF, se os dois o têm; senão pelo nome. */
export function mesmaProdutora(a: { produtora: string; nif?: string | null }, b: { produtora: string; nif?: string | null }): boolean {
  const na = nifDe(a.nif), nb = nifDe(b.nif);
  if (na.length >= 9 && nb.length >= 9) return na === nb;
  return !!a.produtora.trim() && chaveNome(a.produtora) === chaveNome(b.produtora);
}

/**
 * Quem já trabalhou em produções anteriores da MESMA produtora, uma vez cada
 * pessoa, com a função e o departamento da última vez. Primeiro quem esteve em
 * mais produções. `jaPostos` = nomes que já estão nesta produção (não se
 * repetem). Só nomes e funções: nunca salários nem valores de outros trabalhos.
 */
export function equipaHabitual(
  pessoas: PessoaAnterior[],
  produtora: { produtora: string; nif?: string | null },
  jaPostos: Iterable<string> = []
): PessoaHabitual[] {
  const fora = new Set([...jaPostos].filter((n) => n.trim()).map(chaveNome));
  const porNome = new Map<string, { p: PessoaAnterior; producoes: Set<string> }>();
  for (const p of pessoas) {
    if (!p.nome?.trim() || !mesmaProdutora(p, produtora)) continue;
    const k = chaveNome(p.nome);
    if (fora.has(k)) continue;
    const ja = porNome.get(k);
    if (!ja) porNome.set(k, { p, producoes: new Set([`${p.producao}|${p.fim}`]) });
    else {
      ja.producoes.add(`${p.producao}|${p.fim}`);
      if (p.fim > ja.p.fim) ja.p = p;
    }
  }
  return [...porNome.values()]
    .map(({ p, producoes }) => ({
      nome: p.nome.trim(),
      funcao: p.funcao?.trim() ?? "",
      departamento: p.departamento?.trim() ?? "",
      vezes: producoes.size,
      ultima: { producao: p.producao, fim: p.fim },
    }))
    .sort((a, b) => b.vezes - a.vezes || b.ultima.fim.localeCompare(a.ultima.fim) || a.nome.localeCompare(b.nome, "pt"));
}

/** As sugestões para um departamento: primeiro quem já lá esteve. */
export function sugestoesPara(equipa: PessoaHabitual[], departamento: string): { doDepartamento: PessoaHabitual[]; outros: PessoaHabitual[] } {
  const k = chaveNome(departamento);
  return {
    doDepartamento: equipa.filter((p) => !!k && chaveNome(p.departamento) === k),
    outros: equipa.filter((p) => !k || chaveNome(p.departamento) !== k),
  };
}
