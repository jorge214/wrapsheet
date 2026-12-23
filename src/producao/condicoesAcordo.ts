// src/producao/condicoesAcordo.ts
//
// As condições de trabalho do técnico ao lado do acordo da produção. As contas
// fazem-se sempre com o acordo; um texto que diga outras horas deixava a folha a
// contradizer-se. O texto é do técnico e nunca se reescreve: a produtora lê
// primeiro o acordo, e o técnico é avisado antes de enviar.
import { condBoxesFor } from "../storage/condDefaults";
import { erroRegras, textoAcordo } from "./regras";
import type { CondBox, RegrasHoras } from "./tipos";

type Condicoes = { condicoes?: string; condBoxes?: CondBox[] };

/** As caixas da folha recebida, com o acordo à frente. Só há caixa do acordo se
 *  o envio o trouxer inteiro. */
export function caixasComAcordo(f: Condicoes, regras: Partial<RegrasHoras> | undefined): CondBox[] | undefined {
  if (!regras || erroRegras(regras)) return f.condBoxes;
  const r = regras as RegrasHoras;
  const doTecnico = (f.condBoxes ?? []).filter((b) => b.titulo || b.texto || b.img);
  // Havendo caixas, o texto corrido antigo deixa de sair: vai numa caixa também
  const antigas: CondBox[] = !doTecnico.length && f.condicoes?.trim() ? [{ titulo: "", texto: f.condicoes }] : doTecnico;
  return [
    {
      titulo: "ACORDO DESTA PRODUÇÃO",
      texto: `${textoAcordo(r)}.${antigas.length ? "\nAs contas desta folha seguem este acordo. Se alguma condição do técnico disser outras horas, vale o acordo." : "\nAs contas desta folha seguem este acordo."}`,
    },
    ...antigas,
  ];
}

const LINGUAS = ["pt", "en", "es", "fr", "de", "it", "nl", "pl"];
/** As linhas do modelo que não falam do início das extras nem do descanso (as
 *  três primeiras caixas falam, e essas têm de dizer as horas do acordo). */
let doModelo: Set<string> | null = null;
const linhasDe = (s: string) => s.split("\n").map((x) => x.replace(/^[*•\s-]+/, "").trim()).filter(Boolean);
const eDoModelo = (linha: string) =>
  (doModelo ??= new Set(LINGUAS.flatMap((l) => condBoxesFor(l).slice(3).flatMap((c) => linhasDe(c.texto))))).has(linha);

const EXTRA = /extra|\bHE\b|overtime|suppl|straord|überst|overuren|nadgodz|dobro|double|\bpag/i;
const DESCANSO = /descans|recupera|récup|turnaround|\brest\b|riposo|ruhe|rust|odpoczyn|intervalo/i;
/** "12.ª hora", "12th hour", "12ᵉ heure", "12. Stunde" */
const ORDINAL = /(\d{1,2})\s*(?:\.?\s*(?:ª|º|ᵉ|a|e|th|st|nd|rd)|\.)\s*(?:hora|hour|heure|ora|stunde|uur|godzin[aąęy])(?![a-zà-ú])/gi;
/** "10 h de trabalho" */
const DE_TRABALHO = /(\d{1,2})\s*h(?:oras)?\s+de\s+trabalho/gi;
const HORAS = /(\d{1,2}(?:[.,]\d)?)\s*(?:h\b|horas|hours|heures|ore\b|stunden|uur|godzin)/gi;

const numeros = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => Number(m[1].replace(",", ".")));

/**
 * As frases das condições que parecem dizer outras horas do que o acordo. É um
 * palpite sobre texto livre: serve para avisar, nunca para travar nem corrigir.
 */
export function frasesDiferentes(f: Condicoes, r: RegrasHoras): string[] {
  const caixas = (f.condBoxes ?? []).filter((b) => b.texto?.trim());
  const textos = caixas.length ? caixas.map((b) => b.texto) : [f.condicoes ?? ""];
  const linhas = textos.flatMap(linhasDe).filter((l) => !eDoModelo(l));
  // (sem lookbehind: o Safari antigo recusava o ficheiro inteiro)
  const frases = linhas.flatMap((l) => l.replace(/([.;])\s+(?=[A-ZÀ-Ú])/g, "$1\n").split("\n"));
  return [...new Set(frases.filter((s) => {
    if (EXTRA.test(s)) {
      if (numeros(s, ORDINAL).some((n) => n >= 5 && n !== r.heA && n !== r.heB)) return true;
      if (numeros(s, DE_TRABALHO).some((n) => n >= 5 && ![r.heA - 1, r.heB - 1].includes(n))) return true;
    }
    // Acima de 14 já são horas do relógio ("depois das 21h")
    return DESCANSO.test(s) && numeros(s, HORAS).some((n) => n >= 6 && n <= 14 && n !== r.descanso);
  }))];
}
