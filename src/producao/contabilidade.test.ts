// src/producao/contabilidade.test.ts
//
// O mapa para o contabilista: Excel e CSV. Os mesmos números da folha da frente
// (frente.test.ts): Ana 500 com IVA e retenção 25 %, Pedro 280 isento, Tiago
// 220 devolvida (fica na lista, fora dos totais).
import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import { COLUNAS_CONTABILIDADE, csv, folhaContabilidade, folhaDespesas, folhasExcel, linhasContabilidade, nomeFicheiro, situacaoRecibo } from "./contabilidade";
import { despesaTeste, envioTeste, folhaTeste, lugarTeste, producaoTeste } from "./exemplosDeTeste";
import { crc32, gerarXlsx, letraColuna } from "./xlsx";

const dia10h = (data: string) => ({ data, inicio: "08:00", fim: "18:00" });
const p = producaoTeste([
  {
    nome: "Imagem",
    lugares: [
      lugarTeste(
        "paga",
        envioTeste(folhaTeste([dia10h("2026-11-23"), dia10h("2026-11-24")], { salarioDia: 250, nome: "Ana Ribeiro" }), { taxaRetencao: 25 }, [despesaTeste("reembolso", 30)]),
        { pagaEm: "2026-12-30", pagaRef: "TRF 123", recibo: { versao: 1, numero: "FR 7", base: 500, iva: 115, retencao: 125, total: 490, enviadoEm: "2026-12-01T10:00" } }
      ),
      lugarTeste("devolvida", envioTeste(folhaTeste([dia10h("2026-11-23")], { salarioDia: 220, nome: "Tiago Nunes" }))),
      lugarTeste("convidado"),
    ],
  },
  { nome: "Som", lugares: [lugarTeste("enviada", envioTeste(folhaTeste([dia10h("2026-11-23")], { salarioDia: 280, nome: "Pedro Alves" }), { isento53: true }))] },
]);

const col = (titulo: string) => COLUNAS_CONTABILIDADE.findIndex((c) => c.titulo === titulo);

describe("uma linha por técnico, com as colunas fiscais", () => {
  const f = folhaContabilidade(p);

  it("quem não enviou folha não aparece; quem foi devolvido aparece marcado", () => {
    expect(f.linhas.map((l) => l[col("Nome")])).toEqual(["Ana Ribeiro", "Tiago Nunes", "Pedro Alves"]);
    expect(f.linhas.map((l) => l[col("Estado da folha")])).toEqual(["Paga", "Devolvida (fora dos totais)", "Enviada"]);
  });

  it("os números da Ana e do Pedro", () => {
    const [ana, , pedro] = f.linhas;
    const v = (l: (string | number | null | undefined)[], t: string) => l[col(t)];
    // Ana: 500 · IVA 115 · retenção 125 · líquido 490 · reembolso 30 → 520
    expect(["Base (sem IVA)", "IVA", "IRS retido", "Líquido do recibo", "Reembolsos", "A transferir"].map((t) => v(ana, t))).toEqual([500, 115, 125, 490, 30, 520]);
    expect(v(ana, "Taxa de IVA")).toBe(0.23);
    expect(v(ana, "Taxa de retenção")).toBe(0.25);
    expect(v(ana, "NIF")).toBe("123 456 789");
    expect(v(ana, "IBAN")).toBe("PT50 0002 0123 1234 5678 9015 4");
    expect([v(ana, "Nº do recibo"), v(ana, "Recibo e folha"), v(ana, "Paga em"), v(ana, "Referência do pagamento")]).toEqual(["FR 7", "Bate certo", "30/12/2026", "TRF 123"]);
    expect(v(pedro, "Regime de IVA")).toBe("Isento (art. 53.º)");
    expect(v(pedro, "IVA")).toBe(0);
  });

  it("os totais somam só as folhas que contam", () => {
    // base 500 + 280 = 780 · IVA 115 · retenção 125 + 64,40 = 189,40
    // a transferir 520 + 215,60 = 735,60
    const t = f.totais!;
    expect([t[col("Base (sem IVA)")], t[col("IVA")], t[col("IRS retido")], t[col("A transferir")], t[col("Dias")]]).toEqual([780, 115, 189.4, 735.6, 3]);
    // Não se somam taxas nem recibos soltos
    expect(t[col("Taxa de IVA")]).toBeNull();
    expect(t[col("Valor do recibo")]).toBeNull();
  });

  it("só um departamento", () => {
    expect(linhasContabilidade(p, "dep2").map((l) => l.nome)).toEqual(["Pedro Alves"]);
  });
});

it("a situação do recibo, em poucas palavras", () => {
  const [ana] = linhasContabilidade(p);
  const l = ana.lugar;
  expect(situacaoRecibo(l, ana.valores)).toBe("Bate certo");
  expect(situacaoRecibo({ ...l, recibo: { ...l.recibo!, retencao: 115, total: 500 } }, ana.valores)).toBe("Não bate com a folha");
  expect(situacaoRecibo({ ...l, aprovadaVersao: 2 }, ana.valores)).toBe("Recibo de outra versão");
  expect(situacaoRecibo({ ...l, recibo: null }, ana.valores)).toBe("Sem recibo");
  expect(situacaoRecibo({ estado: "enviada", recibo: null }, ana.valores)).toBe("");
});

