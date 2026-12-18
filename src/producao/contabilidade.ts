// src/producao/contabilidade.ts
//
// O mapa para o CONTABILISTA: uma linha por técnico, com as colunas fiscais. A
// mesma tabela dá o Excel, o CSV e o PDF (contabilidadeHtml.ts), para os três
// dizerem sempre o mesmo. Os valores são os da folha da frente (frente.ts).
import { fmtData, fmtDiaDe } from "./datas";
import { foraDoTotal, ROTULO_ESTADO } from "./estados";
import { compararRecibo, reciboDeOutraVersao } from "./faturar";
import { fmtIban, fmtNif } from "./ficha";
import { frenteDaProducao, todosLugares, type LinhaValores } from "./frente";
import type { Folha, Coluna } from "./xlsx";
import type { Lugar, Producao } from "./tipos";

export type LinhaContabilidade = {
  departamento: string;
  nome: string;
  funcao: string;
  lugar: Lugar;
  valores: LinhaValores;
  /** Devolvida: aparece na tabela mas fica fora dos totais */
  fora: boolean;
  /** Os dados fiscais da produção já foram apagados (e os recibos com eles) */
  apagados?: boolean;
};

/** As linhas com folha enviada. `depId` = só um departamento. */
export function linhasContabilidade(p: Producao, depId?: string): LinhaContabilidade[] {
  const lugares = new Map(todosLugares(p).map((x) => [x.lugar.id, x.lugar]));
  return frenteDaProducao(p)
    .blocos.filter((b) => !depId || b.depId === depId)
    .flatMap((b) =>
      b.linhas.flatMap((l) =>
        l.valores
          ? [{ departamento: b.departamento, nome: l.nome, funcao: l.funcao, lugar: lugares.get(l.lugarId)!, valores: l.valores, fora: foraDoTotal(l.estado), apagados: !!p.dadosApagadosEm }]
          : []
      )
    );
}

/** O que dizer do recibo, em poucas palavras. */
export function situacaoRecibo(l: Pick<Lugar, "recibo" | "aprovadaVersao" | "estado">, v: LinhaValores, apagados = false): string {
  if (!l.recibo) return apagados ? "Apagado com os dados fiscais" : l.estado === "aprovada" || l.estado === "paga" ? "Sem recibo" : "";
  // Reaberta depois do recibo: ainda não há versão aprovada com que o comparar
  if (l.aprovadaVersao == null) return "Recibo de antes de reabrir";
  if (reciboDeOutraVersao(l.recibo, l.aprovadaVersao)) return "Recibo de outra versão";
  return compararRecibo(l.recibo, v).length ? "Não bate com a folha" : "Bate certo";
}

const pct = (n: number) => n / 100;

type Def = Coluna & { valor: (l: LinhaContabilidade) => string | number | null; soma?: boolean };

/** As colunas, pela ordem em que saem. */
export const COLUNAS_CONTABILIDADE: Def[] = [
  { titulo: "Departamento", largura: 16, valor: (l) => l.departamento },
  { titulo: "Nome", largura: 24, valor: (l) => l.nome },
  { titulo: "Função", largura: 24, valor: (l) => l.funcao },
  { titulo: "Nome fiscal", largura: 26, valor: (l) => l.lugar.envio?.ficha.nomeFiscal ?? null },
  { titulo: "NIF", largura: 13, valor: (l) => fmtNif(l.lugar.envio?.ficha.nif) || null },
  { titulo: "Morada", largura: 34, valor: (l) => l.lugar.envio?.ficha.morada ?? null },
  { titulo: "IBAN", largura: 31, valor: (l) => fmtIban(l.lugar.envio?.ficha.iban) || null },
  { titulo: "Dias", largura: 7, tipo: "numero", valor: (l) => l.valores.dias, soma: true },
  { titulo: "Honorários", largura: 13, tipo: "dinheiro", valor: (l) => l.valores.honorarios, soma: true },
  { titulo: "Despesas faturadas", largura: 13, tipo: "dinheiro", valor: (l) => l.valores.despesas, soma: true },
  { titulo: "Base (sem IVA)", largura: 14, tipo: "dinheiro", valor: (l) => l.valores.base, soma: true },
  { titulo: "Regime de IVA", largura: 17, valor: (l) => (l.valores.ivaPct > 0 ? "Com IVA" : "Isento (art. 53.º)") },
  { titulo: "Taxa de IVA", largura: 9, tipo: "percentagem", valor: (l) => pct(l.valores.ivaPct) },
  { titulo: "IVA", largura: 12, tipo: "dinheiro", valor: (l) => l.valores.iva, soma: true },
  { titulo: "Retenção", largura: 19, valor: (l) => (l.valores.retencaoPct > 0 ? "Com retenção" : "Dispensa de retenção") },
  { titulo: "Taxa de retenção", largura: 10, tipo: "percentagem", valor: (l) => pct(l.valores.retencaoPct) },
  { titulo: "IRS retido", largura: 12, tipo: "dinheiro", valor: (l) => l.valores.retencao, soma: true },
  { titulo: "Líquido do recibo", largura: 14, tipo: "dinheiro", valor: (l) => l.valores.liquido, soma: true },
  { titulo: "Reembolsos", largura: 12, tipo: "dinheiro", valor: (l) => l.valores.reembolsos, soma: true },
  { titulo: "A transferir", largura: 13, tipo: "dinheiro", valor: (l) => l.valores.transferir, soma: true },
  { titulo: "Nº do recibo", largura: 14, valor: (l) => l.lugar.recibo?.numero ?? null },
  { titulo: "Valor do recibo", largura: 13, tipo: "dinheiro", valor: (l) => l.lugar.recibo?.total ?? null },
  { titulo: "Recibo e folha", largura: 19, valor: (l) => situacaoRecibo(l.lugar, l.valores, l.apagados) || null },
  { titulo: "Estado da folha", largura: 22, valor: (l) => (l.fora ? "Devolvida (fora dos totais)" : ROTULO_ESTADO[l.lugar.estado]) },
  { titulo: "Versão", largura: 7, valor: (l) => `v${l.lugar.envio?.versao ?? ""}` },
  { titulo: "Enviada em", largura: 12, valor: (l) => (l.lugar.envio ? fmtDiaDe(l.lugar.envio.enviadoEm) : null) },
  { titulo: "Paga em", largura: 12, valor: (l) => (l.lugar.pagaEm ? fmtData(l.lugar.pagaEm) : null) },
  { titulo: "Referência do pagamento", largura: 22, valor: (l) => l.lugar.pagaRef ?? null },
];

