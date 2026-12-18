// src/export/validarDias.ts
//
// O que impede uma folha de sair: horas mal escritas, um dia sem saída, um dia
// que começa e acaba à mesma hora. Vale para o PDF (app/projects/[id].tsx) e
// para o envio a uma produção (src/producao).
import { avisoTurnoAbertoNoPdf } from "../ui/hojeTexto";

/** "08:30" → 510; null se não for uma hora */
export function parseTimeToMinutes(str: string): number | null {
  if (!str) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(str.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  if (m < 0 || m > 59) return null;
  if (h < 0 || h > 23) return null;
  return h * 60 + m;
}

type DiaAValidar = {
  data: string;
  inicio: string;
  fim: string;
  refeicaoTrabalho: string;
  jantarTrabalho: string;
  diaSemTrabalho: boolean;
  folga?: boolean;
};

/** Uma frase por problema, na língua da app ([] = a folha pode sair). */
export function problemasDosDias(dias: DiaAValidar[], cinema: boolean, t: (k: string, o?: any) => unknown): string[] {
  const erros: string[] = [];
  dias.forEach((d, idx) => {
    const labelDia = `${t("day_n", { n: idx + 1 })} (${d.data || t("export_no_date", { defaultValue: "sem data" })})`;
    if (d.diaSemTrabalho) return;
    if (cinema) {
      // Folga sem horas é descanso: nada a validar. Um dia normal sem horas
      // paga 0 — avisar antes de exportar, em vez de sair uma folha errada.
      if (d.folga && !d.inicio && !d.fim) return;
      if (!d.inicio && !d.fim) {
        erros.push(`${labelDia}: ${t("cinema_day_no_hours", { defaultValue: "sem horário preenchido" })}`);
        return;
      }
    }

    const inicioMin = parseTimeToMinutes(d.inicio);
    const fimMin = parseTimeToMinutes(d.fim);
    const refMin = parseTimeToMinutes(d.refeicaoTrabalho);
    const jantarMin = parseTimeToMinutes(d.jantarTrabalho);

    if (inicioMin === null)
      erros.push(`${labelDia}: ${t("export_bad_start", { defaultValue: "hora de início inválida" })} (${d.inicio || "—"})`);
    if (fimMin === null)
      // Entrada marcada e Saída por marcar (registo rápido): diz-se qual é o
      // dia e o que fazer, em vez de "hora de fim inválida ()". O dia
      // continua a travar a exportação, como antes.
      erros.push(
        avisoTurnoAbertoNoPdf(d, idx + 1, (k, o) => String(t(k, o as any))) ??
          `${labelDia}: ${t("export_bad_end", { defaultValue: "hora de fim inválida" })} (${d.fim || "—"})`
      );
    if (refMin === null)
      erros.push(`${labelDia}: ${t("export_bad_meal", { defaultValue: "refeição inválida" })} (${d.refeicaoTrabalho || "—"})`);
    if (jantarMin === null)
      erros.push(`${labelDia}: ${t("export_bad_dinner", { defaultValue: "jantar inválido" })} (${d.jantarTrabalho || "—"})`);

    // Fix #4: allow overnight shifts (fim < inicio) — engine handles them correctly.
    // Only reject a zero-duration day (fim === inicio).
    if (inicioMin !== null && fimMin !== null && fimMin === inicioMin) {
      erros.push(`${labelDia}: ${t("export_zero_length", { defaultValue: "a hora de início e a de fim são iguais" })}`);
    }
  });
  return erros;
}
