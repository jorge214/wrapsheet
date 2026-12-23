// src/producao/diasPorPreencher.test.ts
import { describe, expect, it } from "vitest";

import { calcProject } from "../calc/project";
import { diasPorPreencher, juntarDia, tirarDias } from "./diasPorPreencher";
import { diaTeste, folhaTeste, PROD } from "./exemplosDeTeste";

const dia = (data: string, inicio = "08:00", fim = "18:00") => ({ data, inicio, fim });
const datas = (f: { dias: { data?: string }[] }) => f.dias.map((d) => d.data);

describe("os dias da produção por preencher", () => {
  // A produção de teste vai de 23 a 27 de novembro
  it("são os que não estão na folha nem foram tirados", () => {
    const f = folhaTeste([dia("2026-11-23"), dia("2026-11-25")], { salarioDia: 200 });
    expect(diasPorPreencher(f, PROD)).toEqual(["2026-11-24", "2026-11-26", "2026-11-27"]);
    expect(diasPorPreencher(tirarDias(f, ["2026-11-26"]), PROD)).toEqual(["2026-11-24", "2026-11-27"]);
    expect(f).not.toHaveProperty("diasTirados"); // a folha de origem não muda
  });

  it("um dia fora das datas da produção não conta, e passa a virada do mês", () => {
    const f = folhaTeste([dia("2026-11-20")], { salarioDia: 200 });
    expect(diasPorPreencher(f, { inicio: "2026-11-30", fim: "2026-12-02" })).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
  });

  it("com datas estragadas ou mais de um mês, nenhum", () => {
    const f = folhaTeste([], { salarioDia: 200 });
    expect(diasPorPreencher(f, { inicio: "2026-11-01", fim: "2026-12-01" })).toHaveLength(31);
    expect(diasPorPreencher(f, { inicio: "2026-11-01", fim: "2026-12-02" })).toEqual([]);
    expect(diasPorPreencher(f, { inicio: "2026-11-27", fim: "2026-11-23" })).toEqual([]);
    expect(diasPorPreencher(f, { inicio: "", fim: "2026-11-23" })).toEqual([]);
    expect(diasPorPreencher({ ...f, diasTirados: ["lixo", 3, null] } as any, PROD)).toHaveLength(5);
  });
});

describe("preencher um dia", () => {
  it("entra pela ordem das datas", () => {
    const f = folhaTeste([dia("2026-11-23"), dia("2026-11-26")], { salarioDia: 200 });
    const novo = (d: string) => diaTeste(dia(d));
    expect(datas(juntarDia(f, novo("2026-11-24")))).toEqual(["2026-11-23", "2026-11-24", "2026-11-26"]);
    expect(datas(juntarDia(f, novo("2026-11-27")))).toEqual(["2026-11-23", "2026-11-26", "2026-11-27"]);
    expect(datas(juntarDia(f, novo("2026-11-22")))).toEqual(["2026-11-22", "2026-11-23", "2026-11-26"]);
  });

  it("os que faltam não mexem nas contas: só contam depois de preenchidos", () => {
    const f = folhaTeste([dia("2026-11-23")], { salarioDia: 200 });
    const bruto = (x: typeof f) => calcProject({ formato: "publicidade", dias: x.dias, tabela: x.tabela, fiscal: x.fiscal }).totais.ValorBruto;
    expect(diasPorPreencher(f, PROD)).toHaveLength(4);
    expect(bruto(f)).toBe(200); // 10 h num dia de 11: um salário, sem extras nem recuperação
    // 08–18 em dois dias seguidos: 14 h de descanso, sem recuperação → 2 × 200
    expect(bruto(juntarDia(f, diaTeste(dia("2026-11-24"))))).toBe(400);
  });
});
