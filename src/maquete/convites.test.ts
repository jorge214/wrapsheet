// src/maquete/convites.test.ts
//
// Maquete "WrapSheet Produção": custo da equipa, folhas por corrigir, lembrete
// e troca de convites. Valores calculados À MÃO (condições em tabelaExemplo:
// HE A depois das 11 h ×1,5 · HE B depois das 18 h ×2 · HR ×3 abaixo de 10 h
// de descanso · hora base = salário ÷ 11). IRS 23 % em todas as folhas.
import { beforeEach, describe, expect, it } from "vitest";

import { codigoAnulado, criarDadosIniciais, encontrarPorCodigo, PERFIS_DEMO, folhaDemoTecnico, type Producao } from "./dados";
import {
  aceitarConvite,
  cancelarConvite,
  devolver,
  enviarFolha,
  getProducoes,
  reporMaquete,
  trocarPessoa,
} from "./estado";
import { frenteDaProducao, frenteDoDepartamento, linhaDaFrente, resumoProducao } from "./frente";
import { frenteHtml } from "./frenteHtml";
import { linkWhatsApp, lugaresEmFalta, mensagemLembrete } from "./lembrete";

const doceLua = (): Producao => getProducoes().find((p) => p.id === "doce-lua")!;
const link = (c: string) => `https://exemplo/${c}`;

beforeEach(() => reporMaquete());

describe("custo da equipa (sem IVA)", () => {
  // Miguel 320/dia: 4 dias 1280 + refeição 60 + viatura 75 + HE A 3 h × 43,6364 (130,91) = 1545,91
  // Rita   230/dia: 690 + 45 + telefone 10 + HE A 3 h × 31,3636 (94,09) + HR 1 h (62,73)   =  901,82
  // João   250/dia: 750 + 45 + 50 + material 40 + HE A 7 h (238,64) + HE B 1 h (45,45) + HR 1 h (68,18) = 1237,27
  // Sofia  350/dia: 1750 + 75 + 50 + 60 + 15 + HE A 1 h (47,73)                            = 1997,73
  // Pedro  280/dia: 2,5 dias 700 + 30 + 20 + 10 + HE A 1 h (38,18)                         =  798,18
  // Custo = 1545,91 + 901,82 + 1237,27 + 1997,73 + 798,18 = 6480,91
  // IRS 23 % = 355,56 + 207,42 + 284,57 + 459,48 + 183,58 = 1490,61
  // IVA 23 % (o Pedro não tem) = 355,56 + 207,42 + 284,57 + 459,48 = 1307,03
  // A transferir = 6480,91 − 1490,61 + 1307,03 = 6297,33
  it("Doce Lua: custo, IRS, IVA e a transferir, sem a folha devolvida", () => {
    const t = resumoProducao(doceLua()).totais;
    expect(t.bruto).toBe(6480.91);
    expect(t.irs).toBe(1490.61);
    expect(t.iva).toBe(1307.03);
    expect(t.valorFinal).toBe(6297.33);
    expect(t.contadas).toBe(5);
  });

  it("a folha devolvida (Tiago) fica à parte: 3 × 220 + 30 + 25 + 1,5 h × 30 = 760", () => {
    const t = resumoProducao(doceLua()).totais;
    expect(t.porCorrigir.folhas).toBe(1);
    expect(t.porCorrigir.bruto).toBe(760);
    // Continua na lista do departamento, com os valores dela
    const arte = frenteDoDepartamento(doceLua(), "doce-lua-arte")!;
    expect(arte.linhas.find((l) => l.lugarId === "dl-arte-2")!.valores!.bruto).toBe(760);
    expect(arte.totais.bruto).toBe(1997.73); // só a Sofia
  });

  it("devolver tira dos totais; enviar outra vez volta a pôr", () => {
    const antes = resumoProducao(doceLua()).totais.bruto;
    const pedro = doceLua().departamentos[2].lugares[0];
    devolver("doce-lua", pedro.id, "Falta o material.");
    let t = resumoProducao(doceLua()).totais;
    expect(t.bruto).toBe(5682.73); // 6480,91 − 798,18
    expect(t.porCorrigir).toMatchObject({ folhas: 2, bruto: 1558.18 }); // 760 + 798,18
    enviarFolha("doce-lua", pedro.id, pedro.envios[0].folha);
    t = resumoProducao(doceLua()).totais;
    expect(t.bruto).toBe(antes);
  });

  it("todas as folhas de exemplo e os perfis do técnico usam IRS 23 %", () => {
    const folhas = criarDadosIniciais().flatMap((p) => p.departamentos.flatMap((d) => d.lugares.flatMap((l) => l.envios.map((e) => e.folha))));
    expect(new Set(folhas.map((f) => linhaDaFrente(f).irsPct))).toEqual(new Set([23]));
    expect(PERFIS_DEMO.every((p) => p.irs === 23)).toBe(true);
  });

  // O estado "Paga" acabou (pai do Jorge, 15/12/2026; OK do Jorge a 16/12): o
  // pagamento é com a contabilidade da produtora, a WrapSheet não diz se já foi.
  it("produção toda aprovada: sabe-se que sim, e nada fala em pago ou transferido", () => {
    const [a, b, c] = criarDadosIniciais();
    expect([a, b, c].map((p) => resumoProducao(p).tudoAprovado)).toEqual([false, true, false]);
    expect(frenteHtml(b)).toContain("A transferir aos técnicos");
    for (const p of [a, b, c]) expect(frenteHtml(p)).not.toMatch(/\bpag[ao]s?\b|transferido/i);
  });

  it("o PDF diz o custo sem IVA e o que está por corrigir", () => {
    const html = frenteHtml(doceLua());
    for (const s of ["Custo da equipa (sem IVA)", "A transferir aos técnicos", "IRS a reter", "Por corrigir"]) expect(html).toContain(s);
    expect(html).not.toContain("APTA");
  });
});

