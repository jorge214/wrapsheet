import { describe, expect, it } from "vitest";
import { esperaPorMaisTeclas } from "./envioDaFolha";

describe("o envio da folha para a cloud: com atraso ou já", () => {
  it("ecrã com foco: espera pela pausa de escrita, com ou sem o editor aberto", () => {
    expect(esperaPorMaisTeclas(true, false)).toBe(true);
    expect(esperaPorMaisTeclas(true, true)).toBe(true);
  });

  it("sem foco e com o editor FECHADO: não vêm mais teclas, vai já", () => {
    expect(esperaPorMaisTeclas(false, false)).toBe(false);
  });

  it("sem foco mas com o editor ainda aberto por cima (lembrete tocado a meio da escrita): continua a esperar", () => {
    // sem isto, cada tecla subia sozinha para a cloud
    expect(esperaPorMaisTeclas(false, true)).toBe(true);
  });
});
