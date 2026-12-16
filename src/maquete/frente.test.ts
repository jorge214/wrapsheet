// src/maquete/frente.test.ts
//
// Folha da frente da maquete "WrapSheet Produção". Os valores esperados foram
// calculados À MÃO, com as condições da tabela de exemplo (tabelaExemplo):
//   H_dia 11 h · HE A a partir da 12.ª hora (limiar_A 11) · HE B a partir da
//   19.ª hora (limiar_B 18) · HR quando o descanso entre dois dias seguidos
//   fica abaixo de 10 h (limiar_HR 10) · HE A ×1,5 · HE B ×2 · HR ×3 da hora
//   base (salário ÷ 11 h) · Valor final = bruto − IRS + IVA.
// Regra do CLAUDE.md: se um destes falhar, o errado é o código.
import { describe, expect, it } from "vitest";

import { calcProject } from "../calc/project";
import { round2 } from "../calc/engine";
import { novoDia } from "../storage/novoDia";
import {
  CODIGO_ALFABETO,
  criarDadosIniciais,
  demoMudarUmaHora,
  encontrarPorCodigo,
  folhaDemoTecnico,
  montarFolha,
  PERFIS_DEMO,
  periodosDaProducao,
  PESSOAS,
  ultimoEnvio,
  type FolhaMaquete,
  type Producao,
} from "./dados";
import {
  aprovar,
  criarProducao,
  devolver,
  enviarFolha,
  getProducoes,
  reabrir,
  reporMaquete,
} from "./estado";
import { frenteDaProducao, frenteDoDepartamento, linhaDaFrente, resumoProducao } from "./frente";

const PROD = { nome: "Teste", produtora: "Produtora Teste", nif: "500 000 000", inicio: "2026-11-23", fim: "2026-11-27" };

function folha(
  dias: { data: string; inicio: string; fim: string; meio?: boolean; ref?: number; viat?: number }[],
  o: { salarioDia: number; irs: number; iva: number }
): FolhaMaquete {
  return montarFolha(
    PROD,
    "Imagem",
    PESSOAS.ana,
    dias.map((d) => ({
      ...novoDia(d.data, { descricao: "Filmagem", inicio: d.inicio, fim: d.fim }),
      meioDia: !!d.meio,
      ajRefeicao: d.ref ?? 0,
      ajViatura: d.viat ?? 0,
    })),
    o
  );
}

describe("linhaDaFrente — valores calculados à mão", () => {
  it("(a) 2 dias de 10 h, 14 h de descanso, refeição e viatura", () => {
    // 08:00–18:00 = 10 h: abaixo das 11 h do limiar A → sem HE A nem HE B.
    // Descanso 18:00 → 08:00 do dia seguinte = 14 h ≥ 10 h → sem HR.
    // Valor = 2 × 250 = 500 · Refeição = 15 + 15 = 30 · Viatura = 25 (só dia 1)
    // Bruto = 500 + 30 + 25 = 555
    // IRS 25 % de 555 = 138,75 · IVA 23 % de 555 = 127,65
    // Valor final = 555 − 138,75 + 127,65 = 543,90
    const f = folha(
      [
        { data: "2026-11-23", inicio: "08:00", fim: "18:00", ref: 15, viat: 25 },
        { data: "2026-11-24", inicio: "08:00", fim: "18:00", ref: 15 },
      ],
      { salarioDia: 250, irs: 25, iva: 23 }
    );
    expect(linhaDaFrente(f)).toEqual({
      salarioDia: 250,
      dias: 2,
      valor: 500,
      refeicao: 30,
      viatura: 25,
      material: 0,
      telefone: 0,
      heA: 0,
      heB: 0,
      hr: 0,
      irsPct: 25,
      ivaPct: 23,
      bruto: 555,
      irs: 138.75,
      iva: 127.65,
      valorFinal: 543.9,
    });
  });

  it("(b) meio dia conta 0,5 e paga metade do salário", () => {
    // Dia 23: 08:00–18:00 (dia inteiro, 300). Dia 24: meio dia 08:00–13:00
    // → 300 × 0,5 = 150. Sem horas extra (10 h e 5 h); descanso 14 h → sem HR.
    // Dias = 1 + 0,5 = 1,5 · Valor = 450 · Bruto = 450
    // IRS 25 % = 112,50 · IVA 23 % = 103,50 · Final = 450 − 112,50 + 103,50 = 441,00
    const v = linhaDaFrente(
      folha(
        [
          { data: "2026-11-23", inicio: "08:00", fim: "18:00" },
          { data: "2026-11-24", inicio: "08:00", fim: "13:00", meio: true },
        ],
        { salarioDia: 300, irs: 25, iva: 23 }
      )
    );
    expect(v.dias).toBe(1.5);
    expect(v.valor).toBe(450);
    expect(v.bruto).toBe(450);
    expect(v.irs).toBe(112.5);
    expect(v.iva).toBe(103.5);
    expect(v.valorFinal).toBe(441);
  });

  it("HE A, HE B e HR nas colunas certas", () => {
    // Salário 250 → hora base 250/11 = 22,7272… · HE A 34,0909…/h ·
    // HE B 45,4545…/h · HR 68,1818…/h
    // Dia 23, 08:00–21:00 = 13 h → HE A = 13 − 11 = 2 h → 2 × 34,0909 = 68,18
    // Descanso 21:00 → 06:00 = 9 h < 10 h → HR 1 h (no dia 23) = 68,18
    // Dia 24, 06:00–01:00 = 19 h → HE A das 11 h às 18 h = 7 h → 238,64;
    //   HE B da 19.ª hora = 1 h → 45,45
    // Valor 500 · HE A 68,18 + 238,64 = 306,82 · HE B 45,45 · HR 68,18
    // Bruto = 500 + 306,82 + 45,45 + 68,18 = 920,45
    // IRS 23 % = 211,7035 → 211,70 · IVA 0 · Final = 920,45 − 211,70 = 708,75
    const v = linhaDaFrente(
      folha(
        [
          { data: "2026-11-23", inicio: "08:00", fim: "21:00" },
          { data: "2026-11-24", inicio: "06:00", fim: "01:00" },
        ],
        { salarioDia: 250, irs: 23, iva: 0 }
      )
    );
    expect(v.heA).toBe(306.82);
    expect(v.heB).toBe(45.45);
    expect(v.hr).toBe(68.18);
    expect(v.bruto).toBe(920.45);
    expect(v.irs).toBe(211.7);
    expect(v.iva).toBe(0);
    expect(v.valorFinal).toBe(708.75);
  });
});

