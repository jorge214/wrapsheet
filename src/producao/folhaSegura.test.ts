// src/producao/folhaSegura.test.ts
//
// Uma folha normal passa tal e qual; uma folha feita à mão para estragar o
// browser da produtora fica só com o que uma folha pode ter.
import { describe, expect, it } from "vitest";

import { diaTeste, envioTeste, fichaTeste, folhaTeste } from "./exemplosDeTeste";
import { folhaParaEnvio } from "./folhaEnvio";
import { envioSeguro, folhaSegura } from "./folhaSegura";
import { linhaDaFrente } from "./frente";

const MAU = '"><img src=x onerror=alert(1)>';

describe("uma folha verdadeira não muda", () => {
  it("a que a app envia, com tudo preenchido", () => {
    const f = folhaTeste([{ data: "2026-11-23", inicio: "08:00", fim: "20:00", ref: 15, viat: 25, perDiem: 30 }], { salarioDia: 250, tabela: { rateHEA: 40, horasBase: 11 } });
    const enviada = folhaParaEnvio(
      {
        ...f, notas: "Uma nota\ncom <sinais> & tudo", condTitulo: "Condições", condicoes: undefined,
        condBoxes: [{ titulo: "A", texto: "b", img: "data:image/png;base64,iVBORw0KGgo=" }],
        dias: [{ ...diaTeste({ data: "2026-11-23", inicio: "8:00", fim: "20:00" }), cont: "C", heaHoras: 0, totalDia: 300.5 }],
      } as any,
      { nome: "Teste", produtora: "P", nif: "500000000", inicio: "2026-11-23", fim: "2026-11-27" },
      fichaTeste(),
      { departamento: "Imagem", idioma: "pt-BR", regiao: "pt", moeda: "EUR", semMarca: true }
    );
    expect(folhaSegura(enviada)).toEqual(enviada);
  });

  it("e os valores dela também não", () => {
    const e = envioTeste(folhaTeste([{ data: "2026-11-23", inicio: "08:00", fim: "21:00" }, { data: "2026-11-24", inicio: "06:00", fim: "01:00" }], { salarioDia: 250 }));
    expect(linhaDaFrente(envioSeguro(e))).toEqual(linhaDaFrente(e));
    expect(envioSeguro(e).totais).toEqual(e.totais);
  });
});

describe("uma folha estragada", () => {
  it("um número que não é número desaparece; horas e datas que não o são ficam vazias", () => {
    const f = folhaSegura({
      perfil: { nome: "Ana", email: { a: 1 } }, projeto: { mes: MAU, ano: MAU, totalDias: MAU },
      dias: [{ data: MAU, inicio: MAU, fim: "18:00", descricao: ["x"], salarioDia: MAU, totalDia: "120.5", meioDia: "sim" }],
      tabela: { salarioDia: MAU, H_dia: 11, outra: MAU }, fiscal: { IRS_percent: MAU, IVA_percent: 23 },
      moeda: MAU, regiao: MAU, idioma: MAU,
    });
    expect(JSON.stringify(f)).not.toContain("onerror");
    expect(f.dias[0]).toMatchObject({ data: "", inicio: "", fim: "18:00", descricao: "", totalDia: 120.5, meioDia: false });
    expect(f.dias[0].salarioDia).toBeUndefined();
    expect(f.projeto).toEqual({ filme: "", produtora: "", mes: 1, ano: 0 });
    expect(f.perfil).toMatchObject({ nome: "Ana", email: "" });
    expect(f.tabela).toEqual({ H_dia: 11 });
    expect(f.fiscal).toEqual({ IRS_percent: 0, IVA_percent: 23 });
    expect([f.moeda, f.regiao, f.idioma]).toEqual([undefined, undefined, undefined]);
  });

  it("uma imagem que não seja uma imagem cai, e fica a frase", () => {
    const de = (img: unknown) => folhaSegura({ condBoxes: [{ titulo: "T", texto: "x", img }] }).condBoxes![0];
    for (const img of [`x" onerror="alert(1)`, "https://exemplo.pt/a.png", "data:image/svg+xml;base64,AAAA", "data:text/html;base64,AAAA", 'data:image/png;base64,AA"><script>'])
      expect(de(img)).toEqual({ titulo: "T", texto: "x" });
    expect(de("data:image/jpeg;base64,/9j/4AA=").img).toBe("data:image/jpeg;base64,/9j/4AA=");
  });

  it("o que nem sequer é uma folha dá uma folha vazia, sem rebentar", () => {
    for (const v of [null, undefined, "x", 3, [], { dias: "x", perfil: 3 }]) expect(folhaSegura(v).dias).toEqual([]);
    const e = envioSeguro({ versao: 1, enviadoEm: "", folha: null as any, ficha: null as any, despesas: null as any, totais: { base: MAU } as any });
    expect(linhaDaFrente(e).base).toBe(0);
    expect(e.totais).toEqual({});
  });
});
