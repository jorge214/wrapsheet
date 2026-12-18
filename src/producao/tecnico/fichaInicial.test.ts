// src/producao/tecnico/fichaInicial.test.ts
import { expect, it } from "vitest";

import { fichaInicial } from "./fichaInicial";

const faturacao = { nomeFiscal: "Ana Ribeiro", morada: "Rua A, Lisboa", isento53: true, dispensaRetencao: false, taxaRetencao: 25 };
const comFicha = { id: "a", nome: "Ana", nif: "999999990", iban: "PT50 1", faturacao };

it("abre com a ficha do próprio perfil", () => {
  expect(fichaInicial(comFicha, [comFicha])).toMatchObject({ ficha: { nif: "999999990", nomeFiscal: "Ana Ribeiro", isento53: true } });
});

it("sem ficha neste perfil, vem a do outro, mas o NIF e o IBAN que ele já tinha ficam", () => {
  const novo = { id: "b", nome: "Ana", nif: " 123 ", iban: "" };
  const { ficha, de } = fichaInicial(novo, [novo, comFicha]);
  expect(de?.id).toBe("a");
  expect(ficha).toMatchObject({ nif: "123", iban: "PT50 1", morada: "Rua A, Lisboa", taxaRetencao: 25 });
});

it("sem ficha nenhuma na conta, as perguntas ficam por responder e a taxa é a de omissão", () => {
  const { ficha, de } = fichaInicial({ id: "b" }, [{ id: "b" }]);
  expect(de).toBeUndefined();
  expect(ficha).toMatchObject({ isento53: undefined, dispensaRetencao: undefined, taxaRetencao: 23, nif: undefined });
});