/** Todas as folhas enviadas (todas as versões) das produções de exemplo. */
const enviadas = (ps: Producao[]) =>
  ps.flatMap((p) => p.departamentos.flatMap((d) => d.lugares.flatMap((l) => l.envios.map((e) => e.folha))));

describe("folhas de exemplo", () => {
  const ps = criarDadosIniciais();

  it("(c) as colunas somam o Valor bruto e o Valor final é o do motor", () => {
    const fs = enviadas(ps);
    expect(fs.length).toBeGreaterThan(0);
    for (const f of fs) {
      const v = linhaDaFrente(f);
      const pc = calcProject(f);
      expect(round2(v.valor + v.refeicao + v.viatura + v.material + v.telefone + v.heA + v.heB + v.hr)).toBe(pc.totais.ValorBruto);
      expect(v.valorFinal).toBe(pc.totais.ValorFinal);
    }
  });

  it("há HE A, HE B e HR nalguma folha (a maquete mostra as três colunas a trabalhar)", () => {
    const vs = enviadas(ps).map((f) => linhaDaFrente(f));
    expect(vs.some((v) => v.heA > 0)).toBe(true);
    expect(vs.some((v) => v.heB > 0)).toBe(true);
    expect(vs.some((v) => v.hr > 0)).toBe(true);
    expect(vs.some((v) => v.ivaPct === 0)).toBe(true);
  });

  // O estado "Paga" acabou (pai do Jorge, 15/12/2026; OK do Jorge a 16/12): a
  // folha que estava paga passou a aprovada, 2 + 1 = 3.
  it("estados da Doce Lua: 2 convidados, 1 aceite, 2 enviadas, 3 aprovadas, 1 devolvida", () => {
    const r = resumoProducao(ps[0]);
    expect(r.porEstado).toEqual({ convidado: 2, aceite: 1, enviada: 2, aprovada: 3, devolvida: 1 });
    expect(r.lugares).toBe(9);
    expect(r.enviadas).toBe(6);
    expect(r.emFalta).toBe(3);
  });

  it("códigos de convite únicos, 6 caracteres do alfabeto sem ambíguos", () => {
    const cods = ps.flatMap((p) => p.departamentos.flatMap((d) => d.lugares.map((l) => l.codigo)));
    expect(new Set(cods).size).toBe(cods.length);
    for (const c of cods) {
      expect(c).toHaveLength(6);
      for (const ch of c) expect(CODIGO_ALFABETO).toContain(ch);
    }
    expect(CODIGO_ALFABETO).not.toMatch(/[ILO01]/);
  });

  it("encontra o lugar pelo código, escrito de qualquer maneira", () => {
    expect(encontrarPorCodigo(ps, " k7q 2ma ")?.lugar.id).toBe("dl-img-1");
    expect(encontrarPorCodigo(ps, "ZZZZZZ")).toBeUndefined();
  });

  it("a semana da Doce Lua", () => {
    expect(periodosDaProducao(ps[0])).toEqual([{ de: "2026-11-23", ate: "2026-11-27", rotulo: "Semana de 23 a 27 nov." }]);
  });

  it("a demonstração do técnico muda uma hora e diz o quê", () => {
    const f = folhaDemoTecnico(ps[0], "Imagem", PERFIS_DEMO[0]);
    expect(f.projeto.filme).toBe("Doce Lua — Natal");
    const { folha: f2, resumo } = demoMudarUmaHora(f);
    expect(f2.dias[2].fim).toBe("20:00");
    expect(resumo).toBe("Dia 25: a saída passou das 19:00 para as 20:00.");
  });
});

