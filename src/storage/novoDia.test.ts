import { describe, expect, it } from "vitest";
import { horasPorOmissao, novaFolga, novoDia } from "./novoDia";

// O dia novo, num sítio só (storage/novoDia.ts). Os valores esperados são os
// que estavam escritos à mão nos três sítios de onde saíram a 25/11/2026 —
// defaultDia e cinemaWeekDias (projects.ts) e o "ws:addDay" do editor
// (app/projects/[id].tsx) — copiados para aqui tal e qual, chave a chave:
//   publicidade 08:00–18:00 (10 h); cinema 08:00–19:00 (11 h de horário =
//   10 h de trabalho + 1 h de refeição, sem extras); refeição e jantar
//   trabalhados "00:00"; transporte 0; ajudas a 0 (só entram quando
//   negociadas); horas extra sem override; feriado só no cinema da região PT.
// novoDiaFolhas.test.ts prova o mesmo de fora, com a folha criada a sério.

// O objeto que o "ws:addDay" do editor montava (publicidade), por esta ordem.
const ADD_DAY_PUBLICIDADE = {
  descricao: "Filmagem",
  data: "2026-11-26", continuo: false, inicio: "08:00", refeicaoTrabalho: "00:00",
  jantarTrabalho: "00:00", fim: "18:00", meioDia: false,
  tempoTransporteMin: 0, diaSemTrabalho: false,
  ajRefeicao: 0, ajViatura: 0, ajTelefone: 0, ajMaterial: 0, ajPerDiem: 0,
};

describe("o dia novo de uma folha", () => {
  it("publicidade: 08:00–18:00, tudo o resto a zeros — igual ao que o editor montava", () => {
    const d = novoDia("2026-11-26", { descricao: "Filmagem" });
    expect(d).toEqual(ADD_DAY_PUBLICIDADE);
    // a ordem das chaves é a que fica gravada (o editor compara linhas pelo JSON)
    expect(JSON.stringify(d)).toBe(JSON.stringify(ADD_DAY_PUBLICIDADE));
  });

  it("cinema: só muda o fim, 19:00", () => {
    const d = novoDia("2026-11-26", { descricao: "Filmagem", cinema: true, regiaoPT: true });
    expect(d).toEqual({ ...ADD_DAY_PUBLICIDADE, fim: "19:00" });
    expect(JSON.stringify(d)).toBe(JSON.stringify({ ...ADD_DAY_PUBLICIDADE, fim: "19:00" }));
  });

  it("as horas por omissão de cada formato", () => {
    expect(horasPorOmissao(false)).toEqual({ inicio: "08:00", fim: "18:00" });
    expect(horasPorOmissao(true)).toEqual({ inicio: "08:00", fim: "19:00" });
  });

  it("feriado: só no cinema, só na região PT, só num feriado obrigatório", () => {
    // 8/12/2026 = Imaculada Conceição (nacional); 13/06/2026 = Santo António (só Lisboa, não é nacional)
    expect(novoDia("2026-12-08", { descricao: "Filmagem", cinema: true, regiaoPT: true }).feriado).toBe(true);
    expect(JSON.stringify(novoDia("2026-12-08", { descricao: "Filmagem", cinema: true, regiaoPT: true }))).toBe(
      JSON.stringify({ ...ADD_DAY_PUBLICIDADE, data: "2026-12-08", fim: "19:00", feriado: true })
    );
    expect("feriado" in novoDia("2026-12-08", { descricao: "Filmagem", cinema: true, regiaoPT: false })).toBe(false);
    expect("feriado" in novoDia("2026-12-08", { descricao: "Filmagem", regiaoPT: true })).toBe(false);
    expect("feriado" in novoDia("2026-06-13", { descricao: "Filmagem", cinema: true, regiaoPT: true })).toBe(false);
  });

  it("com horas escritas (o registo rápido): entram tal e qual, e a Saída vazia fica VAZIA", () => {
    const d = novoDia("2026-11-26", { descricao: "Filmagem", inicio: "08:12", fim: "" });
    expect(d).toEqual({ ...ADD_DAY_PUBLICIDADE, inicio: "08:12", fim: "" });
  });

  it("a linha de folga de uma semana de cinema: sem horas, marcada folga, nunca feriado", () => {
    // 25/12/2027 é sábado e feriado: a linha é folga e mais nada
    const f = novaFolga("2027-12-25", "FOLGA");
    const esperado = { ...ADD_DAY_PUBLICIDADE, descricao: "FOLGA", data: "2027-12-25", inicio: "", fim: "", folga: true };
    expect(f).toEqual(esperado);
    expect(JSON.stringify(f)).toBe(JSON.stringify(esperado));
  });
});
