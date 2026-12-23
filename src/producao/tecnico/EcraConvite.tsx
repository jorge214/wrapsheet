// src/producao/tecnico/EcraConvite.tsx — /convite?c=KQZTMA
//
// O convite de uma produtora, aberto por um link ou por um código escrito à mão.
// Abre-se com ou sem conta: diz que produção é, que lugar, o acordo de horas e o
// que vai acontecer; aceitar cria a folha já com os dados da produção.
import { router, useLocalSearchParams } from "expo-router";
import React, { useRef, useState } from "react";
import { View } from "react-native";

import type { Profile } from "../../storage/profile";
import { useTheme } from "../../theme/ThemeProvider";
import { WrapSheetLogo } from "../../ui/WrapSheetLogo";
import { codigoCompleto, codigoLegivel, normalizarCodigo } from "../codigos";
import { useAcao, useLeitura, useProducao, type Leitura } from "../contexto";
import { fmtPeriodo } from "../datas";
import { folhaFechada, tecnicoPodeEnviar } from "../estados";
import { podeSerAMesma } from "../nomes";
import type { Convite, Ligacao, RegrasHoras } from "../tipos";
import { Aviso, Botao, Cabecalho, Campo, Carregar, Cartao, EstadoChip, Janela, Linha, LinkTexto, Pagina, RotuloSecao, useToast } from "../ui/pecas";
import { lerParam, numero, Ponto, Texto } from "./comum";
import { EscolherPerfil, type DadosFolhaNova } from "./EscolherPerfil";

type Dados = {
  convite: Convite;
  sessao: boolean;
  perfis: Profile[];
  ativoId: string | null;
  /** Só com o convite já aceite: a folha dele ainda existe? */
  temFolha: boolean;
};

type AoAceitar = { aoAceitar?: () => void };

export function EcraConvite({ aoAceitar }: AoAceitar) {
  const codigo = normalizarCodigo(lerParam(useLocalSearchParams().c));
  const { t, rotas } = useProducao();
  const toast = useToast();
  return (
    <Pagina maxWidth={640} sobreposto={toast.elemento}>
      {codigoCompleto(codigo) ? (
        <ConviteAberto key={codigo} codigo={codigo} aoAceitar={aoAceitar} mostrar={toast.mostrar} />
      ) : (
        <>
          <Cabecalho titulo={t("convite.titulo_codigo")} subtitulo={t("convite.subtitulo_codigo")} voltarPara={rotas.inicio} />
          <EscreverCodigo inicial={codigo} foco />
        </>
      )}
    </Pagina>
  );
}

/** O campo do código: aceita o link do convite ou a mensagem inteira colados. */
function EscreverCodigo({ inicial = "", foco }: { inicial?: string; foco?: boolean }) {
  const { t } = useProducao();
  const [texto, setTexto] = useState(inicial);
  const [curto, setCurto] = useState(!!inicial);
  const abrir = () => {
    const c = normalizarCodigo(texto);
    if (codigoCompleto(c)) router.setParams({ c });
    else setCurto(true);
  };
  return (
    <Cartao style={{ gap: 14 }}>
      <Campo
        rotulo={t("convite.codigo")}
        valor={texto}
        mudar={(v) => { setTexto(v); setCurto(false); }}
        exemplo={t("convite.codigo_exemplo")}
        ajuda={t("convite.codigo_ajuda")}
        erro={curto ? t("convite.codigo_curto") : null}
        foco={foco}
        maiusculas
        confirmar={abrir}
      />
      <Botao titulo={t("convite.abrir")} icone="mail-open-outline" onPress={abrir} />
    </Cartao>
  );
}

