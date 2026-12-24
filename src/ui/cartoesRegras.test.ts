import { describe, expect, it } from "vitest";

import { escreverHora, horaCompleta, horaEscrita, repetirDia, textoDinheiro } from "./cartoesRegras";

describe("os campos de um cartão", () => {
  it("dinheiro: vazio é automático, 0 é um 0 escrito", () => {
    expect(textoDinheiro(undefined)).toBe("");
    expect(textoDinheiro(0)).toBe("0,00");
    expect(textoDinheiro(12.5)).toBe("12,50");
    expect(textoDinheiro(1234)).toBe("1234,00");
  });

  it("horas: só seguem quando estão completas; ao sair, completam-se", () => {
    let t = "";
    for (const c of "0830") { t = escreverHora(t, t + c); }
    expect(t).toBe("08:30");
    expect(horaCompleta("08:3")).toBe(false);
    expect(horaCompleta("08:30")).toBe(true);
    expect(horaCompleta("29:00")).toBe(false);
    expect(horaEscrita("8")).toBe("08:00");
    expect(horaEscrita("")).toBe(""); // saída por marcar
    expect(horaEscrita("", true)).toBe("00:00"); // sem hora de refeição
  });
});

describe("repetir um dia", () => {
  const p = { dias: [{ data: "2026-11-30", x: 1 }, { data: "2026-12-01", x: 2 }, { data: "2026-12-04", x: 3 }] };
  const copiar = <D extends object>(d: D): D => ({ ...d });

  it("vai para a primeira data livre, no sítio dela", () => {
    const r = repetirDia(p, 0, copiar)!;
    expect(r.p.dias).toEqual([p.dias[0], p.dias[1], { data: "2026-12-02", x: 1 }, p.dias[2]]);
    expect(r.indice).toBe(2);
    expect(p.dias).toHaveLength(3);
  });

  it("o último vai para o fim; sem data não se repete", () => {
    expect(repetirDia(p, 2, copiar)!.p.dias.map((d) => d.data)).toEqual(["2026-11-30", "2026-12-01", "2026-12-04", "2026-12-05"]);
    expect(repetirDia({ dias: [{ data: "" }] }, 0, copiar)).toBeNull();
  });
});
