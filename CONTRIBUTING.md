# Como contribuir

Obrigado pelo interesse. Abra uma *issue* antes de mudanças grandes; correções pequenas podem ir direto como *pull request*.

## Estrutura

| Pasta | Conteúdo |
| --- | --- |
| `src/` | Aplicativo em Rust: janela, armazenamento, sincronização, criptografia, MCP |
| `ui/` | Interface em HTML, CSS e JavaScript (também o app web do iPhone) |
| `mobile/` | App Expo antigo, substituído pelo app web |
| `supabase/` | Esquema do banco usado pela sincronização |
| `assets/`, `scripts/` | Ícones e como gerá-los |
| `installer/` | Instalador (Inno Setup) |

## Antes de enviar

```powershell
cargo test
cargo build --release
```

- Não há etapa de build na interface. Para testá-la no navegador, sirva a pasta `ui/` (`npx serve ui`).
- A lógica de sincronização existe em `src/sync_plan.rs` e em `planSync` (`ui/pwa_bridge.js`): altere as duas juntas.
- Nunca inclua chaves, URLs de projetos pessoais ou notas reais em código, testes ou capturas.

## Publicar uma versão

1. Atualize `version` no `Cargo.toml`.
2. Crie e envie a tag: `git tag v0.2.1` e `git push origin v0.2.1`.
3. O workflow **Release** testa, compila e publica o instalador, o zip portátil e os hashes.

## Falhas de segurança

Não abra uma *issue* pública. Use **Security › Report a vulnerability** no GitHub.
