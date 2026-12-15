import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rn = vi.hoisted(() => ({ Platform: { OS: "web" }, Alert: { alert: vi.fn() } }));
vi.mock("react-native", () => rn);
const { avisar, confirmar } = await import("./avisar");

const TEXTOS = { sim: "Sim", cancelar: "Cancelar" };
const janela = { alert: vi.fn(), confirm: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("window", janela);
});
afterEach(() => vi.unstubAllGlobals());

describe("na web (onde o Alert.alert é uma função vazia)", () => {
  beforeEach(() => { rn.Platform.OS = "web"; });

  it("avisar mostra o título e a mensagem na janela do browser", () => {
    avisar("Verificar dados", "Dia 1: falta a Saída");
    expect(janela.alert).toHaveBeenCalledWith("Verificar dados\n\nDia 1: falta a Saída");
    expect(rn.Alert.alert).not.toHaveBeenCalled();
  });

  it("confirmar só corre a ação se a pessoa aceitar", () => {
    const acao = vi.fn();
    janela.confirm.mockReturnValueOnce(false);
    confirmar("T", "M", acao, TEXTOS);
    expect(acao).not.toHaveBeenCalled();
    janela.confirm.mockReturnValueOnce(true);
    confirmar("T", "M", acao, TEXTOS);
    expect(acao).toHaveBeenCalledTimes(1);
  });
});

describe("no telemóvel", () => {
  beforeEach(() => { rn.Platform.OS = "ios"; });

  it("avisar usa o alerta do sistema", () => {
    avisar("T", "M");
    expect(rn.Alert.alert).toHaveBeenCalledWith("T", "M");
    expect(janela.alert).not.toHaveBeenCalled();
  });

  it("confirmar dá Cancelar e a ação", () => {
    const acao = vi.fn();
    confirmar("T", "M", acao, { ...TEXTOS, destrutivo: true });
    const botoes = rn.Alert.alert.mock.calls[0][2];
    expect(botoes.map((b: any) => [b.text, b.style])).toEqual([["Cancelar", "cancel"], ["Sim", "destructive"]]);
    botoes[1].onPress();
    expect(acao).toHaveBeenCalledTimes(1);
  });
});