function ConviteAberto({ codigo, aoAceitar, mostrar }: AoAceitar & { codigo: string; mostrar: (s: string) => void }) {
  const { repo, local } = useProducao();
  const leitura = useLeitura<Dados>(async () => {
    const sessao = await local.temSessao();
    const [convite, perfis, ativoId] = await Promise.all([repo.convite(codigo), sessao ? local.perfis() : [], sessao ? local.perfilAtivoId() : null]);
    // Sem rede não se sabe se a folha ainda existe: conta-se que sim
    const temFolha = convite.estado !== "meu" || (await local.folha(convite.ligacao.folhaId).then((f) => !!f, () => true));
    return { convite, sessao, perfis, ativoId, temFolha };
  }, codigo);

  return (
    <Carregar leitura={leitura}>
      {(d) =>
        d.convite.estado === "livre" ? (
          <Livre convite={d.convite} dados={d} leitura={leitura} aoAceitar={aoAceitar} />
        ) : d.convite.estado === "meu" ? (
          <Meu ligacao={d.convite.ligacao} dados={d} leitura={leitura} aoAceitar={aoAceitar} mostrar={mostrar} />
        ) : (
          <NaoServe estado={d.convite.estado} codigo={codigo} sessao={d.sessao} leitura={leitura} />
        )
      }
    </Carregar>
  );
}

// ─── Livre ────────────────────────────────────────────────────────────────────

function Acordo({ regras }: { regras: RegrasHoras }) {
  const { t, lang } = useProducao();
  return (
    <>
      <RotuloSecao texto={t("convite.acordo")} />
      <Cartao style={{ paddingVertical: 6 }}>
        <Linha rotulo={t("convite.hea")} valor={t("convite.a_partir", { n: regras.heA })} />
        <Linha rotulo={t("convite.heb")} valor={t("convite.a_partir", { n: regras.heB })} />
        <Linha rotulo={t("convite.hr")} valor={t("convite.menos_de", { n: numero(regras.descanso, lang) })} ultima />
      </Cartao>
    </>
  );
}

