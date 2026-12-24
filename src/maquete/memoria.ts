// src/maquete/memoria.ts
//
// A "base de dados" da maquete: responde ao mesmo que a verdadeira (as funções
// producao_* de supabase/migrations/0011) e recusa o mesmo, mas em variáveis.
// Nada sai do browser; recarregar a página repõe os exemplos.
//
// Quem visita a maquete faz os dois papéis: é a produtora (as produções são
// todas dela) e é também a Ana, uma técnica com dois perfis.
import { DECISOES, acoesPossiveis, folhaFechada, foraDoTotal, podeTirarLugar, tecnicoPodeEnviar } from "../producao/estados";
import { gerarCodigo, normalizarCodigo } from "../producao/codigos";
import { agoraIso, dataValida, hojeIso, somarDias } from "../producao/datas";
import { compararRecibo } from "../producao/faturar";
import { faltasNaFicha } from "../producao/ficha";
import { funcaoDoLugar, nomeDoLugar } from "../producao/frente";
import { erroRegras } from "../producao/regras";
import { ErroProducao, type CodigoErro, type Quem, type Repo } from "../producao/repo";
import type { Despesa, Documento, Ligacao, LigacaoCancelada, Lugar, Producao, ProducaoResumo, ProducaoDoTecnico } from "../producao/tipos";
import type { Profile } from "../storage/profile";
import type { ProjectState } from "../storage/projects";
import { empresaExemplo, folhasExemplo, perfisExemplo, producoesExemplo, type DepartamentoMem, type LugarMem, type ProducaoMem } from "./exemplos";

type DocumentoMem = { doc: Documento; lugarId: string; tipo: "despesa" | "recibo"; enviado: boolean; uri: string };

type Estado = {
  /** A ficha da produtora (as produções são todas dela) */
  empresa: { nome: string; nif: string; logo: string | null };
  producoes: ProducaoMem[];
  /** Códigos que já não servem: nunca mais se repetem */
  anulados: string[];
  canceladas: LigacaoCancelada[];
  documentos: Record<string, DocumentoMem>;
  perfis: Profile[];
  /** As folhas da Ana (o que na app está no aparelho dela) */
  folhas: Record<string, ProjectState>;
  /** A Ana tem a sessão aberta? (false = abrir um convite sem conta) */
  comConta: boolean;
};

function inicial(): Estado {
  const producoes = producoesExemplo();
  return { empresa: empresaExemplo(), producoes, anulados: [], canceladas: [], documentos: {}, perfis: perfisExemplo(), folhas: folhasExemplo(producoes), comConta: true };
}

export let S: Estado = inicial();
/** Volta aos exemplos (o mesmo que recarregar a página). */
export const reporMaquete = (): void => void (S = inicial());

/** Uma cópia, como se viesse da rede: mexer nela não mexe no que está guardado. */
export const copia = <T,>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

let contador = 0;
export const novoId = (prefixo: string) => `${prefixo}-${++contador}`;

const erro = (codigo: CodigoErro): never => { throw new ErroProducao(codigo); };
const texto = (s: string | null | undefined, max: number): string | null => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max).trim() || null;
const r2 = (n: number) => Math.round(n * 100) / 100;

// ─── Procurar ─────────────────────────────────────────────────────────────────

type Achado = { p: ProducaoMem; d: DepartamentoMem; l: LugarMem };

const todos = (): Achado[] => S.producoes.flatMap((p) => p.departamentos.flatMap((d) => d.lugares.map((l) => ({ p, d, l }))));

function producaoAberta(id: string, aberta = true): ProducaoMem {
  const p = S.producoes.find((x) => x.id === id) ?? erro("nao_encontrada");
  if (aberta && p.fechadaEm) erro("fechada");
  return p;
}

function lugar(id: string, o: { daAna?: boolean; aberta?: boolean } = {}): Achado {
  const a = todos().find((x) => x.l.id === id && (!o.daAna || !!x.l.folhaId)) ?? erro("nao_encontrada");
  if (o.aberta !== false && a.p.fechadaEm) erro("fechada");
  return a;
}

