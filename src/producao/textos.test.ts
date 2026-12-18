// src/producao/textos.test.ts
//
// Os textos da Produção: as duas línguas dizem as mesmas coisas, cada erro tem
// a sua frase e nenhum ecrã pede uma chave que não existe (o i18next mostrava a
// chave em vez do texto).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import en from "../i18n/producao.en.json";
import pt from "../i18n/producao.pt.json";
import { ESTADOS, ROTULO_ESTADO } from "./estados";
import { CODIGOS_ERRO } from "./repo";

const RAIZ = join(__dirname, "..", "..");

function folhas(o: object, antes = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === "object") for (const [k2, v2] of folhas(v, `${antes}${k}.`)) out.set(k2, v2);
    else out.set(antes + k, String(v));
  }
  return out;
}
const PT = folhas(pt);
const EN = folhas(en);
const valores = (s: string) => [...s.matchAll(/\{\{\s*(\w+)/g)].map((m) => m[1]).sort();

const ficheiros = (dir: string): string[] =>
  readdirSync(join(RAIZ, dir), { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? ficheiros(`${dir}/${f.name}`) : /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [`${dir}/${f.name}`] : []
  );

describe("as duas línguas", () => {
  it("têm as mesmas chaves, com os mesmos valores lá dentro, e nenhuma vazia", () => {
    expect([...EN.keys()].sort()).toEqual([...PT.keys()].sort());
    for (const [k, v] of PT) {
      expect(valores(EN.get(k)!), k).toEqual(valores(v));
      expect(v.trim() && EN.get(k)!.trim(), k).toBeTruthy();
    }
  });

  it("o português trata por tu", () => {
    for (const [k, v] of PT) expect(v, k).not.toMatch(/\b(você|vocês|escreva|carregue|escolha|confirme|envie|preencha|guarde|peça)\b/i);
  });
});

describe("os erros e os estados", () => {
  it("cada código de erro tem uma frase", () => {
    for (const c of CODIGOS_ERRO) expect(PT.has(`erros.${c}`), c).toBe(true);
  });

  it("a base de dados só devolve códigos que a app conhece", () => {
    const pasta = join(RAIZ, "supabase", "migrations");
    const sql = readdirSync(pasta).filter((f) => /^00\d\d_producao_/.test(f)).map((f) => readFileSync(join(pasta, f), "utf8")).join("\n");
    const codigos = new Set([...sql.matchAll(/producao_erro\('(\w+)'\)/g)].map((m) => m[1]));
    expect(codigos.size).toBeGreaterThan(20);
    for (const c of codigos) expect(CODIGOS_ERRO as readonly string[], c).toContain(c);
  });

  it("os estados chamam-se o mesmo nos dois lados", () => {
    for (const e of ESTADOS) expect(PT.get(`estado.${e}`)).toBe(ROTULO_ESTADO[e]);
  });
});

it("todas as chaves pedidas pelos ecrãs existem", () => {
  const faltam: string[] = [];
  for (const f of [...ficheiros("src/producao"), ...ficheiros("src/ui"), ...ficheiros("app")]) {
    const txt = readFileSync(join(RAIZ, f), "utf8");
    // Na app pede-se `producao.x.y`; nos ecrãs da Produção, `x.y` (useProducao)
    for (const m of txt.matchAll(/\bt\(\s*"producao\.([\w.]+)"/g)) if (!PT.has(m[1])) faltam.push(`${f}: ${m[1]}`);
    if (/useProducao\(\)/.test(txt) && !/useTranslation\(\)/.test(txt))
      for (const m of txt.matchAll(/\bt\(\s*"([\w.]+)"/g)) if (!PT.has(m[1])) faltam.push(`${f}: ${m[1]}`);
  }
  expect(faltam).toEqual([]);
});
