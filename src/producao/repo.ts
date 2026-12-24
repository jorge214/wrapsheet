// src/producao/repo.ts
//
// O que os ecrãs da Produção pedem a quem guarda os dados. Há duas respostas:
// a base de dados (repoSupabase.ts) e a memória, na maquete (src/maquete). Os
// ecrãs são os mesmos e não sabem com qual estão a falar.
import type { Acao } from "./estados";
import type {
  Convite, Documento, Envio, FichaFaturacao, FichaProdutora, FolhaEnviada, Ligacao, Logos, Minhas, PessoaAnterior,
  Producao, ProducaoResumo, RegrasHoras, TipoDespesa, TotaisEnvio,
} from "./tipos";

// ─── Erros ────────────────────────────────────────────────────────────────────

/** Os códigos que a base de dados devolve ('producao:<código>', em 0011) e mais
 *  quatro que só existem deste lado. Cada um tem a sua frase em
 *  src/i18n/producao.*.json, em `producao.erros` (um teste confirma-o). */
export const CODIGOS_ERRO = [
  "sem_sessao", "nao_encontrada", "fechada", "dados_invalidos", "limite",
  "departamento_repetido", "departamento_com_lugares", "ja_tem_folhas", "lugar_ocupado",
  "convite_fechado", "versao_diferente", "estado_diferente", "falta_nota", "data_invalida",
  "dados_apagados", "logotipo_invalido", "folha_ja_ligada", "ficheiro_tipo", "ficheiro_tamanho",
  "documento_em_falta", "folha_grande", "falta_nome", "ficha_incompleta", "despesas_diferentes",
  // só deste lado
  "sem_rede", "sem_servico", "ficheiro_ilegivel", "inesperado",
] as const;
export type CodigoErro = (typeof CODIGOS_ERRO)[number];

export class ErroProducao extends Error {
  codigo: CodigoErro;
  constructor(codigo: CodigoErro, detalhe?: string) {
    super(detalhe ? `${codigo}: ${detalhe}` : codigo);
    this.name = "ErroProducao";
    this.codigo = codigo;
  }
}

export const codigoDoErro = (e: unknown): CodigoErro => (e instanceof ErroProducao ? e.codigo : "inesperado");

// ─── Ficheiros ────────────────────────────────────────────────────────────────

/** Um ficheiro escolhido no aparelho, pronto a subir. `uri` serve para o mostrar. */
export type FicheiroLocal = {
  nome: string;
  mime: string;
  tamanho: number;
  uri: string;
  corpo: () => Promise<Blob | ArrayBuffer>;
};

// ─── Produtora ────────────────────────────────────────────────────────────────

export type Quem = { nome?: string; funcao?: string };

export type DadosProducao = {
  nome: string;
  produtora: string;
  nif: string;
  inicio: string;
  fim: string;
  agencia?: string;
  cliente?: string;
  logos?: Logos;
  regras: RegrasHoras;
};

export type NovaProducao = DadosProducao & {
  departamentos: { nome: string; orcamento?: number | null; lugares: Quem[] }[];
};

/** A que departamento se juntam lugares: um que já existe, ou um novo. */
export type AlvoLugares = { departamentoId: string } | { nome: string; orcamento?: number | null };

