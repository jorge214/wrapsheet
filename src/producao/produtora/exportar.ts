// src/producao/produtora/exportar.ts
//
// O que a produtora tira da app: a folha da frente em PDF, o mapa para o
// contabilista (PDF, Excel e CSV) e a folha de um técnico.
import { exportarHtml } from "../../export/pdf";
import { csv, folhaContabilidade, folhasExcel, nomeFicheiro } from "../contabilidade";
import { contabilidadeHtml } from "../contabilidadeHtml";
import type { Periodo } from "../datas";
import { descarregar } from "../ficheiros";
import { frenteHtml } from "../frenteHtml";
import type { Envio, Producao } from "../tipos";
import { gerarXlsx } from "../xlsx";
import { folhaRecebidaHtml } from "./folhaRecebidaHtml";

const nomeDep = (p: Producao, depId?: string) => p.departamentos.find((d) => d.id === depId)?.nome;

export type Escolha = { depId?: string; periodo?: Periodo; maquete?: boolean };

export const pdfDaFrente = (p: Producao, o: Escolha) =>
  exportarHtml(frenteHtml(p, o), nomeFicheiro("Folha da frente", p.nome, nomeDep(p, o.depId), o.periodo?.rotulo), "pt");

const doContabilista = (p: Producao, depId?: string) => nomeFicheiro("Contabilista", p.nome, nomeDep(p, depId));

export const pdfDoContabilista = (p: Producao, { depId, maquete }: Escolha) =>
  exportarHtml(contabilidadeHtml(p, { depId, maquete }), doContabilista(p, depId), "pt");

export const excelDoContabilista = (p: Producao, depId?: string) =>
  descarregar(`${doContabilista(p, depId)}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", gerarXlsx(folhasExcel(p, depId)));

export const csvDoContabilista = (p: Producao, depId?: string) =>
  descarregar(`${doContabilista(p, depId)}.csv`, "text/csv;charset=utf-8", csv(folhaContabilidade(p, depId)));

export const pdfDaFolha = (p: Producao, nome: string, e: Envio) =>
  exportarHtml(folhaRecebidaHtml(e).pdf, nomeFicheiro("Folha", nome, p.nome, `v${e.versao}`), "pt");