function departamento(id: string): { p: ProducaoMem; d: DepartamentoMem } {
  const p = S.producoes.find((x) => x.departamentos.some((d) => d.id === id)) ?? erro("nao_encontrada");
  return { p: producaoAberta(p.id), d: p.departamentos.find((d) => d.id === id)! };
}

const versao = (l: LugarMem) => l.envios.length;
const codigoNovo = () => gerarCodigo([...S.anulados, ...todos().map((x) => x.l.codigo ?? "")]);

function lugarNovo(q: Quem): LugarMem {
  return { id: novoId("lugar"), nome: texto(q.nome, 80), funcao: texto(q.funcao, 80), codigo: codigoNovo(), estado: "convidado", envios: [] };
}

// ─── O que sai ────────────────────────────────────────────────────────────────

/** Um lugar visto pela produtora: sem o que é só do técnico (a folha dele, as
 *  despesas por enviar), e com a folha resumida, como em producao_ver. */
function lugarParaFora({ envios, folhaId: _f, despesas: _d, ...l }: LugarMem): Lugar {
  const e = envios[envios.length - 1];
  return {
    ...l,
    envio: e && {
      ...e,
      folha: {
        formato: e.folha.formato,
        perfil: { nome: e.folha.perfil.nome, funcao: e.folha.perfil.funcao, departamento: e.folha.perfil.departamento } as any,
        projeto: e.folha.projeto, dias: e.folha.dias, tabela: e.folha.tabela, fiscal: e.folha.fiscal,
      },
    },
    versoes: envios.map(({ versao, enviadoEm, mensagem }) => ({ versao, enviadoEm, mensagem })),
  };
}

const producaoParaFora = (p: ProducaoMem): Producao =>
  copia({ ...p, departamentos: p.departamentos.map((d) => ({ ...d, lugares: d.lugares.map(lugarParaFora) })) });

function resumo(p: ProducaoMem): ProducaoResumo {
  const lugares = p.departamentos.flatMap((d) => d.lugares);
  const com = lugares.filter((l) => l.envios.length).map((l) => ({ estado: l.estado, t: l.envios[l.envios.length - 1].totais }));
  const contam = com.filter((x) => !foraDoTotal(x.estado));
  const fora = com.filter((x) => foraDoTotal(x.estado));
  const soma = (xs: typeof com, k: "base" | "iva" | "retencao" | "liquido" | "reembolsos" | "transferir") => r2(xs.reduce((s, x) => s + (x.t[k] ?? 0), 0));
  const porEstado = { convidado: 0, aceite: 0, enviada: 0, devolvida: 0, aprovada: 0, paga: 0 };
  for (const l of lugares) porEstado[l.estado]++;
  const orcamentos = p.departamentos.flatMap((d) => (d.orcamento == null ? [] : [d.orcamento]));
  // Pelos totais do envio, como a base de dados (os ecrãs comparam pelo motor)
  const porConfirmar = lugares.filter((l) => l.recibo && l.aprovadaVersao != null
    && (l.recibo.versao !== l.aprovadaVersao || compararRecibo(l.recibo, l.envios[l.envios.length - 1].totais).length));
  const { departamentos: _d, logos: _l, ...dados } = p;
  return {
    ...dados,
    recibosPorConfirmar: porConfirmar.length,
    orcamento: orcamentos.length ? r2(orcamentos.reduce((a, b) => a + b, 0)) : null,
    lugares: lugares.length, comFolha: com.length, porEstado,
    totais: {
      contadas: contam.length, base: soma(contam, "base"), iva: soma(contam, "iva"), retencao: soma(contam, "retencao"),
      liquido: soma(contam, "liquido"), reembolsos: soma(contam, "reembolsos"), transferir: soma(contam, "transferir"),
    },
    porCorrigir: { folhas: fora.length, base: soma(fora, "base") },
  };
}

