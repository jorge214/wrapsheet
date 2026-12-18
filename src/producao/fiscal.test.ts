// src/producao/fiscal.test.ts
//
// As contas fiscais, com exemplos feitos À MÃO (para o contabilista conferir).
// Regra do CLAUDE.md: se um destes falhar, o errado é o código.
import { describe, expect, it } from "vitest";

import { calcProject } from "../calc/project";
import { despesaTeste, folhaTeste } from "./exemplosDeTeste";
import { contasFiscais, REGRAS_FISCAIS, rotuloIva, taxaIvaDaFolha, type RegimeFiscal } from "./fiscal";

const NORMAL: RegimeFiscal = { isento53: false, dispensaRetencao: false, taxaRetencao: 23, taxaIva: 23 };

describe("uma folha de 1 000,00 €, sem despesas, em cada regime", () => {
  // base, IVA, retenção, líquido
  it.each([
    // 23 % de 1 000 = 230 de IVA e 230 de retenção: anulam-se
    ["com IVA, retenção 23 %", NORMAL, 230, 230, 1000],
    // 25 % de 1 000 = 250 → 1 000 + 230 − 250
    ["com IVA, retenção 25 %", { ...NORMAL, taxaRetencao: 25 }, 230, 250, 980],
    // artigo 53.º: sem IVA → 1 000 − 230
    ["isento, retenção 23 %", { ...NORMAL, isento53: true }, 0, 230, 770],
    // sem IVA nem retenção: recebe a base
    ["isento, com dispensa", { ...NORMAL, isento53: true, dispensaRetencao: true }, 0, 0, 1000],
    // 1 000 + 230
    ["com IVA, com dispensa", { ...NORMAL, dispensaRetencao: true }, 230, 0, 1230],
    // Madeira, IVA a 22 %: 1 000 + 220 − 230
    ["IVA a 22 %, retenção 23 %", { ...NORMAL, taxaIva: 22 }, 220, 230, 990],
    // 11,5 % de 1 000 = 115 → 1 000 + 230 − 115
    ["retenção a 11,5 %", { ...NORMAL, taxaRetencao: 11.5 }, 230, 115, 1115],
  ] as [string, RegimeFiscal, number, number, number][])("%s", (_nome, regime, iva, retencao, liquido) => {
    const c = contasFiscais(1000, [], regime);
    expect(c.base).toBe(1000);
    expect(c.iva).toBe(iva);
    expect(c.retencao).toBe(retencao);
    expect(c.liquido).toBe(liquido);
    expect(c.reembolsos).toBe(0);
    expect(c.transferir).toBe(liquido);
  });
});

describe("cêntimos", () => {
  it("1 234,56 € com IVA 23 % e retenção 25 %", () => {
    // IVA = 1 234,56 × 0,23 = 283,9488 → 283,95
    // retenção = 1 234,56 × 0,25 = 308,64
    // líquido = 1 234,56 − 308,64 + 283,95 = 1 209,87
    const c = contasFiscais(1234.56, [], { ...NORMAL, taxaRetencao: 25 });
    expect([c.iva, c.retencao, c.liquido]).toEqual([283.95, 308.64, 1209.87]);
  });

  it("174,00 € com retenção 23 % e isento de IVA", () => {
    // 174 × 0,23 = 40,02 → 174 − 40,02 = 133,98
    const c = contasFiscais(174, [], { ...NORMAL, isento53: true });
    expect([c.iva, c.retencao, c.liquido]).toEqual([0, 40.02, 133.98]);
  });

  it("soma despesas sem restos de vírgula flutuante", () => {
    // 10,10 + 20,20 + 0,05 = 30,35
    const ds = [despesaTeste("reembolso", 10.1), despesaTeste("reembolso", 20.2), despesaTeste("reembolso", 0.05)];
    expect(contasFiscais(0, ds, NORMAL).reembolsos).toBe(30.35);
  });
});

describe("despesas", () => {
  const ds = [despesaTeste("faturada", 60), despesaTeste("reembolso", 40.5)];

  it("(a) a faturada entra na base, com IVA e retenção; (b) a da produtora só se soma no fim", () => {
    // base = 500 + 60 = 560 · IVA = 128,80 · retenção = 128,80
    // líquido (o recibo) = 560 − 128,80 + 128,80 = 560
    // a transferir = 560 + 40,50 = 600,50
    expect(contasFiscais(500, ds, NORMAL)).toEqual({
      honorarios: 500, despesas: 60, base: 560, iva: 128.8, retencao: 128.8, liquido: 560,
      reembolsos: 40.5, transferir: 600.5, ivaPct: 23, retencaoPct: 23,
    });
  });

  it("isento com retenção 25 %", () => {
    // base 560 · retenção = 140 · líquido 420 · a transferir 420 + 40,50 = 460,50
    const c = contasFiscais(500, ds, { ...NORMAL, isento53: true, taxaRetencao: 25 });
    expect([c.base, c.iva, c.retencao, c.liquido, c.transferir]).toEqual([560, 0, 140, 420, 460.5]);
  });

  it("um reembolso sozinho não paga IVA nem retenção", () => {
    const c = contasFiscais(0, [despesaTeste("reembolso", 100)], NORMAL);
    expect([c.base, c.iva, c.retencao, c.liquido, c.transferir]).toEqual([0, 0, 0, 0, 100]);
  });
});

