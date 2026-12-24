// src/maquete/memoria.test.ts
//
// A base de dados da maquete faz o mesmo que a verdadeira (os testes dela estão
// em supabase/tests/producao.sql): o ciclo inteiro de uma folha, visto dos dois
// lados, e as recusas com os mesmos códigos.
import { beforeEach, describe, expect, it } from "vitest";

import { linkConvite } from "../producao/codigos";
import { hojeIso, somarDias } from "../producao/datas";
import { podeApagarProducao } from "../producao/estados";
import { fichaCompleta, fichaDoPerfil } from "../producao/ficha";
import { folhaParaEnvio, porEnviar } from "../producao/folhaEnvio";
import { frenteDaProducao, totaisDoEnvio } from "../producao/frente";
import { lugaresEmFalta, mensagemLembrete } from "../producao/lembrete";
import { REGRAS_PADRAO, acordoDaTabela } from "../producao/regras";
import { ErroProducao, type CodigoErro, type FicheiroLocal, type NovoEnvio } from "../producao/repo";
import type { Ligacao, Lugar, Producao } from "../producao/tipos";
import { CODIGO_DEMO, FOLHA_DEMO_FATURAR } from "./exemplos";
import { localMemoria } from "./localMemoria";
import { repoMemoria as repo, reporMaquete } from "./memoria";

const ANA = "dl-img-1";    // convidada
const MIGUEL = "dl-img-2"; // enviada, v2
const RITA = "dl-img-3";   // aprovada, v1
const TIAGO = "dl-arte-2"; // devolvida, v1

const ver = async (id = "doce-lua"): Promise<Producao> => (await repo.ver(id))!;
const lugar = async (id: string, p = "doce-lua"): Promise<Lugar> => (await ver(p)).departamentos.flatMap((d) => d.lugares).find((l) => l.id === id)!;
const recusa = async (f: Promise<unknown>): Promise<CodigoErro | "aceitou"> =>
  f.then(() => "aceitou" as const, (e) => { if (e instanceof ErroProducao) return e.codigo; throw e; });
const ficheiro = (mime = "image/jpeg"): FicheiroLocal => ({ nome: "x", mime, tamanho: 10, uri: "blob:x", corpo: async () => new ArrayBuffer(10) });

/** A Ana aceita o convite e fica com a folha criada. */
async function anaAceita(codigo = CODIGO_DEMO, perfilId = "ana-assistente"): Promise<Ligacao> {
  const c = await repo.aceitar(codigo, localMemoria.novoIdFolha());
  if (c.estado !== "meu") throw new Error(c.estado);
  await localMemoria.criarFolha(c.ligacao, { perfilId });
  return c.ligacao;
}

/** O que o ecrã de enviar monta, a partir da folha que está no "aparelho". */
async function envioDaAna(l: Ligacao): Promise<NovoEnvio> {
  const p = (await localMemoria.folha(l.folhaId))!;
  const ficha = fichaCompleta(fichaDoPerfil(await localMemoria.perfilDaFolha(p), p.fiscal.IVA_percent))!;
  const o = await localMemoria.opcoesDaFolha(p);
  const folha = folhaParaEnvio(p, l.producao, ficha, { departamento: l.departamento, ...o });
  return { versaoAnterior: l.versoes.length, folha, ficha, totais: totaisDoEnvio({ folha, ficha, despesas: l.despesas }) };
}

beforeEach(() => reporMaquete());

