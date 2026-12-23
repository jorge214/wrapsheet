// src/producao/ciclo.test.ts
//
// O resto do ciclo: códigos e datas, estados, lembrete, equipa habitual, recibo.
import { describe, expect, it } from "vitest";

import { CODIGO_ALFABETO, codigoLegivel, gerarCodigo, linkConvite, normalizarCodigo } from "./codigos";
import { dataValida, fmtPeriodo, fmtPeriodoExtenso, lerData, periodosDaProducao } from "./datas";
import { acoesPossiveis, tecnicoPodeEnviar } from "./estados";
import { envioTeste, folhaTeste, lugarTeste, PROD, producaoTeste } from "./exemplosDeTeste";
import { compararRecibo, descricaoRecibo, reciboDeOutraVersao } from "./faturar";
import { lugaresEmFalta, linkWhatsApp, mensagemLembrete, mensagemPara } from "./lembrete";
import { equipaHabitual, procurarProducoes, sugestoesPara } from "./procurar";
import { dataDeApagar, quaseAApagar } from "./retencao";
import type { EstadoLugar, PessoaAnterior } from "./tipos";

const umDia = (nome: string) => envioTeste(folhaTeste([{ data: "2026-11-23", inicio: "08:00", fim: "18:00" }], { salarioDia: 200, nome }));

describe("códigos de convite", () => {
  it("6 letras, sem I, L nem O, diferentes dos que existem", () => {
    const c = gerarCodigo([], () => 0.999);
    expect(c).toBe("ZZZZZZ");
    expect(CODIGO_ALFABETO).not.toMatch(/[ILO\d]/);
    let i = 0;
    const seq = [0, 0, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0];
    expect(gerarCodigo(["AAAAAA"], () => seq[i++])).not.toBe("AAAAAA");
  });

  it("aceita-se escrito de qualquer maneira, ou o link inteiro", () => {
    expect(normalizarCodigo(" kqz tma ")).toBe("KQZTMA");
    expect(normalizarCodigo("KQZ-TMA")).toBe("KQZTMA");
    expect(normalizarCodigo(linkConvite("KQZTMA"))).toBe("KQZTMA");
    expect(normalizarCodigo("https://wrapsheet-app.com/convite?c=kqztma&x=1")).toBe("KQZTMA");
    expect(normalizarCodigo(null)).toBe("");
    expect(codigoLegivel("KQZTMA")).toBe("KQZ TMA");
  });

  it("também no meio da mensagem que a produtora mandou", () => {
    const p = producaoTeste([]);
    const l = lugarTeste("convidado", null, { codigo: "KQZTMA", nome: "Rui Melo" });
    const msg = mensagemPara(p, { departamento: { id: "d", nome: "Imagem", lugares: [l] }, lugar: l, indice: 0 }, linkConvite);
    expect(normalizarCodigo(msg)).toBe("KQZTMA");
    expect(normalizarCodigo("O código é KQZTMA, até já")).toBe("KQZTMA");
    expect(normalizarCodigo("Código: KQZ TMA")).toBe("KQZTMA");
  });
});

describe("datas", () => {
  it("lê o que se escreve e recusa o que não existe", () => {
    expect(lerData("23/11/2026")).toBe("2026-11-23");
    expect(lerData("3-1-26")).toBe("2026-01-03");
    expect(lerData("2026-11-23")).toBe("2026-11-23");
    expect(lerData("30/02/2026")).toBeNull();
    expect(lerData("amanhã")).toBeNull();
    expect(dataValida("2028-02-29")).toBe(true);
    expect(dataValida("2026-02-29")).toBe(false);
  });

  it("períodos em português e nas outras línguas", () => {
    expect(fmtPeriodo("2026-11-23", "2026-11-27")).toBe("23 a 27 nov. 2026");
    expect(fmtPeriodo("2026-11-30", "2026-12-02")).toBe("30 nov. a 2 dez. 2026");
    expect(fmtPeriodo("2026-11-23", "2026-11-27", "en")).toBe("23/11/2026 – 27/11/2026");
    expect(fmtPeriodo("2026-11-23", "2026-11-27", "pt-BR")).toBe("23 a 27 nov. 2026");
    expect(fmtPeriodoExtenso("2026-12-30", "2027-01-02")).toBe("30 de dezembro de 2026 a 2 de janeiro de 2027");
  });

  it("semanas da produção, de segunda a domingo", () => {
    // 23/11/2026 é segunda-feira
    expect(periodosDaProducao({ inicio: "2026-11-25", fim: "2026-12-01" })).toEqual([
      { de: "2026-11-25", ate: "2026-11-29", rotulo: "Semana de 25 a 29 nov." },
      { de: "2026-11-30", ate: "2026-12-01", rotulo: "Semana de 30 nov. a 1 dez." },
    ]);
  });
});

