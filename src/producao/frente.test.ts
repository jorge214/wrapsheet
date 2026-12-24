// src/producao/frente.test.ts
//
// Folha da frente. Os valores esperados foram calculados À MÃO, com as
// condições de exemplosDeTeste.ts:
//   H_dia 11 h · HE A a partir da 12.ª hora (limiar_A 11) · HE B a partir da
//   19.ª hora (limiar_B 18) · HR quando o descanso entre dois dias seguidos
//   fica abaixo de 10 h (limiar_HR 10) · HE A ×1,5 · HE B ×2 · HR ×3 da hora
//   base (salário ÷ 11 h) · líquido = base − retenção + IVA.
// Os três primeiros exemplos (e os números deles) são os da maquete que o pai
// do Jorge aprovou. Regra do CLAUDE.md: se um falhar, o errado é o código.
import { describe, expect, it } from "vitest";

import { calcProject } from "../calc/project";
import { round2 } from "../calc/engine";
import { despesaTeste, envioTeste, folhaTeste, lugarTeste, producaoTeste } from "./exemplosDeTeste";
import {
  confereTotais, contarEstados, desvioParcial, encontrarLugar, frenteDaProducao, frenteDoDepartamento, linhaDaFrente,
  nomeDoLugar, orcadoReal, regimeDoEnvio, temForaDasDatas, totaisDoEnvio,
} from "./frente";

