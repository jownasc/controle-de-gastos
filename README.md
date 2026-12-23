# Controle de gastos

PWA de controle financeiro pessoal em pt-BR, feito para o iPhone. Funciona offline depois da primeira visita, pode ser instalado na Tela de Início e guarda os dados **somente no aparelho** — sem cadastro, backend, nuvem ou sincronização.

## O que tem

- **Visão geral**: total do mês, divisão entre contas mensais e gastos diários, pendências, meta mensal opcional e últimos lançamentos.
- **Mensais**: contas fixas com status Pago/Pendente, filtros, seletor de mês e duplicação de contas para outro mês (ignora duplicadas).
- **Diários**: gastos do dia a dia agrupados por Hoje, Ontem e data.
- **Ajustes**: tema claro/escuro/sistema, meta mensal, backup em JSON (exportar/importar) e guia de instalação.
- Lançamento rápido, edição e exclusão com confirmação; valores em centavos, sem ponto flutuante.
- Lembrete de backup quando o app fica dias sem exportar.

## Rodar localmente

Requer Node 18+ apenas para o servidor de desenvolvimento e os testes (o app em si não tem dependências nem etapa de build).

```bash
npm start          # http://localhost:4173
npm start -- --port=8080
npm test           # testes das regras, backup e detecção de plataforma
```

## Publicar (HTTPS)

**Endereço publicado:** <https://jownasc.github.io/controle-de-gastos/> — GitHub Pages, branch `main`, raiz do repositório.

Para atualizar a versão publicada, troque `CACHE_VERSION` em `sw.js`, faça commit e envie para o GitHub (`git push`); o Pages refaz a publicação sozinho em cerca de um minuto.

O app também funciona em qualquer outra hospedagem estática com HTTPS (Netlify, Cloudflare Pages, Vercel etc.): usa só caminhos relativos e rotas por hash (`#/inicio/2026-12`), então funciona tanto na raiz do domínio quanto em uma subpasta.

- Não há build: publique os arquivos como estão. O arquivo `.nojekyll` evita o processamento do Jekyll no GitHub Pages.
- HTTPS é obrigatório para o service worker e para instalar como app (localhost é a exceção para desenvolvimento).
- Ao publicar uma versão nova, troque `CACHE_VERSION` em `sw.js` para descartar o cache antigo.
- Hospedagens que aplicam cache longo em JS/CSS podem pedir uma atualização a mais na primeira visita; o service worker busca os arquivos em segundo plano.

## Instalar no iPhone (iOS 16.4+)

1. Abra o endereço no **Safari**.
2. Toque em **Compartilhar** (quadrado com seta para cima).
3. Deslize e toque em **Adicionar à Tela de Início**.
4. Toque em **Adicionar**.

O app abre em tela cheia (`standalone`) e funciona sem internet. A instalação é sempre manual — o iOS não oferece instalação automática. Na primeira visita pelo Safari, o app mostra um guia com esses passos; ele pode ser reaberto em **Ajustes → Instalar no iPhone**. Em outros navegadores do iPhone (Chrome, Firefox etc.) o guia não aparece sozinho, mas continua disponível em Ajustes.

Instale primeiro e use o app pela **Tela de Início**: no iPhone, o app instalado tem um armazenamento separado do Safari (mesmo no mesmo endereço). Se você já tiver lançamentos no Safari, exporte o backup por lá e importe no app instalado.

Depois de instalar, abra o app pela Tela de Início ao menos uma vez com internet para concluir o cache offline.

## Backup e dados locais

> **Aviso:** os lançamentos ficam apenas no armazenamento deste aparelho e deste navegador (IndexedDB, com fallback para localStorage). Não existe cópia na nuvem. Se você apagar os dados do site, desinstalar o app, trocar de aparelho ou usar uma janela privada, os dados se perdem.

- **Exportar**: Ajustes → Exportar backup. No iPhone, abre a folha de compartilhamento para salvar o `.json` em Arquivos, enviar para você mesmo etc. Em navegadores sem compartilhamento de arquivos, o download é feito normalmente.
- **Importar**: Ajustes → Importar backup. O arquivo é validado antes, e a substituição de todos os dados atuais pede confirmação.
- Faça backup com regularidade e guarde o arquivo fora do aparelho. O app lembra quando fica dias sem backup.

## Estrutura

```
.nojekyll                evita o processamento do Jekyll no GitHub Pages
index.html               shell da PWA (meta tags do iOS, viewport-fit=cover)
manifest.webmanifest     nome, ícones, display standalone
sw.js                    service worker (precache, network-first na navegação, cache-first nos assets)
css/styles.css           tokens claro/escuro, componentes, responsividade
js/app.js                rotas por hash, telas, formulário, overlays, backup, onboarding
js/model.js              regras puras: validação, totais, filtros, backup, meta, lembrete
js/store.js              IndexedDB + fallback em localStorage
js/platform.js           detecção de iOS/Safari/standalone para o guia de instalação
js/icons.js              ícones SVG inline e marca
assets/fonts/            DM Sans e Fraunces (variáveis, self-hosted, licenças OFL)
assets/icons/            ícones PNG/SVG gerados (inclui maskable e apple-touch)
scripts/serve.mjs        servidor estático local

tests/                   testes unitários (node --test)
```

Os ícones são gerados por `python scripts/generate_icons.py` (requer Pillow); os arquivos finais já estão em `assets/icons/`.

## Decisões técnicas

- **Sem framework**: HTML, CSS e módulos ES estáticos. Sem dependências de runtime e sem requisições a terceiros (fontes incluídas no projeto).
- **Ícones e fontes**: DM Sans para interface e Fraunces para títulos e valores; ambas self-hosted para funcionar offline.
- **Overlays e botão voltar**: sheets, diálogos e onboarding empilham entradas no histórico, então o gesto/botão de voltar do iOS fecha o overlay em vez de sair da tela. Foco fica preso no overlay e volta ao elemento de origem ao fechar.
- **Acessibilidade e toque**: alvos de toque de pelo menos 44 px, inputs com fonte ≥ 16 px (sem zoom automático no iOS), `100dvh` e `viewport-fit=cover` com respeito à safe area, `prefers-reduced-motion` desliga animações, status de contas também é indicado por texto e ícone (não só por cor).
- **Offline**: o service worker guarda o app shell na instalação; navegação usa rede com timeout de 4 s e cai no `index.html` em cache; assets do escopo usam cache primeiro com atualização em segundo plano.
