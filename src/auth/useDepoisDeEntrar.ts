// src/auth/useDepoisDeEntrar.ts
//
// Com sessão, os ecrãs de entrar e de criar conta saem da frente: vai-se para
// onde a pessoa ia (um convite, um link de email — ver producao/destino.ts) ou
// para a página inicial (na web, a da produtora se foi como produtora que se
// registou ou andou da última vez). Só o ecrã à vista decide: o login fica montado por
// baixo do registo, e o destino só se lê uma vez.
import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Platform } from "react-native";

import { lerArea } from "../producao/area";
import { usarDestino } from "../producao/destino";
import { useAuth } from "./AuthContext";

/** `produtora`: veio da página das produtoras, e volta para lá já com sessão. */
export function useDepoisDeEntrar(produtora = false): void {
  const { user } = useAuth();
  const uid = user?.id;
  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      void (async () => {
        const destino = await usarDestino();
        const naProdutora = produtora || (Platform.OS === "web" && (await lerArea(user)) === "produtora");
        router.replace((destino ?? (naProdutora ? "/produtoras" : "/")) as any);
      })();
    }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  );
}
