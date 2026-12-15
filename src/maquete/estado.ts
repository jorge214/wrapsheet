// src/maquete/estado.ts
//
// Estado EM MEMÓRIA da maquete "WrapSheet Produção". Sem AsyncStorage, sem
// localStorage, sem Supabase: as ações (criar, enviar, aprovar…) duram
// enquanto se navega e desaparecem ao recarregar a página — é de propósito.
//
// Atualizações sempre IMUTÁVEIS (arrays e objetos novos), para o
// useSyncExternalStore ver a mudança e os ecrãs redesenharem.
import { useSyncExternalStore } from "react";

import {
  agoraIso,
  criarDadosIniciais,
  encontrarLugar,
  encontrarProducao,
  funcaoDoLugar,
  gerarCodigo,
  type Departamento,
  type Envio,
  type EstadoLugar,
  type FolhaMaquete,
  type Lugar,
  type Producao,
} from "./dados";

let producoes: Producao[] = criarDadosIniciais();
const ouvintes = new Set<() => void>();

function emitir() {
  for (const f of ouvintes) f();
}

function subscrever(f: () => void) {
  ouvintes.add(f);
  return () => {
    ouvintes.delete(f);
  };
}

const ler = () => producoes;

// ─── Leitura ──────────────────────────────────────────────────────────────────

/** Fotografia atual (fora de componentes). */
export function getProducoes(): Producao[] {
  return producoes;
}

/** Todas as produções (redesenha a cada ação). */
export function useProducoes(): Producao[] {
  return useSyncExternalStore(subscrever, ler, ler);
}

/** Uma produção pelo id (undefined se não existe). */
export function useProducao(id?: string | null): Producao | undefined {
  const todas = useProducoes();
  return encontrarProducao(todas, id);
}

/** Volta aos dados de exemplo (o mesmo que recarregar a página). */
export function reporMaquete(): void {
  producoes = criarDadosIniciais();
  emitir();
}

// ─── Ações ────────────────────────────────────────────────────────────────────

export type NovaProducao = {
  nome: string;
  produtora: string;
  nif: string;
  inicio: string; // YYYY-MM-DD
  fim: string;    // YYYY-MM-DD
  logo?: string;
  departamentos: { nome: string; lugares: number | { nome?: string; funcao?: string }[] }[];
};

/** Todos os códigos já usados, incluindo os cancelados (não se repetem). */
const todosOsCodigos = () =>
  producoes.flatMap((p) => [
    ...(p.codigosAnulados ?? []),
    ...p.departamentos.flatMap((d) => d.lugares.map((l) => l.codigo)),
  ]);

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "producao"
  );
}

let contador = 0;

/** Cria uma produção (com um convite por lugar) e devolve-a. */
export function criarProducao(dados: NovaProducao): Producao {
  contador++;
  const base = slug(dados.nome);
  let id = base;
  while (producoes.some((p) => p.id === id)) id = `${base}-${contador++}`;
  const codigos = new Set(todosOsCodigos());
  const departamentos: Departamento[] = dados.departamentos
    .filter((d) => d.nome.trim())
    .map((d, di) => {
      const lista = typeof d.lugares === "number" ? Array.from({ length: Math.max(0, d.lugares) }, () => ({})) : d.lugares;
      return {
        id: `${id}-dep-${di + 1}`,
        nome: d.nome.trim(),
        lugares: lista.map((l: { nome?: string; funcao?: string }, li): Lugar => {
          const codigo = gerarCodigo(codigos);
          codigos.add(codigo);
          return {
            id: `${id}-${di + 1}-${li + 1}`,
            nome: l.nome?.trim() || undefined,
            funcao: l.funcao?.trim() || undefined,
            codigo,
            estado: "convidado",
            envios: [],
          };
        }),
      };
    });
  const nova: Producao = {
    id,
    nome: dados.nome.trim() || "Produção sem nome",
    produtora: dados.produtora.trim(),
    nif: dados.nif.trim(),
    inicio: dados.inicio,
    fim: dados.fim,
    logo: dados.logo,
    departamentos,
  };
  producoes = [nova, ...producoes];
  emitir();
  return nova;
}

/** Aplica `mexe` ao lugar (imutável). Devolve o lugar novo, ou undefined. */
function mexerNoLugar(prodId: string, lugarId: string, mexe: (l: Lugar) => Lugar): Lugar | undefined {
  let novo: Lugar | undefined;
  producoes = producoes.map((p) =>
    p.id !== prodId
      ? p
      : {
          ...p,
          departamentos: p.departamentos.map((d) =>
            !d.lugares.some((l) => l.id === lugarId)
              ? d
              : { ...d, lugares: d.lugares.map((l) => (l.id === lugarId ? (novo = mexe(l)) : l)) }
          ),
        }
  );
  if (novo) emitir();
  return novo;
}

