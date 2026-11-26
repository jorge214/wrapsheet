import { describe, expect, it } from "vitest";
import { calcProject } from "../calc/project";
import { andarData } from "./registoHoje";
import { novaFolga, novoDia } from "./novoDia";
import type { Dia } from "./projects";
import {
  aplicarAnulacao,
  aplicarRegisto,
  classificarRegisto,
  focarData,
  inserirPorData,
  linhaDeNascenca,
  mascararHora,
  necessidadeDoRegisto,
  normalizarHora,
  type EscolhaNascenca,
} from "./registoHoje";

// Registo rápido (/hoje): os defeitos confirmados na revisão de 25/11/2026.
// Tudo em hora LOCAL do aparelho, como em registoHoje.test.ts.
//
// Calendário: 24/11/2026 é terça ("ontem"), 25/11 quarta ("hoje").

const em = (ano: number, mes: number, d: number, h: number, mi: number, s = 0) => new Date(ano, mes - 1, d, h, mi, s);
const HOJE = "2026-11-25";
const ONTEM = "2026-11-24";

const dia = (data: string, inicio: string, fim: string, extra: Partial<Dia> = {}): Dia => ({
  ...novoDia(data, { descricao: "Filmagem", inicio, fim }),
  ...extra,
});

// Publicidade, região Portugal: salário 220 €/dia para 11 h → hora 20 €;
// HE-A da 12.ª à 18.ª hora a × 1,5 = 30 €/h; HE-B da 19.ª em diante a × 2 = 40 €/h;
// HR (descanso < 10 h) a × 3 = 60 €/h.
function publicidade(dias: Dia[], extra: Record<string, unknown> = {}) {
  return {
    id: "p1",
    profileId: "perfil-1",
    updatedAt: "2026-11-24T18:00:00.000Z",
    projeto: { titulo: "Anúncio", filme: "", produtora: "", mes: 11, ano: 2026 },
    tabela: {
      salarioDia: 220, H_dia: 11, descanso_min: 11, limiar_A: 11, limiar_B: 18, limiar_HR: 10,
      multHEA: 1.5, multHEB: 2, multHR: 3,
      ajudas: { refeicao: 0, viatura: 0, material: 0, telefone: 0, perDiem: 0 },
    },
    fiscal: { IRS_percent: 0, IVA_percent: 0 },
    dias,
    ...extra,
  };
}

// Cinema, semana de 5 dias (segunda a sexta + 2 folgas), 1250 €/semana
function cinema(segunda: string) {
  const dias: Dia[] = [];
  for (let i = 0; i < 7; i++) {
    const data = andarData(segunda, i);
    dias.push(i >= 5 ? novaFolga(data, "FOLGA") : novoDia(data, { descricao: "Filmagem", cinema: true, regiaoPT: true }));
  }
  return {
    id: "c1",
    formato: "cinema" as const,
    profileId: "perfil-1",
    updatedAt: "2026-11-20T18:00:00.000Z",
    projeto: { titulo: "Longa", filme: "", produtora: "", mes: 11, ano: 2026 },
    tabela: {
      salarioSemana: 1250, diasSemana: 5, horasBase: 10, descansoSemanal_h: 60, multFolga: 2,
      H_dia: 11, descanso_min: 11, limiar_A: 11, limiar_B: 18, limiar_HR: 10, multHEA: 1.5, multHEB: 2, multHR: 2.5,
    },
    fiscal: { IRS_percent: 0, IVA_percent: 0 },
    dias,
  };
}

const ctx = (agora: Date, extra: { linhaDeNascenca?: EscolhaNascenca } = {}) => ({ agora, descricao: "Filmagem", regiaoPT: true, ...extra });

/* ───────────────────────── A linha de nascença ───────────────────────── */

