// src/producao/nomes.test.ts
import { describe, expect, it } from "vitest";

import { envioTeste, folhaTeste, lugarTeste } from "./exemplosDeTeste";
import { aceitePorOutra, podeSerAMesma } from "./nomes";

describe("o convite era para esta pessoa?", () => {
  it("não liga a maiúsculas, acentos, espaços nem nomes do meio", () => {
    for (const [a, b] of [["Ana Ribeiro", " ana  RIBEIRO "], ["João Sá", "Joao Sa"], ["Ana Ribeiro", "Ana Maria Ribeiro"], ["Ana", "Ana Ribeiro"], ["Rui D'Ávila", "rui d avila"]])
      expect(podeSerAMesma(a, b), `${a} / ${b}`).toBe(true);
  });
  it("sem nome escrito, não pergunta nada", () => {
    expect(podeSerAMesma(null, "Rui Pinto")).toBe(true);
    expect(podeSerAMesma("Ana", "  ")).toBe(true);
  });
  it("nomes diferentes são diferentes, mesmo com o primeiro igual", () => {
    expect(podeSerAMesma("Ana Ribeiro", "Rui Pinto")).toBe(false);
    expect(podeSerAMesma("Ana Ribeiro", "Ana Costa")).toBe(false);
  });
});

describe("o aviso à produtora", () => {
  const folha = envioTeste(folhaTeste([], { salarioDia: 200, nome: "Rui Pinto" }));
  it("diz quem aceitou no lugar de outra pessoa, antes e depois de enviar", () => {
    expect(aceitePorOutra(lugarTeste("aceite", null, { nome: "Ana Ribeiro", aceitePor: "Rui Pinto" }))).toBe("Rui Pinto");
    expect(aceitePorOutra(lugarTeste("enviada", folha, { nome: "Ana Ribeiro" }))).toBe("Rui Pinto");
  });
  it("cala-se quando bate certo, sem nome, já aprovada ou com o convite fechado", () => {
    expect(aceitePorOutra(lugarTeste("aceite", null, { nome: "rui", aceitePor: "Rui Pinto" }))).toBeNull();
    expect(aceitePorOutra(lugarTeste("aceite", null, { nome: "Ana Ribeiro" }))).toBeNull(); // aceite numa app antiga
    expect(aceitePorOutra(lugarTeste("aprovada", folha, { nome: "Ana Ribeiro" }))).toBeNull();
    expect(aceitePorOutra(lugarTeste("enviada", folha, { nome: "Ana Ribeiro", conviteFechado: true }))).toBeNull();
  });
});
