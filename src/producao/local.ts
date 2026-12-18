// src/producao/local.ts
//
// O que os ecrãs do técnico leem e gravam no APARELHO: as folhas, os perfis, a
// sessão e a cópia das ligações. Na app é o armazenamento de sempre
// (localAparelho.ts); na maquete são variáveis em memória (src/maquete).
import type { Profile } from "../storage/profile";
import type { ProjectState } from "../storage/projects";
import type { Ligacao, Minhas } from "./tipos";

/** O primeiro perfil de quem cria conta por causa de um convite. O salário é
 *  opcional e nunca vem preenchido. */
export type NovoPerfil = { nome: string; funcao: string; salarioDia?: number };

/** Com que língua, região e moeda a folha se desenha, e a marca do perfil dono. */
export type OpcoesDaFolha = { idioma: string; regiao: string; moeda: string; semMarca: boolean };

export interface LocalTecnico {
  temSessao(): Promise<boolean>;
  /** Leva ao login (ou ao registo); depois de entrar volta-se a `destino`. */
  entrar(destino: string, como: "entrar" | "criar_conta"): Promise<void>;

  /** As ligações desta conta. Sem rede, a última cópia que se conhece
   *  (null = não há nenhuma). `forcar` = pergunta já, sem esperar. */
  minhas(forcar?: boolean): Promise<Minhas | null>;
  /** Depois de aceitar, enviar, gravar uma despesa ou um recibo */
  guardarLigacao(l: Ligacao): Promise<void>;
  tirarLigacao(lugarId: string): Promise<void>;

  perfis(): Promise<Profile[]>;
  perfilAtivoId(): Promise<string | null>;
  /** O perfil dono de uma folha (null = a conta ainda não tem perfil) */
  perfilDaFolha(p: ProjectState): Promise<Profile | null>;
  /** Muda só estes campos do perfil (a ficha de faturação) */
  gravarNoPerfil(perfilId: string, campos: Partial<Pick<Profile, "nif" | "iban" | "faturacao">>): Promise<Profile>;

  /** null = não está neste aparelho nem na nuvem (foi apagada). Sem rede e sem
   *  ela no aparelho não se sabe: erro `sem_rede`. */
  folha(id: string): Promise<ProjectState | null>;
  /** Grava e envia para a nuvem; devolve o que ficou gravado (com o carimbo) */
  gravarFolha(p: ProjectState): Promise<ProjectState>;
  opcoesDaFolha(p: ProjectState): Promise<OpcoesDaFolha>;

  /** Um id para uma folha que ainda não existe */
  novoIdFolha(): string;
  /** Cria a folha de um lugar aceite, com o id `l.folhaId`: dados da produção
   *  postos, o acordo de horas aplicado e um dia, o primeiro da produção. Sem
   *  perfil nenhum na conta, `novoPerfil` cria o primeiro. */
  criarFolha(l: Ligacao, o: { perfilId?: string; novoPerfil?: NovoPerfil }): Promise<ProjectState>;
}
