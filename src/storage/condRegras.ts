// As condições de trabalho do MODELO saem no PDF e dizem os números de
// Portugal: HE-A × 1,5 da 12.ª hora, HE-B × 2 da 19.ª, HR × 3 abaixo de 10 h.
// Numa folha de outra região as contas são outras (Itália: 11.ª, 15.ª e × 2),
// e a produtora lia uma coisa nas condições e outra nos valores.
//
// Só se mexe na frase do modelo TAL E QUAL (nas 8 línguas, e na variante × 1
// da escolha "hora normal"). Um texto escrito ou alterado pela pessoa fica
// como ela o deixou. Portugal nunca passa por aqui.
import { condBoxesFor } from "./condDefaults";
import type { CondBox } from "./profile";

export type RegrasDasCondicoes = {
  limiar_A: number;
  limiar_B: number;
  limiar_HR: number;
  multHEA: number;
  multHEB: number;
  multHR: number;
};

const LINGUAS = ["pt", "en", "es", "fr", "de", "it", "nl", "pl"] as const;
const MULT = /\bx\d+(?:[.,]\d+)?/;

/** 11 → "11th", 21 → "21st" (só o inglês muda a terminação com o número) */
function ordinalEn(n: number): string {
  const d = n % 100;
  const fim = d >= 11 && d <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${fim}`;
}

function frase(texto: string, lingua: string, mult: number, horas: number): string {
  const decimal = lingua === "en" ? "." : ",";
  let t = texto.replace(MULT, `x${String(mult).replace(".", decimal)}`);
  // O único número que sobra na frase é o das horas (12, 19 ou 10)
  t = lingua === "en" ? t.replace(/\b\d+th\b/, ordinalEn(horas)) : t;
  if (lingua !== "en" || !/\d(?:st|nd|rd|th)\b/.test(t)) {
    t = t.replace(/(^|[^\dx.,])(12|19|10)(?![\d.,]\d)/, (_m, antes: string) => `${antes}${horas}`);
  }
  // it: "della 12ª" mas "dell'11ª" e "dell'8ª"
  return lingua === "it" ? t.replace(/della (8|11)ª/, "dell'$1ª") : t;
}

/** As caixas com as frases do modelo a dizer as regras DESTA folha. Sem nada
 *  para trocar, devolve as mesmas caixas. */
export function condComRegras<T extends CondBox[] | undefined>(boxes: T, r: RegrasDasCondicoes): T {
  if (!Array.isArray(boxes) || !boxes.length) return boxes;
  // Meias horas ("a partir da 14,5.ª hora") não se escrevem numa frase destas
  if (![r.limiar_A, r.limiar_B, r.limiar_HR].every(Number.isInteger)) return boxes;
  const trocas: [string, string][] = [];
  for (const l of LINGUAS) {
    const [a, b, hr] = condBoxesFor(l).map((c) => c.texto);
    const par = (modelo: string, mult: number, horas: number) => {
      const certa = frase(modelo, l, mult, horas);
      trocas.push([modelo, certa], [modelo.replace(MULT, "x1"), certa]);
    };
    par(a, r.multHEA, r.limiar_A + 1);
    par(b, r.multHEB, r.limiar_B + 1);
    par(hr, r.multHR, r.limiar_HR);
  }
  let mudou = false;
  const out = boxes.map((c) => {
    let texto = c?.texto ?? "";
    for (const [de, para] of trocas) {
      if (de !== para && texto.includes(de)) {
        texto = texto.split(de).join(para);
        break; // a frase trocada já está certa
      }
    }
    if (texto === (c?.texto ?? "")) return c;
    mudou = true;
    return { ...c, texto };
  });
  return (mudou ? out : boxes) as T;
}
