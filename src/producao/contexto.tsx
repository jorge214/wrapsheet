// src/producao/contexto.tsx
//
// O que muda entre a app a sério e a maquete: de onde vêm os dados (repo e
// local), para onde se navega (rotas) e a língua. Sem provider vale a app a
// sério — os ecrãs do técnico abrem-se em qualquer sítio sem mais nada.
import { useFocusEffect } from "expo-router";
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import i18n from "../i18n/i18n";
import { linkConvite } from "./codigos";
import type { LocalTecnico } from "./local";
import { localAparelho } from "./localAparelho";
import { codigoDoErro, type CodigoErro, type Repo } from "./repo";
import { repoSupabase } from "./repoSupabase";

/** Os caminhos dos ecrãs. Parâmetros sempre em ?query: as rotas dinâmicas não
 *  abrem por link direto no site (export estático). */
export type Rotas = {
  inicio: string;
  producoes: string;
  nova: string;
  /** A ficha da produtora */
  produtora: string;
  /** Só na app a sério: a maquete não tem conta */
  definicoes?: string;
  producao: (id: string) => string;
  frente: (id: string, departamentoId?: string) => string;
  folha: (id: string, lugarId: string) => string;
  convite: (codigo?: string) => string;
  /** O link que se manda ao técnico (inteiro, com https://) */
  linkConvite: (codigo: string) => string;
  /** A folha do técnico, no editor */
  minhaFolha: (folhaId: string) => string;
  enviar: (folhaId: string) => string;
  /** O mesmo ecrã, só com as despesas */
  despesas: (folhaId: string) => string;
  faturar: (folhaId: string) => string;
  ficha: (perfilId?: string) => string;
};

const q = (s: string) => encodeURIComponent(s);

export const ROTAS: Rotas = {
  inicio: "/projects",
  producoes: "/produtoras",
  nova: "/produtoras/nova",
  produtora: "/produtoras/produtora",
  definicoes: "/produtoras/definicoes",
  producao: (id) => `/produtoras/ver?id=${q(id)}`,
  frente: (id, dep) => `/produtoras/frente?id=${q(id)}${dep ? `&dep=${q(dep)}` : ""}`,
  folha: (id, lugar) => `/produtoras/folha?id=${q(id)}&lugar=${q(lugar)}`,
  convite: (codigo) => `/convite${codigo ? `?c=${q(codigo)}` : ""}`,
  linkConvite,
  minhaFolha: (id) => `/projects/${q(id)}`,
  enviar: (id) => `/enviar?id=${q(id)}`,
  despesas: (id) => `/enviar?id=${q(id)}&so=despesas`,
  faturar: (id) => `/faturar?id=${q(id)}`,
  ficha: (perfil) => `/faturacao${perfil ? `?perfil=${q(perfil)}` : ""}`,
};

export type Textos = (chave: string, valores?: Record<string, string | number>) => string;

export type Ambiente = { repo: Repo; local: LocalTecnico; rotas: Rotas; maquete: boolean };
const AMBIENTE: Ambiente = { repo: repoSupabase, local: localAparelho, rotas: ROTAS, maquete: false };

const Ctx = createContext<Ambiente & { lingua?: string }>(AMBIENTE);

/** Muda o ambiente (a maquete) ou fixa a língua: a área da produtora é só em
 *  português, seja qual for a língua da app. */
export function AmbienteProducao({ ambiente, lingua, children }: { ambiente?: Ambiente; lingua?: string; children: React.ReactNode }) {
  const fora = useContext(Ctx);
  const valor = useMemo(() => ({ ...fora, ...(ambiente ?? {}), lingua: lingua ?? fora.lingua }), [fora, ambiente, lingua]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

/** `t("enviar.titulo")` procura `producao.enviar.titulo` em src/i18n/producao.*.json */
export function useProducao(): Ambiente & { t: Textos; lang: string } {
  const { lingua, ...amb } = useContext(Ctx);
  const { i18n: atual } = useTranslation();
  const lang = lingua ?? atual.language ?? "pt";
  const t = useMemo<Textos>(() => {
    const fixo = i18n.getFixedT(lang);
    return (chave, valores) => String(fixo(`producao.${chave}`, valores as any));
  }, [lang]);
  return { ...amb, t, lang };
}

// ─── Ler e agir ───────────────────────────────────────────────────────────────

export type Leitura<T> = {
  dados: T | undefined;
  /** Só quando não há nada para mostrar; com dados antigos à vista fica neles */
  erro: CodigoErro | null;
  aCarregar: boolean;
  recarregar: () => Promise<void>;
  /** Muda logo o que está no ecrã, sem esperar pela leitura seguinte */
  por: (d: T) => void;
};

/** Lê uma coisa do repo, e volta a lê-la cada vez que o ecrã ganha o foco (o
 *  técnico enviou, ou aprovou-se noutro ecrã). `chave` = o que se está a ver:
 *  mudá-la deita fora o que lá estava. */
export function useLeitura<T>(ler: () => Promise<T>, chave: string): Leitura<T> {
  const [estado, setEstado] = useState<{ chave: string; dados?: T; erro: CodigoErro | null; aCarregar: boolean }>({ chave, erro: null, aCarregar: true });
  const lerRef = useRef(ler);
  lerRef.current = ler;
  const pedido = useRef(0);

  const recarregar = useCallback(async () => {
    const n = ++pedido.current;
    setEstado((e) => (e.chave === chave ? { ...e, aCarregar: true } : { chave, erro: null, aCarregar: true }));
    try {
      const dados = await lerRef.current();
      if (n === pedido.current) setEstado({ chave, dados, erro: null, aCarregar: false });
    } catch (e) {
      if (n === pedido.current) setEstado((x) => ({ chave, dados: x.chave === chave ? x.dados : undefined, erro: codigoDoErro(e), aCarregar: false }));
    }
  }, [chave]);

  useFocusEffect(useCallback(() => { void recarregar(); }, [recarregar]));

  const minha = estado.chave === chave;
  return {
    dados: minha ? estado.dados : undefined,
    erro: minha && estado.dados === undefined ? estado.erro : null,
    aCarregar: !minha || estado.aCarregar,
    recarregar,
    por: useCallback((dados: T) => { pedido.current++; setEstado({ chave, dados, erro: null, aCarregar: false }); }, [chave]),
  };
}

/** Corre uma ação de cada vez e guarda a frase do erro, para o ecrã a mostrar.
 *  `correr` devolve true se correu bem. */
export function useAcao(): {
  ocupado: boolean;
  erro: string | null;
  codigo: CodigoErro | null;
  limpar: () => void;
  correr: (f: () => Promise<unknown>) => Promise<boolean>;
} {
  const { t } = useProducao();
  const [ocupado, setOcupado] = useState(false);
  const [codigo, setCodigo] = useState<CodigoErro | null>(null);
  const aCorrer = useRef(false);
  const correr = useCallback(async (f: () => Promise<unknown>) => {
    if (aCorrer.current) return false; // segundo toque no mesmo botão
    aCorrer.current = true;
    setOcupado(true);
    setCodigo(null);
    try {
      await f();
      return true;
    } catch (e) {
      const c = codigoDoErro(e);
      if (c === "inesperado") console.error("[producao]", e);
      setCodigo(c);
      return false;
    } finally {
      aCorrer.current = false;
      setOcupado(false);
    }
  }, []);
  return { ocupado, codigo, erro: codigo ? t(`erros.${codigo}`) : null, limpar: useCallback(() => setCodigo(null), []), correr };
}
