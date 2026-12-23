// src/producao/tecnico/FormularioFicha.tsx
//
// A ficha de faturação do técnico: o formulário (no ecrã dela e dentro do
// "Enviar à produção") e o resumo curto de uma ficha já guardada. Guarda-se no
// perfil; só sai do aparelho e da conta dele dentro de um envio.
import React, { useState } from "react";
import { View } from "react-native";

import type { Profile } from "../../storage/profile";
import { useIsWide } from "../../ui/useBreakpoint";
import { useAcao, useProducao } from "../contexto";
import { avisosDaFicha, faltasNaFicha, fmtIban, fmtNif, nifErrado, type CampoFicha } from "../ficha";
import { REGRAS_FISCAIS } from "../fiscal";
import type { FichaFaturacao } from "../tipos";
import { Aviso, Botao, Campo, Escolhas, Fila, ForaDaFila, Linha, SimNao } from "../ui/pecas";
import { irAoPrimeiroErro } from "../ui/irAoErro";
import { NotaCampo, numero, percentagem, Texto } from "./comum";
import { fichaInicial } from "./fichaInicial";
import { lerPercentagem } from "./valores";

const OUTRA = -1;

export const nomeDoPerfil = (p: Pick<Profile, "nome" | "funcao">, semNome: string) =>
  [p.nome?.trim() || semNome, p.funcao?.trim()].filter(Boolean).join(", ");

