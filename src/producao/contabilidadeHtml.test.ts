// src/producao/contabilidadeHtml.test.ts
//
// O mapa do contabilista em papel diz o mesmo que o Excel, coluna a coluna, e
// mais nada. Os valores do Banco Horizonte estão calculados à mão em
// src/maquete/exemplos.test.ts.
import { beforeEach, describe, expect, it } from "vitest";

import { fmtMoney } from "../export/buildPdfHtml";
import { repoMemoria, reporMaquete } from "../maquete/memoria";
import { folhaContabilidade, folhaDespesas } from "./contabilidade";
import { contabilidadeHtml } from "./contabilidadeHtml";
import { envioTeste, folhaTeste, lugarTeste, producaoTeste } from "./exemplosDeTeste";
import type { Producao } from "./tipos";

const ver = async (id: string): Promise<Producao> => (await repoMemoria.ver(id))!;
const EM = { emitidoEm: "2026-12-17" };
beforeEach(() => reporMaquete());

const texto = (h: string) => h.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;| /g, " ").replace(/\s+/g, " ").trim();
/** As linhas da tabela dos técnicos (sem cabeçalho nem total). */
const linhas = (h: string) => (/<tbody>([\s\S]*?)<\/tbody>/.exec(h)?.[1] ?? "").split("<tr").slice(1, -1).map((l) => texto("<tr" + l));

describe("Banco Horizonte — Verão", () => {
  it("o topo diz de quem é, de quando é, e que se confirme", async () => {
    const t = texto(contabilidadeHtml(await ver("banco-horizonte"), { ...EM, maquete: true }));
    expect(t).toContain("Banco Horizonte — Verão Maré Alta Filmes · NIF 500 000 000 · 6 a 8 jul. 2026 · emitido a 17/12/2026");
    expect(t).toContain("Valores das folhas enviadas pelos técnicos. Confirma sempre contra os recibos.");
    expect(t).toContain("MAQUETE · dados de exemplo");
  });

  it("tudo o que está no Excel está no papel", async () => {
    for (const id of ["banco-horizonte", "doce-lua", "cafe-aurora"]) {
      const p = await ver(id);
      const folha = folhaContabilidade(p);
      const ls = linhas(contabilidadeHtml(p, EM));
      expect(ls).toHaveLength(folha.linhas.length);
      folha.linhas.forEach((valores, i) =>
        valores.forEach((v, c) => {
          const { titulo, tipo } = folha.colunas[c];
          if (v == null || v === "") return;
          // O regime lê-se da taxa: "Com IVA" é ter uma percentagem
          if (v === "Com IVA" || v === "Com retenção" || (tipo === "percentagem" && v === 0)) return;
          const escrito = typeof v !== "number" ? (v === "Dispensa de retenção" ? "Dispensa" : v)
            : tipo === "dinheiro" ? fmtMoney(v).replace(/ /g, " ") : tipo === "percentagem" ? `${Math.round(v * 100)} %` : String(v).replace(".", ",");
          expect(ls[i], titulo).toContain(escrito);
        })
      );
    }
  });

  it("a Rita esqueceu-se da retenção no recibo: vê-se", async () => {
    const rita = linhas(contabilidadeHtml(await ver("banco-horizonte"), EM))[2];
    expect(rita).toContain("FR 2026/7 965,55 € Não bate com a folha");
  });

  it("os totais e as despesas, com o tipo por extenso", async () => {
    const t = texto(contabilidadeHtml(await ver("banco-horizonte"), EM));
    // Honorários 995 + 1098,64 + 785 + 845 = 3723,64 · despesas 36,90 · base 3760,54
    expect(t).toContain("Total (sem as devolvidas) 12 3.723,64 € 36,90 € 3.760,54 € 864,93 € 662,09 € 3.963,38 € 18,00 € 3.981,38 €");
    expect(t).toContain("Ana Ribeiro Fatura em nome da produtora (reembolso) 07/07/2026 Estacionamento 18,00 €");
    expect(t).toContain("João Pires Faturada pelo técnico (no recibo dele) 06/07/2026 Fitas e cabos 36,90 €");
  });
});

