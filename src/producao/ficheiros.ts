// src/producao/ficheiros.ts — iPhone e Android (na web: ficheiros.web.ts)
//
// Escolher a fotografia de uma despesa ou o PDF do recibo, copiar e abrir links.
// A câmara não se abre daqui: a app que está nas lojas não pede essa permissão
// (app.json, cameraPermission: false) e pedi-la sem ela fechava a app. Quem
// fotografa a fatura usa a câmara do telemóvel e escolhe-a na galeria.
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Linking, Share } from "react-native";

import { ErroProducao, type FicheiroLocal } from "./repo";

export const MAX_FICHEIRO = 10 * 1024 * 1024;

const corpoDe = (uri: string) => async () => (await fetch(uri)).arrayBuffer();

function ficheiro(uri: string, nome: string, mime: string, tamanho: number | undefined): FicheiroLocal {
  if ((tamanho ?? 0) > MAX_FICHEIRO) throw new ErroProducao("ficheiro_tamanho");
  return { uri, nome, mime, tamanho: tamanho ?? 0, corpo: corpoDe(uri) };
}

/** O tipo pelo nome: o Android nem sempre o diz. */
function mimeDe(mime: string | undefined, nome: string): string {
  if (mime && mime !== "image/jpg" && mime !== "application/octet-stream") return mime;
  if (/\.png$/i.test(nome)) return "image/png";
  if (/\.webp$/i.test(nome)) return "image/webp";
  if (/\.pdf$/i.test(nome)) return "application/pdf";
  return "image/jpeg";
}

/** A fotografia (da galeria) ou o ficheiro (PDF ou imagem) de uma despesa. */
export async function escolherDocumento(origem: "fotografia" | "ficheiro" = "fotografia"): Promise<FicheiroLocal | null> {
  if (origem === "ficheiro") return escolherDoAparelho(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6, allowsMultipleSelection: false, exif: false });
  const a = r.canceled ? null : r.assets?.[0];
  if (!a) return null;
  const nome = a.fileName || "fotografia.jpg";
  const mime = mimeDe(a.mimeType, nome);
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) throw new ErroProducao("ficheiro_tipo");
  return ficheiro(a.uri, nome, mime, a.fileSize);
}

async function escolherDoAparelho(tipos: string[]): Promise<FicheiroLocal | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: tipos, copyToCacheDirectory: true, multiple: false });
  const a = r.canceled ? null : r.assets?.[0];
  if (!a) return null;
  const mime = mimeDe(a.mimeType, a.name);
  if (!tipos.includes(mime)) throw new ErroProducao("ficheiro_tipo");
  return ficheiro(a.uri, a.name, mime, a.size);
}

/** O PDF do recibo. */
export const escolherPdf = (): Promise<FicheiroLocal | null> => escolherDoAparelho(["application/pdf"]);

/** Só na web (a área da produtora não existe na app). */
export async function escolherLogo(): Promise<string | null> {
  return null;
}

/** Na app abre-se a folha de partilha, que tem "Copiar": copiar diretamente
 *  precisa de um módulo nativo que a app das lojas ainda não traz. */
export const COPIA_DIRETA = false;

/** true = ficou copiado (nunca se sabe, na partilha: devolve false). */
export async function copiar(texto: string): Promise<boolean> {
  try {
    await Share.share({ message: texto });
  } catch {
    // a pessoa fechou a partilha
  }
  return false;
}

export function abrirLink(url: string): void {
  Linking.openURL(url).catch(() => {});
}

export async function abrirQuando(url: Promise<string>): Promise<void> {
  await Linking.openURL(await url);
}

/** Só na web. */
export function descarregar(_nome: string, _mime: string, _dados: Uint8Array | string): void {}
