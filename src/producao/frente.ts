// src/producao/frente.ts
//
// FOLHA DA FRENTE: uma linha por técnico, com os valores da ÚLTIMA versão
// ENVIADA. Serve a página da produção, a lista, o PDF, o Excel e a maquete.
//
// Nenhuma conta de horas se faz aqui: cada coluna é a soma do que o motor
// (calcProject) calculou dia a dia, e a parte fiscal sai toda de contasFiscais
// (fiscal.ts). A base de dados guarda os totais que o técnico viu ao enviar;
// `confereTotais` diz se batem com estes.
//
// As folhas DEVOLVIDAS aparecem na lista mas não entram em total nenhum: vão à
// parte, em `porCorrigir`, até o técnico as enviar outra vez.
import { ratesFor, round2 } from "../calc/engine";
import { calcProject } from "../calc/project";
import type { Periodo } from "./datas";
import { foraDoTotal, ESTADOS } from "./estados";
import { contasFiscais, taxaIvaDaFolha, type RegimeFiscal } from "./fiscal";
import { contarDias } from "./folhaEnvio";
import type { Departamento, Envio, EstadoLugar, Lugar, Producao, TotaisEnvio } from "./tipos";

/** Os números de uma linha da folha da frente. */
export type LinhaValores = {
  salarioDia: number;
  dias: number;
  /** Salário total (Σ salário de cada dia) */
  valor: number;
  refeicao: number;
  viatura: number;
  material: number;
  telefone: number;
  heA: number;
  heB: number;
  hr: number;
  /** Per diem e totais do dia acertados à mão: o que falta para as colunas
   *  somarem o valor bruto da folha. Quase sempre 0. */
  outros: number;
  /** Valor bruto da folha, do motor */
  honorarios: number;
  /** Despesas faturadas pelo técnico (entram na base) */
  despesas: number;
  base: number;
  /** 0 = sem IVA (isento) */
  ivaPct: number;
  iva: number;
  /** 0 = com dispensa de retenção */
  retencaoPct: number;
  retencao: number;
  liquido: number;
  /** Faturas em nome da produtora: sem IVA nem retenção, à parte da base */
  reembolsos: number;
  transferir: number;
};

/** O nome a mostrar: o da folha enviada; senão o indicativo; senão "Lugar n". */
export const nomeDoLugar = (l: Lugar, indice: number): string =>
  l.envio?.folha.perfil.nome?.trim() || l.nome?.trim() || `Lugar ${indice + 1}`;

/** A função a mostrar: a da folha enviada; senão a indicativa; senão "". */
export const funcaoDoLugar = (l: Lugar): string => l.envio?.folha.perfil.funcao?.trim() || l.funcao?.trim() || "";

/** O regime fiscal de um envio. Um envio sem ficha (não deve acontecer) lê-se
 *  das percentagens da própria folha. */
export function regimeDoEnvio(e: Pick<Envio, "ficha" | "folha">): RegimeFiscal {
  const f = e.ficha ?? {};
  const irs = Number(e.folha.fiscal?.IRS_percent) || 0;
  const iva = Number(e.folha.fiscal?.IVA_percent) || 0;
  return {
    isento53: f.isento53 ?? iva === 0,
    dispensaRetencao: f.dispensaRetencao ?? irs === 0,
    taxaRetencao: f.taxaRetencao ?? irs,
    taxaIva: f.taxaIva ?? taxaIvaDaFolha(iva),
  };
}

const soma = (xs: number[]) => round2(xs.reduce((s, x) => s + x, 0));

/**
 * Todas as colunas da folha da frente para UM envio.
 * Com `periodo`, só os dias (e as despesas) dentro dele. Nota: a recuperação de
 * um dia depende do dia SEGUINTE — cortar a folha no fim do período tira a
 * recuperação do último dia se o seguinte ficou de fora.
 */
export function linhaDaFrente(e: Pick<Envio, "folha" | "ficha" | "despesas">, periodo?: Periodo): LinhaValores {
  const { folha } = e;
  const dentro = (data: string) => !periodo || (data >= periodo.de && data <= periodo.ate);
  const dias = periodo ? folha.dias.filter((d) => dentro(d.data)) : folha.dias;
  const pc = calcProject({ formato: folha.formato, dias, tabela: folha.tabela, fiscal: folha.fiscal });
  const c = pc.calc;
  const honorarios = pc.totais.ValorBruto;
  const partes = {
    valor: soma(c.map((x) => x.salarioDia)),
    refeicao: soma(c.map((x) => x.ajRef)),
    viatura: soma(c.map((x) => x.ajViat)),
    material: soma(c.map((x) => x.ajMat)),
    telefone: soma(c.map((x) => x.ajTel)),
    heA: soma(c.map((x) => x.HEA_valor)),
    heB: soma(c.map((x) => x.HEB_valor)),
    hr: soma(c.map((x) => x.HR_valor)),
  };
  const f = contasFiscais(honorarios, (e.despesas ?? []).filter((d) => dentro(d.data)), regimeDoEnvio(e));
  return {
    salarioDia: round2(ratesFor(folha.tabela).salarioDia),
    dias: contarDias(folha, dias),
    ...partes,
    outros: round2(honorarios - soma(Object.values(partes))),
    honorarios,
    despesas: f.despesas,
    base: f.base,
    ivaPct: f.ivaPct,
    iva: f.iva,
    retencaoPct: f.retencaoPct,
    retencao: f.retencao,
    liquido: f.liquido,
    reembolsos: f.reembolsos,
    transferir: f.transferir,
  };
}

