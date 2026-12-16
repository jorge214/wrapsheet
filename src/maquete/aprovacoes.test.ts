// src/maquete/aprovacoes.test.ts
//
// Maquete "WrapSheet Produção": as notas do pai do Jorge de 15/12/2026.
//   - a folha só fecha com a aprovação do técnico E da produtora;
//   - reabrir precisa do acordo do outro lado e anula as duas aprovações;
//   - nomes, funções, agência, cliente e logótipos editam-se depois de criada;
//   - procurar produções; até três logótipos; a marca da app na folha da frente.
import { beforeEach, describe, expect, it } from "vitest";

import {
  criarDadosIniciais,
  encontrarLugar,
  encontrarPorCodigo,
  folhaDemoTecnico,
  logosDaProducao,
  PERFIS_DEMO,
  procurarProducoes,
  situacaoAprovacao,
  todosLugares,
  type Lugar,
  type Producao,
} from "./dados";
import {
  aceitarConvite,
  aprovar,
  aprovarTecnico,
  criarProducao,
  devolver,
  editarLugar,
  editarProducao,
  enviarFolha,
  fecharPedido,
  getProducoes,
  pedirReabrir,
  reabrir,
  recusarPedido,
  reporMaquete,
  retirarDevolucao,
  trocarPessoa,
} from "./estado";
import { resumoProducao } from "./frente";
import { frenteHtml } from "./frenteHtml";

const P = "doce-lua";
const ANA = "dl-img-1";    // convidada, sem folha
const MIGUEL = "dl-img-2"; // enviada (v2), por aprovar
const RITA = "dl-img-3";   // aprovada pelos dois
const doceLua = (): Producao => getProducoes().find((p) => p.id === P)!;
const lugar = (id: string): Lugar => encontrarLugar(doceLua(), id)!.lugar;
const folhaAna = () => folhaDemoTecnico(doceLua(), "Imagem", PERFIS_DEMO[0]);

beforeEach(() => reporMaquete());

describe("a folha só fecha com as duas aprovações", () => {
  it("enviar é a aprovação do técnico; sozinha não fecha", () => {
    aceitarConvite(P, ANA);
    const env = enviarFolha(P, ANA, folhaAna())!;
    expect(lugar(ANA)).toMatchObject({ estado: "enviada", tecnicoAprovou: env.enviadoEm });
    expect(lugar(ANA).produtoraAprovou).toBeUndefined();
    expect(situacaoAprovacao(lugar(ANA))).toBe("Aprovada pelo técnico; falta a produtora");
    aprovar(P, ANA);
    expect(lugar(ANA).estado).toBe("aprovada");
    expect(lugar(ANA).produtoraAprovou).toBeTruthy();
    expect(situacaoAprovacao(lugar(ANA))).toBe("Aprovada pelos dois");
  });

  it("uma versão nova é aprovada só pelo técnico: a da produtora tem de ser dada outra vez", () => {
    reabrir(P, RITA);
    aprovar(P, RITA);
    expect(lugar(RITA)).toMatchObject({ estado: "enviada", tecnicoAprovou: undefined });
    expect(lugar(RITA).produtoraAprovou).toBeTruthy();
    enviarFolha(P, RITA, lugar(RITA).envios[0].folha);
    expect(lugar(RITA).estado).toBe("enviada");
    expect(lugar(RITA).tecnicoAprovou).toBeTruthy();
    expect(lugar(RITA).produtoraAprovou).toBeUndefined();
  });

  it("depois de reabrir, fecha por qualquer ordem", () => {
    for (const ordem of [[aprovar, aprovarTecnico], [aprovarTecnico, aprovar]]) {
      reporMaquete();
      reabrir(P, RITA);
      expect(situacaoAprovacao(lugar(RITA))).toBe("Reaberta; faltam as duas aprovações");
      ordem[0](P, RITA);
      expect(lugar(RITA).estado).toBe("enviada");
      ordem[1](P, RITA);
      expect(lugar(RITA).estado).toBe("aprovada");
    }
  });

  it("uma folha fechada não recebe versões novas, nem se aprova o que não foi enviado", () => {
    expect(enviarFolha(P, RITA, lugar(RITA).envios[0].folha)).toBeUndefined();
    expect(lugar(RITA).envios).toHaveLength(1);
    expect(lugar(RITA).estado).toBe("aprovada");
    aprovar(P, ANA);
    aprovarTecnico(P, ANA);
    expect(lugar(ANA).estado).toBe("convidado");
  });

  it("devolver tira a aprovação da produtora; retirar a devolução não fecha a folha sozinha", () => {
    devolver(P, MIGUEL, "Falta a refeição.");
    expect(situacaoAprovacao(lugar(MIGUEL))).toBe("");
    aprovar(P, MIGUEL); // devolvida não se aprova
    expect(lugar(MIGUEL).estado).toBe("devolvida");
    retirarDevolucao(P, MIGUEL);
    expect(lugar(MIGUEL)).toMatchObject({ estado: "enviada", notaDevolucao: undefined, produtoraAprovou: undefined });
    expect(lugar(MIGUEL).tecnicoAprovou).toBeTruthy(); // não mudou nada do que ele aprovou
  });

  it("nos exemplos, aprovada quer dizer sempre as duas, e enviada só a do técnico", () => {
    for (const p of criarDadosIniciais())
      for (const { lugar: l } of todosLugares(p)) {
        expect(!!(l.tecnicoAprovou && l.produtoraAprovou)).toBe(l.estado === "aprovada");
        expect(!!l.tecnicoAprovou).toBe(l.envios.length > 0);
      }
  });
});

