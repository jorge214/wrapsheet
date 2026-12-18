// src/calc/arredondar.test.ts
//
// O arredondamento ao cêntimo do motor: o meio cêntimo vai para cima, como no
// Portal das Finanças e no round() da base de dados. Contas feitas à mão.
import { describe, expect, it } from "vitest";

import { round2 } from "./engine";

describe("round2", () => {
  it("o meio cêntimo arredonda para cima, mesmo quando a vírgula flutuante o põe abaixo", () => {
    // 512,30 × 0,25 = 128,075 → 128,08 (em vírgula flutuante dá 128,07499…)
    expect(round2(512.3 * 0.25)).toBe(128.08);
    // 590,25 × 0,22 = 129,855 → 129,86 (IVA da Madeira)
    expect(round2(590.25 * 0.22)).toBe(129.86);
    // 1,005 → 1,01
    expect(round2(1.005)).toBe(1.01);
  });

  it("o que não está no meio fica como estava", () => {
    // 300 × 0,23 = 69
    expect(round2(300 * 0.23)).toBe(69);
    // 1.033,33 × 0,23 = 237,6659 → 237,67
    expect(round2(1033.33 * 0.23)).toBe(237.67);
    // 128,074 → 128,07
    expect(round2(128.074)).toBe(128.07);
    expect(round2(0)).toBe(0);
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });
});