/** Um lugar visto pela Ana: a produção sem orçamentos nem outras pessoas. */
function ligacao({ p, d, l }: Achado): Ligacao {
  const { nome, produtora, nif, inicio, fim, agencia, cliente, fechadaEm, dadosApagadosEm, regras } = p;
  const producao: ProducaoDoTecnico = { nome, produtora, nif, inicio, fim, agencia, cliente, fechadaEm, dadosApagadosEm, regras };
  return copia({
    lugarId: l.id, folhaId: l.folhaId!, estado: l.estado, conviteFechado: !!l.conviteFechado, aceiteEm: l.aceiteEm, nota: l.nota,
    aprovadaEm: l.aprovadaEm, aprovadaVersao: l.aprovadaVersao, pagaEm: l.pagaEm, pagaRef: l.pagaRef,
    departamento: d.nome, funcao: l.funcao, producao,
    versoes: l.envios.map(({ versao, enviadoEm, mensagem, totais }) => ({ versao, enviadoEm, mensagem, totais })),
    recibo: l.recibo, despesas: [...(l.despesas ?? [])].sort((a, b) => a.data.localeCompare(b.data)),
  });
}

// ─── Validar ──────────────────────────────────────────────────────────────────

function datasCertas(inicio: string, fim: string): void {
  if (!dataValida(inicio) || !dataValida(fim) || fim < inicio) erro("dados_invalidos");
}

const orcamentoCerto = (n: number | null | undefined): number | null => (n == null ? null : Number.isFinite(n) && n >= 0 ? r2(n) : erro("dados_invalidos"));

function departamentoNovo(p: ProducaoMem, nome: string, orcamento?: number | null): DepartamentoMem {
  const n = texto(nome, 60) ?? erro("dados_invalidos");
  if (p.departamentos.some((d) => d.nome.toLowerCase() === n.toLowerCase())) erro("departamento_repetido");
  if (p.departamentos.length >= 40) erro("limite");
  const d: DepartamentoMem = { id: novoId("dep"), nome: n, orcamento: orcamentoCerto(orcamento), lugares: [] };
  p.departamentos.push(d);
  return d;
}

/** Deita fora as despesas e os documentos por enviar de um lugar. */
function limparPorEnviar(l: LugarMem): void {
  l.despesas = undefined;
  for (const [id, x] of Object.entries(S.documentos)) if (x.lugarId === l.id && !x.enviado) delete S.documentos[id];
}

const semDono = { folhaId: undefined, aceiteEm: null, aceitePor: null } as const;

const empresaParaFora = () => ({ id: "empresa", ...S.empresa, producoes: S.producoes.length, sozinha: true });

// ─── As respostas ─────────────────────────────────────────────────────────────