describe("o ciclo de uma folha, do convite ao pagamento", () => {
  it("aceitar, enviar, devolver, corrigir, aprovar, recibo, pagar", async () => {
    // Convite
    expect(await repo.convite(CODIGO_DEMO)).toMatchObject({ estado: "livre", departamento: "Imagem", producao: { nome: "Doce Lua — Natal", regras: REGRAS_PADRAO } });
    let l = await anaAceita();
    expect((await lugar(ANA)).estado).toBe("aceite");
    expect(await repo.convite(CODIGO_DEMO)).toMatchObject({ estado: "meu" });
    const folha = (await localMemoria.folha(l.folhaId))!;
    expect(folha.projeto).toMatchObject({ filme: "Doce Lua — Natal", produtora: "Maré Alta Filmes", nifProdutora: "500 000 000" });
    expect(folha.perfil).toMatchObject({ departamento: "Imagem", funcao: "1.ª Assistente de Câmara" });

    // Envio. 300/dia: 3 dias 900 + refeição 45 + viatura 25 + HE A 1 h (dia 24,
    // 12 h) × 40,91 = 1010,91
    l = await repo.enviar(ANA, await envioDaAna(l));
    expect(l.versoes.map((v) => [v.versao, v.totais.base])).toEqual([[1, 1010.91]]);
    expect(porEnviar(folha, l)).toBe(false);
    expect(frenteDaProducao(await ver()).totais.base).toBe(7491.82); // 6480,91 + 1010,91

    // Devolvida: sai dos totais
    expect(await recusa(repo.decidir(ANA, "devolver", 1, { nota: "  " }))).toBe("falta_nota");
    await repo.decidir(ANA, "devolver", 1, { nota: "Falta a hora extra de dia 25." });
    expect(frenteDaProducao(await ver()).totais.base).toBe(6480.91);
    l = (await repo.minhas()).ligacoes.find((x) => x.lugarId === ANA)!;
    expect(l).toMatchObject({ estado: "devolvida", nota: "Falta a hora extra de dia 25." });

    // Corrigida: dia 25 até às 20:00 → mais 1 h de HE A (40,91) = 1051,82
    folha.dias[2].fim = "20:00";
    await localMemoria.gravarFolha(folha);
    expect(porEnviar(folha, l)).toBe(true);
    l = await repo.enviar(ANA, { ...(await envioDaAna(l)), mensagem: " Corrigido. " });
    expect(l).toMatchObject({ estado: "enviada", nota: null });
    expect(l.versoes.map((v) => [v.versao, v.totais.base, v.mensagem])).toEqual([[1, 1010.91, null], [2, 1051.82, "Corrigido."]]);

    // Aprovada: o técnico já não envia
    expect(await recusa(repo.decidir(ANA, "aprovar", 1))).toBe("versao_diferente");
    await repo.decidir(ANA, "aprovar", 2);
    expect(await lugar(ANA)).toMatchObject({ estado: "aprovada", aprovadaVersao: 2 });
    expect(await recusa(repo.enviar(ANA, await envioDaAna(l)))).toBe("estado_diferente");

    // Recibo: 1051,82 + 241,92 − 241,92
    const pdf = await repo.subirDocumento(ANA, "recibo", ficheiro("application/pdf"));
    l = await repo.gravarRecibo(ANA, { documentoId: pdf.id, numero: " FR 2026/12 ", base: 1051.82, iva: 241.92, retencao: 241.92 });
    expect(l.recibo).toMatchObject({ versao: 2, numero: "FR 2026/12", total: 1051.82 });

    // Paga, e de volta
    await repo.decidir(ANA, "pagar", 2, { data: hojeIso(), ref: "Transf. 9" });
    expect((await repo.minhas()).ligacoes.find((x) => x.lugarId === ANA)).toMatchObject({ estado: "paga", pagaEm: hojeIso(), pagaRef: "Transf. 9" });
    expect(await recusa(repo.decidir(ANA, "reabrir", 2))).toBe("estado_diferente");
    await repo.decidir(ANA, "anular_pagamento", 2);
    expect(await lugar(ANA)).toMatchObject({ estado: "aprovada", pagaEm: null, pagaRef: null });
    await repo.decidir(ANA, "reabrir", 2);
    expect(await lugar(ANA)).toMatchObject({ estado: "enviada", aprovadaVersao: null });
  });

  it("a folha segue o acordo da produção, sem tocar no salário", async () => {
    // Telecom Atlântico: HE A da 11.ª hora, HE B da 17.ª, 11 h de descanso
    const l = await anaAceita("EJRWDC", "ana-steadicam");
    const f = (await localMemoria.folha(l.folhaId))!;
    expect(acordoDaTabela(f.tabela as any)).toEqual({ heA: 11, heB: 17, descanso: 11 });
    expect(f.tabela.salarioDia).toBe(380);
    // 380/dia: 1140 + 45 + 25. Horas extra a contar das 10 h: dia 15 (12 h) 2 h,
    // dia 16 (11 h) 1 h, a 380 ÷ 11 × 1,5 = 51,8182 → 103,64 + 51,82 = 155,46
    const { totais } = await envioDaAna(l);
    expect(totais.base).toBe(1365.46);
  });

  it("os valores que a produtora vê são os do envio: mexer na folha não lhe chega", async () => {
    const l = await anaAceita();
    await repo.enviar(ANA, await envioDaAna(l));
    const f = (await localMemoria.folha(l.folhaId))!;
    f.dias[0].fim = "23:00";
    await localMemoria.gravarFolha(f);
    expect((await lugar(ANA)).envio!.folha.dias[0].fim).toBe("18:00");
  });
});

