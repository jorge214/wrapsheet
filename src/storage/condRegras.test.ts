import { describe, expect, it } from "vitest";
import { condBoxesFor } from "./condDefaults";
import { condComRegras } from "./condRegras";

// As regras que a app dá a uma folha nova de cada região (countryPresets.ts)
const ITALIA = { limiar_A: 10, limiar_B: 14, limiar_HR: 10, multHEA: 1.5, multHEB: 2, multHR: 2 };
const ALEMANHA = { limiar_A: 8, limiar_B: 10, limiar_HR: 10, multHEA: 1.25, multHEB: 1.5, multHR: 2 };
const PORTUGAL = { limiar_A: 11, limiar_B: 18, limiar_HR: 10, multHEA: 1.5, multHEB: 2, multHR: 3 };
const textos = (l: string, r: typeof ITALIA) => condComRegras(condBoxesFor(l), r).slice(0, 3).map((b) => b.texto);

describe("condições do modelo com as regras da folha", () => {
  it("Itália, em italiano", () => {
    expect(textos("it", ITALIA)).toEqual([
      "* Lo Straordinario A (x1,5) viene addebitato dall'inizio dell'11ª ora di lavoro.",
      "* Lo Straordinario B (x2) viene addebitato dall'inizio della 15ª ora di lavoro.",
      "* Le Ore di Recupero (x2) vengono addebitate se l'intervallo tra la fine di una giornata di lavoro e l'inizio della successiva è inferiore a 10 ore.",
    ]);
  });

  it("Alemanha, em alemão e em inglês (× 1,25 / × 1.25)", () => {
    expect(textos("de", ALEMANHA).slice(0, 2)).toEqual([
      "* Überstunden A (x1,25) werden ab Beginn der 9. Arbeitsstunde berechnet.",
      "* Überstunden B (x1,5) werden ab Beginn der 11. Arbeitsstunde berechnet.",
    ]);
    expect(textos("en", ALEMANHA)).toEqual([
      "* Overtime A (x1.25) is charged from the start of the 9th hour of work.",
      "* Overtime B (x1.5) is charged from the start of the 11th hour of work.",
      "* Recovery Overtime (x2) is charged if the interval between the end of a working day and the start of the next is less than 10 hours.",
    ]);
  });

  it("em todas as línguas a frase leva a hora e o multiplicador certos, e só esses números", () => {
    for (const l of ["pt", "en", "es", "fr", "de", "it", "nl", "pl"]) {
      const numeros = textos(l, { ...ALEMANHA, limiar_HR: 11 }).map((t) => t.match(/\d+(?:[.,]\d+)?/g)!.map((n) => Number(n.replace(",", "."))));
      expect([l, numeros]).toEqual([l, [[1.25, 9], [1.5, 11], [2, 11]]]);
    }
  });

  it("com as regras de Portugal o modelo não muda uma letra", () => {
    for (const l of ["pt", "en", "es", "fr", "de", "it", "nl", "pl"]) {
      const m = condBoxesFor(l);
      expect(condComRegras(m, PORTUGAL)).toBe(m);
    }
  });

  it("a variante × 1 (hora normal) também acerta a hora", () => {
    const x1 = [{ titulo: "A", texto: "* Lo Straordinario A (x1) viene addebitato dall'inizio della 12ª ora di lavoro." }];
    expect(condComRegras(x1, { ...ITALIA, multHEA: 1 })[0].texto).toBe("* Lo Straordinario A (x1) viene addebitato dall'inizio dell'11ª ora di lavoro.");
  });

  it("texto da própria pessoa, meias horas e caixas vazias ficam como estão", () => {
    const meu = [{ titulo: "Extra", texto: "Extra A (x1,5) da 12ª hora, combinado com a produção." }];
    expect(condComRegras(meu, ITALIA)).toBe(meu);
    const m = condBoxesFor("it");
    expect(condComRegras(m, { ...ITALIA, limiar_A: 10.5 })).toBe(m);
    expect(condComRegras(undefined, ITALIA)).toBeUndefined();
    const vazias: { titulo: string; texto: string }[] = [];
    expect(condComRegras(vazias, ITALIA)).toBe(vazias);
  });

  it("as outras caixas do modelo (refeição, per diem…) não mudam", () => {
    const m = condBoxesFor("it");
    expect(condComRegras(m, ITALIA).slice(3)).toEqual(m.slice(3));
  });
});
