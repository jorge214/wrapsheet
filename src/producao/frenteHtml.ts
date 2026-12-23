// src/producao/frenteHtml.ts
//
// A FOLHA DA FRENTE em papel (PDF): A4 deitado, cada departamento na sua página,
// uma linha por técnico e o total no fundo; na produção inteira, uma última
// página com os totais por departamento. As contas vêm todas de frente.ts.
//
// As páginas cortam-se AQUI e não no motor de impressão: só assim cada uma leva
// o cabeçalho, "(continuação)" e o "Página n de N" certo. Para isso conta-se a
// altura de cada linha (um nome comprido ocupa duas ou três) com a largura das
// letras da Roboto, a fonte que o api/pdf.js embute, sempre por excesso.
//
// Tudo o que vem de fora passa pelo escapeHtml. Nenhum <script>.
import { brandMark, escapeHtml, fmtMoney, getStrings } from "../export/buildPdfHtml";
import { fmtData, fmtPeriodo, hojeIso, MESES, partesData, type Periodo } from "./datas";
import { foraDoTotal, ROTULO_ESTADO } from "./estados";
import { fmtNif } from "./ficha";
import {
  desvioParcial, dizFaltam, frenteDaProducao, frenteDoDepartamento, temForaDasDatas,
  type FrenteDepartamento, type FrenteProducao, type LinhaFrente, type LinhaValores, type OrcadoReal, type TotaisFrente,
} from "./frente";
import { textoAcordo } from "./regras";
import type { DonoLogo, Producao } from "./tipos";

const e = (s: unknown) => escapeHtml(String(s ?? ""));
const TRACO = "—";
const NBSP = "\u00a0";
const num = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
const pct = (n: number) => `${num(n)}${NBSP}%`;
const folhas = (n: number) => `${n} ${n === 1 ? "folha" : "folhas"}`;

// ─── Medidas (px de CSS: A4 deitado menos 9 mm de cada lado) ──────────────────

const LARGURA = 1054;
const ALTURA = 718;