describe("a folha só tem a linha com que nasceu, de outro dia", () => {
  // A folha foi criada a 24/11: nasceu com UMA linha, 24/11 08:00–18:00.
  const nascida = () => publicidade([dia(ONTEM, "08:00", "18:00")]);
  const as0812 = em(2026, 11, 25, 8, 12);
  const pergunta = { tipo: "linha_de_nascenca", data: ONTEM, inicio: "08:00", fim: "18:00" };

  it("a Entrada do dia seguinte pergunta primeiro: usar esse dia ou acrescentar outro", () => {
    const folha = nascida();
    const foco = focarData(folha, HOJE);
    expect(foco.estado).toBe("falta");
    expect(linhaDeNascenca(folha, HOJE)).toBe(folha.dias[0]);
    expect(necessidadeDoRegisto(folha, foco, { tipo: "entrada" }, as0812)).toEqual({ tipo: "confirmar", criaLinha: true, confirmacoes: [pergunta] });
    // o acerto à mão que cria a linha também
    expect(necessidadeDoRegisto(folha, foco, { tipo: "manual", inicio: "08:10", fim: "19:00" }, as0812)).toEqual({
      tipo: "confirmar", criaLinha: true, confirmacoes: [pergunta],
    });
  });

  it("'Acrescentar outro dia': cria a linha de hoje e a de nascença fica — e é paga (220 €)", () => {
    const folha = nascida();
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(as0812, { linhaDeNascenca: "acrescentar" }))!;
    expect(e.criada).toBe(true);
    expect(e.projeto.dias.map((d) => [d.data, d.inicio, d.fim])).toEqual([[ONTEM, "08:00", "18:00"], [HOJE, "08:12", ""]]);
    expect(e.projeto.dias[0]).toBe(folha.dias[0]);
    // 24/11: 10 h = o dia, 220 €; 25/11: turno aberto, 0 € até haver Saída → 220 €
    const c = calcProject(e.projeto);
    expect(c.calc[0].totalDia).toBe(220);
    expect(c.calc[1].totalDia).toBe(0);
    expect(c.totais.ValorBruto).toBe(220);
    // sem resposta nenhuma (quem chama aplicarRegisto direto) é o mesmo: cria
    expect(aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(as0812))!.projeto.dias).toHaveLength(2);
  });

  it("'Usar esse dia': a linha de nascença passa a ser a de hoje — a folha continua com UM dia", () => {
    const folha = nascida();
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(as0812, { linhaDeNascenca: "usar" }))!;
    expect(e.criada).toBe(false);
    expect(e.indice).toBe(0);
    expect(e.projeto.dias).toHaveLength(1);
    // só mudaram a data, as horas e a marca; o resto da linha é o que era
    expect(e.linha).toEqual({ ...folha.dias[0], data: HOJE, inicio: "08:12", fim: "", registo: { entradaEm: as0812.toISOString() } });
    expect(folha.dias[0].data).toBe(ONTEM); // a folha que entrou não foi mexida
    // 25/11 aberto: 0 € até haver Saída (e não os 220 € do 24 que ninguém trabalhou)
    expect(calcProject(e.projeto).totais.ValorBruto).toBe(0);

    // a Saída às 18:12 fecha 10 h: 220 € — um dia, não dois
    const s = aplicarRegisto(e.projeto, focarData(e.projeto, HOJE), { tipo: "saida" }, ctx(em(2026, 11, 25, 18, 12)))!;
    expect(calcProject(s.projeto).totais.ValorBruto).toBe(220);
    // com "acrescentar" e a mesma Saída seriam dois dias: 440 €
    const dois = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(as0812, { linhaDeNascenca: "acrescentar" }))!;
    const doisFechados = aplicarRegisto(dois.projeto, focarData(dois.projeto, HOJE), { tipo: "saida" }, ctx(em(2026, 11, 25, 18, 12)))!;
    expect(calcProject(doisFechados.projeto).totais.ValorBruto).toBe(440);
  });

  it("'Usar esse dia' com as horas escritas à mão; e o Anular repõe a linha como nasceu, com a data dela", () => {
    const folha = nascida();
    const acao = { tipo: "manual", inicio: "07:30", fim: "19:00" } as const;
    const e = aplicarRegisto(folha, focarData(folha, HOJE), acao, ctx(as0812, { linhaDeNascenca: "usar" }))!;
    expect(e.linha).toMatchObject({ data: HOJE, inicio: "07:30", fim: "19:00", registo: { entradaEm: as0812.toISOString(), saidaEm: as0812.toISOString() } });
    expect(e.anular.anterior).toBe(folha.dias[0]);
    const a = aplicarAnulacao(e.projeto, e.anular);
    if (a.estado !== "ok") throw new Error("devia anular");
    expect(a.projeto.dias).toEqual(folha.dias);
  });

  it("com DUAS linhas a pergunta já não se faz", () => {
    const folha = publicidade([dia("2026-11-23", "08:00", "18:00"), dia(ONTEM, "08:00", "18:00")]);
    expect(linhaDeNascenca(folha, HOJE)).toBeNull();
    expect(necessidadeDoRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, as0812)).toEqual({ tipo: "direto", criaLinha: true });
    // nem "usar" muda alguma coisa: cria a linha
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(as0812, { linhaDeNascenca: "usar" }))!;
    expect(e.criada).toBe(true);
    expect(e.projeto.dias).toHaveLength(3);
  });

  it("uma linha em que alguém mexeu não é 'de nascença': outras horas, a marca do registo, dia sem trabalho", () => {
    for (const unica of [
      dia(ONTEM, "08:00", "19:30"),
      dia(ONTEM, "08:00", "18:00", { registo: { entradaEm: "E", saidaEm: "S" } }),
      dia(ONTEM, "08:00", "", { registo: { entradaEm: "E" } }),
      dia(ONTEM, "08:00", "18:00", { diaSemTrabalho: true }),
    ]) {
      const folha = publicidade([unica]);
      expect(linhaDeNascenca(folha, HOJE)).toBeNull();
      expect(necessidadeDoRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, as0812)).toEqual({ tipo: "direto", criaLinha: true });
    }
  });

  it("a linha de nascença É a de hoje: não se cria nada, a Entrada escreve-se nela sem perguntar", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00")]);
    expect(linhaDeNascenca(folha, HOJE)).toBeNull();
    expect(necessidadeDoRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, as0812)).toEqual({ tipo: "direto", criaLinha: false });
  });

  it("folha de outro mês: as duas perguntas, primeiro a do mês", () => {
    const folha = publicidade([dia("2026-10-30", "08:00", "18:00")], { projeto: { titulo: "Anúncio", filme: "", produtora: "", mes: 10, ano: 2026 } });
    expect(necessidadeDoRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, as0812)).toEqual({
      tipo: "confirmar", criaLinha: true,
      confirmacoes: [
        { tipo: "outro_mes", data: HOJE, mes: 10, ano: 2026 },
        { tipo: "linha_de_nascenca", data: "2026-10-30", inicio: "08:00", fim: "18:00" },
      ],
    });
  });

  it("cinema: nunca (a folha nasce com a semana toda e não se criam linhas)", () => {
    const semana = cinema("2026-11-16");
    expect(linhaDeNascenca(semana, HOJE)).toBeNull();
    expect(necessidadeDoRegisto(semana, focarData(semana, HOJE), { tipo: "entrada" }, as0812)).toEqual({ tipo: "impedido", motivo: "fora_da_semana" });
  });

  it("o que não chega a criar a linha não pergunta (Entrada noutro dia: pede a hora)", () => {
    const folha = nascida();
    expect(necessidadeDoRegisto(folha, focarData(folha, "2026-11-26"), { tipo: "entrada" }, as0812)).toEqual({ tipo: "pedir_hora", motivo: "outro_dia", minutos: null });
  });
});

