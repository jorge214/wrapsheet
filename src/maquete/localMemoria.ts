// src/maquete/localMemoria.ts
//
// O "aparelho" da Ana, a técnica da maquete: as folhas, os perfis e a sessão
// dela, em variáveis (memoria.ts). Responde ao mesmo que localAparelho.ts.
import { fmtPeriodo } from "../producao/datas";
import { folhaDoLugar } from "../producao/folhaDoLugar";
import { mesDaProducao } from "../producao/folhaEnvio";
import type { LocalTecnico } from "../producao/local";
import { ErroProducao } from "../producao/repo";
import type { Profile } from "../storage/profile";
import type { ProjectState } from "../storage/projects";
import { diaExemplo, tabelaExemplo } from "./exemplos";
import { S, copia, novoId, repoMemoria } from "./memoria";

const perfilDaFolha = async (p: Pick<ProjectState, "profileId">): Promise<Profile | null> =>
  copia(S.perfis.find((x) => x.id === p.profileId) ?? S.perfis[0] ?? null);

/** "2026-11-23" + 1 → "2026-11-24" */
function diaSeguinte(iso: string, n: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Na app a folha nasce com um dia só; aqui traz os três primeiros já escritos,
 *  para haver o que enviar: 08–18, 08–20 e 08–19, com refeição. */
function diasDeExemplo(inicio: string, fim: string) {
  return [
    { data: inicio, inicio: "08:00", fim: "18:00", ref: 15, viat: 25 },
    { data: diaSeguinte(inicio, 1), inicio: "08:00", fim: "20:00", ref: 15 },
    { data: diaSeguinte(inicio, 2), inicio: "08:00", fim: "19:00", ref: 15 },
  ].filter((d) => d.data <= fim).map(diaExemplo);
}

export const localMemoria: LocalTecnico = {
  temSessao: async () => S.comConta,
  // Não há login na maquete: "criar conta" mostra o primeiro perfil por fazer,
  // "já tenho conta" entra com os dois da Ana
  entrar: async (_destino, como) => {
    S.comConta = true;
    if (como === "criar_conta") S.perfis = [];
  },

  minhas: async () => (S.comConta ? repoMemoria.minhas() : null),
  guardarLigacao: async () => {},
  tirarLigacao: async () => {},

  perfis: async () => copia(S.perfis),
  perfilAtivoId: async () => S.perfis[0]?.id ?? null,
  perfilDaFolha,
  gravarNoPerfil: async (id, campos) => {
    const p = S.perfis.find((x) => x.id === id);
    if (!p) throw new ErroProducao("nao_encontrada");
    Object.assign(p, copia(campos));
    return copia(p);
  },

  folha: async (id) => copia(S.folhas[id] ?? null),
  gravarFolha: async (p) => {
    S.folhas[p.id] = { ...copia(p), updatedAt: new Date().toISOString() };
    return copia(S.folhas[p.id]);
  },
  opcoesDaFolha: async (p) => ({ idioma: "pt", regiao: "pt", moeda: "EUR", semMarca: (await perfilDaFolha(p))?.pdfMarca === false }),

  novoIdFolha: () => novoId("folha"),
  criarFolha: async (l, o) => {
    const ja = S.folhas[l.folhaId];
    if (ja) return copia(ja);
    if (!S.perfis.length && o.novoPerfil) {
      const { nome, funcao, salarioDia } = o.novoPerfil;
      S.perfis.push({ id: novoId("perfil"), nome, funcao, email: "", telefone: "", departamento: l.departamento, fixas: { salarioDia: salarioDia ?? 0 } });
    }
    const dono = S.perfis.find((x) => x.id === o.perfilId) ?? S.perfis[0];
    if (!dono) throw new ErroProducao("inesperado");
    const { inicio, fim } = l.producao;
    const folha = folhaDoLugar({
      id: l.folhaId,
      profileId: dono.id,
      perfil: { nome: dono.nome, email: dono.email, telefone: dono.telefone, departamento: dono.departamento, funcao: dono.funcao, nif: dono.nif, iban: dono.iban },
      projeto: { titulo: "", filme: "", produtora: "", semana: fmtPeriodo(inicio, fim), ...mesDaProducao(inicio) },
      tabela: tabelaExemplo(Number(dono.fixas?.salarioDia) || 0) as ProjectState["tabela"],
      fiscal: { IRS_percent: 23, IVA_percent: 23 },
      dias: [],
      notas: "",
      updatedAt: "",
    }, l);
    return localMemoria.gravarFolha({ ...folha, dias: diasDeExemplo(inicio, fim) as ProjectState["dias"] });
  },
};
