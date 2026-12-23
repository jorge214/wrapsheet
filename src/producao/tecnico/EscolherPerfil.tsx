// src/producao/tecnico/EscolherPerfil.tsx
//
// Com que dados nasce a folha de um lugar aceite, e o botão que a cria: escolhe-se
// um dos perfis da conta ou, em quem acabou de criar conta, faz-se ali o primeiro
// (nome, função e, se quiser, o salário por dia, que nunca vem preenchido).
import React, { useState } from "react";
import { View } from "react-native";

import type { Profile } from "../../storage/profile";
import { useProducao } from "../contexto";
import type { NovoPerfil } from "../local";
import { Aviso, Botao, Campo, RotuloSecao } from "../ui/pecas";
import { irAoPrimeiroErro } from "../ui/irAoErro";
import { OpcaoCartao, Texto } from "./comum";
import { lerValor } from "./valores";

export type DadosFolhaNova = { perfilId: string } | { novoPerfil: NovoPerfil };

export function EscolherPerfil({
  perfis, ativoId, funcao, botao, ocupado, erro, criar,
}: {
  perfis: Profile[];
  ativoId: string | null;
  /** A função do lugar, se a produtora a escreveu */
  funcao?: string | null;
  botao: string;
  ocupado: boolean;
  erro?: string | null;
  criar: (d: DadosFolhaNova) => void;
}) {
  const { t } = useProducao();
  const [escolhido, setEscolhido] = useState(ativoId);
  const [nome, setNome] = useState("");
  const [minhaFuncao, setMinhaFuncao] = useState(funcao?.trim() ?? "");
  const [salario, setSalario] = useState("");
  const [tentou, setTentou] = useState(false);

  const perfil = perfis.find((p) => p.id === escolhido) ?? perfis[0];
  const nomeDe = (p: Profile) => p.nome?.trim() || t("convite.perfil_sem_nome");

  const erros = {
    nome: nome.trim() ? null : t("convite.falta_nome"),
    funcao: minhaFuncao.trim() ? null : t("convite.falta_funcao"),
    salario: !salario.trim() || lerValor(salario) != null ? null : t("despesas.falta_valor"),
  };
  const avancar = () => {
    if (perfil) return criar({ perfilId: perfil.id });
    setTentou(true);
    if (erros.nome || erros.funcao || erros.salario) return irAoPrimeiroErro();
    criar({ novoPerfil: { nome: nome.trim(), funcao: minhaFuncao.trim(), salarioDia: lerValor(salario) ?? undefined } });
  };

  return (
    <View>
      {perfis.length > 1 ? (
        <>
          <RotuloSecao texto={t("convite.perfil")} />
          <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
            {perfis.map((p) => (
              <OpcaoCartao key={p.id} titulo={nomeDe(p)} texto={p.funcao?.trim() || t("convite.perfil_sem_funcao")} ativo={p.id === perfil?.id} onPress={() => setEscolhido(p.id)} />
            ))}
            <Texto pequeno>{t("convite.perfil_ajuda")}</Texto>
          </View>
        </>
      ) : perfil ? (
        <View style={{ marginTop: 18 }}>
          <Texto pequeno>{t("convite.com_perfil", { nome: [nomeDe(perfil), perfil.funcao?.trim()].filter(Boolean).join(", ") })}</Texto>
        </View>
      ) : (
        <>
          <RotuloSecao texto={t("convite.novo_perfil")} />
          <View style={{ gap: 14 }}>
            <Texto pequeno>{t("convite.novo_perfil_ajuda")}</Texto>
            <Campo rotulo={t("convite.nome")} valor={nome} mudar={setNome} maximo={120} erro={tentou ? erros.nome : null} />
            <Campo rotulo={t("convite.funcao_tua")} valor={minhaFuncao} mudar={setMinhaFuncao} maximo={80} erro={tentou ? erros.funcao : null} />
            <Campo rotulo={t("convite.salario")} valor={salario} mudar={setSalario} teclado="decimal" sufixo="€" ajuda={t("convite.salario_ajuda")} erro={tentou ? erros.salario : null} />
          </View>
        </>
      )}
      <View style={{ marginTop: 16, gap: 12 }}>
        {!!erro && <Aviso tom="erro" texto={erro} />}
        <Botao titulo={botao} icone="checkmark" larguraToda ocupado={ocupado} onPress={avancar} />
      </View>
    </View>
  );
}
