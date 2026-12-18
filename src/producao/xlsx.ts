// src/producao/xlsx.ts
//
// Um .xlsx mínimo, escrito à mão (um zip sem compressão com os XML que o Excel
// precisa). Só isto: cabeçalho a negrito e fixo, larguras, formato de euros,
// números e percentagens, e uma linha de totais. Não justificava uma biblioteca
// de centenas de KB no pacote da app.
//
// Os números vão como NÚMEROS (o contabilista soma-os) e os textos como texto
// em linha — nunca como fórmula, venha lá o que vier num nome.

export type Coluna = { titulo: string; largura?: number; tipo?: "texto" | "numero" | "dinheiro" | "percentagem" };
export type Celula = string | number | null | undefined;
export type Folha = { nome: string; colunas: Coluna[]; linhas: Celula[][]; totais?: Celula[] };

// ─── ZIP sem compressão ───────────────────────────────────────────────────────

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Data fixa (01/01/2026): o mesmo conteúdo dá sempre o mesmo ficheiro. */
const DOS_DATA = ((2026 - 1980) << 9) | (1 << 5) | 1;

function zip(ficheiros: { nome: string; dados: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let pos = 0;
  const junta = (b: Uint8Array) => { partes.push(b); pos += b.length; };
  for (const f of ficheiros) {
    const nome = enc.encode(f.nome);
    const crc = crc32(f.dados);
    const cab = new DataView(new ArrayBuffer(30));
    cab.setUint32(0, 0x04034b50, true);
    cab.setUint16(4, 20, true);
    cab.setUint16(6, 0x0800, true); // nomes em UTF-8
    cab.setUint16(12, DOS_DATA, true);
    cab.setUint32(14, crc, true);
    cab.setUint32(18, f.dados.length, true);
    cab.setUint32(22, f.dados.length, true);
    cab.setUint16(26, nome.length, true);
    const inicio = pos;
    junta(new Uint8Array(cab.buffer));
    junta(nome);
    junta(f.dados);

    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(14, DOS_DATA, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, f.dados.length, true);
    c.setUint32(24, f.dados.length, true);
    c.setUint16(28, nome.length, true);
    c.setUint32(42, inicio, true);
    central.push(new Uint8Array(c.buffer), nome);
  }
  const inicioCentral = pos;
  for (const b of central) junta(b);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, ficheiros.length, true);
  fim.setUint16(10, ficheiros.length, true);
  fim.setUint32(12, pos - inicioCentral, true);
  fim.setUint32(16, inicioCentral, true);
  junta(new Uint8Array(fim.buffer));

  const out = new Uint8Array(pos);
  let i = 0;
  for (const b of partes) { out.set(b, i); i += b.length; }
  return out;
}

// ─── XML ──────────────────────────────────────────────────────────────────────

/** Texto seguro em XML: escapado e sem os caracteres de controlo que o Excel
 *  recusa (o ficheiro abria com "encontrámos um problema"). */
const x = (s: unknown) =>
  String(s ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** 0 → "A", 27 → "AB" */
export function letraColuna(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Nome de folha que o Excel aceita (31 carateres, sem : \ / ? * [ ]). */
const nomeDeFolha = (s: string) => s.replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 31) || "Folha";

// Estilos, pela ordem em que estão em <cellXfs>: normal e total de cada tipo
const ESTILO = { texto: 0, dinheiro: 1, percentagem: 2, numero: 3, cabecalho: 4, textoTotal: 5, dinheiroTotal: 6, numeroTotal: 7 };

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1C1C1E"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFECEEF2"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const estiloDe = (tipo: Coluna["tipo"], total: boolean) =>
  tipo === "dinheiro" ? (total ? ESTILO.dinheiroTotal : ESTILO.dinheiro)
  : tipo === "percentagem" ? (total ? ESTILO.textoTotal : ESTILO.percentagem)
  : tipo === "numero" ? (total ? ESTILO.numeroTotal : ESTILO.numero)
  : total ? ESTILO.textoTotal : ESTILO.texto;

function celula(v: Celula, col: number, linha: number, estilo: number): string {
  const ref = `${letraColuna(col)}${linha}`;
  if (v == null || v === "") return estilo >= ESTILO.cabecalho ? `<c r="${ref}" s="${estilo}"/>` : "";
  if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}" s="${estilo}"><v>${v}</v></c>`;
  return `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
}

function xmlFolha(f: Folha, ativa: boolean): string {
  const n = f.colunas.length;
  const linha = (cs: Celula[], r: number, estilo: (i: number) => number, altura = "") =>
    `<row r="${r}"${altura}>${Array.from({ length: n }, (_, i) => celula(cs[i], i, r, estilo(i))).join("")}</row>`;
  const linhas = [
    linha(f.colunas.map((c) => c.titulo), 1, () => ESTILO.cabecalho, ' ht="32" customHeight="1"'),
    ...f.linhas.map((l, i) => linha(l, i + 2, (c) => estiloDe(f.colunas[c].tipo, false))),
    ...(f.totais ? [linha(f.totais, f.linhas.length + 2, (c) => estiloDe(f.colunas[c].tipo, true))] : []),
  ];
  const ultima = `${letraColuna(n - 1)}${f.linhas.length + 1}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView${ativa ? ' tabSelected="1"' : ""} workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${f.colunas
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largura ?? 14}" customWidth="1"/>`)
    .join("")}</cols><sheetData>${linhas.join("")}</sheetData>${f.linhas.length ? `<autoFilter ref="A1:${ultima}"/>` : ""}<pageSetup paperSize="9" orientation="landscape"/></worksheet>`;
}

/** O ficheiro .xlsx com estas folhas. */
export function gerarXlsx(folhas: Folha[]): Uint8Array {
  const enc = new TextEncoder();
  const nomes = folhas.map((f) => nomeDeFolha(f.nome));
  const cab = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
  const ficheiros: [string, string][] = [
    ["[Content_Types].xml", `${cab}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${folhas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${cab}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nomes.map((n, i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${folhas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${folhas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ...folhas.map((f, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, xmlFolha(f, i === 0)]),
  ];
  return zip(ficheiros.map(([nome, t]) => ({ nome, dados: enc.encode(t) })));
}
