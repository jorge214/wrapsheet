import { describe, expect, it } from "vitest";
import { deveSincronizar } from "./quandoSincronizar";

describe("deveSincronizar", () => {
  const base = { uid: "ana", agora: 100_000 };
  it("a mesma conta, no máximo de 30 em 30 segundos", () => {
    expect(deveSincronizar({ ...base, donoLocal: "ana", ultima: 70_001 })).toBe(false);
    expect(deveSincronizar({ ...base, donoLocal: "ana", ultima: 70_000 })).toBe(true);
  });
  it("sair e voltar a entrar logo a seguir descarrega: sair apagou os dados e o dono", () => {
    expect(deveSincronizar({ ...base, donoLocal: null, ultima: 95_000 })).toBe(true);
  });
  it("outra conta não espera", () => {
    expect(deveSincronizar({ ...base, donoLocal: "rui", ultima: 95_000 })).toBe(true);
  });
});