describe("o que cada lado vê", () => {
  it("a produtora não recebe contactos nem a ligação à conta; a cópia inteira pede-se à parte", async () => {
    const l = await lugar(MIGUEL);
    expect(Object.keys(l.envio!.folha.perfil).sort()).toEqual(["departamento", "funcao", "nome"]);
    expect(JSON.stringify(await ver("banco-horizonte"))).not.toContain(FOLHA_DEMO_FATURAR);
    const inteiro = await repo.envio(MIGUEL);
    expect(inteiro.versao).toBe(2);
    expect(inteiro.folha.perfil.email).toBe("miguel.faria@exemplo.pt");
  });

  it("o técnico só vê os lugares dele, e nada de orçamentos", async () => {
    const { ligacoes } = await repo.minhas();
    expect(ligacoes.map((x) => x.lugarId)).toEqual(["bh-img-1"]);
    expect(JSON.stringify(ligacoes)).not.toMatch(/orcamento|Miguel|Rita/);
    expect(await recusa(repo.subirDocumento(MIGUEL, "despesa", ficheiro()))).toBe("nao_encontrada");
  });

  it("o que se recebe é uma cópia: estragá-la não estraga os dados", async () => {
    const p = await ver();
    p.departamentos[0].lugares[1].envio!.folha.dias.length = 0;
    expect((await lugar(MIGUEL)).envio!.folha.dias).toHaveLength(4);
  });
});

