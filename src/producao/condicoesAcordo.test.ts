// src/producao/condicoesAcordo.test.ts
import { describe, expect, it } from "vitest";

import { condBoxesFor } from "../storage/condDefaults";
import { caixasComAcordo, frasesDiferentes } from "./condicoesAcordo";
import { folhaTeste } from "./exemplosDeTeste";
import { folhaComAcordo } from "./folhaDoLugar";
import { REGRAS_PADRAO } from "./regras";

const caixa = (texto: string) => ({ condBoxes: [{ titulo: "Nota", texto }] });
const OUTRO = { heA: 11, heB: 17, descanso: 11 };

describe("a folha que a produtora lê", () => {
  it("diz primeiro o acordo, e as condições do técnico ficam tal e qual", () => {
    const f = caixa("Horas extra a partir da 10.ª hora");
    const c = caixasComAcordo(f, OUTRO)!;
    expect(c[0].texto).toContain("HE A a partir da 11.ª hora · HE B a partir da 17.ª · recuperação abaixo de 11 h");
    expect(c[0].texto).toContain("vale o acordo");
    expect(c.slice(1)).toEqual(f.condBoxes);
  });

  it("as condições em texto corrido não desaparecem", () => {
    expect(caixasComAcordo({ condicoes: "Pagamento a 30 dias" }, OUTRO)!.map((c) => c.texto)[1]).toBe("Pagamento a 30 dias");
  });

  it("sem condições fica só o acordo; sem acordo fica o que lá estava", () => {
    expect(caixasComAcordo({}, OUTRO)).toHaveLength(1);
    expect(caixasComAcordo({}, OUTRO)![0].texto).not.toContain("do técnico");
    expect(caixasComAcordo({}, undefined)).toBeUndefined();
    expect(caixasComAcordo(caixa("x"), { heA: 1 } as any)).toEqual(caixa("x").condBoxes);
  });
});

describe("avisar o técnico antes de enviar", () => {
  it("o modelo da app acertado pelo acordo não dá aviso, em nenhuma língua", () => {
    for (const l of ["pt", "en", "es", "fr", "de", "it", "nl", "pl"])
      for (const r of [REGRAS_PADRAO, OUTRO]) {
        const f = folhaComAcordo({ ...folhaTeste([], { salarioDia: 300 }), condBoxes: condBoxesFor(l) } as any, r);
        expect(frasesDiferentes(f as any, r), `${l} ${r.heA}`).toEqual([]);
      }
  });

  it("apanha o que o técnico escreveu com outras horas", () => {
    const de = (s: string) => frasesDiferentes(caixa(s), REGRAS_PADRAO);
    expect(de("* Horas extra a partir da 10.ª hora.")).toEqual(["Horas extra a partir da 10.ª hora."]);
    expect(de("A 11ª hora paga-se em dobro")).toHaveLength(1);
    expect(de("Hora extra depois de 10 h de trabalho")).toHaveLength(1);
    expect(de("Descanso mínimo de 12 horas entre dias")).toHaveLength(1);
    expect(de("Overtime from the 10th hour")).toHaveLength(1);
    // Só a frase que não bate certo, também no texto corrido antigo
    expect(frasesDiferentes({ condicoes: "Almoço às 13h. Extra a partir da 9.ª hora.\nPagamento a 30 dias" }, REGRAS_PADRAO)).toEqual(["Extra a partir da 9.ª hora."]);
  });

  it("não se queixa do que está certo nem do que não é disto", () => {
    for (const s of [
      "Horas extra a partir da 12.ª hora, em dobro a partir da 19.ª hora",
      "Hora extra depois de 11 h de trabalho",
      "Recuperação com menos de 10 h de descanso",
      "Refeição até à 6.ª hora de trabalho",
      "Depois das 21h é devida uma refeição, e o descanso conta a partir daí",
      "Pagamento a 30 dias", "",
    ]) expect(frasesDiferentes(caixa(s), REGRAS_PADRAO), s).toEqual([]);
  });
});
