import { describe, expect, it } from "vitest";
import { calcProject } from "../calc/project";
import { rotuloDaFolha } from "../ui/hojeTexto";
import { novaFolga, novoDia } from "./novoDia";
import type { Dia } from "./projects";
import {
  acertoVazioPorRegistar,
  andarData,
  aplicarAnulacao,
  aplicarRegisto,
  camposDoAcerto,
  chaveDoAlvo,
  classificarRegisto,
  confirmacaoDe,
  focarData,
  focarLinha,
  focoDepoisDeAnular,
  impressaoDaLinha,
  juntarLeitura,
  linhasDaFolha,
  nascencaDeixouDeSePor,
  nascencaDoAlvo,
  necessidadeDoRegisto,
  perguntasEmFalta,
  resumoDaLinha,
  turnoAberto,
  type EscolhaNascenca,
  type LeituraPendente,
} from "./registoHoje";

// Registo rápido (/hoje): as regras de que o ECRÃ precisa (fase 2 da revisão de
// 25/11/2026) — com que valores abre o acerto à mão, o alvo de um diálogo, as
// perguntas por responder, onde fica o foco depois de anular, e que leitura
// fica por aplicar. Tudo em hora LOCAL do aparelho, como nos outros testes.
//
// Calendário: 24/11/2026 é terça ("ontem"), 25/11 quarta ("hoje").

const em = (ano: number, mes: number, d: number, h: number, mi: number) => new Date(ano, mes - 1, d, h, mi, 0);
const HOJE = "2026-11-25";
const ONTEM = "2026-11-24";

const dia = (data: string, inicio: string, fim: string, extra: Partial<Dia> = {}): Dia => ({
  ...novoDia(data, { descricao: "Filmagem", inicio, fim }),
  ...extra,
});

// Publicidade, região Portugal: salário 220 €/dia para 11 h (hora 20 €).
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

// Cinema, semana de 5 dias (segunda a sexta + 2 folgas): nasce com 08:00–19:00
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
const marcada = { registo: { entradaEm: "2026-11-25T08:12:00.000Z" } };

/* ───────────────────────── O acerto à mão abre vazio numa linha por registar ───────────────────────── */

