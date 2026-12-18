// src/producao/tecnico/EcraFaturacao.tsx — /faturacao?perfil=ID
//
// A ficha de faturação de um perfil, aberta a partir dele (ou sem dizer qual:
// aí escolhe-se). O formulário é o mesmo do "Enviar à produção".
import { useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import { View } from "react-native";

import { useLeitura, useProducao } from "../contexto";
import { Aviso, Cabecalho, Carregar, Cartao, Pagina, RotuloSecao, useToast } from "../ui/pecas";
import { lerParam, OpcaoCartao, Texto } from "./comum";
import { FormularioFicha, nomeDoPerfil, ParaQueServeAFicha } from "./FormularioFicha";

export function EcraFaturacao() {
  const doLink = lerParam(useLocalSearchParams().perfil);
  const { local, rotas, t } = useProducao();
  const toast = useToast();
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const leitura = useLeitura(async () => {
    const [perfis, ativoId] = await Promise.all([local.perfis(), local.perfilAtivoId()]);
    return { perfis, ativoId };
  }, "ficha");
  const semNome = t("convite.perfil_sem_nome");

  return (
    <Pagina maxWidth={720} sobreposto={toast.elemento}>
      <Cabecalho titulo={t("ficha.titulo")} voltarPara={rotas.inicio} />
      <Carregar leitura={leitura}>
        {({ perfis, ativoId }) => {
          const fixo = perfis.find((p) => p.id === doLink);
          const perfil = fixo ?? perfis.find((p) => p.id === (escolhido ?? ativoId)) ?? perfis[0];
          if (!perfil) return <Aviso tom="alerta" titulo={t("ficha.sem_perfil_titulo")} texto={t("ficha.sem_perfil")} />;
          return (
            <View>
              <ParaQueServeAFicha />
              {fixo || perfis.length === 1 ? (
                perfis.length > 1 && (
                  <View style={{ marginTop: 10 }}>
                    <Texto forte>{t("ficha.do_perfil", { nome: nomeDoPerfil(perfil, semNome) })}</Texto>
                  </View>
                )
              ) : (
                <>
                  <RotuloSecao texto={t("ficha.qual")} />
                  <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
                    {perfis.map((p) => (
                      <OpcaoCartao key={p.id} titulo={p.nome?.trim() || semNome} texto={p.funcao} ativo={p.id === perfil.id} onPress={() => setEscolhido(p.id)} />
                    ))}
                  </View>
                </>
              )}
              <Cartao style={{ marginTop: 18 }}>
                <FormularioFicha
                  key={perfil.id}
                  perfil={perfil}
                  perfis={perfis}
                  aoGuardar={async () => {
                    toast.mostrar(t("ficha.guardada"));
                    await leitura.recarregar();
                  }}
                />
              </Cartao>
            </View>
          );
        }}
      </Carregar>
    </Pagina>
  );
}