/** Os totais que seguem num envio (o que o técnico vê antes de enviar). */
export function totaisDoEnvio(e: Pick<Envio, "folha" | "ficha" | "despesas">): TotaisEnvio {
  const v = linhaDaFrente(e);
  return {
    honorarios: v.honorarios,
    despesas: v.despesas,
    base: v.base,
    iva: v.iva,
    retencao: v.retencao,
    liquido: v.liquido,
    reembolsos: v.reembolsos,
    transferir: v.transferir,
    dias: v.dias,
  };
}

/** Os totais guardados com o envio batem com os que o motor dá agora? Um
 *  cêntimo de diferença ainda conta como igual. */
export function confereTotais(e: Envio, v: LinhaValores): boolean {
  const t = e.totais ?? {};
  return (["base", "iva", "retencao", "liquido", "transferir"] as const).every(
    (k) => t[k] == null || Math.abs(Number(t[k]) - v[k]) < 0.015
  );
}

export type LinhaFrente = {
  /** Nº da linha dentro do departamento (1, 2, 3…) */
  n: number;
  lugarId: string;
  nome: string;
  funcao: string;
  estado: EstadoLugar;
  conviteFechado: boolean;
  /** Versão mostrada (null = nada enviado) */
  versao: number | null;
  /** null = lugar sem folha enviada ("—" em todas as colunas) */
  valores: LinhaValores | null;
  /** Os totais enviados não são os que o motor dá (ver confereTotais) */
  naoConfere: boolean;
};

const COLS_SOMA = [
  "dias", "valor", "refeicao", "viatura", "material", "telefone", "heA", "heB", "hr", "outros",
  "honorarios", "despesas", "base", "iva", "retencao", "liquido", "reembolsos", "transferir",
] as const;

export type TotaisFrente = Record<(typeof COLS_SOMA)[number], number> & {
  /** Quantas linhas há (lugares) */
  lugares: number;
  /** Quantas têm folha enviada, devolvidas incluídas */
  comFolha: number;
  /** Quantas folhas entram nos totais (as enviadas menos as devolvidas) */
  contadas: number;
  /** As mesmas folhas, separadas por regime de IVA */
  comIva: { folhas: number; base: number; iva: number };
  semIva: { folhas: number; base: number };
  /** Folhas devolvidas, FORA de todos os totais acima */
  porCorrigir: { folhas: number; base: number; transferir: number };
};

/** Totais das colunas: contam as folhas enviadas, menos as devolvidas. */
export function totaisDe(linhas: Pick<LinhaFrente, "estado" | "valores">[]): TotaisFrente {
  const valoresDe = (xs: typeof linhas) => xs.map((l) => l.valores).filter((v): v is LinhaValores => !!v);
  const contam = valoresDe(linhas.filter((l) => !foraDoTotal(l.estado)));
  const fora = valoresDe(linhas.filter((l) => foraDoTotal(l.estado)));
  const com = contam.filter((v) => v.ivaPct > 0), sem = contam.filter((v) => !(v.ivaPct > 0));
  const t = {
    lugares: linhas.length,
    comFolha: contam.length + fora.length,
    contadas: contam.length,
    comIva: { folhas: com.length, base: soma(com.map((v) => v.base)), iva: soma(com.map((v) => v.iva)) },
    semIva: { folhas: sem.length, base: soma(sem.map((v) => v.base)) },
    porCorrigir: { folhas: fora.length, base: soma(fora.map((v) => v.base)), transferir: soma(fora.map((v) => v.transferir)) },
  } as TotaisFrente;
  for (const k of COLS_SOMA) t[k] = soma(contam.map((v) => v[k]));
  return t;
}

/** Orçado contra real. `real` = custo da equipa sem IVA (as folhas que contam).
 *  Desvio positivo = gastou-se a mais. null = departamento sem orçamento. */
export type OrcadoReal = { orcado: number; real: number; desvio: number; desvioPct: number | null };

export function orcadoReal(orcado: number | null | undefined, real: number): OrcadoReal | null {
  if (orcado == null) return null;
  const desvio = round2(real - orcado);
  return { orcado, real, desvio, desvioPct: orcado > 0 ? Math.round((desvio / orcado) * 1000) / 10 : null };
}

/** As folhas que ainda vão mexer no real: as que não chegaram e as devolvidas.
 *  Um convite cancelado já não traz nada. */
const folhasQueFaltam = (linhas: LinhaFrente[]) =>
  linhas.filter((l) => !l.conviteFechado && (!l.valores || foraDoTotal(l.estado))).length;

