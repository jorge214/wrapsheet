// A marca do registo rápido (/hoje) numa linha de dia: QUANDO a Entrada e a
// Saída foram escritas por lá. Vive DENTRO do dia (`dia.registo`), no blob
// JSON da folha — sem coluna nova na base de dados, e uma app antiga que leia
// a mesma folha ignora-a e devolve-a intacta (o dia é copiado inteiro).
//
// Serve para uma coisa: distinguir as horas que vieram do registo rápido das
// que foram escritas à mão na folha (essas não se substituem sem perguntar —
// ver registoHoje.ts). Não entra em nenhuma conta nem sai no PDF.
//
// Uma CÓPIA de um dia (duplicar o dia, a folha, a semana seguinte, para outro
// perfil) nunca leva a marca: as horas da cópia são as de outro dia, ninguém
// as registou ali. Módulo puro, sem dependências (como exemploMarca.ts).

export type RegistoDia = {
  /** Instante (ISO) em que a Entrada foi escrita pelo registo rápido */
  entradaEm?: string;
  /** Instante (ISO) em que a Saída foi escrita pelo registo rápido */
  saidaEm?: string;
};

/** A linha tem a marca do registo rápido (Entrada, Saída ou as duas)? */
export function temRegisto(dia: unknown): boolean {
  const r = (dia as { registo?: RegistoDia } | null | undefined)?.registo;
  return !!r && typeof r === "object" && !!(r.entradaEm || r.saidaEm);
}

/** O mesmo dia, sem a marca (o próprio, se não a tinha). Para as cópias. */
export function semRegisto<T extends object>(dia: T): T {
  if (!dia || typeof dia !== "object" || !("registo" in dia)) return dia;
  const { registo: _marca, ...resto } = dia as T & { registo?: unknown };
  return resto as T;
}

/** Os dias de uma folha copiada: nenhum leva a marca. */
export function diasSemRegisto<T extends object>(dias: readonly T[] | undefined | null): T[] {
  return Array.isArray(dias) ? dias.map((d) => semRegisto(d)) : [];
}
