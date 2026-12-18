// src/producao/contabilidadeHtml.ts
//
// O mapa para o CONTABILISTA em papel (PDF): as mesmas 28 colunas do Excel e do
// CSV, lidas das mesmas funções (contabilidade.ts), para os três dizerem sempre o
// mesmo. Lado a lado não cabem: cada técnico é uma linha com células de duas ou
// três linhas.
//
// A4 deitado. Aqui quem corta as páginas é o motor de impressão (o cabeçalho da
// tabela repete-se sozinho) e quem as numera são as margens do @page.
//
// Tudo o que vem de fora passa pelo escapeHtml. Nenhum <script>.
import { brandMark, escapeHtml, fmtMoney, getStrings } from "../export/buildPdfHtml";
import { COLUNAS_CONTABILIDADE, folhaContabilidade, folhaDespesas, linhasContabilidade, type LinhaContabilidade } from "./contabilidade";
import { fmtData, fmtDiaDe, fmtPeriodo, hojeIso } from "./datas";
import { fmtNif } from "./ficha";
import type { Producao } from "./tipos";
import type { Celula, Coluna } from "./xlsx";

const e = (s: unknown) => escapeHtml(String(s ?? ""));
const TRACO = "—";

/** Uma célula do Excel, escrita. Vazia = "—". */
function escreve(v: Celula, tipo?: Coluna["tipo"]): string {
  if (v == null || v === "") return TRACO;
  if (typeof v !== "number") return e(v);
  if (tipo === "dinheiro") return fmtMoney(v);
  return tipo === "percentagem" ? `${String(Math.round(v * 10000) / 100).replace(".", ",")}\u00a0%` : String(v).replace(".", ",");
}

const CSS = `
@page { size: A4 landscape; margin: 9mm 9mm 13mm; font-family: "Segoe UI", Roboto, Arial, sans-serif;
  @bottom-right { content: "Página " counter(page) " de " counter(pages); font-size: 8px; color: #63666d; } }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "Segoe UI", Roboto, Arial, sans-serif; color: #1c1c1e; font-size: 8px; line-height: 1.25; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1 { margin: 0; font-size: 17px; font-weight: 900; }
h2 { margin: 14px 0 5px; font-size: 12px; font-weight: 900; break-after: avoid; }
.dados { margin: 4px 0 8px; font-size: 9px; line-height: 1.5; }
.aviso { margin: 0 0 8px; padding: 5px 8px; border: 1px solid #e8a33d; background: #fff4e0; color: #8a5a00; font-weight: 700; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { break-inside: avoid; page-break-inside: avoid; }
th, td { border: 1px solid #c9cbd1; padding: 3px 4px; text-align: left; vertical-align: top; }
th { background: #1c1c1e; color: #fff; font-size: 7.5px; font-weight: 800; line-height: 1.15; vertical-align: middle; }
th.v, td.v { text-align: right; white-space: nowrap; }
td { overflow-wrap: anywhere; }
td b, td.f { font-weight: 700; }
td i { display: block; font-style: normal; font-size: 7.5px; color: #55575d; }
td.codigos, td.codigos i { white-space: nowrap; overflow-wrap: normal; }
tr.fora td { background: #fff4e0; }
tr.fora .marca, td i.alerta { color: #8a5a00; font-weight: 700; }
tr.total, .rodape { break-before: avoid; }
tr.total td { background: #e6e8ed; font-weight: 800; border-top: 1.5px solid #1c1c1e; }
.rodape { margin-top: 10px; display: flex; justify-content: space-between; align-items: center; color: #63666d; break-inside: avoid; }
`;

/** Uma linha por técnico. Cada célula junta as colunas do Excel que se leem juntas. */
function linha(l: LinhaContabilidade, apagados: boolean): string {
  const v = Object.fromEntries(COLUNAS_CONTABILIDADE.map((c) => [c.titulo, escreve(c.valor(l), c.tipo)]));
  const nome = v["Nome fiscal"] === TRACO || v["Nome fiscal"] === v["Nome"] ? "" : `<i>${v["Nome"]}</i>`;
  const recibo = apagados ? TRACO : l.lugar.recibo
    ? `<b>${v["Nº do recibo"]}</b><i>${v["Valor do recibo"]}</i><i${v["Recibo e folha"] === "Bate certo" ? "" : ` class="alerta"`}>${v["Recibo e folha"]}</i>`
    : v["Recibo e folha"];
  return `<tr${l.fora ? ` class="fora"` : ""}>
<td><b>${nome ? v["Nome fiscal"] : v["Nome"]}</b>${nome}<i>${v["Função"]}</i><i>${v["Departamento"]}</i></td>
<td class="codigos">${v["NIF"]}<i>${v["IBAN"]}</i></td>
<td>${v["Morada"]}</td>
<td class="v">${v["Dias"]}</td>
<td class="v">${v["Honorários"]}<i>${v["Despesas faturadas"]}</i></td>
<td class="v f">${v["Base (sem IVA)"]}</td>
<td class="v">${v["IVA"]}<i>${l.valores.ivaPct > 0 ? v["Taxa de IVA"] : v["Regime de IVA"]}</i></td>
<td class="v">${v["IRS retido"]}<i>${l.valores.retencaoPct > 0 ? v["Taxa de retenção"] : "Dispensa"}</i></td>
<td class="v f">${v["Líquido do recibo"]}</td>
<td class="v">${v["Reembolsos"]}</td>
<td class="v f">${v["A transferir"]}</td>
<td>${recibo}</td>
<td><span class="marca">${v["Estado da folha"]}</span><i>${v["Versão"]}, ${v["Enviada em"]}</i>${l.lugar.pagaEm ? `<i>Paga em ${v["Paga em"]}</i>` : ""}${l.lugar.pagaRef ? `<i>${v["Referência do pagamento"]}</i>` : ""}</td>
</tr>`;
}

