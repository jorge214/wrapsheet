// src/maquete/frenteHtml.ts
//
// HTML da FOLHA DA FRENTE para PDF (maquete "WrapSheet Produção"): A4
// DEITADO, uma página por departamento, uma linha por técnico e os totais no
// fundo. Produção inteira: no fim, um bloco com o total de cada departamento
// e o total geral. O número em destaque é o custo da equipa (sem IVA); as
// folhas devolvidas aparecem a cinzento e ficam fora dos totais.
//
// No topo vão os logótipos da produção (produtora, agência, cliente), ou o nome
// dela numa caixa quando não há nenhum. No rodapé, a marca da WrapSheet.
//
// Tudo o que vem de fora passa pelo escapeHtml; dinheiro pelo fmtMoney.
// Sem <script> (se um dia houver: barras das regex DUPLICADAS — ver CLAUDE.md).
import { brandMark, escapeHtml, fmtMoney, fmtNum, getStrings } from "../export/buildPdfHtml";
import {
  agoraIso,
  fmtData,
  fmtPeriodo,
  logosDaProducao,
  MESES,
  ROTULO_ESTADO,
  type Periodo,
  type Producao,
} from "./dados";
import {
  foraDoTotal,
  frenteDaProducao,
  frenteDoDepartamento,
  type FrenteDepartamento,
  type LinhaValores,
  type TotaisFrente,
} from "./frente";

/** Cabeçalhos das colunas, pela ordem da folha da frente em papel. */
export const COLUNAS_FRENTE = [
  "Nº", "Nome", "Função", "Salário dia", "Dias", "Valor", "Refeição", "Viatura",
  "Material", "Telefone", "Hora extra A", "Hora extra B", "Hora de recuperação",
  "IRS %", "IVA %", "Valor final",
] as const;

const e = (s: unknown) => escapeHtml(String(s ?? ""));
const din = (n: number) => fmtMoney(n);
const pct = (n: number) => `${fmtNum(n, Number.isInteger(n) ? 0 : 1)} %`;
const TRACO = "—";

const CSS = `
@page { size: A4 landscape; margin: 9mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "Segoe UI", Roboto, Arial, sans-serif; color: #1c1c1e; font-size: 9px;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pagina { page-break-after: always; break-after: page; }
.pagina:last-child { page-break-after: auto; break-after: auto; }
.topo { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
.logos { display: flex; align-items: center; gap: 16px; }
.logo { max-height: 42px; max-width: 150px; object-fit: contain; }
.logo-txt { border: 1.5px solid #1c1c1e; border-radius: 6px; padding: 6px 10px; font-weight: 900;
  font-size: 13px; max-width: 320px; }
.titulo { text-align: right; }
.titulo h1 { margin: 0; font-size: 17px; font-weight: 900; letter-spacing: .5px; }
.titulo .dep { font-size: 12px; font-weight: 800; color: #555; }
.info { width: 100%; border-collapse: collapse; margin-bottom: 8px; table-layout: fixed; }
.info td { border: 1px solid #c9cbd1; padding: 3px 6px; vertical-align: top; }
.info .r { display: block; font-size: 7px; font-weight: 800; color: #6b6e75; text-transform: uppercase; letter-spacing: .4px; }
.info .v { font-size: 10px; font-weight: 700; }
table.frente { width: 100%; border-collapse: collapse; table-layout: fixed; }
.frente th, .frente td { border: 1px solid #c9cbd1; padding: 3px 4px; }
.frente th { background: #1c1c1e; color: #fff; font-size: 7.5px; font-weight: 800; text-align: center;
  line-height: 1.15; vertical-align: middle; }
.frente td { font-size: 8.5px; text-align: right; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.frente td.t { text-align: left; }
.frente td.c { text-align: center; }
.frente td.vazio { color: #9a9da4; text-align: center; }
.frente .estado { display: block; font-size: 7px; color: #6b6e75; font-weight: 700; }
.frente tr.total td { background: #eceef2; font-weight: 900; border-top: 1.5px solid #1c1c1e; }
.frente td.final { font-weight: 900; }
.frente tr.fora td, .frente tr.fora td.final { color: #9a9da4; font-weight: 400; }
.frente tr.fora .estado { color: #8a5a00; white-space: normal; }
.custo { display: flex; align-items: stretch; margin-top: 8px; border: 1.5px solid #1c1c1e; border-radius: 6px; overflow: hidden; }
.custo > div { padding: 5px 10px; border-left: 1px solid #c9cbd1; }
.custo > div:first-child { border-left: none; background: #1c1c1e; color: #fff; min-width: 210px; }
.custo .r { display: block; font-size: 7.5px; font-weight: 800; color: #6b6e75; }
.custo > div:first-child .r { color: #d5d6da; }
.custo .v { font-size: 10.5px; font-weight: 700; }
.custo > div:first-child .v { font-size: 17px; font-weight: 900; }
.custo > div.corrigir { background: #fff4e0; }
.custo > div.corrigir .r, .custo > div.corrigir .v { color: #8a5a00; }
.frente.geral { margin-top: 10px; }
.resumo { margin-top: 10px; width: 75%; border-collapse: collapse; }
.resumo th, .resumo td { border: 1px solid #c9cbd1; padding: 4px 6px; font-size: 9px; }
.resumo th { background: #1c1c1e; color: #fff; text-align: left; font-size: 8px; }
.resumo td.n { text-align: right; }
.resumo tr.total td { background: #eceef2; font-weight: 900; border-top: 1.5px solid #1c1c1e; font-size: 10px; }
.rodape { margin-top: 8px; display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 7px; color: #6b6e75; }
`;

