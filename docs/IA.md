# IA e MCP

Tudo aqui é **opcional**, vem **desligado** e funciona no app do Windows. O Folio não inclui chaves nem intermedeia chamadas: o app fala direto com o provedor que você escolher, e o custo é cobrado na sua conta dele.

## Configurar um provedor

1. Abra **Configurações** (`Ctrl+,`), vá à seção de IA e ligue **Ativar IA e serviço MCP**.
2. Escolha o provedor:

| Tipo | Opções | O que preencher |
| --- | --- | --- |
| Na nuvem | OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, DeepSeek, Mistral, xAI e outros | Chave de API e modelo |
| No seu PC | Ollama, LM Studio, Jan, llama.cpp | Modelo (use **Detectar locais e ACP**) |
| Agente | ACP (stdio JSON-RPC) | Comando e argumentos |
| Outro | Endpoint compatível com a API da OpenAI | URL base, chave e modelo |

3. Teste a conexão.

## Usar

Com uma nota aberta, pressione `F1` e escolha:

- **IA: Resumir nota atual**
- **IA: Melhorar escrita da nota**
- **IA: Extrair lista de tarefas**

A resposta é acrescentada ao fim da nota. O texto da nota é enviado ao provedor escolhido; com um modelo local, ele não sai do seu computador.

## Servidor MCP

Permite que clientes como Claude Desktop, Cursor ou VS Code consultem suas notas.

1. Na mesma seção, ligue **Ativar servidor MCP local** (porta padrão `3847`).
2. Defina um **token de autenticação**.
3. Copie a **configuração para clientes MCP** mostrada no app e cole no seu cliente.

Ferramentas: `list_notes`, `read_note`, `search_notes`, `list_folders` e, fora do modo somente leitura, `create_note` e `update_note`.

## Segurança

- O servidor escuta apenas em `127.0.0.1` e recusa chamadas vindas de páginas da web.
- Sem token, qualquer programa no seu computador pode usá-lo. Prefira definir um e, se só precisar de consulta, ligue o **modo somente leitura**.
- As chaves de API ficam em texto simples em `%APPDATA%\Folio\config.json`.