function Livre({ convite: c, dados, leitura, aoAceitar }: AoAceitar & { convite: Extract<Convite, { estado: "livre" }>; dados: Dados; leitura: Leitura<Dados> }) {
  const { COLORS } = useTheme();
  const { repo, local, rotas, t, lang } = useProducao();
  const acao = useAcao();
  /** Aceite, mas a folha ainda não se criou: o botão só faz o que falta */
  const aceite = useRef<Ligacao | null>(null);
  const [faltaFolha, setFaltaFolha] = useState(false);
  /** O convite está em nome de outra pessoa: pergunta-se antes de aceitar */
  const [confirmar, setConfirmar] = useState<DadosFolhaNova | null>(null);
  const nomeDe = (d: DadosFolhaNova) => ("novoPerfil" in d ? d.novoPerfil.nome : dados.perfis.find((p) => p.id === d.perfilId)?.nome)?.trim() ?? "";

  const entrar = (como: "entrar" | "criar_conta") =>
    acao.correr(async () => {
      await local.entrar(rotas.convite(c.codigo), como);
      await leitura.recarregar();
    });

  const aceitar = (d: DadosFolhaNova) =>
    acao.correr(async () => {
      let l = aceite.current;
      if (!l) {
        const folhaId = local.novoIdFolha();
        const r = await repo.aceitar(c.codigo, folhaId, nomeDe(d));
        if (r.estado !== "meu") return leitura.por({ ...dados, convite: r });
        // Já estava aceite (outro telemóvel, ou um pedido que parecia ter falhado)
        if (r.ligacao.folhaId !== folhaId && (await local.folha(r.ligacao.folhaId))) return leitura.recarregar();
        l = aceite.current = r.ligacao;
      }
      try {
        await local.guardarLigacao(l);
        await local.criarFolha(l, d);
      } catch (e) {
        setFaltaFolha(true);
        throw e;
      }
      aoAceitar?.();
      router.replace(rotas.minhaFolha(l.folhaId) as any);
    });
  const pedir = (d: DadosFolhaNova) => (aceite.current || podeSerAMesma(c.nome, nomeDe(d)) ? aceitar(d) : setConfirmar(d));

  return (
    <View>
      {dados.sessao ? null : (
        <View style={{ marginBottom: 20 }}>
          <WrapSheetLogo size="sm" />
        </View>
      )}
      <Texto pequeno>{t("convite.sobre_titulo")}</Texto>
      <Cabecalho titulo={c.producao.nome} subtitulo={`${c.producao.produtora} · ${fmtPeriodo(c.producao.inicio, c.producao.fim, lang)}`} />
      <Cartao style={{ paddingVertical: 6 }}>
        {!!c.nome && <Linha rotulo={t("convite.para")} valor={c.nome} />}
        <Linha rotulo={t("convite.departamento")} valor={c.departamento} ultima={!c.funcao} />
        {!!c.funcao && <Linha rotulo={t("convite.funcao")} valor={c.funcao} ultima />}
      </Cartao>
      <Acordo regras={c.producao.regras} />

      <RotuloSecao texto={t("convite.passos")} />
      <View style={{ gap: 10 }}>
        <Ponto icone="document-text-outline" texto={t("convite.passo_folha")} />
        <Ponto icone="wallet-outline" texto={t("convite.passo_valores")} />
        <Ponto icone="eye-off-outline" texto={t("convite.passo_ver")} />
      </View>

      {dados.sessao ? (
        <EscolherPerfil
          perfis={dados.perfis}
          ativoId={dados.ativoId}
          funcao={c.funcao}
          botao={t(faltaFolha ? "convite.criar" : "convite.aceitar")}
          ocupado={acao.ocupado}
          erro={acao.erro && (faltaFolha ? `${t("convite.falhou_folha")} ${acao.erro}` : acao.erro)}
          criar={pedir}
        />
      ) : (
        <View style={{ marginTop: 22, gap: 10 }}>
          <Texto forte>{t("convite.sem_conta")}</Texto>
          {!!acao.erro && <Aviso tom="erro" texto={acao.erro} />}
          <Botao titulo={t("convite.criar_conta")} larguraToda ocupado={acao.ocupado} onPress={() => entrar("criar_conta")} />
          <Botao titulo={t("convite.ja_tenho")} tipo="contorno" larguraToda desativado={acao.ocupado} onPress={() => entrar("entrar")} />
          <Texto pequeno>{t("convite.depois_voltas")}</Texto>
        </View>
      )}
      {confirmar && (
        <Janela
          titulo={t("convite.outra_titulo", { nome: c.nome ?? "" })}
          onFechar={() => setConfirmar(null)}
          botoes={
            <>
              <Botao titulo={t("comum.cancelar")} tipo="contorno" onPress={() => setConfirmar(null)} />
              <Botao
                titulo={t("convite.outra_sim")}
                onPress={() => {
                  setConfirmar(null);
                  aceitar(confirmar);
                }}
              />
            </>
          }
        >
          <Texto cor={COLORS.text}>{nomeDe(confirmar) ? t("convite.outra_texto", { nome: nomeDe(confirmar), produtora: c.producao.produtora }) : t("convite.outra_sem_nome", { produtora: c.producao.produtora })}</Texto>
        </Janela>
      )}
    </View>
  );
}

// ─── Já aceite por esta conta ─────────────────────────────────────────────────

