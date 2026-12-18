// src/producao/tecnico/prepararEnvio.ts
//
// O que sai quando o técnico carrega em "Enviar à produção": a cópia que segue e
// os totais dela, e a folha dele como fica — com o acordo de horas da produção e
// as percentagens da ficha —, para as duas dizerem o mesmo. Não grava nada.
import { calcProject } from "../../calc/project";
import type { Dia } from "../../calc/types";
import type { ProjectState } from "../../storage/projects";
import { folhaComAcordo } from "../folhaDoLugar";
import { diasForaDaProducao, diasTrabalhados, fiscalDaFicha, folhaParaEnvio } from "../folhaEnvio";
import { totaisDoEnvio } from "../frente";
import type { OpcoesDaFolha } from "../local";
import { segueAcordo } from "../regras";
import type { FichaFaturacao, FolhaEnviada, Ligacao, TotaisEnvio } from "../tipos";

type LigacaoDoEnvio = Pick<Ligacao, "producao" | "departamento" | "despesas">;

const igual = (a: string | undefined, b: string) => String(a ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase() === b;

export function prepararEnvio(folha: ProjectState, l: LigacaoDoEnvio, ficha: FichaFaturacao, o: OpcoesDaFolha): {
  /** A folha do técnico, como fica gravada antes de enviar */
  folha: ProjectState;
  /** Há alguma coisa a gravar nela? */
  mudou: boolean;
  /** As percentagens da folha não eram as da ficha */
  fiscalMuda: boolean;
  copia: FolhaEnviada;
  totais: TotaisEnvio;
} {
  const fiscal = fiscalDaFicha(ficha);
  const pct = (n: unknown) => Number(n) || 0;
  const fiscalMuda = pct(folha.fiscal?.IRS_percent) !== fiscal.IRS_percent || pct(folha.fiscal?.IVA_percent) !== fiscal.IVA_percent;
  const nifOuIban = !igual(folha.perfil.nif, ficha.nif) || !igual(folha.perfil.iban, ficha.iban);
  const nova: ProjectState = {
    ...folhaComAcordo(folha, l.producao.regras),
    ...(fiscalMuda ? { fiscal: { ...folha.fiscal, ...fiscal } } : {}),
    ...(nifOuIban ? { perfil: { ...folha.perfil, nif: ficha.nif, iban: ficha.iban } } : {}),
  };
  const copia = folhaParaEnvio(nova, l.producao, ficha, { departamento: l.departamento, ...o });
  return {
    folha: nova,
    mudou: fiscalMuda || nifOuIban || !segueAcordo(folha.tabela as any, l.producao.regras),
    fiscalMuda,
    copia,
    totais: totaisDoEnvio({ folha: copia, ficha, despesas: l.despesas }),
  };
}

/** O que convém confirmar antes de enviar, mas que não trava. */
export function avisosDaFolha(folha: Pick<ProjectState, "dias" | "tabela">, producao: Ligacao["producao"]): {
  fora: string[];
  zero: "salario" | "total" | null;
  outroAcordo: boolean;
} {
  const { totais } = calcProject({ formato: "publicidade", dias: folha.dias as Dia[], tabela: folha.tabela as any });
  return {
    fora: diasForaDaProducao(folha.dias, producao),
    zero: !Number(folha.tabela.salarioDia) ? "salario" : totais.ValorBruto === 0 ? "total" : null,
    outroAcordo: !segueAcordo(folha.tabela as any, producao.regras),
  };
}

export const temDias = (folha: Pick<ProjectState, "dias">) => diasTrabalhados(folha.dias).length > 0;