/* ───────────────────────── A Saída que ficou por marcar ───────────────────────── */

describe("'Saída agora' de manhã numa linha de ontem", () => {
  const ontemAs = (inicio: string) => publicidade([dia(ONTEM, inicio, "", { registo: { entradaEm: "E" } })]);

  it("Entrada ontem às 13:00, hoje às 08:00: pergunta, com a conta feita (19h00)", () => {
    const folha = ontemAs("13:00");
    const foco = focarData(folha, ONTEM);
    const agora = em(2026, 11, 25, 8, 0);
    // 13:00 → 24:00 = 11 h; + 08:00 = 19 h = 1140 min (menos do que as 20 h: as regras da linha deixavam gravar)
    expect(classificarRegisto(folha, foco, { tipo: "saida" }, agora)).toEqual({ tipo: "direto", criaLinha: false });
    expect(necessidadeDoRegisto(folha, foco, { tipo: "saida" }, agora)).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "saida_de_ontem", data: ONTEM, inicio: "13:00", minutos: 1140 }],
    });
    // O que um toque escrevia sem a pergunta: 13:00–08:00 = 19 h.
    //   o dia (11 h) 220 €; HE-A da 12.ª à 18.ª hora = 7 h × 30 € = 210 €;
    //   HE-B a 19.ª hora = 1 h × 40 € = 40 € → 250 € de horas extra que ninguém fez; 470 € o dia
    const e = aplicarRegisto(folha, foco, { tipo: "saida" }, ctx(agora))!;
    const c = calcProject(e.projeto).calc[0];
    expect(c.HT_min).toBe(1140);
    expect(c.HEA_valor).toBe(210);
    expect(c.HEB_valor).toBe(40);
    expect(c.totalDia).toBe(470);
  });

  it("rodagem de noite: 19:00 → 05:30 continua a gravar com um toque", () => {
    const folha = ontemAs("19:00");
    // antes das 06:00 ainda é a noite de trabalho de ontem
    expect(necessidadeDoRegisto(folha, focarData(folha, ONTEM), { tipo: "saida" }, em(2026, 11, 25, 5, 30))).toEqual({ tipo: "direto", criaLinha: false });
    expect(necessidadeDoRegisto(folha, focarData(folha, ONTEM), { tipo: "saida" }, em(2026, 11, 25, 5, 59))).toEqual({ tipo: "direto", criaLinha: false });
  });

  it("19:00 → 07:00 já pergunta (das 06:00 em diante): 12h00", () => {
    const folha = ontemAs("19:00");
    // 19:00 → 24:00 = 5 h; + 07:00 = 12 h = 720 min
    expect(necessidadeDoRegisto(folha, focarData(folha, ONTEM), { tipo: "saida" }, em(2026, 11, 25, 7, 0))).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "saida_de_ontem", data: ONTEM, inicio: "19:00", minutos: 720 }],
    });
    // às 06:00 em ponto também: 11 h = 660 min
    expect(necessidadeDoRegisto(folha, focarData(folha, ONTEM), { tipo: "saida" }, em(2026, 11, 25, 6, 0))).toMatchObject({
      tipo: "confirmar", confirmacoes: [{ tipo: "saida_de_ontem", minutos: 660 }],
    });
  });

  it("a linha de HOJE não pergunta, a qualquer hora", () => {
    const folha = publicidade([dia(HOJE, "06:30", "", { registo: { entradaEm: "E" } })]);
    expect(necessidadeDoRegisto(folha, focarData(folha, HOJE), { tipo: "saida" }, em(2026, 11, 25, 19, 0))).toEqual({ tipo: "direto", criaLinha: false });
  });

  it("junta-se à pergunta que a linha já pedia (horas escritas à mão), depois dela", () => {
    // ontem 13:00–20:00 escritas à mão na folha; hoje às 08:00, "Saída agora"
    const folha = publicidade([dia(ONTEM, "13:00", "20:00")]);
    expect(necessidadeDoRegisto(folha, focarData(folha, ONTEM), { tipo: "saida" }, em(2026, 11, 25, 8, 0))).toEqual({
      tipo: "confirmar", criaLinha: false,
      confirmacoes: [{ tipo: "substituir", inicio: "13:00", fim: "20:00" }, { tipo: "saida_de_ontem", data: ONTEM, inicio: "13:00", minutos: 1140 }],
    });
  });

  it("acima das 20 h continua a pedir a hora (não é uma pergunta de sim ou não)", () => {
    const folha = ontemAs("08:00");
    // 08:00 → 10:00 do dia seguinte = 26 h = 1560 min
    expect(necessidadeDoRegisto(folha, focarData(folha, ONTEM), { tipo: "saida" }, em(2026, 11, 25, 10, 0))).toEqual({ tipo: "pedir_hora", motivo: "turno_longo", minutos: 1560 });
  });

  it("'escrever a hora' (o acerto à mão) não passa por esta pergunta", () => {
    const folha = ontemAs("13:00");
    expect(necessidadeDoRegisto(folha, focarData(folha, ONTEM), { tipo: "manual", inicio: "13:00", fim: "21:30" }, em(2026, 11, 25, 8, 0))).toEqual({ tipo: "direto", criaLinha: false });
  });
});

