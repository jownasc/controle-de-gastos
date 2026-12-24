# Controle de gastos

PWA de controle financeiro pessoal em pt-BR, feito para o iPhone. Funciona offline depois da primeira visita, pode ser instalado na Tela de Início e guarda os dados **somente no aparelho** — sem cadastro, backend, nuvem ou sincronização.

## O que tem

- **Início**: total do mês, divisão entre contas mensais e gastos diários, bloco **Para pagar** com as contas mensais em aberto (marcar como paga com **Desfazer**), meta mensal opcional e últimos lançamentos.
- **Mensais**: contas fixas com status Pago/Pendente, **dia de vencimento opcional**, aviso por lançamento, **Repetir todo mês**, busca e filtros (texto sem acento/caixa, forma de pagamento e categoria), seletor de mês e duplicação de contas para outro mês (ignora duplicadas).
- **Contas fixas**: gerenciamento das recorrências mensais dentro de Mensais. Ao editar um lançamento recorrente, escolha **Este mês e os próximos** ou **Só este mês**; ao excluir, escolha **Pular só este mês** ou **Encerrar recorrência**. No gerenciador também é possível criar, editar, encerrar, reativar e excluir a regra.
- **Diários**: gastos do dia a dia agrupados por Hoje, Ontem e data, com busca e filtros.
- **Comparar**: comparação entre dois meses (A e B), ritmo e gráfico, diferença e percentual, meta e projeção, renda opcional por mês, categorias (top 5 + Outras), formas de pagamento, últimos 6 meses e exportação do resumo em **PNG 1080 × 1350** para compartilhar ou salvar.
- **Ajustes**: tema claro/escuro/sistema, meta mensal, avisos de vencimento no app, **Lançamento rápido** (protótipo em teste, com até 4 atalhos de gastos diários), backup em JSON (exportar/importar) e guia de instalação.
- **Formas de pagamento**: Pix, Débito e Crédito. Lançamentos antigos com `dinheiro`, `boleto` ou `transferencia` são migrados para **Pix**.
- Valores em centavos, sem ponto flutuante. Lembrete de backup quando o app fica dias sem exportar.

### Avisos de vencimento

Cada conta mensal com dia de vencimento pode ter um aviso:

- **1 dia antes e no dia** (D-1 e D0);
- **3 dias antes e no dia** (D-3 e D0; o destaque começa em D-3 e continua diariamente até marcar como pago);
- **Só no dia do vencimento** (D0).

O bloco **Para pagar** e as tags de vencimento aparecem no app. Também há um interruptor em **Ajustes → Avisos de vencimento**.

> **Importante:** os avisos funcionam **somente com o app aberto**. O app é 100% local e não usa notificações push, servidor nem calendário (`.ics`). Se o app estiver fechado, não há alerta no iPhone.

## Rodar localmente

Requer Node 18+ apenas para o servidor de desenvolvimento e os testes (o app em si não tem dependências nem etapa de build).

```bash
npm start          # http://localhost:4173
npm start -- --port=8080
npm test           # testes das regras, backup, plataforma e v2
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

> **Aviso:** os lançamentos, contas fixas, rendas e atalhos ficam apenas no armazenamento deste aparelho e deste navegador (IndexedDB, com fallback para localStorage). Não existe cópia na nuvem. Se você apagar os dados do site, desinstalar o app, trocar de aparelho ou usar uma janela privada, os dados se perdem.

- **Exportar**: Ajustes → Exportar backup. O arquivo JSON guarda lançamentos, recorrências, rendas por mês, atalhos e preferências (formato `schemaVersion: 2`). No iPhone, abre a folha de compartilhamento para salvar o `.json` em Arquivos, enviar para você mesmo etc. Em navegadores sem compartilhamento de arquivos, o download é feito normalmente.
- **Importar**: Ajustes → Importar backup. O arquivo é validado antes, a substituição de todos os dados atuais pede confirmação e backups da v1 (`schemaVersion: 1`) são aceitos e migrados (pagamentos antigos viram Pix, avisos ligados por padrão).
- **Imagem do mês**: no fim da aba Comparar, o resumo do mês B pode ser gerado como PNG 1080 × 1350 px, com fundo claro fixo para ficar legível em conversas e redes sociais. A prévia oferece **Compartilhar** e **Salvar imagem**.
- Faça backup com regularidade e guarde o arquivo fora do aparelho. O app lembra quando fica dias sem backup.

## Estrutura

```
.nojekyll                evita o processamento do Jekyll no GitHub Pages
index.html               shell da PWA (meta tags do iOS, viewport-fit=cover)
manifest.webmanifest     nome, ícones, display standalone
sw.js                    service worker (precache, network-first na navegação, cache-first nos assets)
css/styles.css           tokens claro/escuro, componentes, responsividade
js/app.js                rotas por hash, 5 abas, telas, formulário, overlays, recorrências, Comparar, PNG, backup
js/model.js              regras puras: validação, totais, vencimentos, recorrências, Comparar, backup v1/v2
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

- **100% local e sem framework**: HTML, CSS e módulos ES estáticos. Sem dependências de runtime, sem backend, sem Web Push e sem requisições a terceiros (fontes incluídas no projeto).
- **Navegação**: cinco abas simétricas (Início, Mensais, Diários, Comparar, Ajustes) e o botão flutuante **Lançar** à direita, acima da barra.
- **Recorrências**: criadas por “Repetir todo mês” ou em Contas fixas; os lançamentos dos meses são materializados sob demanda de forma idempotente, preservando meses pulados, edições “Só este mês” e histórico pago.
- **Busca e filtros**: a digitação atualiza apenas a lista de resultados, sem recriar o campo de busca (evita fechar o teclado no iOS).
- **Ícones e fontes**: DM Sans para interface e Fraunces para títulos e valores; ambas self-hosted para funcionar offline.
- **Overlays e botão voltar**: sheets, diálogos e onboarding empilham entradas no histórico, então o gesto/botão de voltar do iOS fecha o overlay em vez de sair da tela. Foco fica preso no overlay e volta ao elemento de origem ao fechar.
- **Acessibilidade e toque**: alvos de toque de pelo menos 44 px, inputs com fonte ≥ 16 px (sem zoom automático no iOS), `100dvh` e `viewport-fit=cover` com respeito à safe area, `prefers-reduced-motion` desliga animações, status de contas também é indicado por texto e ícone (não só por cor).
- **Offline**: o service worker guarda o app shell na instalação; navegação usa rede com timeout de 4 s e cai no `index.html` em cache; assets do escopo usam cache primeiro com atualização em segundo plano.
