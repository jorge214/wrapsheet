// src/producao/frenteHtml.test.ts
//
// A folha da frente em papel. Os valores são os das produções de exemplo,
// calculados à mão em src/maquete/exemplos.test.ts; aqui confirma-se que chegam
// ao sítio certo, que as páginas se cortam e numeram bem, e que nada do que vem
// de fora sai vivo. (Se cabe no papel vê-se num browser a sério, não aqui.)
import { beforeEach, describe, expect, it } from "vitest";

import { repoMemoria, reporMaquete } from "../maquete/memoria";
import { periodosDaProducao } from "./datas";
import { despesaTeste, envioTeste, folhaTeste, lugarTeste, producaoTeste } from "./exemplosDeTeste";
import { frenteHtml } from "./frenteHtml";
import type { Despesa, Producao } from "./tipos";

const ver = async (id: string): Promise<Producao> => (await repoMemoria.ver(id))!;
const EM = { emitidoEm: "2026-12-17" };
beforeEach(() => reporMaquete());

const texto = (h: string) => h.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;| /g, " ").replace(/\s+/g, " ").trim();
const paginas = (h: string) => h.split('<section class="pagina">').slice(1);
const titulos = (pagina: string) => [...pagina.matchAll(/<th[^>]*>(.*?)<\/th>/g)].map((m) => texto(m[1]));
/** A linha da tabela que tem este nome, já só com o texto. */
const linhaDe = (h: string, nome: string) => texto(h.split("<tr").find((l) => l.includes(`<b>${nome}</b>`)) ?? "");

const DIAS = [{ data: "2026-11-23", inicio: "08:00", fim: "19:00" }];
const lugar = (nome: string, despesas: Despesa[] = [], perDiem = 0) =>
  lugarTeste("enviada", envioTeste(folhaTeste([{ ...DIAS[0], perDiem }], { salarioDia: 250, nome }), {}, despesas));