describe("acerto à mão: mudar a Entrada MARCADA de um dia que não é hoje pergunta", () => {
  const agora = em(2026, 11, 25, 8, 0);

  it("a linha de ontem, com a Entrada marcada às 13:00: escrever outra Entrada pede confirmação", () => {
    const folha = publicidade([dia(ONTEM, "13:00", "", { registo: { entradaEm: "E" } })]);
    const foco = focarData(folha, ONTEM);
    expect(classificarRegisto(folha, foco, { tipo: "manual", inicio: "08:00", fim: "" }, agora)).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "entrada_ja_marcada", inicio: "13:00", fim: "" }],
    });
    expect(classificarRegisto(folha, foco, { tipo: "manual", inicio: "08:00", fim: "18:00" }, agora)).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "entrada_ja_marcada", inicio: "13:00", fim: "" }],
    });
    // acertar só a Saída (a Entrada fica) não pergunta
    expect(classificarRegisto(folha, foco, { tipo: "manual", inicio: "13:00", fim: "21:30" }, agora)).toEqual({ tipo: "direto", criaLinha: false });
  });

  it("com a Saída também marcada, a pergunta mostra as duas horas", () => {
    const folha = publicidade([dia(ONTEM, "13:00", "21:30", { registo: { entradaEm: "E", saidaEm: "S" } })]);
    expect(classificarRegisto(folha, focarData(folha, ONTEM), { tipo: "manual", inicio: "12:00", fim: "21:30" }, agora)).toEqual({
      tipo: "confirmar", criaLinha: false, confirmacoes: [{ tipo: "entrada_ja_marcada", inicio: "13:00", fim: "21:30" }],
    });
  });

  it("na linha de HOJE, ou numa Entrada que o registo rápido não marcou, não pergunta", () => {
    const hoje = publicidade([dia(HOJE, "07:40", "", { registo: { entradaEm: "E" } })]);
    expect(classificarRegisto(hoje, focarData(hoje, HOJE), { tipo: "manual", inicio: "07:30", fim: "" }, agora)).toEqual({ tipo: "direto", criaLinha: false });
    // ontem, só com a Saída marcada pelo registo (a Entrada 08:00 é a de nascença)
    const semEntrada = publicidade([dia(ONTEM, "08:00", "19:00", { registo: { saidaEm: "S" } })]);
    expect(classificarRegisto(semEntrada, focarData(semEntrada, ONTEM), { tipo: "manual", inicio: "07:30", fim: "19:00" }, agora)).toEqual({ tipo: "direto", criaLinha: false });
  });
});

