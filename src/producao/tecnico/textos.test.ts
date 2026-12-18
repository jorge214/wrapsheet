// src/producao/tecnico/textos.test.ts
//
// Os textos do lado do técnico existem em duas línguas, e um que falte só se
// descobre no telemóvel de alguém.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import en from "../../i18n/producao.en.json";
import pt from "../../i18n/producao.pt.json";
import { CODIGOS_ERRO } from "../repo";

type Textos = { [k: string]: string | Textos };
const folhas = (o: Textos, antes = ""): [string, string][] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [[antes + k, v] as [string, string]] : folhas(v, `${antes}${k}.`)));
const PT = new Map(folhas(pt as Textos)), EN = new Map(folhas(en as Textos));
const valores = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("português e inglês", () => {
  it("têm as mesmas chaves, todas com texto", () => {
    expect([...EN.keys()].sort()).toEqual([...PT.keys()].sort());
    for (const [k, v] of [...PT, ...EN]) expect(v.trim(), k).not.toBe("");
  });
  it("têm os mesmos {{valores}}", () => {
    for (const [k, v] of PT) expect(valores(EN.get(k) ?? ""), k).toEqual(valores(v));
  });
  it("há uma frase para cada erro", () => {
    for (const c of CODIGOS_ERRO) expect([PT.has(`erros.${c}`), EN.has(`erros.${c}`)], c).toEqual([true, true]);
  });
});

it("as chaves que os ecrãs pedem existem", () => {
  const codigo = readdirSync(__dirname).filter((f) => f.endsWith(".tsx")).map((f) => readFileSync(join(__dirname, f), "utf8")).join("\n");
  const pedidas = [...codigo.matchAll(/["'`]((?:comum|convite|enviar|despesas|ficha|faturar|faixa)\.[a-zA-Z0-9_]+)["'`]/g)].map((m) => m[1]);
  expect(pedidas.length).toBeGreaterThan(5);
  for (const k of pedidas) expect(PT.has(k), k).toBe(true);
});

describe("as regras dos textos", () => {
  it("sem valores em euros sugeridos e sem travessões", () => {
    for (const [k, v] of [...PT, ...EN]) expect(v, k).not.toMatch(/\d\s*€|€\s*\d|—/);
  });
  it("trata-se a pessoa por tu", () => {
    for (const [k, v] of PT) expect(v, k).not.toMatch(/você|\b(escreva|clique|carregue|preencha|escolha|confirme|seu|sua)\b/i);
  });
});