describe("convites", () => {
  it("trocar a pessoa: código novo, o antigo deixa de funcionar", async () => {
    const l = await anaAceita();
    const novo = await repo.renovarConvite(ANA, { nome: " Rui Melo ", funcao: "2.º Assistente" });
    expect(novo.lugarId).toBe(ANA);
    expect(novo.codigo).not.toBe(CODIGO_DEMO);
    expect(await lugar(ANA)).toMatchObject({ nome: "Rui Melo", funcao: "2.º Assistente", estado: "convidado", codigo: novo.codigo });
    expect(await repo.convite(CODIGO_DEMO)).toEqual({ estado: "anulado" });
    // A folha da Ana fica com ela, e a app diz-lhe que já não está ligada
    expect((await repo.minhas()).canceladas).toMatchObject([{ folhaId: l.folhaId, producao: "Doce Lua — Natal" }]);
    const m = mensagemLembrete(await ver(), linkConvite);
    expect(m).toContain(linkConvite(novo.codigo));
    expect(m).not.toContain(CODIGO_DEMO);
  });

  it("cancelar deixa o lugar livre, sem nome, e conta como em falta", async () => {
    await repo.renovarConvite("dl-som-2");
    expect(await lugar("dl-som-2")).toMatchObject({ nome: null, funcao: null, estado: "convidado" });
    // O Tiago tem a folha devolvida: desde 23/12/2026 também conta como em falta
    expect(lugaresEmFalta(await ver()).map((x) => x.lugar.id)).toEqual([ANA, TIAGO, "dl-arte-3", "dl-som-2"]);
  });

  it("com folha enviada, a folha e o valor ficam; a pessoa nova entra a seguir", async () => {
    const antes = frenteDaProducao(await ver()).totais.base;
    const { lugarId } = await repo.renovarConvite(MIGUEL, { nome: "Rui Melo" });
    const p = await ver();
    expect(p.departamentos[0].lugares.map((l) => l.id)).toEqual([ANA, MIGUEL, lugarId, RITA, "dl-img-4"]);
    expect(await lugar(MIGUEL)).toMatchObject({ conviteFechado: true, codigo: null, estado: "enviada" });
    expect(frenteDaProducao(p).totais.base).toBe(antes);
    expect(await recusa(repo.renovarConvite(MIGUEL))).toBe("convite_fechado");
    // Sem quem corrija, devolver não serve de nada; aprovar sim
    expect(await recusa(repo.decidir(MIGUEL, "devolver", 2, { nota: "x" }))).toBe("convite_fechado");
    await repo.decidir(MIGUEL, "aprovar", 2);
  });

  it("códigos que não servem", async () => {
    expect(await repo.convite("ZZZZZZ")).toEqual({ estado: "desconhecido" });
    expect(await repo.convite("PXHRWB")).toEqual({ estado: "usado" }); // o do Miguel
    expect(await repo.convite("VTRYCE")).toEqual({ estado: "usado" });
    await repo.fechar("doce-lua");
    expect(await repo.convite(CODIGO_DEMO)).toEqual({ estado: "fechada" });
  });

  it("aceitar por engano: sai-se, e o mesmo código volta a funcionar", async () => {
    await anaAceita();
    await repo.desistir(ANA);
    expect((await lugar(ANA)).estado).toBe("convidado");
    expect(await repo.convite(CODIGO_DEMO)).toMatchObject({ estado: "livre" });
    expect((await repo.minhas()).canceladas).toEqual([]);
  });

  it("diz a quem se destina, e a produtora vê se aceitou outra pessoa", async () => {
    expect(await repo.convite(CODIGO_DEMO)).toMatchObject({ estado: "livre", nome: "Ana Ribeiro" });
    await repo.aceitar(CODIGO_DEMO, "f", " Rui  Pinto ");
    expect(await lugar(ANA)).toMatchObject({ estado: "aceite", nome: "Ana Ribeiro", aceitePor: "Rui Pinto" });
    await repo.desistir(ANA);
    expect((await lugar(ANA)).aceitePor).toBeNull();
  });

  it("sem conta o convite abre, mas não se aceita", async () => {
    const { S } = await import("./memoria");
    S.comConta = false;
    const aberto = await repo.convite(CODIGO_DEMO);
    expect(aberto).toMatchObject({ estado: "livre" });
    expect(aberto).not.toHaveProperty("nome"); // sem sessão não sai o nome de ninguém
    expect(await recusa(repo.aceitar(CODIGO_DEMO, "f"))).toBe("sem_sessao");
    await localMemoria.entrar("/convite", "criar_conta");
    expect(await localMemoria.perfis()).toEqual([]);
    const c = await repo.aceitar(CODIGO_DEMO, "f");
    if (c.estado !== "meu") throw new Error(c.estado);
    const folha = await localMemoria.criarFolha(c.ligacao, { novoPerfil: { nome: "Ana Ribeiro", funcao: "Assistente" } });
    // Sem salário escrito fica a zero: a app não sugere nenhum
    expect(folha.tabela.salarioDia).toBe(0);
    expect(await localMemoria.perfis()).toHaveLength(1);
  });
});

describe("despesas", () => {
  it("guardam-se com o documento, seguem no envio, e os totais têm de ser os delas", async () => {
    let l = await anaAceita();
    const foto = await repo.subirDocumento(ANA, "despesa", ficheiro());
    expect(await recusa(repo.gravarDespesa(ANA, { tipo: "faturada", descricao: "Fita", data: "2026-11-24", valor: 12, documentoId: "outro" }))).toBe("documento_em_falta");
    await repo.gravarDespesa(ANA, { tipo: "faturada", descricao: " Fita ", data: "2026-11-24", valor: 12.5, documentoId: foto.id });
    const semDespesa = await envioDaAna(l);
    expect(await recusa(repo.enviar(ANA, semDespesa))).toBe("despesas_diferentes");
    l = (await repo.minhas()).ligacoes.find((x) => x.lugarId === ANA)!;
    expect(l.despesas).toMatchObject([{ descricao: "Fita", valor: 12.5, tipo: "faturada" }]);
    await repo.enviar(ANA, await envioDaAna(l));
    expect((await lugar(ANA)).envio!.totais).toMatchObject({ honorarios: 1010.91, despesas: 12.5, base: 1023.41 });
    // Apagar a despesa depois de enviar não mexe no que já seguiu
    await repo.apagarDespesa(l.despesas[0].id);
    expect((await lugar(ANA)).envio!.despesas).toHaveLength(1);
    expect((await repo.minhas()).ligacoes.find((x) => x.lugarId === ANA)!.despesas).toEqual([]);
  });

  it("o recibo é sempre um PDF, e só depois de aprovada", async () => {
    await anaAceita();
    expect(await recusa(repo.subirDocumento(ANA, "recibo", ficheiro("application/pdf")))).toBe("estado_diferente");
    expect(await recusa(repo.subirDocumento("bh-img-1", "recibo", ficheiro()))).toBe("ficheiro_tipo");
    expect(await recusa(repo.subirDocumento("bh-img-1", "despesa", ficheiro()))).toBe("estado_diferente");
  });
});

