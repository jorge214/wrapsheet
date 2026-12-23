// src/producao/folhaEnvio.ts
//
// Da folha do técnico para a cópia que segue num envio, e o que mudou entre
// duas cópias.
//
// A cópia leva só o que faz parte da folha: nada do registo rápido (a que horas
// se marcou), do "pago" do técnico, do perfil a que pertence ou do id dela.
import { calcProject } from "../calc/project";
import type { Dia } from "../calc/types";
import { formatNumber } from "../format/money";
import type { ProjectState } from "../storage/projects";
import { fmtDiaMes, fmtPeriodo, partesData } from "./datas";
import type { CondBox, FichaFaturacao, FolhaEnviada, Ligacao, ProducaoDoTecnico, TipoDespesa } from "./tipos";

/** Tamanho a partir do qual as imagens das condições de trabalho ficam de fora
 *  (a base de dados recusa folhas acima de 1,5 MB). */
const MAX_CARACTERES = 900_000;

const CAMPOS_DO_DIA: readonly (keyof Dia)[] = [
  "descricao", "data", "continuo", "cont", "salarioDia", "inicio", "refeicaoTrabalho", "jantarTrabalho", "fim",
  "meioDia", "tempoTransporteMin", "diaSemTrabalho", "ajRefeicao", "ajViatura", "ajTelefone", "ajMaterial",
  "ajPerDiem", "heaHoras", "hebHoras", "hrHoras", "heaValor", "hebValor", "hrValor", "totalDia",
];

function diaLimpo(d: Dia): Dia {
  const out: Record<string, unknown> = {};
  for (const k of CAMPOS_DO_DIA) if (d[k] !== undefined) out[k] = d[k];
  return out as unknown as Dia;
}

/** As percentagens que a folha passa a mostrar: as da ficha de faturação. */
export const fiscalDaFicha = (f: Pick<FichaFaturacao, "isento53" | "dispensaRetencao" | "taxaRetencao" | "taxaIva">) => ({
  IRS_percent: f.dispensaRetencao ? 0 : f.taxaRetencao,
  IVA_percent: f.isento53 ? 0 : f.taxaIva,
});

export type OpcoesFolha = {
  departamento: string;
  idioma?: string;
  regiao?: string;
  moeda?: string;
  semMarca?: boolean;
};

/** A cópia da folha, pronta a enviar: com os dados da produção, o NIF e o IBAN
 *  da ficha, e as percentagens dela. Não altera a folha que recebe. */
export function folhaParaEnvio(
  p: Pick<ProjectState, "perfil" | "projeto" | "dias" | "tabela" | "notas" | "condicoes" | "condTitulo" | "condBoxes">,
  producao: Pick<ProducaoDoTecnico, "nome" | "produtora" | "nif" | "inicio" | "fim">,
  ficha: FichaFaturacao,
  o: OpcoesFolha
): FolhaEnviada {
  const { zeroOk: _z, semSemente: _s, fimNovoDia: _f, ...tabela } = p.tabela as unknown as Record<string, unknown>;
  const folha: FolhaEnviada = {
    formato: "publicidade",
    perfil: {
      nome: p.perfil.nome,
      email: p.perfil.email,
      telefone: p.perfil.telefone,
      departamento: o.departamento || p.perfil.departamento,
      funcao: p.perfil.funcao,
      empresa: p.perfil.empresa,
      nif: ficha.nif,
      iban: ficha.iban,
      swift: p.perfil.swift,
    },
    projeto: {
      titulo: p.projeto.titulo,
      // Um título que era só o nome da produção segue o nome que ela tem agora
      folhaTitulo: p.projeto.folhaTitulo && p.projeto.folhaTitulo !== p.projeto.filme ? p.projeto.folhaTitulo : producao.nome,
      filme: producao.nome,
      produtora: producao.produtora,
      nifProdutora: producao.nif,
      semana: p.projeto.semana || fmtPeriodo(producao.inicio, producao.fim),
      mes: p.projeto.mes,
      ano: p.projeto.ano,
      totalDias: p.projeto.totalDias,
    },
    dias: (p.dias as Dia[]).map(diaLimpo),
    tabela: tabela as unknown as FolhaEnviada["tabela"],
    fiscal: fiscalDaFicha(ficha),
    notas: p.notas || undefined,
    condicoes: p.condicoes || undefined,
    condTitulo: p.condTitulo || undefined,
    condBoxes: p.condBoxes?.length ? p.condBoxes : undefined,
    idioma: o.idioma,
    regiao: o.regiao,
    moeda: o.moeda,
    semMarca: o.semMarca || undefined,
  };
  // Sem undefined pelo meio, e numa cópia à parte
  const copia = JSON.parse(JSON.stringify(folha)) as FolhaEnviada;
  if (JSON.stringify(copia).length > MAX_CARACTERES && copia.condBoxes) {
    copia.condBoxes = copia.condBoxes.map(({ img: _img, ...c }: CondBox) => c);
  }
  return copia;
}