describe("linhaDaFrente — valores calculados à mão", () => {
  it("(a) 2 dias de 10 h, 14 h de descanso, refeição e viatura", () => {
    // 08:00–18:00 = 10 h: abaixo das 11 h do limiar A → sem HE A nem HE B.
    // Descanso 18:00 → 08:00 do dia seguinte = 14 h ≥ 10 h → sem HR.
    // Valor = 2 × 250 = 500 · Refeição = 15 + 15 = 30 · Viatura = 25 (só dia 1)
    // Base = 500 + 30 + 25 = 555
    // Retenção 25 % de 555 = 138,75 · IVA 23 % de 555 = 127,65
    // Líquido = 555 − 138,75 + 127,65 = 543,90
    const f = folhaTeste(
      [
        { data: "2026-11-23", inicio: "08:00", fim: "18:00", ref: 15, viat: 25 },
        { data: "2026-11-24", inicio: "08:00", fim: "18:00", ref: 15 },
      ],
      { salarioDia: 250 }
    );
    expect(linhaDaFrente(envioTeste(f, { taxaRetencao: 25 }))).toEqual({
      salarioDia: 250, dias: 2, valor: 500, refeicao: 30, viatura: 25, material: 0, telefone: 0,
      heA: 0, heB: 0, hr: 0, outros: 0,
      honorarios: 555, despesas: 0, base: 555,
      ivaPct: 23, iva: 127.65, retencaoPct: 25, retencao: 138.75, liquido: 543.9,
      reembolsos: 0, transferir: 543.9,
    });
  });

  it("(b) meio dia conta 0,5 e paga metade do salário", () => {
    // Dia 23: 08:00–18:00 (dia inteiro, 300). Dia 24: meio dia 08:00–13:00
    // → 300 × 0,5 = 150. Sem horas extra (10 h e 5 h); descanso 14 h → sem HR.
    // Dias = 1 + 0,5 = 1,5 · Valor = 450 · Base = 450
    // Retenção 25 % = 112,50 · IVA 23 % = 103,50 · Líquido = 450 − 112,50 + 103,50 = 441,00
    const v = linhaDaFrente(
      envioTeste(
        folhaTeste(
          [
            { data: "2026-11-23", inicio: "08:00", fim: "18:00" },
            { data: "2026-11-24", inicio: "08:00", fim: "13:00", meio: true },
          ],
          { salarioDia: 300 }
        ),
        { taxaRetencao: 25 }
      )
    );
    expect(v.dias).toBe(1.5);
    expect(v.valor).toBe(450);
    expect(v.base).toBe(450);
    expect(v.retencao).toBe(112.5);
    expect(v.iva).toBe(103.5);
    expect(v.liquido).toBe(441);
  });

  it("(c) HE A, HE B e HR nas colunas certas, técnico isento de IVA", () => {
    // Salário 250 → hora base 250/11 = 22,7272… · HE A 34,0909…/h ·
    // HE B 45,4545…/h · HR 68,1818…/h
    // Dia 23, 08:00–21:00 = 13 h → HE A = 13 − 11 = 2 h → 2 × 34,0909 = 68,18
    // Descanso 21:00 → 06:00 = 9 h < 10 h → HR 1 h (no dia 23) = 68,18
    // Dia 24, 06:00–01:00 = 19 h → HE A das 11 h às 18 h = 7 h → 238,64;
    //   HE B da 19.ª hora = 1 h → 45,45
    // Valor 500 · HE A 68,18 + 238,64 = 306,82 · HE B 45,45 · HR 68,18
    // Base = 500 + 306,82 + 45,45 + 68,18 = 920,45
    // Retenção 23 % = 211,7035 → 211,70 · IVA 0 · Líquido = 920,45 − 211,70 = 708,75
    const v = linhaDaFrente(
      envioTeste(
        folhaTeste(
          [
            { data: "2026-11-23", inicio: "08:00", fim: "21:00" },
            { data: "2026-11-24", inicio: "06:00", fim: "01:00" },
          ],
          { salarioDia: 250 }
        ),
        { isento53: true }
      )
    );
    expect(v.heA).toBe(306.82);
    expect(v.heB).toBe(45.45);
    expect(v.hr).toBe(68.18);
    expect(v.base).toBe(920.45);
    expect(v.retencao).toBe(211.7);
    expect(v.ivaPct).toBe(0);
    expect(v.iva).toBe(0);
    expect(v.liquido).toBe(708.75);
  });

  it("(d) com despesas: a faturada entra na base, o reembolso só no que se transfere", () => {
    // A folha (a): honorários 555. Faturada 45 → base 600.
    // IVA 23 % = 138 · retenção 25 % = 150 · líquido = 600 + 138 − 150 = 588
    // Reembolso 32,40 → a transferir 620,40
    const f = folhaTeste(
      [
        { data: "2026-11-23", inicio: "08:00", fim: "18:00", ref: 15, viat: 25 },
        { data: "2026-11-24", inicio: "08:00", fim: "18:00", ref: 15 },
      ],
      { salarioDia: 250 }
    );
    const v = linhaDaFrente(envioTeste(f, { taxaRetencao: 25 }, [despesaTeste("faturada", 45), despesaTeste("reembolso", 32.4)]));
    expect([v.honorarios, v.despesas, v.base, v.iva, v.retencao, v.liquido, v.reembolsos, v.transferir]).toEqual(
      [555, 45, 600, 138, 150, 588, 32.4, 620.4]
    );
  });

  it("as colunas somam sempre os honorários, com per diem ou com o total do dia à mão", () => {
    // Per diem 30 e, no dia 24, total do dia escrito à mão (400): vão a "outros".
    // Dia 23: 250 + 30 = 280 · dia 24: 400 → honorários 680
    // Colunas: valor 500 → outros = 680 − 500 = 180
    const f = folhaTeste(
      [
        { data: "2026-11-23", inicio: "08:00", fim: "18:00", perDiem: 30 },
        { data: "2026-11-24", inicio: "08:00", fim: "18:00" },
      ],
      { salarioDia: 250 }
    );
    f.dias[1].totalDia = 400;
    const v = linhaDaFrente(envioTeste(f));
    expect(v.honorarios).toBe(680);
    expect(v.outros).toBe(180);
    expect(round2(v.valor + v.refeicao + v.viatura + v.material + v.telefone + v.heA + v.heB + v.hr + v.outros)).toBe(calcProject(f).totais.ValorBruto);
  });

  it("com um período só conta os dias e as despesas de dentro", () => {
    const f = folhaTeste(
      [
        { data: "2026-11-23", inicio: "08:00", fim: "18:00" },
        { data: "2026-11-24", inicio: "08:00", fim: "18:00" },
        { data: "2026-11-30", inicio: "08:00", fim: "18:00" },
      ],
      { salarioDia: 250 }
    );
    const e = envioTeste(f, {}, [despesaTeste("faturada", 10, "2026-11-24"), despesaTeste("faturada", 99, "2026-11-30")]);
    const v = linhaDaFrente(e, { de: "2026-11-23", ate: "2026-11-29", rotulo: "" });
    expect([v.dias, v.honorarios, v.despesas, v.base]).toEqual([2, 500, 10, 510]);
  });
});

it("um envio sem ficha lê o regime das percentagens da folha", () => {
  const f = folhaTeste([{ data: "2026-11-23", inicio: "08:00", fim: "18:00" }], { salarioDia: 100, irs: 25, iva: 0 });
  expect(regimeDoEnvio({ ficha: {}, folha: f })).toEqual({ isento53: true, dispensaRetencao: false, taxaRetencao: 25, taxaIva: 23 });
});