describe("com que valores abre o acerto à mão", () => {
  it("uma linha que só tem as horas com que a folha nasce abre com os DOIS campos vazios", () => {
    const nascida = resumoDaLinha(dia(HOJE, "08:00", "18:00"), 0, false);
    expect(nascida.porOmissao).toBe(true);
    expect(camposDoAcerto(nascida)).toEqual({ inicio: "", fim: "", campo: "inicio" });
    // cinema: nasce com 08:00–19:00
    const semana = cinema("2026-11-23");
    const quarta = resumoDaLinha(semana.dias[2], 2, true);
    expect([quarta.inicio, quarta.fim, quarta.porOmissao]).toEqual(["08:00", "19:00", true]);
    expect(camposDoAcerto(quarta)).toEqual({ inicio: "", fim: "", campo: "inicio" });
  });

  it("os valores postos por quem abre ganham (a Saída que a pessoa acabou de pedir), e o campo pedido também", () => {
    const nascida = resumoDaLinha(dia(HOJE, "08:00", "18:00"), 0, false);
    expect(camposDoAcerto(nascida, { fim: "19:47", campo: "inicio" })).toEqual({ inicio: "", fim: "19:47", campo: "inicio" });
    expect(camposDoAcerto(nascida, { campo: "fim" })).toEqual({ inicio: "", fim: "", campo: "fim" });
    expect(camposDoAcerto(nascida, { inicio: "07:30" })).toEqual({ inicio: "07:30", fim: "", campo: "fim" });
  });

  it("uma linha que alguém registou abre com as horas dela; sem linha, vazio", () => {
    // Entrada marcada, Saída por marcar: o cursor vai para o fim
    expect(camposDoAcerto(resumoDaLinha(dia(HOJE, "08:12", "", marcada), 0, false))).toEqual({ inicio: "08:12", fim: "", campo: "fim" });
    // dia completo do registo rápido
    const completo = dia(HOJE, "08:12", "19:47", { registo: { entradaEm: "x", saidaEm: "y" } });
    expect(camposDoAcerto(resumoDaLinha(completo, 0, false))).toEqual({ inicio: "08:12", fim: "19:47", campo: "inicio" });
    // horas escritas à mão na folha (não são as predefinidas)
    expect(camposDoAcerto(resumoDaLinha(dia(HOJE, "09:00", "20:00"), 0, false))).toEqual({ inicio: "09:00", fim: "20:00", campo: "inicio" });
    // as 08:00–18:00 COM marca foram registadas: mostram-se
    const marcadas = dia(HOJE, "08:00", "18:00", { registo: { entradaEm: "x", saidaEm: "y" } });
    expect(camposDoAcerto(resumoDaLinha(marcadas, 0, false))).toEqual({ inicio: "08:00", fim: "18:00", campo: "inicio" });
    // o dia ainda não está na folha
    expect(camposDoAcerto(null)).toEqual({ inicio: "", fim: "", campo: "inicio" });
    expect(camposDoAcerto(null, { fim: "19:47" })).toEqual({ inicio: "", fim: "19:47", campo: "inicio" });
  });

  it("acertar SÓ a Entrada (07:30) numa linha de nascença deixa a Saída por marcar — o dia vale 0 € até haver Saída", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00")]);
    const foco = focarData(folha, HOJE);
    const campos = camposDoAcerto(resumoDaLinha(folha.dias[0], 0, false));
    // a pessoa escreve 07:30 no início e guarda: o fim continua como abriu, vazio
    const acao = { tipo: "manual", inicio: "07:30", fim: campos.fim } as const;
    expect(necessidadeDoRegisto(folha, foco, acao, em(2026, 11, 25, 9, 0))).toEqual({ tipo: "direto", criaLinha: false });
    const e = aplicarRegisto(folha, foco, acao, ctx(em(2026, 11, 25, 9, 0)))!;
    expect([e.linha.inicio, e.linha.fim]).toEqual(["07:30", ""]);
    expect(turnoAberto(e.linha)).toBe(true);
    // só a Entrada ficou marcada — ninguém marcou uma Saída
    expect(e.linha.registo).toEqual({ entradaEm: em(2026, 11, 25, 9, 0).toISOString() });
    // turno aberto: 0 € até haver Saída (regra do motor de 24/11/2026)
    expect(calcProject(e.projeto).totais.ValorBruto).toBe(0);

    // O que acontecia com os campos abertos em 08:00 e 18:00: gravava-se
    // 07:30–18:00, um dia completo (10h30, dentro das 11 h do dia: 220 €) com
    // uma Saída que ninguém marcou.
    const antes = aplicarRegisto(folha, foco, { tipo: "manual", inicio: "07:30", fim: "18:00" }, ctx(em(2026, 11, 25, 9, 0)))!;
    expect([antes.linha.inicio, antes.linha.fim]).toEqual(["07:30", "18:00"]);
    expect(calcProject(antes.projeto).totais.ValorBruto).toBe(220);
  });
});

