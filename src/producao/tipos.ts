// src/producao/tipos.ts
//
// WrapSheet Produção — os tipos partilhados pela área da produtora (web), pelo
// lado do técnico (app e web) e pela maquete. São a forma do JSON que as
// funções da base de dados devolvem (supabase/migrations/0011): mudar um nome
// aqui obriga a mudá-lo lá.
import type { Dia, Fiscal, Tabela } from "../calc/types";
import type { PdfPerfil, PdfProjeto } from "../export/buildPdfHtml";
import type { CondBox } from "../storage/profile";

export type { CondBox };

// ─── Estados ──────────────────────────────────────────────────────────────────

/** Onde está o lugar. A passagem de um estado para outro vive em estados.ts
 *  (e, a valer, em producao_decidir na base de dados). */
export type EstadoLugar = "convidado" | "aceite" | "enviada" | "devolvida" | "aprovada" | "paga";

// ─── Produção ─────────────────────────────────────────────────────────────────

/** O acordo de horas DESTA produção. `heA` e `heB` dizem-se como no perfil da
 *  app: 12 = "a partir da 12.ª hora". Só horas, nunca valores em euros. */
export type RegrasHoras = { heA: number; heB: number; descanso: number };

/** De quem é cada logótipo, pela ordem em que aparecem. */
export type DonoLogo = "produtora" | "agencia" | "cliente";
export type Logos = Partial<Record<DonoLogo, string>>;

/** Um ficheiro guardado no Storage (fotografia de uma despesa, PDF do recibo). */
export type Documento = { id: string; nome: string; mime: string; caminho: string };

/** faturada = o técnico cobra-a no recibo dele · reembolso = fatura em nome da
 *  produtora. O que cada uma faz às contas está em fiscal.ts. */
export type TipoDespesa = "faturada" | "reembolso";

export type Despesa = {
  id: string;
  tipo: TipoDespesa;
  descricao: string;
  /** YYYY-MM-DD */
  data: string;
  valor: number;
  documento?: Documento | null;
};

/** A ficha de faturação tal como segue num envio (completa). */
export type FichaFaturacao = {
  nomeFiscal: string;
  nif: string;
  morada: string;
  iban: string;
  /** Isento de IVA pelo artigo 53.º do CIVA */
  isento53: boolean;
  dispensaRetencao: boolean;
  /** % de IRS retido na fonte (só conta sem dispensa) */
  taxaRetencao: number;
  /** % de IVA (só conta sem isenção) */
  taxaIva: number;
};

/** Os totais de um envio, como o técnico os viu. Ver contasFiscais em fiscal.ts. */
export type TotaisEnvio = {
  /** Honorários (o valor bruto da folha) */
  honorarios: number;
  /** Σ despesas faturadas pelo técnico */
  despesas: number;
  /** honorários + despesas faturadas: o "valor base" do recibo */
  base: number;
  iva: number;
  retencao: number;
  /** base + IVA − retenção: a "importância recebida" do recibo */
  liquido: number;
  /** Σ faturas em nome da produtora */
  reembolsos: number;
  /** líquido + reembolsos: o que sai da conta da produtora para o técnico */
  transferir: number;
  dias: number;
};

/** A folha que segue num envio: a de publicidade da app, sem nada que só
 *  interesse ao técnico (ver folhaEnvio.ts). */
export type FolhaEnviada = {
  formato: "publicidade";
  perfil: PdfPerfil;
  projeto: PdfProjeto;
  dias: Dia[];
  tabela: Tabela;
  fiscal: Fiscal;
  notas?: string;
  // As condições de trabalho que o técnico tem na folha (só na cópia inteira:
  // producao_ver não as traz)
  condicoes?: string;
  condTitulo?: string;
  condBoxes?: CondBox[];
  /** Língua e região com que a folha se desenha ("pt", "PT"…) */
  idioma?: string;
  regiao?: string;
  /** Moeda da folha ("EUR" quase sempre) */
  moeda?: string;
  /** O técnico desligou a linha "Feito com WrapSheet" no perfil */
  semMarca?: boolean;
};

/** Um envio à produção: uma fotografia da folha naquele momento (v1, v2…). */
export type Envio = {
  versao: number;
  /** ISO (da base de dados) ou "YYYY-MM-DDTHH:MM" local (maquete) */
  enviadoEm: string;
  folha: FolhaEnviada;
  ficha: Partial<FichaFaturacao>;
  despesas: Despesa[];
  totais: Partial<TotaisEnvio>;
  /** O acordo de horas em vigor nesse dia */
  regras?: Partial<RegrasHoras>;
  /** Recado do técnico com este envio (opcional) */
  mensagem?: string | null;
};

export type VersaoEnvio = { versao: number; enviadoEm: string; mensagem?: string | null };

/** O recibo emitido pelo técnico, com os valores que ele leu no documento. */
export type Recibo = {
  /** A versão aprovada a que se refere */
  versao: number;
  numero?: string | null;
  base: number;
  iva: number;
  retencao: number;
  total: number;
  enviadoEm: string;
  documento?: Documento | null;
};

