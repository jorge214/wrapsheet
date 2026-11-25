import { describe, expect, it } from "vitest";
import { calcAll, calcDay, turnoAberto } from "./engine";
import { calcProject } from "./project";
import type { Dia, Tabela } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// TURNO ABERTO — entrada marcada, saída por marcar (registo rápido).
//
// Regra (decisão de 24/11/2026): "a saída fica vazia e o dia vale 0" até a
// saída ser marcada. Valores calculados À MÃO.
//
// Publicidade: salário/dia 220 €, H_dia 11h → hora-base 20 €
//   OT-A ×1,5 = 30 €/h · OT-B ×2 = 40 €/h · Recuperação ×3 = 60 €/h
//   descanso mínimo 11h.
// Cinema: semana de 5 dias a 900 € → dia 180 €; 11h de horário sem HE.
//
// Antes desta regra o fim vazio lia-se como 00:00 do dia seguinte: uma
// entrada às 08:12 dava HT = 15h48 → 220 + 4h48 × 30 = 364 €.
// ─────────────────────────────────────────────────────────────────────────────

function dia(data: string, inicio: string, fim: string, o: Partial<Dia> = {}): Dia {
  return {
    descricao: "Filmagem", data, continuo: false, inicio, fim,
    refeicaoTrabalho: "00:00", jantarTrabalho: "00:00", meioDia: false,
    tempoTransporteMin: 0, diaSemTrabalho: false, ...o,
  };
}

function tabelaPub(o: Partial<Tabela> = {}): Tabela {
  return {
    salarioDia: 220, H_dia: 11, descanso_min: 11,
    multHEA: 1.5, multHEB: 2.0, multHR: 3.0, limiar_A: 11, limiar_B: 18,
    ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 },
    ...o,
  };
}

function tabelaCinema(): Tabela {
  return {
    salarioSemana: 900, diasSemana: 5, horasBase: 10, descansoSemanal_h: 60, multFolga: 2,
    H_dia: 11, descanso_min: 10, limiar_HR: 10, limiar_A: 11, limiar_B: 18,
    multHEA: 1.5, multHEB: 2.0, multHR: 2.5,
    ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 },
  };
}

describe("turnoAberto: o que conta como turno aberto", () => {
  it("entrada sem saída é turno aberto; o resto não", () => {
    expect(turnoAberto(dia("2026-07-01", "08:12", ""))).toBe(true);
    expect(turnoAberto(dia("2026-07-01", "08:12", "19:40"))).toBe(false);
    expect(turnoAberto(dia("2026-07-01", "", ""))).toBe(false);
    expect(turnoAberto(dia("2026-07-01", "", "19:40"))).toBe(false);
  });
});

