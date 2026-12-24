// scripts/pagina-produtoras.mjs — corre a seguir ao `expo export` (vercel.json).
//
// O HTML que o Expo escreve é igual em todas as páginas (título em inglês, corpo
// vazio até o JS correr). A página pública das produtoras precisa do seu: título,
// descrição, endereço, língua, e o texto para quem lê sem JS (os motores de
// busca e a pré-visualização dos links no WhatsApp).
//
// Os textos são os do ecrã: src/producao/produtora/textosApresentacao.json.
// ABRIR AO GOOGLE é outra coisa: enquanto o vercel.json mandar o cabeçalho
// X-Robots-Tag "noindex" para /produtoras, a página não aparece nas pesquisas.
import fs from "node:fs";
import path from "node:path";

const dist = process.argv[2] ?? "dist";
const T = JSON.parse(fs.readFileSync("src/producao/produtora/textosApresentacao.json", "utf8"));
const URL_PAGINA = "https://wrapsheet-app.com/produtoras";
const ficheiro = [path.join(dist, "produtoras", "index.html"), path.join(dist, "produtoras.html")].find((f) => fs.existsSync(f));
if (!ficheiro) throw new Error(`pagina-produtoras: não há produtoras/index.html em ${dist}`);

const e = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
let html = fs.readFileSync(ficheiro, "utf8");
/** Troca exatamente um sítio; se o +html.tsx mudar, falha em vez de calar. */
const troca = (re, por) => {
  if ((html.match(new RegExp(re, "g")) ?? []).length !== 1) throw new Error(`pagina-produtoras: esperava um ${re}`);
  html = html.replace(re, () => por);
};
const meta = (chave, nome, valor) => troca(new RegExp(`<meta ${chave}="${nome}" content="[^"]*"/?>`), `<meta ${chave}="${nome}" content="${e(valor)}"/>`);

troca(/<html\s+lang="en"/, '<html lang="pt-PT"');
// (o expo-router põe também um <title> vazio à frente do nosso, e vale o primeiro)
html = html.replace(/<title[^>]*><\/title>/, "");
// O convite do Safari para abrir a app: a área da produtora não existe lá
troca(/<meta name="apple-itunes-app" content="[^"]*"\/?>/, "");
troca(/<title[^>]*>[^<]*<\/title>/, `<title>${e(T.seo.titulo)}</title>`);
troca(/<link rel="canonical" href="[^"]*"\/?>/, `<link rel="canonical" href="${URL_PAGINA}"/>`);
meta("name", "description", T.seo.descricao);
meta("property", "og:url", URL_PAGINA);
meta("property", "og:title", T.seo.titulo);
meta("property", "og:description", T.seo.descricao);
meta("name", "twitter:title", T.seo.titulo);
meta("name", "twitter:description", T.seo.descricao);

const p = (s) => `<p>${e(s)}</p>`;
const texto = [
  `<h1>${e(T.titulo)}</h1>`, p(T.resumo),
  `<h2>${e(T.comoFunciona)}</h2>`, "<ol>", ...T.passos.map((x) => `<li><h3>${e(x.titulo)}</h3>${p(x.texto)}</li>`), "</ol>",
  ...Object.values(T.imagens).map((x) => `<h2>${e(x.titulo)}</h2>${p(x.texto)}`),
  `<h2>${e(T.quemVe)}</h2>`, "<ul>", ...T.garantias.map((x) => `<li>${e(x)}</li>`), "</ul>",
  `<p><a href="/auth/register?area=produtora">${e(T.criar)}</a> <a href="/auth/login?area=produtora">${e(T.entrar)}</a> <a href="/maquete/producoes">${e(T.exemplo)}</a></p>`,
].join("");
troca(/<\/body>/, `<noscript>${texto}</noscript></body>`);

fs.writeFileSync(ficheiro, html);
console.log(`pagina-produtoras: ${ficheiro}`);