describe("guardar o acerto sem ter escrito nada numa linha por registar", () => {
  const nascida = resumoDaLinha(dia(HOJE, "08:00", "18:00"), 0, false);

  it("os dois campos vazios numa linha só com as horas de nascença: fecha-se, não se escreve", () => {
    expect(acertoVazioPorRegistar(nascida, "", "")).toBe(true);
  });

  it("com alguma hora escrita, numa linha registada ou sem linha, segue o caminho normal", () => {
    expect(acertoVazioPorRegistar(nascida, "07:30", "")).toBe(false);
    expect(acertoVazioPorRegistar(nascida, "", "19:00")).toBe(false);
    expect(acertoVazioPorRegistar(resumoDaLinha(dia(HOJE, "08:12", "19:47", marcada), 0, false), "", "")).toBe(false);
    expect(acertoVazioPorRegistar(null, "", "")).toBe(false);
    expect(acertoVazioPorRegistar(undefined, "", "")).toBe(false);
  });

  it("porque é preciso: sem isto os campos vazios eram lidos como 'apagar as duas horas'", () => {
    const agora = em(2026, 11, 25, 9, 0);
    const vazio = { tipo: "manual", inicio: "", fim: "" } as const;
    // publicidade: recusado com a explicação de quem quer tirar o dia (que ninguém pediu)
    const pub = publicidade([dia(HOJE, "08:00", "18:00")]);
    expect(classificarRegisto(pub, focarData(pub, HOJE), vazio, agora)).toEqual({ tipo: "impedido", motivo: "apagar_na_folha" });
    // cinema: gravava — a quarta-feira ficava sem horas
    const semana = cinema("2026-11-23");
    expect(classificarRegisto(semana, focarData(semana, HOJE), vazio, agora)).toEqual({ tipo: "direto", criaLinha: false });
  });
});

/* ───────────────────────── O alvo de um diálogo ───────────────────────── */