describe("(d) totais da folha da frente", () => {
  const p = criarDadosIniciais()[0];

  // As devolvidas saíram dos totais a pedido do Jorge (15/12/2026): antes contavam.
  it("os totais do departamento são a soma das linhas; lugares sem folha e folhas devolvidas não contam", () => {
    for (const dep of p.departamentos) {
      const fr = frenteDoDepartamento(p, dep.id)!;
      expect(fr.linhas).toHaveLength(dep.lugares.length);
      const com = fr.linhas.filter((l) => l.valores);
      const contam = com.filter((l) => l.estado !== "devolvida");
      for (const l of fr.linhas) {
        const lugar = dep.lugares.find((x) => x.id === l.lugarId)!;
        expect(l.valores === null).toBe(!ultimoEnvio(lugar));
      }
      for (const k of ["dias", "valor", "refeicao", "viatura", "material", "telefone", "heA", "heB", "hr", "bruto", "valorFinal"] as const) {
        expect(fr.totais[k]).toBe(round2(contam.reduce((s, l) => s + l.valores![k], 0)));
      }
      expect(fr.totais.contadas).toBe(contam.length);
      expect(fr.totais.comFolha).toBe(com.length);
    }
  });

  it("a produção inteira = soma dos departamentos; total a pagar = soma dos valores finais", () => {
    const fp = frenteDaProducao(p);
    expect(fp.blocos).toHaveLength(3);
    expect(fp.totais.valorFinal).toBe(round2(fp.blocos.reduce((s, b) => s + b.totais.valorFinal, 0)));
    expect(fp.totais.lugares).toBe(9);
    expect(resumoProducao(p).totalAPagar).toBe(fp.totais.valorFinal);
  });

  it("o Miguel aparece com a v2 (a última enviada)", () => {
    const img = frenteDoDepartamento(p, "doce-lua-imagem")!;
    const miguel = img.linhas.find((l) => l.lugarId === "dl-img-2")!;
    expect(miguel.versao).toBe(2);
    const v2 = p.departamentos[0].lugares[1].envios[1].folha;
    expect(miguel.valores).toEqual(linhaDaFrente(v2));
  });

  it("uma produção só com convites tem tudo a zero", () => {
    const c = criarDadosIniciais()[2];
    const fp = frenteDaProducao(c);
    expect(fp.totais.valorFinal).toBe(0);
    expect(fp.totais.comFolha).toBe(0);
    expect(fp.blocos.flatMap((b) => b.linhas).every((l) => l.valores === null)).toBe(true);
  });
});

describe("estado em memória", () => {
  it("enviar cria versões novas; devolver e reabrir mudam o estado", () => {
    reporMaquete();
    const f = folhaDemoTecnico(getProducoes()[0], "Imagem", PERFIS_DEMO[0]);
    expect(enviarFolha("doce-lua", "dl-img-1", f)?.versao).toBe(1);
    expect(enviarFolha("doce-lua", "dl-img-1", f, "mudou")?.versao).toBe(2);
    devolver("doce-lua", "dl-img-1", "Falta a viatura.");
    let l = getProducoes()[0].departamentos[0].lugares[0];
    expect(l.estado).toBe("devolvida");
    expect(l.notaDevolucao).toBe("Falta a viatura.");
    enviarFolha("doce-lua", "dl-img-1", f);
    l = getProducoes()[0].departamentos[0].lugares[0];
    expect(l.estado).toBe("enviada");
    expect(l.envios).toHaveLength(3);
    expect(l.notaDevolucao).toBeUndefined();
    aprovar("doce-lua", "dl-img-1");
    reabrir("doce-lua", "dl-img-1");
    expect(getProducoes()[0].departamentos[0].lugares[0].estado).toBe("enviada");
    reporMaquete();
    expect(getProducoes()[0].departamentos[0].lugares[0].envios).toHaveLength(0);
  });

  it("criar uma produção dá um convite por lugar, com códigos novos", () => {
    reporMaquete();
    const p = criarProducao({
      nome: "Anúncio Novo", produtora: "X", nif: "1", inicio: "2026-12-01", fim: "2026-12-02",
      departamentos: [{ nome: "Imagem", lugares: 3 }, { nome: "Som", lugares: [{ nome: "Rui", funcao: "Perchista" }] }],
    });
    expect(getProducoes()[0].id).toBe(p.id);
    const cods = getProducoes().flatMap((x) => x.departamentos.flatMap((d) => d.lugares.map((l) => l.codigo)));
    expect(new Set(cods).size).toBe(cods.length);
    expect(p.departamentos.map((d) => d.lugares.length)).toEqual([3, 1]);
    expect(p.departamentos[1].lugares[0].estado).toBe("convidado");
    reporMaquete();
  });
});