export type Lugar = {
  id: string;
  /** Indicativos (quem a produtora espera); com folha enviada valem os dela */
  nome?: string | null;
  funcao?: string | null;
  estado: EstadoLugar;
  /** Pessoa trocada ou convite cancelado depois de enviar: a folha fica, mas
   *  já não chega mais nada por este lugar */
  conviteFechado?: boolean;
  /** Código do convite em vigor (null com o convite fechado) */
  codigo?: string | null;
  aceiteEm?: string | null;
  /** O nome do perfil de quem aceitou (null = ninguém, ou uma app antiga) */
  aceitePor?: string | null;
  /** Nota da última devolução (só enquanto está devolvida) */
  nota?: string | null;
  aprovadaEm?: string | null;
  aprovadaVersao?: number | null;
  /** YYYY-MM-DD */
  pagaEm?: string | null;
  pagaRef?: string | null;
  /** O último envio, que é o que conta */
  envio?: Envio | null;
  versoes: VersaoEnvio[];
  recibo?: Recibo | null;
};

export type Departamento = {
  id: string;
  nome: string;
  /** Escrito pela produtora; null = sem orçamento. A app nunca sugere um valor. */
  orcamento?: number | null;
  lugares: Lugar[];
};

export type Producao = {
  id: string;
  nome: string;
  produtora: string;
  nif: string;
  /** YYYY-MM-DD */
  inicio: string;
  fim: string;
  agencia?: string | null;
  cliente?: string | null;
  logos?: Logos;
  regras: RegrasHoras;
  criadaEm?: string;
  /** Fechada = só leitura */
  fechadaEm?: string | null;
  /** Os dados fiscais já foram apagados (prazo em retencao.ts) */
  dadosApagadosEm?: string | null;
  /** Fora da lista principal; só uma produção fechada */
  arquivadaEm?: string | null;
  departamentos: Departamento[];
};

/** Uma linha da lista de produções (producao_lista). */
export type ProducaoResumo = {
  id: string;
  nome: string;
  produtora: string;
  nif: string;
  inicio: string;
  fim: string;
  agencia?: string | null;
  cliente?: string | null;
  criadaEm?: string;
  fechadaEm?: string | null;
  dadosApagadosEm?: string | null;
  arquivadaEm?: string | null;
  /** O acordo de horas, para a produção seguinte o repetir */
  regras?: RegrasHoras;
  /** Folhas aprovadas ou pagas cujo recibo não bate certo com elas */
  recibosPorConfirmar?: number;
  /** Σ dos orçamentos dos departamentos que o têm; null = nenhum */
  orcamento?: number | null;
  lugares: number;
  comFolha: number;
  porEstado: Record<EstadoLugar, number>;
  totais: { contadas: number; base: number; iva: number; retencao: number; liquido: number; reembolsos: number; transferir: number };
  porCorrigir: { folhas: number; base: number };
};

/** Alguém que já trabalhou numa produção desta conta (producao_equipa). */
export type PessoaAnterior = {
  nome: string;
  funcao?: string | null;
  departamento?: string | null;
  producao: string;
  produtora: string;
  nif?: string | null;
  fim: string;
};

// ─── A produtora ──────────────────────────────────────────────────────────────

/** Os dados da empresa. Preenchem as produções novas; cada produção guarda a
 *  sua cópia, por isso mudá-los não mexe no que já existe. */
export type FichaProdutora = {
  id: string;
  nome: string;
  nif: string;
  logo?: string | null;
  /** Quantas produções tem */
  producoes: number;
  /** Só esta conta: apagá-la apaga também a produtora e as produções */
  sozinha: boolean;
};

// ─── Lado do técnico ──────────────────────────────────────────────────────────

/** O que o técnico sabe da produção. Sem orçamentos nem outras pessoas. */
export type ProducaoDoTecnico = {
  nome: string;
  produtora: string;
  nif: string;
  inicio: string;
  fim: string;
  agencia?: string | null;
  cliente?: string | null;
  fechadaEm?: string | null;
  dadosApagadosEm?: string | null;
  regras: RegrasHoras;
};

/** A ligação entre uma folha do técnico e um lugar de uma produção. */
export type Ligacao = {
  lugarId: string;
  /** O id da folha na conta dele */
  folhaId: string;
  estado: EstadoLugar;
  conviteFechado?: boolean;
  aceiteEm?: string | null;
  nota?: string | null;
  aprovadaEm?: string | null;
  aprovadaVersao?: number | null;
  pagaEm?: string | null;
  pagaRef?: string | null;
  departamento: string;
  funcao?: string | null;
  producao: ProducaoDoTecnico;
  versoes: (VersaoEnvio & { totais: Partial<TotaisEnvio> })[];
  recibo?: Recibo | null;
  despesas: Despesa[];
};

/** Uma folha que deixou de estar ligada (a produtora cancelou o convite). */
export type LigacaoCancelada = { folhaId: string; em: string; producao?: string | null; produtora?: string | null };

export type Minhas = { ligacoes: Ligacao[]; canceladas: LigacaoCancelada[] };

/** Resposta a abrir (ou aceitar) um convite. */
export type Convite =
  | {
      estado: "livre";
      codigo: string;
      producao: Pick<ProducaoDoTecnico, "nome" | "produtora" | "inicio" | "fim" | "regras">;
      departamento: string;
      funcao?: string | null;
      /** Quem a produtora espera. Só vem com a sessão aberta. */
      nome?: string | null;
    }
  | { estado: "meu"; codigo: string; ligacao: Ligacao }
  | { estado: "usado" | "anulado" | "fechada" | "desconhecido" | "muitas" };
