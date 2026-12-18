// src/producao/datas.ts
//
// Datas da área de Produção. Sem toLocaleString: o Hermes (o motor da app no
// telemóvel) não as formata. Um dia é texto ("2026-11-23") e trata-se como
// texto; só os instantes (envios) passam por Date, para a hora local.
//
// A área da produtora é só em português. O técnico pode ter a app noutra
// língua: as funções com `lang` dão meses em português a quem usa português e
// datas em algarismos às outras línguas.

const MESES_CURTOS = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
export const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export const ePortugues = (lang?: string) => !lang || /^pt/i.test(lang);

export function partesData(iso: string): { a: number; m: number; d: number } {
  const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return { a, m, d };
}

const dois = (n: number) => String(n).padStart(2, "0");

/** "2026-11-23" existe mesmo no calendário? ("2026-02-30" não) */
export function dataValida(iso: string | null | undefined): boolean {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const { a, m, d } = partesData(iso);
  const t = new Date(Date.UTC(a, m - 1, d));
  return t.getUTCFullYear() === a && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** "2026-11-23" → "23 nov." (noutra língua: "23/11") */
export function fmtDiaMes(iso: string, lang?: string): string {
  const { m, d } = partesData(iso);
  return ePortugues(lang) ? `${d} ${MESES_CURTOS[m - 1] ?? ""}` : `${dois(d)}/${dois(m)}`;
}

/** "2026-11-23" → "23/11/2026" */
export function fmtData(iso: string): string {
  const { a, m, d } = partesData(iso);
  return `${dois(d)}/${dois(m)}/${a}`;
}

/** "23 a 27 nov. 2026" · "30 nov. a 2 dez. 2026" · com anos diferentes, os dois.
 *  Noutra língua: "23/11/2026 – 27/11/2026". */
export function fmtPeriodo(inicio: string, fim: string, lang?: string): string {
  if (!ePortugues(lang)) return inicio === fim ? fmtData(inicio) : `${fmtData(inicio)} – ${fmtData(fim)}`;
  const i = partesData(inicio), f = partesData(fim);
  if (i.a !== f.a) return `${fmtDiaMes(inicio)} ${i.a} a ${fmtDiaMes(fim)} ${f.a}`;
  if (i.m !== f.m) return `${fmtDiaMes(inicio)} a ${fmtDiaMes(fim)} ${f.a}`;
  if (i.d === f.d) return `${fmtDiaMes(inicio)} ${f.a}`;
  return `${i.d} a ${f.d} ${MESES_CURTOS[f.m - 1]} ${f.a}`;
}

/** Por extenso, para a descrição do recibo: "23 a 27 de novembro de 2026". */
export function fmtPeriodoExtenso(inicio: string, fim: string): string {
  const i = partesData(inicio), f = partesData(fim);
  const mes = (x: { m: number }) => MESES[x.m - 1] ?? "";
  if (i.a !== f.a) return `${i.d} de ${mes(i)} de ${i.a} a ${f.d} de ${mes(f)} de ${f.a}`;
  if (i.m !== f.m) return `${i.d} de ${mes(i)} a ${f.d} de ${mes(f)} de ${f.a}`;
  if (i.d === f.d) return `${i.d} de ${mes(i)} de ${i.a}`;
  return `${i.d} a ${f.d} de ${mes(f)} de ${f.a}`;
}

/** A hora local de um instante ("2026-11-27T21:05:00Z" ou, na maquete,
 *  "2026-11-27T21:05") no formato YYYY-MM-DDTHH:MM. */
export function localDe(instante: string): string {
  const t = new Date(instante);
  if (isNaN(t.getTime())) return String(instante).slice(0, 16);
  return agoraIso(t);
}

/** "27 nov., 21:05" (noutra língua: "27/11/2026, 21:05") */
export function fmtDataHora(instante: string, lang?: string): string {
  const iso = localDe(instante);
  const hora = iso.slice(11, 16);
  const dia = ePortugues(lang) ? fmtDiaMes(iso) : fmtData(iso);
  return hora ? `${dia}, ${hora}` : dia;
}

/** O dia local de um instante, "27/11/2026". */
export const fmtDiaDe = (instante: string) => fmtData(localDe(instante));

/** Agora, em hora local: "YYYY-MM-DDTHH:MM". */
export function agoraIso(d: Date = new Date()): string {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** Hoje, em hora local: "YYYY-MM-DD". */
export const hojeIso = (d: Date = new Date()) => agoraIso(d).slice(0, 10);

export function somarDias(iso: string, n: number): string {
  const { a, m, d } = partesData(iso);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** "23/11/2026", "23-11-26" ou "2026-11-23" → "2026-11-23" (null = não é uma data). */
export function lerData(txt: string): string | null {
  const t = String(txt ?? "").trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  const pt = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{2}|\d{4})$/.exec(t);
  const r = iso
    ? `${iso[1]}-${dois(Number(iso[2]))}-${dois(Number(iso[3]))}`
    : pt
      ? `${pt[3].length === 2 ? "20" + pt[3] : pt[3]}-${dois(Number(pt[2]))}-${dois(Number(pt[1]))}`
      : "";
  return dataValida(r) ? r : null;
}

/** Período para filtrar a folha da frente (datas inclusivas). */
export type Periodo = { de: string; ate: string; rotulo: string };

/** Semanas (segunda a domingo) que a produção toca, cortadas às datas dela.
 *  Rótulo: "Semana de 23 a 27 nov.". */
export function periodosDaProducao(p: { inicio: string; fim: string }): Periodo[] {
  const out: Periodo[] = [];
  if (!dataValida(p.inicio) || !dataValida(p.fim) || p.fim < p.inicio) return out;
  let de = p.inicio;
  while (de <= p.fim && out.length < 60) {
    const { a, m, d } = partesData(de);
    const diaSemana = new Date(Date.UTC(a, m - 1, d)).getUTCDay(); // 0 = domingo
    const domingo = somarDias(de, diaSemana === 0 ? 0 : 7 - diaSemana);
    const ate = domingo < p.fim ? domingo : p.fim;
    out.push({ de, ate, rotulo: `Semana de ${fmtPeriodo(de, ate).replace(/ \d{4}$/, "")}` });
    de = somarDias(ate, 1);
  }
  return out;
}
