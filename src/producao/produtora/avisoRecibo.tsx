// src/producao/produtora/avisoRecibo.tsx
//
// O recibo do técnico contra a folha aprovada, campo a campo. Diz-se o mesmo em
// três sítios: no topo da folha, na secção do recibo e na janela de pagar.
import React from "react";
import { Text } from "react-native";

import { compararRecibo, reciboDeOutraVersao, ROTULO_CAMPO_RECIBO, type DiferencaRecibo } from "../faturar";
import { linhaDaFrente } from "../frente";
import type { Lugar } from "../tipos";
import { Aviso, COR, dinheiro } from "../ui/pecas";

/** Sem versão aprovada (a folha foi reaberta) ainda não há com que comparar. */
const diferencasDe = (l: Lugar): DiferencaRecibo[] =>
  l.recibo && l.envio && l.aprovadaVersao != null ? compararRecibo(l.recibo, linhaDaFrente(l.envio)) : [];

/** Há um recibo, e não é o da folha aprovada (outros valores ou outra versão). */
export const reciboPorConfirmar = (l: Lugar): boolean =>
  !!l.recibo && l.aprovadaVersao != null && (reciboDeOutraVersao(l.recibo, l.aprovadaVersao) || diferencasDe(l).length > 0);

/** As diferenças entre o recibo e a folha (nada, se bate certo). */
export function AvisoRecibo({ l }: { l: Lugar }) {
  if (!reciboPorConfirmar(l)) return null;
  const diferencas = diferencasDe(l);
  const texto = { color: COR.ambar, fontSize: 14, lineHeight: 20 } as const;
  return (
    <>
      {diferencas.length > 0 && (
        <Aviso tom="alerta" titulo="O recibo não bate com a folha">
          {diferencas.map((x) => (
            <Text key={x.campo} style={texto}>
              {ROTULO_CAMPO_RECIBO[x.campo]}: {dinheiro(x.recibo)} no recibo, {dinheiro(x.folha)} na folha.
            </Text>
          ))}
          <Text style={texto}>Fala com o técnico: pode ter de anular este recibo e emitir outro.</Text>
        </Aviso>
      )}
      {reciboDeOutraVersao(l.recibo, l.aprovadaVersao) && (
        <Aviso tom="alerta" texto={`Este recibo é da v${l.recibo!.versao}, mas a aprovada é a v${l.aprovadaVersao}. Confirma com o técnico se há outro.`} />
      )}
    </>
  );
}