const somaDe = (linhas: LinhaContabilidade[], c: Def) =>
  Math.round(linhas.filter((l) => !l.fora).reduce((s, l) => s + (Number(c.valor(l)) || 0), 0) * 100) / 100;

/** A folha "Contabilidade": uma linha por técnico e os totais no fim. */
export function folhaContabilidade(p: Producao, depId?: string): Folha {
  const linhas = linhasContabilidade(p, depId);
  return {
    nome: "Contabilidade",
    colunas: COLUNAS_CONTABILIDADE.map(({ titulo, largura, tipo }) => ({ titulo, largura, tipo })),
    linhas: linhas.map((l) => COLUNAS_CONTABILIDADE.map((c) => c.valor(l))),
    totais: COLUNAS_CONTABILIDADE.map((c, i) => (i === 0 ? "Total (sem as devolvidas)" : c.soma ? somaDe(linhas, c) : null)),
  };
}

const COLUNAS_DESPESAS: Coluna[] = [
  { titulo: "Departamento", largura: 16 },
  { titulo: "Nome", largura: 24 },
  { titulo: "Tipo", largura: 34 },
  { titulo: "Data", largura: 12 },
  { titulo: "Descrição", largura: 40 },
  { titulo: "Valor", largura: 12, tipo: "dinheiro" },
  { titulo: "Documento", largura: 30 },
];

/** A folha "Despesas": cada despesa, com o tipo por extenso. */
export function folhaDespesas(p: Producao, depId?: string): Folha {
  const linhas = linhasContabilidade(p, depId).flatMap((l) =>
    (l.lugar.envio?.despesas ?? []).map((d) => [
      l.departamento, l.nome,
      (d.tipo === "faturada" ? "Faturada pelo técnico (no recibo dele)" : "Fatura em nome da produtora (reembolso)") + (l.fora ? " · devolvida" : ""),
      fmtData(d.data), d.descricao, d.valor, d.documento?.nome ?? null,
    ])
  );
  return { nome: "Despesas", colunas: COLUNAS_DESPESAS, linhas };
}

/** As folhas do Excel. A das despesas só aparece se houver alguma. */
export function folhasExcel(p: Producao, depId?: string): Folha[] {
  const desp = folhaDespesas(p, depId);
  return [folhaContabilidade(p, depId), ...(desp.linhas.length ? [desp] : [])];
}

// ─── CSV ──────────────────────────────────────────────────────────────────────

/** Uma célula do CSV. Um texto que comece por = + - @ é lido pelo Excel como
 *  fórmula: leva um apóstrofo à frente (os nomes vêm de fora). */
function celula(v: string | number | null | undefined, tipo?: Coluna["tipo"]): string {
  if (v == null || v === "") return "";
  if (typeof v === "number") {
    const n = tipo === "percentagem" ? v * 100 : v;
    return (tipo === "dinheiro" ? n.toFixed(2) : String(Math.round(n * 100) / 100)).replace(".", ",");
  }
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV como o Excel português o abre: ponto e vírgula, vírgula decimal e a
 *  marca de UTF-8 no início (sem ela os acentos saem trocados). */
export function csv(f: Folha): string {
  const linha = (xs: (string | number | null | undefined)[]) => xs.map((v, i) => celula(v, f.colunas[i]?.tipo)).join(";");
  const tit = f.colunas.map((c) => celula(c.tipo === "percentagem" ? `${c.titulo} (%)` : c.titulo)).join(";");
  return "\ufeff" + [tit, ...f.linhas.map(linha), ...(f.totais ? [linha(f.totais)] : [])].join("\r\n") + "\r\n";
}

/** "Doce Lua — Natal" → "Doce_Lua_Natal" (nome de ficheiro em qualquer sistema) */
export const nomeFicheiro = (...partes: (string | undefined)[]) =>
  partes
    .filter(Boolean)
    .join("_")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "producao";
