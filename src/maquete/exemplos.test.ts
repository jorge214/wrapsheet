// src/maquete/exemplos.test.ts
//
// Os números das produções de exemplo, calculados À MÃO. As condições são as de
// tabelaExemplo: HE A depois das 11 h ×1,5 · HE B depois das 18 h ×2 · HR ×3
// abaixo de 10 h de descanso · hora base = salário ÷ 11.
// Regra do CLAUDE.md: se um destes falhar, o errado é o código.
import { beforeEach, describe, expect, it } from "vitest";

import { CODIGO_ALFABETO } from "../producao/codigos";
import { ibanValido, nifValido } from "../producao/ficha";
import { confereTotais, contarEstados, frenteDaProducao, frenteDoDepartamento, linhaDaFrente } from "../producao/frente";
import { compararRecibo } from "../producao/faturar";
import { dataDeApagar } from "../producao/retencao";
import type { Producao } from "../producao/tipos";
import { CODIGO_DEMO, FOLHA_DEMO_FATURAR, PESSOAS, folhasExemplo, producoesExemplo } from "./exemplos";
import { repoMemoria, reporMaquete } from "./memoria";

const ver = async (id: string): Promise<Producao> => (await repoMemoria.ver(id))!;
beforeEach(() => reporMaquete());

describe("Doce Lua — Natal", () => {
  // Miguel 320/dia: 4 dias 1280 + refeição 60 + viatura 75 + HE A 3 h × 43,6364 (130,91) = 1545,91
  // Rita   230/dia: 690 + 45 + telefone 10 + HE A 3 h × 31,3636 (94,09) + HR 1 h (62,73)   =  901,82
  // João   250/dia: 750 + 45 + 50 + material 40 + HE A 7 h (238,64) + HE B 1 h (45,45) + HR 1 h (68,18) = 1237,27
  // Sofia  350/dia: 1750 + 75 + 50 + 60 + 15 + HE A 1 h (47,73)                            = 1997,73
  // Pedro  280/dia: 2,5 dias 700 + 30 + 20 + 10 + HE A 1 h (38,18)                         =  798,18
  it("a base de cada técnico", async () => {
    const f = frenteDaProducao(await ver("doce-lua"));
    const base = Object.fromEntries(f.blocos.flatMap((b) => b.linhas).map((l) => [l.nome, l.valores?.base]));
    expect(base).toEqual({
      "Ana Ribeiro": undefined, "Miguel Faria": 1545.91, "Rita Lopes": 901.82, "João Pires": 1237.27,
      "Sofia Matos": 1997.73, "Tiago Nunes": 760, "Inês Carvalho": undefined, "Pedro Alves": 798.18, "Marta Sousa": undefined,
    });
  });

  it("os totais, sem a folha devolvida", async () => {
    // Custo = 1545,91 + 901,82 + 1237,27 + 1997,73 + 798,18 = 6480,91
    // IRS 23 % = 355,56 + 207,42 + 284,57 + 459,48 + 183,58 = 1490,61
    // IVA 23 % (o Pedro não tem) = 355,56 + 207,42 + 284,57 + 459,48 = 1307,03
    // Líquido = 6480,91 − 1490,61 + 1307,03 = 6297,33
    // Reembolso da Sofia 84,50 → a transferir 6381,83
    const t = frenteDaProducao(await ver("doce-lua")).totais;
    expect([t.base, t.retencao, t.iva, t.liquido, t.reembolsos, t.transferir]).toEqual([6480.91, 1490.61, 1307.03, 6297.33, 84.5, 6381.83]);
    expect([t.lugares, t.comFolha, t.contadas]).toEqual([9, 6, 5]);
    // Com IVA: 6480,91 − 798,18 = 5682,73 · sem IVA: só o Pedro
    expect(t.comIva).toEqual({ folhas: 4, base: 5682.73, iva: 1307.03 });
    expect(t.semIva).toEqual({ folhas: 1, base: 798.18 });
    // Tiago: 3 × 220 + 30 + 25 + 1,5 h × 30 = 760
    expect(t.porCorrigir).toMatchObject({ folhas: 1, base: 760 });
  });

  it("orçado e real por departamento, e a soma só de quem tem orçamento", async () => {
    const f = frenteDaProducao(await ver("doce-lua"));
    // Imagem: 1545,91 + 901,82 + 1237,27 = 3685,00 → +185 (185 ÷ 3500 = 5,3 %)
    // Arte: 1997,73 → −1202,27 (÷ 3200 = −37,6 %) · Som: sem orçamento
    // Soma: 5682,73 contra 6700 → −1017,27 (−15,2 %)
    expect(f.blocos.map((b) => b.orcado)).toEqual([
      { orcado: 3500, real: 3685, desvio: 185, desvioPct: 5.3 },
      { orcado: 3200, real: 1997.73, desvio: -1202.27, desvioPct: -37.6 },
      null,
    ]);
    expect(f.orcado).toEqual({ orcado: 6700, real: 5682.73, desvio: -1017.27, desvioPct: -15.2 });
    expect(f.orcadoParcial).toBe(true);
  });

  it("todos os estados menos 'paga', e o Miguel com a v2", async () => {
    const p = await ver("doce-lua");
    expect(contarEstados(p)).toEqual({ convidado: 2, aceite: 1, enviada: 2, devolvida: 1, aprovada: 3, paga: 0 });
    const miguel = frenteDoDepartamento(p, "dl-imagem")!.linhas[1];
    expect(miguel.versao).toBe(2);
    // A v1 acabava às 18:00 no dia 26: menos 2 h de HE A (87,27) → 1458,64
    const v1 = await repoMemoria.envio("dl-img-2", 1);
    expect(linhaDaFrente(v1).base).toBe(1458.64);
  });
});

