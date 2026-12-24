# WrapSheet

App de folhas de horas para equipas de cinema e publicidade. **Está em produção**:
App Store desde 17/08/2026 (1.1.0) e web em https://wrapsheet-app.com. Há
utilizadores reais a faturar com os PDF que isto gera — um cálculo errado é
dinheiro a menos no bolso de alguém.

Expo SDK 54 · React Native 0.81 · expo-router · TypeScript. A web é o MESMO
código através do React Native Web, publicado na Vercel a partir de `main`.

## Comandos

| | |
|---|---|
| `npm test` | testes (vitest) |
| `npm run verify` | tipos + testes — a verificação de fim de tarefa |
| `npx tsc --noEmit` | só os tipos |
| `npx expo export -p web` | compila o pacote web (prova que nada partiu) |
| `npx expo start` | app em desenvolvimento (Expo Go) |

O `verify` usa a MESMA configuração que o VS Code — a `tsconfig.json` sobrepunha
`module` e `moduleResolution` à base do Expo, que traz `customConditions`, e isso
dava TS5098: o tsc abortava antes de verificar o que quer que fosse. Os dois
overrides foram removidos.

## Regras que não se quebram

**Os valores esperados nos testes vêm das tabelas de referência do setor,
calculados à mão e justificados em comentário.** Nunca se altera um valor
esperado para fazer um teste passar. Quando um teste falha, o errado é o
código. Esta é a regra mais importante deste ficheiro.

E não fica só na palavra: `engine.test.ts` e `cinema.test.ts` estão numa regra
de permissão `ask`, por isso editá-los pede autorização ao Jorge. Acrescentar
testes é livre; mexer num valor esperado passa pelos olhos dele. (O hook `Stop`
impede que uma tarefa termine com um teste vermelho, e é precisamente essa
pressão que torna tentador "corrigir" o número esperado em vez do código.)

**Migrações têm de ser ADITIVAS.** A app da App Store e a web partilham a mesma
base de dados de produção. Uma versão antiga da app continua a ler as mesmas
linhas. Campos novos vivem dentro do blob JSON `data`, nunca em colunas novas,
e o código antigo tem de continuar a funcionar sem eles.

**`main` publica sozinho para produção.** Trabalha sempre num ramo
(`feat/...`). Não commitar para `main` sem o Jorge pedir.

**No iOS não pode haver links para pagamento externo** (regra 3.1.2 da Apple —
já custou uma rejeição). A compra no iPhone é sempre o IAP; a Stripe é só na
web. O mesmo cuidado vale para a Play Store.

**Expressões regulares dentro dos `<script>` injetados** (`editorScript` em
`buildPdfHtml.ts` e o script da folha de cinema) precisam das barras
**duplicadas**: `\\d`, `\\D`. O script vive dentro de um template literal, e uma
barra simples é comida na interpolação. Foi a causa do bug das horas.

## Como está organizado

**Cálculo** (`src/calc/`) — `calcProject(p)` é o **ponto único**: escolhe o motor
pelo formato do projeto. Nunca decidir o formato fora dele.
- `engine.ts` — motor comum (horas extra A/B, recuperação, descanso, ajudas, impostos)
- `cinema.ts` — folha semanal: descanso entre semanas, recuperação, folgas a dobrar
- `feriadosPT.ts` — os 13 feriados obrigatórios, com a Páscoa calculada
- `types.ts` — `Dia`, `Tabela`, `Fiscal`, `CalcDia`

**Dois formatos de folha**, escolhidos ao criar o projeto e guardados em
`projeto.formato`:
- **publicidade** (ausente = esta, nas folhas antigas): salário ao dia, taxas €/h
- **cinema**: salário à semana ÷ 5 dias ÷ 10h = valor-hora; extras por
  multiplicador; folgas e feriados a dobrar; Segurança Social

**Folha** (`src/export/`) — `buildPdfHtml.ts` (publicidade) e `buildCinemaHtml.ts`
(cinema). Cada um gera o PDF **e** o editor. O script do editor é **um só**,
`editorScript(s)`, partilhado pelas duas folhas: uma correção lá serve às duas.