describe("a chave do alvo: a folha e a linha que estavam à frente quando o diálogo abriu", () => {
  const folha = () => publicidade([dia(ONTEM, "13:00", "", marcada), dia(HOJE, "08:12", "", marcada)]);

  it("a mesma folha e a mesma linha dão a mesma chave — mesmo que mude o que o registo não toca", () => {
    const a = folha();
    const b = folha();
    b.dias[1] = { ...b.dias[1], descricao: "Rodagem no Porto", ajRefeicao: 12 };
    expect(chaveDoAlvo(a, focarLinha(a, 1)!)).toBe(chaveDoAlvo(b, focarLinha(b, 1)!));
    expect(typeof chaveDoAlvo(a, focarLinha(a, 1)!)).toBe("string");
  });

  it("muda quando a linha mudou por baixo do diálogo (outro aparelho marcou a Saída)", () => {
    const a = folha();
    const b = folha();
    b.dias[1] = { ...b.dias[1], fim: "19:47" };
    expect(chaveDoAlvo(b, focarLinha(b, 1)!)).not.toBe(chaveDoAlvo(a, focarLinha(a, 1)!));
  });

  it("muda com o dia (o lembrete mandou para outro ?dia), com a linha e com a folha", () => {
    const a = folha();
    const k = chaveDoAlvo(a, focarLinha(a, 1)!);
    // outro dia da mesma folha
    expect(chaveDoAlvo(a, focarLinha(a, 0)!)).not.toBe(k);
    // um dia sem linha
    expect(chaveDoAlvo(a, focarData(a, "2026-11-26"))).not.toBe(k);
    expect(chaveDoAlvo(a, focarData(a, "2026-11-26"))).not.toBe(chaveDoAlvo(a, focarData(a, "2026-11-27")));
    // a mesma linha noutra folha (a escolhida deixou de ser candidata)
    const outra = { ...folha(), id: "p2" };
    expect(chaveDoAlvo(outra, focarLinha(outra, 1)!)).not.toBe(k);
    // entrou uma linha antes: o índice já não é o que o diálogo viu
    const comMais = publicidade([dia("2026-11-23", "08:00", "18:00"), ...folha().dias]);
    expect(chaveDoAlvo(comMais, focarLinha(comMais, 2)!)).not.toBe(k);
  });

  it("o dia que ainda não está na folha: a mesma chave enquanto continuar sem linha; outra quando a linha aparece", () => {
    const a = publicidade([dia(ONTEM, "08:12", "19:00", marcada)]);
    const k = chaveDoAlvo(a, focarData(a, HOJE));
    expect(k).toBe(chaveDoAlvo(publicidade([dia(ONTEM, "08:12", "19:00", marcada)]), focarData(a, HOJE)));
    const b = publicidade([dia(ONTEM, "08:12", "19:00", marcada), dia(HOJE, "09:00", "")]);
    expect(chaveDoAlvo(b, focarData(b, HOJE))).not.toBe(k);
  });

  it("várias linhas no dia e nenhuma escolhida: não há alvo", () => {
    const a = publicidade([dia(HOJE, "08:00", "12:00"), dia(HOJE, "14:00", "18:00")]);
    expect(focarData(a, HOJE).estado).toBe("varias");
    expect(chaveDoAlvo(a, focarData(a, HOJE))).toBeNull();
  });

  it("o dia sem linha numa folha que só tem a de nascença: a chave leva a linha de nascença", () => {
    // A pergunta da linha de nascença abre sobre um dia SEM linha. Uma
    // leitura por baixo dela que mexe na linha de nascença (outro aparelho
    // marcou-lhe as horas) deixava a chave igual — o diálogo ficava aberto e
    // "Mudar esse dia" acrescentava uma linha sem ninguém o pedir.
    const nascida = publicidade([dia(ONTEM, "08:00", "18:00")]);
    const k = chaveDoAlvo(nascida, focarData(nascida, HOJE));
    expect(nascencaDoAlvo(nascida, focarData(nascida, HOJE))).toBe(impressaoDaLinha(nascida.dias[0]));
    // a mesma folha relida: a mesma chave
    const relida = publicidade([dia(ONTEM, "08:00", "18:00")]);
    expect(chaveDoAlvo(relida, focarData(relida, HOJE))).toBe(k);
    // a linha de nascença mudou (já não é de nascença): outra chave
    const mexida = publicidade([dia(ONTEM, "09:30", "20:00")]);
    expect(nascencaDoAlvo(mexida, focarData(mexida, HOJE))).toBe("");
    expect(chaveDoAlvo(mexida, focarData(mexida, HOJE))).not.toBe(k);
    // entrou uma segunda linha (de outro dia): a pergunta deixa de se pôr, outra chave
    const comDuas = publicidade([dia(ONTEM, "08:00", "18:00"), dia("2026-11-23", "08:00", "18:00")]);
    expect(nascencaDoAlvo(comDuas, focarData(comDuas, HOJE))).toBe("");
    expect(chaveDoAlvo(comDuas, focarData(comDuas, HOJE))).not.toBe(k);
    // com linha no foco (ou no cinema) não conta
    expect(nascencaDoAlvo(nascida, focarLinha(nascida, 0)!)).toBe("");
    const semana = cinema("2026-11-23");
    expect(nascencaDoAlvo(semana, focarData(semana, "2026-11-30"))).toBe("");
  });

  it("a pergunta da linha de nascença respondida, mas a folha de agora já não a põe: fecha-se sem escrever", () => {
    const as0812 = em(2026, 11, 25, 8, 12);
    const nascida = publicidade([dia(ONTEM, "08:00", "18:00")]);
    const antes = necessidadeDoRegisto(nascida, focarData(nascida, HOJE), { tipo: "entrada" }, as0812);
    // ainda se põe: segue-se com a escolha
    expect(nascencaDeixouDeSePor(["linha_de_nascenca"], antes)).toBe(false);
    // a linha de nascença mudou por baixo: a classificação de agora já não a traz
    const mexida = publicidade([dia(ONTEM, "09:30", "20:00")]);
    const agora = necessidadeDoRegisto(mexida, focarData(mexida, HOJE), { tipo: "entrada" }, as0812);
    expect(confirmacaoDe(agora, "linha_de_nascenca")).toBeNull();
    expect(nascencaDeixouDeSePor(["linha_de_nascenca"], agora)).toBe(true);
    expect(nascencaDeixouDeSePor(new Set(["outro_mes", "linha_de_nascenca"] as const), agora)).toBe(true);
    // não se respondeu a essa pergunta: não é com esta regra
    expect(nascencaDeixouDeSePor([], agora)).toBe(false);
    expect(nascencaDeixouDeSePor(["outro_mes"], agora)).toBe(false);
  });
});