describe("quem pode fazer o quê", () => {
  it("as decisões da produtora em cada estado", () => {
    const de = (estado: EstadoLugar, conviteFechado = false) => acoesPossiveis({ estado, conviteFechado });
    expect(de("convidado")).toEqual([]);
    expect(de("aceite")).toEqual([]);
    expect(de("enviada")).toEqual(["aprovar", "devolver"]);
    expect(de("devolvida")).toEqual(["retirar_devolucao"]);
    expect(de("aprovada")).toEqual(["reabrir", "pagar"]);
    expect(de("paga")).toEqual(["anular_pagamento"]);
    // Sem convite, o técnico já não pode corrigir: nada de devolver nem reabrir
    expect(de("enviada", true)).toEqual(["aprovar"]);
    expect(de("aprovada", true)).toEqual(["pagar"]);
  });

  it("numa produção fechada ninguém mexe em nada", () => {
    expect(acoesPossiveis({ estado: "enviada" }, true)).toEqual([]);
    expect(tecnicoPodeEnviar({ estado: "aceite" }, true)).toBe(false);
  });

  it("o técnico envia até a folha ser aprovada; depois só se a produtora a reabrir", () => {
    const pode = (["convidado", "aceite", "enviada", "devolvida", "aprovada", "paga"] as EstadoLugar[]).filter((estado) => tecnicoPodeEnviar({ estado }));
    expect(pode).toEqual(["aceite", "enviada", "devolvida"]);
    expect(tecnicoPodeEnviar({ estado: "enviada", conviteFechado: true })).toBe(false);
  });
});

