// Lembrete diário: as datas a agendar (lib/lembreteDatas.ts).
//
// Os casos são feitos à mão, em hora de LISBOA (o fuso fixa-se aqui em cima,
// antes de qualquer data ser criada): em 2026 a hora muda a 29/03 (01:00 →
// 02:00, o dia tem 23 h) e a 25/10 (02:00 → 01:00, o dia tem 25 h).
process.env.TZ = "Europe/Lisbon";

import { describe, expect, it } from "vitest";
import {
  andarHora,
  arrumarPreenchidos,
  avisoDaEdicaoDeHoras,
  chaveDia,
  diasQueContam,
  diferencas,
  eCampoDeHoras,
  eDoLembrete,
  horaOuOmissao,
  idDoLembrete,
  instanteDoId,
  lembretesAgendar,
  proximoDosIds,
  qualDia,
  lerHora,
} from "./lembreteDatas";

const H20 = { h: 20, m: 0 };
const dias = (l: { dia: string }[]) => l.map((a) => a.dia);

describe("o fuso dos testes", () => {
  it("é Lisboa (senão os casos de mudança de hora não provam nada)", () => {
    // 15/07 é hora de verão (UTC+1): 12:00 locais = 11:00 UTC
    expect(new Date(2026, 6, 15, 12).toISOString()).toBe("2026-07-15T11:00:00.000Z");
    // 15/01 é hora de inverno (UTC+0)
    expect(new Date(2026, 0, 15, 12).toISOString()).toBe("2026-01-15T12:00:00.000Z");
  });
});