describe("Doce Lua — Natal", () => {
  it("uma página por departamento e o total no fim, numeradas", async () => {
    const ps = paginas(frenteHtml(await ver("doce-lua"), { ...EM, maquete: true }));
    expect(ps.map((p) => /<div class="dep">(.*?)<\/div>/.exec(p)![1])).toEqual(["Imagem", "Arte", "Som", "Produção inteira"]);
    ps.forEach((p, i) => expect(texto(p)).toContain(`MAQUETE · dados de exemplo Página ${i + 1} de 4`));
  });

  it("o cabeçalho: produtora, NIF, datas, agência, cliente e o acordo", async () => {
    const t = texto(paginas(frenteHtml(await ver("doce-lua"), EM))[0]);
    for (const s of ["Filme Doce Lua — Natal", "Produtora Maré Alta Filmes", "NIF 500 000 000", "Data 17/12/2026", "Período 23 a 27 nov. 2026", "Mês novembro", "Ano 2026", "Agência: Agência Bússola", "Cliente: Doce Lua"])
      expect(t).toContain(s);
    expect(t).toContain("Acordo desta produção: HE A a partir da 12.ª hora · HE B a partir da 19.ª · recuperação abaixo de 10 h de descanso");
    expect(t).not.toContain("MAQUETE");
  });

  it("uma linha por técnico, com IVA ou isento", async () => {
    const h = frenteHtml(await ver("doce-lua"), EM);
    // Miguel: 4 dias × 320 = 1280 + 60 + 75 + 3 h de HE A a 43,6364 (130,91) = 1545,91; 23 % = 355,56
    expect(linhaDe(h, "Miguel Faria")).toContain(
      "Miguel Faria v2 Enviada Operador de Câmara 320,00 € 4 1.280,00 € 60,00 € 75,00 € 0,00 € 0,00 € 130,91 € 0,00 € 0,00 € 1.545,91 € 355,56 € 23 % 355,56 € 23 % 1.545,91 € 0,00 € 1.545,91 €"
    );
    // Pedro: isento; 798,18 − 23 % (183,58) = 614,60
    expect(linhaDe(h, "Pedro Alves")).toContain("798,18 € Isento 183,58 € 23 % 614,60 €");
    // Sem folha: o estado e um traço em cada uma das 16 colunas
    expect(linhaDe(h, "Ana Ribeiro")).toMatch(/Convidado, sem folha enviada .*Câmara( —){16}$/);
  });

  it("a folha devolvida vai à parte, depois do total, e não entra nele", async () => {
    const arte = paginas(frenteHtml(await ver("doce-lua"), EM))[1];
    const ordem = ["Sofia Matos", "Inês Carvalho", "Total Arte", "Custo da equipa", 'class="corrigir-titulo"', "Tiago Nunes"].map((s) => arte.indexOf(s));
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
    expect(ordem[0]).toBeGreaterThan(0);
    // Só a Sofia: 5 dias, 1997,73; o Tiago (760) fica de fora
    expect(texto(arte)).toContain("Total Arte 5 1.750,00 €");
    expect(texto(arte)).toContain("Por corrigir (fora dos totais) 1 folha 760,00 € sem IVA");
  });

  it("custo em destaque, o resto em segundo plano, com e sem IVA", async () => {
    const t = texto(paginas(frenteHtml(await ver("doce-lua"), EM))[3]);
    expect(t).toContain("Custo da equipa (sem IVA) produção inteira 6.480,91 € A transferir aos técnicos 6.381,83 € inclui 84,50 € de reembolsos IRS a reter 1.490,61 € IVA 1.307,03 €");
    expect(t).toContain("Com IVA 4 técnicos 5.682,73 € de base Sem IVA 1 técnico 798,18 € de base");
  });

  it("orçado e real, por departamento e no fim", async () => {
    const ps = paginas(frenteHtml(await ver("doce-lua"), EM)).map(texto);
    // Falta a folha da Ana: já acima do orçado, o desvio é certo e di-lo
    expect(ps[0]).toContain("Orçado 3.500,00 € Real (sem IVA) 3.685,00 € Desvio +185,00 € (+5,3 %) acima do orçado, e ainda falta 1 folha");
    // Arte: faltam a do Tiago (devolvida) e a da Inês. Desde 23/12/2026 (pedido do
    // Jorge) não se mostra um desvio abaixo do orçado enquanto faltam folhas.
    expect(ps[1]).toContain("Orçado 3.200,00 € Real (sem IVA) 1.997,73 € Desvio parcial faltam 2 folhas");
    expect(ps[2]).not.toContain("Orçado"); // o Som não tem orçamento
    expect(ps[3]).toContain("Arte 2 de 3 1.997,73 € 459,48 € 459,48 € 1.997,73 € 84,50 € 2.082,23 € 3.200,00 € parcial, faltam 2 760,00 €");
    // Total com orçamento: a da Ana, a do Tiago e a da Inês (a da Marta é do Som)
    expect(ps[3]).toContain("Orçado 6.700,00 € Real (sem IVA) 5.682,73 € Desvio parcial faltam 3 folhas");
    expect(ps[3]).toContain("O orçado e o desvio só contam os departamentos com orçamento: custo real de 5.682,73 €.");
  });

  it("com uma semana escolhida não se compara com o orçamento, e di-lo", async () => {
    const p = await ver("doce-lua");
    const h = frenteHtml(p, { ...EM, periodo: periodosDaProducao(p)[0] });
    for (const x of paginas(h)) {
      expect(texto(x)).toContain("Só os dias de 23 a 27 nov. 2026. O orçamento é da produção inteira, por isso aqui não se compara.");
      expect(texto(x)).not.toContain("Desvio");
    }
  });

  it("só um departamento: uma página, sem o total da produção", async () => {
    const ps = paginas(frenteHtml(await ver("doce-lua"), { ...EM, depId: "dl-som" }));
    expect(ps).toHaveLength(1);
    expect(texto(ps[0])).toContain("Página 1 de 1");
    expect(texto(ps[0])).not.toContain("Produção inteira");
  });

  it("cada logótipo vai uma vez no documento, mesmo com quatro páginas", async () => {
    const p = await ver("doce-lua");
    const h = frenteHtml(p, EM);
    for (const l of Object.values(p.logos!)) expect(h.split(l).length - 1).toBe(1);
    expect(h.match(/class="logo logo-agencia"/g)).toHaveLength(4);
  });
});

