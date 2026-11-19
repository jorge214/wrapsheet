// Pede o manifesto de produção ao servidor de updates e inspeciona o bundle que
// os aparelhos vão receber — iOS por omissão, ou Android.
// Uso: node scripts/ota-verifica.mjs [id-do-update que o `eas update` imprimiu] [ios|android] [--runtime 1.1.0]
//   (sem plataforma é o iOS, como sempre; a ordem dos argumentos é livre)
// O runtime pedido é o `runtimeVersion` do app.json (o que o `eas update` deste
// commit publicou). `--runtime` só para o caso documentado no CLAUDE.md: uma OTA
// para as builds antigas (runtime 1.1.0) publicada a partir de um commit antigo.
// Corre-se DEPOIS de cada `eas update --channel production` (ver CLAUDE.md), uma
// vez por plataforma publicada, cada uma com o id que o `eas update` lhe deu.
// Um id que não bate certo é FALHA: senão verificava-se o update anterior (que
// passa nas mesmas verificações) e dizia-se "OK" sem ter olhado para o novo.
//
// Os bundles (iOS e Android) são BYTECODE HERMES, não JavaScript em texto:
// descarregam-se em bytes (nunca .text(), que estraga tudo o que não é UTF-8
// válido). Strings só-ASCII estão em bytes simples; com acentos/€, em UTF-16LE.
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const URL_MANIFESTO = "https://u.expo.dev/6add5ccd-c99b-4660-a1eb-84246ef113c0";
const PLATAFORMAS = ["ios", "android"];
const todos = process.argv.slice(2);
const iRuntime = todos.findIndex((a) => a === "--runtime" || a.startsWith("--runtime="));
let runtimeArg;
let args = todos;
if (iRuntime >= 0) {
  const a = todos[iRuntime];
  runtimeArg = a.includes("=") ? a.slice(a.indexOf("=") + 1) : todos[iRuntime + 1];
  if (!runtimeArg) {
    console.log("--runtime precisa de um valor (p.ex. --runtime 1.1.0)");
    process.exit(1);
  }
  args = todos.filter((_, i) => i !== iRuntime && !(i === iRuntime + 1 && !a.includes("=")));
}
const appJson = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "app.json"), "utf8"));
const runtime = runtimeArg || appJson.expo?.runtimeVersion;
if (typeof runtime !== "string" || !runtime) {
  console.log("sem runtimeVersion (string) no app.json — passa --runtime <versão>");
  process.exit(1);
}
const plataforma = args.map((a) => a.toLowerCase()).find((a) => PLATAFORMAS.includes(a)) ?? "ios";
const esperado = args.find((a) => !PLATAFORMAS.includes(a.toLowerCase()));
console.log("runtime pedido:", runtime, runtimeArg ? "(--runtime)" : "(app.json)");

const r = await fetch(URL_MANIFESTO, {
  headers: {
    "expo-platform": plataforma,
    "expo-runtime-version": runtime,
    "expo-channel-name": "production",
    "expo-protocol-version": "1",
    accept: "multipart/mixed",
  },
});
const ct = r.headers.get("content-type") || "";
const corpo = await r.text();
const b = ct.match(/boundary="?([^";]+)"?/);
if (!b) {
  if (r.status === 204) console.log("✘ não há nenhum update de produção para o runtime " + runtime + " (" + plataforma + ")");
  else console.log("resposta sem multipart:", r.status, ct, corpo.slice(0, 300));
  process.exit(1);
}
const partes = {};
for (const p of corpo.split("--" + b[1])) {
  const i = p.indexOf("\r\n\r\n");
  if (i < 0) continue;
  const nome = p.slice(0, i).match(/name="([^"]+)"/);
  if (nome) partes[nome[1]] = p.slice(i + 4).trim();
}
const manifesto = JSON.parse(partes.manifest);
const ext = partes.extensions ? JSON.parse(partes.extensions) : {};
const cliente = manifesto.extra?.expoClient || {};
console.log("update servido:", manifesto.id, "| plataforma:", plataforma);
console.log("criado:", manifesto.createdAt, "| runtime:", manifesto.runtimeVersion, "| app.json version:", cliente.version);
const idCerto = !esperado || manifesto.id === esperado;
if (esperado) console.log(idCerto ? "✔ é o update acabado de publicar" : "✘ NÃO é o update esperado (" + esperado + ")");
else console.log("(sem id: verifica-se o último update deste runtime, seja ele qual for)");
if (manifesto.runtimeVersion !== runtime) console.log("✘ o servidor devolveu o runtime " + manifesto.runtimeVersion + ", não o " + runtime);