/** Faltam folhas e ainda se está abaixo do orçado: esse desvio não é poupança,
 *  é só o que ainda não chegou. Já acima, o desvio é certo e só pode crescer. */
export const desvioParcial = (o: OrcadoReal, faltam: number) => faltam > 0 && o.desvio <= 0;

export const dizFaltam = (n: number) => (n === 1 ? "falta 1 folha" : `faltam ${n} folhas`);

export type FrenteDepartamento = {
  depId: string;
  departamento: string;
  orcamento: number | null;
  linhas: LinhaFrente[];
  totais: TotaisFrente;
  orcado: OrcadoReal | null;
  /** Folhas que ainda faltam para o real ser o final. Também numa produção
   *  fechada: o que não chegou não é poupança, e ela pode reabrir-se. */
  faltam: number;
};

export type FrenteProducao = {
  blocos: FrenteDepartamento[];
  totais: TotaisFrente;
  /** Só dos departamentos com orçamento, para comparar o que é comparável */
  orcado: OrcadoReal | null;
  /** Há departamentos sem orçamento (e por isso fora da comparação acima) */
  orcadoParcial: boolean;
  /** Folhas que faltam nos departamentos com orçamento */
  faltam: number;
};

function linhasDe(dep: Departamento, periodo?: Periodo): LinhaFrente[] {
  return dep.lugares.map((l, i) => {
    const valores = l.envio ? linhaDaFrente(l.envio, periodo) : null;
    return {
      n: i + 1,
      lugarId: l.id,
      nome: nomeDoLugar(l, i),
      funcao: funcaoDoLugar(l),
      estado: l.estado,
      conviteFechado: !!l.conviteFechado,
      versao: l.envio?.versao ?? null,
      valores,
      naoConfere: !!l.envio && !!valores && !periodo && !confereTotais(l.envio, valores),
    };
  });
}

function blocoDe(dep: Departamento, periodo?: Periodo): FrenteDepartamento {
  const linhas = linhasDe(dep, periodo);
  const totais = totaisDe(linhas);
  const orcamento = dep.orcamento ?? null;
  // Com um período escolhido não se compara: o orçamento é da produção inteira
  return {
    depId: dep.id, departamento: dep.nome, orcamento, linhas, totais,
    orcado: periodo ? null : orcadoReal(orcamento, totais.base),
    faltam: folhasQueFaltam(linhas),
  };
}

/** Folha da frente de um departamento (undefined se não existe). */
export function frenteDoDepartamento(p: Producao, depId: string, periodo?: Periodo): FrenteDepartamento | undefined {
  const dep = p.departamentos.find((d) => d.id === depId);
  return dep && blocoDe(dep, periodo);
}

/** Folha da frente da produção inteira: um bloco por departamento + total geral. */
export function frenteDaProducao(p: Producao, periodo?: Periodo): FrenteProducao {
  const blocos = p.departamentos.map((d) => blocoDe(d, periodo));
  const com = blocos.filter((b) => b.orcado);
  return {
    blocos,
    totais: totaisDe(blocos.flatMap((b) => b.linhas)),
    orcado: com.length ? orcadoReal(soma(com.map((b) => b.orcado!.orcado)), soma(com.map((b) => b.orcado!.real))) : null,
    orcadoParcial: com.length > 0 && com.length < blocos.length,
    faltam: com.reduce((s, b) => s + b.faltam, 0),
  };
}

/** Quantos lugares há em cada estado. */
export function contarEstados(p: Pick<Producao, "departamentos">): Record<EstadoLugar, number> {
  const n = Object.fromEntries(ESTADOS.map((e) => [e, 0])) as Record<EstadoLugar, number>;
  for (const d of p.departamentos) for (const l of d.lugares) n[l.estado]++;
  return n;
}

/** Todos os lugares de uma produção, com o departamento e a posição nele. */
export const todosLugares = (p: Pick<Producao, "departamentos">) =>
  p.departamentos.flatMap((departamento) => departamento.lugares.map((lugar, indice) => ({ departamento, lugar, indice })));

/** O lugar pelo id. */
export const encontrarLugar = (p: Pick<Producao, "departamentos"> | null | undefined, lugarId?: string | null) =>
  p && lugarId ? todosLugares(p).find((x) => x.lugar.id === lugarId) : undefined;

/** Há folhas (das que contam ou estão por corrigir) com dias ou despesas fora das
 *  datas da produção? Esses só aparecem na frente da produção inteira: nenhuma
 *  semana os mostra, e a soma das semanas fica abaixo do total. */
export function temForaDasDatas(p: Pick<Producao, "departamentos" | "inicio" | "fim">): boolean {
  const fora = (d?: string | null) => !!d && (d < p.inicio || d > p.fim);
  return todosLugares(p).some(({ lugar: l }) =>
    !!l.envio && ((l.envio.folha?.dias ?? []).some((d: { data?: string }) => fora(d.data)) || l.envio.despesas.some((x) => fora(x.data))));
}