export interface RepoProdutora {
  /** A ficha da produtora desta conta. null = ainda não tem */
  minhaProdutora(): Promise<FichaProdutora | null>;
  /** Cria a ficha, ou muda só os campos que vierem (logo null = tirar). Não
   *  mexe nas produções que já existem. */
  gravarProdutora(p: { nome?: string; nif?: string; logo?: string | null }): Promise<FichaProdutora>;
  lista(): Promise<ProducaoResumo[]>;
  /** null = não existe, ou não é desta conta */
  ver(id: string): Promise<Producao | null>;
  /** Quem já esteve em produções desta conta (só nomes e funções) */
  equipa(): Promise<PessoaAnterior[]>;
  criar(p: NovaProducao): Promise<string>;
  /** Só os campos que vierem. Depois de haver folhas enviadas, o nome, a
   *  produtora, o NIF e o acordo já não mudam (erro ja_tem_folhas). */
  editar(id: string, p: Partial<DadosProducao>): Promise<void>;
  juntarLugares(id: string, alvo: AlvoLugares, quem: Quem[]): Promise<{ id: string; codigo: string }[]>;
  editarDepartamento(departamentoId: string, p: { nome?: string; orcamento?: number | null }): Promise<void>;
  /** Só um departamento sem lugares */
  tirarDepartamento(departamentoId: string): Promise<void>;
  /** Nome e função indicativos (enquanto não há folha) */
  editarLugar(lugarId: string, quem: Quem): Promise<void>;
  /** Só um lugar que ninguém aceitou */
  tirarLugar(lugarId: string): Promise<void>;
  /** Cancela o código em vigor e cria outro. Com `quem`, troca a pessoa; sem
   *  ele, só cancela. Se já houver folha, ela fica e o convite novo nasce num
   *  lugar novo (daí devolver o id do lugar). */
  renovarConvite(lugarId: string, quem?: Quem): Promise<{ lugarId: string; codigo: string }>;
  /** `versao` = a que está à vista: se entretanto chegou outra, recusa-se */
  decidir(lugarId: string, acao: Acao, versao: number, o?: { nota?: string; data?: string; ref?: string }): Promise<void>;
  fechar(id: string): Promise<void>;
  reabrir(id: string): Promise<void>;
  /** Tira-a da frente na lista (ou volta a pô-la). Só fechada; nada se apaga */
  arquivar(id: string, sim: boolean): Promise<void>;
  /** Só uma produção sem folhas enviadas */
  apagar(id: string): Promise<void>;
}

// ─── Técnico ──────────────────────────────────────────────────────────────────

export type NovaDespesa = { id?: string; tipo: TipoDespesa; descricao: string; data: string; valor: number; documentoId: string };
export type NovoRecibo = { documentoId: string; numero?: string; base: number; iva: number; retencao: number };
export type NovoEnvio = {
  /** A última versão que se conhece (0 = nenhuma) */
  versaoAnterior: number;
  folha: FolhaEnviada;
  ficha: FichaFaturacao;
  totais: TotaisEnvio;
  mensagem?: string;
};

export interface RepoTecnico {
  /** Abre-se com ou sem sessão */
  convite(codigo: string): Promise<Convite>;
  /** Liga o lugar à folha `folhaId`, que a app vai criar a seguir. `nome` é o do
   *  perfil escolhido: a produtora vê-o logo */
  aceitar(codigo: string, folhaId: string, nome?: string): Promise<Convite>;
  minhas(): Promise<Minhas>;
  /** A folha foi apagada: liga o lugar a outra */
  religar(lugarId: string, folhaId: string): Promise<Ligacao>;
  /** Sair de um lugar aceite por engano (antes do primeiro envio) */
  desistir(lugarId: string): Promise<void>;
  subirDocumento(lugarId: string, tipo: "despesa" | "recibo", f: FicheiroLocal): Promise<Documento>;
  apagarDocumento(id: string): Promise<void>;
  gravarDespesa(lugarId: string, d: NovaDespesa): Promise<string>;
  apagarDespesa(id: string): Promise<void>;
  enviar(lugarId: string, e: NovoEnvio): Promise<Ligacao>;
  gravarRecibo(lugarId: string, r: NovoRecibo): Promise<Ligacao>;
}

// ─── Os dois ──────────────────────────────────────────────────────────────────

export interface RepoComum {
  /** Um envio inteiro, com as condições de trabalho (null = o último) */
  envio(lugarId: string, versao?: number | null): Promise<Envio>;
  /** Um endereço temporário para ver ou descarregar um ficheiro */
  linkDocumento(d: Documento, descarregar?: boolean): Promise<string>;
}

export type Repo = RepoProdutora & RepoTecnico & RepoComum;
