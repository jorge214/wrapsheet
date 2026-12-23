// app/maquete/tecnico.tsx
//
// O lado do técnico na maquete: as folhas da Ana e, com `?id=`, uma delas por
// dentro. Na app este sítio é a lista de projetos e o editor da folha; aqui a
// folha é só para ver, com a mesma faixa da produção por cima.
import { useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";

import { CODIGO_DEMO } from "../../src/maquete/exemplos";
import { S } from "../../src/maquete/memoria";
import { useLeitura, useProducao } from "../../src/producao/contexto";
import { fmtPeriodo } from "../../src/producao/datas";
import { folhaFechada } from "../../src/producao/estados";
import { folhaRecebidaHtml } from "../../src/producao/produtora/folhaRecebidaHtml";
import { DiasPorPreencher } from "../../src/producao/tecnico/DiasPorPreencher";
import { FaixaProducao } from "../../src/producao/tecnico/FaixaProducao";
import type { Envio } from "../../src/producao/tipos";
import { Aviso, Botao, Cabecalho, Carregar, Cartao, EstadoChip, ir, LinkTexto, Pagina, RotuloSecao, useToast } from "../../src/producao/ui/pecas";
import type { ProjectState } from "../../src/storage/projects";
import { useTheme } from "../../src/theme/ThemeProvider";

export default function MaqueteTecnico() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <Folha id={id} /> : <Folhas />;
}

/** Os convites que "chegaram" à Ana: o da Doce Lua e um com outras horas combinadas. */
const CONVITES_DA_ANA = [CODIGO_DEMO, "EJRWDC"];

function Folhas() {
  const { COLORS } = useTheme();
  const { repo, local, rotas } = useProducao();
  const leitura = useLeitura(async () => {
    const [minhas, perfis, ...convites] = await Promise.all([local.minhas(true), local.perfis(), ...CONVITES_DA_ANA.map((c) => repo.convite(c))]);
    return { ligacoes: minhas?.ligacoes ?? [], perfilId: perfis[0]?.id, convites: convites.flatMap((c) => (c.estado === "livre" ? [c] : [])) };
  }, "folhas");

  return (
    <Pagina maxWidth={760}>
      <Cabecalho
        titulo="As folhas da Ana"
        subtitulo="A Ana é uma técnica inventada, com dois perfis: assistente de câmara e operadora de steadicam. Na app, isto é a lista de projetos dela."
      />
      <Carregar leitura={leitura}>
        {({ ligacoes, convites, perfilId }) => (
          <>
            {convites.length > 0 && <RotuloSecao texto="Convites que recebeu" />}
            <View style={{ gap: 12 }}>
              {convites.map((c) => (
                <Cartao key={c.codigo} onPress={() => ir(rotas.convite(c.codigo))}>
                  <Text style={{ fontSize: 17, fontWeight: "900", color: COLORS.text }}>{c.producao.nome}</Text>
                  <Text style={{ fontSize: 14, color: COLORS.sub, marginTop: 3 }}>
                    {c.producao.produtora} · {fmtPeriodo(c.producao.inicio, c.producao.fim)}
                  </Text>
                  <Text style={{ fontSize: 14, fontWeight: "800", color: COLORS.text, marginTop: 10 }}>Abrir o convite</Text>
                </Cartao>
              ))}
            </View>
            {convites.length > 0 && (
              <View style={{ marginTop: 12 }}>
                <LinkTexto
                  texto="Abrir o convite como quem ainda não tem conta"
                  cor={COLORS.sub}
                  tamanho={13}
                  onPress={() => {
                    S.comConta = false;
                    ir(rotas.convite(convites[0].codigo));
                  }}
                />
              </View>
            )}

            <RotuloSecao texto="Folhas de produções" />
            <View style={{ gap: 12 }}>
              {ligacoes.map((l) => (
                <Cartao key={l.lugarId} onPress={() => ir(rotas.minhaFolha(l.folhaId))}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                    <View style={{ flexShrink: 1 }}>
                      <Text style={{ fontSize: 17, fontWeight: "900", color: COLORS.text }}>{l.producao.nome}</Text>
                      <Text style={{ fontSize: 14, color: COLORS.sub, marginTop: 3 }}>
                        {l.producao.produtora} · {fmtPeriodo(l.producao.inicio, l.producao.fim)}
                      </Text>
                    </View>
                    <EstadoChip estado={l.estado} />
                  </View>
                </Cartao>
              ))}
              {!ligacoes.length && <Text style={{ fontSize: 14, color: COLORS.sub }}>Ainda nenhuma. Aceita um convite para aparecer aqui a primeira.</Text>}
            </View>

            <View style={{ marginTop: 18, gap: 12 }}>
              <LinkTexto texto="Escrever um código de convite" onPress={() => ir(rotas.convite())} />
              {!!perfilId && <LinkTexto texto="Ficha de faturação da Ana" onPress={() => ir(rotas.ficha(perfilId))} />}
            </View>
          </>
        )}
      </Carregar>
    </Pagina>
  );
}

