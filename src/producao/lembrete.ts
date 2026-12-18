// src/producao/lembrete.ts
//
// "Lembrar quem falta": a mensagem pronta a copiar ou a mandar por WhatsApp,
// com o nome da produção e o link de cada lugar sem folha enviada (convidado,
// ou aceite que ainda não enviou). Só texto: nada é enviado daqui.
import { fmtPeriodo } from "./datas";
import { temFolha } from "./estados";
import { funcaoDoLugar, nomeDoLugar, todosLugares } from "./frente";
import type { Departamento, Lugar, Producao } from "./tipos";

export type LugarEmFalta = { departamento: Departamento; lugar: Lugar; indice: number };

/** Os lugares sem nenhuma folha enviada. As devolvidas não entram: essas
 *  pessoas já enviaram e receberam a nota da produtora para corrigir. */
export const lugaresEmFalta = (p: Pick<Producao, "departamentos">): LugarEmFalta[] =>
  todosLugares(p).filter((x) => !temFolha(x.lugar.estado) && !x.lugar.envio && !!x.lugar.codigo);

const linha = ({ departamento, lugar, indice }: LugarEmFalta, link: (codigo: string) => string) => {
  const quem = [nomeDoLugar(lugar, indice), funcaoDoLugar(lugar)].filter(Boolean).join(", ");
  const pe = lugar.estado === "aceite" ? "falta enviar a folha" : "falta aceitar o convite";
  return `${departamento.nome}: ${quem} (${pe})\n${link(lugar.codigo!)}`;
};

/** A mensagem para o grupo (vazia se não falta ninguém). */
export function mensagemLembrete(p: Producao, link: (codigo: string) => string): string {
  const falta = lugaresEmFalta(p);
  if (!falta.length) return "";
  return [
    `${p.nome} (${fmtPeriodo(p.inicio, p.fim)})`,
    `Olá! ${falta.length === 1 ? "Ainda falta 1 folha de horas" : `Ainda faltam ${falta.length} folhas de horas`} desta produção. Cada pessoa abre o link do seu lugar e envia a folha pela WrapSheet.`,
    ...falta.map((x) => linha(x, link)),
    "Obrigado!",
  ].join("\n\n");
}

/** A mensagem para uma pessoa só: o convite, ou o lembrete de quem já aceitou. */
export function mensagemPara(p: Pick<Producao, "nome" | "produtora" | "inicio" | "fim">, x: LugarEmFalta, link: (codigo: string) => string): string {
  const nome = x.lugar.nome?.trim().split(/\s+/)[0];
  const ola = nome ? `Olá, ${nome}!` : "Olá!";
  const prod = `${p.nome} (${p.produtora}, ${fmtPeriodo(p.inicio, p.fim)})`;
  const l = link(x.lugar.codigo!);
  return x.lugar.estado === "aceite"
    ? `${ola} Ainda falta a tua folha de horas da produção ${prod}. Abre o teu lugar e envia-a pela WrapSheet:\n${l}`
    : `${ola} Tens um convite para a produção ${prod}, departamento ${x.departamento.nome}. Aceita aqui e envia a tua folha de horas pela WrapSheet:\n${l}\nCódigo: ${x.lugar.codigo}`;
}

/** Abre o WhatsApp com o texto já escrito (quem manda escolhe a conversa). */
export const linkWhatsApp = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
