// Avisos e confirmações que aparecem em TODAS as plataformas.
//
// No react-native-web o `Alert.alert` é uma função vazia: na web a mensagem
// não aparecia e o que estava nos botões nunca corria (15/12/2026: exportar
// com um dia sem Saída fechava a janela e não acontecia nada). Um aviso novo
// usa isto; `Alert.alert` só em código que nunca corre na web.
import { Alert, Platform } from "react-native";

/** Mensagem com um só botão. */
export function avisar(titulo: string, msg?: string): void {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(msg ? `${titulo}\n\n${msg}` : titulo);
    return;
  }
  Alert.alert(titulo, msg);
}

/** Pergunta com Cancelar + a ação; `aoConfirmar` só corre se a pessoa aceitar. */
export function confirmar(
  titulo: string,
  msg: string,
  aoConfirmar: () => void,
  textos: { sim: string; cancelar: string; destrutivo?: boolean }
): void {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.confirm(`${titulo}\n\n${msg}`)) aoConfirmar();
    return;
  }
  Alert.alert(titulo, msg, [
    { text: textos.cancelar, style: "cancel" },
    { text: textos.sim, style: textos.destrutivo ? "destructive" : "default", onPress: aoConfirmar },
  ]);
}