/* ───────────────────────── As perguntas por responder ───────────────────────── */

describe("as perguntas que ainda falta responder", () => {
  // A folha criada na véspera: só tem a linha com que nasceu
  const nascida = () => publicidade([dia(ONTEM, "08:00", "18:00")]);
  const as0812 = em(2026, 11, 25, 8, 12);

  it("a da linha de nascença só fica respondida com a ESCOLHA feita", () => {
    const folha = nascida();
    const nec = necessidadeDoRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, as0812);
    expect(perguntasEmFalta(nec, []).map((c) => c.tipo)).toEqual(["linha_de_nascenca"]);
    // o tipo confirmado mas sem escolha: continua por responder
    expect(perguntasEmFalta(nec, ["linha_de_nascenca"]).map((c) => c.tipo)).toEqual(["linha_de_nascenca"]);
    expect(perguntasEmFalta(nec, ["linha_de_nascenca"], null)).toHaveLength(1);
    // a escolha sem o tipo confirmado também não chega
    expect(perguntasEmFalta(nec, [], "usar")).toHaveLength(1);
    expect(perguntasEmFalta(nec, ["linha_de_nascenca"], "usar")).toEqual([]);
    expect(perguntasEmFalta(nec, new Set(["linha_de_nascenca"] as const), "acrescentar")).toEqual([]);
  });

  it("com duas perguntas, por ordem: a do outro mês primeiro, a da linha de nascença no fim", () => {
    const outubro = publicidade([dia("2026-10-30", "08:00", "18:00")], { projeto: { titulo: "", filme: "", produtora: "", mes: 10, ano: 2026 } });
    const nec = necessidadeDoRegisto(outubro, focarData(outubro, HOJE), { tipo: "entrada" }, as0812);
    expect(perguntasEmFalta(nec, []).map((c) => c.tipo)).toEqual(["outro_mes", "linha_de_nascenca"]);
    expect(perguntasEmFalta(nec, ["outro_mes"]).map((c) => c.tipo)).toEqual(["linha_de_nascenca"]);
    expect(perguntasEmFalta(nec, ["outro_mes", "linha_de_nascenca"], "acrescentar")).toEqual([]);
  });

  it("o que se grava com um toque, pede a hora ou não se pode: não falta pergunta nenhuma", () => {
    const folha = publicidade([dia(HOJE, "08:00", "18:00")]);
    const foco = focarData(folha, HOJE);
    expect(perguntasEmFalta(necessidadeDoRegisto(folha, foco, { tipo: "entrada" }, as0812), [])).toEqual([]);
    expect(perguntasEmFalta({ tipo: "pedir_hora", motivo: "outro_dia", minutos: null }, [])).toEqual([]);
    expect(perguntasEmFalta({ tipo: "impedido", motivo: "falta_entrada" }, [])).toEqual([]);
  });

  it("confirmacaoDe: a Saída de manhã numa linha de ontem traz a pergunta, com a conta feita", () => {
    // Entrada ontem às 13:00, sem Saída; hoje às 08:00 → 19 h de turno
    const folha = publicidade([dia(ONTEM, "13:00", "", marcada)]);
    const nec = necessidadeDoRegisto(folha, focarLinha(folha, 0)!, { tipo: "saida" }, em(2026, 11, 25, 8, 0));
    expect(confirmacaoDe(nec, "saida_de_ontem")).toEqual({ tipo: "saida_de_ontem", data: ONTEM, inicio: "13:00", minutos: 19 * 60 });
    expect(confirmacaoDe(nec, "substituir")).toBeNull();
    // um minuto depois a conta anda (o ecrã mostra a de agora)
    const depois = necessidadeDoRegisto(folha, focarLinha(folha, 0)!, { tipo: "saida" }, em(2026, 11, 25, 8, 1));
    expect(confirmacaoDe(depois, "saida_de_ontem")?.minutos).toBe(19 * 60 + 1);
    // antes das 06:00 é a noite a acabar: um toque, sem pergunta
    const madrugada = necessidadeDoRegisto(folha, focarLinha(folha, 0)!, { tipo: "saida" }, em(2026, 11, 25, 5, 30));
    expect(madrugada).toEqual({ tipo: "direto", criaLinha: false });
    expect(confirmacaoDe(madrugada, "saida_de_ontem")).toBeNull();
    // a linha de hoje nunca a levanta
    const hoje = publicidade([dia(HOJE, "08:12", "", marcada)]);
    expect(confirmacaoDe(necessidadeDoRegisto(hoje, focarLinha(hoje, 0)!, { tipo: "saida" }, em(2026, 11, 25, 19, 47)), "saida_de_ontem")).toBeNull();
    expect(confirmacaoDe(null, "saida_de_ontem")).toBeNull();
    expect(confirmacaoDe(undefined, "saida_de_ontem")).toBeNull();
  });
});