/** "19:00" → "20:00" (o exemplo de uma folha que mudou depois de enviada) */
const maisUmaHora = (h: string) => `${String((Number(h.slice(0, 2)) + 1) % 24).padStart(2, "0")}${h.slice(2)}`;

function Folha({ id }: { id: string }) {
  const { COLORS } = useTheme();
  const { local, rotas } = useProducao();
  const { height } = useWindowDimensions();
  const toast = useToast();
  const [ocupado, setOcupado] = useState(false);
  const leitura = useLeitura(async () => {
    const [folha, minhas] = await Promise.all([local.folha(id), local.minhas(true)]);
    return folha && { folha, ligacao: minhas?.ligacoes.find((l) => l.folhaId === id), cancelada: minhas?.canceladas.find((l) => l.folhaId === id) };
  }, id);

  const mudarHora = async (p: ProjectState) => {
    setOcupado(true);
    const ultimo = p.dias.length - 1;
    await local.gravarFolha({ ...p, dias: p.dias.map((d, i) => (i === ultimo ? { ...d, fim: maisUmaHora(d.fim) } : d)) });
    await leitura.recarregar();
    setOcupado(false);
    toast.mostrar("O último dia acaba agora uma hora mais tarde");
  };

  return (
    <Pagina sobreposto={toast.elemento}>
      <Carregar leitura={leitura} naoExiste={<Aviso tom="alerta" titulo="Esta folha não existe" texto="Ao recarregar a página, a maquete volta ao princípio e as folhas criadas desaparecem." />}>
        {({ folha, ligacao, cancelada }) => (
          <>
            <Cabecalho
              titulo={folha.projeto.filme || "Folha"}
              subtitulo={`${folha.perfil.nome} · ${folha.perfil.funcao}`}
              voltarPara="/maquete/tecnico"
              direita={
                !ligacao || folhaFechada(ligacao.estado) ? undefined : (
                  <Botao titulo="Mudar uma hora (exemplo)" tipo="contorno" pequeno icone="time-outline" ocupado={ocupado} onPress={() => mudarHora(folha)} />
                )
              }
            />
            <View style={{ borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, overflow: "hidden" }}>
              <FaixaProducao folha={folha} ligacao={ligacao} cancelada={cancelada} />
              <DiasPorPreencher
                folha={folha}
                ligacao={ligacao}
                descricao="Filmagem"
                mudarFolha={async (mudar) => {
                  await local.gravarFolha(mudar(folha));
                  await leitura.recarregar();
                }}
              />
              <FolhaSoParaVer folha={folha} altura={Math.max(420, height - 330)} />
            </View>
            <Text style={{ fontSize: 13, color: COLORS.sub, lineHeight: 19, marginTop: 10 }}>
              Na app, a folha escreve-se aqui mesmo: horas, ajudas e valores. Na maquete só se preenchem os dias que faltam.
            </Text>
          </>
        )}
      </Carregar>
    </Pagina>
  );
}

function FolhaSoParaVer({ folha, altura }: { folha: ProjectState; altura: number }) {
  const html = useMemo(
    () => folhaRecebidaHtml({ folha: { ...folha, formato: "publicidade", idioma: "pt", regiao: "pt", moeda: "EUR" } } as unknown as Envio).ecra,
    [folha]
  );
  return React.createElement("iframe", {
    srcDoc: html, title: "Folha de horas", sandbox: "allow-scripts",
    style: { display: "block", width: "100%", height: altura, border: 0, background: "#fff" },
  });
}
