// src/maquete/frente.ts
//
// FOLHA DA FRENTE da maquete "WrapSheet Produção": uma linha por técnico, as
// colunas da folha de papel, valores da ÚLTIMA versão ENVIADA.
//
// Nada aqui faz contas de dinheiro por conta própria: cada coluna é a soma do
// que o motor (calcProject) já calculou dia a dia, e o Valor final é
// exatamente pc.totais.ValorFinal — nunca recalculado. round2 em cada soma,
// como o motor faz.
//
// As folhas DEVOLVIDAS aparecem na lista mas não entram em total nenhum:
// vão à parte, em `porCorrigir`, até o técnico as enviar outra vez.
import { ratesFor, round2 } from "../calc/engine";
import { calcProject } from "../calc/project";
import {
  ESTADOS_FASE2,
  funcaoDoLugar,
  nomeDoLugar,
  ultimoEnvio,
  type EstadoLugar,
  type FolhaMaquete,
  type Periodo,
  type Producao,
} from "./dados";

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
  irsPct: number;
  ivaPct: number;
  /** Valor bruto (o do motor) */
  bruto: number;
  irs: number;
  iva: number;
  /** total − IRS + IVA (= calcProject().totais.ValorFinal) */
  valorFinal: number;
};

export type LinhaFrente = {
  /** Nº da linha dentro do departamento (1, 2, 3…) */
  n: number;
  lugarId: string;
  nome: string;
  funcao: string;
  estado: EstadoLugar;
  /** Versão enviada mostrada (null = nada enviado) */
  versao: number | null;
  /** null = lugar sem folha enviada ("—" em todas as colunas) */
  valores: LinhaValores | null;
};

/** Uma folha devolvida não conta nos totais (está por corrigir). */
export const foraDoTotal = (estado: EstadoLugar) => estado === "devolvida";

export type TotaisFrente = {
  dias: number;
  valor: number;
  refeicao: number;
  viatura: number;
  material: number;
  telefone: number;
  heA: number;
  heB: number;
  hr: number;
  /** Custo da equipa (sem IVA): Σ Valor bruto, antes de IRS e IVA */
  bruto: number;
  irs: number;
  iva: number;
  /** A transferir aos técnicos: Σ Valor final */
  valorFinal: number;
  /** Quantas linhas têm valores (folhas enviadas, devolvidas incluídas) */
  comFolha: number;
  /** Quantas folhas entram nos totais (as enviadas menos as devolvidas) */
  contadas: number;
  /** Todas as folhas que contam já foram pagas (o dinheiro já foi transferido) */
  tudoPago: boolean;
  /** Folhas devolvidas, FORA de todos os totais acima */
  porCorrigir: { folhas: number; bruto: number; valorFinal: number };
  /** Quantas linhas há (lugares) */
  lugares: number;
};

export type FrenteDepartamento = {
  depId: string;
  departamento: string;
  linhas: LinhaFrente[];
  totais: TotaisFrente;
};

export type FrenteProducao = {
  blocos: FrenteDepartamento[];
  totais: TotaisFrente;
};

/** Os dias da folha dentro do período (datas inclusivas). Sem período = todos.
 *  Nota: a recuperação (HR) de um dia depende do dia SEGUINTE — cortar a folha
 *  no fim do período tira a HR do último dia se o seguinte ficou de fora. */
function diasNoPeriodo(folha: FolhaMaquete, periodo?: Periodo) {
  if (!periodo) return folha.dias;
  return folha.dias.filter((d) => d.data >= periodo.de && d.data <= periodo.ate);
}

const soma = (xs: number[]) => round2(xs.reduce((s, x) => s + x, 0));

/** Todas as colunas da folha da frente para UMA folha. */
export function linhaDaFrente(folha: FolhaMaquete, periodo?: Periodo): LinhaValores {
  const dias = diasNoPeriodo(folha, periodo);
  const pc = calcProject({ formato: folha.formato, dias, tabela: folha.tabela, fiscal: folha.fiscal });
  const c = pc.calc;
  return {
    salarioDia: round2(ratesFor(folha.tabela).salarioDia),
    // A mesma contagem do "Total Dias" do PDF (buildPdfHtml)
    dias: dias.reduce((acc, d) => acc + (d.diaSemTrabalho ? 0 : d.meioDia ? 0.5 : 1), 0),
    valor: soma(c.map((x) => x.salarioDia)),
    refeicao: soma(c.map((x) => x.ajRef)),
    viatura: soma(c.map((x) => x.ajViat)),
    material: soma(c.map((x) => x.ajMat)),
    telefone: soma(c.map((x) => x.ajTel)),
    heA: soma(c.map((x) => x.HEA_valor)),
    heB: soma(c.map((x) => x.HEB_valor)),
    hr: soma(c.map((x) => x.HR_valor)),
    irsPct: Number(folha.fiscal?.IRS_percent ?? 0),
    ivaPct: Number(folha.fiscal?.IVA_percent ?? 0),
    bruto: pc.totais.ValorBruto,
    irs: pc.totais.IRS_valor,
    iva: pc.totais.IVA_valor,
    valorFinal: pc.totais.ValorFinal,
  };
}