/* ───────────────────────── Apagar as duas horas ───────────────────────── */

describe("acerto à mão com as DUAS horas vazias numa linha que existe", () => {
  const agora = em(2026, 11, 25, 21, 0);
  const apagar = { tipo: "manual", inicio: "", fim: "" } as const;

  it("publicidade: recusado — 'para tirar este dia, remove-o na folha'", () => {
    for (const linha of [
      dia(HOJE, "08:12", "19:47", { registo: { entradaEm: "E", saidaEm: "S" } }),
      dia(HOJE, "08:12", "", { registo: { entradaEm: "E" } }),
      dia(HOJE, "08:00", "18:00"),
      dia(HOJE, "09:00", "20:00"),
    ]) {
      const folha = publicidade([dia(ONTEM, "08:00", "22:00"), linha]);
      const foco = focarData(folha, HOJE);
      expect(classificarRegisto(folha, foco, apagar, agora)).toEqual({ tipo: "impedido", motivo: "apagar_na_folha" });
      expect(necessidadeDoRegisto(folha, foco, apagar, agora)).toEqual({ tipo: "impedido", motivo: "apagar_na_folha" });
      expect(aplicarRegisto(folha, foco, apagar, ctx(agora))).toBeNull();
    }
  });

  it("o que a recusa evita: a linha sem horas era paga por inteiro", () => {
    // Uma linha de publicidade sem horas nenhumas continua a ser um dia: 220 €
    const folha = publicidade([dia(HOJE, "", "")]);
    expect(calcProject(folha).calc[0].totalDia).toBe(220);
  });

  it("apagar SÓ a Saída (reabrir o turno) continua a poder-se", () => {
    const folha = publicidade([dia(HOJE, "08:12", "19:47", { registo: { entradaEm: "E", saidaEm: "S" } })]);
    const reabrir = { tipo: "manual", inicio: "08:12", fim: "" } as const;
    expect(classificarRegisto(folha, focarData(folha, HOJE), reabrir, agora)).toEqual({ tipo: "direto", criaLinha: false });
    expect(aplicarRegisto(folha, focarData(folha, HOJE), reabrir, ctx(agora))!.linha).toMatchObject({ inicio: "08:12", fim: "" });
  });

  it("uma linha que já estava vazia: não há nada a mudar (como antes)", () => {
    const folha = publicidade([dia(HOJE, "", "")]);
    expect(classificarRegisto(folha, focarData(folha, HOJE), apagar, agora)).toEqual({ tipo: "impedido", motivo: "sem_alteracao" });
  });

  it("cinema: continua a poder-se (um dia sem horas vale 0 € e a exportação avisa)", () => {
    const semana = cinema("2026-11-23");
    expect(classificarRegisto(semana, focarData(semana, HOJE), apagar, agora)).toEqual({
      // 08:00–19:00 são as horas com que a semana nasce: substituem-se sem perguntar
      tipo: "direto", criaLinha: false,
    });
  });
});

