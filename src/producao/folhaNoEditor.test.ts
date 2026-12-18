import { describe, expect, it } from "vitest";

import { calcProject } from "../calc/project";
import { buildEditableDayRowsHtml, buildEditableSheetHtml } from "../export/buildPdfHtml";
import { folhaComDadosDaProducao, folhaSoParaVer } from "./folhaNoEditor";

const dia = { descricao: "Filmagem", data: "2026-12-03", continuo: false, inicio: "08:00", refeicaoTrabalho: "00:00", jantarTrabalho: "00:00", fim: "20:00", tempoTransporteMin: 0 };
const tabela = { salarioDia: 220, H_dia: 11, limiar_A: 11, limiar_B: 18 } as any;
// Um título que imita o próprio atributo do editor: é texto, vai escapado, e não pode ser mexido
const projeto = { folhaTitulo: 'contenteditable="true"', filme: "Doce Lua", produtora: "Filmes do Cais", nifProdutora: "500000000", semana: "3 a 5 dez", mes: 12, ano: 2026 };
const c = calcProject({ dias: [dia], tabela, fiscal: { IRS_percent: 23, IVA_percent: 23 } } as any);
const html = () =>
  buildEditableSheetHtml({ nome: "Ana", email: "", telefone: "", departamento: "", funcao: "" }, projeto, [dia] as any, c.calc, c.totais as any, tabela, "notas", "pt", "pt", "EUR");
const campo = (h: string, f: string) => h.match(new RegExp(`<(?:span|input|div)[^>]*data-f="${f}"[^>]*>`))?.[0] ?? "";

describe("folha aprovada: só para ver", () => {
  const h = folhaSoParaVer(html());
  it("não deixa nenhum campo por onde escrever", () => {
    expect(html()).toContain('contenteditable="true"');
    expect(h).not.toContain('contenteditable="true"');
    // As horas e a data são <input>
    expect(campo(h, "inicio")).toContain("readonly");
    expect(campo(h, "data")).toContain("readonly");
  });
  it("esconde os botões dos dias e mostra os mesmos valores", () => {
    expect(h).toContain(".addDayBar,.rowBtns{display:none!important}");
    expect(h).toContain("Doce Lua");
    expect(h).toContain("220,00\u00a0€"); // com espaço que não parte, como na folha
  });
  it("serve também às linhas que a app manda à folha aberta", () => {
    const linhas = buildEditableDayRowsHtml([dia] as any, c.calc, tabela);
    expect(folhaSoParaVer(linhas)).not.toContain('contenteditable="true"');
    expect(folhaSoParaVer(linhas)).not.toContain("<style>");
  });
  it("não mexe no texto da pessoa", () => {
    expect(h).toContain("contenteditable=&quot;true&quot;");
  });
});

describe("folha ligada a uma produção", () => {
  const h = folhaComDadosDaProducao(html());
  it("o filme, a produtora, o NIF e o período não se escrevem", () => {
    for (const f of ["filme", "produtora", "nifProdutora", "semana"]) {
      expect(campo(h, f), f).toContain('contenteditable="false"');
      expect(campo(h, f), f).toContain("daProducao");
    }
  });
  it("o resto da folha continua a ser do técnico", () => {
    for (const f of ["folhaTitulo", "nome", "funcao", "salarioDia", "descricao", "totalDias", "notas"]) {
      expect(campo(h, f), f).toContain('contenteditable="true"');
    }
    expect(campo(h, "inicio")).not.toContain("readonly");
  });
});