export function FormularioFicha({ perfil, perfis, aoGuardar, cancelar }: {
  perfil: Profile;
  /** Todos os da conta: se este ainda não tem ficha, vem a de outro */
  perfis: Profile[];
  aoGuardar: (p: Profile) => unknown;
  cancelar?: () => void;
}) {
  const { local, t, lang } = useProducao();
  const largo = useIsWide();
  const acao = useAcao();
  const [inicial] = useState(() => fichaInicial(perfil, perfis));
  const f0 = inicial.ficha;
  const daLista = REGRAS_FISCAIS.taxasRetencao.includes(f0.taxaRetencao!);

  const [nomeFiscal, setNomeFiscal] = useState(f0.nomeFiscal ?? "");
  const [nif, setNif] = useState(f0.nif ?? "");
  const [morada, setMorada] = useState(f0.morada ?? "");
  const [iban, setIban] = useState(f0.iban ?? "");
  const [isento53, setIsento53] = useState(f0.isento53);
  const [dispensaRetencao, setDispensa] = useState(f0.dispensaRetencao);
  const [taxa, setTaxa] = useState(daLista ? f0.taxaRetencao! : OUTRA);
  const [outraTaxa, setOutraTaxa] = useState(daLista ? "" : numero(f0.taxaRetencao!, lang));
  const [tentou, setTentou] = useState(false);
  /** Os avisos só aparecem depois de sair do campo, não a cada algarismo */
  const [vistos, setVistos] = useState<readonly string[]>(["nif", "iban"]);

  // Com dispensa a taxa não conta: guarda-se uma que sirva
  const taxaRetencao = taxa !== OUTRA ? taxa : (lerPercentagem(outraTaxa) ?? (dispensaRetencao ? REGRAS_FISCAIS.retencaoPorOmissao : undefined));
  const ficha: Partial<FichaFaturacao> = { nomeFiscal, nif, morada, iban, isento53, dispensaRetencao, taxaRetencao };
  const faltas = faltasNaFicha(ficha);
  const avisos = avisosDaFicha(ficha);
  /** Um NIF português errado não se guarda; os outros enganos só se avisam */
  const nifMau = nifErrado(nif);
  const erro = (c: CampoFicha) =>
    tentou && faltas.includes(c) ? t(`ficha.falta_${c}`) : c === "nif" && nifMau && (tentou || vistos.includes(c)) ? t("ficha.nif_errado") : null;
  const aviso = (c: "nif" | "iban") =>
    avisos.includes(c) && vistos.includes(c) && !faltas.includes(c) && !erro(c) ? <NotaCampo texto={t(`ficha.aviso_${c}`)} /> : null;
  const aMexer = (c: "nif" | "iban", mudar: (v: string) => void) => (v: string) => { mudar(v); setVistos((x) => x.filter((y) => y !== c)); };
  const visto = (c: "nif" | "iban") => () => setVistos((x) => [...x, c]);

  const guardar = async () => {
    setTentou(true);
    if (faltas.length || nifMau) return irAoPrimeiroErro();
    let gravado: Profile | undefined;
    const ok = await acao.correr(async () => {
      gravado = await local.gravarNoPerfil(perfil.id, {
        nif: nif.trim(),
        iban: iban.trim(),
        faturacao: { nomeFiscal: nomeFiscal.trim(), morada: morada.trim().replace(/\s*\n\s*/g, ", "), isento53, dispensaRetencao, taxaRetencao },
      });
    });
    if (ok && gravado) await aoGuardar(gravado);
  };

  return (
    <View style={{ gap: 16 }}>
      {!!inicial.de && <Aviso texto={t("ficha.de_outro", { nome: nomeDoPerfil(inicial.de as Profile, t("convite.perfil_sem_nome")) })} />}
      <Fila gap={16}>
        <Campo rotulo={t("ficha.nome_fiscal")} valor={nomeFiscal} mudar={setNomeFiscal} maximo={120} ajuda={t("ficha.nome_fiscal_ajuda")} erro={erro("nomeFiscal")} />
        <View style={{ gap: 12, minWidth: 0, ...(largo ? { flexGrow: 1, flexBasis: 0 } : null) }}>
          <ForaDaFila>
            <Campo rotulo={t("ficha.nif")} valor={nif} mudar={aMexer("nif", setNif)} aoSair={visto("nif")} maximo={25} erro={erro("nif")} />
          </ForaDaFila>
          {aviso("nif")}
        </View>
      </Fila>
      <Campo rotulo={t("ficha.morada")} valor={morada} mudar={setMorada} maximo={250} multilinha ajuda={t("ficha.morada_ajuda")} erro={erro("morada")} />
      <View style={{ gap: 12 }}>
        <Campo rotulo={t("ficha.iban")} valor={iban} mudar={aMexer("iban", setIban)} aoSair={visto("iban")} maiusculas maximo={45} ajuda={t("ficha.perfil_muda")} erro={erro("iban")} />
        {aviso("iban")}
      </View>
      <SimNao pergunta={t("ficha.isento")} ajuda={t("ficha.isento_ajuda")} valor={isento53} mudar={setIsento53} erro={erro("isento53")} />
      <SimNao pergunta={t("ficha.dispensa")} ajuda={t("ficha.dispensa_ajuda")} valor={dispensaRetencao} mudar={setDispensa} erro={erro("dispensaRetencao")} />
      {!dispensaRetencao && (
        <View style={{ gap: 12 }}>
          <Escolhas
            rotulo={t("ficha.taxa")}
            opcoes={[...REGRAS_FISCAIS.taxasRetencao.map((n) => ({ valor: n, texto: percentagem(n, lang) })), { valor: OUTRA, texto: t("ficha.outra") }]}
            valor={taxa}
            mudar={setTaxa}
          />
          {taxa === OUTRA && (
            <Campo rotulo={t("ficha.outra_taxa")} valor={outraTaxa} mudar={setOutraTaxa} teclado="decimal" sufixo="%" maximo={6} erro={erro("taxaRetencao")} style={{ maxWidth: 200 }} />
          )}
        </View>
      )}
      {tentou && (faltas.length > 0 || nifMau) && <Aviso tom="alerta" texto={t("ficha.falta_resumo")} />}
      {!!acao.erro && <Aviso tom="erro" texto={acao.erro} />}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {cancelar && <Botao titulo={t("comum.cancelar")} tipo="contorno" onPress={cancelar} />}
        <Botao titulo={t("ficha.guardar")} icone="checkmark" ocupado={acao.ocupado} onPress={guardar} />
      </View>
    </View>
  );
}

/** Uma ficha completa, em quatro linhas. */
export function ResumoFicha({ ficha: f }: { ficha: FichaFaturacao }) {
  const { t, lang } = useProducao();
  const regime = [
    f.isento53 ? t("ficha.sem_iva") : t("ficha.com_iva", { taxa: percentagem(f.taxaIva, lang) }),
    f.dispensaRetencao ? t("ficha.sem_retencao") : t("ficha.com_retencao", { taxa: percentagem(f.taxaRetencao, lang) }),
  ].join(", ");
  return (
    <View>
      <Linha rotulo={t("ficha.nome_fiscal")} valor={f.nomeFiscal} />
      <Linha rotulo={t("ficha.nif")} valor={fmtNif(f.nif)} />
      <Linha rotulo={t("ficha.iban")} valor={fmtIban(f.iban)} />
      <Linha rotulo={t("ficha.regime")} valor={regime} ultima />
    </View>
  );
}

/** A frase que acompanha a ficha em todo o lado: para que serve e quem a vê. */
export function ParaQueServeAFicha() {
  const { t } = useProducao();
  return <Texto>{`${t("ficha.intro")} ${t("ficha.privado")}`}</Texto>;
}