describe("Banco Horizonte — Verão", () => {
  // Miguel 320/dia: 960 + 45 + 50 + HE A 1 h (43,64) = 1098,64 → IVA 252,69, retenção 252,69
  // Rita   230/dia: 690 + 45 + 50 = 785 → IVA 180,55, retenção 180,55
  // João   250/dia: 750 + 45 + 50 = 845 + despesa faturada 36,90 = 881,90 → IVA 202,84,
  //        com dispensa de retenção → líquido 1084,74
  // Ana    300/dia: 900 + 45 + 50 = 995 → IVA 228,85, retenção 228,85; reembolso 18 → 1013
  it("a parte fiscal de cada técnico", async () => {
    const linhas = frenteDaProducao(await ver("banco-horizonte")).blocos[0].linhas;
    expect(linhas.map((l) => [l.nome, l.valores!.base, l.valores!.iva, l.valores!.retencao, l.valores!.liquido, l.valores!.transferir])).toEqual([
      ["Ana Ribeiro", 995, 228.85, 228.85, 995, 1013],
      ["Miguel Faria", 1098.64, 252.69, 252.69, 1098.64, 1098.64],
      ["Rita Lopes", 785, 180.55, 180.55, 785, 785],
      ["João Pires", 881.9, 202.84, 0, 1084.74, 1084.74],
    ]);
  });

  it("os totais e o desvio", async () => {
    // Base 1098,64 + 785 + 881,90 + 995 = 3760,54 · IVA 252,69 + 180,55 + 202,84 + 228,85 = 864,93
    // Retenção 252,69 + 180,55 + 228,85 = 662,09 · líquido = 3760,54 + 864,93 − 662,09 = 3963,38
    // Desvio = 3760,54 − 4000 = −239,46 (−6,0 %)
    const f = frenteDaProducao(await ver("banco-horizonte"));
    expect([f.totais.base, f.totais.iva, f.totais.retencao, f.totais.liquido, f.totais.transferir]).toEqual([3760.54, 864.93, 662.09, 3963.38, 3981.38]);
    expect(f.orcado).toEqual({ orcado: 4000, real: 3760.54, desvio: -239.46, desvioPct: -6 });
    expect(f.orcadoParcial).toBe(false);
  });

  it("o recibo do Miguel bate com a folha; o da Rita não (esqueceu-se da retenção)", async () => {
    const [, miguel, rita] = (await ver("banco-horizonte")).departamentos[0].lugares;
    expect(compararRecibo(miguel.recibo!, miguel.envio!.totais)).toEqual([]);
    // 785 + 180,55 − 0 = 965,55 em vez de 785
    expect(compararRecibo(rita.recibo!, rita.envio!.totais)).toEqual([
      { campo: "retencao", recibo: 0, folha: 180.55 },
      { campo: "total", recibo: 965.55, folha: 785 },
    ]);
  });
});