export type OpcoesContabilidadeHtml = {
  /** Só este departamento. Vazio = a produção inteira. */
  depId?: string;
  /** YYYY-MM-DD. Vazio = hoje. */
  emitidoEm?: string;
  maquete?: boolean;
};

/** O documento inteiro, pronto a imprimir. */
export function contabilidadeHtml(p: Producao, o: OpcoesContabilidadeHtml = {}): string {
  const dep = p.departamentos.find((d) => d.id === o.depId);
  const linhas = linhasContabilidade(p, dep?.id);
  const folha = folhaContabilidade(p, dep?.id);
  const desp = folhaDespesas(p, dep?.id);
  const total = (t: string) => escreve(folha.totais![folha.colunas.findIndex((c) => c.titulo === t)], COLUNAS_CONTABILIDADE.find((c) => c.titulo === t)!.tipo);
  const apagados = !!p.dadosApagadosEm;

  const tecnicos = linhas.length
    ? `<table><thead><tr><th>Técnico</th><th>NIF e IBAN</th><th>Morada</th><th class="v">Dias</th><th class="v">Honorários<br>Despesas faturadas</th><th class="v">Base<br>(sem IVA)</th><th class="v">IVA</th><th class="v">IRS retido</th><th class="v">Líquido<br>do recibo</th><th class="v">Reembolsos</th><th class="v">A transferir</th><th>Recibo</th><th>Estado da folha<br>Versão, enviada em</th></tr></thead>
<tbody>${linhas.map((l) => linha(l, apagados)).join("\n")}
<tr class="total"><td colspan="3">${e(folha.totais![0])}</td><td class="v">${total("Dias")}</td><td class="v">${total("Honorários")}<i>${total("Despesas faturadas")}</i></td><td class="v">${total("Base (sem IVA)")}</td><td class="v">${total("IVA")}</td><td class="v">${total("IRS retido")}</td><td class="v">${total("Líquido do recibo")}</td><td class="v">${total("Reembolsos")}</td><td class="v">${total("A transferir")}</td><td colspan="2"></td></tr></tbody></table>`
    : "<p>Ainda não há folhas enviadas.</p>";

  const despesas = desp.linhas.length
    ? `<h2>Despesas</h2><table><thead><tr>${desp.colunas.map((c) => `<th${c.tipo === "dinheiro" ? ` class="v"` : ""}>${e(c.titulo)}</th>`).join("")}</tr></thead>
<tbody>${desp.linhas.map((l) => `<tr>${l.map((v, i) => `<td${desp.colunas[i].tipo === "dinheiro" ? ` class="v"` : ""}>${escreve(v, desp.colunas[i].tipo)}</td>`).join("")}</tr>`).join("\n")}</tbody></table>`
    : "";

  return `<!DOCTYPE html><html lang="pt"><head><meta charset="utf-8">
<title>${e(["Mapa para o contabilista", p.nome, dep?.nome].filter(Boolean).join(" · "))}</title><style>${CSS}</style></head>
<body><h1>Mapa para o contabilista</h1>
<div class="dados"><b>${e(p.nome)}</b>${dep ? ` · departamento ${e(dep.nome)}` : ""}<br>${e(p.produtora)} · NIF ${e(fmtNif(p.nif)) || TRACO} · ${e(fmtPeriodo(p.inicio, p.fim))} · emitido a ${e(fmtData(o.emitidoEm ?? hojeIso()))}<br>Valores das folhas enviadas pelos técnicos. Confirma sempre contra os recibos.</div>
${p.dadosApagadosEm ? `<p class="aviso">Os dados fiscais dos técnicos foram apagados a ${e(fmtDiaDe(p.dadosApagadosEm))}. Ficaram os nomes, as funções, os dias e os totais.</p>` : ""}
${tecnicos}${despesas}
<div class="rodape">${brandMark(getStrings("pt"), 9)}${o.maquete ? "<span>MAQUETE · dados de exemplo</span>" : ""}</div></body></html>`;
}
