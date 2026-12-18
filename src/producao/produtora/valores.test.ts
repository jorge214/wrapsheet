// src/producao/produtora/valores.test.ts
//
// Um orçamento mal lido é um desvio errado na folha da frente: os formatos
// aceites são os que se escrevem em Portugal, e tudo o resto tem de dar erro em
// vez de um número parecido.
import { describe, expect, it } from "vitest";

import { escreverEuros, lerEuros, lerHoras } from "./valores";

describe("lerEuros", () => {
  it.each([
    ["3500", 3500],
    ["3 500", 3500],
    ["3.500", 3500], // em Portugal o ponto separa os milhares
    ["3.500,00", 3500],
    ["3500,50", 3500.5],
    ["3500,5", 3500.5],
    ["1.234.567,89", 1234567.89],
    ["1 234 567", 1234567],
    ["0", 0],
    ["  3500  ", 3500],
    ["3 500,00 €", 3500], // copiado do Excel, com espaço que não parte
  ])("%j é %d", (txt, valor) => expect(lerEuros(txt)).toBe(valor));

  it.each(["", "   ", "€"])("%j é sem orçamento", (txt) => expect(lerEuros(txt)).toBeNull());

  it.each([
    "3500.50", // cêntimos com ponto: em português lia-se 350 050
    "3,500", // milhares com vírgula
    "3.50",
    "35.00,00",
    "1.234 567", // dois separadores diferentes
    "3500,505",
    "-100",
    "+100",
    "1e3",
    "três mil",
    "3500 euros",
    ",50",
    "1000000000", // mil milhões: é engano, e já não cabe na base de dados
  ])("%j dá erro", (txt) => expect(lerEuros(txt)).toBeNaN());

  it("o que se escreve no campo volta a ler-se igual", () => {
    for (const n of [0, 3500, 3500.5, 1234567.89, 0.05]) expect(lerEuros(escreverEuros(n))).toBe(n);
    expect(escreverEuros(3500.5)).toBe("3500,50");
    expect(escreverEuros(null)).toBe("");
  });
});

describe("lerHoras", () => {
  it("lê horas inteiras e meias horas", () => {
    expect(lerHoras("12")).toBe(12);
    expect(lerHoras(" 10,5 ")).toBe(10.5);
    expect(lerHoras("0")).toBe(0);
  });
  it.each(["", " ", "12h", "-1", "100", "10,55", "dez"])("%j não são horas", (txt) => expect(lerHoras(txt)).toBeNaN());
});