// Uma produção pequena, com os quatro casos que interessam aos totais:
//   Ana    com IVA, retenção 25 %: 2 dias × 250 = 500 → IVA 115, ret. 125, líq. 490
//   Pedro  isento, retenção 23 %:  1 dia × 280 = 280  → ret. 64,40, líq. 215,60
//   Tiago  DEVOLVIDA:              1 dia × 220 = 220  → IVA 50,60, ret. 50,60, líq. 220
//   Marta  convidada, sem folha
const dia10h = (data: string) => ({ data, inicio: "08:00", fim: "18:00" });
const producao = () =>
  producaoTeste([
    {
      nome: "Imagem",
      orcamento: 450,
      lugares: [
        lugarTeste("aprovada", envioTeste(folhaTeste([dia10h("2026-11-23"), dia10h("2026-11-24")], { salarioDia: 250, nome: "Ana Ribeiro" }), { taxaRetencao: 25 })),
        lugarTeste("devolvida", envioTeste(folhaTeste([dia10h("2026-11-23")], { salarioDia: 220, nome: "Tiago Nunes" })), { nota: "Falta um dia." }),
      ],
    },
    {
      nome: "Som",
      lugares: [
        lugarTeste("enviada", envioTeste(folhaTeste([dia10h("2026-11-23")], { salarioDia: 280, nome: "Pedro Alves" }), { isento53: true })),
        lugarTeste("convidado", null, { nome: "Marta Sousa", funcao: "Perchista" }),
      ],
    },
  ]);

describe("totais da produção", () => {
  it("somam só as folhas que contam; as devolvidas vão à parte, em 'por corrigir'", () => {
    const t = frenteDaProducao(producao()).totais;
    expect(t.lugares).toBe(4);
    expect(t.comFolha).toBe(3);
    expect(t.contadas).toBe(2);
    // custo da equipa (sem IVA) = 500 + 280
    expect(t.base).toBe(780);
    expect(t.iva).toBe(115);
    // 125 + 64,40
    expect(t.retencao).toBe(189.4);
    // 490 + 215,60
    expect(t.transferir).toBe(705.6);
    expect(t.dias).toBe(3);
    expect(t.porCorrigir).toEqual({ folhas: 1, base: 220, transferir: 220 });
  });

  it("separam os técnicos com IVA dos sem IVA", () => {
    const t = frenteDaProducao(producao()).totais;
    expect(t.comIva).toEqual({ folhas: 1, base: 500, iva: 115 });
    expect(t.semIva).toEqual({ folhas: 1, base: 280 });
  });

  it("a produção é a soma dos departamentos", () => {
    const fp = frenteDaProducao(producao());
    for (const k of ["base", "iva", "retencao", "liquido", "transferir", "dias"] as const)
      expect(fp.totais[k]).toBe(round2(fp.blocos.reduce((s, b) => s + b.totais[k], 0)));
  });

  it("uma produção só com convites tem tudo a zero", () => {
    const fp = frenteDaProducao(producaoTeste([{ nome: "Som", lugares: [lugarTeste("convidado"), lugarTeste("aceite")] }]));
    expect(fp.totais.base).toBe(0);
    expect(fp.totais.contadas).toBe(0);
    expect(fp.blocos[0].linhas.every((l) => l.valores === null)).toBe(true);
    expect(fp.blocos[0].linhas.map((l) => l.nome)).toEqual(["Lugar 1", "Lugar 2"]);
  });
});

