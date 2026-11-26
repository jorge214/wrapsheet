import { describe, expect, it } from "vitest";
import { aplicarEdicaoSobre, guardadoMaisRecente } from "./merge";

// Cenário dos italianos (12/10/2026): a PWA no Dock do Mac tem o projeto
// aberto (sem título); no iPhone dão-lhe nome e horas; o sync descarrega isso
// para o Mac sem o ecrã dar por ela; a primeira tecla no Mac gravava a cópia
// velha inteira por cima.
const carregado = {
  id: "1", updatedAt: "2026-10-12T08:00:00.000Z",
  projeto: { titulo: "", mes: 10, ano: 2026 },
  dias: [{ data: "2026-10-12", inicio: "08:00", fim: "18:00" }],
  notas: "",
};
const guardado = {
  id: "1", updatedAt: "2026-10-12T08:30:00.000Z",
  projeto: { titulo: "ALFA ROMEO", mes: 10, ano: 2026 },
  dias: [{ data: "2026-10-12", inicio: "07:00", fim: "21:30" }, { data: "2026-10-13", inicio: "08:00", fim: "19:00" }],
  notas: "",
};

describe("edição sobre uma versão que ficou velha", () => {
  it("sabe quando o armazenamento tem uma versão mais recente do que a carregada", () => {
    expect(guardadoMaisRecente(carregado, guardado)).toBe(true);
    expect(guardadoMaisRecente(guardado, carregado)).toBe(false);
    expect(guardadoMaisRecente(carregado, { ...guardado, updatedAt: carregado.updatedAt })).toBe(false);
    expect(guardadoMaisRecente(carregado, null)).toBe(false);
  });

  it("uma nota escrita no Mac entra por cima da versão do iPhone sem apagar o título nem as horas", () => {
    const editado = { ...carregado, notas: "Pagar até dia 30" };
    const out = aplicarEdicaoSobre(carregado, editado, guardado);
    expect(out.notas).toBe("Pagar até dia 30");
    expect(out.projeto.titulo).toBe("ALFA ROMEO");
    expect(out.dias).toHaveLength(2);
    expect(out.dias[0].fim).toBe("21:30");
  });

  it("o que o utilizador mudou AGORA ganha, mesmo que o outro aparelho tenha mexido no mesmo bloco", () => {
    const editado = { ...carregado, projeto: { ...carregado.projeto, titulo: "D&G" } };
    const out = aplicarEdicaoSobre(carregado, editado, guardado);
    expect(out.projeto.titulo).toBe("D&G");
    expect(out.dias).toHaveLength(2); // o bloco não tocado vem da versão guardada
  });

  it("não mexe no id nem no carimbo (quem carimba é o saveProject)", () => {
    const editado = { ...carregado, id: "x", updatedAt: "2030-01-01T00:00:00.000Z", notas: "a" };
    const out = aplicarEdicaoSobre(carregado, editado, guardado);
    expect(out.id).toBe("1");
    expect(out.updatedAt).toBe(guardado.updatedAt);
  });

  it("dias juntam-se LINHA A LINHA: mudar a data do 1.º dia não repõe os outros dias da cópia velha", () => {
    // O PC pôs dias alternados (seg 12, qua 14, sex 16); o iPhone ainda tinha
    // a semana seguida (12, 13, 14) e mudou só a data do 1.º dia para 11.
    const velho = { id: "1", updatedAt: "2026-10-26T08:00:00.000Z", dias: [{ data: "2026-10-12" }, { data: "2026-10-13" }, { data: "2026-10-14" }] };
    const guardadoPC = { id: "1", updatedAt: "2026-10-26T09:00:00.000Z", dias: [{ data: "2026-10-12" }, { data: "2026-10-14" }, { data: "2026-10-16" }] };
    const editado = { ...velho, dias: [{ data: "2026-10-11" }, { data: "2026-10-13" }, { data: "2026-10-14" }] };
    const out = aplicarEdicaoSobre(velho, editado, guardadoPC);
    expect(out.dias.map((d) => d.data)).toEqual(["2026-10-11", "2026-10-14", "2026-10-16"]);
  });

  it("se a semana mudou de forma (dia acrescentado), vai a lista editada toda", () => {
    const velho = { id: "1", updatedAt: "2026-10-26T08:00:00.000Z", dias: [{ data: "2026-10-12" }] };
    const guardadoPC = { id: "1", updatedAt: "2026-10-26T09:00:00.000Z", dias: [{ data: "2026-10-13" }] };
    const editado = { ...velho, dias: [{ data: "2026-10-12" }, { data: "2026-10-13" }] };
    expect(aplicarEdicaoSobre(velho, editado, guardadoPC).dias).toHaveLength(2);
  });

  it("sem diferenças, devolve a versão guardada tal e qual", () => {
    expect(aplicarEdicaoSobre(carregado, { ...carregado }, guardado)).toEqual(guardado);
  });
});

