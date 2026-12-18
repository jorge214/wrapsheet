// src/producao/contrato.test.ts
//
// O que está escrito duas vezes — aqui e na base de dados — tem de dizer o
// mesmo: as decisões da produtora, o prazo para apagar, o alfabeto dos códigos.
// E as promessas do pedido: RLS em todas as tabelas, sem nada que apague ou
// mude o que já existia.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { CODIGO_ALFABETO } from "./codigos";
import { DECISOES } from "./estados";
import { REGRAS_PADRAO } from "./regras";
import { PRAZO_DADOS_MESES } from "./retencao";

const RAIZ = join(__dirname, "..", "..");
const PASTA = join(RAIZ, "supabase", "migrations");
const minhas = readdirSync(PASTA).filter((f) => /^00\d\d_producao_/.test(f)).sort();
/** Sem comentários: o que interessa é o que a base de dados executa. */
const sql = minhas.map((f) => readFileSync(join(PASTA, f), "utf8")).join("\n").replace(/--[^\n]*/g, "");

describe("aqui e na base de dados", () => {
  it("as decisões da produtora partem e chegam aos mesmos estados", () => {
    const corpo = sql.slice(sql.indexOf("function public.producao_decidir"));
    for (const [acao, d] of Object.entries(DECISOES))
      expect(corpo.replace(/\s+/g, " ")).toContain(`when '${acao}' then v_de := '${d.de}'; v_para := '${d.para}';`);
  });

  it("o prazo para apagar os dados fiscais", () => {
    expect(sql).toMatch(new RegExp(`c_prazo\\s+(constant\\s+)?interval\\s*:=\\s*(interval\\s*)?'${PRAZO_DADOS_MESES} months'`));
  });

  it("o alfabeto dos códigos e o acordo por omissão", () => {
    expect(sql).toContain(`'${CODIGO_ALFABETO}'`);
    const omissao = (c: string) => Number(new RegExp(`\\b${c}\\s+[a-z0-9(), ]+?default\\s+([0-9.]+)`).exec(sql)?.[1]);
    expect({ heA: omissao("he_a"), heB: omissao("he_b"), descanso: omissao("descanso") }).toEqual(REGRAS_PADRAO);
  });
});

describe("migrações", () => {
  const tabelas = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);

  it("RLS em todas as tabelas novas, e ninguém escreve nelas diretamente", () => {
    expect(tabelas.length).toBeGreaterThanOrEqual(12);
    for (const t of tabelas) {
      expect(sql, t).toMatch(new RegExp(`alter table public\\.${t} enable row level security`));
      expect(t).toMatch(/^produc(ao_|oes$)/);
    }
    expect(sql).not.toMatch(/grant\s+(all|insert|update|delete)/i);
    const politicas = [...sql.matchAll(/create policy \w+ on (\S+)\s+for (\w+)/gi)].map((m) => [m[1], m[2].toLowerCase()]);
    expect(politicas.length).toBeGreaterThanOrEqual(tabelas.length - 4);
    // Nas tabelas só se lê; escrever é sempre pelas funções. O único "insert" é
    // o dos ficheiros (storage.objects), e passa por producao_ficheiro_pode.
    for (const [onde, para] of politicas) expect([onde, para]).toEqual([onde, onde.startsWith("public.") ? "select" : para]);
    expect(politicas.filter(([, para]) => para !== "select")).toEqual([["storage.objects", "insert"]]);
  });

  it("só acrescentam: nada se apaga nem muda no que já existia", () => {
    expect(sql).not.toMatch(/drop\s+(table|column|schema|function)/i);
    expect(sql).not.toMatch(/truncate/i);
    // Só se alteram tabelas desta área
    for (const m of sql.matchAll(/alter table\s+(?:only\s+|if exists\s+)*(?:public\.)?(\w+)/gi)) expect(m[1]).toMatch(/^produc(ao_|oes$)/);
    for (const m of sql.matchAll(/create or replace function\s+(?:public\.)?(\w+)/gi)) expect(m[1]).toMatch(/^producao_/);
  });

  it("as funções com os direitos do dono fixam o search_path", () => {
    const comDireitos = sql
      .split(/create or replace function /)
      .slice(1)
      .map((f) => f.slice(0, f.indexOf("$$")))
      .filter((cab) => /security definer/i.test(cab));
    expect(comDireitos.length).toBeGreaterThan(30);
    for (const cab of comDireitos) expect(cab, cab.slice(0, 50)).toMatch(/set search_path\s*=/i);
  });
});

it("a associação do setor não é nomeada em lado nenhum do código", () => {
  const nome = new RegExp("\\bA" + "PTA\\b");
  const ver = (dir: string): string[] =>
    readdirSync(join(RAIZ, dir), { withFileTypes: true }).flatMap((f) => {
      const cam = `${dir}/${f.name}`;
      if (f.isDirectory()) return ver(cam);
      return /\.(tsx?|jsx?|json|sql|html|md)$/.test(f.name) && nome.test(readFileSync(join(RAIZ, cam), "utf8")) ? [cam] : [];
    });
  expect(["app", "src", "supabase", "public", "api"].flatMap(ver)).toEqual([]);
});
