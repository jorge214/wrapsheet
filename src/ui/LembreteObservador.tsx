// Lembrete diário (lib/lembrete.ts), a parte que vive com a app aberta:
//   • ao arrancar e sempre que a app volta ao primeiro plano, põe o agendado
//     em dia (a janela de 14 dias anda para a frente; a permissão pode ter
//     mudado nas definições do sistema; a língua também);
//   • um toque na notificação — com a app aberta, no fundo ou fechada — abre
//     a lista de folhas, mas só com sessão (sem ela o AppShell manda para o
//     login, como a qualquer outra rota).
// Na web não faz nada (lembrete.web.ts).
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "../auth/AuthContext";
import { LEMBRETE_DISPONIVEL, ouvirToques, reagendarLembrete, ROTA_DO_LEMBRETE } from "../lib/lembrete";

export function LembreteObservador() {
  const { session, loading } = useAuth();
  const [pedido, setPedido] = useState(0);

  useEffect(() => {
    if (!LEMBRETE_DISPONIVEL) return;
    reagendarLembrete();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") reagendarLembrete();
    });
    const pararToques = ouvirToques(() => setPedido((n) => n + 1));
    return () => {
      sub.remove();
      pararToques();
    };
  }, []);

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
