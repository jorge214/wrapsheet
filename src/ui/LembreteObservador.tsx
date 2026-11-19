// Lembrete diário (lib/lembrete.ts), a parte que vive com a app aberta:
//   • quando a sessão fica decidida, e sempre que muda, diz ao lembrete se há
//     sessão (sem ela fica em PAUSA — nada agendado, a escolha guardada — e
//     volta com ela) e põe o agendado em dia;
//   • sempre que a app volta ao primeiro plano, outra vez (a janela de 14 dias
//     anda para a frente; a permissão pode ter mudado nas definições do sistema);
//   • quando a língua muda, também: o texto das notificações já agendadas é o
//     da língua antiga (o reagendar refá-las, a língua entra no identificador);
//   • um toque na notificação — com a app aberta, no fundo ou fechada — abre
//     a lista de folhas, mas só com sessão (sem ela o AppShell manda para o
//     login, como a qualquer outra rota).
// Na web não faz nada (lembrete.web.ts).
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "../auth/AuthContext";
import i18n from "../i18n/i18n";
import { definirSessao, LEMBRETE_DISPONIVEL, ouvirToques, reagendarLembrete, ROTA_DO_LEMBRETE } from "../lib/lembrete";

export function LembreteObservador() {
  const { session, loading } = useAuth();
  const temSessao = !!session?.user?.id;
  const [pedido, setPedido] = useState(0);

  useEffect(() => {
    if (!LEMBRETE_DISPONIVEL) return;
    const pararToques = ouvirToques(() => setPedido((n) => n + 1));
    return () => pararToques();
  }, []);

  // Só depois de o AuthContext ter lido a sessão guardada: antes disso não se
  // sabe se é para agendar ou para pausar.
  useEffect(() => {
    if (!LEMBRETE_DISPONIVEL || loading) return;
    definirSessao(temSessao);
    reagendarLembrete();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") reagendarLembrete();
    });
    const aoMudarLingua = () => {
      reagendarLembrete();
    };
    i18n.on("languageChanged", aoMudarLingua);
    return () => {
      sub.remove();
      i18n.off("languageChanged", aoMudarLingua);
    };
  }, [loading, temSessao]);

  // Navega só depois de a sessão estar decidida: a frio, o toque chega antes
  // de o AuthContext ter lido a sessão guardada.
  useEffect(() => {
    if (!pedido || loading) return;
    setPedido(0);
    if (!session) return;
    const ir = () => router.navigate(ROTA_DO_LEMBRETE);
    try {
      ir();
    } catch {
      // A navegação ainda não estava montada (arranque a frio): tenta já a seguir
      setTimeout(() => {
        try {
          ir();
        } catch {}
      }, 400);
    }
  }, [pedido, loading, session]);

  return null;
}
