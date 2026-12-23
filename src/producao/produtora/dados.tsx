// src/producao/produtora/dados.tsx
//
// Os campos de uma produção (dados, logótipos e acordo de horas), iguais ao
// criar e ao editar. `trancado` = há folhas enviadas: o nome, a produtora, o NIF
// e o acordo já estão escritos nelas.
import React from "react";
import { View } from "react-native";

import { nifValido } from "../ficha";
import { Campo, CampoData, Fila } from "../ui/pecas";

import type { ErrosDados, FormDados } from "./formulario";

type Props = {
  form: FormDados;
  mudar: (m: Partial<FormDados>) => void;
  erros: ErrosDados;
  trancado?: boolean;
  foco?: boolean;
};

export function CamposDados({ form: f, mudar, erros, trancado, foco }: Props) {
  const nifEstranho = !trancado && !!f.nif.trim() && !nifValido(f.nif);
  return (
    <View style={{ gap: 16 }}>
      <Campo rotulo="Filme ou anúncio" valor={f.nome} mudar={(nome) => mudar({ nome })} erro={erros.nome} maximo={120} desativado={trancado} foco={foco} />
      <Fila>
        <Campo rotulo="Produtora" valor={f.produtora} mudar={(produtora) => mudar({ produtora })} erro={erros.produtora} maximo={120} desativado={trancado} />
        <Campo
          rotulo="NIF da produtora"
          valor={f.nif}
          mudar={(nif) => mudar({ nif })}
          erro={erros.nif}
          maximo={30}
          desativado={trancado}
          ajuda={nifEstranho ? "Este NIF não parece certo. Confirma os algarismos." : "Vai em todas as folhas."}
        />
      </Fila>
      <Fila>
        <CampoData rotulo="Primeiro dia" valor={f.inicio} mudar={(inicio) => mudar({ inicio })} erro={erros.inicio} />
        <CampoData rotulo="Último dia" valor={f.fim} mudar={(fim) => mudar({ fim })} erro={erros.fim} min={f.inicio || undefined} />
      </Fila>
      <Fila>
        <Campo rotulo="Agência (opcional)" valor={f.agencia} mudar={(agencia) => mudar({ agencia })} maximo={120} />
        <Campo rotulo="Cliente ou produto (opcional)" valor={f.cliente} mudar={(cliente) => mudar({ cliente })} maximo={120} />
      </Fila>
    </View>
  );
}

/** Só horas: os salários e as taxas são sempre os de cada técnico. */
export function CamposAcordo({ form: f, mudar, erros, trancado }: Omit<Props, "foco">) {
  return (
    <Fila gap={16}>
      <Campo rotulo="Hora extra A a partir da" sufixo=".ª hora" valor={f.heA} mudar={(heA) => mudar({ heA })} erro={erros.heA} teclado="numeric" maximo={4} desativado={trancado} />
      <Campo rotulo="Hora extra B a partir da" sufixo=".ª hora" valor={f.heB} mudar={(heB) => mudar({ heB })} erro={erros.heB} teclado="numeric" maximo={4} desativado={trancado} />
      <Campo rotulo="Recuperação abaixo de" sufixo="h de descanso" valor={f.descanso} mudar={(descanso) => mudar({ descanso })} erro={erros.descanso} teclado="decimal" maximo={4} desativado={trancado} />
    </Fila>
  );
}
