import { describe, expect, it } from "vitest";
import { editorScript, formatDatePT, getStrings } from "./buildPdfHtml";
import { edicaoServeALinha } from "./edicaoDaLinha";

// A edição de um dia chega com o ÍNDICE da linha e com a data que a folha tinha
// nessa linha (dd). Quando a app troca as linhas por fora do editor (registo
// rápido, sync, recarga), o blur do __wsSetRows manda a célula em edição com o
// índice VELHO — e a app, que já tem a lista nova, punha o valor noutro dia.

describe("edicaoServeALinha: a linha i da app ainda é a do dia que a folha tinha", () => {
  const dias = [{ data: "2026-11-23" }, { data: "2026-11-24" }, { data: "2026-11-25" }];

  it("a data da folha bate com a linha: aplica-se", () => {
    expect(edicaoServeALinha(dias, 1, formatDatePT("2026-11-24"))).toBe(true);
    expect(edicaoServeALinha(dias, 1, "24/11/2026")).toBe(true);
    // escrita de outra maneira, a mesma data (a que a pessoa escreveu)
    expect(edicaoServeALinha(dias, 1, "24/11/26")).toBe(true);
    expect(edicaoServeALinha(dias, 1, " 24/11/2026 ")).toBe(true);
  });

  it("o registo rápido pôs um dia à frente: a edição da linha 1 do 24 já não é para a linha 1 da app (o 23 → o 24): fora", () => {
    // O editor tinha [24, 25]; a pessoa estava na Saída do 25 (linha 1). A app
    // passou a [23, 24, 25] e a linha 1 é agora o 24: aplicar dava as horas do
    // 25 ao dia 24.
    expect(edicaoServeALinha(dias, 1, "25/11/2026")).toBe(false);
    expect(edicaoServeALinha(dias, 0, "24/11/2026")).toBe(false);
  });

  it("linha que deixou de existir, índice impossível ou sem a data: fora", () => {
    expect(edicaoServeALinha(dias, 3, "25/11/2026")).toBe(false);
    expect(edicaoServeALinha(dias, -1, "23/11/2026")).toBe(false);
    expect(edicaoServeALinha(dias, NaN, "23/11/2026")).toBe(false);
    expect(edicaoServeALinha(dias, 1.5, "24/11/2026")).toBe(false);
    expect(edicaoServeALinha(dias, 1, undefined)).toBe(false);
    expect(edicaoServeALinha(dias, 1, null)).toBe(false);
    expect(edicaoServeALinha(dias, 1, "")).toBe(false);
    expect(edicaoServeALinha(dias, 1, "lixo")).toBe(false);
  });

  it("uma linha sem data na app e sem data na folha: é a mesma", () => {
    expect(edicaoServeALinha([{ data: "" }], 0, "")).toBe(true);
    expect(edicaoServeALinha([{}], 0, "")).toBe(true);
    expect(edicaoServeALinha([{ data: "" }], 0, "24/11/2026")).toBe(false);
  });
});

/* ── O lado da folha: cada edição de um dia leva a data da SUA linha ── */

function scripts(html: string): string[] {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}
function extractFn(js: string, header: string): string {
  const start = js.indexOf(header);
  if (start < 0) throw new Error("sem " + header);
  let depth = 0;
  for (let k = js.indexOf("{", start); k < js.length; k++) {
    if (js[k] === "{") depth++;
    else if (js[k] === "}" && --depth === 0) return js.slice(start, k + 1);
  }
  throw new Error("chaveta por fechar em " + header);
}

describe("editorScript: as edições de um dia levam a data da linha (dd)", () => {
  const js = scripts(editorScript(getStrings("pt", "pt")))[0];
  const rowDate = new Function(`${extractFn(js, "function rowDate(el)")}; return rowDate;`)() as (el: any) => string;

  // Uma <tr> de mentira: o campo sobe até ela e dela desce à data
  const linha = (data: string) => {
    const date = { classList: { contains: (c: string) => c === "date" }, value: data } as any;
    const tr = { querySelector: (sel: string) => (sel === "input.date" ? date : null) };
    const campo = { classList: { contains: () => false }, closest: (sel: string) => (sel === "tr" ? tr : null) };
    return { date, campo };
  };

  it("um campo da linha (hora, descrição, valor): a data que está nessa linha", () => {
    expect(rowDate(linha("25/11/2026").campo)).toBe("25/11/2026");
  });

  it("lida da PRÓPRIA linha do campo: uma linha já tirada do documento continua com a data dela", () => {
    // o campo pertence à <tr> velha (o 25), mesmo que no documento a linha com
    // o mesmo índice já seja de outro dia
    const velha = linha("25/11/2026");
    linha("24/11/2026");
    expect(rowDate(velha.campo)).toBe("25/11/2026");
  });

  it("na própria data: a de ANTES de a mudar (a que a app tem na linha)", () => {
    const { date } = linha("26/11/2026");
    date.__orig = "25/11/2026";
    expect(rowDate(date)).toBe("25/11/2026");
    delete date.__orig;
    expect(rowDate(date)).toBe("26/11/2026");
  });

  it("sem linha nem data: vazio (e a app não aplica uma edição de dia assim)", () => {
    expect(rowDate({ classList: { contains: () => false }, closest: () => null })).toBe("");
  });

  it("as três edições de um dia levam o dd: texto/valores (só com k:'dia' e índice), horas e data", () => {
    expect(js).toContain("if(m.k === 'dia' && m.i !== null){ m.dd = rowDate(el); }");
    expect(js).toContain("post({ type:'ws:edit', k:'dia', f: el.getAttribute('data-f'), i: di(el), dd: rowDate(el), value: out });");
    expect(js).toContain("post({ type:'ws:edit', k:'dia', f:'data', i: di(el), dd: rowDate(el), value: out });");
    // nenhuma edição de dia sai sem ele
    const semDd = js.split("\n").filter((l) => l.includes("type:'ws:edit'") && l.includes("k:'dia'") && !l.includes("dd:"));
    expect(semDd).toEqual([]);
  });
});
