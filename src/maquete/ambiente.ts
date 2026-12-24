// src/maquete/ambiente.ts
//
// O ambiente dos ecrãs dentro da maquete: os MESMOS ecrãs da app, com os dados
// em memória e os caminhos debaixo de /maquete.
import type { Ambiente, Rotas } from "../producao/contexto";
import { localMemoria } from "./localMemoria";
import { repoMemoria } from "./memoria";

const q = (s: string) => encodeURIComponent(s);
const site = () => (typeof window !== "undefined" && window.location?.origin) || "https://wrapsheet-app.com";

const rotas: Rotas = {
  inicio: "/maquete",
  producoes: "/maquete/producoes",
  nova: "/maquete/nova",
  produtora: "/maquete/produtora",
  producao: (id) => `/maquete/producao?id=${q(id)}`,
  frente: (id, dep) => `/maquete/frente?id=${q(id)}${dep ? `&dep=${q(dep)}` : ""}`,
  folha: (id, lugar) => `/maquete/folha?id=${q(id)}&lugar=${q(lugar)}`,
  convite: (codigo) => `/maquete/convite${codigo ? `?c=${q(codigo)}` : ""}`,
  // Fica na maquete: aberto noutro separador, mostra o mesmo lugar dos exemplos
  linkConvite: (codigo) => `${site()}/maquete/convite?c=${codigo}`,
  minhaFolha: (id) => `/maquete/tecnico?id=${q(id)}`,
  enviar: (id) => `/maquete/enviar?id=${q(id)}`,
  despesas: (id) => `/maquete/enviar?id=${q(id)}&so=despesas`,
  faturar: (id) => `/maquete/faturar?id=${q(id)}`,
  ficha: (perfil) => `/maquete/faturacao${perfil ? `?perfil=${q(perfil)}` : ""}`,
};

export const ambienteMaquete: Ambiente = { repo: repoMemoria, local: localMemoria, rotas, maquete: true };
