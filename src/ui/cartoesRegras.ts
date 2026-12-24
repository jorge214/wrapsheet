// As contas dos cartões do editor no telemóvel (CartoesDias.tsx), à parte para
// se testarem. O que se escreve num cartão segue pelo MESMO caminho das células
// da tabela (aplicarEdicao, em app/projects/[id].tsx): aqui só se decide o que
// aparece em cada campo e onde entra um dia repetido.
import { juntarDia } from "../producao/diasPorPreencher";
import { mascararHora, normalizarHora } from "../storage/registoHoje";

/** O texto de um campo de dinheiro (sem ponto de milhares: "1.234" escrito à
 *  mão lia-se como 1,234 €): o valor escrito neste dia; "" = automático
 *  (o campo mostra então, a cinzento, o que o motor vai contar). */
export const textoDinheiro = (v: number | null | undefined): string => (v == null ? "" : (Number(v) || 0).toFixed(2).replace(".", ","));

/** O que se manda ao escrever uma hora: null = ainda não é uma hora. Num campo
 *  de duração (a hora de refeição), vazio é 00:00. */
export function horaEscrita(texto: string, duracao = false): string | null {
  const h = normalizarHora(texto);
  return h === "" && duracao ? "00:00" : h;
}

/** Já se escreveu a hora toda? (só aí segue sem se sair do campo) */
export const horaCompleta = (texto: string): boolean => /^\d{2}:\d{2}$/.test(texto) && normalizarHora(texto) === texto;

export const escreverHora = (antes: string, agora: string): string => mascararHora(agora, agora.length < antes.length);

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const maisUm = (iso: string): string => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
};

/**
 * "Repetir" um dia: as mesmas horas na primeira data livre a seguir, no lugar
 * que essa data pede (o descanso conta-se entre linhas seguidas). Na tabela a
 * cópia fica com a mesma data, para a pessoa a mudar; num cartão, dois dias
 * iguais seguidos liam-se como um engano.
 */
export function repetirDia<D extends { data: string }, P extends { dias: D[] }>(p: P & { dias: D[] }, i: number, copiar: (dia: D, data: string) => D): { p: P; indice: number } | null {
  const origem = p.dias[i];
  if (!origem?.data || !ISO.test(origem.data)) return null;
  const ocupadas = new Set(p.dias.map((d) => d.data));
  let data = maisUm(origem.data);
  while (ocupadas.has(data)) data = maisUm(data);
  const novo = { ...copiar(origem, data), data };
  const q: P = juntarDia(p, novo);
  return { p: q, indice: q.dias.indexOf(novo) };
}
