// src/producao/tecnico/valores.test.ts
import { describe, expect, it } from "vitest";

import { escreverValor, lerPercentagem, lerRecibo, lerValor } from "./valores";

describe("ler um valor escrito à mão", () => {
  it("com vírgula ou com ponto nos cêntimos", () => {
    expect(lerValor("12,50")).toBe(12.5);
    expect(lerValor("12.50")).toBe(12.5);
    expect(lerValor("12,5")).toBe(12.5);
    expect(lerValor("12")).toBe(12);
    expect(lerValor("0")).toBe(0);
    expect(lerValor(" 18,00 € ")).toBe(18);
  });

  it("com os milhares separados", () => {
    expect(lerValor("1 234,5")).toBe(1234.5);
    expect(lerValor("1 234,50")).toBe(1234.5);
    expect(lerValor("1.234,50")).toBe(1234.5);
    expect(lerValor("1,234.50")).toBe(1234.5);
    expect(lerValor("12.345.678,90")).toBeNull(); // acima do máximo
    expect(lerValor("1.234")).toBe(1234); // três casas não são cêntimos
  });

  it("o que não se percebe não se adivinha", () => {
    for (const t of ["", "  ", "abc", "-5", "1,234", "12,345", "1.23.4", "12,50,1", "1 23", "12 euros"]) expect(lerValor(t), t).toBeNull();
  });
});

it("a taxa de retenção", () => {
  expect(lerPercentagem("11,5")).toBe(11.5);
  expect(lerPercentagem("25 %")).toBe(25);
  expect(lerPercentagem("0")).toBe(0);
  expect(lerPercentagem("100")).toBe(100);
  for (const t of ["", "101", "-1", "vinte", "11,555"]) expect(lerPercentagem(t), t).toBeNull();
});

it("escrever para colar no Portal: vírgula, dois algarismos, sem milhares", () => {
  expect(escreverValor(1234.5)).toBe("1234,50");
  expect(escreverValor(0)).toBe("0,00");
  expect(escreverValor(null)).toBe("");
  expect(lerValor(escreverValor(1010.91))).toBe(1010.91);
});

describe("os valores do recibo", () => {
  it("o total é base + IVA − retenção", () => {
    // 1000 + 23 % de IVA (230) − 25 % de IRS (250) = 980
    expect(lerRecibo({ base: "1000", iva: "230,00", retencao: "250" })).toEqual({ base: 1000, iva: 230, retencao: 250, total: 980 });
    // Isento, com dispensa: escreve-se 0
    expect(lerRecibo({ base: "785,40", iva: "0", retencao: "0" })).toEqual({ base: 785.4, iva: 0, retencao: 0, total: 785.4 });
  });
  it("enquanto falta um número, não há nada para comparar", () => {
    expect(lerRecibo({ base: "1000", iva: "", retencao: "0" })).toBeNull();
  });
});