it("sem despesas dá os mesmos totais que o motor da app", () => {
  const dias = [
    { data: "2026-11-23", inicio: "08:00", fim: "21:00", ref: 15, viat: 25 },
    { data: "2026-11-24", inicio: "06:00", fim: "01:00", ref: 15 },
    { data: "2026-11-25", inicio: "08:00", fim: "13:30", meio: true },
  ];
  for (const salarioDia of [230, 250, 333.33])
    for (const irs of [0, 11.5, 23, 25])
      for (const iva of [0, 16, 22, 23]) {
        const f = folhaTeste(dias, { salarioDia, irs, iva });
        const t = calcProject(f).totais;
        const c = contasFiscais(t.ValorBruto, [], { isento53: iva === 0, dispensaRetencao: irs === 0, taxaRetencao: irs, taxaIva: iva });
        expect(c.base).toBe(t.ValorBruto);
        expect(c.retencao).toBe(t.IRS_valor);
        expect(c.iva).toBe(t.IVA_valor);
        expect(c.liquido).toBe(t.ValorFinal);
      }
});

it("taxas por omissão: 23 % de retenção, 23 % de IVA, e as das folhas das ilhas", () => {
  expect(REGRAS_FISCAIS.retencaoPorOmissao).toBe(23);
  expect(REGRAS_FISCAIS.taxasRetencao).toEqual([23, 25]);
  expect(taxaIvaDaFolha(undefined)).toBe(23);
  expect(taxaIvaDaFolha(0)).toBe(23); // 0 na folha não diz que é isento: isso vem da ficha
  expect(taxaIvaDaFolha(16)).toBe(16);
  expect(rotuloIva(23)).toBe("Com IVA");
  expect(rotuloIva(0)).toBe("Sem IVA");
});

describe("meio cêntimo", () => {
  it("a retenção e o IVA arredondam o meio cêntimo para cima, como o Portal das Finanças", () => {
    // Base 512,30 €, retenção 25 % = 128,075 → 128,08; IVA 23 % = 117,829 → 117,83
    // Líquido = 512,30 + 117,83 − 128,08 = 502,05
    const c = contasFiscais(512.3, [], { isento53: false, dispensaRetencao: false, taxaRetencao: 25, taxaIva: 23 });
    expect(c.retencao).toBe(128.08);
    expect(c.iva).toBe(117.83);
    expect(c.liquido).toBe(502.05);
    // Madeira, base 590,25 €: IVA 22 % = 129,855 → 129,86
    expect(contasFiscais(590.25, [], { isento53: false, dispensaRetencao: true, taxaRetencao: 0, taxaIva: 22 }).iva).toBe(129.86);
  });
});

describe("as regras das despesas mudam num sítio só", () => {
  const regime: RegimeFiscal = { isento53: false, dispensaRetencao: false, taxaRetencao: 23, taxaIva: 23 };
  const comRegra = <T,>(tipo: "faturada" | "reembolso", regra: object, f: () => T): T => {
    const r = REGRAS_FISCAIS[tipo] as any;
    const antes = { ...r };
    Object.assign(r, regra);
    try { return f(); } finally { Object.assign(r, antes); }
  };

  it("se a despesa faturada deixar de entrar no recibo, passa a reembolso: o dinheiro não desaparece", () => {
    // Honorários 1.000 €, despesa faturada 100 €. Fora da base: base 1.000,
    // IVA 230, retenção 230, líquido 1.000, reembolsos 100, a transferir 1.100.
    const c = comRegra("faturada", { entraNaBase: false }, () =>
      contasFiscais(1000, [despesaTeste("faturada", 100)], regime));
    expect([c.base, c.iva, c.retencao, c.liquido, c.despesas, c.reembolsos, c.transferir]).toEqual([1000, 230, 230, 1000, 0, 100, 1100]);
  });

  it("os textos que explicam as regras foram escritos para estas regras", () => {
    // Se isto falhar, mudou uma regra: atualiza também os textos fixos que a
    // explicam — frenteHtml.ts e contabilidadeHtml.ts (notas de rodapé),
    // produtora/EcraFolha.tsx ("Faturas em nome da produtora: sem IVA nem
    // retenção") e faturar.reembolsos_texto em src/i18n/producao.*.json.
    expect(REGRAS_FISCAIS.faturada).toEqual({ entraNaBase: true, comIva: true, comRetencao: true });
    expect(REGRAS_FISCAIS.reembolso).toEqual({ entraNaBase: false, comIva: false, comRetencao: false });
  });
});