/** Larguras das colunas (somam 100 %): o nome e a função levam o espaço. */
const LARGURAS = [3, 12, 10, 6, 4, 6.5, 6, 5.5, 5.5, 5.5, 6, 6, 6.5, 4, 4, 9.5];

const colgroup = () => `<colgroup>${LARGURAS.map((w) => `<col style="width:${w}%">`).join("")}</colgroup>`;

function celulasValores(v: LinhaValores): string {
  return [
    din(v.salarioDia), fmtNum(v.dias, 1), din(v.valor), din(v.refeicao), din(v.viatura),
    din(v.material), din(v.telefone), din(v.heA), din(v.heB), din(v.hr),
  ].map((x) => `<td>${x}</td>`).join("")
    + `<td class="c">${pct(v.irsPct)}</td><td class="c">${pct(v.ivaPct)}</td>`
    + `<td class="final">${din(v.valorFinal)}</td>`;
}

function linhaTotais(rotulo: string, t: TotaisFrente): string {
  return `<tr class="total">
    <td class="t" colspan="4">${e(rotulo)}</td>
    <td>${fmtNum(t.dias, 1)}</td>
    <td>${din(t.valor)}</td><td>${din(t.refeicao)}</td><td>${din(t.viatura)}</td>
    <td>${din(t.material)}</td><td>${din(t.telefone)}</td>
    <td>${din(t.heA)}</td><td>${din(t.heB)}</td><td>${din(t.hr)}</td>
    <td></td><td></td>
    <td class="final">${din(t.valorFinal)}</td>
  </tr>`;
}

/** Uma página da tabela de um departamento; o total vai só na última. */
function tabelaDepartamento(b: FrenteDepartamento, desta: FrenteDepartamento["linhas"], comTotal: boolean): string {
  const linhas = desta.map((l) => {
    const fora = !!l.valores && foraDoTotal(l.estado);
    const nome = `${e(l.nome)}${fora ? `<span class="estado">Por corrigir · fora do total</span>` : l.valores ? (l.versao && l.versao > 1 ? ` <span class="estado">v${l.versao}</span>` : "") : `<span class="estado">${e(ROTULO_ESTADO[l.estado])} · sem folha enviada</span>`}`;
    const valores = l.valores
      ? celulasValores(l.valores)
      : Array.from({ length: 13 }, () => `<td class="vazio">${TRACO}</td>`).join("");
    return `<tr${fora ? ` class="fora"` : ""}><td class="c">${l.n}</td><td class="t">${nome}</td><td class="t">${e(l.funcao) || TRACO}</td>${valores}</tr>`;
  }).join("");
  return `<table class="frente">${colgroup()}
    <thead><tr>${COLUNAS_FRENTE.map((c) => `<th>${e(c)}</th>`).join("")}</tr></thead>
    <tbody>${linhas}${comTotal ? linhaTotais(`Total ${b.departamento}`, b.totais) : ""}</tbody>
  </table>`;
}