it("a folha devolvida aparece marcada e fora do total", async () => {
  const h = contabilidadeHtml(await ver("doce-lua"), EM);
  expect(h.match(/<tr class="fora">/g)).toHaveLength(1);
  expect(linhas(h).find((l) => l.startsWith("Tiago Nunes"))).toContain("Devolvida (fora dos totais)");
  // 6480,91 sem os 760 do Tiago
  expect(/<tr class="total">([\s\S]*?)<\/tr>/.exec(h)![1]).toContain(fmtMoney(6480.91));
});

it("só um departamento", async () => {
  const h = contabilidadeHtml(await ver("doce-lua"), { ...EM, depId: "dl-som" });
  expect(linhas(h)).toHaveLength(1);
  expect(texto(h)).toContain("Doce Lua — Natal · departamento Som");
  expect(texto(h)).not.toContain("Despesas Departamento"); // o Som não tem despesas
});

it("o NIF e o IBAN estão numa célula que não parte linhas", async () => {
  const h = contabilidadeHtml(await ver("banco-horizonte"), EM);
  expect(h).toMatch(/<td class="codigos">200 000 002<i>PT50 0000/);
  expect(h).toMatch(/td\.codigos, td\.codigos i \{ white-space: nowrap;/);
});

it("com os dados fiscais apagados: di-lo, e o que falta fica com um traço", async () => {
  const p = await ver("cafe-aurora");
  for (const d of p.departamentos) for (const l of d.lugares) {
    const { isento53, dispensaRetencao, taxaRetencao, taxaIva } = l.envio!.ficha;
    l.envio!.ficha = { isento53, dispensaRetencao, taxaRetencao, taxaIva };
    l.recibo = null;
    l.pagaRef = null;
  }
  p.dadosApagadosEm = "2027-04-30T12:00:00Z";
  const h = contabilidadeHtml(p, EM);
  expect(texto(h)).toContain("Os dados fiscais dos técnicos foram apagados a 30/04/2027.");
  // Miguel: 670 com IVA e retenção de 154,10. O recibo também saiu: não se diz "Sem recibo"
  expect(linhas(h)[0]).toBe("Miguel Faria Operador de Câmara Imagem — — — 2 670,00 € 0,00 € 670,00 € 154,10 € 23 % 154,10 € 23 % 670,00 € 0,00 € 670,00 € — Paga v1, 11/03/2026 Paga em 10/04/2026");
});

it("sem folhas enviadas, di-lo", () => {
  const h = contabilidadeHtml(producaoTeste([{ nome: "Imagem", lugares: [lugarTeste("convidado")] }]), EM);
  expect(texto(h)).toContain("Ainda não há folhas enviadas.");
  expect(h).not.toContain("<table");
});

it("nada do que vem de fora sai vivo", () => {
  const MAU = `"><img src=x onerror=alert(1)><script>alert(2)</script>`;
  const folha = folhaTeste([{ data: "2026-11-23", inicio: "08:00", fim: "19:00" }], { salarioDia: 250, nome: MAU, funcao: MAU });
  const envio = envioTeste(folha, { nomeFiscal: MAU, nif: MAU, morada: MAU, iban: MAU }, [
    { id: "d", tipo: "faturada", descricao: MAU, data: "2026-11-23", valor: 5, documento: { id: "x", nome: MAU, mime: "image/png", caminho: MAU } },
  ]);
  const p = producaoTeste([{ nome: MAU, lugares: [lugarTeste("paga", envio, { pagaEm: "2026-12-01", pagaRef: MAU, recibo: { versao: 1, numero: MAU, base: 1, iva: 1, retencao: 1, total: 1, enviadoEm: "2026-12-01T10:00" } })] }], { nome: MAU, produtora: MAU, nif: MAU });
  expect(contabilidadeHtml(p, EM)).not.toMatch(/<script|<img/i);
  expect(folhaDespesas(p).linhas).toHaveLength(1);
});