describe("reabrir é a dois", () => {
  it("o pedido não mexe na folha; o outro lado aceita e caem as duas aprovações", () => {
    const antes = resumoProducao(doceLua()).totais.bruto;
    pedirReabrir(P, RITA, "produtora", " Falta o material. ");
    expect(lugar(RITA).estado).toBe("aprovada");
    expect(lugar(RITA).pedidoReabrir).toMatchObject({ de: "produtora", motivo: "Falta o material." });
    reabrir(P, RITA);
    expect(lugar(RITA)).toMatchObject({ estado: "enviada", tecnicoAprovou: undefined, produtoraAprovou: undefined, pedidoReabrir: undefined });
    expect(resumoProducao(doceLua()).totais.bruto).toBe(antes); // reabrir não muda valores
  });

  it("o técnico também pode pedir; se não for aceite, continua fechada", () => {
    pedirReabrir(P, RITA, "tecnico", "Enganei-me no dia 24.");
    expect(situacaoAprovacao(lugar(RITA))).toBe("O técnico pediu para reabrir");
    pedirReabrir(P, RITA, "produtora", "Outro"); // um pedido de cada vez
    expect(lugar(RITA).pedidoReabrir?.de).toBe("tecnico");
    recusarPedido(P, RITA);
    expect(lugar(RITA)).toMatchObject({ estado: "aprovada", pedidoReabrir: undefined, pedidoRecusado: { de: "tecnico" } });
    pedirReabrir(P, RITA, "tecnico", "Outra vez."); // um pedido novo apaga a recusa
    expect(lugar(RITA).pedidoRecusado).toBeUndefined();
    fecharPedido(P, RITA); // desistir não é ser recusado
    expect(lugar(RITA)).toMatchObject({ estado: "aprovada", pedidoReabrir: undefined, pedidoRecusado: undefined });
  });

  it("só se pede numa folha fechada e com o convite ativo", () => {
    pedirReabrir(P, MIGUEL, "produtora", "x");
    expect(lugar(MIGUEL).pedidoReabrir).toBeUndefined();
    pedirReabrir(P, RITA, "tecnico", "x");
    trocarPessoa(P, RITA, { nome: "Rui Melo" });
    expect(lugar(RITA)).toMatchObject({ conviteFechado: true, estado: "aprovada", pedidoReabrir: undefined });
    pedirReabrir(P, RITA, "produtora", "x");
    expect(lugar(RITA).pedidoReabrir).toBeUndefined();
  });
});