**O editor a sério é a WebView HTML**, não o `EditableSheet` nativo (código
morto). Comunica com a app por mensagens `ws:*` (`ws:edit`, `ws:addDay`,
`ws:calc`…) tratadas em `handleEditMessage`, em `app/projects/[id].tsx`.
Na web o ouvinte `message` é por ecrã, e depois de um `router.push` (p.ex.
"Duplicar") o ecrã do projeto anterior fica MONTADO por baixo, escondido, com
o ouvinte vivo — por isso `handleEditMessage` só aceita mensagens cujo
`ev.source` é um dos iframes do próprio ecrã. Sem isso, o projeto anterior
recebia (e enviava para a cloud) cada edição feita no novo.

**No telemóvel o editor abre em CARTÕES** (`src/ui/CartoesDias.tsx`, um por dia;
a tabela fica no separador ao lado, a escolha em `ui:editorVista`). Só quando o
lado mais pequeno do ecrã tem menos de 600 px: tablets e computadores ficam com
a tabela. Os cartões não fazem contas nem gravam: mandam a MESMA mensagem `ws:*`
da célula, e `aplicarEdicao` (em `app/projects/[id].tsx`) aplica as duas. Na web
nunca usar `keyboardDismissMode="on-drag"` à volta de campos: o React Native Web
fecha o teclado a cada `scroll`, até ao que o browser faz ao abrir o teclado.

**`persist` nunca grava a cópia do ecrã por cima de uma versão mais recente**:
se o sync descarregou entretanto a versão do outro aparelho (PWA no Dock,
app no fundo), aplica só a edição de agora por cima dela
(`src/storage/merge.ts`). O envio para a cloud é adiado 800 ms e vai com o
objeto que `saveProject` devolve (o carimbado), não com o que entrou.

