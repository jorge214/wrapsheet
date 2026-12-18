// src/producao/retencao.ts
//
// O prazo para apagar os dados fiscais de uma produção FECHADA (RGPD): NIF,
// nome fiscal, morada e IBAN dos técnicos, contactos, fotografias das despesas,
// recibos e notas. Ficam os nomes, as funções, os dias e os totais.
//
// Quem apaga é a base de dados (producao_manutencao, 0012), todos os dias. Este
// número só serve para o dizer à produtora antes; um teste confirma que os dois
// são iguais.
import { localDe, partesData } from "./datas";

export const PRAZO_DADOS_MESES = 12;

/** Dias antes do fim do prazo em que se começa a avisar. */
export const AVISO_DIAS = 30;

/** O dia em que os dados fiscais se apagam: "2027-12-16" (null = não está fechada). */
export function dataDeApagar(fechadaEm: string | null | undefined): string | null {
  if (!fechadaEm) return null;
  const { a, m, d } = partesData(localDe(fechadaEm));
  const alvo = new Date(Date.UTC(a, m - 1 + PRAZO_DADOS_MESES, 1));
  // 31 de agosto + 6 meses = 28 de fevereiro, não 3 de março
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** Faltam AVISO_DIAS dias ou menos? (para lembrar de exportar) */
export function quaseAApagar(fechadaEm: string | null | undefined, hoje: string): boolean {
  const ate = dataDeApagar(fechadaEm);
  if (!ate) return false;
  return (Date.parse(ate) - Date.parse(hoje)) / 86_400_000 <= AVISO_DIAS;
}