describe("lembretesAgendar", () => {
  it("antes da hora: hoje e os 13 dias seguintes, às 20:00", () => {
    const agora = new Date(2026, 10, 19, 15, 0); // 19/11, 15:00
    const l = lembretesAgendar(agora, H20);
    expect(l).toHaveLength(14);
    expect(l[0].dia).toBe("2026-11-19");
    expect(l[13].dia).toBe("2026-12-02"); // 19/11 + 13 dias (novembro tem 30)
    for (const a of l) {
      expect(a.quando.getHours()).toBe(20);
      expect(a.quando.getMinutes()).toBe(0);
      expect(chaveDia(a.quando)).toBe(a.dia);
    }
  });

  it("hora já passada hoje: começa amanhã (13 lembretes, a janela acaba no mesmo dia)", () => {
    const agora = new Date(2026, 10, 19, 21, 5);
    const l = lembretesAgendar(agora, H20);
    expect(l).toHaveLength(13);
    expect(l[0].dia).toBe("2026-11-20");
    expect(l[12].dia).toBe("2026-12-02");
  });

  it("exatamente à hora: hoje já não conta (não se agenda para o passado)", () => {
    const l = lembretesAgendar(new Date(2026, 10, 19, 20, 0, 0, 0), H20);
    expect(l[0].dia).toBe("2026-11-20");
  });

  it("hoje já preenchido: salta hoje e mais nenhum", () => {
    const agora = new Date(2026, 10, 19, 15, 0);
    const l = lembretesAgendar(agora, H20, ["2026-11-19"]);
    expect(l).toHaveLength(13);
    expect(l[0].dia).toBe("2026-11-20");
  });

  it("dias preenchidos no meio da janela também ficam de fora", () => {
    const agora = new Date(2026, 10, 19, 15, 0);
    const l = lembretesAgendar(agora, H20, ["2026-11-21", "2026-11-18"]);
    expect(dias(l)).not.toContain("2026-11-21");
    expect(l).toHaveLength(13); // o 18 já tinha passado: não tira nada
  });

  it("virada do mês: 30/11 → 01/12", () => {
    const l = lembretesAgendar(new Date(2026, 10, 30, 9, 0), H20, [], 3);
    expect(dias(l)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
  });

  it("virada do ano: 31/12/2026 → 01/01/2027", () => {
    const l = lembretesAgendar(new Date(2026, 11, 31, 9, 0), H20, [], 3);
    expect(dias(l)).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(l[1].quando.getFullYear()).toBe(2027);
    expect(l[1].quando.getHours()).toBe(20);
  });

  it("fevereiro de 2028 (bissexto) tem 29", () => {
    const l = lembretesAgendar(new Date(2028, 1, 28, 9, 0), H20, [], 3);
    expect(dias(l)).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
  });

  it("29/03/2026 (o relógio adianta): continua às 20:00 locais, 23 h depois da véspera", () => {
    const l = lembretesAgendar(new Date(2026, 2, 28, 9, 0), H20, [], 3);
    expect(dias(l)).toEqual(["2026-03-28", "2026-03-29", "2026-03-30"]);
    // 28/03 20:00 é UTC+0 (20:00Z); 29/03 20:00 já é UTC+1 (19:00Z)
    expect(l[0].quando.toISOString()).toBe("2026-03-28T20:00:00.000Z");
    expect(l[1].quando.toISOString()).toBe("2026-03-29T19:00:00.000Z");
    expect((l[1].quando.getTime() - l[0].quando.getTime()) / 3600e3).toBe(23);
    expect(l[2].quando.toISOString()).toBe("2026-03-30T19:00:00.000Z");
  });

  it("25/10/2026 (o relógio atrasa): continua às 20:00 locais, 25 h depois da véspera", () => {
    const l = lembretesAgendar(new Date(2026, 9, 24, 9, 0), H20, [], 3);
    expect(dias(l)).toEqual(["2026-10-24", "2026-10-25", "2026-10-26"]);
    expect(l[0].quando.toISOString()).toBe("2026-10-24T19:00:00.000Z"); // UTC+1
    expect(l[1].quando.toISOString()).toBe("2026-10-25T20:00:00.000Z"); // UTC+0
    expect((l[1].quando.getTime() - l[0].quando.getTime()) / 3600e3).toBe(25);
  });

  it("uma hora que não existe (01:30 de 29/03) cai para a frente, como o relógio: 02:30", () => {
    const l = lembretesAgendar(new Date(2026, 2, 28, 9, 0), { h: 1, m: 30 }, [], 2);
    // 28/03 já passou a 01:30; fica a de 29/03
    expect(l).toHaveLength(1);
    expect(l[0].dia).toBe("2026-03-29");
    expect(l[0].quando.getHours()).toBe(2);
    expect(l[0].quando.getMinutes()).toBe(30);
    // 02:30 WEST = 01:30Z
    expect(l[0].quando.toISOString()).toBe("2026-03-29T01:30:00.000Z");
  });

  it("uma hora que existe duas vezes (01:30 de 25/10) dispara uma vez só, na primeira", () => {
    const l = lembretesAgendar(new Date(2026, 9, 24, 9, 0), { h: 1, m: 30 }, [], 3);
    const de25 = l.filter((a) => a.dia === "2026-10-25");
    expect(de25).toHaveLength(1);
    // a primeira 01:30 ainda é de verão (UTC+1) = 00:30Z
    expect(de25[0].quando.toISOString()).toBe("2026-10-25T00:30:00.000Z");
  });

  it("um lembrete por dia, sem repetidos, por ordem", () => {
    const l = lembretesAgendar(new Date(2026, 2, 20, 9, 0), { h: 23, m: 30 });
    expect(new Set(dias(l)).size).toBe(l.length);
    expect([...dias(l)].sort()).toEqual(dias(l));
  });

  it("o identificador traz o dia, a hora, a etiqueta (língua) e o instante", () => {
    const l = lembretesAgendar(new Date(2026, 10, 19, 6, 0), { h: 7, m: 30 }, [], 1, "pt");
    // Em novembro Lisboa está em UTC+0: 07:30 locais = 07:30Z
    expect(l[0].id).toBe(`lembrete-diario:2026-11-19T07:30|pt@${Date.UTC(2026, 10, 19, 7, 30)}`);
    expect(idDoLembrete("2026-11-19", H20)).toBe("lembrete-diario:2026-11-19T20:00");
  });
});

describe("lembrete de madrugada (antes das 06:00 é o fim do dia anterior)", () => {
  const H0030 = { h: 0, m: 30 };

  it("às 20:00 o dia de trabalho é o próprio dia", () => {
    const l = lembretesAgendar(new Date(2026, 10, 19, 15, 0), H20, [], 2);
    expect(l.map((a) => [a.dia, a.refere])).toEqual([
      ["2026-11-19", "2026-11-19"],
      ["2026-11-20", "2026-11-20"],
    ]);
  });

  it("00:30: o lembrete de 20/11 é o das horas de 19/11", () => {
    // 19/11 22:00: a das 00:30 de 19/11 já passou; a primeira é 20/11 00:30
    const l = lembretesAgendar(new Date(2026, 10, 19, 22, 0), H0030, [], 3);
    expect(l.map((a) => [a.dia, a.refere])).toEqual([
      ["2026-11-20", "2026-11-19"],
      ["2026-11-21", "2026-11-20"],
    ]);
    expect(l[0].quando.getHours()).toBe(0);
    expect(l[0].quando.getMinutes()).toBe(30);
  });

  it("00:30 e 19/11 preenchido às 22:00: o de 20/11 00:30 já não vem (o caso dos revisores)", () => {
    const l = lembretesAgendar(new Date(2026, 10, 19, 22, 0), H0030, ["2026-11-19"]);
    // 14 dias a partir de 19/11 (19..02/12): 19/11 00:30 já passou, 20/11 cala-se → 12
    expect(l).toHaveLength(12);
    expect(l[0].dia).toBe("2026-11-21");
    expect(l[0].refere).toBe("2026-11-20");
  });

  it("00:30 e 19/11 preenchido às 00:10 de 20/11: o de daí a 20 minutos cala-se", () => {
    const l = lembretesAgendar(new Date(2026, 10, 20, 0, 10), H0030, ["2026-11-19"], 2);
    expect(dias(l)).toEqual(["2026-11-21"]);
  });

  it("a fronteira: 05:30 ainda é a véspera, 06:00 já é o próprio dia", () => {
    const agora = new Date(2026, 10, 19, 3, 0);
    expect(lembretesAgendar(agora, { h: 5, m: 30 }, [], 1)[0].refere).toBe("2026-11-18");
    expect(lembretesAgendar(agora, { h: 6, m: 0 }, [], 1)[0].refere).toBe("2026-11-19");
  });

  it("a véspera atravessa o ano: 01/01/2027 00:30 é o lembrete de 31/12/2026", () => {
    const l = lembretesAgendar(new Date(2026, 11, 31, 9, 0), H0030, [], 2);
    expect(l.map((a) => [a.dia, a.refere])).toEqual([["2027-01-01", "2026-12-31"]]);
    expect(lembretesAgendar(new Date(2026, 11, 31, 9, 0), H0030, ["2026-12-31"], 2)).toEqual([]);
  });

  it("29/03/2026: a 01:30 que não existe (dispara 02:30) é o lembrete de 28/03", () => {
    const l = lembretesAgendar(new Date(2026, 2, 28, 9, 0), { h: 1, m: 30 }, [], 2);
    expect(l.map((a) => [a.dia, a.refere])).toEqual([["2026-03-29", "2026-03-28"]]);
    expect(lembretesAgendar(new Date(2026, 2, 28, 9, 0), { h: 1, m: 30 }, ["2026-03-28"], 2)).toEqual([]);
  });

  it("diasQueContam: hoje e ontem, também na virada do ano e em 29/02", () => {
    expect(diasQueContam(new Date(2027, 0, 1, 0, 10))).toEqual(["2027-01-01", "2026-12-31"]);
    expect(diasQueContam(new Date(2028, 2, 1, 23, 0))).toEqual(["2028-03-01", "2028-02-29"]);
    // 25/10/2026 tem 25 h: às 23:30 continua a ser 25/10
    expect(diasQueContam(new Date(2026, 9, 25, 23, 30))).toEqual(["2026-10-25", "2026-10-24"]);
  });
});

describe("diferencas", () => {
  const agora = new Date(2026, 10, 19, 15, 0);

  it("nada agendado: agenda tudo, não cancela nada", () => {
    const d = lembretesAgendar(agora, H20, [], 3);
    expect(diferencas([], d)).toEqual({ cancelar: [], agendar: d });
  });

  it("já está tudo certo: não mexe (abrir a app não refaz as notificações)", () => {
    const d = lembretesAgendar(agora, H20, [], 3);
    expect(diferencas(d.map((a) => a.id), d)).toEqual({ cancelar: [], agendar: [] });
  });

  it("hoje ficou preenchido: cancela só o de hoje", () => {
    const antes = lembretesAgendar(agora, H20, [], 3);
    const depois = lembretesAgendar(agora, H20, ["2026-11-19"], 3);
    expect(diferencas(antes.map((a) => a.id), depois)).toEqual({
      cancelar: [antes[0].id],
      agendar: [],
    });
    expect(antes[0].id.startsWith("lembrete-diario:2026-11-19T20:00")).toBe(true);
  });

  it("mudou a hora: cancela todos os da hora antiga e agenda os da nova", () => {
    const antes = lembretesAgendar(agora, H20, [], 2);
    const depois = lembretesAgendar(agora, { h: 21, m: 30 }, [], 2);
    const r = diferencas(antes.map((a) => a.id), depois);
    expect(r.cancelar).toEqual(antes.map((a) => a.id));
    expect(r.agendar).toEqual(depois);
  });

  it("mudou de fuso (rodagem nos Açores, UTC-1): as mesmas datas noutro instante são refeitas", () => {
    const antes = lembretesAgendar(agora, H20, [], 2);
    const tz = process.env.TZ;
    process.env.TZ = "Atlantic/Azores";
    try {
      const depois = lembretesAgendar(new Date(agora.getTime()), H20, [], 2);
      expect(dias(depois)).toEqual(dias(antes));
      // 20:00 nos Açores em novembro (UTC-1) = 21:00Z, uma hora depois das 20:00 de Lisboa
      expect(depois[0].quando.getTime() - antes[0].quando.getTime()).toBe(3600e3);
      const r = diferencas(antes.map((a) => a.id), depois);
      expect(r.cancelar).toEqual(antes.map((a) => a.id));
      expect(r.agendar).toEqual(depois);
    } finally {
      process.env.TZ = tz;
    }
  });

  it("nunca toca em notificações que não são do lembrete", () => {
    const r = diferencas(["outra-coisa", "expo-123"], []);
    expect(r.cancelar).toEqual([]);
    expect(eDoLembrete("outra-coisa")).toBe(false);
    expect(eDoLembrete("lembrete-diario:2026-11-19T20:00|pt@1795118400000")).toBe(true);
  });
});

describe("hora", () => {
  it("lerHora aceita HH:MM válidas e recusa o resto", () => {
    expect(lerHora("20:00")).toEqual({ h: 20, m: 0 });
    expect(lerHora("7:30")).toEqual({ h: 7, m: 30 });
    expect(lerHora("24:00")).toBeNull();
    expect(lerHora("20:60")).toBeNull();
    expect(lerHora("")).toBeNull();
    expect(lerHora(undefined)).toBeNull();
  });

  it("horaOuOmissao: guardada inválida volta às 20:00", () => {
    expect(horaOuOmissao("21:30")).toBe("21:30");
    expect(horaOuOmissao("lixo")).toBe("20:00");
    expect(horaOuOmissao(undefined)).toBe("20:00");
  });

  it("andarHora: passos de 30 min, a dar a volta à meia-noite", () => {
    expect(andarHora("20:00", 1)).toBe("20:30");
    expect(andarHora("20:00", -1)).toBe("19:30");
    expect(andarHora("23:30", 1)).toBe("00:00");
    expect(andarHora("00:00", -1)).toBe("23:30");
    expect(andarHora("20:10", 0)).toBe("20:00"); // arredonda ao passo
    expect(andarHora("lixo", 1)).toBe("20:30");
  });
});

describe("arrumarPreenchidos", () => {
  const agora = new Date(2026, 0, 1, 10, 0); // 01/01/2026: "ontem" é 31/12/2025

  it("guarda de ontem em diante, sem repetidos, por ordem", () => {
    expect(arrumarPreenchidos(["2026-01-01", "2025-12-30", "2025-12-31", "2026-01-01", "lixo", 3], agora)).toEqual([
      "2025-12-31",
      "2026-01-01",
    ]);
  });

  it("o que não é lista vira lista vazia", () => {
    expect(arrumarPreenchidos(null, agora)).toEqual([]);
    expect(arrumarPreenchidos("2026-01-01", agora)).toEqual([]);
  });
});

// "Próximo lembrete: …" nas Definições. 21/11/2026, 18:05 em Lisboa (inverno, UTC+0).
describe("proximoDosIds / qualDia", () => {
  const agora = new Date(2026, 10, 21, 18, 5);
  const hora = { h: 18, m: 30 };
  const hoje = new Date(2026, 10, 21, 18, 30); // 18:30 de 21/11 = 2026-11-21T18:30Z
  const amanha = new Date(2026, 10, 22, 18, 30);
  const ids = [idDoLembrete("2026-11-22", hora, "pt", amanha), idDoLembrete("2026-11-21", hora, "pt", hoje)];

  it("lê o instante do fim do identificador; o que não é nosso não tem", () => {
    // 2026-11-21T18:30:00Z = 1795285800000 ms (Date.UTC, à mão: ver abaixo)
    expect(Date.UTC(2026, 10, 21, 18, 30)).toBe(1795285800000);
    expect(instanteDoId(ids[1])).toBe(1795285800000);
    expect(instanteDoId("outra-app:1@1795285800000")).toBeNull();
    expect(instanteDoId("lembrete-diario:2026-11-21T18:30")).toBeNull(); // sem instante
  });

  it("o próximo é o mais cedo que ainda não passou, seja qual for a ordem", () => {
    expect(proximoDosIds(ids, agora)?.getTime()).toBe(hoje.getTime());
    // às 18:31 o de hoje já passou: o próximo é o de amanhã
    expect(proximoDosIds(ids, new Date(2026, 10, 21, 18, 31))?.getTime()).toBe(amanha.getTime());
    expect(proximoDosIds([], agora)).toBeNull();
    expect(proximoDosIds(["lembrete-teste:1@1795285800000"], agora)).toBeNull(); // o de teste não conta
  });

  it("hoje / amanhã / outro dia, pelo calendário local (também à volta do fim do ano)", () => {
    expect(qualDia(hoje, agora)).toBe("hoje");
    expect(qualDia(amanha, agora)).toBe("amanha");
    expect(qualDia(new Date(2026, 10, 23, 18, 30), agora)).toBe("outro");
    expect(qualDia(new Date(2027, 0, 1, 0, 30), new Date(2026, 11, 31, 23, 50))).toBe("amanha");
  });
});

describe("eCampoDeHoras", () => {
  it("só as células de hora contam como dia preenchido (não a descrição nem o dinheiro)", () => {
    for (const f of ["inicio", "fim", "refeicaoTrabalho"]) expect(eCampoDeHoras(f)).toBe(true);
    for (const f of ["descricao", "data", "salarioDia", "refeicao", undefined]) expect(eCampoDeHoras(f)).toBe(false);
  });
});

describe("o que uma edição de horas no editor da folha diz ao lembrete", () => {
  it("um turno ABERTO (início sem fim) não é um dia preenchido: desfaz o aviso", () => {
    // acertou-se a Entrada de um dia que ainda não tem Saída
    expect(avisoDaEdicaoDeHoras("inicio", { inicio: "08:30", fim: "" })).toBe("desnotar");
    // apagou-se a Saída (ou mexeu-se na refeição) de um dia aberto
    expect(avisoDaEdicaoDeHoras("fim", { inicio: "08:30", fim: "" })).toBe("desnotar");
    expect(avisoDaEdicaoDeHoras("refeicaoTrabalho", { inicio: "08:30" })).toBe("desnotar");
  });

  it("tudo o resto fica como sempre: uma edição de horas conta como dia preenchido", () => {
    expect(avisoDaEdicaoDeHoras("fim", { inicio: "08:30", fim: "19:00" })).toBe("notar");
    expect(avisoDaEdicaoDeHoras("inicio", { inicio: "08:30", fim: "19:00" })).toBe("notar");
    expect(avisoDaEdicaoDeHoras("inicio", { inicio: "", fim: "" })).toBe("notar");
    expect(avisoDaEdicaoDeHoras("inicio", undefined)).toBe("notar");
  });

  it("um campo que não é de horas não diz nada", () => {
    expect(avisoDaEdicaoDeHoras("descricao", { inicio: "08:30", fim: "" })).toBeNull();
    expect(avisoDaEdicaoDeHoras("data", { inicio: "08:30", fim: "19:00" })).toBeNull();
    expect(avisoDaEdicaoDeHoras(undefined, { inicio: "08:30", fim: "" })).toBeNull();
  });
});