/* ───────────────────────── Inserir pela data, numa lista fora de ordem ───────────────────────── */

describe("um dia novo numa lista FORA de ordem", () => {
  const d = (n: number, inicio = "08:00", fim = "18:00") => dia(`2026-11-${n}`, inicio, fim);

  it("20, 21, 25, 22 + o dia 26: fica a seguir ao 25 (a maior data anterior), não ao 22", () => {
    const lista = [d(20), d(21), d(25), d(22)];
    const r = inserirPorData(lista, d(26));
    expect(r.indice).toBe(3);
    expect(r.dias.map((x) => x.data.slice(8))).toEqual(["20", "21", "25", "26", "22"]);
    // e um dia do meio (23) fica a seguir ao 22, que é a maior data anterior a ele
    expect(inserirPorData(lista, d(23)).dias.map((x) => x.data.slice(8))).toEqual(["20", "21", "25", "22", "23"]);
    // antes de todas, no início
    expect(inserirPorData(lista, d(19)).indice).toBe(0);
  });

  it("numa lista por ordem dá o mesmo de sempre (e com a mesma data fica depois das que lá estão)", () => {
    const lista = [d(20), d(21), d(21, "19:00", "23:00"), d(25)];
    expect(inserirPorData(lista, d(22)).indice).toBe(3);
    expect(inserirPorData(lista, d(21, "23:30", "23:45")).indice).toBe(3);
    expect(inserirPorData(lista, d(26)).indice).toBe(4);
  });

  it("a recuperação do dia 25 conta: o 26 fica a seguir a ele", () => {
    // 25/11 08:00–22:00 (14 h → 3 h de HE-A × 30 € = 90 €); o 26 entra às 06:00:
    // descanso 22:00 → 06:00 = 8 h; faltam 2 h para as 10 → 2 h de HR × 60 € = 120 €, no dia 25
    const folha = publicidade([d(20), d(21), d(25, "08:00", "22:00"), d(22)]);
    const agora = em(2026, 11, 27, 10, 0);
    const foco = focarData(folha, "2026-11-26");
    const e = aplicarRegisto(folha, foco, { tipo: "manual", inicio: "06:00", fim: "16:00" }, ctx(agora))!;
    expect(e.indice).toBe(3);
    const c = calcProject(e.projeto).calc[2];
    expect(c.HEA_valor).toBe(90);
    expect(c.HR_min).toBe(120);
    expect(c.HR_valor).toBe(120);
    expect(c.totalDia).toBe(430); // 220 + 90 + 120
  });
});

