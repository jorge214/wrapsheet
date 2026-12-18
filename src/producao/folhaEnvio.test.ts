// src/producao/folhaEnvio.test.ts
import { describe, expect, it } from "vitest";

import { fichaTeste, folhaTeste, PROD } from "./exemplosDeTeste";
import { contarDias, diasForaDaProducao, folhaParaEnvio, oQueMudou } from "./folhaEnvio";
import type { FolhaEnviada } from "./tipos";

/** Uma folha como a app a guarda, com as coisas que são só do técnico. */
const doTecnico = () => {
  const f = folhaTeste(
    [
      { data: "2026-11-23", inicio: "08:00", fim: "18:00", ref: 15 },
      { data: "2026-11-24", inicio: "08:00", fim: "18:00", ref: 15 },
    ],
    { salarioDia: 250, irs: 25, iva: 0 }
  );
  return {
    id: "1700000000000", profileId: "perfil-1",
    perfil: { ...f.perfil, id: "perfil-1", nif: "1", iban: "2" },
    projeto: { ...f.projeto, filme: "Outro nome", produtora: "Outra" },
    dias: f.dias.map((d) => ({ ...d, pago: true, registo: { entradaEm: "2026-11-23T08:01" } })),
    tabela: { ...f.tabela, zeroOk: { rateHR: true }, fimNovoDia: "19:00" },
    notas: "Obrigado",
  } as any;
};
const enviar = (ficha = fichaTeste()) => folhaParaEnvio(doTecnico(), PROD, ficha, { departamento: "Imagem", idioma: "pt", regiao: "PT", moeda: "EUR" });

describe("a cópia que segue num envio", () => {
  it("não leva nada que só interesse ao técnico", () => {
    const txt = JSON.stringify(enviar());
    for (const segredo of ["pago", "registo", "entradaEm", "perfil-1", "1700000000000", "zeroOk", "fimNovoDia", "profileId"])
      expect(txt).not.toContain(segredo);
  });

  it("leva os dados da produção, não os que estavam escritos na folha", () => {
    const f = enviar();
    expect([f.projeto.filme, f.projeto.produtora, f.projeto.nifProdutora]).toEqual([PROD.nome, PROD.produtora, PROD.nif]);
    expect(f.projeto.semana).toBe("23 a 27 nov. 2026");
    expect(f.perfil.departamento).toBe("Imagem");
  });

  it("leva o NIF, o IBAN e as percentagens da ficha", () => {
    const f = enviar(fichaTeste({ taxaRetencao: 25 }));
    expect([f.perfil.nif, f.perfil.iban]).toEqual(["123456789", "PT50000201231234567890154"]);
    expect(f.fiscal).toEqual({ IRS_percent: 25, IVA_percent: 23 });
    expect(enviar(fichaTeste({ isento53: true, dispensaRetencao: true })).fiscal).toEqual({ IRS_percent: 0, IVA_percent: 0 });
  });

  it("não mexe na folha do técnico", () => {
    const p = doTecnico();
    const antes = JSON.stringify(p);
    folhaParaEnvio(p, PROD, fichaTeste(), { departamento: "Imagem" });
    expect(JSON.stringify(p)).toBe(antes);
  });

  it("larga as fotografias das condições de trabalho se a folha ficar grande demais", () => {
    const p = { ...doTecnico(), condBoxes: [{ titulo: "Local", texto: "Praia", img: "data:image/jpeg;base64," + "A".repeat(1_000_000) }] };
    const f = folhaParaEnvio(p, PROD, fichaTeste(), { departamento: "Imagem" });
    expect(f.condBoxes).toEqual([{ titulo: "Local", texto: "Praia" }]);
    const pequena = { ...doTecnico(), condBoxes: [{ titulo: "Local", texto: "Praia", img: "data:image/jpeg;base64,AAAA" }] };
    expect(folhaParaEnvio(pequena, PROD, fichaTeste(), { departamento: "Imagem" }).condBoxes?.[0].img).toBe("data:image/jpeg;base64,AAAA");
  });
});

describe("o que mudou entre duas versões", () => {
  const base = () => folhaTeste(
    [
      { data: "2026-11-23", inicio: "08:00", fim: "18:00", ref: 15 },
      { data: "2026-11-25", inicio: "08:00", fim: "18:00", ref: 15 },
    ],
    { salarioDia: 250 }
  );
  const com = (mexe: (f: FolhaEnviada) => void) => {
    const f = JSON.parse(JSON.stringify(base())) as FolhaEnviada;
    mexe(f);
    return f;
  };

  it("nada", () => expect(oQueMudou(base(), base())).toEqual([]));

  it("uma hora e uma ajuda", () => {
    expect(oQueMudou(base(), com((f) => { f.dias[1].fim = "21:00"; f.dias[1].ajRefeicao = 0; }))).toEqual([
      "Dia 25 nov.: saída de 18:00 para 21:00.",
      "Dia 25 nov.: refeição de 15,00 € para 0,00 €.",
    ]);
  });

  it("um dia novo no meio não faz parecer que mudaram todos", () => {
    const depois = folhaTeste(
      [
        { data: "2026-11-23", inicio: "08:00", fim: "18:00", ref: 15 },
        { data: "2026-11-24", inicio: "09:00", fim: "19:00" },
        { data: "2026-11-25", inicio: "08:00", fim: "18:00", ref: 15 },
      ],
      { salarioDia: 250 }
    );
    expect(oQueMudou(base(), depois)).toEqual(["Dia 24 nov.: dia novo (09:00–19:00)."]);
    expect(oQueMudou(depois, base())).toEqual(["Dia 24 nov.: dia retirado."]);
  });

  it("salário, taxas, IVA e retenção", () => {
    const d = com((f) => { f.tabela.salarioDia = 260; f.tabela.rateHEA = 40; f.fiscal = { IRS_percent: 25, IVA_percent: 0 }; });
    expect(oQueMudou(base(), d)).toEqual([
      "Salário por dia: de 250,00 € para 260,00 €.",
      "Taxa da hora extra A: de automático para 40,00 €/h.",
      "Retenção: de 23 % para 25 %.",
      "IVA: de 23 % para 0 %.",
    ]);
  });

  it("dois trabalhos no mesmo dia são duas linhas", () => {
    const dois = () => com((f) => { f.dias[1].data = "2026-11-23"; });
    const d = dois();
    d.dias[1].fim = "20:00";
    expect(oQueMudou(dois(), d)).toEqual(["Dia 23 nov.: saída de 18:00 para 20:00."]);
  });
});

it("conta os dias como o PDF e encontra os que ficam fora das datas da produção", () => {
  const f = folhaTeste(
    [
      { data: "2026-11-20", inicio: "08:00", fim: "18:00" },
      { data: "2026-11-23", inicio: "08:00", fim: "13:00", meio: true },
    ],
    { salarioDia: 100 }
  );
  expect(contarDias(f)).toBe(1.5);
  expect(contarDias({ ...f, projeto: { ...f.projeto, totalDias: 2 } })).toBe(2);
  expect(diasForaDaProducao(f.dias, PROD)).toEqual(["2026-11-20"]);
});