describe("orçado contra real", () => {
  it("o real é o custo sem IVA das folhas que contam, e o desvio diz quanto passou", () => {
    // Imagem: orçado 450, real 500 → +50, e 50/450 = 11,11 % → 11,1
    const fp = frenteDaProducao(producao());
    expect(fp.blocos[0].orcado).toEqual({ orcado: 450, real: 500, desvio: 50, desvioPct: 11.1 });
    expect(fp.blocos[1].orcado).toBeNull();
    // No total comparam-se só os departamentos que têm orçamento
    expect(fp.orcado).toEqual({ orcado: 450, real: 500, desvio: 50, desvioPct: 11.1 });
    expect(fp.orcadoParcial).toBe(true);
  });

  it("gastar menos dá um desvio negativo; orçamento 0 não tem percentagem", () => {
    // 900 − 1 000 = −100 → −10 %
    expect(orcadoReal(1000, 900)).toEqual({ orcado: 1000, real: 900, desvio: -100, desvioPct: -10 });
    expect(orcadoReal(0, 120)).toEqual({ orcado: 0, real: 120, desvio: 120, desvioPct: null });
    expect(orcadoReal(null, 120)).toBeNull();
    expect(orcadoReal(undefined, 120)).toBeNull();
  });

  it("faltam as folhas por chegar e as devolvidas; um convite cancelado já não", () => {
    const folha = () => envioTeste(folhaTeste([dia10h("2026-11-23")], { salarioDia: 200 }));
    const deps = [
      { nome: "Imagem", orcamento: 1000, lugares: [
        lugarTeste("enviada", folha()), lugarTeste("aceite"), lugarTeste("devolvida", folha()),
        lugarTeste("devolvida", folha(), { conviteFechado: true, codigo: null }),
      ] },
      { nome: "Som", lugares: [lugarTeste("convidado")] },
    ];
    // Imagem: a aceite e uma das devolvidas = 2. No total só contam os
    // departamentos com orçamento, por isso o Som não entra.
    const fp = frenteDaProducao(producaoTeste(deps));
    expect(fp.blocos.map((b) => b.faltam)).toEqual([2, 1]);
    expect(fp.faltam).toBe(2);
    // Real 200 contra 1000: abaixo, mas ainda não é poupança
    expect(desvioParcial(fp.orcado!, fp.faltam)).toBe(true);
    expect(desvioParcial(orcadoReal(100, 200)!, 2)).toBe(false); // já passou: é certo
    expect(desvioParcial(fp.orcado!, 0)).toBe(false);
    // Fechar não faz chegar as folhas: continuam a faltar as mesmas 2 e o desvio
    // fica parcial. (Até 24/12/2026 esperava-se 0; mudado com o OK do Jorge.)
    const fechada = frenteDaProducao(producaoTeste(deps, { fechadaEm: "2026-12-01T10:00" }));
    expect(fechada.faltam).toBe(2);
    expect(desvioParcial(fechada.orcado!, fechada.faltam)).toBe(true);
  });

  it("não se compara uma semana com o orçamento da produção inteira", () => {
    const b = frenteDoDepartamento(producao(), "dep1", { de: "2026-11-23", ate: "2026-11-23", rotulo: "" })!;
    expect(b.orcado).toBeNull();
    expect(b.orcamento).toBe(450);
  });
});

describe("os totais guardados com o envio", () => {
  it("são os mesmos que a folha da frente mostra", () => {
    const e = envioTeste(folhaTeste([dia10h("2026-11-23")], { salarioDia: 280 }), { isento53: true }, [despesaTeste("reembolso", 12)]);
    // 280 − 64,40 = 215,60 · + 12 = 227,60
    expect(totaisDoEnvio(e)).toEqual({ honorarios: 280, despesas: 0, base: 280, iva: 0, retencao: 64.4, liquido: 215.6, reembolsos: 12, transferir: 227.6, dias: 1 });
    expect(confereTotais(e, linhaDaFrente(e))).toBe(true);
  });

  it("se não baterem, a linha fica assinalada", () => {
    const p = producao();
    const l = p.departamentos[0].lugares[0];
    l.envio = { ...l.envio!, totais: { ...l.envio!.totais, base: 501 } };
    const linhas = frenteDaProducao(p).blocos[0].linhas;
    expect(linhas.map((x) => x.naoConfere)).toEqual([true, false]);
  });
});

it("lugares: nome, estado e procura", () => {
  const p = producao();
  expect(contarEstados(p)).toEqual({ convidado: 1, aceite: 0, enviada: 1, devolvida: 1, aprovada: 1, paga: 0 });
  const marta = p.departamentos[1].lugares[1];
  expect(nomeDoLugar(marta, 1)).toBe("Marta Sousa");
  expect(encontrarLugar(p, marta.id)?.departamento.nome).toBe("Som");
  expect(encontrarLugar(p, "nada")).toBeUndefined();
});

describe("dias fora das datas da produção", () => {
  it("dá por eles nas folhas enviadas (dias e despesas)", () => {
    const dentro = folhaTeste([{ data: "2026-11-24", inicio: "08:00", fim: "18:00" }], { salarioDia: 250 });
    const antes = folhaTeste([{ data: "2026-11-20", inicio: "08:00", fim: "18:00" }], { salarioDia: 250 });
    const comEnvio = (folha: any, despesas: any[] = []) => producaoTeste([{ nome: "Imagem", lugares: [lugarTeste("enviada", { ...envioTeste(folha), despesas })] }] as any);
    expect(temForaDasDatas({ ...comEnvio(dentro), inicio: "2026-11-23", fim: "2026-11-27" })).toBe(false);
    expect(temForaDasDatas({ ...comEnvio(antes), inicio: "2026-11-23", fim: "2026-11-27" })).toBe(true);
    expect(temForaDasDatas({ ...comEnvio(dentro, [despesaTeste("reembolso", 30, "2026-11-19")]), inicio: "2026-11-23", fim: "2026-11-27" })).toBe(true);
  });
});
