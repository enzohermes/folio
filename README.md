<div align="center">

<img src="docs/images/logo.png" width="96" alt="Logo do Folio">

# Folio

**Anotações rápidas para Windows. Locais, leves e suas.**

[![Build](https://github.com/enzohermes/folio/actions/workflows/build.yml/badge.svg)](https://github.com/enzohermes/folio/actions/workflows/build.yml)
[![Versão](https://img.shields.io/github/v/release/enzohermes/folio?label=vers%C3%A3o)](https://github.com/enzohermes/folio/releases/latest)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE)

[**Baixar**](https://github.com/enzohermes/folio/releases/latest) ·
[Sincronização](docs/SINCRONIZACAO.md) ·
[IA e MCP](docs/IA.md) ·
[Contribuir](CONTRIBUTING.md)

<img src="docs/images/hero.png" alt="Folio nos temas escuro e claro">

</div>

## Por que o Folio

- **Um atalho, de qualquer lugar.** `Ctrl+Alt+N` abre o app; `Alt+Shift+N` já cria a nota.
- **Seus arquivos.** Cada nota é um `.md` em `Documentos\Folio`. Sem conta, o app não usa a rede para as notas.
- **Sua nuvem, se quiser.** A sincronização usa um projeto Supabase **seu**. Não há servidor do Folio.
- **Sua IA, se quiser.** Use a sua chave ou um modelo local. Vem desligada.

## Recursos

| | |
| --- | --- |
| **Editor** | Texto formatado sobre Markdown, tabelas, tabelas de tarefas, listas, desenho, imagens, PDF, áudio e vídeo |
| **Organização** | Pastas, favoritas, fixadas, calendário, busca, lixeira e seleção em lote |
| **Privacidade** | Notas com senha em AES-256-GCM (PBKDF2-SHA256, 210 mil iterações) |
| **Aparência** | Temas claros e escuros, cores próprias, texturas de papel e três posições para a barra de ferramentas |
| **Integrações** | OpenAI, Claude, Gemini, OpenRouter, Ollama, LM Studio e outros; servidor MCP local |

<table>
<tr>
<td width="50%"><img src="docs/images/painel.png" alt="Barra no topo e painel de seções"><br><sub>Barra no topo e painel de seções</sub></td>
<td width="50%"><img src="docs/images/inicio.png" alt="Tela inicial"><br><sub>Tela inicial</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/editor.png" alt="Tabela de tarefas no tema escuro"><br><sub>Tabela de tarefas</sub></td>
<td width="50%"><img src="docs/images/comandos.png" alt="Paleta de comandos"><br><sub>Paleta de comandos (F1)</sub></td>
</tr>
</table>

## Instalar

Requisitos: Windows 10 ou 11 (64 bits) com o [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), que já vem na maioria das instalações.

1. Abra a página de [**Releases**](https://github.com/enzohermes/folio/releases/latest).
2. Baixe `Folio-Setup-x.y.z.exe` (instalador) ou `Folio-x.y.z-portable-x64.zip` (sem instalar).
3. Execute. O instalador não pede senha de administrador.

> O executável ainda não é assinado digitalmente, então o SmartScreen pode avisar na primeira vez: **Mais informações › Executar assim mesmo**. Os hashes de cada versão estão em `SHA256SUMS.txt`.

## Atalhos

| Ação | Atalho |
| --- | --- |
| Abrir ou minimizar o Folio (global) | `Ctrl+Alt+N` |
| Criar nota de qualquer lugar (global) | `Alt+Shift+N` |
| Nova nota | `Ctrl+N` |
| Abrir nota rapidamente | `Ctrl+P` |
| Paleta de comandos | `F1` |
| Localizar na nota | `Ctrl+F` |
| Barra lateral | `Ctrl+\` |
| Painel de seções | `Ctrl+Shift+O` |
| Barra de ferramentas | `Ctrl+Shift+F` |
| Desenhar na nota | `Ctrl+Shift+D` |
| Proteger nota | `Ctrl+L` |
| Configurações | `Ctrl+,` |

Os atalhos globais podem ser trocados nas configurações.

## Tecnologia

| Camada | Escolha |
| --- | --- |
| Aplicativo | [Rust](https://www.rust-lang.org/), [tao](https://github.com/tauri-apps/tao) e [wry](https://github.com/tauri-apps/wry) sobre WebView2 |
| Interface | HTML, CSS e JavaScript puro, embutidos no executável; ícones [Lucide](https://lucide.dev/) |
| Dados | Arquivos Markdown locais |
| Sincronização | Supabase (PostgreSQL, Auth e Storage) via WinHTTP |
| Criptografia | AES-256-GCM e PBKDF2 |
| Celular (experimental) | Versão web instalável (`ui/`) e app Expo / React Native (`mobile/`) |

## Compilar

```powershell
winget install Rustlang.Rustup
git clone https://github.com/enzohermes/folio.git
cd folio
cargo test
cargo build --release
.\target\release\folio.exe
```

## Seus dados

| O quê | Onde |
| --- | --- |
| Notas e anexos | `Documentos\Folio` (pode ser alterado) |
| Configurações, sessão e chaves de IA | `%APPDATA%\Folio\config.json` |

As chaves de IA ficam em texto simples nesse arquivo: não o compartilhe. Desinstalar o Folio não apaga suas notas.

## Licença

[MIT](LICENSE)