const mudarEstado = (estado: EstadoLugar) => (prodId: string, lugarId: string) =>
  mexerNoLugar(prodId, lugarId, (l) => ({ ...l, estado }));

/** O técnico aceitou o convite (Convidado → Aceite). Não mexe noutros estados. */
export function aceitarConvite(prodId: string, lugarId: string): Lugar | undefined {
  return mexerNoLugar(prodId, lugarId, (l) => (l.estado === "convidado" ? { ...l, estado: "aceite" } : l));
}

/** Anula o convite de um lugar e cria outro, com código novo.
 *  - Sem folha enviada: é o mesmo lugar, outra vez por aceitar.
 *  - Com folha enviada: essa folha é trabalho feito e fica na produção (com o
 *    convite fechado); a pessoa nova entra num lugar novo, logo a seguir.
 *  Devolve o lugar com o convite novo. */
function renovarConvite(prodId: string, lugarId: string, quem: { nome?: string; funcao?: string }): Lugar | undefined {
  const achado = encontrarLugar(encontrarProducao(producoes, prodId), lugarId);
  if (!achado || achado.lugar.conviteFechado) return undefined;
  const antigo = achado.lugar;
  const temFolha = antigo.envios.length > 0;
  const codigo = gerarCodigo(todosOsCodigos());
  const novo: Lugar = {
    id: temFolha ? `${antigo.id}-${codigo.toLowerCase()}` : antigo.id,
    nome: quem.nome?.trim() || undefined,
    funcao: quem.funcao?.trim() || undefined,
    codigo,
    estado: "convidado",
    envios: [],
  };
  producoes = producoes.map((p) =>
    p.id !== prodId
      ? p
      : {
          ...p,
          codigosAnulados: [...(p.codigosAnulados ?? []), antigo.codigo],
          departamentos: p.departamentos.map((d) =>
            d.id !== achado.departamento.id
              ? d
              : {
                  ...d,
                  lugares: d.lugares.flatMap((l) =>
                    l.id !== lugarId ? [l] : temFolha ? [{ ...l, conviteFechado: true }, novo] : [novo]
                  ),
                }
          ),
        }
  );
  emitir();
  return novo;
}

/** "Trocar pessoa": o convite antigo deixa de funcionar e o lugar passa para
 *  outra pessoa, com um código novo. */
export const trocarPessoa = renovarConvite;

/** "Cancelar convite": o convite antigo deixa de funcionar e o lugar fica
 *  livre (sem nome), com um código novo. */
export function cancelarConvite(prodId: string, lugarId: string): Lugar | undefined {
  const achado = encontrarLugar(encontrarProducao(producoes, prodId), lugarId);
  return achado && renovarConvite(prodId, lugarId, { funcao: funcaoDoLugar(achado.lugar) });
}

/** O técnico envia a folha: nova versão (v1, v2…), estado "Enviada", e a nota
 *  de devolução (se havia) fica resolvida. Devolve o envio criado. */
export function enviarFolha(
  prodId: string,
  lugarId: string,
  folha: FolhaMaquete,
  resumo?: string
): Envio | undefined {
  let envio: Envio | undefined;
  mexerNoLugar(prodId, lugarId, (l) => {
    envio = {
      versao: l.envios.length + 1,
      enviadoEm: agoraIso(),
      // Cópia: o técnico continua a mexer na folha dele, o envio fica parado
      folha: JSON.parse(JSON.stringify(folha)),
      resumoMudancas: resumo || undefined,
    };
    return { ...l, estado: "enviada", envios: [...l.envios, envio], notaDevolucao: undefined };
  });
  return envio;
}

/** Fase 2: a produtora aprova (a folha fecha). */
export const aprovar = mudarEstado("aprovada");

/** Fase 2: a produtora marca como paga. */
export const marcarPaga = mudarEstado("paga");

/** Fase 2: a produtora devolve a folha com uma nota. */
export function devolver(prodId: string, lugarId: string, nota: string): Lugar | undefined {
  return mexerNoLugar(prodId, lugarId, (l) => ({ ...l, estado: "devolvida", notaDevolucao: nota.trim() || undefined }));
}

/** Fase 2: só a produtora reabre uma folha aprovada/paga (volta a "Enviada"). */
export function reabrir(prodId: string, lugarId: string): Lugar | undefined {
  return mexerNoLugar(prodId, lugarId, (l) => ({ ...l, estado: l.envios.length ? "enviada" : "aceite" }));
}