function cabecalho(p: Producao, departamento: string, periodo: Periodo | undefined, emitido: string): string {
  const de = periodo?.de ?? p.inicio;
  const ate = periodo?.ate ?? p.fim;
  const [ano, mes] = de.split("-").map(Number);
  const logos = logosDaProducao(p);
  const logo = logos.length
    ? `<div class="logos">${logos.map((l) => `<img class="logo" src="${e(l.uri)}" alt="${e(l.rotulo)}">`).join("")}</div>`
    : `<div class="logo-txt">${e(p.nome)}</div>`;
  const campo = (r: string, v: string) => `<td><span class="r">${e(r)}</span><span class="v">${e(v) || TRACO}</span></td>`;
  return `<div class="topo">${logo}
      <div class="titulo"><h1>FOLHA DA FRENTE</h1><div class="dep">${e(departamento)}</div></div>
    </div>
    <table class="info"><tr>
      ${campo("Departamento", departamento)}
      ${campo("Filme", p.nome)}
      ${campo("Produtora", p.produtora)}
      ${campo("NIF", p.nif)}
      ${campo("Data", fmtData(emitido))}
      ${campo("Período", fmtPeriodo(de, ate))}
      ${campo("Mês", MESES[mes - 1] ?? "")}
      ${campo("Ano", String(ano || ""))}
    </tr></table>${p.agencia || p.cliente ? `<table class="info"><tr>${campo("Agência", p.agencia ?? "")}${campo("Cliente / produto", p.cliente ?? "")}</tr></table>` : ""}`;
}

/** Em todas as páginas: a marca (o mesmo desenho das folhas dos técnicos, na
 *  língua do documento), o aviso da maquete e a numeração. */
const rodape = (n: number, total: number) =>
  `<div class="rodape">${brandMark(getStrings("pt"), 9)}<span>MAQUETE · dados de exemplo</span><span>Página ${n} de ${total}</span></div>`;

/** O número em destaque (custo sem IVA) e, em segundo plano, o resto. */
function blocoCusto(rotulo: string, t: TotaisFrente): string {
  const campo = (r: string, v: string, classe = "") =>
    `<div${classe ? ` class="${classe}"` : ""}><span class="r">${e(r)}</span><span class="v">${v}</span></div>`;
  const val = (n: number) => (t.contadas ? din(n) : TRACO);
  const pc = t.porCorrigir;
  return `<div class="custo">
    ${campo(`Custo da equipa (sem IVA) · ${rotulo}`, val(t.bruto))}
    ${campo("A transferir aos técnicos", val(t.valorFinal))}
    ${campo("IRS a reter", val(t.irs))}
    ${campo("IVA", val(t.iva))}
    ${pc.folhas ? campo(`Por corrigir (fora dos totais) · ${pc.folhas} ${pc.folhas === 1 ? "folha" : "folhas"}`, `${din(pc.bruto)} sem IVA`, "corrigir") : ""}
  </div>`;
}

/** O total geral por coluna, com as mesmas colunas da tabela. */
function tabelaTotalGeral(t: TotaisFrente): string {
  return `<table class="frente geral">${colgroup()}
    <thead><tr>${COLUNAS_FRENTE.map((c) => `<th>${e(c)}</th>`).join("")}</tr></thead>
    <tbody>${linhaTotais("Total geral", t)}</tbody>
  </table>`;
}