// O registo rápido (/hoje, 25/11/2026) acrescenta um dia à folha enquanto o
// editor dela está aberto com a cópia de antes. Mexer numa célula nesse editor
// levava a lista VELHA inteira por cima: o dia de hoje, com a Entrada marcada,
// saía da folha (e a cópia sem ele subia para a cloud com carimbo novo).
describe("o editor só mudou células e a lista guardada tem outro tamanho", () => {
  const d23 = { descricao: "Filmagem", data: "2026-11-23", inicio: "08:00", fim: "19:00" };
  const d24 = { descricao: "Filmagem", data: "2026-11-24", inicio: "08:00", fim: "18:00" };
  const d25 = { descricao: "Filmagem", data: "2026-11-25", inicio: "08:12", fim: "", registo: { entradaEm: "2026-11-25T08:12:40.000Z" } };
  const noEcra = { id: "1", updatedAt: "2026-11-24T18:00:00.000Z", notas: "", dias: [d23, d24] };
  const stamp = "2026-11-25T08:12:41.000Z";

  it("dia acrescentado DEPOIS da linha editada: a edição entra e o dia novo fica", () => {
    const guardadoHoje = { ...noEcra, updatedAt: stamp, dias: [d23, d24, d25] };
    const editado = { ...noEcra, dias: [{ ...d23, fim: "20:30" }, d24] };
    const out = aplicarEdicaoSobre(noEcra, editado, guardadoHoje);
    expect(out.dias).toEqual([{ ...d23, fim: "20:30" }, d24, d25]);
  });

  it("dia acrescentado ANTES da linha editada: a edição vai para a linha, não para o índice", () => {
    const d22 = { descricao: "Filmagem", data: "2026-11-22", inicio: "09:00", fim: "", registo: { entradaEm: "E" } };
    const guardadoHoje = { ...noEcra, updatedAt: stamp, dias: [d22, d23, d24] };
    // no ecrã, o 24 é a linha 1; no armazenamento passou a ser a 2
    const editado = { ...noEcra, dias: [d23, { ...d24, descricao: "Rodagem" }] };
    const out = aplicarEdicaoSobre(noEcra, editado, guardadoHoje);
    expect(out.dias).toEqual([d22, d23, { ...d24, descricao: "Rodagem" }]);
  });

  it("um dia tirado no outro lado continua tirado; a edição entra na linha que ficou", () => {
    const guardadoHoje = { ...noEcra, updatedAt: stamp, dias: [d24] };
    const editado = { ...noEcra, dias: [d23, { ...d24, fim: "21:00" }] };
    expect(aplicarEdicaoSobre(noEcra, editado, guardadoHoje).dias).toEqual([{ ...d24, fim: "21:00" }]);
  });

  it("edição na MESMA linha em que o outro lado mexeu: encontra-a pela data, ganha a edição de agora e o dia novo fica", () => {
    // o outro lado acertou a saída do dia 24 (e acrescentou o 25); aqui muda-se a descrição do 24
    const guardadoHoje = { ...noEcra, updatedAt: stamp, dias: [d23, { ...d24, fim: "19:47" }, d25] };
    const editado = { ...noEcra, dias: [d23, { ...d24, descricao: "Rodagem" }] };
    const out = aplicarEdicaoSobre(noEcra, editado, guardadoHoje);
    expect(out.dias).toEqual([d23, { ...d24, descricao: "Rodagem" }, d25]);
  });

  it("a cópia do ecrã com as chaves por outra ordem (a do loadProject) é a mesma linha", () => {
    const d22 = { descricao: "Filmagem", data: "2026-11-22", inicio: "09:00", fim: "18:00" };
    // duas linhas com a mesma data: só a igualdade (sem olhar à ordem das chaves) as distingue
    const manha = { descricao: "Manhã", data: "2026-11-24", inicio: "08:00", fim: "13:00", jantarTrabalho: "00:00" };
    const tarde = { descricao: "Tarde", data: "2026-11-24", inicio: "14:00", fim: "20:00", jantarTrabalho: "00:00" };
    const ecra = (d: any) => ({ jantarTrabalho: "00:00", ...d });
    const velho = { id: "1", updatedAt: noEcra.updatedAt, dias: [ecra(manha), ecra(tarde)] };
    const guardadoHoje = { id: "1", updatedAt: stamp, dias: [d22, manha, tarde] };
    const editado = { ...velho, dias: [ecra(manha), { ...ecra(tarde), fim: "21:00" }] };
    const out = aplicarEdicaoSobre(velho, editado, guardadoHoje);
    expect(out.dias).toEqual([d22, manha, { ...tarde, fim: "21:00" }]);
  });

  it("a linha editada não se encontra (desapareceu, ou há várias com a data): vai a lista do editor, como antes", () => {
    // desapareceu: o outro lado trocou o 24 por outros dois dias
    const semEla = { ...noEcra, updatedAt: stamp, dias: [d23, d25, { ...d25, data: "2026-11-26" }] };
    const editado = { ...noEcra, dias: [d23, { ...d24, fim: "21:00" }] };
    expect(aplicarEdicaoSobre(noEcra, editado, semEla).dias).toEqual(editado.dias);
    // várias com a data, e nenhuma igual à que o ecrã tinha
    const duplicada = { ...noEcra, updatedAt: stamp, dias: [d23, { ...d24, fim: "13:00" }, { ...d24, inicio: "14:00" }] };
    expect(aplicarEdicaoSobre(noEcra, editado, duplicada).dias).toEqual(editado.dias);
  });

  it("linhas GÉMEAS (um dia duplicado): a edição vai para a primeira por usar e o dia novo fica", () => {
    // editor [X, X, Y], muda-se o primeiro X; no armazenamento o registo
    // rápido pôs N à frente: [N, X, X, Y]. Antes havia duas X iguais, não se
    // sabia qual era, ia a lista velha inteira e o N saía da folha.
    const N = { descricao: "Filmagem", data: "2026-11-22", inicio: "09:00", fim: "", registo: { entradaEm: "E" } };
    const X = { descricao: "Filmagem", data: "2026-11-23", inicio: "08:00", fim: "19:00" };
    const Y = d24;
    const velho = { ...noEcra, dias: [X, X, Y] };
    const guardadoHoje = { ...noEcra, updatedAt: stamp, dias: [N, X, X, Y] };
    const X2 = { ...X, fim: "20:00" };
    expect(aplicarEdicaoSobre(velho, { ...velho, dias: [X2, X, Y] }, guardadoHoje).dias).toEqual([N, X2, X, Y]);
    // as duas gémeas mudadas: cada uma vai para a sua, nenhuma se perde
    const X3 = { ...X, fim: "21:00" };
    expect(aplicarEdicaoSobre(velho, { ...velho, dias: [X2, X3, Y] }, guardadoHoje).dias).toEqual([N, X2, X3, Y]);
  });

  it("foi o EDITOR a acrescentar um dia: continua a ir a lista dele", () => {
    const guardadoHoje = { ...noEcra, updatedAt: stamp, dias: [d23, d24, d25] };
    const editado = { ...noEcra, dias: [d23, d24, { ...d24, data: "2026-11-26" }] };
    expect(aplicarEdicaoSobre(noEcra, editado, guardadoHoje).dias).toEqual(editado.dias);
  });
});