/* ───────────────────────── A máscara, tecla a tecla ───────────────────────── */

describe("a máscara ao vivo com um separador ESCRITO (teclado físico)", () => {
  // Como o campo do ecrã (escreverHora em app/hoje.tsx): a cada tecla, o texto
  // novo é o que lá estava mais a tecla, e a máscara devolve o que fica.
  const teclar = (teclas: string, de = "") => {
    let campo = de;
    for (const t of teclas) campo = mascararHora(campo + t, false);
    return campo;
  };
  const apagar = (campo: string, vezes: number) => {
    const passos: string[] = [];
    for (let i = 0; i < vezes; i++) {
      campo = mascararHora(campo.slice(0, -1), true);
      passos.push(campo);
    }
    return passos;
  };

  it("'1:30' fica 01:30 (era 13:00), '2:15' fica 02:15 (era 21:50), '0:45' fica 00:45 (era 04:50)", () => {
    expect(teclar("1:")).toBe("1:");
    expect(teclar("1:3")).toBe("1:3");
    expect(teclar("1:30")).toBe("1:30");
    expect(normalizarHora(teclar("1:30"))).toBe("01:30");
    expect(normalizarHora(teclar("2:15"))).toBe("02:15");
    expect(normalizarHora(teclar("0:45"))).toBe("00:45");
  });

  it("os outros separadores também: '1h30', '9.05', '7,5'", () => {
    expect(teclar("1h30")).toBe("1:30");
    expect(normalizarHora(teclar("1h30"))).toBe("01:30");
    expect(normalizarHora(teclar("9.05"))).toBe("09:05");
    expect(normalizarHora(teclar("7,5"))).toBe("07:50"); // um dígito de minutos vale as dezenas, como sempre
    expect(normalizarHora(teclar("12:05"))).toBe("12:05");
  });

  it("os minutos ficam em 2 dígitos, e um segundo separador não muda nada", () => {
    expect(teclar("1:305")).toBe("1:30");
    expect(teclar("1::3")).toBe("1:3");
  });

  it("só dígitos: tudo como antes", () => {
    expect(teclar("0845")).toBe("08:45");
    expect(teclar("08")).toBe("08:"); // os dois pontos da máscara aparecem sozinhos
    expect(teclar("845")).toBe("8:45");
    expect(normalizarHora(teclar("845"))).toBe("08:45");
    expect(teclar("1345")).toBe("13:45");
    expect(teclar("130")).toBe("13:0"); // sem separador, "13" é a hora
    expect(normalizarHora(teclar("130"))).toBe("13:00");
    expect(teclar("24")).toBe("2:4");
    expect(teclar("08456")).toBe("08:45");
  });

  it("apagar atravessa o separador, o escrito e o da máscara", () => {
    expect(apagar("1:30", 4)).toEqual(["1:3", "1", "", ""]);
    expect(apagar("08:45", 4)).toEqual(["08:4", "08", "0", ""]);
    // e depois de apagar pode voltar a escrever-se
    expect(teclar(":45", "0")).toBe("0:45");
  });
});
