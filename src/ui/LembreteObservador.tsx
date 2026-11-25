// Lembrete diário (lib/lembrete.ts), a parte que vive com a app aberta:
//   • quando a sessão fica decidida, e sempre que muda, diz ao lembrete se há
//     sessão (sem ela fica em PAUSA — nada agendado, a escolha guardada — e
//     volta com ela) e põe o agendado em dia;
//   • sempre que a app volta ao primeiro plano, outra vez (a janela de 14 dias
//     anda para a frente; a permissão pode ter mudado nas definições do sistema);
//   • quando a língua muda, também: o texto das notificações já agendadas é o
//     da língua antiga (o reagendar refá-las, a língua entra no identificador);
//   • um toque na notificação — com a app aberta, no fundo ou fechada — abre
//     o registo rápido (/hoje) no dia de trabalho do lembrete (de madrugada é
//     a véspera: vem no conteúdo da notificação), mas só com sessão (sem ela
//     o AppShell manda para o login, como a qualquer outra rota).
// Na web não faz nada (lembrete.web.ts).
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "../auth/AuthContext";
import i18n from "../i18n/i18n";
import { definirSessao, LEMBRETE_DISPONIVEL, ouvirToques, reagendarLembrete } from "../lib/lembrete";
import { diaDoToque } from "../lib/lembreteDatas";
import { rotaHoje } from "./rotaHoje";

export function LembreteObservador() {
  const { session, loading } = useAuth();
  const temSessao = !!session?.user?.id;
  // O toque à espera de ser atendido: o dia a abrir (null = sem dia, como na
  // notificação de "Experimentar agora"). Um objeto novo por toque, para dois
  // toques seguidos no mesmo dia contarem como dois.
  const [pedido, setPedido] = useState<{ dia: string | null } | null>(null);

  useEffect(() => {
    if (!LEMBRETE_DISPONIVEL) return;
    const pararToques = ouvirToques((dados) => setPedido({ dia: diaDoToque(dados) }));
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
    setPedido(null);
    if (!session) return;
    // navigate e não push: com o registo rápido já à frente não se empilha um
    // segundo ecrã igual — fica um só, no dia do toque.
    const destino = rotaHoje({ dia: pedido.dia });
    const ir = () => router.navigate(destino);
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
