// src/producao/folhaDoLugar.test.ts
//
// A folha do técnico dentro de uma produção: como nasce, o que acontece quando
// o acordo de horas muda, e quando é que ela tem alterações por enviar.
import { describe, expect, it } from "vitest";

import { calcProject } from "../calc/project";
import { condBoxesFor } from "../storage/condDefaults";
import { folhaLimpa } from "../storage/folhaLimpa";
import type { ProjectState } from "../storage/projects";
import { diasPorPreencher } from "./diasPorPreencher";
import { diaTeste, fichaTeste, folhaTeste, tabelaTeste } from "./exemplosDeTeste";
import { folhaComAcordo, folhaDoLugar, folhaRecomecada, podeFicarSemDias, semDias } from "./folhaDoLugar";
import { folhaParaEnvio, porEnviar } from "./folhaEnvio";
import { totaisDoEnvio } from "./frente";
import { REGRAS_PADRAO } from "./regras";
import type { Despesa, Ligacao, TotaisEnvio } from "./tipos";

const ACORDO_CURTO = { heA: 11, heB: 17, descanso: 11 };

const folha = (o: Partial<ProjectState> = {}): ProjectState => ({
  id: "f1",
  perfil: { nome: "Ana Ribeiro", email: "", telefone: "", departamento: "Imagem", funcao: "Assistente" },
  projeto: { filme: "", produtora: "", mes: 11, ano: 2026 },
  tabela: tabelaTeste(300) as ProjectState["tabela"],
  fiscal: { IRS_percent: 23, IVA_percent: 23 },
  dias: [diaTeste({ data: "2026-11-23", inicio: "08:00", fim: "18:00" })] as ProjectState["dias"],
  notas: "",
  updatedAt: "",
  ...o,
});

const lugar = {
  departamento: "Câmara", funcao: null as string | null,
  producao: { nome: "Spot", produtora: "Maré Alta", nif: "500000000", inicio: "2026-11-23", fim: "2026-11-25", regras: REGRAS_PADRAO },
};

describe("a folha de um lugar aceite", () => {
  it("leva os dados da produção e o departamento; a função é a do lugar, se houver", () => {
    const f = folhaDoLugar(folha(), lugar);
    expect(f.projeto).toMatchObject({ folhaTitulo: "Spot", filme: "Spot", produtora: "Maré Alta", nifProdutora: "500000000", semana: "23 a 25 nov. 2026" });
    expect(f.perfil).toMatchObject({ departamento: "Câmara", funcao: "Assistente" });
    expect(folhaDoLugar(folha(), { ...lugar, funcao: " Foquista " }).perfil.funcao).toBe("Foquista");
    expect(f.tabela.salarioDia).toBe(300);
  });

  it("no envio, o título segue o nome da produção, a não ser que a pessoa tenha escrito outro", () => {
    const f = folhaDoLugar(folha(), lugar);
    const titulo = (p: ProjectState) => folhaParaEnvio(p, { ...lugar.producao, nome: "Spot de Natal" }, fichaTeste(), { departamento: "Câmara" }).projeto.folhaTitulo;
    expect(titulo(f)).toBe("Spot de Natal");
    expect(titulo({ ...f, projeto: { ...f.projeto, folhaTitulo: "" } })).toBe("Spot de Natal");
    expect(titulo({ ...f, projeto: { ...f.projeto, folhaTitulo: "2.ª unidade" } })).toBe("2.ª unidade");
  });

  it("com um acordo curto, o primeiro dia não nasce com horas extra", () => {
    // HE A a partir da 9.ª hora = depois de 8 h: o dia acaba às 16:00
    const f = folhaDoLugar(folha(), { ...lugar, producao: { ...lugar.producao, regras: { heA: 9, heB: 13, descanso: 10 } } });
    expect(f.dias[0].fim).toBe("16:00");
    expect(calcProject({ formato: "publicidade", dias: f.dias as any, tabela: f.tabela as any }).totais.ValorBruto).toBe(300);
  });
});

describe("a folha nasce sem dias", () => {
  it("todos os dias da produção ficam por preencher, e não se paga nada", () => {
    const f = semDias(folhaDoLugar(folha(), lugar));
    expect(podeFicarSemDias(f)).toBe(true);
    expect(podeFicarSemDias(folha())).toBe(false);
    expect(diasPorPreencher(f, lugar.producao)).toEqual(["2026-11-23", "2026-11-24", "2026-11-25"]);
    expect(calcProject({ formato: "publicidade", dias: f.dias as any, tabela: f.tabela as any, fiscal: f.fiscal as any }).totais).toMatchObject({ ValorBruto: 0, ValorFinal: 0 });
  });
});