describe("Café Aurora — Manhã", () => {
  it("paga, fechada, e com a data em que se apagam os dados fiscais", async () => {
    // Miguel: 640 + 30 = 670, IVA 154,10, retenção 154,10
    // Pedro (isento): 560 + 30 = 590, retenção 135,70
    // Base 1260 · IVA 154,10 · retenção 289,80 · líquido 1124,30
    const p = await ver("cafe-aurora");
    const t = frenteDaProducao(p).totais;
    expect([t.base, t.iva, t.retencao, t.liquido]).toEqual([1260, 154.1, 289.8, 1124.3]);
    expect(contarEstados(p).paga).toBe(2);
    expect(dataDeApagar(p.fechadaEm)).toBe("2027-04-30");
  });
});

describe("os exemplos são coerentes", () => {
  it("os totais guardados com cada envio são os que o motor dá", () => {
    const envios = producoesExemplo().flatMap((p) => p.departamentos.flatMap((d) => d.lugares.flatMap((l) => l.envios)));
    expect(envios).toHaveLength(13);
    for (const e of envios) expect(confereTotais(e, linhaDaFrente(e))).toBe(true);
  });

  it("a lista diz os mesmos totais que a página de cada produção", async () => {
    for (const r of await repoMemoria.lista()) {
      const p = await ver(r.id);
      const { totais: t, orcado } = frenteDaProducao(p);
      expect(r.totais).toEqual({ contadas: t.contadas, base: t.base, iva: t.iva, retencao: t.retencao, liquido: t.liquido, reembolsos: t.reembolsos, transferir: t.transferir });
      expect(r.porCorrigir).toEqual({ folhas: t.porCorrigir.folhas, base: t.porCorrigir.base });
      expect([r.lugares, r.comFolha]).toEqual([t.lugares, t.comFolha]);
      expect(r.porEstado).toEqual(contarEstados(p));
      expect(r.orcamento ?? null).toBe(orcado?.orcado ?? null);
    }
  });

  it("a lista diz quantos recibos não batem com a folha, e leva o acordo", async () => {
    // Só o da Rita, no Banco Horizonte: esqueceu-se da retenção
    const lista = await repoMemoria.lista();
    expect(Object.fromEntries(lista.map((r) => [r.id, r.recibosPorConfirmar]))).toEqual({ "telecom-atlantico": 0, "doce-lua": 0, "banco-horizonte": 1, "cafe-aurora": 0 });
    expect(lista.find((r) => r.id === "telecom-atlantico")!.regras).toEqual({ heA: 11, heB: 17, descanso: 11 });
  });

  it("as taxas da folha do Miguel dizem as mesmas ajudas que os dias", async () => {
    // Refeição 15 € nos quatro dias; viatura 25 € em três (a de dia 26 é 0)
    const { folha } = await repoMemoria.envio("dl-img-2", null);
    expect(folha.tabela.ajudas).toMatchObject({ refeicao: 15, viatura: 25 });
    expect(folha.dias.map((d) => [d.ajRefeicao, d.ajViatura])).toEqual([[15, 25], [15, 25], [15, 25], [15, 0]]);
  });

  it("códigos todos diferentes, de 6 letras que não se confundem", () => {
    const cods = producoesExemplo().flatMap((p) => p.departamentos.flatMap((d) => d.lugares.map((l) => l.codigo!)));
    expect(new Set(cods).size).toBe(cods.length);
    for (const c of cods) expect(c).toMatch(new RegExp(`^[${CODIGO_ALFABETO}]{6}$`));
    expect(cods).toContain(CODIGO_DEMO);
  });

  it("os NIF e os IBAN são inventados, mas passam na verificação da Ana", () => {
    expect(nifValido(PESSOAS.ana.nif)).toBe(true);
    for (const p of Object.values(PESSOAS)) {
      expect(ibanValido(p.iban)).toBe(true);
      expect(p.iban).toMatch(/^PT500000/); // o banco 0000 não existe
    }
  });

  it("a folha aprovada da Ana é a mesma que está na produção", () => {
    const ps = producoesExemplo();
    const folha = folhasExemplo(ps)[FOLHA_DEMO_FATURAR];
    const l = ps.find((p) => p.id === "banco-horizonte")!.departamentos[0].lugares[0];
    expect(l.folhaId).toBe(FOLHA_DEMO_FATURAR);
    expect(folha.dias).toEqual(l.envios[0].folha.dias);
    expect(folha.projeto.filme).toBe("Banco Horizonte — Verão");
  });
});