describe("lembrar quem falta", () => {
  it("leva a produção e o link de cada lugar em falta, e mais nenhum", () => {
    const p = doceLua();
    const txt = mensagemLembrete(p, link);
    expect(lugaresEmFalta(p).map((x) => x.lugar.id)).toEqual(["dl-img-1", "dl-arte-3", "dl-som-2"]);
    expect(txt).toContain("Doce Lua — Natal (23 a 27 nov. 2026)");
    expect(txt).toContain("Ainda faltam 3 folhas");
    expect(txt.match(/https:\/\/exemplo\/\w+/g)).toEqual([link("K7Q2MA"), link("Y6GA2P"), link("R2WE5J")]);
    expect(txt).toContain("Inês Carvalho, Assistente de Arte (falta enviar a folha)");
    expect(decodeURIComponent(linkWhatsApp(txt).split("?text=")[1])).toBe(txt);
  });

  it("produção com tudo enviado: não há mensagem", () => {
    expect(mensagemLembrete(getProducoes()[1], link)).toBe("");
  });
});

describe("trocar pessoa e cancelar convite", () => {
  it("trocar: código novo, o antigo deixa de abrir, e o lugar volta a convidado", () => {
    aceitarConvite("doce-lua", "dl-img-1");
    const novo = trocarPessoa("doce-lua", "dl-img-1", { nome: "Rui Melo", funcao: "2.º Assistente" })!;
    expect(novo).toMatchObject({ id: "dl-img-1", nome: "Rui Melo", funcao: "2.º Assistente", estado: "convidado" });
    expect(novo.codigo).not.toBe("K7Q2MA");
    expect(encontrarPorCodigo(getProducoes(), "K7Q2MA")).toBeUndefined();
    expect(codigoAnulado(getProducoes(), "k7q 2ma")).toBe(true);
    expect(encontrarPorCodigo(getProducoes(), novo.codigo)?.lugar.id).toBe("dl-img-1");
    expect(mensagemLembrete(doceLua(), link)).toContain(link(novo.codigo));
    expect(mensagemLembrete(doceLua(), link)).not.toContain("K7Q2MA");
  });

  it("cancelar: o lugar fica livre, sem nome, com a mesma função e código novo", () => {
    const novo = cancelarConvite("doce-lua", "dl-som-2")!;
    expect(novo).toMatchObject({ id: "dl-som-2", nome: undefined, funcao: "Perchista", estado: "convidado" });
    expect(encontrarPorCodigo(getProducoes(), "R2WE5J")).toBeUndefined();
    expect(resumoProducao(doceLua()).lugares).toBe(9);
  });

  it("com folha enviada, a folha e o valor dela ficam na produção", () => {
    const antes = frenteDaProducao(doceLua()).totais.bruto;
    const novo = trocarPessoa("doce-lua", "dl-img-2", { nome: "Rui Melo" })!;
    const img = doceLua().departamentos[0].lugares;
    expect(img.map((l) => l.id)).toEqual(["dl-img-1", "dl-img-2", novo.id, "dl-img-3", "dl-img-4"]);
    expect(img[1]).toMatchObject({ conviteFechado: true, estado: "enviada" });
    expect(img[1].envios).toHaveLength(2);
    expect(frenteDaProducao(doceLua()).totais.bruto).toBe(antes);
    expect(encontrarPorCodigo(getProducoes(), "P4XH8R")).toBeUndefined();
    // Um convite já fechado não se troca outra vez
    expect(trocarPessoa("doce-lua", "dl-img-2", {})).toBeUndefined();
  });

  it("trocar duas vezes anula os dois códigos; repor a maquete volta ao início", () => {
    const a = trocarPessoa("doce-lua", "dl-img-1", {})!;
    const b = trocarPessoa("doce-lua", "dl-img-1", {})!;
    expect(new Set(["K7Q2MA", a.codigo, b.codigo]).size).toBe(3);
    expect(codigoAnulado(getProducoes(), a.codigo)).toBe(true);
    enviarFolha("doce-lua", "dl-img-1", folhaDemoTecnico(doceLua(), "Imagem", PERFIS_DEMO[0]));
    expect(resumoProducao(doceLua()).enviadas).toBe(7);
    reporMaquete();
    expect(encontrarPorCodigo(getProducoes(), "K7Q2MA")?.lugar.id).toBe("dl-img-1");
    expect(codigoAnulado(getProducoes(), "K7Q2MA")).toBe(false);
  });
});