// ─── O que mudou entre duas versões ───────────────────────────────────────────

const dinheiro = (n: number) => `${formatNumber(n, 2)} €`;

/** Campo da folha → como se diz, e como se escreve o valor. */
const CAMPOS_DIA: { k: keyof Dia; nome: string; fmt?: (v: any) => string; vazio?: unknown }[] = [
  { k: "inicio", nome: "entrada" },
  { k: "fim", nome: "saída" },
  { k: "refeicaoTrabalho", nome: "almoço em trabalho", vazio: "00:00" },
  { k: "jantarTrabalho", nome: "jantar em trabalho", vazio: "00:00" },
  { k: "tempoTransporteMin", nome: "transporte", fmt: (v) => `${v} min`, vazio: 0 },
  { k: "salarioDia", nome: "salário do dia", fmt: dinheiro },
  { k: "ajRefeicao", nome: "refeição", fmt: dinheiro, vazio: 0 },
  { k: "ajViatura", nome: "viatura", fmt: dinheiro, vazio: 0 },
  { k: "ajMaterial", nome: "material", fmt: dinheiro, vazio: 0 },
  { k: "ajTelefone", nome: "telefone", fmt: dinheiro, vazio: 0 },
  { k: "ajPerDiem", nome: "per diem", fmt: dinheiro, vazio: 0 },
  { k: "heaHoras", nome: "horas extra A", fmt: (v) => `${String(v).replace(".", ",")} h` },
  { k: "hebHoras", nome: "horas extra B", fmt: (v) => `${String(v).replace(".", ",")} h` },
  { k: "hrHoras", nome: "horas de recuperação", fmt: (v) => `${String(v).replace(".", ",")} h` },
  { k: "heaValor", nome: "valor das horas extra A", fmt: dinheiro },
  { k: "hebValor", nome: "valor das horas extra B", fmt: dinheiro },
  { k: "hrValor", nome: "valor da recuperação", fmt: dinheiro },
  { k: "totalDia", nome: "total do dia", fmt: dinheiro },
];

const CAMPOS_TABELA: { k: string; nome: string; fmt: (v: number) => string }[] = [
  { k: "salarioDia", nome: "salário por dia", fmt: dinheiro },
  { k: "rateHEA", nome: "taxa da hora extra A", fmt: (v) => `${dinheiro(v)}/h` },
  { k: "rateHEB", nome: "taxa da hora extra B", fmt: (v) => `${dinheiro(v)}/h` },
  { k: "rateHR", nome: "taxa da recuperação", fmt: (v) => `${dinheiro(v)}/h` },
];

/** As diferenças de uma versão para a seguinte, em frases curtas em português
 *  (área da produtora). As linhas comparam-se pela DATA: juntar um dia no meio
 *  não faz parecer que mudaram todos. */