function resumoGeral(blocos: FrenteDepartamento[], t: TotaisFrente): string {
  const linha = (nome: string, x: TotaisFrente, classe = "") =>
    `<tr${classe ? ` class="${classe}"` : ""}><td>${e(nome)}</td><td class="n">${x.comFolha} de ${x.lugares}</td><td class="n">${din(x.bruto)}</td><td class="n">${din(x.valorFinal)}</td><td class="n">${din(x.irs)}</td><td class="n">${din(x.iva)}</td><td class="n">${x.porCorrigir.folhas ? din(x.porCorrigir.bruto) : TRACO}</td></tr>`;
  return `<table class="resumo">
    <thead><tr><th>Total da produção</th><th>Folhas enviadas</th><th>Custo (sem IVA)</th><th>A transferir</th><th>IRS a reter</th><th>IVA</th><th>Por corrigir (fora)</th></tr></thead>
    <tbody>${blocos.map((b) => linha(b.departamento, b.totais)).join("")}
      ${linha("Total geral", t, "total")}
    </tbody></table>`;
}

/** Quantas linhas (lugares) cabem numa página com o cabeçalho, o total do
 *  departamento, o custo e o rodapé. Medido em PDF: cabem 19; fica uma folga. */
const LINHAS_POR_PAGINA = 17;

/** O espaço do total da produção, medido em linhas da tabela (por excesso). */
const linhasDoTotalGeral = (departamentos: number) => Math.ceil(4 + 0.85 * (departamentos + 2));

/** As linhas de um departamento, partidas em páginas (pelo menos uma). */
function emPaginas<T>(linhas: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < linhas.length; i += LINHAS_POR_PAGINA) out.push(linhas.slice(i, i + LINHAS_POR_PAGINA));
  return out.length ? out : [[]];
}

export type OpcoesFrenteHtml = {
  /** Só este departamento. Vazio = produção inteira (cada departamento começa numa página + total geral). */
  depId?: string;
  periodo?: Periodo;
  /** Data de emissão (YYYY-MM-DD). Vazio = hoje. */
  emitidoEm?: string;
};

/** O documento HTML completo da folha da frente, pronto a imprimir. */
export function frenteHtml(producao: Producao, o: OpcoesFrenteHtml = {}): string {
  const emitido = o.emitidoEm ?? agoraIso().slice(0, 10);
  const um = o.depId ? frenteDoDepartamento(producao, o.depId, o.periodo) : undefined;
  const fp = um ? undefined : frenteDaProducao(producao, o.periodo);
  const blocos = um ? [um] : fp!.blocos;
  const cabeca = (dep: string) => cabecalho(producao, dep, o.periodo, emitido);

  // Uma entrada por página: um departamento grande continua na seguinte, com o
  // cabeçalho e o rodapé dela, para a numeração bater certo com o papel
  const corpos = blocos.flatMap((b) => {
    const partes = emPaginas(b.linhas);
    return partes.map((linhas, k) => {
      const ultima = k === partes.length - 1;
      return cabeca(k ? `${b.departamento} (continuação)` : b.departamento) + tabelaDepartamento(b, linhas, ultima) + (ultima ? blocoCusto(b.departamento, b.totais) : "");
    });
  });
  if (fp && blocos.length > 1) {
    const geral = tabelaTotalGeral(fp.totais) + blocoCusto("produção inteira", fp.totais) + resumoGeral(blocos, fp.totais);
    const naUltima = emPaginas(blocos[blocos.length - 1].linhas).pop()!.length;
    if (naUltima + linhasDoTotalGeral(blocos.length) <= LINHAS_POR_PAGINA) corpos[corpos.length - 1] += geral;
    else corpos.push(cabeca("Total da produção") + geral);
  }
  if (!corpos.length) corpos.push(`${cabeca("")}<p>Sem departamentos.</p>`);
  const paginas = corpos.map((c, i) => `<section class="pagina">${c}${rodape(i + 1, corpos.length)}</section>`);
  const titulo = `Folha da frente — ${producao.nome}${um ? ` — ${um.departamento}` : ""}`;
  return `<!DOCTYPE html><html lang="pt"><head><meta charset="utf-8">
<title>${e(titulo)}</title><style>${CSS}</style></head>
<body>${paginas.join("")}</body></html>`;
}