describe("lembrar quem falta", () => {
  const p = producaoTeste([
    {
      nome: "Imagem",
      lugares: [
        lugarTeste("convidado", null, { codigo: "KQZTMA", nome: "Rui Melo", funcao: "Operador de Câmara" }),
        lugarTeste("aceite", null, { codigo: "PXHRWB", nome: "Ana Ribeiro" }),
        lugarTeste("enviada", umDia("Miguel Faria"), { codigo: "TMBENC" }),
        lugarTeste("devolvida", umDia("Tiago Nunes"), { codigo: "WDFNGQ", nota: "Falta a refeição de dia 25." }),
      ],
    },
    { nome: "Som", lugares: [lugarTeste("convidado", null, { codigo: "HRZCJA" })] },
  ]);

  // Regra de 23/12/2026 (pedido do Jorge): as devolvidas também contam como em
  // falta. São 4: Rui e Som por aceitar, Ana por enviar, Tiago por corrigir.
  it("convidados, aceites sem envio e devolvidos, com o nome da produção e o link de cada um", () => {
    expect(lugaresEmFalta(p).map((x) => x.lugar.codigo)).toEqual(["KQZTMA", "PXHRWB", "WDFNGQ", "HRZCJA"]);
    const m = mensagemLembrete(p, linkConvite);
    expect(m).toContain("Teste (23 a 27 nov. 2026)");
    expect(m).toContain("Ainda faltam 4 folhas de horas");
    expect(m).toContain("Imagem: Rui Melo, Operador de Câmara (falta aceitar o convite)\nhttps://wrapsheet-app.com/convite?c=KQZTMA");
    expect(m).toContain("Imagem: Ana Ribeiro (falta enviar a folha)\nhttps://wrapsheet-app.com/convite?c=PXHRWB");
    expect(m).toContain("Som: Lugar 1 (falta aceitar o convite)");
    expect(m).not.toContain("Miguel");
  });

  it("a nota de uma folha devolvida só vai na mensagem da própria pessoa", () => {
    const m = mensagemLembrete(p, linkConvite);
    expect(m).toContain("(falta enviar a folha)\nhttps://wrapsheet-app.com/convite?c=WDFNGQ");
    expect(m).not.toMatch(/devolvid|corrig|refeição/i);
    const tiago = lugaresEmFalta(p).find((x) => x.lugar.codigo === "WDFNGQ")!;
    const dele = mensagemPara(p, tiago, linkConvite);
    expect(dele).toContain("foi devolvida para corrigir:\n«Falta a refeição de dia 25.»\n");
    expect(normalizarCodigo(dele)).toBe("WDFNGQ");
  });

  it("um convite cancelado já não se lembra a ninguém", () => {
    const cancelada = lugarTeste("devolvida", umDia("Tiago Nunes"), { codigo: null, conviteFechado: true });
    expect(lugaresEmFalta(producaoTeste([{ nome: "Imagem", lugares: [cancelada] }]))).toEqual([]);
  });

  it("sem ninguém em falta não há mensagem", () => {
    expect(mensagemLembrete(producaoTeste([{ nome: "Som", lugares: [lugarTeste("enviada", umDia("A"))] }]), linkConvite)).toBe("");
  });

  it("o WhatsApp abre com o texto inteiro", () => {
    expect(linkWhatsApp("Olá! 1 & 2\nhttps://x.pt/?c=A")).toBe("https://wa.me/?text=Ol%C3%A1!%201%20%26%202%0Ahttps%3A%2F%2Fx.pt%2F%3Fc%3DA");
  });
});

describe("equipa habitual", () => {
  const pessoa = (nome: string, o: Partial<PessoaAnterior> = {}): PessoaAnterior => ({
    nome, funcao: "Operador de Câmara", departamento: "Imagem", producao: "Verão", produtora: "Maré Alta Filmes", nif: "500000000", fim: "2026-07-08", ...o,
  });
  const todas = [
    pessoa("Rui Melo"),
    pessoa("rui  melo", { producao: "Natal", fim: "2026-11-27", funcao: "Diretor de Fotografia" }),
    pessoa("Ana Ribeiro"),
    pessoa("Pedro Alves", { departamento: "Som", funcao: "Operador de Som" }),
    pessoa("Outra Pessoa", { produtora: "Outra Produtora", nif: "501234567" }),
  ];

  it("só da mesma produtora, uma vez cada pessoa, com a última função", () => {
    const e = equipaHabitual(todas, { produtora: "Maré Alta Filmes, Lda.", nif: "500 000 000" });
    expect(e.map((x) => [x.nome, x.funcao, x.vezes])).toEqual([
      ["rui  melo", "Diretor de Fotografia", 2],
      ["Ana Ribeiro", "Operador de Câmara", 1],
      ["Pedro Alves", "Operador de Som", 1],
    ]);
  });

  it("sem NIF compara o nome da produtora; e não repete quem já está", () => {
    const semNif = todas.map((x) => ({ ...x, nif: undefined }));
    const e = equipaHabitual(semNif, { produtora: "maré alta filmes" }, ["RUI MELO"]);
    expect(e.map((x) => x.nome)).toEqual(["Ana Ribeiro", "Pedro Alves"]);
  });

  it("primeiro quem já esteve no departamento; nunca valores", () => {
    const e = equipaHabitual(todas, { produtora: "x", nif: "500000000" });
    const s = sugestoesPara(e, "som");
    expect(s.doDepartamento.map((x) => x.nome)).toEqual(["Pedro Alves"]);
    expect(s.outros).toHaveLength(2);
    expect(Object.keys(e[0]).sort()).toEqual(["departamento", "funcao", "nome", "ultima", "vezes"]);
  });
});

