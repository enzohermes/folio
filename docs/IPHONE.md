# Vinco no iPhone

No iPhone, o Vinco é um **app web instalável** (PWA): abre em tela cheia, funciona sem internet e não passa pela App Store. É a mesma interface do Windows, ajustada para o telefone.

Cada pessoa publica a sua própria cópia. São só arquivos estáticos: não há etapa de build nem servidor para manter, e as hospedagens abaixo têm plano gratuito. O endereço precisa ser **HTTPS**.

## 1. Publicar a pasta `ui/`

Escolha **uma** opção.

### Cloudflare Pages (sem linha de comando)

1. Baixe o repositório (**Code › Download ZIP**) e extraia.
2. No painel da Cloudflare: **Workers & Pages › Create › Pages › Upload assets**.
3. Arraste a pasta `ui` e confirme. O endereço fica como `https://seu-projeto.pages.dev`.

Netlify Drop (<https://app.netlify.com/drop>) funciona do mesmo jeito.

### GitHub Pages (num fork seu)

1. Faça um fork do repositório.
2. Em **Settings › Pages**, escolha **Source: GitHub Actions**.
3. Em **Actions › Publicar app web › Run workflow**.

## 2. Instalar no iPhone

1. Abra o endereço no **Safari**.
2. Toque em **Compartilhar › Adicionar à Tela de Início**.
3. Abra o Vinco pelo ícone criado.

## 3. Trazer as suas notas

1. No Windows, configure a [sincronização](SINCRONIZACAO.md) e sincronize uma vez.
2. No iPhone, toque no ícone da barra lateral, depois em **Configurações › Conta**.
3. Preencha **Seu servidor Supabase** com a mesma URL e chave e clique em **Entrar**.
4. Toque em **Sincronizar agora** e escolha as pastas que quer no telefone.

Escolher menos pastas deixa o app mais leve.

## Atualizar

Publique a pasta `ui/` de novo. Com internet, o app pega a versão nova ao abrir.

## Limites

| Limite | O que fazer |
| --- | --- |
| As notas ficam no armazenamento do Safari, com cerca de 5 MB de texto | Sincronize só as pastas que usa no telefone |
| Apagar o app da Tela de Início ou os dados do Safari apaga a cópia local | Sincronize antes |
| Anexos não são baixados de outros aparelhos | Abra-os no computador |
| Atalhos globais, corretor do Windows, IA e MCP | Só no Windows |

## Problemas comuns

| Sintoma | Solução |
| --- | --- |
| Não aparece em tela cheia | Abra pelo ícone, não pela aba do Safari |
| Não abre sem internet | Abra uma vez conectado, usando o endereço HTTPS |
| Sincronização falha | Confira a URL e a chave `anon` do seu projeto |
