// src/auth/useDepoisDeEntrar.ts
//
// Com sessão, os ecrãs de entrar e de criar conta saem da frente: vai-se para
// onde a pessoa ia (um convite, um link de email — ver producao/destino.ts) ou
// para a página inicial. Só o ecrã à vista decide: o login fica montado por
// baixo do registo, e o destino só se lê uma vez.
import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";

import { usarDestino } from "../producao/destino";
import { useAuth } from "./AuthContext";

export function useDepoisDeEntrar(): void {
  const uid = useAuth().session?.user?.id;
  useFocusEffect(
    useCallback(() => {
      if (uid) void usarDestino().then((destino) => router.replace((destino ?? "/") as any));
    }, [uid])
  );
}