it("procura a produção por filme, produtora, agência, cliente ou mês", () => {
  const ps = [
    producaoTeste([], { id: "1", nome: "Doce Lua — Natal", agencia: "Agência Bússola" }),
    producaoTeste([], { id: "2", nome: "Banco Horizonte", inicio: "2026-07-06", fim: "2026-07-08" }),
  ];
  const ids = (t: string) => procurarProducoes(ps, t).map((p) => p.id);
  expect(ids("bussola")).toEqual(["1"]);
  expect(ids("julho 2026")).toEqual(["2"]);
  expect(ids("doce - natal")).toEqual(["1"]);
  expect(ids("")).toEqual(["1", "2"]);
  expect(ids("nada")).toEqual([]);
});

describe("pronto a faturar", () => {
  const f = folhaTeste(
    [
      { data: "2026-11-23", inicio: "08:00", fim: "18:00" },
      { data: "2026-11-25", inicio: "08:00", fim: "18:00" },
    ],
    { salarioDia: 250 }
  );

  it("a descrição leva a função, a produção e as datas trabalhadas", () => {
    expect(descricaoRecibo(f, PROD, { dias: 2, versao: 2 })).toBe(
      "Serviços de 1.ª Assistente de Câmara na produção «Teste», de 23 a 25 de novembro de 2026 (2 dias). Folha v2 aprovada."
    );
    const um = folhaTeste([{ data: "2026-11-23", inicio: "08:00", fim: "13:00", meio: true }], { salarioDia: 250, funcao: " " });
    expect(descricaoRecibo(um, PROD, { dias: 0.5, comDespesas: true })).toBe(
      "Serviços na produção «Teste», em 23 de novembro de 2026 (0,5 dia), incluindo despesas."
    );
  });

  // Folha aprovada: base 500, IVA 115, retenção 115 → líquido 500
  const t = { base: 500, iva: 115, retencao: 115, liquido: 500 };

  it("um recibo igual bate certo, com um cêntimo de folga", () => {
    expect(compararRecibo({ base: 500, iva: 115, retencao: 115, total: 500 }, t)).toEqual([]);
    expect(compararRecibo({ base: 500.01, iva: 114.99, retencao: 115, total: 500 }, t)).toEqual([]);
    expect(compararRecibo({ base: 500.02, iva: 115, retencao: 115, total: 500.02 }, t).map((d) => d.campo)).toEqual(["base", "total"]);
  });

  it("um recibo sem IVA nem retenção tem o mesmo total, e mesmo assim é assinalado", () => {
    // 500 + 0 − 0 = 500: o total bate, o recibo está errado
    expect(compararRecibo({ base: 500, iva: 0, retencao: 0, total: 500 }, t)).toEqual([
      { campo: "iva", recibo: 0, folha: 115 },
      { campo: "retencao", recibo: 0, folha: 115 },
    ]);
  });

  it("um recibo de uma versão antiga assinala-se", () => {
    expect(reciboDeOutraVersao({ versao: 1 }, 2)).toBe(true);
    expect(reciboDeOutraVersao({ versao: 2 }, 2)).toBe(false);
    expect(reciboDeOutraVersao(null, 2)).toBe(false);
  });
});

describe("prazo para apagar os dados fiscais", () => {
  it("12 meses depois de fechar, sem saltar para o mês seguinte", () => {
    expect(dataDeApagar("2026-12-16T15:00:00Z")).toBe("2027-12-16");
    expect(dataDeApagar("2028-02-29T12:00:00Z")).toBe("2029-02-28");
    expect(dataDeApagar(null)).toBeNull();
  });

  it("avisa nos últimos 30 dias", () => {
    expect(quaseAApagar("2026-12-16T15:00:00Z", "2027-11-15")).toBe(false);
    expect(quaseAApagar("2026-12-16T15:00:00Z", "2027-11-16")).toBe(true);
    expect(quaseAApagar(null, "2027-11-16")).toBe(false);
  });
});
