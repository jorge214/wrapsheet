// src/producao/nomes.ts
//
// O convite era para esta pessoa? Compara o nome que a produtora escreveu no
// lugar com o de quem aceitou, sem olhar a maiúsculas, acentos ou espaços.
import type { Lugar } from "./tipos";

const palavras = (s: string | null | undefined) =>
  String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** "Ana Ribeiro" e "Ana Maria Ribeiro" podem ser a mesma pessoa: basta que um
 *  dos nomes caiba no outro. Sem um dos dois não há o que comparar. */
export function podeSerAMesma(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = palavras(a), y = palavras(b);
  if (!x.length || !y.length) return true;
  const [curto, longo] = x.length <= y.length ? [x, y] : [y, x];
  return curto.every((p) => longo.includes(p));
}

/** Quem aceitou, se não parece ser quem a produtora esperava (null = tudo bem).
 *  Depois da aprovação já não se pergunta: a produtora viu a folha. */
export function aceitePorOutra(l: Pick<Lugar, "estado" | "nome" | "aceitePor" | "envio" | "conviteFechado">): string | null {
  if (l.conviteFechado || !["aceite", "enviada", "devolvida"].includes(l.estado)) return null;
  const quem = (l.envio?.folha.perfil.nome || l.aceitePor)?.trim();
  return quem && !podeSerAMesma(l.nome, quem) ? quem : null;
}
