// src/producao/produtora/formulario.test.ts
import { describe, expect, it } from "vitest";

import { REGRAS_PADRAO } from "../regras";
import type { Producao } from "../tipos";
import { comLugares, comPessoa, formDe, formVazio, lerDados, lerDepartamentos, lugarVazio, oQueSeMudou } from "./formulario";

const p: Producao = {
  id: "x", nome: "Doce Lua", produtora: "Maré Alta Filmes", nif: "500 000 000", inicio: "2026-11-23", fim: "2026-11-27",
  agencia: null, cliente: "Doce Lua", logos: { produtora: "data:a", cliente: "data:c" }, regras: REGRAS_PADRAO, departamentos: [],
};

describe("os dados", () => {
  it("vazio, pede o que falta e nada mais: o acordo já vem posto", () => {
    expect(Object.keys(lerDados(formVazio()).erros)).toEqual(["nome", "produtora", "inicio", "fim"]);
  });
  it("o último dia não pode ser antes do primeiro; no mesmo dia pode", () => {
    expect(lerDados({ ...formDe(p), fim: "2026-11-22" }).erros.fim).toBeTruthy();
    expect(lerDados({ ...formDe(p), fim: "2026-11-23" }).dados?.fim).toBe("2026-11-23");
  });
  it("o acordo aceita meias horas só no descanso", () => {
    expect(lerDados({ ...formDe(p), descanso: "10,5" }).dados?.regras.descanso).toBe(10.5);
    expect(lerDados({ ...formDe(p), heA: "11,5" }).erros.heA).toBeTruthy();
    expect(lerDados({ ...formDe(p), heA: "19" }).erros.heB).toBeTruthy();
  });
});

describe("editar envia só o que mudou", () => {
  const mudou = (f: Partial<ReturnType<typeof formDe>>) => oQueSeMudou(p, lerDados({ ...formDe(p), ...f }).dados!);
  it("nada mudou, nada segue", () => expect(mudou({})).toEqual({}));
  it("o acordo e as datas", () => {
    expect(mudou({ heA: "11", fim: "2026-11-28" })).toEqual({ fim: "2026-11-28", regras: { heA: 11, heB: 19, descanso: 10 } });
  });
  it("esvaziar um campo também é mudar", () => expect(mudou({ cliente: "  " })).toEqual({ cliente: "" }));
  it("os logótipos pela mesma ordem, seja qual for a ordem das chaves", () => {
    expect(mudou({ logos: { cliente: "data:c", produtora: "data:a" } })).toEqual({});
    expect(mudou({ logos: { produtora: "data:a" } })).toEqual({ logos: { produtora: "data:a" } });
  });
});

describe("os lugares", () => {
  const ana = { nome: "Ana", funcao: "" }, rui = { nome: "Rui", funcao: "Perche" };
  it("ao baixar o número, sai primeiro um por preencher", () => {
    expect(comLugares([ana, lugarVazio(), rui], 2)).toEqual([ana, rui]);
    expect(comLugares([ana, rui], 1)).toEqual([ana]);
    expect(comLugares([ana], 3)).toEqual([ana, lugarVazio(), lugarVazio()]);
  });
  it("uma pessoa vai para o primeiro lugar por preencher, ou para um novo", () => {
    expect(comPessoa([ana, lugarVazio()], rui)).toEqual([ana, rui]);
    expect(comPessoa([ana], rui)).toEqual([ana, rui]);
    // Um lugar só com a função escrita é de alguém: não se ocupa
    expect(comPessoa([{ nome: "", funcao: "Focus" }], rui)).toHaveLength(2);
  });
});

describe("os departamentos", () => {
  const dep = (chave: number, nome: string, orcamento = "") => ({ chave, nome, orcamento, lugares: [lugarVazio()] });
  it("um nome repetido assinala-se no segundo, com ou sem acentos", () => {
    const { departamentos, erros } = lerDepartamentos([dep(1, "Iluminação"), dep(2, "iluminacao")]);
    expect(departamentos).toBeNull();
    expect(erros[1]).toEqual({});
    expect(erros[2].nome).toBeTruthy();
  });
  it("orçamento vazio é sem orçamento; mal escrito é erro", () => {
    expect(lerDepartamentos([dep(1, "Som"), dep(2, "Arte", "3.200,50")]).departamentos).toMatchObject([{ nome: "Som", orcamento: null }, { nome: "Arte", orcamento: 3200.5 }]);
    expect(lerDepartamentos([dep(1, "Som", "3200.50")]).erros[1].orcamento).toBeTruthy();
  });
});
