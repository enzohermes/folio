# Ícones

Todos os ícones saem de `assets/icon.svg`:

| Arquivo | Uso |
| --- | --- |
| `assets/vinco.ico` | instalador |
| `assets/vinco.res` | ícone gravado no `vinco.exe` (ligado pelo `build.rs`) |
| `assets/icon-32.rgba` | bandeja e título da janela |
| `assets/icon-256.rgba` | barra de tarefas |
| `ui/app-icon-180.png`, `-192.png`, `-512.png` | iPhone / PWA |
| `docs/images/logo.png` | README |

Para trocar a logo, edite `assets/icon.svg` e rode:

```bash
npm install --no-save playwright-core
node scripts/make-icons.mjs
```