const la = manifesto.launchAsset;
const cab = ext.assetRequestHeaders?.[la.key] || Object.values(ext.assetRequestHeaders || {})[0] || {};
const bytes = Buffer.from(await (await fetch(la.url, { headers: cab })).arrayBuffer());
const guardado = join(tmpdir(), `wrapsheet-ota-${plataforma}.bundle`);
writeFileSync(guardado, bytes);
// Magia do Hermes: 0x1F1903C103BCF1C6 em little-endian.
const hermes = bytes.subarray(0, 8).toString("hex") === "c61fbc03c103191f";
console.log("bundle:", Math.round(bytes.length / 1024), "KB (guardado em " + guardado + ") |", hermes ? "bytecode Hermes" : "NÃO é Hermes (cabeçalho " + bytes.subarray(0, 8).toString("hex") + ")");

const ascii = (s) => bytes.includes(Buffer.from(s, "latin1"));
const u16 = (s) => bytes.includes(Buffer.from(s, "utf16le"));
const checks = [
  ["Supabase de PRODUÇÃO (joymgpqtbkobjmznqyzi)", ascii("joymgpqtbkobjmznqyzi")],
  ["sem Supabase de DEV (gfagdphminpevuoikhoh)", !ascii("gfagdphminpevuoikhoh")],
  // A chave da loja DESTA plataforma (a outra pode nem estar: o Metro corta o
  // ramo da outra plataforma). Sem ela as compras ficam desligadas sem erro
  // nenhum (no Android, o paywall volta a "ainda não disponível").
  plataforma === "android"
    ? ["chave RevenueCat goog_ presente", /goog_[A-Za-z0-9]{10,}/.test(bytes.toString("latin1"))]
    : ["chave RevenueCat appl_ presente", /appl_[A-Za-z0-9]{10,}/.test(bytes.toString("latin1"))],
  ["código novo — pt: \"usam os valores por hora aqui inseridos\"", u16("usam os valores por hora aqui inseridos")],
  ["código novo — en: \"use the per-hour values entered here\"", ascii("use the per-hour values entered here")],
  ["código novo — es: \"introducidos aquí, como en publicidad\"", u16("introducidos aquí, como en publicidad")],
  // Os textos antigos são os do commit anterior (git show HEAD~1:src/i18n/xx.json);
  // só a parte ASCII no pt, que a UTF-16 de "número" não se procura assim.
  ["código ANTIGO ausente — pt: \"multiplica-se o valor da hora normal pelo n\"", !u16("multiplica-se o valor da hora normal pelo n")],
  ["código ANTIGO ausente — en: \"multiply the normal hourly rate by the decimal number\"", !ascii("multiply the normal hourly rate by the decimal number")],
];
let falhas = 0;
if (!idCerto) falhas++; // o bundle verificado não é o publicado: nada abaixo prova o update novo
if (manifesto.runtimeVersion !== runtime) falhas++;
for (const [nome, ok] of checks) {
  console.log((ok ? "✔ " : "✘ ") + nome);
  if (!ok) falhas++;
}
console.log(falhas ? `${falhas} verificação(ões) FALHADA(S)` : "Bundle de produção OK.");
process.exit(falhas ? 1 : 0);
