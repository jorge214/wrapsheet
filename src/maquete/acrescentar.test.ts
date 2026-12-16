// src/maquete/acrescentar.test.ts
//
// Maquete "WrapSheet Produção": acrescentar lugares e departamentos a uma
// produção já criada, e tirar um lugar a mais (pedido do Jorge, 16/12/2026).
// A regra: o que já lá está (convites, folhas, aprovações, totais) não muda.
import { beforeEach, describe, expect, it } from "vitest";

import { codigoAnulado, encontrarPorCodigo, folhaDemoTecnico, PERFIS_DEMO, todosLugares, type Producao } from "./dados";
import {
  aceitarConvite,
  acrescentarLugares,
  cancelarConvite,
  enviarFolha,
  getProducoes,
  podeTirarLugar,
  reporMaquete,
  tirarLugar,
} from "./estado";
import { resumoProducao } from "./frente";
import { frenteHtml } from "./frenteHtml";
import { lugaresEmFalta } from "./lembrete";

const prod = (id: string): Producao => getProducoes().find((p) => p.id === id)!;
const doceLua = () => prod("doce-lua");

beforeEach(() => reporMaquete());

describe("acrescentar lugares a um departamento", () => {
  it("ficam no fim, convidados, cada um com o seu código, e os outros não mudam", () => {
    const antes = doceLua();
    const r = acrescentarLugares("doce-lua", { depId: "doce-lua-som" }, [{ nome: "  Rui Melo ", funcao: "Perchista" }, {}])!;
    const som = doceLua().departamentos[2];
    expect(som.lugares.slice(0, 2)).toEqual(antes.departamentos[2].lugares);
    expect(som.lugares.slice(2)).toEqual(r.lugares);
    expect(r.lugares[0]).toMatchObject({ nome: "Rui Melo", funcao: "Perchista", estado: "convidado", envios: [] });
    expect(r.lugares[1]).toMatchObject({ nome: undefined, funcao: undefined, estado: "convidado" });
    expect(doceLua().departamentos[0]).toBe(antes.departamentos[0]);
    const todos = getProducoes().flatMap(todosLugares).map((x) => x.lugar);
    expect(new Set(todos.map((l) => l.codigo)).size).toBe(todos.length);
    expect(new Set(todosLugares(doceLua()).map((x) => x.lugar.id)).size).toBe(11); // 9 + 2
  });

  it("os totais em dinheiro ficam iguais; só sobem os lugares e as folhas em falta", () => {
    const antes = resumoProducao(doceLua());
    acrescentarLugares("doce-lua", { depId: "doce-lua-som" }, [{}, {}]);
    const r = resumoProducao(doceLua());
    expect(r.totais).toEqual({ ...antes.totais, lugares: 11 });
    expect([r.enviadas, r.emFalta]).toEqual([antes.enviadas, antes.emFalta + 2]);
    expect(lugaresEmFalta(doceLua())).toHaveLength(5); // 3 + 2
  });

  it("o convite novo serve: aceita-se, envia-se a folha e ela entra na folha da frente", () => {
    const { lugares: [l] } = acrescentarLugares("doce-lua", { depId: "doce-lua-som" }, [{}])!;
    expect(encontrarPorCodigo(getProducoes(), l.codigo)).toMatchObject({ indice: 2, departamento: { nome: "Som" } });
    aceitarConvite("doce-lua", l.id);
    enviarFolha("doce-lua", l.id, folhaDemoTecnico(doceLua(), "Som", PERFIS_DEMO[0]));
    // Ana 300/dia: 900 + refeição 45 + viatura 25 + HE A 1 h × 40,91 = 1010,91
    // Custo: 6480,91 + 1010,91 = 7491,82
    expect(resumoProducao(doceLua()).totais.bruto).toBe(7491.82);
  });

  it("uma produção toda aprovada deixa de o estar: falta a folha de quem entrou", () => {
    expect(resumoProducao(prod("banco-horizonte")).tudoAprovado).toBe(true);
    acrescentarLugares("banco-horizonte", { depId: "banco-horizonte-imagem" }, [{}]);
    expect(resumoProducao(prod("banco-horizonte")).tudoAprovado).toBe(false);
  });

  it("sem lugares, ou com uma produção ou um departamento que não existem, nada muda", () => {
    const antes = getProducoes();
    expect(acrescentarLugares("doce-lua", { depId: "doce-lua-som" }, [])).toBeUndefined();
    expect(acrescentarLugares("doce-lua", { depId: "nao-ha" }, [{}])).toBeUndefined();
    expect(acrescentarLugares("nao-ha", { nomeDep: "Arte" }, [{}])).toBeUndefined();
    expect(getProducoes()).toBe(antes);
  });
});