/** Largura de um texto na Roboto a negrito, em "em" e por excesso. */
function emDe(texto: string): number {
  let n = 0;
  for (const c of texto.normalize("NFD").replace(/[̀-ͯ]/g, "")) {
    n += /[iljI.,:;'|!·\s]/.test(c) ? 0.3 : /[ftr()/"-]/.test(c) ? 0.4 : /[a-z0-9€]/.test(c) && !/[mw]/.test(c) ? 0.58 : /[mwMW@%—]/.test(c) ? 0.9 : c < "ɐ" ? 0.71 : 1.2;
  }
  return n;
}

/** Quantas linhas ocupa um texto numa caixa com esta largura. O espaço que não se
 *  parte conta como parte da palavra. */
function linhasDe(texto: string, largura: number, fonte: number): number {
  const cabe = largura / fonte;
  let linhas = 1, usado = 0;
  for (const palavra of texto.split(/[^\S\u00a0]+/)) {
    const p = emDe(palavra);
    if (usado && usado + 0.3 + p > cabe) { linhas++; usado = 0; }
    linhas += Math.max(0, Math.ceil(p / cabe) - 1); // uma palavra maior do que a caixa parte-se
    usado += (usado ? 0.3 : 0) + (p > cabe ? p % cabe : p);
  }
  return linhas;
}

// ─── Colunas ──────────────────────────────────────────────────────────────────

type Somavel = keyof LinhaValores & keyof TotaisFrente;
type Coluna = { k: keyof LinhaValores; t: string; forte?: boolean; seHouver?: Somavel };

/** As que têm `seHouver` só saem quando essa soma existe em alguma folha. */
const COLUNAS: Coluna[] = [
  { k: "salarioDia", t: "Salário/dia" },
  { k: "dias", t: "Dias" },
  { k: "valor", t: "Valor" },
  { k: "refeicao", t: "Refeição" },
  { k: "viatura", t: "Viatura" },
  { k: "material", t: "Material" },
  { k: "telefone", t: "Telefone" },
  { k: "heA", t: "HE A" },
  { k: "heB", t: "HE B" },
  { k: "hr", t: "HR" },
  { k: "outros", t: "Outros", seHouver: "outros" },
  { k: "despesas", t: "Despesas", seHouver: "despesas" },
  { k: "base", t: "Base<br>(sem IVA)", forte: true },
  { k: "iva", t: "IVA" },
  { k: "retencao", t: "IRS" },
  { k: "liquido", t: "Líquido", forte: true },
  { k: "reembolsos", t: "Reembolsos", seHouver: "reembolsos" },
  { k: "transferir", t: "A transferir", forte: true, seHouver: "reembolsos" },
];

const escreve = (k: keyof LinhaValores, n: number) => (k === "dias" ? num(n) : fmtMoney(n));

/** O desenho da tabela: que colunas há, a letra e as larguras. Igual em todas as
 *  páginas do documento. */
type Grelha = { colunas: Coluna[]; fonte: number; nome: number; funcao: number; colgroup: string };

const FONTE_MAX = 9, FONTE_MIN = 7;
/** Com muitas colunas, "Reembolsos" só cabe com a letra mais pequena */
const fonteTitulos = (g: Grelha) => (g.fonte < 8 ? 7 : 7.5);
const LARGURA_N = 18, NOME_MIN = 138, FUNCAO_MIN = 96;
/** Margens de dentro e linha de uma célula de números */
const FOLGA = 5;

/** A letra é a maior que deixa caber o valor mais comprido de cada coluna (e
 *  sempre "12.345,67 €"); o que sobra vai para o nome e para a função. */
function grelha(blocos: FrenteDepartamento[], geral: TotaisFrente): Grelha {
  const valores = blocos.flatMap((b) => b.linhas.flatMap((l) => (l.valores ? [l.valores] : [])));
  const colunas = COLUNAS.filter((c) => !c.seHouver || valores.some((v) => v[c.seHouver!] !== 0));
  const precisa = colunas.map((c) => {
    const textos = [...valores.map((v) => escreve(c.k, v[c.k])), ...(c.k in geral ? [...blocos.map((b) => b.totais), geral].map((t) => escreve(c.k, t[c.k as Somavel])) : [])];
    return Math.max(emDe(c.k === "dias" ? "100,5" : fmtMoney(12345.67)), ...textos.map(emDe));
  });
  const soma = precisa.reduce((a, b) => a + b, 0);
  const livre = LARGURA - LARGURA_N - FOLGA * colunas.length;
  const fonte = Math.max(FONTE_MIN, Math.min(FONTE_MAX, (livre - NOME_MIN - FUNCAO_MIN) / soma));
  const sobra = livre - soma * fonte;
  const nome = sobra * 0.57, funcao = sobra * 0.43;
  const px = [LARGURA_N, nome, funcao, ...precisa.map((x) => x * fonte + FOLGA)];
  return { colunas, fonte, nome, funcao, colgroup: `<colgroup>${px.map((w) => `<col style="width:${((w / LARGURA) * 100).toFixed(4)}%">`).join("")}</colgroup>` };
}

// ─── Páginas ──────────────────────────────────────────────────────────────────

type Tabela = { abre: string; alt: number };
/** Uma linha de uma tabela ou um bloco solto: não se parte entre páginas. */
type Peca = { html: string; alt: number; tabela?: Tabela; comAnterior?: boolean };

const alturaDe = (ps: Peca[]) =>
  ps.reduce((s, p, i) => s + p.alt + (p.tabela && p.tabela !== ps[i - 1]?.tabela ? p.tabela.alt : 0), 0);

const desenhar = (ps: Peca[]) =>
  ps.map((p, i) => {
    const abre = p.tabela && p.tabela !== ps[i - 1]?.tabela ? p.tabela.abre : "";
    const fecha = p.tabela && p.tabela !== ps[i + 1]?.tabela ? "</tbody></table>" : "";
    return abre + p.html + fecha;
  }).join("");

/** Reparte as peças por páginas de `cabe` px. Uma tabela que passa de página
 *  repete o cabeçalho; uma peça `comAnterior` leva consigo a de trás (o total
 *  nunca fica sozinho numa página). */
function repartir(pecas: Peca[], cabe: number): Peca[][] {
  const out: Peca[][] = [[]];
  for (const p of pecas) {
    const pagina = out[out.length - 1];
    if (!pagina.length || alturaDe([...pagina, p]) <= cabe) { pagina.push(p); continue; }
    const nova = [p];
    while (nova[0].comAnterior && pagina.length > 1) nova.unshift(pagina.pop()!);
    out.push(nova);
  }
  return out;
}

// ─── Cabeçalho e rodapé de cada página ────────────────────────────────────────

const DONOS: DonoLogo[] = ["produtora", "agencia", "cliente"];
/** Um data URI que pode ir dentro de url("…") no CSS. */
const IMAGEM = /^data:image\/(png|jpe?g|webp|gif|svg\+xml)(;[a-z0-9=-]+)*,[A-Za-z0-9+/=%_.!~*'()-]+$/;
const logosDe = (p: Producao) => DONOS.filter((d) => IMAGEM.test(p.logos?.[d] ?? ""));

const CAMPOS_INFO = [13, 22, 18, 10, 8, 15, 8, 6];

type Cabeca = { alt: number; html: (titulo: string) => string };

function cabecalho(p: Producao, periodo: Periodo | undefined, emitido: string): Cabeca {
  const de = periodo?.de ?? p.inicio;
  const { a, m } = partesData(de);
  const info = (titulo: string): [string, string][] => [
    ["Departamento", titulo], ["Filme", p.nome], ["Produtora", p.produtora], ["NIF", fmtNif(p.nif)], ["Data", fmtData(emitido)],
    ["Período", fmtPeriodo(de, periodo?.ate ?? p.fim)], ["Mês", MESES[m - 1] ?? ""], ["Ano", String(a || "")],
  ];
  const logos = logosDe(p);
  const marca = logos.length ? logos.map((d) => `<span class="logo logo-${d}"></span>`).join("") : `<div class="caixa">${e(p.nome)}</div>`;
  const pe = [
    p.agencia && `<b>Agência:</b> ${e(p.agencia)}`,
    p.cliente && `<b>Cliente:</b> ${e(p.cliente)}`,
    `<b>Acordo desta produção:</b> ${e(textoAcordo(p.regras))}`,
  ].filter(Boolean).join(" &nbsp;·&nbsp; ");
  const maisComprido = p.departamentos.reduce((x, d) => (d.nome.length > x.length ? d.nome : x), "Produção inteira");
  const linhas = Math.max(...info(maisComprido).map(([, v], i) => linhasDe(v, (LARGURA * CAMPOS_INFO[i]) / 100 - 14, 9.5)));
  const linhasPe = linhasDe(pe.replace(/<[^>]+>|&nbsp;/g, " "), LARGURA - 8, 8);
  return {
    alt: 48 + 6 + (18 + 12 * linhas) + 4 + 11 * linhasPe + 7,
    html: (titulo) => `<div class="topo"><div class="marca">${marca}</div>
<div class="titulo"><h1>FOLHA DA FRENTE</h1><div class="dep">${e(titulo)}</div></div></div>
<table class="info"><colgroup>${CAMPOS_INFO.map((w) => `<col style="width:${w}%">`).join("")}</colgroup><tr>${info(titulo.replace(/ \(continuação\)$/, "")).map(([r, v]) => `<td><span class="r">${r}</span>${e(v) || TRACO}</td>`).join("")}</tr></table>
<div class="pe">${pe}</div>`,
  };
}

/** A marca (o mesmo desenho das folhas dos técnicos), o aviso da maquete e a
 *  numeração. */
const rodape = (n: number, total: number, maquete?: boolean) =>
  `<div class="rodape">${brandMark(getStrings("pt"), 9)}${maquete ? "<span>MAQUETE · dados de exemplo</span>" : ""}<span>Página ${n} de ${total}</span></div>`;
const ALT_RODAPE = 30;

// ─── Um departamento ──────────────────────────────────────────────────────────

const NAO_CONFERE = "* Os totais que o técnico viu ao enviar não são iguais aos que a app calcula agora. Confirma com ele antes de pagar.";

/** O que se diz por baixo do nome. */
function notaDaLinha(l: LinhaFrente): string {
  if (!l.valores) return `${ROTULO_ESTADO[l.estado]}, sem folha enviada`;
  return [ROTULO_ESTADO[l.estado], l.conviteFechado && "convite cancelado", l.naoConfere && "valores por confirmar *"].filter(Boolean).join(" · ");
}

const TITULOS_TECNICO = `<th>Nº</th><th class="t">Nome</th><th class="t">Função</th><th>Salário/dia</th>`;

/** `primeiras`: o título das quatro primeiras colunas, as que não se somam. */
const cabecaTabela = (g: Grelha, titulo = "", primeiras = TITULOS_TECNICO): Tabela => ({
  abre: `${titulo}<table class="frente">${g.colgroup}<thead><tr>${primeiras}${g.colunas.slice(1).map((c) => `<th${c.forte ? ` class="f"` : ""}>${c.t}</th>`).join("")}</tr></thead><tbody>`,
  alt: 26 + (titulo ? 22 : 0),
});

function celula(c: Coluna, v: LinhaValores): string {
  const classe = c.forte ? ` class="f"` : "";
  if (c.k === "iva") return v.ivaPct > 0 ? `<td>${fmtMoney(v.iva)}<i>${pct(v.ivaPct)}</i></td>` : `<td>Isento</td>`;
  if (c.k === "retencao") return v.retencaoPct > 0 ? `<td>${fmtMoney(v.retencao)}<i>${pct(v.retencaoPct)}</i></td>` : `<td>Dispensa</td>`;
  return `<td${classe || (v[c.k] === 0 ? ` class="zero"` : "")}>${escreve(c.k, v[c.k])}</td>`;
}

function linha(l: LinhaFrente, g: Grelha, tabela: Tabela): Peca {
  const nota = notaDaLinha(l);
  const versao = l.versao ? `${NBSP}v${l.versao}` : "";
  const texto = Math.max(
    linhasDe(l.nome + versao, g.nome - 6, g.fonte) * g.fonte * 1.2 + linhasDe(nota, g.nome - 6, 7) * 8.6,
    linhasDe(l.funcao, g.funcao - 6, g.fonte) * g.fonte * 1.2
  );
  const valores = l.valores ? g.colunas.map((c) => celula(c, l.valores!)).join("") : `<td class="vazio">${TRACO}</td>`.repeat(g.colunas.length);
  return {
    tabela,
    alt: Math.ceil(texto) + 6,
    html: `<tr><td class="n">${l.n}</td><td class="t"><b>${e(l.nome)}</b>${versao ? `<small>${versao}</small>` : ""}<i>${e(nota)}</i></td><td class="t">${e(l.funcao) || TRACO}</td>${valores}</tr>`,
  };
}

/** A linha do total: as quatro primeiras colunas são o rótulo. */
const linhaTotal = (rotulo: string, t: TotaisFrente, g: Grelha, tabela: Tabela): Peca => ({
  tabela,
  comAnterior: true,
  alt: 20,
  html: `<tr class="total"><td class="t" colspan="4">${e(rotulo)}</td>${g.colunas.slice(1).map((c) => `<td${c.forte ? ` class="f"` : ""}>${escreve(c.k, t[c.k as Somavel])}</td>`).join("")}</tr>`,
});

const desvio = (o: OrcadoReal) => `${o.desvio > 0 ? "+" : ""}${fmtMoney(o.desvio)}${o.desvioPct == null ? "" : ` (${o.desvio > 0 ? "+" : ""}${pct(o.desvioPct)})`}`;
const dizDesvio = (o: OrcadoReal) => (o.desvio === 0 ? "igual ao orçado" : o.desvio > 0 ? "acima do orçado" : "abaixo do orçado");
/** Com folhas por chegar, um valor abaixo do orçado não é poupança (ver frente.ts) */
const campoDesvio = (o: OrcadoReal, faltam: number): [string, string] =>
  desvioParcial(o, faltam) ? ["parcial", dizFaltam(faltam)] : [desvio(o), `${dizDesvio(o)}${faltam ? `, e ainda ${dizFaltam(faltam)}` : ""}`];

/** O custo sem IVA em destaque; o resto em segundo plano. */
function blocoCusto(rotulo: string, t: TotaisFrente, o: OrcadoReal | null, faltam: number): Peca {
  const val = (n: number) => (t.contadas ? fmtMoney(n) : TRACO);
  const campo = (r: string, v: string, nota = "", classe = "") => `<div${classe && ` class="${classe}"`}><span class="r">${r}</span><span class="v">${v}</span>${nota && `<span class="d">${nota}</span>`}</div>`;
  const tecnicos = (n: number, base: number) => [`${n} ${n === 1 ? "técnico" : "técnicos"}`, n ? `${fmtMoney(base)} de base` : ""] as const;
  const pc = t.porCorrigir;
  return {
    comAnterior: true,
    alt: 62,
    html: `<div class="custo">${campo(`Custo da equipa (sem IVA)<br>${e(rotulo)}`, val(t.base), "", "principal")}
${campo("A transferir aos técnicos", val(t.transferir), t.reembolsos ? `inclui ${fmtMoney(t.reembolsos)} de reembolsos` : "")}
${campo("IRS a reter", val(t.retencao))}${campo("IVA", val(t.iva))}
${campo("Com IVA", ...tecnicos(t.comIva.folhas, t.comIva.base))}${campo("Sem IVA", ...tecnicos(t.semIva.folhas, t.semIva.base))}
${o ? campo("Orçado", fmtMoney(o.orcado)) + campo("Real (sem IVA)", fmtMoney(o.real)) + campo("Desvio", ...campoDesvio(o, faltam)) : ""}
${pc.folhas ? campo("Por corrigir (fora dos totais)", folhas(pc.folhas), `${fmtMoney(pc.base)} sem IVA`, "corrigir") : ""}</div>`,
  };
}

function pecasDoDepartamento(b: FrenteDepartamento, g: Grelha): Peca[] {
  const contam = b.linhas.filter((l) => !(l.valores && foraDoTotal(l.estado)));
  const fora = b.linhas.filter((l) => l.valores && foraDoTotal(l.estado));
  const tabela = cabecaTabela(g);
  const corrigir = cabecaTabela(g, `<div class="corrigir-titulo">Por corrigir (fora dos totais)</div>`);
  const vazia: Peca = { tabela, alt: 20, html: `<tr><td class="vazio" colspan="${g.colunas.length + 3}">${b.linhas.length ? "As folhas deste departamento estão todas por corrigir." : "Este departamento ainda não tem lugares."}</td></tr>` };
  return [
    ...(contam.length ? contam.map((l) => linha(l, g, tabela)) : [vazia]),
    linhaTotal(`Total ${b.departamento}`, b.totais, g, tabela),
    blocoCusto(b.departamento, b.totais, b.orcado, b.faltam),
    ...fora.map((l) => linha(l, g, corrigir)),
  ];
}

// ─── Total da produção ────────────────────────────────────────────────────────

function pecasDoTotal(fp: FrenteProducao, g: Grelha): Peca[] {
  const t = fp.totais;
  const comReembolsos = g.colunas.some((c) => c.k === "reembolsos");
  const titulos = ["Departamento", "Folhas enviadas", "Custo (sem IVA)", "IVA", "IRS a reter", "Líquido", ...(comReembolsos ? ["Reembolsos"] : []), "A transferir", ...(fp.orcado ? ["Orçado", "Desvio"] : []), "Por corrigir"];
  const tabela: Tabela = { abre: `<table class="frente resumo"><thead><tr>${titulos.map((x, i) => `<th${i ? "" : ` class="t"`}>${x}</th>`).join("")}</tr></thead><tbody>`, alt: 34 };
  const linhaDep = (nome: string, x: TotaisFrente, o: OrcadoReal | null, faltam: number, classe = ""): Peca => ({
    tabela,
    comAnterior: !!classe,
    alt: 7 + 11 * linhasDe(nome, 210, 9),
    html: `<tr${classe && ` class="${classe}"`}><td class="t">${e(nome)}</td><td>${x.comFolha} de ${x.lugares}</td><td class="f">${fmtMoney(x.base)}</td><td>${fmtMoney(x.iva)}</td><td>${fmtMoney(x.retencao)}</td><td>${fmtMoney(x.liquido)}</td>${comReembolsos ? `<td>${fmtMoney(x.reembolsos)}</td>` : ""}<td class="f">${fmtMoney(x.transferir)}</td>${fp.orcado ? `<td>${o ? fmtMoney(o.orcado) : TRACO}</td><td>${!o ? TRACO : desvioParcial(o, faltam) ? `parcial, ${faltam === 1 ? "falta" : "faltam"} ${faltam}` : desvio(o)}</td>` : ""}<td>${x.porCorrigir.folhas ? fmtMoney(x.porCorrigir.base) : TRACO}</td></tr>`,
  });
  const parcial = fp.orcado && fp.orcadoParcial
    ? [{ comAnterior: true, alt: 14, html: `<p class="nota">O orçado e o desvio só contam os departamentos com orçamento: custo real de ${fmtMoney(fp.orcado.real)}.</p>` }]
    : [];
  const colunas = cabecaTabela(g, "", `<th class="t" colspan="4">Coluna a coluna</th>`);
  return [
    blocoCusto("produção inteira", t, fp.orcado, fp.faltam),
    ...fp.blocos.map((b) => linhaDep(b.departamento, b.totais, b.orcado, b.faltam)),
    linhaDep("Total geral", t, fp.orcado, fp.faltam, "total"),
    ...parcial,
    { html: `<div class="espaco"></div>`, alt: 12 },
    linhaTotal("Total geral", t, g, colunas),
  ];
}

// ─── Documento ────────────────────────────────────────────────────────────────

const css = (g: Grelha, p: Producao) => `
@page { size: A4 landscape; margin: 9mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: "Segoe UI", Roboto, Arial, sans-serif; color: #1c1c1e; font-size: 9px; line-height: 1.2; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.pagina { display: flex; flex-direction: column; min-height: ${ALTURA}px; break-after: page; page-break-after: always; }
.pagina:last-child { break-after: auto; page-break-after: auto; }
.topo { display: flex; align-items: center; justify-content: space-between; gap: 16px; height: 48px; margin-bottom: 6px; }
.marca { display: flex; align-items: center; gap: 18px; }
.logo { display: block; max-width: 160px; max-height: 46px; object-fit: contain; }
.caixa { border: 1.5px solid #1c1c1e; border-radius: 6px; padding: 5px 10px; font-weight: 900; font-size: 12px; max-width: 480px; }
.titulo { text-align: right; max-width: 520px; }
h1 { margin: 0; font-size: 17px; font-weight: 900; letter-spacing: .5px; }
.dep { font-size: 12px; font-weight: 800; color: #55575d; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
td, th { border: 1px solid #c9cbd1; }
.info td { padding: 3px 6px; vertical-align: top; font-size: 9.5px; font-weight: 700; overflow-wrap: anywhere; }
.r { display: block; font-size: 7px; font-weight: 800; color: #63666d; }
.pe { margin: 4px 4px 7px; font-size: 8px; line-height: 11px; color: #45474d; overflow-wrap: anywhere; }
.frente th { height: 26px; padding: 2px 1px; background: #1c1c1e; color: #fff; font-size: ${fonteTitulos(g)}px; font-weight: 800; line-height: 1.15; }
.frente th.t { text-align: left; padding-left: 3px; }
.frente td { padding: 2.5px 2px; text-align: right; font-size: ${g.fonte.toFixed(2)}px; white-space: nowrap; }
.frente td.t { text-align: left; padding-left: 3px; white-space: normal; overflow-wrap: anywhere; }
.frente td.n { text-align: center; }
.frente td.f { font-weight: 700; background: #f4f5f7; }
.frente td.vazio { text-align: center; color: #85888f; }
.frente td.zero { color: #85888f; }
.frente i { display: block; font-style: normal; font-weight: 400; font-size: 7px; line-height: 8.6px; color: #63666d; }
.frente small { font-size: 7px; color: #63666d; }
.frente .total td { height: 20px; background: #e6e8ed; font-weight: 800; border-top: 1.5px solid #1c1c1e; }
.corrigir-titulo { margin-top: 6px; height: 16px; font-size: 9.5px; font-weight: 800; color: #8a5a00; }
.custo { display: flex; margin-top: 8px; min-height: 46px; border: 1.5px solid #1c1c1e; border-radius: 6px; overflow: hidden; }
.custo > div { flex: 1 1 auto; padding: 5px 8px; border-left: 1px solid #c9cbd1; }
.custo .principal { background: #1c1c1e; color: #fff; border-left: none; }
.custo .principal .r { color: #d5d6da; }
.custo .principal .v { font-size: 16px; }
.v { display: block; margin-top: 1px; font-size: 10.5px; font-weight: 800; white-space: nowrap; }
.d { display: block; font-size: 7px; color: #63666d; }
.custo .corrigir { background: #fff4e0; }
.custo .corrigir span { color: #8a5a00; }
.resumo { margin-top: 10px; table-layout: auto; }
.espaco { height: 12px; }
.resumo td, .resumo th { padding-left: 6px; padding-right: 6px; }
.nota { margin: 4px 4px 0; font-size: 8px; line-height: 10px; color: #45474d; }
.fundo { margin-top: auto; }
.rodape { margin-top: 6px; height: 24px; display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 8px; color: #63666d; }
${logosDe(p).map((d) => `.logo-${d} { content: url("${p.logos![d]}"); }`).join("\n")}`;

export type OpcoesFrenteHtml = {
  /** Só este departamento. Vazio = a produção inteira, com o total no fim. */
  depId?: string;
  periodo?: Periodo;
  /** YYYY-MM-DD. Vazio = hoje. */
  emitidoEm?: string;
  maquete?: boolean;
};

/** O documento inteiro, pronto a imprimir. */
export function frenteHtml(p: Producao, o: OpcoesFrenteHtml = {}): string {
  const um = o.depId ? frenteDoDepartamento(p, o.depId, o.periodo) : undefined;
  const fp = frenteDaProducao(p, o.periodo);
  const blocos = um ? [um] : fp.blocos;
  const g = grelha(blocos, um ? um.totais : fp.totais);
  const cabeca = cabecalho(p, o.periodo, o.emitidoEm ?? hojeIso());

  // As notas são iguais em todas as páginas: cada uma explica-se sozinha
  const tem = (k: keyof LinhaValores) => g.colunas.some((c) => c.k === k);
  const notas = [
    [
      tem("outros") && "Outros: per diem e totais do dia acertados à mão.",
      tem("despesas") && "Despesas: faturadas pelo técnico, entram na base.",
      tem("reembolsos") && "Reembolsos: faturas em nome da produtora, sem IVA nem IRS.",
    ].filter(Boolean).join(" "),
    o.periodo ? `Só os dias de ${fmtPeriodo(o.periodo.de, o.periodo.ate)}. O orçamento é da produção inteira, por isso aqui não se compara. A recuperação entre o último dia e o seguinte só entra na produção inteira.${temForaDasDatas(p) ? " Há folhas com dias ou despesas fora das datas da produção: esses só contam na produção inteira." : ""}` : "",
  ].filter(Boolean);
  const asterisco = blocos.some((b) => b.linhas.some((l) => l.naoConfere));
  const cabe = ALTURA - cabeca.alt - ALT_RODAPE - 10 * (notas.length + (asterisco ? 1 : 0)) - 4;

  const paginas = blocos.flatMap((b) =>
    repartir(pecasDoDepartamento(b, g), cabe).map((ps, i) => ({ titulo: i ? `${b.departamento} (continuação)` : b.departamento, corpo: desenhar(ps) }))
  );
  if (!um && blocos.length > 1) {
    paginas.push(...repartir(pecasDoTotal(fp, g), cabe).map((ps, i) => ({ titulo: i ? "Produção inteira (continuação)" : "Produção inteira", corpo: desenhar(ps) })));
  }
  if (!paginas.length) paginas.push({ titulo: "Produção inteira", corpo: `<p class="nota">Esta produção ainda não tem departamentos.</p>` });

  const titulo = ["Folha da frente", p.nome, um?.departamento].filter(Boolean).join(" · ");
  return `<!DOCTYPE html><html lang="pt"><head><meta charset="utf-8">
<title>${e(titulo)}</title><style>${css(g, p)}</style></head>
<body>${paginas.map((x, i) => `<section class="pagina">${cabeca.html(x.titulo)}${x.corpo}
<div class="fundo">${[...(x.corpo.includes("por confirmar *") ? [NAO_CONFERE] : []), ...notas].map((n) => `<p class="nota">${n}</p>`).join("")}${rodape(i + 1, paginas.length, o.maquete)}</div></section>`).join("\n")}</body></html>`;
}
