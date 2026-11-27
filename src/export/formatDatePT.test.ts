import { describe, expect, it } from "vitest";
import { formatDatePT } from "./buildPdfHtml";

// formatDatePT recebe o DIA da linha ("AAAA-MM-DD") e devolve "DD/MM/AAAA".
// Antes lia-o como instante UTC (new Date("2026-11-25")), e a oeste de
// Greenwich (Brasil, Américas) a folha e o PDF mostravam a VÉSPERA. Aqui fica
// o contrato, que tem de valer em qualquer fuso.
describe("formatDatePT", () => {
  it("o dia da linha é o dia que se mostra", () => {
    expect(formatDatePT("2026-11-25")).toBe("25/11/2026");
    expect(formatDatePT("2026-01-01")).toBe("01/01/2026");
    expect(formatDatePT("2026-12-31")).toBe("31/12/2026");
  });
  it("vazio dá vazio; lixo volta como veio", () => {
    expect(formatDatePT("")).toBe("");
    expect(formatDatePT(undefined)).toBe("");
    expect(formatDatePT("ontem")).toBe("ontem");
  });
});