describe("publicidade: dia com entrada e sem saída vale 0", () => {
  it("entrada às 08:12, sem saída → 0 horas, 0 € (não 364 €)", () => {
    const c = calcDay(dia("2026-07-01", "08:12", ""), undefined, tabelaPub());
    expect(c.HT_min).toBe(0);
    expect(c.HEA_min).toBe(0);
    expect(c.HEB_min).toBe(0);
    expect(c.HR_min).toBe(0);
    expect(c.salarioDia).toBe(0);
    expect(c.totalDia).toBe(0);
  });

  it("as ajudas do dia também esperam pela saída: refeição 10 € + viatura 25 € → 0 €", () => {
    const t = tabelaPub({ ajudas: { refeicao: 10, viatura: 25, material: 0, telefone: 0, perDiem: 0 } });
    const c = calcDay(dia("2026-07-01", "08:12", ""), undefined, t);
    expect(c.ajudasTotal).toBe(0);
    expect(c.totalDia).toBe(0);
  });

  it("marcada a saída, o dia volta a valer o normal: 08:12 → 19:12 = 11h → 220 €", () => {
    // 19:12 − 08:12 = 660 min = 11h = H_dia → sem horas extra.
    const c = calcDay(dia("2026-07-01", "08:12", "19:12"), undefined, tabelaPub());
    expect(c.HT_min).toBe(660);
    expect(c.HEA_min).toBe(0);
    expect(c.totalDia).toBe(220);
  });

  it("os outros dias da folha não mudam: 220 € (dia fechado) + 0 € (dia aberto)", () => {
    // Dia 1: 08:00 → 18:00 = 10h < 11h → 220 €. Descanso até às 08:12 do dia 2
    // = 14h12 ≥ 11h → sem recuperação. Dia 2: aberto → 0 €.
    const calc = calcAll(
      [dia("2026-07-01", "08:00", "18:00"), dia("2026-07-02", "08:12", "")],
      tabelaPub(),
    );
    expect(calc[0].totalDia).toBe(220);
    expect(calc[0].HR_min).toBe(0);
    expect(calc[1].totalDia).toBe(0);
  });

  it("a recuperação do dia ANTERIOR conta com a hora real da entrada do dia aberto", () => {
    // Dia 1: 08:00 → 23:00 = 15h → OT-A = 15 − 11 = 4h × 30 = 120 €.
    // Dia 2 entra às 06:00: descanso = 7h < 11h → recuperação 4h × 60 = 240 €.
    // Dia 1 = 220 + 120 + 240 = 580 €. Dia 2 (aberto) = 0 €.
    const calc = calcAll(
      [dia("2026-07-01", "08:00", "23:00"), dia("2026-07-02", "06:00", "")],
      tabelaPub(),
    );
    expect(calc[0].HEA_min).toBe(240);
    expect(calc[0].HR_min).toBe(240);
    expect(calc[0].totalDia).toBe(580);
    expect(calc[1].totalDia).toBe(0);
  });

  it("o dia aberto não gera recuperação para o dia seguinte", () => {
    // Dia 1 aberto às 20:00; dia 2 08:00 → 18:00 = 10h → 220 €. Sem saída no
    // dia 1 não se sabe o descanso: 0 € no dia 1, nada de recuperação.
    const calc = calcAll(
      [dia("2026-07-01", "20:00", ""), dia("2026-07-02", "08:00", "18:00")],
      tabelaPub(),
    );
    expect(calc[0].HR_min).toBe(0);
    expect(calc[0].totalDia).toBe(0);
    expect(calc[1].totalDia).toBe(220);
  });
});

describe("cinema: dia com entrada e sem saída vale 0", () => {
  it("semana com 4 dias fechados (180 € cada) e a sexta aberta → bruto 720 €", () => {
    // Seg–Qui 08:00 → 19:00 = 11h = horário → 180 € cada, sem HE. Entre dias:
    // 19:00 → 08:00 = 13h ≥ 10h → sem recuperação diária. Sexta aberta → 0 €.
    // Sem início da semana seguinte, não há recuperação entre semanas.
    const dias = [
      dia("2026-07-06", "08:00", "19:00"),
      dia("2026-07-07", "08:00", "19:00"),
      dia("2026-07-08", "08:00", "19:00"),
      dia("2026-07-09", "08:00", "19:00"),
      dia("2026-07-10", "08:12", ""),
      dia("2026-07-11", "", "", { descricao: "FOLGA", folga: true }),
      dia("2026-07-12", "", "", { descricao: "FOLGA", folga: true }),
    ];
    const r = calcProject({
      formato: "cinema", dias, tabela: tabelaCinema(),
      fiscal: { IRS_percent: 0, IVA_percent: 0 },
    });
    expect(r.calc[4].totalDia).toBe(0);
    expect(r.calc[4].salarioDia).toBe(0);
    expect(r.semana?.HR_valor).toBe(0);
    expect(r.totais.ValorBruto).toBe(4 * 180);
  });

  it("folga com entrada e sem saída continua a ser descanso (0 €), não folga trabalhada", () => {
    const d = dia("2026-07-11", "09:00", "", { descricao: "FOLGA", folga: true });
    const c = calcDay(d, undefined, tabelaCinema());
    expect(c.totalDia).toBe(0);
    expect(c.descanso).toBe(true);
  });
});
