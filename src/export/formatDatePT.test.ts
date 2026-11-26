import { describe, expect, it } from "vitest";
import { formatDatePT } from "./buildPdfHtml";
import { edicaoServeALinha } from "./edicaoDaLinha";

// formatDatePT recebe o DIA da linha ("AAAA-MM-DD") e devolve "DD/MM/AAAA".
// Antes lia-o como instante UTC (new Date("2026-11-25")), e a oeste de
// Greenwich (Brasil, Américas) a folha e o PDF mostravam a VÉSPERA. A prova
// em fuso horário real corre em scripts à parte (TZ=America/Sao_Paulo); aqui
// fica o contrato, que tem de valer em qualquer fuso.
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
  it("a edição só serve a linha do mesmo dia", () => {
    const dias = [{ data: "2026-11-23" }, { data: "2026-11-24" }, { data: "2026-11-25" }];
    // a folha tinha [24, 25]; a app tem agora [23, 24, 25]: a edição do 25 com o índice velho 1
    expect(edicaoServeALinha(dias, 1, "25/11/2026")).toBe(false);
    expect(edicaoServeALinha(dias, 2, "25/11/2026")).toBe(true);
  });
});
