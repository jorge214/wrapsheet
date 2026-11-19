// Os diálogos do lembrete diário (ver lib/lembrete.ts): a explicação quando
// não há permissão e a sugestão que aparece UMA vez por aparelho, depois do
// primeiro PDF exportado. Só no telemóvel/tablet (na web o lembrete não
// existe e estas funções não fazem nada).
import { Alert } from "react-native";
import i18n from "../i18n/i18n";
import {
  abrirDefinicoesDoSistema,
  deveSugerirLembrete,
  LEMBRETE_DISPONIVEL,
  lerLembrete,
  ligarLembrete,
  marcarSugestaoMostrada,
} from "../lib/lembrete";

const t = (k: string, defaultValue: string, o?: Record<string, unknown>) => i18n.t(k, { defaultValue, ...(o ?? {}) });

/** Sem permissão: explica e oferece as definições do sistema. */
export function explicarSemPermissao(): void {
  Alert.alert(
    t("reminder_denied_title", "Notificações desligadas"),
    t(
      "reminder_denied_msg",
      "Para receberes o lembrete, permite as notificações do WrapSheet nas definições do dispositivo."
    ),
    [
      { text: t("reminder_not_now", "Agora não"), style: "cancel" },
      { text: t("reminder_open_settings", "Abrir definições"), onPress: abrirDefinicoesDoSistema },
    ]
  );
}

/** Liga o lembrete; sem permissão, explica. Devolve se ficou ligado. */
export async function ligarComExplicacao(hora?: string): Promise<boolean> {
  const r = await ligarLembrete(hora).catch(() => "bloqueada" as const);
  if (r === "sim") return true;
  explicarSemPermissao();
  return false;
}

let aSugerir = false;

/**
 * A sugestão única: "Queres um lembrete às 20:00…?". Marca-se como mostrada
 * ANTES de aparecer — no máximo uma vez por aparelho, responda-se ou não.
 * Espera um pouco: chamada logo depois da folha de partilha do PDF fechar,
 * e um alerta a meio da animação de saída dela pode não aparecer no iOS.
 */
export async function sugerirLembrete(): Promise<void> {
  if (!LEMBRETE_DISPONIVEL || aSugerir) return;
  aSugerir = true;
  try {
    if (!(await deveSugerirLembrete())) return;
    await marcarSugestaoMostrada();
    const { hora } = await lerLembrete();
    await new Promise((r) => setTimeout(r, 700));
    Alert.alert(
      t("reminder_daily", "Lembrete diário"),
      t(
        "reminder_suggest_msg",
        "Queres um lembrete às {{hora}} para preencheres as horas do dia? Podes mudar a hora ou desligá-lo nas Definições.",
        { hora }
      ),
      [
        { text: t("reminder_not_now", "Agora não"), style: "cancel" },
        {
          text: t("reminder_yes", "Sim"),
          onPress: () => {
            ligarComExplicacao(hora).catch(() => {});
          },
        },
      ]
    );
  } catch {
    /* nunca atrapalha o export */
  } finally {
    aSugerir = false;
  }
}