describe("colunas", () => {
  it("dispensa de retenção e despesas faturadas (Banco Horizonte)", async () => {
    const h = frenteHtml(await ver("banco-horizonte"), EM);
    // João: 845 + 36,90 = 881,90; IVA 202,84; dispensa → 1084,74
    expect(linhaDe(h, "João Pires")).toContain("36,90 € 881,90 € 202,84 € 23 % Dispensa 1.084,74 € 0,00 € 1.084,74 €");
  });

  it("as opcionais só saem se houver valores; as larguras somam sempre 100 %", () => {
    for (let i = 0; i < 8; i++) {
      const desp = !!(i & 1), reemb = !!(i & 2), outros = !!(i & 4);
      const p = producaoTeste([
        { nome: "Imagem", lugares: [lugar("Ana Ribeiro")] },
        { nome: "Som", lugares: [lugar("Pedro Alves", [...(desp ? [despesaTeste("faturada", 20)] : []), ...(reemb ? [despesaTeste("reembolso", 30)] : [])], outros ? 40 : 0)] },
      ]);
      const h = frenteHtml(p, EM);
      const esperadas = ["Nº", "Nome", "Função", "Salário/dia", "Dias", "Valor", "Refeição", "Viatura", "Material", "Telefone", "HE A", "HE B", "HR",
        ...(outros ? ["Outros"] : []), ...(desp ? ["Despesas"] : []), "Base (sem IVA)", "IVA", "IRS", "Líquido", ...(reemb ? ["Reembolsos", "A transferir"] : [])];
      // As mesmas nas duas páginas, também na que não tem despesas nenhumas
      for (const x of paginas(h).slice(0, 2)) expect(titulos(x)).toEqual(esperadas);
      for (const [, g] of h.matchAll(/<table class="frente"><colgroup>(.*?)<\/colgroup>/g)) {
        const w = [...g.matchAll(/width:([\d.]+)%/g)].map((m) => Number(m[1]));
        expect(w).toHaveLength(esperadas.length);
        expect(Math.min(...w)).toBeGreaterThan(0);
        expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 1);
      }
    }
  });

  it("totais que não batem com os que o técnico viu: marca na linha e explicação em baixo", () => {
    const mau = lugar("Ana Ribeiro");
    mau.envio!.totais.base = 1;
    const ps = paginas(frenteHtml(producaoTeste([{ nome: "Imagem", lugares: [mau] }, { nome: "Som", lugares: [lugar("Pedro Alves")] }]), EM)).map(texto);
    expect(ps[0]).toContain("Enviada · valores por confirmar *");
    expect(ps[0]).toContain("* Os totais que o técnico viu ao enviar não são iguais");
    expect(ps[1]).not.toContain("por confirmar");
  });
});

describe("páginas", () => {
  it("60 técnicos: ninguém se perde nem se repete, e o total não fica sozinho", () => {
    const nomes = Array.from({ length: 60 }, (_, i) => `Pessoa ${String(i + 1).padStart(2, "0")} de Vasconcelos e Albuquerque Mendonça`);
    const ps = paginas(frenteHtml(producaoTeste([{ nome: "Imagem", lugares: nomes.map((n) => lugar(n)) }]), EM));
    expect(ps.length).toBeGreaterThan(2);
    for (const n of nomes) expect(ps.filter((p) => p.includes(`<b>${n}</b>`))).toHaveLength(1);
    ps.forEach((p, i) => {
      expect(titulos(p).slice(0, 3)).toEqual(["Nº", "Nome", "Função"]);
      expect(p.includes("Imagem (continuação)")).toBe(i > 0);
      expect(p).toContain(`Página ${i + 1} de ${ps.length}`);
      expect(p).toContain("<b>Pessoa");
    });
    // 60 folhas de 1 dia a 250
    expect(texto(ps[ps.length - 1])).toContain("Total Imagem 60 15.000,00 €");
  });

  it("sem departamentos, ou com um vazio, sai na mesma uma página", () => {
    const sem = paginas(frenteHtml(producaoTeste([]), EM));
    expect(sem.map(texto)[0]).toContain("Esta produção ainda não tem departamentos.");
    expect(sem).toHaveLength(1);
    const vazio = paginas(frenteHtml(producaoTeste([{ nome: "Imagem", lugares: [] }]), EM));
    expect(vazio).toHaveLength(1);
    expect(texto(vazio[0])).toContain("Este departamento ainda não tem lugares. Total Imagem 0 0,00 €");
  });
});

it("nada do que vem de fora sai vivo", () => {
  const MAU = `"><img src=x onerror=alert(1)><script>alert(2)</script>`;
  const l = lugar(MAU);
  l.envio!.folha.perfil.funcao = MAU;
  const p = producaoTeste([{ nome: MAU, lugares: [l, lugarTeste("convidado", null, { nome: MAU, funcao: MAU })] }, { nome: "Som", lugares: [] }], {
    nome: MAU, produtora: MAU, nif: MAU, agencia: MAU, cliente: MAU,
    logos: { produtora: `data:image/png;base64,AA"); } </style><script>alert(3)</script>`, agencia: "https://exemplo.pt/a.png", cliente: "data:text/html,x" },
  });
  const h = frenteHtml(p, EM);
  expect(h).not.toMatch(/<script|<img|https:\/\/exemplo/i);
  expect(h.match(/<\/style>/g)).toHaveLength(1);
  // Sem nenhum logótipo que sirva, vai o nome numa caixa
  expect(h).toContain('<div class="caixa">&quot;&gt;&lt;img');
});
