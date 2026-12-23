import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "../auth/AuthContext";
import { enviarFilaPdf } from "../lib/eventos";
import {
  clearLocalUserData,
  epocaDosDados,
  getLastUserId,
  setLastUserId,
} from "../storage/clearLocal";
import { fullSync } from "./syncService";
import { deveSincronizar } from "./quandoSincronizar";
import { backfillProfileIds } from "../storage/projects";
import { criarExemploSePreciso } from "../storage/exemplo";
import { aplicarDadosPendentes, verificarPrimeiraEntrada } from "../storage/primeiraEntrada";
import { fecharPerguntasAbertas, MARCA_PRIMEIRA_ENTRADA } from "../storage/passosRegras";
import { lerMarcas } from "../storage/primeirosPassos";

type SyncCtx = {
  /** A conta é nova e a primeira entrada (src/ui/PrimeiraEntrada.tsx) deve aparecer */
  primeiraEntrada: boolean;
  fecharPrimeiraEntrada: () => void;
  /** Volta a abrir as três perguntas (cartão dos passos, a quem disse "Agora não") */
  abrirPrimeiraEntrada: () => void;
  /** Sobe quando a sincronização muda os dados do aparelho. Um ecrã que os
   *  mostra põe-na nas dependências do useFocusEffect, para os voltar a ler:
   *  sem isto, quem entrava num computador novo via "Sem projetos neste mês"
   *  até sair e voltar à lista (23/12/2026). */
  versaoDados: number;
  /** A primeira sincronização desta conta ainda não acabou: uma lista vazia
   *  quer dizer "a carregar", não "não tens nada". */
  aChegar: boolean;
};

const SyncContext = createContext<SyncCtx>({
  primeiraEntrada: false,
  fecharPrimeiraEntrada: () => {},
  abrirPrimeiraEntrada: () => {},
  versaoDados: 0,
  aChegar: false,
});
export const useSync = () => useContext(SyncContext);

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const lastSyncRef = useRef<number>(0);
  const [primeiraEntrada, setPrimeiraEntrada] = useState(false);
  const [versaoDados, setVersaoDados] = useState(0);
  // A conta cuja primeira sincronização já acabou (bem ou mal)
  const [prontaDe, setProntaDe] = useState<string | null>(null);
  // A conta com sessão AGORA: uma sincronização que ainda corre depois de
  // sair da conta (ou de trocar) não pode abrir a primeira entrada à seguinte.
  const uidRef = useRef<string | undefined>(user?.id);
  uidRef.current = user?.id;
  // Aberta pelo cartão dos passos (a quem disse "Agora não"): a sincronização
  // seguinte não a fecha por si — a conta já estava marcada como "adiada".
  const abertaAMao = useRef(false);
  // As perguntas estão abertas agora? (para o sync não as fechar a meio)
  const abertaRef = useRef(false);
  abertaRef.current = primeiraEntrada;

  async function runSync() {
    if (!user) return;
    const uid = user.id;

    // Entrou uma conta diferente da dona dos dados locais → limpa-os antes
    // de sincronizar (senão apareciam na conta nova e o upload do fullSync
    // enviava-os para a cloud dela). Sem marcador (1ª sessão com contas)
    // não se limpa: são dados pré-conta do próprio, o sync migra-os.
    const last = await getLastUserId();
    const switched = !!last && last !== uid;
    if (switched) await clearLocalUserData();
    await setLastUserId(uid);

    const now = Date.now();
    // No máximo uma vez a cada 30 s, a não ser que os dados do aparelho não
    // sejam desta conta: ver quandoSincronizar.ts
    if (!deveSincronizar({ uid, donoLocal: last, agora: now, ultima: lastSyncRef.current })) return;
    lastSyncRef.current = now;
    const epoca = epocaDosDados();
    const mudou = await fullSync(uid);
    // Entretanto saiu da conta ou entrou outra: nada desta corrida pode tocar
    // nos dados (ou na sessão) da seguinte
    // (a mesma pessoa pode ter saído e voltado a entrar: essa corrida é outra)
    if (uidRef.current !== uid || epoca !== epocaDosDados()) return;
    // Multi-perfil: carimba os projetos legados (sem profileId) com o perfil
    // ativo — depois do download, para carimbar já com os dados mais recentes.
    await backfillProfileIds();
    if (uidRef.current !== uid || epoca !== epocaDosDados()) return;
    // Os ecrãs abertos leram o aparelho antes do download: voltam a ler
    if (mudou) setVersaoDados((v) => v + 1);
    setProntaDe(uid);
    // Exportações de PDF registadas sem rede (ver lib/eventos.ts) e os dados
    // do diálogo de exportação que não chegaram ao perfil por falta de rede
    await enviarFilaPdf(uid);
    await aplicarDadosPendentes(uid);
    // Conta sem perfil e sem folhas, aqui e na nuvem → primeira entrada (três
    // perguntas e a folha da semana criada). Só DEPOIS do download: antes dele
    // uma conta antiga num aparelho novo parecia vazia. A folha de exemplo
    // espera pela resposta ("Agora não" cria-a — ver primeiraEntrada.ts).
    // Com as perguntas ABERTAS não se volta a decidir: quem foi ao WhatsApp
    // ver quanto ganha e voltou não pode perder o que escreveu (nem a conta
    // ficar "nao_aplica" por uma folha criada com o "+" entretanto). Só se
    // fecham se a conta já respondeu (noutro aparelho).
    if (abertaRef.current) {
      const m = await lerMarcas(uid);
      // Abertas pelo cartão dos passos, o "adiada" que já lá estava não as fecha
      if (uidRef.current === uid && fecharPerguntasAbertas(m[MARCA_PRIMEIRA_ENTRADA], abertaAMao.current)) {
        abertaAMao.current = false;
        setPrimeiraEntrada(false);
      }
      return;
    }
    const precisa = await verificarPrimeiraEntrada(uid);
    if (uidRef.current !== uid) return; // entretanto saiu da conta ou trocou
    if (precisa) {
      setPrimeiraEntrada(true);
      return;
    }
    // Quem ainda não tem nenhuma folha (local E na nuvem) recebe uma de exemplo,
    // uma vez por conta. Depois do download, para não a criar a quem só está
    // num aparelho novo.
    if (await criarExemploSePreciso(user as any)) setVersaoDados((v) => v + 1);
  }

  // Sync on login. A cada troca de conta (e ao sair) a primeira entrada fecha.
  useEffect(() => {
    abertaAMao.current = false;
    setPrimeiraEntrada(false);
    setProntaDe(null);
    let destaSessao = true;
    if (user) {
      const uid = user.id;
      // Aconteça o que acontecer, a lista não fica "a carregar" para sempre
      runSync()
        .catch((e) => console.error("[sync] runSync:", e))
        .finally(() => { if (destaSessao) setProntaDe(uid); });
    }
    return () => { destaSessao = false; };
  }, [user?.id]);

  // Sync on app foreground
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") runSync();
    });
    return () => sub.remove();
  }, [user?.id]);

  return (
    <SyncContext.Provider
      value={{
        primeiraEntrada,
        versaoDados,
        aChegar: !!user && prontaDe !== user.id,
        fecharPrimeiraEntrada: () => {
          abertaAMao.current = false;
          setPrimeiraEntrada(false);
        },
        abrirPrimeiraEntrada: () => {
          abertaAMao.current = true;
          setPrimeiraEntrada(true);
        },
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}