describe("editar depois de criada", () => {
  it("nome e função de um lugar, com o mesmo convite", () => {
    editarLugar(P, ANA, { nome: "  Rui Melo ", funcao: "" });
    expect(lugar(ANA)).toMatchObject({ nome: "Rui Melo", funcao: undefined, codigo: "K7Q2MA", estado: "convidado" });
    expect(encontrarPorCodigo(getProducoes(), "K7Q2MA")?.lugar.nome).toBe("Rui Melo");
  });

  it("com folha enviada valem os da folha: já não se mudam", () => {
    const antes = lugar(MIGUEL);
    editarLugar(P, MIGUEL, { nome: "Outro", funcao: "Outra" });
    expect(lugar(MIGUEL)).toEqual(antes);
  });

  it("agência, cliente e logótipos; o resto da produção fica como estava", () => {
    const nova = criarProducao({ nome: "Spot", produtora: "X", nif: "1", inicio: "2026-12-01", fim: "2026-12-02", departamentos: [{ nome: "Iluminação", lugares: 1 }] });
    expect(logosDaProducao(nova)).toEqual([]);
    editarProducao(nova.id, { agencia: " Agência Bússola ", cliente: "Café Serra", logos: { cliente: "data:c", produtora: "data:p" } });
    const p = getProducoes().find((x) => x.id === nova.id)!;
    expect(p).toMatchObject({ nome: "Spot", nif: "1", agencia: "Agência Bússola", cliente: "Café Serra" });
    expect(logosDaProducao(p).map((l) => l.dono)).toEqual(["produtora", "cliente"]); // sempre pela mesma ordem
  });
});

describe("procurar produções", () => {
  const ps = criarDadosIniciais();
  const acha = (t: string) => procurarProducoes(ps, t).map((p) => p.id);
  it("por filme, agência, cliente, produtora ou mês, com ou sem acentos", () => {
    expect(acha("")).toHaveLength(3);
    expect(acha("bussola")).toEqual(["doce-lua", "telecom-atlantico"]);
    expect(acha("AGÊNCIA papagaio")).toEqual(["banco-horizonte"]);
    expect(acha("atlantico")).toEqual(["telecom-atlantico"]);
    expect(acha("mare alta")).toHaveLength(3);
    expect(acha("novembro 2026")).toEqual(["doce-lua"]);
    expect(acha("Doce Lua - Natal")).toEqual(["doce-lua"]); // hífen normal em vez do travessão
    expect(acha(" - ")).toHaveLength(3);
    expect(acha("bússola dezembro")).toEqual(["telecom-atlantico"]);
    expect(acha("não existe")).toEqual([]);
  });
});

describe("folha da frente em PDF", () => {
  const [a, b, c] = criarDadosIniciais();
  const conta = (html: string, re: RegExp) => (html.match(re) ?? []).length;

  it("leva os logótipos que houver, por ordem; sem nenhum, o nome", () => {
    const imgs = [...frenteHtml(a, { depId: "doce-lua-som" }).matchAll(/<img class="logo"[^>]*alt="([^"]*)"/g)].map((m) => m[1]);
    expect(imgs).toEqual(["Produtora", "Agência", "Cliente / produto"]);
    expect(conta(frenteHtml(b), /<img class="logo"/g)).toBe(1);
    expect(frenteHtml(c)).not.toContain('<img class="logo"');
    expect(frenteHtml(c)).toContain('class="logo-txt"');
  });

  it("um logótipo com aspas não sai do atributo", () => {
    expect(frenteHtml({ ...c, logos: { produtora: '"><script>x</script>' } })).not.toContain("<script>x");
  });

  it("a marca da app vai no rodapé de todas as páginas, sem nomear lojas", () => {
    const html = frenteHtml(a);
    const paginas = conta(html, /<section class="pagina">/g);
    expect(paginas).toBe(3);
    expect(conta(html, /Feito com <b[^>]*>WrapSheet<\/b>/g)).toBe(paginas);
    expect(conta(html, /Descarrega a app grátis em wrapsheet-app\.com/g)).toBe(paginas);
    expect(html).not.toMatch(/android|iphone|google|app store/i);
  });
});
