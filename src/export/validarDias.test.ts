// src/export/validarDias.test.ts
//
// O que impede uma folha de sair em PDF ou de ser enviada a uma produção. As
// frases são as da app em português.
import { describe, expect, it } from "vitest";

import pt from "../i18n/pt.json";
import { parseTimeToMinutes, problemasDosDias } from "./validarDias";

const t = (k: string, o: Record<string, unknown> = {}) =>
  String((pt as Record<string, unknown>)[k] ?? o.defaultValue ?? k).replace(/\{\{(\w+)\}\}/g, (_, x) => String(o[x] ?? ""));
const dia = (o: object = {}) => ({
  data: "2026-11-23", inicio: "08:00", fim: "18:00", refeicaoTrabalho: "00:00", jantarTrabalho: "00:00", diaSemTrabalho: false, ...o,
});
const ver = (o: object, cinema = false) => problemasDosDias([dia(o)], cinema, t);

it("as horas escrevem-se HH:MM", () => {
  expect(parseTimeToMinutes("08:30")).toBe(510);
  expect(parseTimeToMinutes(" 8:05 ")).toBe(485);
  for (const s of ["", "24:00", "12:60", "8h30", "0830"]) expect(parseTimeToMinutes(s)).toBeNull();
});

describe("problemas dos dias", () => {
  it("um dia normal e um que passa da meia-noite podem sair", () => {
    expect(ver({})).toEqual([]);
    expect(ver({ inicio: "18:00", fim: "03:00" })).toEqual([]);
  });

  it("diz qual é o dia e o que está mal", () => {
    const [e] = ver({ inicio: "25:00" });
    expect(e).toContain("2026-11-23");
    expect(e).toContain("25:00");
    expect(ver({ inicio: "08:00", fim: "08:00" })).toHaveLength(1);
    expect(ver({ refeicaoTrabalho: "x", jantarTrabalho: "y" })).toHaveLength(2);
  });

  it("um dia sem trabalho não se valida; um por acabar trava a folha", () => {
    expect(ver({ diaSemTrabalho: true, inicio: "", fim: "" })).toEqual([]);
    expect(ver({ fim: "" })).toHaveLength(1);
  });

  it("no cinema, uma folga sem horas é descanso; um dia normal sem horas não", () => {
    expect(ver({ folga: true, inicio: "", fim: "" }, true)).toEqual([]);
    expect(ver({ inicio: "", fim: "" }, true)).toHaveLength(1);
  });
});
