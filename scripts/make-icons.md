# Ícones

Todos os ícones saem de `assets/folio.ico`:

| Arquivo | Uso |
| --- | --- |
| `assets/folio.res` | ícone gravado no `folio.exe` (ligado pelo `build.rs`) |
| `assets/icon-32.rgba` | bandeja e título da janela |
| `assets/icon-256.rgba` | barra de tarefas |
| `ui/app-icon-180.png`, `ui/app-icon-192.png` | iPhone / PWA |
| `docs/images/logo.png` | README |

Para trocar a logo, substitua `assets/folio.ico` (entradas PNG de 16 a 256 px) e rode:

```bash
npm install --no-save playwright-core
node scripts/make-icons.mjs
```
