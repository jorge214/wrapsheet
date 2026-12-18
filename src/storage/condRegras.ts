// As condições de trabalho do MODELO saem no PDF e dizem os números de
// Portugal: HE-A × 1,5 da 12.ª hora, HE-B × 2 da 19.ª, HR × 3 abaixo de 10 h.
// Numa folha de outra região as contas são outras (Itália: 11.ª, 15.ª e × 2),
// e a produtora lia uma coisa nas condições e outra nos valores.
//
// O perfil guarda o modelo TAL E QUAL; acerta-se na folha, ao criá-la ou ao
// duplicá-la para outro perfil. Assim a frase continua a ser reconhecida se
// depois mudarem a região, o horário ou a escolha "hora normal".
//
// Só se mexe na frase do modelo (nas 8 línguas, e na variante × 1 da escolha
// "hora normal"). Um texto escrito ou alterado pela pessoa fica como ela o
// deixou. Portugal nunca passa por aqui.
import { condBoxesFor } from "./condDefaults";
import type { CondBox } from "./profile";

export type RegrasDasCondicoes = {
  H_dia: number;
  limiar_A: number;
  limiar_B: number;
  limiar_HR: number;
  /** undefined = não se sabe (taxa escrita à mão): fica o que a frase dizia */
  multHEA?: number;
  multHEB?: number;
  multHR?: number;
};

type TabelaDaFolha = {
  salarioDia?: number;
  H_dia?: number;
  horasBase?: number;
  limiar_A?: number;
  limiar_B?: number;
  limiar_HR?: number;
  multHEA?: number;
  multHEB?: number;
  multHR?: number;
  rateHEA?: number;
  rateHEB?: number;
  rateHR?: number;
};

/** As regras que a folha cobra MESMO. Com uma taxa €/h escrita à mão, o
 *  multiplicador é o que ela dá sobre a hora normal (45 €/h numa hora de 30 €
 *  = × 1,5) e não o da região; se não der um número redondo, não se afirma. */
export function regrasDaTabela(t: TabelaDaFolha): RegrasDasCondicoes {
  const H_dia = Number(t.H_dia) > 0 ? Number(t.H_dia) : 11;
  const hora = Number(t.salarioDia) > 0 ? Number(t.salarioDia) / (Number(t.horasBase) > 0 ? Number(t.horasBase) : H_dia) : 0;
  const mult = (taxa: number | undefined, daTabela: number | undefined): number | undefined => {
    if (taxa == null) return daTabela;
    if (!(taxa > 0) || !hora) return undefined;
    const m = Math.round((taxa / hora) * 100) / 100;
    // a taxa tem de ser mesmo esse multiplicador, ao cêntimo
    return m > 0 && Math.abs(hora * m - taxa) <= 0.0051 ? m : undefined;
  };
  return {
    H_dia,
    limiar_A: t.limiar_A ?? 11,
    limiar_B: t.limiar_B ?? 18,
    limiar_HR: t.limiar_HR ?? 10,
    multHEA: mult(t.rateHEA, t.multHEA),
    multHEB: mult(t.rateHEB, t.multHEB),
    multHR: mult(t.rateHR, t.multHR),
  };
}

const LINGUAS = ["pt", "en", "es", "fr", "de", "it", "nl", "pl"] as const;
const MULT = /\bx\d+(?:[.,]\d+)?/;

/** 11 → "11th", 21 → "21st" (só o inglês muda a terminação com o número) */
function ordinalEn(n: number): string {
  const d = n % 100;
  const fim = !Number.isInteger(n) || (d >= 11 && d <= 13) ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${fim}`;
}

function frase(modelo: string, lingua: string, horasDoModelo: number, horas: number, mult: number | undefined): string {
  const num = (n: number) => (lingua === "en" ? String(n) : String(n).replace(".", ","));
  // Primeiro as horas: no modelo só o multiplicador ("x2") tem outro número
  const ordinal = `${horasDoModelo}th`;
  let t = modelo.includes(ordinal)
    ? modelo.replace(ordinal, ordinalEn(horas))
    : modelo.replace(new RegExp(`\\b${horasDoModelo}`), num(horas));
  if (mult != null) t = t.replace(MULT, `x${num(mult)}`);
  // it: "della 12ª" mas "dell'11ª" e "dell'8ª"
  return lingua === "it" ? t.replace(/della (8|11)ª/, "dell'$1ª") : t;
}

/** As caixas com as frases do modelo a dizer as regras DESTA folha. Sem nada
 *  para trocar, devolve as mesmas caixas. `antes` = as regras que a folha tinha
 *  até agora (o acordo de uma produção mudou): a frase que as dizia também se
 *  reconhece. */
export function condComRegras<T extends CondBox[] | undefined>(boxes: T, r: RegrasDasCondicoes, antes?: RegrasDasCondicoes): T {
  if (!Array.isArray(boxes) || !boxes.length) return boxes;
  const trocas: [string, string][] = [];
  for (const l of LINGUAS) {
    const [a, b, hr] = condBoxesFor(l).map((c) => c.texto);
    const par = (modelo: string, horasDoModelo: number, horas: (x: RegrasDasCondicoes) => number, mult: "multHEA" | "multHEB" | "multHR") => {
      for (const de of [modelo, modelo.replace(MULT, "x1")]) {
        trocas.push([de, frase(de, l, horasDoModelo, horas(r), r[mult])]);
        if (antes) trocas.push([frase(de, l, horasDoModelo, horas(antes), antes[mult]), frase(de, l, horasDoModelo, horas(r), r[mult] ?? antes[mult])]);
      }
    };
    // O motor nunca começa a HE-A antes do horário base
    par(a, 12, (x) => Math.max(x.H_dia, x.limiar_A) + 1, "multHEA");
    par(b, 19, (x) => x.limiar_B + 1, "multHEB");
    par(hr, 10, (x) => x.limiar_HR, "multHR");
  }
  let mudou = false;
  const out = boxes.map((c) => {
    const antes = c?.texto ?? "";
    // Uma caixa pode juntar as três frases: trocam-se todas
    const texto = trocas.reduce((t, [de, para]) => (de !== para && t.includes(de) ? t.split(de).join(para) : t), antes);
    if (texto === antes) return c;
    mudou = true;
    return { ...c, texto };
  });
  return (mudou ? out : boxes) as T;
}
