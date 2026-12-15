// src/maquete/lembrete.ts
//
// "Lembrar quem falta": a mensagem pronta a copiar ou a mandar por WhatsApp,
// com o link do convite de cada lugar sem folha enviada (convidado, ou aceite
// que ainda não enviou). Só texto: nada é enviado daqui.
import {
  fmtPeriodo,
  funcaoDoLugar,
  nomeDoLugar,
  ultimoEnvio,
  type Departamento,
  type Lugar,
  type Producao,
} from "./dados";

export type LugarEmFalta = { departamento: Departamento; lugar: Lugar; indice: number };

/** Os lugares sem nenhuma folha enviada. As devolvidas não entram: essas
 *  pessoas já enviaram e têm a nota da produtora para corrigir. */
export function lugaresEmFalta(p: Producao): LugarEmFalta[] {
  return p.departamentos
    .flatMap((departamento) => departamento.lugares.map((lugar, indice) => ({ departamento, lugar, indice })))
    .filter((x) => !ultimoEnvio(x.lugar));
}

/** A mensagem (vazia se não falta ninguém). `link` dá o link de cada código. */
export function mensagemLembrete(p: Producao, link: (codigo: string) => string): string {
  const falta = lugaresEmFalta(p);
  if (!falta.length) return "";
  const linhas = falta.map(({ departamento, lugar, indice }) => {
    const quem = [nomeDoLugar(lugar, indice), funcaoDoLugar(lugar)].filter(Boolean).join(", ");
    const pe = lugar.estado === "aceite" ? "falta enviar a folha" : "falta aceitar o convite";
    return `${departamento.nome}: ${quem} (${pe})\n${link(lugar.codigo)}`;
  });
  return [
    `${p.nome} (${fmtPeriodo(p.inicio, p.fim)})`,
    `Olá! ${falta.length === 1 ? "Ainda falta 1 folha de horas" : `Ainda faltam ${falta.length} folhas de horas`} desta produção. Cada pessoa abre o link do seu lugar e envia a folha pela WrapSheet.`,
    ...linhas,
    "Obrigado!",
  ].join("\n\n");
}

/** Abre o WhatsApp com o texto já escrito (quem manda escolhe a conversa). */
export const linkWhatsApp = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
