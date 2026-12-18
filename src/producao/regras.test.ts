// src/producao/regras.test.ts
//
// O acordo de horas da produção em cima da tabela do técnico. Contas feitas à
// mão com um salário de 220 € ao dia e um dia base de 11 h:
//   hora base = 220 ÷ 11 = 20 € · HE A ×1,5 = 30 €/h · HE B ×2 = 40 €/h ·
//   recuperação ×3 = 60 €/h.
import { describe, expect, it } from "vitest";

import { calcProject } from "../calc/project";
import { folhaTeste, tabelaTeste, type DiaTeste } from "./exemplosDeTeste";
import { acordoDaTabela, aplicarAcordo, erroRegras, linhasAcordo, REGRAS_PADRAO, segueAcordo, textoAcordo } from "./regras";
import type { RegrasHoras } from "./tipos";

const contas = (dias: DiaTeste[], r: RegrasHoras, tabela = tabelaTeste(220)) => {
  const f = folhaTeste(dias, { salarioDia: 220 });
  return calcProject({ ...f, tabela: aplicarAcordo(tabela, r) }).calc;
};

describe("o acordo muda quantas horas são extra", () => {
  it("como a app sempre fez (12.ª, 19.ª, 10 h)", () => {
    // 08:00–20:00 = 12 h → 1 h de HE A = 30 €
    const [d] = contas([{ data: "2026-11-23", inicio: "08:00", fim: "20:00" }], REGRAS_PADRAO);
    expect([d.HEA_valor, d.HEB_valor, d.HR_valor]).toEqual([30, 0, 0]);
  });

  it("HE A mais tarde (14.ª hora): as primeiras 13 h não dão extra", () => {
    // 12 h < 13 h → nada; 14 h → 1 h de HE A = 30 €
    const r = { heA: 14, heB: 19, descanso: 10 };
    const [a, b] = contas([
      { data: "2026-11-23", inicio: "08:00", fim: "20:00" },
      { data: "2026-11-24", inicio: "08:00", fim: "22:00" },
    ], r);
    expect(a.HEA_valor).toBe(0);
    expect(b.HEA_valor).toBe(30);
  });

  it("HE A mais cedo do que o dia base (10.ª hora): a hora continua a valer 20 €", () => {
    // 08:00–20:00 = 12 h; extra a partir das 9 h → 3 h × 30 = 90 €
    // 08:00–23:00 = 15 h; HE A das 9 às 14 h = 5 h × 30 = 150 €; HE B 1 h = 40 €
    const r = { heA: 10, heB: 15, descanso: 10 };
    const [a] = contas([{ data: "2026-11-23", inicio: "08:00", fim: "20:00" }], r);
    const [b] = contas([{ data: "2026-11-23", inicio: "08:00", fim: "23:00" }], r);
    expect([a.salarioDia, a.HEA_valor, a.HEB_valor]).toEqual([220, 90, 0]);
    expect([b.salarioDia, b.HEA_valor, b.HEB_valor]).toEqual([220, 150, 40]);
  });

  it("recuperação abaixo de 12 h de descanso", () => {
    // 21:00 → 08:00 = 11 h; faltam 1 h para 12 → 1 h × 60 = 60 €
    const dias = [
      { data: "2026-11-23", inicio: "10:00", fim: "21:00" },
      { data: "2026-11-24", inicio: "08:00", fim: "18:00" },
    ];
    expect(contas(dias, { heA: 12, heB: 19, descanso: 12 })[0].HR_valor).toBe(60);
    expect(contas(dias, REGRAS_PADRAO)[0].HR_valor).toBe(0);
  });
});

describe("e nunca quanto o técnico cobra", () => {
  const dele = tabelaTeste(220, { rateHEA: 35, rateHEB: 50, multHR: 2.5, ajudas: { refeicao: 12, viatura: 20, material: 0, telefone: 0, perDiem: 0 } });

  it("salário, taxas, multiplicadores e ajudas ficam iguais", () => {
    const t = aplicarAcordo(dele, { heA: 10, heB: 16, descanso: 11 });
    for (const k of ["salarioDia", "rateHEA", "rateHEB", "multHEA", "multHEB", "multHR", "ajudas"] as const)
      expect(t[k]).toEqual(dele[k]);
  });

  it("não altera a tabela que recebe, e aplicar duas vezes dá o mesmo", () => {
    const antes = JSON.stringify(dele);
    const uma = aplicarAcordo(dele, { heA: 10, heB: 16, descanso: 11 });
    expect(JSON.stringify(dele)).toBe(antes);
    expect(aplicarAcordo(uma, { heA: 10, heB: 16, descanso: 11 })).toEqual(uma);
  });

  it("voltar a um acordo normal devolve o dia base do técnico", () => {
    const cedo = aplicarAcordo(dele, { heA: 10, heB: 16, descanso: 11 });
    expect(cedo.H_dia).toBe(9);
    const normal = aplicarAcordo(cedo, REGRAS_PADRAO);
    expect(normal.H_dia).toBe(11);
    expect(normal.horasBase).toBeUndefined();
    expect(normal.limiar_A).toBe(11);
  });
});

describe("a folha segue o acordo?", () => {
  it("lê da tabela o que o motor usa", () => {
    expect(acordoDaTabela(tabelaTeste(220))).toEqual(REGRAS_PADRAO);
    for (const r of [REGRAS_PADRAO, { heA: 10, heB: 15, descanso: 12 }, { heA: 14, heB: 20, descanso: 9.5 }]) {
      const t = aplicarAcordo(tabelaTeste(220), r);
      expect(acordoDaTabela(t)).toEqual(r);
      expect(segueAcordo(t, r)).toBe(true);
    }
  });

  it("nota quando o técnico mudou os limites à mão", () => {
    const t = { ...aplicarAcordo(tabelaTeste(220), REGRAS_PADRAO), limiar_A: 12 };
    expect(segueAcordo(t, REGRAS_PADRAO)).toBe(false);
  });
});

it("recusa acordos que não fazem sentido", () => {
  expect(erroRegras(REGRAS_PADRAO)).toBeNull();
  expect(erroRegras({ heA: 1, heB: 19, descanso: 10 })).toBe("heA");
  expect(erroRegras({ heA: 11.5, heB: 19, descanso: 10 })).toBe("heA");
  expect(erroRegras({ heA: 12, heB: 12, descanso: 10 })).toBe("heB");
  expect(erroRegras({ heA: 12, heB: 26, descanso: 10 })).toBe("heB");
  expect(erroRegras({ heA: 12, heB: 19, descanso: -1 })).toBe("descanso");
  expect(erroRegras({ heA: 12, heB: 19 })).toBe("descanso");
  expect(erroRegras({ heA: 12, heB: 19, descanso: 9.5 })).toBeNull();
});

it("diz o acordo só em horas, sem euros", () => {
  const txt = textoAcordo({ heA: 12, heB: 19, descanso: 10.5 });
  expect(txt).toBe("HE A a partir da 12.ª hora · HE B a partir da 19.ª · recuperação abaixo de 10,5 h de descanso");
  expect(JSON.stringify(linhasAcordo(REGRAS_PADRAO)) + txt).not.toMatch(/€|eur/i);
});