export function oQueMudou(antes: FolhaEnviada, depois: FolhaEnviada): string[] {
  const out: string[] = [];
  const rotulo = (iso: string) => `Dia ${fmtDiaMes(iso)}`;
  // Duas linhas com a mesma data (dois filmes no mesmo dia) são duas chaves
  const porChave = (dias: Dia[]) => {
    const vistos = new Map<string, number>();
    return new Map(dias.map((d) => {
      const n = (vistos.get(d.data) ?? 0) + 1;
      vistos.set(d.data, n);
      return [`${d.data}#${n}`, d] as const;
    }));
  };
  const a = porChave(antes.dias), b = porChave(depois.dias);
  for (const [k, d] of b) {
    const v = a.get(k);
    if (!v) {
      out.push(`${rotulo(d.data)}: dia novo${d.inicio && d.fim ? ` (${d.inicio}–${d.fim})` : ""}.`);
      continue;
    }
    for (const c of CAMPOS_DIA) {
      const x = v[c.k] ?? c.vazio, y = d[c.k] ?? c.vazio;
      if (x === y) continue;
      const diz = (z: unknown) => (z == null || z === "" ? "vazio" : c.fmt ? c.fmt(z) : String(z));
      out.push(`${rotulo(d.data)}: ${c.nome} de ${diz(x)} para ${diz(y)}.`);
    }
    if (!!v.meioDia !== !!d.meioDia) out.push(`${rotulo(d.data)}: ${d.meioDia ? "passou a meio dia" : "passou a dia inteiro"}.`);
    if (!!v.diaSemTrabalho !== !!d.diaSemTrabalho) out.push(`${rotulo(d.data)}: ${d.diaSemTrabalho ? "passou a dia sem trabalho" : "passou a dia de trabalho"}.`);
  }
  for (const [k, d] of a) if (!b.has(k)) out.push(`${rotulo(d.data)}: dia retirado.`);
  for (const c of CAMPOS_TABELA) {
    const x = (antes.tabela as any)[c.k], y = (depois.tabela as any)[c.k];
    if (x === y || (x == null && y == null)) continue;
    const diz = (z: unknown) => (z == null ? "automático" : c.fmt(Number(z)));
    out.push(`${c.nome[0].toUpperCase()}${c.nome.slice(1)}: de ${diz(x)} para ${diz(y)}.`);
  }
  const f = (x: FolhaEnviada) => [Number(x.fiscal?.IRS_percent) || 0, Number(x.fiscal?.IVA_percent) || 0];
  const [irsA, ivaA] = f(antes), [irsB, ivaB] = f(depois);
  if (irsA !== irsB) out.push(`Retenção: de ${String(irsA).replace(".", ",")} % para ${String(irsB).replace(".", ",")} %.`);
  if (ivaA !== ivaB) out.push(`IVA: de ${String(ivaA).replace(".", ",")} % para ${String(ivaB).replace(".", ",")} %.`);
  if ((antes.notas ?? "") !== (depois.notas ?? "")) out.push("As notas da folha mudaram.");
  return out;
}

/** As datas trabalhadas de uma folha, por ordem. */
export const diasTrabalhados = (dias: Pick<Dia, "data" | "diaSemTrabalho">[]) =>
  dias.filter((d) => !d.diaSemTrabalho && /^\d{4}-\d{2}-\d{2}/.test(d.data)).map((d) => d.data.slice(0, 10)).sort();

/** Dias fora das datas da produção (preparação, devoluções…): só para avisar. */
export function diasForaDaProducao(dias: Pick<Dia, "data" | "diaSemTrabalho">[], p: { inicio: string; fim: string }): string[] {
  return diasTrabalhados(dias).filter((d) => d < p.inicio || d > p.fim);
}

/** Quantos dias tem a folha, contados como no PDF (meio dia = 0,5). */
export function contarDias(folha: Pick<FolhaEnviada, "dias" | "projeto">, dias: Dia[] = folha.dias): number {
  if (dias === folha.dias && typeof folha.projeto?.totalDias === "number") return folha.projeto.totalDias;
  return dias.reduce((s, d) => s + (d.diaSemTrabalho ? 0 : d.meioDia ? 0.5 : 1), 0);
}

/** A folha mudou desde a última versão enviada? Pelo que conta para a produtora:
 *  o valor bruto, os dias e as despesas. Sem versões, não há com que comparar. */
export function porEnviar(p: Pick<ProjectState, "dias" | "tabela" | "projeto">, l: Pick<Ligacao, "versoes" | "despesas">): boolean {
  const t = l.versoes[l.versoes.length - 1]?.totais;
  if (!t) return false;
  const soma = (tipo: TipoDespesa) => l.despesas.filter((d) => d.tipo === tipo).reduce((s, d) => s + d.valor, 0);
  const agora = {
    honorarios: calcProject({ formato: "publicidade", dias: p.dias as Dia[], tabela: p.tabela as any }).totais.ValorBruto,
    dias: contarDias(p as any),
    despesas: soma("faturada"),
    reembolsos: soma("reembolso"),
  };
  return (Object.keys(agora) as (keyof typeof agora)[]).some((k) => t[k] != null && Math.abs(Number(t[k]) - agora[k]) >= 0.005);
}

/** Mês e ano a que a folha pertence, pela primeira data da produção. */
export const mesDaProducao = (inicio: string) => {
  const { a, m } = partesData(inicio);
  return { mes: m, ano: a };
};