**PDF na web** — `src/export/pdf.web.ts` NÃO manda o browser imprimir: envia o
HTML da folha para `api/pdf.js` (função serverless da Vercel, Chromium via
`@sparticuz/chromium-min` + `puppeteer-core`, fonte Roboto embutida como "Segoe
UI") e recebe um PDF a sério, igual em Chrome, Firefox, Safari e PWA. Só com
sessão Supabase (Bearer). Se a função falhar, cai na impressão do browser (só
fiável no Chrome). Testar sem publicar: `node scripts/pdf-local.mjs folha.html out.pdf`
(usa o Edge local; compara o nº de páginas com o `msedge --print-to-pdf`). A
versão do pack de Chromium em `api/pdf.js` tem de ser a do `package.json`.

A folha VERTICAL de publicidade não cabe na largura do A4: a tabela dos dias
pede 985 px e a página dá 748 — quem a faz caber é o **encolhimento automático**
do motor (~25%), e é isso que também a faz caber numa página só. Daí os motores
discordarem (o iPad precisou do frame 794×1123 por causa disto). Medir antes de
mexer: `node scripts/pdf-extents.mjs out.pdf` dá folha, mancha e margens reais de
cada página; um script com Chromium + Roboto à largura útil mostra se transborda.

**Armazenamento** (`src/storage/`) — tudo em AsyncStorage, sincronizado para o
Supabase como blob JSON. `projects.ts` é o ficheiro central. A lista de
projetos lê um ÍNDICE de resumos (nome, mês, formato…), não as folhas; toda a
alteração ao índice passa por `updateIndex(key, mexe)`, uma de cada vez —
nunca `readIndex` + `writeIndex` soltos, que duas gravações em simultâneo (a
folha grava a cada tecla, o sync grava ao acordar) se pisavam e um título
acabado de escrever aparecia "Sem nome".

**Perfis** — multi-perfil é a funcionalidade paga (1 grátis, 10 no plano pago,
nunca mais do que 10). O direito vive na tabela `entitlements` do Supabase;
RevenueCat (iOS) e Stripe (web) escrevem lá os dois, e `getMaxProfiles` lê de
lá em qualquer plataforma.

**Versão da app vs runtime da OTA.** `app.json` tem `version` (o que a App
Store/Play mostram; a Apple exige subir a cada envio depois de uma versão
aprovada) e `runtimeVersion` FIXO — é a etiqueta que decide que builds
recebem cada `eas update`. Só se muda o `runtimeVersion` quando o código
NATIVO muda (dependência nativa nova, SDK novo) — e nesse dia a OTA deixa de
chegar às builds antigas, que só se atualizam pela loja.

Foi o que aconteceu na **1.3.0** (lembrete diário, `expo-notifications`):
`version` e `runtimeVersion` passaram a `"1.3.0"`. O JS novo importa um módulo
nativo que as builds antigas não têm — crasharia ao arrancar —, por isso não
pode chegar-lhes. O normal agora é publicar para o runtime `1.3.0` (as builds
1.3.0 em diante). As builds antigas (runtime `1.1.0`, a da App Store nasceu com
a política `appVersion`) só voltam a receber uma OTA se ela for publicada
também para o runtime `1.1.0` a partir de um commit SEM `expo-notifications`
(p.ex. um ramo a partir do `main` de antes da 1.3.0, com `runtimeVersion`
`"1.1.0"`). Nunca publicar o código da 1.3.0 com runtime `1.1.0`.
As notificações são só LOCAIS (`src/lib/lembrete.ts`; `.web.ts` vazio):
`plugins/withSemPushRemoto.js` tira o `aps-environment` que o plugin do
`expo-notifications` mete sempre, e tem de ficar ANTES dele na lista de plugins.
O ícone da notificação no Android é `assets/images/notification-icon.png`
(96×96, branco, o glifo recortado a ~85% da tela — o monocromático adaptativo
tem o glifo em 35% da tela e saía minúsculo); é recurso nativo, só muda com
uma build. Desde a 1.3.0 o `expo-notifications` entra no arranque, e no **Expo
Go do Android** isso dá um erro vermelho no LogBox a cada arranque ("Android
Push notifications ... removed from Expo Go"): é só aviso de dev, não crasha —
para testar o lembrete a sério é preciso uma build de desenvolvimento.
O lembrete fica em PAUSA sem sessão (nada agendado, a escolha guardada) e
volta quando a sessão volta — terminar sessão não o desliga.

**Publicar uma OTA de produção** tem três armadilhas: `.env.local` aponta à
Supabase de DEV (pô-lo de lado e `EXPO_NO_DOTENV=1`), a cache do Metro guarda
o URL inlinado (`--clear-cache`) e as chaves `EXPO_PUBLIC_REVENUECAT_IOS_KEY` e
`EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` do `eas.json` NÃO entram num `eas update`
(exportar AS DUAS no comando — sem a `goog_`, o Android volta em silêncio a
"subscrição ainda não disponível"). Depois de publicar,
`node scripts/ota-verifica.mjs <id-do-update> [ios|android]` (uma vez por
plataforma, iOS por omissão) pede o manifesto de produção do runtime do
`app.json` e prova o bundle que os aparelhos vão receber (Supabase de
produção, sem dev, a chave da loja dessa plataforma — `appl_` ou `goog_` —,
código novo). Um id que não bate certo conta como falha. Para uma OTA às
builds antigas, publicada a partir de um commit antigo, junta `--runtime 1.1.0`. O bundle iOS é bytecode Hermes: strings
com acentos estão em UTF-16, o `grep` diz "Binary file" e mente.

## Antes de dizer que está feito

O hook `Stop` corre o `verify.mjs` sozinho, mas o hábito é este:

1. `node scripts/verify.mjs` — tipos e testes
2. `npx expo export -p web` — se mexeste em algo que a web usa
3. Mexeste numa folha? Gera uma amostra HTML e **olha para ela**. Os testes
   provam os números, não provam que a folha está bonita.
   Para olhar sem browser aberto: `node scripts/shot.js <url-ou-file://> out.png 390 844`
   emula um iPhone (1024 1366 = iPad; último argumento `1` = página inteira) com o
   Edge em headless e o protocolo DevTools. O `--window-size` do headless não
   desce abaixo de ~480 px, por isso capturas "de iPhone" sem emulação mentem.

Os hooks do Claude Code só disparam quando é o Claude a editar. Para as
edições à mão há o `pre-commit` do git, instalado sozinho a cada `npm install`
(script `prepare`) — numa máquina nova não é preciso lembrar-se de nada.

## Armadilhas conhecidas

- **Heredocs grandes rebentam** nesta máquina (`unexpected EOF`) com TypeScript
  e acentos. Ficheiros novos: ferramenta Write. Edições: um JSON de operações
  `{find, replace}` com o `patch.js` do scratchpad.
- **Os 9 ficheiros de tradução são CRLF.** Editar por linha, nunca
  `JSON.parse` + `JSON.stringify` do ficheiro inteiro.
- **A Vercel cria um link novo por commit.** O link de pré-visualização de
  ontem mostra código de ontem.
- **Há 9 erros de tipos antigos** noutros ficheiros (`layout.ts`,
  `typography.ts`, `WebHead.web.tsx`, e a duplicação de tipos `ProjectState`
  entre `models/` e `storage/`). Estão em `scripts/tsc-baseline.txt` para o
  `verify` não reclamar deles, mas a linha de base **só encolhe**: o `verify`
  conta OCORRÊNCIAS (um segundo erro igual ao mesmo ficheiro bloqueia) e
  reescreve o ficheiro sozinho quando um erro antigo desaparece. Arranja-os
  quando passares por perto; não os aumentes.
- **Um export web para testes pode falar com a base de PRODUÇÃO.**
  `src/lib/supabase.ts` cai no URL de produção quando falta a variável, e a
  cache do Metro guarda o URL inlinado. Para testar contra a DEV:
  `npx expo export -p web --clear` e confirmar que só o ref da DEV aparece em
  `dist/_expo/static/js/web/*.js`.
- **`round2` (engine.ts) arredonda o meio cêntimo para cima**, como as
  Finanças (`toPrecision(15)` antes do `Math.round`): sem isso, 512,30 × 25 %
  dava 128,07 em vez de 128,08. Os testes estão em `src/calc/arredondar.test.ts`.
- **WrapSheet Produção** (`src/producao/`, migrações 0009–0017): as regras
  fiscais das despesas vivem só em `src/producao/fiscal.ts` (`REGRAS_FISCAIS`),
  e os estados da folha (aprovar/devolver/paga) em `src/producao/estados.ts` e
  no SQL `producao_decidir`. Mudar um sem o outro desalinha app e base.
  O mesmo vale para apagar: `podeApagarProducao` e o SQL `producao_apagar`.
- **A área da produtora vive em `/produtoras`** (só web e português), com o
  menu dela (`MolduraProdutora`); o `/producoes` antigo é um redirect do
  `vercel.json`. As produções são da PRODUTORA (`producao_empresas` +
  `producao_membros`, 0016), não da conta: qualquer regra nova de acesso passa por
  `producao_minhas_empresas()`. Cada produção guarda a sua cópia do nome e do NIF.
  Apagar a última conta de uma produtora apaga as produções dela.
  O lado em que o site abre (`src/producao/area.ts`) é null para quem é só técnico,
  e aí nada muda; nunca escrever nada para essas contas.
- **`/produtoras` ainda está fora do Google**: o interruptor é o cabeçalho
  `X-Robots-Tag` do `vercel.json` (para abrir, tirar só a página exata e deixar
  `/produtoras/(.+)`). O título e o texto para os motores de busca são postos
  depois da compilação por `scripts/pagina-produtoras.mjs`, a partir de
  `textosApresentacao.json`, que é também o texto do ecrã.
- **Uma folha de uma produção nasce SEM dias** (`nasceSemDias: true`). O
  `upgradeProject` inventa um dia de hoje a qualquer folha normal vazia; com esta
  marca não inventa, porque um dia inventado seria cobrado à produtora.
