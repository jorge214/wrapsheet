// src/producao/tecnico/prepararEnvio.test.ts
import { describe, expect, it } from "vitest";

import pt from "../../i18n/producao.pt.json";
import type { ProjectState } from "../../storage/projects";
import { despesaTeste, fichaTeste, folhaTeste, PROD } from "../exemplosDeTeste";
import { acordoDaTabela, REGRAS_PADRAO } from "../regras";
import type { Ligacao } from "../tipos";
import { explicaTipo } from "./explicaTipo";
import { avisosDaFolha, prepararEnvio, temDias } from "./prepararEnvio";

const opcoes = { idioma: "pt", regiao: "PT", moeda: "EUR", semMarca: false };
const folha = (dias: Parameters<typeof folhaTeste>[0], o: Parameters<typeof folhaTeste>[1]): ProjectState =>
  ({ id: "f", notas: "", updatedAt: "", ...folhaTeste(dias, o) }) as unknown as ProjectState;
const ligacao = (o: Partial<Ligacao["producao"]> = {}, despesas: Ligacao["despesas"] = []) => ({
  departamento: "Imagem", despesas, producao: { ...PROD, regras: REGRAS_PADRAO, ...o },
});

const DIA = { data: "2026-11-23", inicio: "08:00", fim: "19:00" }; // 11 h: sem horas extra

describe("o que segue num envio", () => {
  it("as contas com as percentagens da ficha, e a folha do técnico a dizer o mesmo", () => {
    const p = folha([DIA], { salarioDia: 300 }); // a folha tem IRS 23 % e IVA 23 %
    const e = prepararEnvio(p, ligacao({}, [despesaTeste("faturada", 50), despesaTeste("reembolso", 18)]), fichaTeste({ isento53: true, taxaRetencao: 25 }), opcoes);
    // base 300 + 50 = 350 · sem IVA · IRS 25 % = 87,50 · líquido 262,50 · mais 18 de reembolso
    expect(e.totais).toMatchObject({ honorarios: 300, despesas: 50, base: 350, iva: 0, retencao: 87.5, liquido: 262.5, reembolsos: 18, transferir: 280.5, dias: 1 });
    expect(e).toMatchObject({ mudou: true, fiscalMuda: true });
    expect(e.folha.fiscal).toMatchObject({ IRS_percent: 25, IVA_percent: 0 });
    expect(e.copia.fiscal).toEqual({ IRS_percent: 25, IVA_percent: 0 });
    expect(e.folha.perfil).toMatchObject({ nif: "123456789", iban: "PT50000201231234567890154" });
    // A folha que entrou não se mexe
    expect(p.fiscal).toEqual({ IRS_percent: 23, IVA_percent: 23 });
  });

  it("passa a contar com o acordo da produção, sem mudar o valor da hora", () => {
    // Acordo: HE A a partir da 11.ª hora. 11 h de trabalho → 1 h de HE A.
    // Hora do técnico: 330 ÷ 11 = 30 € → HE A a ×1,5 = 45 €
    const regras = { heA: 11, heB: 17, descanso: 11 };
    const p = folha([DIA], { salarioDia: 330 });
    const e = prepararEnvio(p, ligacao({ regras }), fichaTeste(), opcoes);
    expect(avisosDaFolha(p, ligacao({ regras }).producao).outroAcordo).toBe(true);
    expect(e.totais.honorarios).toBe(375);
    expect(acordoDaTabela(e.folha.tabela as any)).toEqual(regras);
    expect(e.mudou).toBe(true);
    // Depois de gravada, já não há nada a mudar
    expect(prepararEnvio(e.folha, ligacao({ regras }), fichaTeste(), opcoes)).toMatchObject({ mudou: false, fiscalMuda: false });
  });

  it("o mesmo NIF escrito com espaços não é uma mudança", () => {
    const p = folha([DIA], { salarioDia: 300 });
    p.perfil = { ...p.perfil, nif: "123 456 789", iban: "PT50 0002 0123 1234 5678 9015 4" };
    const e = prepararEnvio(p, ligacao(), fichaTeste(), opcoes);
    expect(e.mudou).toBe(false);
    expect(e.folha.perfil.nif).toBe("123 456 789");
  });
});

describe("o que convém confirmar", () => {
  it("dias fora das datas, salário ou total a zero", () => {
    expect(avisosDaFolha(folha([DIA, { ...DIA, data: "2026-11-30" }], { salarioDia: 300 }), ligacao().producao)).toEqual({ fora: ["2026-11-30"], zero: null, outroAcordo: false });
    expect(avisosDaFolha(folha([DIA], { salarioDia: 0 }), ligacao().producao).zero).toBe("salario");
    expect(avisosDaFolha(folha([], { salarioDia: 300 }), ligacao().producao).zero).toBe("total");
  });
  it("uma folha só com dias sem trabalho não tem o que enviar", () => {
    const p = folha([DIA], { salarioDia: 300 });
    expect(temDias(p)).toBe(true);
    expect(temDias({ dias: p.dias.map((d) => ({ ...d, diaSemTrabalho: true })) })).toBe(false);
  });
});

describe("a explicação de cada tipo de despesa segue as regras fiscais", () => {
  const t = (k: string) => k.split(".").reduce((o: any, x) => o[x], pt) as string;
  it("com as regras de hoje", () => {
    expect(explicaTipo("faturada", t)).toBe("Faturas tu esta despesa: entra no teu recibo. Leva IVA e IRS, como os honorários.");
    expect(explicaTipo("reembolso", t)).toBe("A produtora devolve-te este valor, fora do teu recibo. Não leva IVA nem IRS.");
  });
  it("e se o contabilista as mudar", () => {
    const regras = { faturada: { entraNaBase: true, comIva: true, comRetencao: false }, reembolso: { entraNaBase: false, comIva: false, comRetencao: false } };
    expect(explicaTipo("faturada", t, regras)).toContain("Leva IVA, mas não IRS.");
  });
});