describe("a produção", () => {
  it("criar: um convite por lugar, com códigos novos, e orçamento opcional", async () => {
    const id = await repo.criar({
      nome: " Spot ", produtora: "X", nif: "1", inicio: "2026-12-01", fim: "2026-12-02", regras: REGRAS_PADRAO,
      departamentos: [{ nome: "Imagem", orcamento: 1000.005, lugares: [{}, {}, {}] }, { nome: "Som", lugares: [{ nome: "Rui", funcao: "Perchista" }] }],
    });
    const p = await ver(id);
    expect(p).toMatchObject({ nome: "Spot", agencia: null, regras: REGRAS_PADRAO });
    expect(p.departamentos.map((d) => [d.nome, d.orcamento, d.lugares.length])).toEqual([["Imagem", 1000.01, 3], ["Som", null, 1]]);
    const cods = (await Promise.all((await repo.lista()).map((r) => ver(r.id)))).flatMap((x) => x.departamentos.flatMap((d) => d.lugares.map((l) => l.codigo)));
    expect(new Set(cods).size).toBe(cods.length);
    expect(await recusa(repo.criar({ ...p, agencia: "", cliente: "", logos: undefined, fim: "2026-11-30", departamentos: [] }))).toBe("dados_invalidos");
  });

  it("juntar e tirar lugares e departamentos não mexe no resto", async () => {
    const antes = await ver();
    const som = antes.departamentos[2];
    const novos = await repo.juntarLugares("doce-lua", { departamentoId: som.id }, [{ nome: "Rui Melo" }, {}]);
    let p = await ver();
    expect(p.departamentos[2].lugares.slice(0, 2)).toEqual(som.lugares);
    expect(p.departamentos[2].lugares.slice(2).map((l) => l.id)).toEqual(novos.map((n) => n.id));
    expect(frenteDaProducao(p).totais.base).toBe(6480.91);
    expect(await recusa(repo.juntarLugares("doce-lua", { nome: "imagem" }, [{}]))).toBe("departamento_repetido");
    await repo.juntarLugares("doce-lua", { nome: "Guarda-roupa" }, [{}]);
    p = await ver();
    const gr = p.departamentos[3];
    expect(await recusa(repo.tirarDepartamento(gr.id))).toBe("departamento_com_lugares");
    // Tirar o único lugar leva o departamento atrás (não tinha orçamento)
    await repo.tirarLugar(gr.lugares[0].id);
    expect((await ver()).departamentos.map((d) => d.nome)).toEqual(["Imagem", "Arte", "Som"]);
    expect(await recusa(repo.tirarLugar(MIGUEL))).toBe("lugar_ocupado");
  });

  it("com folhas enviadas, o nome, a produtora e o acordo já não mudam; o resto sim", async () => {
    expect(await recusa(repo.editar("doce-lua", { nome: "Outro nome" }))).toBe("ja_tem_folhas");
    expect(await recusa(repo.editar("doce-lua", { regras: { heA: 11, heB: 19, descanso: 10 } }))).toBe("ja_tem_folhas");
    await repo.editar("doce-lua", { cliente: " Chocolates Doce Lua ", fim: "2026-11-28" });
    expect(await ver()).toMatchObject({ cliente: "Chocolates Doce Lua", fim: "2026-11-28", nome: "Doce Lua — Natal" });
    await repo.editar("telecom-atlantico", { nome: "Telecom", regras: REGRAS_PADRAO });
    expect(await ver("telecom-atlantico")).toMatchObject({ nome: "Telecom", regras: REGRAS_PADRAO });
    expect(await recusa(repo.editarLugar(MIGUEL, { nome: "Outro" }))).toBe("ja_tem_folhas");
    await repo.editarLugar(ANA, { nome: "Ana R.", funcao: "" });
    expect(await lugar(ANA)).toMatchObject({ nome: "Ana R.", funcao: null, codigo: CODIGO_DEMO });
  });

  it("fechada não deixa mexer em nada; reabre-se", async () => {
    expect(await recusa(repo.decidir("ca-img-1", "anular_pagamento", 1))).toBe("fechada");
    expect(await recusa(repo.juntarLugares("cafe-aurora", { nome: "Arte" }, [{}]))).toBe("fechada");
    expect((await repo.envio("ca-img-1")).versao).toBe(1);
    await repo.reabrir("cafe-aurora");
    await repo.decidir("ca-img-1", "anular_pagamento", 1);
    expect((await lugar("ca-img-1", "cafe-aurora")).estado).toBe("aprovada");
  });

  it("arquivar: só fechada, não perde nada, e reabrir tira do arquivo", async () => {
    const naLista = async () => (await repo.lista()).find((p) => p.id === "cafe-aurora")!;
    expect(await recusa(repo.arquivar("doce-lua", true))).toBe("estado_diferente");
    const antes = await naLista();
    await repo.arquivar("cafe-aurora", true);
    const { arquivadaEm, ...resto } = await naLista();
    expect(arquivadaEm).toBeTruthy();
    expect(resto).toEqual(antes);
    await repo.arquivar("cafe-aurora", false);
    expect((await naLista()).arquivadaEm).toBeNull();
    await repo.arquivar("cafe-aurora", true);
    await repo.reabrir("cafe-aurora");
    expect((await naLista()).arquivadaEm).toBeNull();
  });

  it("só se apaga sem folhas enviadas, e os convites dela deixam de funcionar", async () => {
    expect(await recusa(repo.apagar("doce-lua"))).toBe("ja_tem_folhas");
    await repo.apagar("telecom-atlantico");
    expect(await repo.ver("telecom-atlantico")).toBeNull();
    expect(await repo.convite("EJRWDC")).toEqual({ estado: "anulado" });
  });

  it("com folhas, só se apaga fechada e sem aprovações, pagamentos nem recibos", async () => {
    // A Café Aurora está fechada, mas tem folhas pagas: arquiva-se
    expect(await recusa(repo.apagar("cafe-aurora"))).toBe("ja_tem_folhas");
    // A Doce Lua só com folhas enviadas ou devolvidas
    const p = await ver();
    for (const l of p.departamentos.flatMap((d) => d.lugares)) {
      if (l.estado === "paga") await repo.decidir(l.id, "anular_pagamento", l.envio!.versao);
      if (l.estado === "paga" || l.estado === "aprovada") await repo.decidir(l.id, "reabrir", l.envio!.versao, { nota: "engano" });
    }
    expect(await recusa(repo.apagar("doce-lua"))).toBe("ja_tem_folhas"); // ainda aberta
    await repo.fechar("doce-lua");
    const comRecibo = (await ver()).departamentos.some((d) => d.lugares.some((l) => l.recibo));
    expect(podeApagarProducao(await ver())).toBe(!comRecibo);
    if (comRecibo) expect(await recusa(repo.apagar("doce-lua"))).toBe("ja_tem_folhas");
    else {
      await repo.apagar("doce-lua");
      expect(await repo.ver("doce-lua")).toBeNull();
    }
  });

  it("pagar só com uma data que exista e não seja futura", async () => {
    expect(await recusa(repo.decidir(RITA, "pagar", 1))).toBe("data_invalida");
    expect(await recusa(repo.decidir(RITA, "pagar", 1, { data: somarDias(hojeIso(), 5) }))).toBe("data_invalida");
    expect(await recusa(repo.decidir(TIAGO, "aprovar", 1))).toBe("estado_diferente");
    await repo.decidir(TIAGO, "retirar_devolucao", 1);
    expect(await lugar(TIAGO)).toMatchObject({ estado: "enviada", nota: null });
  });
});
