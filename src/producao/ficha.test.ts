// src/producao/ficha.test.ts
import { describe, expect, it } from "vitest";

import { fichaTeste } from "./exemplosDeTeste";
import { avisosDaFicha, faltasNaFicha, fichaCompleta, fichaDoPerfil, fmtIban, fmtNif, ibanValido, nifErrado, nifValido } from "./ficha";

describe("a ficha vem do perfil", () => {
  it("usa o NIF e o IBAN que o perfil já tem, e as respostas da ficha", () => {
    const f = fichaDoPerfil({
      nome: "Ana", nif: "123 456 789", iban: "PT50 0002 0123 1234 5678 9015 4",
      faturacao: { nomeFiscal: "Ana Maria Ribeiro", morada: "Rua 1", isento53: true, dispensaRetencao: false, taxaRetencao: 25 },
    });
    expect(fichaCompleta(f)).toEqual({
      nomeFiscal: "Ana Maria Ribeiro", nif: "123456789", morada: "Rua 1", iban: "PT50000201231234567890154",
      isento53: true, dispensaRetencao: false, taxaRetencao: 25, taxaIva: 23,
    });
  });

  it("as duas perguntas de sim/não não se adivinham; a taxa é 23 % até dizerem outra", () => {
    const f = fichaDoPerfil({ nome: "Ana", nif: "123456789", iban: "PT50000201231234567890154" });
    expect(f.isento53).toBeUndefined();
    expect(f.dispensaRetencao).toBeUndefined();
    expect(f.taxaRetencao).toBe(23);
    expect(faltasNaFicha(f)).toEqual(["nomeFiscal", "morada", "isento53", "dispensaRetencao"]);
    expect(fichaCompleta(f)).toBeNull();
  });

  it("o IVA é o da folha (Madeira, Açores) e, sem ele, 23 %", () => {
    expect(fichaDoPerfil({}, 16).taxaIva).toBe(16);
    expect(fichaDoPerfil({}, 0).taxaIva).toBe(23);
    expect(fichaDoPerfil(null).taxaIva).toBe(23);
  });

  it("uma taxa de 0 % conta como escrita; negativa ou acima de 100 não", () => {
    expect(fichaDoPerfil({ faturacao: { taxaRetencao: 0 } }).taxaRetencao).toBe(0);
    expect(faltasNaFicha(fichaTeste({ taxaRetencao: 0 }))).toEqual([]);
    expect(faltasNaFicha(fichaTeste({ taxaRetencao: -1 }))).toEqual(["taxaRetencao"]);
    expect(faltasNaFicha(fichaTeste({ taxaRetencao: 101 }))).toEqual(["taxaRetencao"]);
  });
});

describe("NIF", () => {
  it("o algarismo de controlo", () => {
    // 123456789: 1×9+2×8+3×7+4×6+5×5+6×4+7×3+8×2 = 156; 156 mod 11 = 2; 11−2 = 9 ✓
    expect(nifValido("123456789")).toBe(true);
    expect(nifValido("123 456 789")).toBe(true);
    expect(nifValido("PT123456789")).toBe(true);
    // 500000000: 5×9 = 45; 45 mod 11 = 1; 11−1 = 10 → 0 ✓
    expect(nifValido("500000000")).toBe(true);
    // 200000001: 2×9 = 18; 18 mod 11 = 7; 11−7 = 4 ≠ 1
    expect(nifValido("200000001")).toBe(false);
    expect(nifValido("200000004")).toBe(true);
    expect(nifValido("12345678")).toBe(false);
    expect(nifValido("ES12345678Z")).toBe(false);
  });
});

describe("IBAN", () => {
  it("o resto 97, em Portugal e lá fora", () => {
    // Os exemplos públicos das normas de cada país
    expect(ibanValido("PT50 0002 0123 1234 5678 9015 4")).toBe(true);
    expect(ibanValido("DE89 3704 0044 0532 0130 00")).toBe(true);
    expect(ibanValido("GB82 WEST 1234 5698 7654 32")).toBe(true);
    expect(ibanValido("PT50 0002 0123 1234 5678 9015 5")).toBe(false);
    expect(ibanValido("PT50 0002 0123 1234 5678 9015")).toBe(false);
    expect(ibanValido("")).toBe(false);
  });
});

it("um NIF português com o algarismo de controlo errado recusa-se; os de outros países não", () => {
  // 200000001: 2×9 = 18, 18 mod 11 = 7, 11 − 7 = 4 → o último tinha de ser 4
  for (const n of ["200000001", "200 000 001", "PT200000001", "123456788"]) expect(nifErrado(n)).toBe(true);
  for (const n of ["200000004", "PT 500 000 000", "", null, "ES12345678Z", "FR200000001", "12345678", "1234567890"]) expect(nifErrado(n)).toBe(false);
});

it("um NIF ou um IBAN que parecem enganos avisam, mas não travam", () => {
  const f = fichaTeste({ nif: "200000001", iban: "PT50000201231234567890155" });
  expect(avisosDaFicha(f)).toEqual(["nif", "iban"]);
  expect(faltasNaFicha(f)).toEqual([]);
  expect(avisosDaFicha(fichaTeste())).toEqual([]);
});

it("escrevem-se aos grupos", () => {
  expect(fmtIban("PT50000201231234567890154")).toBe("PT50 0002 0123 1234 5678 9015 4");
  expect(fmtNif("123456789")).toBe("123 456 789");
  expect(fmtNif("ESB12345678")).toBe("ESB12345678");
  expect(fmtNif(undefined)).toBe("");
});