function Meu({ ligacao: l, dados, leitura, aoAceitar, mostrar }: AoAceitar & { ligacao: Ligacao; dados: Dados; leitura: Leitura<Dados>; mostrar: (s: string) => void }) {
  const { COLORS } = useTheme();
  const { repo, local, rotas, t, lang } = useProducao();
  const acao = useAcao();
  const sair = useAcao();
  const [aSair, setASair] = useState(false);
  const podeMexer = tecnicoPodeEnviar(l, !!l.producao.fechadaEm);

  const criarOutra = (d: DadosFolhaNova) =>
    acao.correr(async () => {
      const nova = await repo.religar(l.lugarId, local.novoIdFolha());
      await local.guardarLigacao(nova);
      await local.criarFolha(nova, d);
      aoAceitar?.();
      router.replace(rotas.minhaFolha(nova.folhaId) as any);
    });

  const desistir = async () => {
    const saiu = await sair.correr(async () => {
      await repo.desistir(l.lugarId);
      await local.tirarLigacao(l.lugarId);
    });
    if (!saiu) return;
    setASair(false);
    mostrar(t("convite.engano_feito"));
    await leitura.recarregar();
  };

  return (
    <View>
      <Cabecalho titulo={t("convite.meu_titulo")} voltarPara={rotas.inicio} />
      <Cartao style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
          <View style={{ flexShrink: 1 }}>
            <Texto forte>{l.producao.nome}</Texto>
            <Texto pequeno>{`${l.producao.produtora} · ${fmtPeriodo(l.producao.inicio, l.producao.fim, lang)}`}</Texto>
            <Texto pequeno>{[l.departamento, l.funcao].filter(Boolean).join(" · ")}</Texto>
          </View>
          <EstadoChip estado={l.estado} />
        </View>
        {dados.temFolha ? (
          <>
            <Texto>{t("convite.meu_texto")}</Texto>
            <Botao titulo={t("convite.abrir_folha")} icone="document-text-outline" larguraToda onPress={() => router.replace(rotas.minhaFolha(l.folhaId) as any)} />
          </>
        ) : (
          <>
            <Texto>{t(podeMexer ? "convite.sem_folha" : "convite.sem_folha_enviada")}</Texto>
            {folhaFechada(l.estado) && <Botao titulo={t("faixa.faturar")} icone="receipt-outline" larguraToda onPress={() => router.replace(rotas.faturar(l.folhaId) as any)} />}
          </>
        )}
      </Cartao>

      {!dados.temFolha && podeMexer && (
        <EscolherPerfil
          perfis={dados.perfis}
          ativoId={dados.ativoId}
          funcao={l.funcao}
          botao={t("convite.criar_outra")}
          ocupado={acao.ocupado}
          erro={acao.erro}
          criar={criarOutra}
        />
      )}

      {l.estado === "aceite" && !l.versoes.length && podeMexer && (
        <View style={{ marginTop: 20 }}>
          <LinkTexto texto={t("convite.engano")} onPress={() => setASair(true)} />
        </View>
      )}
      {aSair && (
        <Janela
          titulo={t("convite.engano_titulo")}
          onFechar={() => setASair(false)}
          erro={sair.erro}
          botoes={
            <>
              <Botao titulo={t("comum.cancelar")} tipo="contorno" onPress={() => setASair(false)} />
              <Botao titulo={t("convite.engano_sim")} ocupado={sair.ocupado} onPress={desistir} />
            </>
          }
        >
          <Texto cor={COLORS.text}>{t("convite.engano_texto")}</Texto>
        </Janela>
      )}
    </View>
  );
}

// ─── Não serve ────────────────────────────────────────────────────────────────

type EstadoQueNaoServe = Exclude<Convite["estado"], "livre" | "meu">;

function NaoServe({ estado, codigo, sessao, leitura }: { estado: EstadoQueNaoServe; codigo: string; sessao: boolean; leitura: Leitura<Dados> }) {
  const { local, rotas, t } = useProducao();
  const acao = useAcao();
  const entrar = () =>
    acao.correr(async () => {
      await local.entrar(rotas.convite(codigo), "entrar");
      await leitura.recarregar();
    });
  return (
    <View>
      <Cabecalho titulo={t(`convite.${estado}_titulo`)} voltarPara={rotas.inicio} />
      <Aviso tom="alerta" texto={t(`convite.${estado}`, { codigo: codigoLegivel(codigo) })}>
        {estado === "usado" && (
          <View style={{ gap: 10, marginTop: 4 }}>
            <Texto forte>{t(sessao ? "convite.usado_outra_conta" : "convite.usado_entrar")}</Texto>
            {!sessao && <Botao titulo={t("convite.ja_tenho")} tipo="contorno" pequeno ocupado={acao.ocupado} onPress={entrar} />}
          </View>
        )}
      </Aviso>
      {!!acao.erro && <Aviso tom="erro" texto={acao.erro} style={{ marginTop: 10 }} />}
      <RotuloSecao texto={t("convite.outro_codigo")} />
      <EscreverCodigo />
    </View>
  );
}
