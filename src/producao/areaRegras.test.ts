import { describe, expect, it } from "vitest";

import { areaDaConta, caminhoNovo, eDaProdutora, eDoTecnico } from "./areaRegras";

const conta = (area?: unknown) => ({ id: "eu", user_metadata: area === undefined ? {} : { area } });

describe("em que lado está a conta", () => {
  it("uma conta de técnico nunca tem lado: nada muda para ela", () => {
    expect(areaDaConta(null, conta())).toBeNull();
    expect(areaDaConta(undefined, { id: "eu" })).toBeNull();
    expect(areaDaConta(null, conta("outra coisa"))).toBeNull();
  });
  it("o que está no aparelho é mais recente do que o que veio com a sessão", () => {
    expect(areaDaConta({ uid: "eu", area: "tecnico" }, conta("produtora"))).toBe("tecnico");
  });
  it("o que outra conta deixou no aparelho não conta", () => {
    expect(areaDaConta({ uid: "outra", area: "produtora" }, conta())).toBeNull();
    expect(areaDaConta({ uid: "outra", area: "tecnico" }, conta("produtora"))).toBe("produtora");
  });
});

describe("caminhos", () => {
  it("de quem é cada um", () => {
    expect(["/produtoras", "/produtoras/nova", "/producoes/ver"].map(eDaProdutora)).toEqual([true, true, true]);
    expect(["/produtorasx", "/projects", "/maquete/producoes"].map(eDaProdutora)).toEqual([false, false, false]);
    expect(["/projects/1", "/dashboard", "/profiles", "/profile", "/hoje"].map(eDoTecnico)).toEqual([true, true, true, true, true]);
    expect(["/", "/settings", "/convite", "/enviar", "/produtoras"].map(eDoTecnico)).toEqual([false, false, false, false, false]);
  });
  it("os endereços antigos passam para os novos, com o resto igual", () => {
    expect(caminhoNovo("/producoes")).toBe("/produtoras");
    expect(caminhoNovo("/producoes/ver?id=a%20b&x=1")).toBe("/produtoras/ver?id=a%20b&x=1");
    expect(caminhoNovo("/producoes?x=1")).toBe("/produtoras?x=1");
    expect(caminhoNovo("/convite?c=ABCDEF")).toBe("/convite?c=ABCDEF");
    expect(caminhoNovo("/producoesx")).toBe("/producoesx");
  });
});