describe("limpar uma folha ligada", () => {
  it("volta a ser a folha de quando se aceitou: dados da produção e mês, sem dias", () => {
    const cheia = folhaDoLugar(folha({ dias: [diaTeste({ data: "2026-11-24", inicio: "07:00", fim: "22:00" })] as ProjectState["dias"], notas: "com notas" }), lugar);
    const limpa = folhaLimpa(cheia, { descricao: "Filmagem", fiscal: cheia.fiscal });
    expect(limpa.projeto.filme).toBe(""); // limpar apaga os dados da produção
    const f = folhaRecomecada(limpa, lugar);
    expect(f.projeto).toMatchObject({ filme: "Spot", produtora: "Maré Alta", nifProdutora: "500000000", semana: "23 a 25 nov. 2026", mes: 11, ano: 2026 });
    // Até 24/12/2026 voltava com o dia 23 já preenchido (um dia de salário que
    // ninguém tinha marcado); mudado com o OK do Jorge
    expect(f.dias).toEqual([]);
    expect(diasPorPreencher(f, lugar.producao)).toEqual(["2026-11-23", "2026-11-24", "2026-11-25"]);
    expect(f.notas).toBe("");
    expect(f.tabela.salarioDia).toBe(300);
  });
});

describe("o acordo muda a meio", () => {
  const modelo = condBoxesFor("pt");

  it("a folha que já o segue fica tal e qual (o mesmo objeto)", () => {
    const f = folha();
    expect(folhaComAcordo(f, REGRAS_PADRAO)).toBe(f);
  });

  it("acerta as frases do modelo das condições; as escritas à mão ficam", () => {
    const f = folha({ condBoxes: [...modelo, { titulo: "Nota", texto: "A 12.ª hora paga-se em dobro, combinado por telefone." }] as any });
    const g = folhaComAcordo(f, ACORDO_CURTO);
    const txt = g.condBoxes!.map((c) => c.texto).join("\n");
    expect(txt).toContain("11ª");
    expect(txt).toContain("17ª");
    const n = modelo.length; // a que a pessoa escreveu vem depois das do modelo
    expect(g.condBoxes![n]).toEqual(f.condBoxes![n]);
    expect(f.condBoxes!.slice(0, n)).toEqual(modelo); // a folha de origem não muda
  });

  it("um segundo acordo reconhece as frases do primeiro, e voltar ao de sempre repõe-nas", () => {
    const f = folha({ condBoxes: modelo as any });
    const a = folhaComAcordo(f, ACORDO_CURTO);
    const b = folhaComAcordo(a, { heA: 13, heB: 18, descanso: 12 });
    const txt = b.condBoxes!.map((c) => c.texto).join("\n");
    expect(txt).toContain("13ª");
    expect(txt).toContain("18ª");
    expect(txt).not.toContain("11ª");
    expect(folhaComAcordo(b, REGRAS_PADRAO).condBoxes).toEqual(f.condBoxes);
  });
});

describe("alterações por enviar", () => {
  const versao = (p: ProjectState, despesas: Despesa[] = []) => {
    const f = folhaParaEnvio(p, lugar.producao, fichaTeste(), { departamento: "Imagem" });
    return { versao: 1, enviadoEm: "2026-11-25T20:00", totais: totaisDoEnvio({ folha: f, ficha: fichaTeste(), despesas }) };
  };
  const ligacao = (totais: Partial<TotaisEnvio> | null, despesas: Despesa[] = []): Pick<Ligacao, "versoes" | "despesas"> => ({
    versoes: totais ? [{ versao: 1, enviadoEm: "", totais }] : [], despesas,
  });
  const despesa: Despesa = { id: "d", tipo: "reembolso", descricao: "x", data: "2026-11-23", valor: 10 };

  it("sem nada enviado não há com que comparar", () => {
    expect(porEnviar(folha(), ligacao(null))).toBe(false);
  });

  it("igual ao que seguiu: nada por enviar; outra hora, outro dia ou outra despesa: sim", () => {
    const p = folha();
    const { totais } = versao(p);
    expect(porEnviar(p, ligacao(totais))).toBe(false);
    expect(porEnviar({ ...p, dias: [{ ...p.dias[0], fim: "21:00" }] }, ligacao(totais))).toBe(true);
    expect(porEnviar({ ...p, dias: [...p.dias, { ...p.dias[0], data: "2026-11-24" }] }, ligacao(totais))).toBe(true);
    expect(porEnviar(p, ligacao(totais, [despesa]))).toBe(true);
    expect(porEnviar(p, ligacao(versao(p, [despesa]).totais, [despesa]))).toBe(false);
  });
});

it("as folhas de teste desta pasta já seguem o acordo de sempre", () => {
  const f = folhaTeste([{ data: "2026-11-23", inicio: "08:00", fim: "18:00" }], { salarioDia: 200 });
  expect(folhaComAcordo(f as any, REGRAS_PADRAO)).toBe(f);
});
