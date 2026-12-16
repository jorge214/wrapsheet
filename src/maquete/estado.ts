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
  departamentoComNome,
  encontrarLugar,
  encontrarProducao,
  funcaoDoLugar,
  gerarCodigo,
  type Departamento,
  type Envio,
  type FolhaMaquete,
  type Lado,
  type Logos,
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
  agencia?: string;
  cliente?: string;
  logos?: Logos;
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

/** Quem a produtora espera num lugar (tudo opcional, só indicativo). */
export type Quem = { nome?: string; funcao?: string };

/** Um lugar por preencher, com o convite por aceitar. */
const lugarNovo = (id: string, codigo: string, quem: Quem): Lugar => ({
  id,
  nome: quem.nome?.trim() || undefined,
  funcao: quem.funcao?.trim() || undefined,
  codigo,
  estado: "convidado",
  envios: [],
});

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
          return lugarNovo(`${id}-${di + 1}-${li + 1}`, codigo, l);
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
    agencia: dados.agencia?.trim() || undefined,
    cliente: dados.cliente?.trim() || undefined,
    logos: dados.logos,
    departamentos,
  };
  producoes = [nova, ...producoes];
  emitir();
  return nova;
}

/** Muda a agência, o cliente/produto e os logótipos, em qualquer altura. O nome
 *  do filme, a produtora, o NIF e as datas não: já estão nas folhas dos técnicos. */
export function editarProducao(id: string, dados: { agencia?: string; cliente?: string; logos?: Logos }): void {
  producoes = producoes.map((p) =>
    p.id !== id ? p : { ...p, agencia: dados.agencia?.trim() || undefined, cliente: dados.cliente?.trim() || undefined, logos: dados.logos }
  );
  emitir();
}

/** Acrescenta lugares a uma produção já criada, cada um com o seu convite: no fim
 *  de um departamento que já existe (`depId`) ou num departamento novo
 *  (`nomeDep`). Os lugares e as folhas que já lá estão ficam como estavam.
 *  Um departamento com um nome que já existe não se repete: devolve undefined. */
export function acrescentarLugares(
  prodId: string,
  onde: { depId: string } | { nomeDep: string },
  quem: Quem[]
): { departamento: Departamento; lugares: Lugar[] } | undefined {
  const p = encontrarProducao(producoes, prodId);
  if (!p || !quem.length) return undefined;
  const codigos = new Set(todosOsCodigos());
  const lugares = quem.map((q) => {
    const codigo = gerarCodigo(codigos);
    codigos.add(codigo);
    return lugarNovo(`${p.id}-${codigo.toLowerCase()}`, codigo, q);
  });

  let departamento: Departamento;
  let departamentos: Departamento[];
  if ("depId" in onde) {
    const d = p.departamentos.find((x) => x.id === onde.depId);
    if (!d) return undefined;
    departamento = { ...d, lugares: [...d.lugares, ...lugares] };
    departamentos = p.departamentos.map((x) => (x.id === d.id ? departamento : x));
  } else {
    const nome = onde.nomeDep.trim();
    if (!nome || departamentoComNome(p, nome)) return undefined;
    departamento = { id: `${p.id}-dep-${lugares[0].codigo.toLowerCase()}`, nome, lugares };
    departamentos = [...p.departamentos, departamento];
  }
  producoes = producoes.map((x) => (x.id === prodId ? { ...x, departamentos } : x));
  emitir();
  return { departamento, lugares };
}

/** Só se tira um lugar que ninguém aceitou e que não tem folha. */
export const podeTirarLugar = (l: Lugar) => l.estado === "convidado" && !l.envios.length;

/** Tira um lugar a mais. O convite dele deixa de funcionar e, se era o último do
 *  departamento, o departamento sai também. Devolve se tirou. */