/* ───────────────────────── Onde fica o foco depois de anular ───────────────────────── */

describe("depois de 'Anular' o ecrã fica no dia que se estava a marcar", () => {
  const as0812 = em(2026, 11, 25, 8, 12);

  it("uma escrita numa linha que já existia: fica nessa linha, reposta", () => {
    const folha = publicidade([dia(ONTEM, "08:12", "19:00", marcada), dia(HOJE, "08:00", "18:00")]);
    const e = aplicarRegisto(folha, focarLinha(folha, 1)!, { tipo: "entrada" }, ctx(as0812))!;
    const a = aplicarAnulacao(e.projeto, e.anular);
    if (a.estado !== "ok") throw new Error("devia anular");
    expect(focoDepoisDeAnular(a.projeto, e.anular, a.indice)).toEqual({ data: HOJE, indice: 1, estado: "linha" });
  });

  it("a escrita tinha CRIADO a linha: ela saiu, e o dia volta a não estar na folha", () => {
    const folha = publicidade([dia("2026-11-23", "08:12", "19:00", marcada), dia(ONTEM, "08:12", "19:00", marcada)]);
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(as0812))!;
    expect(e.criada).toBe(true);
    const a = aplicarAnulacao(e.projeto, e.anular);
    if (a.estado !== "ok") throw new Error("devia anular");
    expect(a.projeto.dias).toHaveLength(2);
    expect(focoDepoisDeAnular(a.projeto, e.anular, a.indice)).toEqual({ data: HOJE, indice: null, estado: "falta" });
  });

  it("'usar esse dia': a linha voltou à data com que nasceu — o ecrã NÃO salta para ontem", () => {
    const folha = publicidade([dia(ONTEM, "08:00", "18:00")]);
    const e = aplicarRegisto(folha, focarData(folha, HOJE), { tipo: "entrada" }, ctx(as0812, { linhaDeNascenca: "usar" }))!;
    expect([e.criada, e.linha.data, e.anular.anterior?.data]).toEqual([false, HOJE, ONTEM]);
    const a = aplicarAnulacao(e.projeto, e.anular);
    if (a.estado !== "ok") throw new Error("devia anular");
    expect(a.projeto.dias.map((d) => [d.data, d.inicio, d.fim])).toEqual([[ONTEM, "08:00", "18:00"]]);
    // a linha 0 é outra vez a de ontem; o foco fica em HOJE, sem linha
    expect(focarLinha(a.projeto, a.indice)).toEqual({ data: ONTEM, indice: 0, estado: "linha" });
    expect(focoDepoisDeAnular(a.projeto, e.anular, a.indice)).toEqual({ data: HOJE, indice: null, estado: "falta" });
  });
});

/* ───────────────────────── A leitura que fica por aplicar ───────────────────────── */