describe("acrescentar um departamento", () => {
  it("fica no fim, com os lugares, e aparece na folha da frente", () => {
    const r = acrescentarLugares("doce-lua", { nomeDep: " Iluminação " }, [{ nome: "Rui Melo" }, {}])!;
    expect(doceLua().departamentos.map((d) => d.nome)).toEqual(["Imagem", "Arte", "Som", "Iluminação"]);
    expect(doceLua().departamentos[3]).toEqual(r.departamento);
    expect(frenteHtml(doceLua())).toContain("Iluminação");
    expect(frenteHtml(doceLua())).toContain("Rui Melo");
  });

  it("um nome vazio ou que já existe (com outros acentos ou maiúsculas) não cria nada", () => {
    acrescentarLugares("doce-lua", { nomeDep: "Iluminação" }, [{}]);
    const antes = getProducoes();
    for (const nomeDep of ["", "   ", "iluminacao", "SOM", " imagem "]) expect(acrescentarLugares("doce-lua", { nomeDep }, [{}])).toBeUndefined();
    expect(getProducoes()).toBe(antes);
  });

  it("nomes noutro alfabeto só são iguais quando são mesmo iguais", () => {
    expect(acrescentarLugares("doce-lua", { nomeDep: "Звук" }, [{}])).toBeDefined();
    expect(acrescentarLugares("doce-lua", { nomeDep: "Арт" }, [{}])).toBeDefined();
    expect(acrescentarLugares("doce-lua", { nomeDep: "звук" }, [{}])).toBeUndefined();
  });

  it("dois departamentos novos têm ids diferentes, e cada um recebe os seus lugares", () => {
    const a = acrescentarLugares("doce-lua", { nomeDep: "Iluminação" }, [{}])!.departamento;
    const b = acrescentarLugares("doce-lua", { nomeDep: "Produção" }, [{}])!.departamento;
    expect(a.id).not.toBe(b.id);
    acrescentarLugares("doce-lua", { depId: b.id }, [{}, {}]);
    expect(doceLua().departamentos.map((d) => d.lugares.length)).toEqual([4, 3, 2, 1, 3]);
  });
});

describe("folha da frente com muitos lugares", () => {
  const paginas = (html: string) => html.split('<section class="pagina">').slice(1);
  const juntar = (n: number) => acrescentarLugares("doce-lua", { depId: "doce-lua-imagem" }, Array.from({ length: n }, () => ({})));

  // 17 linhas por página: 4 + 13 = 17 cabem numa; 4 + 36 = 40 pedem três (17 + 17 + 6)
  it("parte-se em páginas, cada uma com cabeçalho, rodapé e o número certo", () => {
    juntar(13);
    expect(paginas(frenteHtml(doceLua(), { depId: "doce-lua-imagem" }))).toHaveLength(1);
    juntar(23);
    const ps = paginas(frenteHtml(doceLua(), { depId: "doce-lua-imagem" }));
    expect(ps).toHaveLength(3);
    ps.forEach((p, i) => {
      expect(p).toContain("FOLHA DA FRENTE");
      expect(p).toContain("Feito com");
      expect(p).toContain(`Página ${i + 1} de 3`);
      expect(p.includes("Imagem (continuação)")).toBe(i > 0);
    });
    // O total e o custo vão uma vez só, no fim
    expect(ps.map((p) => p.includes("Total Imagem"))).toEqual([false, false, true]);
    expect(ps.map((p) => p.includes('class="custo"'))).toEqual([false, false, true]);
    // Nenhuma linha se perde nem se repete
    const n = [...ps.join("").matchAll(/<tr><td class="c">(\d+)<\/td>/g)].map((m) => Number(m[1]));
    expect(n).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
  });

  it("o total da produção vai para uma página só dele quando não cabe na última", () => {
    // Som com 2 lugares: cabe, como sempre (3 páginas)
    expect(paginas(frenteHtml(doceLua()))).toHaveLength(3);
    acrescentarLugares("doce-lua", { depId: "doce-lua-som" }, Array.from({ length: 10 }, () => ({})));
    const ps = paginas(frenteHtml(doceLua()));
    expect(ps).toHaveLength(4);
    expect(ps.map((p) => p.includes("Total geral"))).toEqual([false, false, false, true]);
    expect(ps[3]).toContain("Página 4 de 4");
  });
});

describe("tirar um lugar", () => {
  it("por aceitar: sai, e o código deixa de abrir e fica anulado", () => {
    expect(tirarLugar("doce-lua", "dl-som-2")).toBe(true);
    expect(doceLua().departamentos[2].lugares.map((l) => l.id)).toEqual(["dl-som-1"]);
    expect(encontrarPorCodigo(getProducoes(), "R2WE5J")).toBeUndefined();
    expect(codigoAnulado(getProducoes(), "R2WE5J")).toBe(true);
  });

  it("aceite ou com folha: não sai", () => {
    const antes = getProducoes();
    for (const id of ["dl-arte-3", "dl-img-2", "dl-img-3", "dl-arte-2"]) expect(tirarLugar("doce-lua", id)).toBe(false);
    expect(getProducoes()).toBe(antes);
    // Aceite: cancela-se primeiro o convite, e o lugar livre já se tira
    cancelarConvite("doce-lua", "dl-arte-3");
    expect(tirarLugar("doce-lua", "dl-arte-3")).toBe(true);
  });

  it("o último lugar leva o departamento; os outros departamentos ficam", () => {
    expect(tirarLugar("telecom-atlantico", "ta-som-1")).toBe(true);
    expect(prod("telecom-atlantico").departamentos.map((d) => d.nome)).toEqual(["Imagem"]);
    for (const { lugar } of todosLugares(prod("telecom-atlantico"))) {
      expect(podeTirarLugar(lugar)).toBe(true);
      tirarLugar("telecom-atlantico", lugar.id);
    }
    expect(prod("telecom-atlantico").departamentos).toEqual([]);
    // Sem nada, a folha da frente abre na mesma, e volta-se a acrescentar
    expect(frenteHtml(prod("telecom-atlantico"))).toContain("Sem departamentos.");
    expect(frenteHtml(prod("telecom-atlantico"))).toContain("Página 1 de 1");
    expect(acrescentarLugares("telecom-atlantico", { nomeDep: "Som" }, [{}])).toBeDefined();
  });
});