export function tirarLugar(prodId: string, lugarId: string): boolean {
  const achado = encontrarLugar(encontrarProducao(producoes, prodId), lugarId);
  if (!achado || !podeTirarLugar(achado.lugar)) return false;
  producoes = producoes.map((p) =>
    p.id !== prodId
      ? p
      : {
          ...p,
          codigosAnulados: [...(p.codigosAnulados ?? []), achado.lugar.codigo],
          departamentos: p.departamentos
            .map((d) => (d.id !== achado.departamento.id ? d : { ...d, lugares: d.lugares.filter((l) => l.id !== lugarId) }))
            .filter((d) => d.id !== achado.departamento.id || d.lugares.length > 0),
        }
  );
  emitir();
  return true;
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

/** O nome e a função indicativos de um lugar, com o mesmo convite. Depois de
 *  haver folha enviada valem os que o técnico pôs na folha, e já não se mudam. */
export function editarLugar(prodId: string, lugarId: string, quem: { nome?: string; funcao?: string }): Lugar | undefined {
  return mexerNoLugar(prodId, lugarId, (l) =>
    l.envios.length ? l : { ...l, nome: quem.nome?.trim() || undefined, funcao: quem.funcao?.trim() || undefined }
  );
}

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
  const novo = lugarNovo(temFolha ? `${antigo.id}-${codigo.toLowerCase()}` : antigo.id, codigo, quem);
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
                    l.id !== lugarId ? [l] : temFolha ? [{ ...l, conviteFechado: true, pedidoReabrir: undefined }, novo] : [novo]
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
 *  de devolução (se havia) fica resolvida. Enviar é a aprovação DELE; a da
 *  produtora, se já existia, era da versão anterior e cai. Uma folha fechada
 *  não recebe versões novas. Devolve o envio criado. */
export function enviarFolha(
  prodId: string,
  lugarId: string,
  folha: FolhaMaquete,
  resumo?: string
): Envio | undefined {
  let envio: Envio | undefined;
  mexerNoLugar(prodId, lugarId, (l) => {
    if (l.estado === "aprovada") return l;
    envio = {
      versao: l.envios.length + 1,
      enviadoEm: agoraIso(),
      // Cópia: o técnico continua a mexer na folha dele, o envio fica parado
      folha: JSON.parse(JSON.stringify(folha)),
      resumoMudancas: resumo || undefined,
    };
    return {
      ...l,
      estado: "enviada",
      envios: [...l.envios, envio],
      notaDevolucao: undefined,
      tecnicoAprovou: envio.enviadoEm,
      produtoraAprovou: undefined,
    };
  });
  return envio;
}

// ─── Fase 2: aprovar a dois, devolver, reabrir ────────────────────────────────

/** Um dos lados aprova a última versão enviada. A folha só fecha quando os dois
 *  aprovaram, por qualquer ordem. Só vale numa folha enviada. */
const aprovarComo = (lado: Lado) => (prodId: string, lugarId: string) =>
  mexerNoLugar(prodId, lugarId, (l) => {
    if (l.estado !== "enviada") return l;
    const novo: Lugar = { ...l, [lado === "tecnico" ? "tecnicoAprovou" : "produtoraAprovou"]: agoraIso() };
    return { ...novo, estado: novo.tecnicoAprovou && novo.produtoraAprovou ? "aprovada" : "enviada" };
  });

/** A produtora aprova. */
export const aprovar = aprovarComo("produtora");

/** O técnico aprova sem enviar versão nova (só é preciso depois de reabrir:
 *  enviar já conta como aprovação dele). */
export const aprovarTecnico = aprovarComo("tecnico");

/** A produtora devolve a folha com uma nota (e retira a aprovação dela, se a tinha dado). */
export function devolver(prodId: string, lugarId: string, nota: string): Lugar | undefined {
  return mexerNoLugar(prodId, lugarId, (l) => ({
    ...l,
    estado: "devolvida",
    notaDevolucao: nota.trim() || undefined,
    produtoraAprovou: undefined,
  }));
}

/** A produtora arrepende-se da devolução: a folha volta a contar como estava. */
export function retirarDevolucao(prodId: string, lugarId: string): Lugar | undefined {
  return mexerNoLugar(prodId, lugarId, (l) => (l.estado === "devolvida" ? { ...l, estado: "enviada", notaDevolucao: undefined } : l));
}

/** Um dos lados pede para reabrir uma folha fechada; o outro é que decide. */
export function pedirReabrir(prodId: string, lugarId: string, de: Lado, motivo: string): Lugar | undefined {
  return mexerNoLugar(prodId, lugarId, (l) =>
    l.estado === "aprovada" && !l.conviteFechado && !l.pedidoReabrir ? { ...l, pedidoReabrir: { de, motivo: motivo.trim(), em: agoraIso() }, pedidoRecusado: undefined } : l
  );
}

/** O outro lado não aceita: a folha fica fechada e quem pediu vê que não foi aceite. */
export function recusarPedido(prodId: string, lugarId: string): Lugar | undefined {
  return mexerNoLugar(prodId, lugarId, (l) =>
    l.pedidoReabrir ? { ...l, pedidoReabrir: undefined, pedidoRecusado: { de: l.pedidoReabrir.de, em: agoraIso() } } : l
  );
}

/** Quem pediu desistiu do pedido: a folha fica fechada, como estava. */
export function fecharPedido(prodId: string, lugarId: string): Lugar | undefined {
  return mexerNoLugar(prodId, lugarId, (l) => ({ ...l, pedidoReabrir: undefined }));
}

/** Reabre a folha (o outro lado aceitou o pedido): volta a "Enviada" e as DUAS
 *  aprovações caem. */
export function reabrir(prodId: string, lugarId: string): Lugar | undefined {
  return mexerNoLugar(prodId, lugarId, (l) => ({
    ...l,
    estado: l.envios.length ? "enviada" : "aceite",
    pedidoReabrir: undefined,
    pedidoRecusado: undefined,
    tecnicoAprovou: undefined,
    produtoraAprovou: undefined,
  }));
}