const COLS_SOMA = [
  "dias", "valor", "refeicao", "viatura", "material", "telefone",
  "heA", "heB", "hr", "bruto", "irs", "iva", "valorFinal",
] as const;

/** Totais das colunas: contam as folhas enviadas, menos as devolvidas. */
export function totaisDe(linhas: { estado: EstadoLugar; valores: LinhaValores | null }[]): TotaisFrente {
  const valoresDe = (xs: typeof linhas) => xs.map((l) => l.valores).filter((v): v is LinhaValores => !!v);
  const contam = valoresDe(linhas.filter((l) => !foraDoTotal(l.estado)));
  const fora = valoresDe(linhas.filter((l) => foraDoTotal(l.estado)));
  const t = {
    comFolha: contam.length + fora.length,
    contadas: contam.length,
    tudoPago: contam.length > 0 && linhas.every((l) => !l.valores || foraDoTotal(l.estado) || l.estado === "paga"),
    lugares: linhas.length,
    porCorrigir: {
      folhas: fora.length,
      bruto: soma(fora.map((v) => v.bruto)),
      valorFinal: soma(fora.map((v) => v.valorFinal)),
    },
  } as TotaisFrente;
  for (const k of COLS_SOMA) t[k] = soma(contam.map((v) => v[k]));
  return t;
}

/** Folha da frente de um departamento (undefined se o departamento não existe). */
export function frenteDoDepartamento(
  producao: Producao,
  depId: string,
  periodo?: Periodo
): FrenteDepartamento | undefined {
  const dep = producao.departamentos.find((d) => d.id === depId);
  if (!dep) return undefined;
  const linhas: LinhaFrente[] = dep.lugares.map((lugar, i) => {
    const env = ultimoEnvio(lugar);
    return {
      n: i + 1,
      lugarId: lugar.id,
      nome: nomeDoLugar(lugar, i),
      funcao: funcaoDoLugar(lugar),
      estado: lugar.estado,
      versao: env ? env.versao : null,
      valores: env ? linhaDaFrente(env.folha, periodo) : null,
    };
  });
  return { depId: dep.id, departamento: dep.nome, linhas, totais: totaisDe(linhas) };
}

/** Folha da frente da produção inteira: um bloco por departamento + total geral. */
export function frenteDaProducao(producao: Producao, periodo?: Periodo): FrenteProducao {
  const blocos = producao.departamentos
    .map((d) => frenteDoDepartamento(producao, d.id, periodo))
    .filter((b): b is FrenteDepartamento => !!b);
  return { blocos, totais: totaisDe(blocos.flatMap((b) => b.linhas)) };
}

export type ResumoProducao = {
  lugares: number;
  porEstado: Record<EstadoLugar, number>;
  /** Lugares com pelo menos uma folha enviada (inclui aprovadas, pagas, devolvidas) */
  enviadas: number;
  /** Lugares sem folha nenhuma (convidado + aceite) */
  emFalta: number;
  /** Os totais da folha da frente da produção inteira (devolvidas à parte) */
  totais: TotaisFrente;
  /** Σ Valor final das folhas que contam (= totais.valorFinal) */
  totalAPagar: number;
  /** Σ Valor final das folhas já pagas (Fase 2) */
  totalPago: number;
  /** Algum lugar num estado da Fase 2 */
  temFase2: boolean;
};

/** Contagens por estado e totais em dinheiro de uma produção. */
export function resumoProducao(producao: Producao): ResumoProducao {
  const porEstado: Record<EstadoLugar, number> = {
    convidado: 0, aceite: 0, enviada: 0, aprovada: 0, paga: 0, devolvida: 0,
  };
  const { blocos, totais } = frenteDaProducao(producao);
  const pagos: number[] = [];
  for (const l of blocos.flatMap((b) => b.linhas)) {
    porEstado[l.estado]++;
    if (l.valores && l.estado === "paga") pagos.push(l.valores.valorFinal);
  }
  return {
    lugares: totais.lugares,
    porEstado,
    enviadas: totais.comFolha,
    emFalta: totais.lugares - totais.comFolha,
    totais,
    totalAPagar: totais.valorFinal,
    totalPago: soma(pagos),
    temFase2: ESTADOS_FASE2.some((e) => porEstado[e] > 0),
  };
}