export const repoMemoria: Repo = {
  // ── Produtora ──
  minhaProdutora: async () => empresaParaFora(),
  gravarProdutora: async (p) => {
    S.empresa = {
      nome: "nome" in p ? (texto(p.nome, 120) ?? erro("dados_invalidos")) : S.empresa.nome,
      nif: "nif" in p ? (texto(p.nif, 30) ?? "") : S.empresa.nif,
      logo: "logo" in p ? (p.logo ?? null) : S.empresa.logo,
    };
    return empresaParaFora();
  },
  lista: async () => S.producoes.map(resumo).map(copia).sort((a, b) => b.inicio.localeCompare(a.inicio)),
  ver: async (id) => {
    const p = S.producoes.find((x) => x.id === id);
    return p ? producaoParaFora(p) : null;
  },
  equipa: async () =>
    todos().flatMap(({ p, d, l }, i) => {
      const fora = lugarParaFora(l);
      if (!l.envios.length && !l.nome) return [];
      return [{ nome: nomeDoLugar(fora, i), funcao: funcaoDoLugar(fora) || null, departamento: d.nome, producao: p.nome, produtora: p.produtora, nif: p.nif, fim: p.fim }];
    }).sort((a, b) => b.fim.localeCompare(a.fim)),
  criar: async (n) => {
    datasCertas(n.inicio, n.fim);
    if (erroRegras(n.regras)) erro("dados_invalidos");
    const p: ProducaoMem = {
      id: novoId("producao"), nome: texto(n.nome, 120) ?? erro("dados_invalidos"), produtora: texto(n.produtora, 120) ?? erro("dados_invalidos"),
      nif: texto(n.nif, 30) ?? "", inicio: n.inicio, fim: n.fim, agencia: texto(n.agencia, 120), cliente: texto(n.cliente, 120),
      logos: n.logos, regras: copia(n.regras), criadaEm: agoraIso(), departamentos: [],
    };
    for (const d of n.departamentos) departamentoNovo(p, d.nome, d.orcamento);
    S.producoes.push(p); // já na lista, para os códigos novos não se repetirem
    n.departamentos.forEach((d, i) => d.lugares.forEach((q) => p.departamentos[i].lugares.push(lugarNovo(q))));
    return p.id;
  },
  editar: async (id, m) => {
    const p = producaoAberta(id);
    const n = {
      ...p,
      ...("nome" in m ? { nome: texto(m.nome, 120) ?? erro("dados_invalidos") } : {}),
      ...("produtora" in m ? { produtora: texto(m.produtora, 120) ?? erro("dados_invalidos") } : {}),
      ...("nif" in m ? { nif: texto(m.nif, 30) ?? "" } : {}),
      ...("inicio" in m ? { inicio: m.inicio! } : {}),
      ...("fim" in m ? { fim: m.fim! } : {}),
      ...("agencia" in m ? { agencia: texto(m.agencia, 120) } : {}),
      ...("cliente" in m ? { cliente: texto(m.cliente, 120) } : {}),
      ...("logos" in m ? { logos: m.logos } : {}),
      ...(m.regras ? { regras: copia(m.regras) } : {}),
    };
    datasCertas(n.inicio, n.fim);
    if (erroRegras(n.regras)) erro("dados_invalidos");
    const nasFolhas = (x: ProducaoMem) => JSON.stringify([x.nome, x.produtora, x.nif, x.regras.heA, x.regras.heB, x.regras.descanso]);
    if (nasFolhas(n) !== nasFolhas(p) && p.departamentos.some((d) => d.lugares.some((l) => l.estado === "enviada" || folhaFechada(l.estado)))) erro("ja_tem_folhas");
    Object.assign(p, n);
  },
  juntarLugares: async (id, alvo, quem) => {
    const p = producaoAberta(id);
    if (quem.length > 100) erro("limite");
    const d = "departamentoId" in alvo
      ? (quem.length ? p.departamentos.find((x) => x.id === alvo.departamentoId) : undefined) ?? erro("nao_encontrada")
      : departamentoNovo(p, alvo.nome, alvo.orcamento);
    return quem.map((q) => {
      const l = lugarNovo(q);
      d.lugares.push(l);
      return { id: l.id, codigo: l.codigo! };
    });
  },
  editarDepartamento: async (id, m) => {
    const { p, d } = departamento(id);
    if ("nome" in m) {
      const nome = texto(m.nome, 60) ?? erro("dados_invalidos");
      if (p.departamentos.some((x) => x !== d && x.nome.toLowerCase() === nome.toLowerCase())) erro("departamento_repetido");
      d.nome = nome;
    }
    if ("orcamento" in m) d.orcamento = orcamentoCerto(m.orcamento);
  },
  tirarDepartamento: async (id) => {
    const { p, d } = departamento(id);
    if (d.lugares.length) erro("departamento_com_lugares");
    p.departamentos = p.departamentos.filter((x) => x !== d);
  },
  editarLugar: async (id, q) => {
    const { l } = lugar(id);
    if (versao(l)) erro("ja_tem_folhas");
    l.nome = texto(q.nome, 80);
    l.funcao = texto(q.funcao, 80);
  },
  tirarLugar: async (id) => {
    const { p, d, l } = lugar(id);
    if (!podeTirarLugar(lugarParaFora(l))) erro("lugar_ocupado");
    S.anulados.push(l.codigo!);
    d.lugares = d.lugares.filter((x) => x !== l);
    if (!d.lugares.length && d.orcamento == null) p.departamentos = p.departamentos.filter((x) => x !== d);
  },
  renovarConvite: async (id, quem) => {
    const { p, d, l } = lugar(id);
    if (l.conviteFechado) erro("convite_fechado");
    S.anulados.push(l.codigo!);
    if (versao(l)) {
      // A folha enviada é trabalho feito: fica, e a pessoa nova entra a seguir
      const novo = lugarNovo(quem ?? {});
      l.conviteFechado = true;
      l.codigo = null;
      d.lugares.splice(d.lugares.indexOf(l) + 1, 0, novo);
      return { lugarId: novo.id, codigo: novo.codigo! };
    }
    if (l.folhaId) S.canceladas.push({ folhaId: l.folhaId, em: agoraIso(), producao: p.nome, produtora: p.produtora });
    limparPorEnviar(l);
    Object.assign(l, { ...semDono, estado: "convidado", codigo: codigoNovo(), nome: texto(quem?.nome, 80), funcao: texto(quem?.funcao, 80) });
    return { lugarId: l.id, codigo: l.codigo! };
  },
  decidir: async (id, acao, v, o = {}) => {
    const { l } = lugar(id);
    if (v !== versao(l)) erro("versao_diferente");
    if (l.estado !== DECISOES[acao].de) erro("estado_diferente");
    if (!acoesPossiveis(l).includes(acao)) erro("convite_fechado");
    const nota = o.nota?.trim().slice(0, 1000) || null;
    if (acao === "devolver" && !nota) erro("falta_nota");
    if (acao === "pagar" && (!dataValida(o.data) || o.data! > somarDias(hojeIso(), 1) || o.data! < somarDias(hojeIso(), -1500))) erro("data_invalida");
    l.estado = DECISOES[acao].para;
    l.nota = acao === "devolver" ? nota : null;
    if (acao === "aprovar") Object.assign(l, { aprovadaEm: agoraIso(), aprovadaVersao: v });
    if (acao === "reabrir") Object.assign(l, { aprovadaEm: null, aprovadaVersao: null });
    if (acao === "pagar") Object.assign(l, { pagaEm: o.data, pagaRef: texto(o.ref, 80) });
    if (acao === "anular_pagamento") Object.assign(l, { pagaEm: null, pagaRef: null });
  },
  fechar: async (id) => void (producaoAberta(id).fechadaEm = agoraIso()),
  reabrir: async (id) => {
    const p = producaoAberta(id, false);
    if (p.dadosApagadosEm) erro("dados_apagados");
    p.fechadaEm = null;
    p.arquivadaEm = null;
  },
  arquivar: async (id, sim) => {
    const p = producaoAberta(id, false);
    if (sim && !p.fechadaEm) erro("estado_diferente");
    p.arquivadaEm = sim ? p.arquivadaEm ?? agoraIso() : null;
  },
  apagar: async (id) => {
    const p = producaoAberta(id, false);
    const lugares = p.departamentos.flatMap((d) => d.lugares);
    // A regra de podeApagarProducao (estados.ts)
    if (lugares.some(versao) && !(p.fechadaEm && lugares.every((l) => !folhaFechada(l.estado) && !l.recibo))) erro("ja_tem_folhas");
    S.anulados.push(...lugares.map((l) => l.codigo!));
    for (const l of lugares) if (l.folhaId) S.canceladas.push({ folhaId: l.folhaId, em: agoraIso(), producao: null, produtora: null });
    S.producoes = S.producoes.filter((x) => x !== p);
  },

  // ── Técnico (a Ana) ──
  convite: async (txt) => {
    const codigo = normalizarCodigo(txt);
    if (S.anulados.includes(codigo)) return { estado: "anulado" };
    const a = todos().find((x) => x.l.codigo === codigo);
    if (!a) return { estado: "desconhecido" };
    if (a.l.folhaId && S.comConta) return { estado: "meu", codigo, ligacao: ligacao(a) };
    if (a.l.estado !== "convidado") return { estado: "usado" };
    if (a.p.fechadaEm) return { estado: "fechada" };
    const { nome, produtora, inicio, fim, regras } = a.p;
    return copia({ estado: "livre" as const, codigo, producao: { nome, produtora, inicio, fim, regras }, departamento: a.d.nome, funcao: a.l.funcao, ...(S.comConta ? { nome: a.l.nome } : {}) });
  },
  aceitar: async (txt, folhaId, nome) => {
    if (!S.comConta) erro("sem_sessao");
    const c = await repoMemoria.convite(txt);
    if (c.estado !== "livre") return c;
    if (todos().some((x) => x.l.folhaId === folhaId)) erro("folha_ja_ligada");
    const a = todos().find((x) => x.l.codigo === c.codigo)!;
    Object.assign(a.l, { estado: "aceite", folhaId, aceiteEm: agoraIso(), aceitePor: texto(nome, 80) });
    return { estado: "meu", codigo: c.codigo, ligacao: ligacao(a) };
  },
  minhas: async () => ({
    ligacoes: todos().filter((x) => x.l.folhaId).map(ligacao),
    canceladas: copia(S.canceladas.filter((c) => !todos().some((x) => x.l.folhaId === c.folhaId))),
  }),
  religar: async (id, folhaId) => {
    const a = lugar(id, { daAna: true });
    if (a.l.conviteFechado) erro("convite_fechado");
    if (folhaFechada(a.l.estado)) erro("estado_diferente");
    if (todos().some((x) => x.l !== a.l && x.l.folhaId === folhaId)) erro("folha_ja_ligada");
    a.l.folhaId = folhaId;
    return ligacao(a);
  },
  desistir: async (id) => {
    const { l } = lugar(id, { daAna: true });
    if (l.estado !== "aceite" || versao(l)) erro("ja_tem_folhas");
    limparPorEnviar(l);
    Object.assign(l, { ...semDono, estado: "convidado" });
  },
  subirDocumento: async (id, tipo, f) => {
    const { l } = lugar(id, { daAna: true });
    if (tipo === "despesa" ? !tecnicoPodeEnviar(l) : !folhaFechada(l.estado)) erro(l.conviteFechado ? "convite_fechado" : "estado_diferente");
    if (tipo === "recibo" && f.mime !== "application/pdf") erro("ficheiro_tipo");
    const doc: Documento = { id: novoId("doc"), nome: f.nome, mime: f.mime, caminho: novoId("ficheiro") };
    S.documentos[doc.id] = { doc, lugarId: l.id, tipo, enviado: false, uri: f.uri };
    return copia(doc);
  },
  apagarDocumento: async (id) => {
    if (S.documentos[id] && !S.documentos[id].enviado) delete S.documentos[id];
  },
  gravarDespesa: async (id, n) => {
    const { l } = lugar(id, { daAna: true });
    if (!tecnicoPodeEnviar(l)) erro(l.conviteFechado ? "convite_fechado" : "estado_diferente");
    const doc = S.documentos[n.documentoId];
    if (!doc || doc.lugarId !== l.id || doc.tipo !== "despesa") erro("documento_em_falta");
    if (!dataValida(n.data) || !(n.valor > 0)) erro("dados_invalidos");
    const d: Despesa = { id: n.id ?? novoId("despesa"), tipo: n.tipo, descricao: texto(n.descricao, 200) ?? erro("dados_invalidos"), data: n.data, valor: r2(n.valor), documento: copia(doc.doc) };
    const antes = (l.despesas ??= []);
    const i = antes.findIndex((x) => x.id === n.id);
    if (n.id && i < 0) erro("nao_encontrada");
    if (i < 0) antes.push(d);
    else {
      const velho = antes[i].documento?.id;
      antes[i] = d;
      if (velho && velho !== n.documentoId) await repoMemoria.apagarDocumento(velho);
    }
    return d.id;
  },
  apagarDespesa: async (id) => {
    const a = todos().find((x) => x.l.despesas?.some((d) => d.id === id));
    if (!a) return;
    const { l } = lugar(a.l.id, { daAna: true });
    if (!tecnicoPodeEnviar({ ...l, conviteFechado: false })) erro("estado_diferente");
    const d = l.despesas!.find((x) => x.id === id)!;
    l.despesas = l.despesas!.filter((x) => x !== d);
    if (d.documento) await repoMemoria.apagarDocumento(d.documento.id);
  },
  enviar: async (id, e) => {
    const a = lugar(id, { daAna: true });
    const { p, l } = a;
    if (!tecnicoPodeEnviar(l)) erro(l.conviteFechado ? "convite_fechado" : "estado_diferente");
    if (e.versaoAnterior !== versao(l)) erro("versao_diferente");
    if (!e.folha.dias.length) erro("dados_invalidos");
    if (!e.folha.perfil.nome?.trim()) erro("falta_nome");
    if (faltasNaFicha(e.ficha).length) erro("ficha_incompleta");
    const despesas = l.despesas ?? [];
    const soma = (tipo: Despesa["tipo"]) => despesas.filter((d) => d.tipo === tipo).reduce((s, d) => s + d.valor, 0);
    const t = e.totais;
    if (Math.abs(t.base + t.iva - t.retencao - t.liquido) > 0.02 || Math.abs(t.liquido + t.reembolsos - t.transferir) > 0.02) erro("dados_invalidos");
    if (Math.abs(t.despesas - soma("faturada")) > 0.02 || Math.abs(t.reembolsos - soma("reembolso")) > 0.02) erro("despesas_diferentes");
    l.envios.push(copia({
      versao: versao(l) + 1, enviadoEm: agoraIso(), ficha: e.ficha, despesas, totais: t, regras: p.regras, mensagem: e.mensagem?.trim() || null,
      folha: { ...e.folha, projeto: { ...e.folha.projeto, filme: p.nome, produtora: p.produtora, nifProdutora: p.nif } },
    }));
    for (const d of despesas) if (d.documento && S.documentos[d.documento.id]) S.documentos[d.documento.id].enviado = true;
    Object.assign(l, { estado: "enviada", nota: null, aprovadaEm: null, aprovadaVersao: null });
    return ligacao(a);
  },
  gravarRecibo: async (id, r) => {
    const a = lugar(id, { daAna: true });
    if (!folhaFechada(a.l.estado)) erro("estado_diferente");
    const doc = S.documentos[r.documentoId];
    if (!doc || doc.lugarId !== a.l.id || doc.tipo !== "recibo") erro("documento_em_falta");
    if (!(r.base >= 0 && r.iva >= 0 && r.retencao >= 0)) erro("dados_invalidos");
    doc.enviado = true;
    a.l.recibo = {
      versao: a.l.aprovadaVersao ?? versao(a.l), numero: texto(r.numero, 60), base: r2(r.base), iva: r2(r.iva), retencao: r2(r.retencao),
      total: r2(r2(r.base) + r2(r.iva) - r2(r.retencao)), enviadoEm: agoraIso(), documento: copia(doc.doc),
    };
    return ligacao(a);
  },

  // ── Os dois ──
  envio: async (id, v) => {
    const { l } = lugar(id, { aberta: false });
    return copia(l.envios.find((e) => e.versao === (v ?? versao(l))) ?? erro("nao_encontrada"));
  },
  linkDocumento: async (d) => S.documentos[d.id]?.uri ?? documentoDeExemplo(d.nome),
};

/** Um desenho no lugar da fotografia ou do PDF dos exemplos. */
function documentoDeExemplo(nome: string): string {
  const limpo = nome.replace(/[<>&"]/g, "");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="595" height="842" viewBox="0 0 595 842"><rect width="595" height="842" fill="#fff"/>` +
    `<rect x="40" y="40" width="515" height="762" fill="none" stroke="#bbb"/>` +
    `<text x="297" y="400" font-family="Arial, sans-serif" font-size="22" font-weight="700" text-anchor="middle">Documento de exemplo</text>` +
    `<text x="297" y="436" font-family="Arial, sans-serif" font-size="16" fill="#555" text-anchor="middle">${limpo}</text></svg>`;
  return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
}
