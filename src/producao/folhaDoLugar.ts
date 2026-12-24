// src/producao/folhaDoLugar.ts
//
// A folha de um técnico posta de acordo com a produção: com que dados nasce ao
// aceitar o convite, e o acordo de horas quando ele muda.
import { condComRegras, regrasDaTabela } from "../storage/condRegras";
import { fimNovoDiaDe, horasPorOmissao } from "../storage/novoDia";
import type { ProjectState } from "../storage/projects";
import { fmtPeriodo } from "./datas";
import { mesDaProducao } from "./folhaEnvio";
import { aplicarAcordo, segueAcordo } from "./regras";
import type { Ligacao, RegrasHoras } from "./tipos";

/** As regras da folha sem os multiplicadores: o acordo é só de horas, e as
 *  frases das condições ficam com os do técnico. */
const soHoras = (t: ProjectState["tabela"]) => ({ ...regrasDaTabela(t), multHEA: undefined, multHEB: undefined, multHR: undefined });

/** A folha com o acordo da produção: a tabela, e as frases do modelo das
 *  condições de trabalho que dizem essas horas (um texto escrito pelo técnico
 *  fica como está). A mesma folha, se já o seguia. */
export function folhaComAcordo<P extends Pick<ProjectState, "tabela" | "condBoxes">>(p: P, r: RegrasHoras): P {
  if (segueAcordo(p.tabela as any, r)) return p;
  const tabela = aplicarAcordo(p.tabela as any, r) as unknown as P["tabela"];
  const condBoxes = condComRegras(p.condBoxes, soHoras(tabela), soHoras(p.tabela));
  return { ...p, tabela, ...(condBoxes ? { condBoxes } : {}) };
}

/** A folha acabada de criar para um lugar aceite: os dados da produção, o
 *  departamento, a função e o acordo. O salário é o do perfil do técnico. */
export function folhaDoLugar(p: ProjectState, l: Pick<Ligacao, "departamento" | "funcao" | "producao">): ProjectState {
  const { producao } = l;
  const comAcordo = folhaComAcordo(p, producao.regras);
  const { fim } = horasPorOmissao(false, fimNovoDiaDe(comAcordo));
  return {
    ...comAcordo,
    perfil: { ...p.perfil, departamento: l.departamento || p.perfil.departamento, funcao: l.funcao?.trim() || p.perfil.funcao },
    projeto: {
      ...p.projeto,
      // O nome da produção no cimo da folha, em vez de «TÍTULO»: é da pessoa e
      // pode mudá-lo
      folhaTitulo: producao.nome,
      filme: producao.nome,
      produtora: producao.produtora,
      nifProdutora: producao.nif,
      semana: fmtPeriodo(producao.inicio, producao.fim),
    },
    // O dia com que a folha nasce acaba antes das horas extra deste acordo
    dias: p.dias.map((d) => ({ ...d, fim })),
  };
}

/**
 * A folha sem dias: os da produção ficam todos "por preencher" (ver
 * diasPorPreencher.ts). Até 24/12/2026 o primeiro nascia com 08:00–18:00, e
 * quem não o trabalhou enviava-o como um dia pago sem dar por isso.
 *
 * A marca `nasceSemDias` vive só no blob: sem ela, ler uma folha sem dias dava
 * um dia de hoje (upgradeProject, em storage/projects.ts). Uma app antiga que
 * não a conhece continua a dar esse dia, que se vê e se apaga.
 */
export const semDias = <P extends Pick<ProjectState, "dias">>(p: P): P => ({ ...p, dias: [], nasceSemDias: true });

/** Esta folha pode ficar sem dia nenhum? */
export const podeFicarSemDias = (p: unknown): boolean => (p as { nasceSemDias?: unknown } | null | undefined)?.nasceSemDias === true;

/** "Limpar projeto" numa folha ligada (storage/folhaLimpa.ts apagou os dados da
 *  produção com o resto): volta a ser a folha de quando se aceitou o convite. */
export function folhaRecomecada(limpa: ProjectState, l: Pick<Ligacao, "departamento" | "funcao" | "producao">): ProjectState {
  const p = folhaDoLugar(limpa, l);
  const { inicio } = l.producao;
  // Os dias tirados da lista também recomeçam
  delete (p as { diasTirados?: unknown }).diasTirados;
  return semDias({ ...p, projeto: { ...p.projeto, ...mesDaProducao(inicio) } });
}
