// src/producao/produtora/EcraFicha.tsx
//
// Os dados da produtora: no registo (só o nome é obrigatório, e a seguir abre a
// primeira produção) e depois em "A minha produtora". Preenchem as produções
// NOVAS; as que já existem ficam com o que tinham.
import { router } from "expo-router";
import React, { useState } from "react";
import { View } from "react-native";

import { useAuth } from "../../auth/AuthContext";
import { useIsWide } from "../../ui/useBreakpoint";
import { marcarArea } from "../area";
import { useAcao, useProducao } from "../contexto";
import type { FichaProdutora } from "../tipos";
import { Aviso, Botao, Cabecalho, Campo, Carregar, Cartao, ir, LinkTexto, Pagina, useToast } from "../ui/pecas";
import { P } from "./comum";
import { useFicha } from "./contextoFicha";
import { lerFicha } from "./formulario";
import { EscolherLogos } from "./logos";

function Formulario({ ficha, botao, aoGravar }: { ficha: FichaProdutora | null; botao: string; aoGravar: (f: FichaProdutora) => void }) {
  const { repo } = useProducao();
  const largo = useIsWide();
  const acao = useAcao();
  const [nome, setNome] = useState(ficha?.nome ?? "");
  const [nif, setNif] = useState(ficha?.nif ?? "");
  const [logo, setLogo] = useState<string | null>(ficha?.logo ?? null);
  const [tentou, setTentou] = useState(false);
  const { dados, erros } = lerFicha({ nome, nif });

  const gravar = () => {
    setTentou(true);
    if (dados) void acao.correr(async () => aoGravar(await repo.gravarProdutora({ ...dados, logo })));
  };
  return (
    <Cartao style={{ gap: 18 }}>
      <Campo rotulo="Nome da produtora" valor={nome} mudar={setNome} maximo={120} foco={!ficha && largo} erro={tentou ? erros.nome : null} confirmar={gravar} />
      <Campo rotulo="NIF (opcional)" valor={nif} mudar={setNif} maximo={30} erro={tentou ? erros.nif : null} ajuda="Vai nas folhas dos técnicos. Podes pô-lo mais tarde." confirmar={gravar} />
      <EscolherLogos
        donos={["produtora"]}
        logos={logo ? { produtora: logo } : {}}
        mudar={(f) => setLogo((antes) => f(antes ? { produtora: antes } : {}).produtora ?? null)}
        nota="Logótipo opcional. Vai no cimo da folha da frente."
      />
      {!!acao.erro && <Aviso tom="erro" titulo="Não ficou gravado" texto={`${acao.erro} O que escreveste continua aqui.`} />}
      <Botao titulo={botao} icone="checkmark" larguraToda={!largo} ocupado={acao.ocupado} onPress={gravar} />
    </Cartao>
  );
}

/** Quem tem sessão mas ainda não tem produtora: acabou de criar a conta, ou é um
 *  técnico que também produz. */
export function EcraRegisto() {
  const { rotas } = useProducao();
  const { user } = useAuth();
  const ficha = useFicha();
  return (
    <Pagina maxWidth={640}>
      <Cabecalho titulo="A tua produtora" subtitulo="Só isto. A seguir crias a primeira produção." />
      <Formulario
        ficha={null}
        botao="Continuar"
        aoGravar={(f) => {
          if (user) void marcarArea(user, "produtora");
          ficha.por(f);
          router.replace(rotas.nova as any);
        }}
      />
      <View style={{ marginTop: 20, gap: 12 }}>
        <LinkTexto texto="Ver primeiro um exemplo, com dados inventados" onPress={() => ir("/maquete/producoes")} />
        <LinkTexto texto="Sou técnico, quero a minha folha de horas" onPress={() => { if (user) void marcarArea(user, "tecnico"); router.replace("/projects"); }} />
        <LinkTexto texto="Recebi um código de convite" onPress={() => ir(rotas.convite())} />
      </View>
    </Pagina>
  );
}

export function EcraMinhaProdutora() {
  const ficha = useFicha();
  const toast = useToast();
  return (
    <Pagina maxWidth={640} sobreposto={toast.elemento}>
      <Cabecalho titulo="A minha produtora" subtitulo="Estes dados preenchem sozinhos as produções novas." />
      <Carregar leitura={ficha}>
        {(f) => (
          <>
            <Formulario key={f.id} ficha={f} botao="Gravar" aoGravar={(nova) => { ficha.por(nova); toast.mostrar("Gravado"); }} />
            {f.producoes > 0 && (
              <P fraco style={{ marginTop: 14 }}>
                {f.producoes === 1 ? "A produção que já criaste fica" : "As produções que já criaste ficam"} como {f.producoes === 1 ? "estava" : "estavam"}. Para mudar uma delas, abre-a e carrega em Editar.
              </P>
            )}
          </>
        )}
      </Carregar>
    </Pagina>
  );
}