describe("despesas", () => {
  it("uma linha por despesa, com o tipo por extenso", () => {
    const d = folhaDespesas(p);
    expect(d.linhas).toEqual([["Imagem", "Ana Ribeiro", "Fatura em nome da produtora (reembolso)", "24/11/2026", "Combustível", 30, "fatura.jpg"]]);
    expect(folhasExcel(p).map((x) => x.nome)).toEqual(["Contabilidade", "Despesas"]);
    expect(folhasExcel(p, "dep2").map((x) => x.nome)).toEqual(["Contabilidade"]);
  });
});

describe("CSV", () => {
  it("abre no Excel português: acentos, ponto e vírgula e vírgula decimal", () => {
    const t = csv(folhaContabilidade(p));
    expect(t.startsWith("﻿Departamento;Nome;Função;")).toBe(true);
    const linhas = t.trim().split("\r\n");
    expect(linhas).toHaveLength(5); // cabeçalho, 3 técnicos, totais
    expect(linhas[0]).toContain("Taxa de IVA (%)");
    expect(linhas[1]).toContain(";500,00;Com IVA;23;115,00;");
    expect(linhas[4].startsWith("Total (sem as devolvidas);")).toBe(true);
  });

  it("um nome que comece por = não vira fórmula, e as aspas escapam-se", () => {
    const t = csv({ nome: "x", colunas: [{ titulo: "A" }, { titulo: "B" }], linhas: [['=HYPERLINK("http://x")', 'diz "olá"; e sai'], ["+351 910", "-1"]] });
    expect(t).toBe(`﻿A;B\r\n"'=HYPERLINK(""http://x"")";"diz ""olá""; e sai"\r\n'+351 910;'-1\r\n`);
  });
});

// ─── Excel ────────────────────────────────────────────────────────────────────

/** Lê o zip pelo diretório central, como faz o Excel. */
function abrirZip(b: Uint8Array): Record<string, string> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const fim = b.length - 22;
  expect(v.getUint32(fim, true)).toBe(0x06054b50);
  const out: Record<string, string> = {};
  let i = v.getUint32(fim + 16, true);
  for (let n = v.getUint16(fim + 10, true); n > 0; n--) {
    expect(v.getUint32(i, true)).toBe(0x02014b50);
    const metodo = v.getUint16(i + 10, true), crc = v.getUint32(i + 16, true), tam = v.getUint32(i + 20, true);
    const ln = v.getUint16(i + 28, true), local = v.getUint32(i + 42, true);
    const nome = new TextDecoder().decode(b.subarray(i + 46, i + 46 + ln));
    const ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const cru = b.subarray(ini, ini + tam);
    const dados = metodo === 8 ? new Uint8Array(inflateRawSync(cru)) : cru;
    expect(crc32(dados)).toBe(crc);
    out[nome] = new TextDecoder().decode(dados);
    i += 46 + ln + v.getUint16(i + 30, true) + v.getUint16(i + 32, true);
  }
  return out;
}

describe("Excel", () => {
  it("crc32 e letras das colunas", () => {
    // O valor de verificação da norma CRC-32 é o de "123456789"
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(letraColuna)).toEqual(["A", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });

  it("tem as peças que o Excel precisa, com números como números", () => {
    const z = abrirZip(gerarXlsx(folhasExcel(p)));
    expect(Object.keys(z).sort()).toEqual([
      "[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml",
    ]);
    expect(z["xl/workbook.xml"]).toContain('name="Contabilidade"');
    const ref = `${letraColuna(col("Base (sem IVA)"))}2`;
    expect(z["xl/worksheets/sheet1.xml"]).toContain(`<c r="${ref}" s="1"><v>500</v></c>`);
  });

  it("um nome vindo de fora é sempre texto, e não parte o ficheiro", () => {
    const z = abrirZip(gerarXlsx([{ nome: "a/b:c*[d]?", colunas: [{ titulo: "Nome" }], linhas: [["=1+1"], ["<b>&\u0007\"x\""]] }]));
    const s = z["xl/worksheets/sheet1.xml"];
    expect(s).toContain('t="inlineStr"><is><t xml:space="preserve">=1+1</t>');
    expect(s).toContain("&lt;b&gt;&amp;&quot;x&quot;");
    expect(s).not.toContain("<f>");
    expect(z["xl/workbook.xml"]).toContain('name="a b c  d"');
  });
});

it("nome do ficheiro em qualquer sistema", () => {
  expect(nomeFicheiro("Contabilidade", "Doce Lua — Natal", undefined, "Imagem")).toBe("Contabilidade_Doce_Lua_Natal_Imagem");
  expect(nomeFicheiro("日本")).toBe("producao");
});

describe("o recibo de uma folha reaberta ou com os dados apagados", () => {
  const [ana] = linhasContabilidade(p);
  it("reaberta depois do recibo: não se compara com a versão por aprovar", () => {
    expect(situacaoRecibo({ ...ana.lugar, aprovadaVersao: null, estado: "enviada" }, ana.valores)).toBe("Recibo de antes de reabrir");
  });
  it("com os dados fiscais apagados, não diz que o técnico nunca o enviou", () => {
    expect(situacaoRecibo({ ...ana.lugar, recibo: null }, ana.valores, true)).toBe("Apagado com os dados fiscais");
  });
});