describe("uma leitura 'manter' não deita fora um 'reiniciar' nem um 'inicio' por aplicar", () => {
  const lembrete = { dia: ONTEM, projeto: "p1" };

  it("sem nada pendente, 'manter' é só 'manter'", () => {
    expect(juntarLeitura(null, "manter")).toBeNull();
    expect(juntarLeitura(null, "manter", lembrete)).toBeNull();
  });

  it("o dia mudou (reiniciar) e a app voltou à frente (manter): a leitura seguinte ainda é a que volta a hoje", () => {
    const p = juntarLeitura(null, "reiniciar");
    expect(p).toEqual({ modo: "reiniciar" });
    // o "manter" que lhe passa à frente leva o mesmo pedido (o mesmo objeto: é por ele que se sabe quando foi cumprido)
    expect(juntarLeitura(p, "manter")).toBe(p);
    expect(juntarLeitura(juntarLeitura(p, "manter"), "manter")).toBe(p);
  });

  it("o toque no lembrete (inicio com ?dia=) não se perde com um 'manter' nem com um 'reiniciar' a seguir", () => {
    const p = juntarLeitura(null, "inicio", lembrete);
    expect(p).toEqual({ modo: "inicio", params: lembrete });
    expect(juntarLeitura(p, "manter")).toBe(p);
    expect(juntarLeitura(p, "reiniciar")).toBe(p);
    expect(juntarLeitura(p, "reiniciar")?.params).toEqual(lembrete);
  });

  it("um 'inicio' novo substitui o que houver (traz o endereço novo); um 'reiniciar' não leva endereço", () => {
    const reiniciar: LeituraPendente = { modo: "reiniciar" };
    expect(juntarLeitura(reiniciar, "inicio", lembrete)).toEqual({ modo: "inicio", params: lembrete });
    const outro = { dia: HOJE, projeto: null };
    expect(juntarLeitura({ modo: "inicio", params: lembrete }, "inicio", outro)).toEqual({ modo: "inicio", params: outro });
    expect(juntarLeitura(null, "reiniciar", lembrete)).toEqual({ modo: "reiniciar" });
  });
});

/* ───────────────────────── A lista dos dias e o cartão da folha ───────────────────────── */

describe("o que o ecrã mostra", () => {
  it("na lista dos dias, a linha só com as horas de nascença é 'por registar' — a registada não", () => {
    const folha = publicidade([
      dia("2026-11-23", "08:00", "18:00"),
      dia(ONTEM, "08:00", "18:00", { registo: { entradaEm: "x", saidaEm: "y" } }),
      dia(HOJE, "08:12", "", marcada),
      dia("2026-11-26", "09:00", "20:00"),
    ]);
    expect(linhasDaFolha(folha).map((l) => l.porOmissao)).toEqual([true, false, false, false]);
    // cinema: os dias da semana nascem com 08:00–19:00; as folgas (sem horas) não levam a etiqueta
    expect(linhasDaFolha(cinema("2026-11-23")).map((l) => l.porOmissao)).toEqual([true, true, true, true, true, false, false]);
  });

  it("o cartão de uma folha diz 'em curso' só quando há um turno aberto nela", () => {
    expect(rotuloDaFolha({ formato: "Publicidade", nome: "Anúncio", sub: "Produtora · 11/2026", emCurso: null })).toBe(
      "Publicidade, Anúncio, Produtora · 11/2026"
    );
    expect(rotuloDaFolha({ formato: "Cinema", nome: "Longa", sub: "23/11 – 29/11", emCurso: "Em curso" })).toBe("Cinema, Longa, 23/11 – 29/11, Em curso");
    // partes vazias ficam de fora
    expect(rotuloDaFolha({ formato: "Cinema", nome: " ", sub: "23/11 – 29/11", emCurso: "" })).toBe("Cinema, 23/11 – 29/11");
    expect(rotuloDaFolha({ formato: "Cinema", nome: "Longa", sub: "23/11 – 29/11" })).toBe("Cinema, Longa, 23/11 – 29/11");
  });
});
