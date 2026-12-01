import { icon } from "./icons.js";
import { browserInvoke, resolvePwaAttachmentUrl } from "./pwa_bridge.js";

// ============================================================================
// IPC Bridge (Native WebView2 `window.ipc` on Windows, `browserInvoke` on iPhone/PWA)
// ============================================================================

const IS_NATIVE_DESKTOP = Boolean(window.ipc && typeof window.ipc.postMessage === "function");
document.documentElement.setAttribute("data-platform", IS_NATIVE_DESKTOP ? "desktop" : "pwa");

let ipcSeq = 1;
const pendingIpc = new Map();

window.__folioResolve = (msg) => {
  const entry = pendingIpc.get(msg.id);
  if (!entry) return;
  pendingIpc.delete(msg.id);
  if (msg.ok) entry.resolve(msg.data);
  else entry.reject(new Error(msg.error || "Erro desconhecido"));
};

// A day note only exists in memory until something is typed in it (see materializeDraft).
const DRAFT_PREFIX = "draft-cal-";

function invoke(cmd, payload = {}) {
  if (typeof payload.id !== "string" || !payload.id.startsWith(DRAFT_PREFIX)) {
    return rawInvoke(cmd, payload);
  }
  // Any other action on an unsaved day note saves it first, then runs with its real id.
  const note = state.activeNote;
  if (!note || note.draftId !== payload.id) {
    return Promise.reject(new Error("Digite algo na nota do dia antes."));
  }
  return materializeDraft(note).then(() => rawInvoke(cmd, { ...payload, id: note.id }));
}

function rawInvoke(cmd, payload = {}) {
  if (!IS_NATIVE_DESKTOP) {
    return browserInvoke(cmd, payload);
  }
  return new Promise((resolve, reject) => {
    const id = ipcSeq++;
    pendingIpc.set(id, { resolve, reject });
    window.ipc.postMessage(JSON.stringify({ id, cmd, payload }));
  });
}

// ============================================================================
// Built-in Curated Presets (Light + Dark Neutral Palettes)
// ============================================================================

const BUILTIN_THEMES = Object.freeze([
  {
    id: "neutral",
    name: "Neutro",
    light: { stage: "#EFEFF2", card: "#FFFFFF", subcard: "#F5F5F7", text: "#171717", accent: "#171717" },
    dark: { stage: "#0C0C0E", card: "#151518", subcard: "#1D1D21", text: "#EDEDED", accent: "#EDEDED" },
  },
  {
    id: "stone",
    name: "Papel Quente",
    light: { stage: "#EFECE6", card: "#FAF8F5", subcard: "#F3EFE8", text: "#22201D", accent: "#2B2723" },
    dark: { stage: "#121110", card: "#1B1917", subcard: "#24211E", text: "#F2EFEA", accent: "#E7E2D8" },
  },
  {
    id: "slate",
    name: "Ardósia",
    light: { stage: "#E9ECF0", card: "#F8F9FB", subcard: "#EFF2F6", text: "#161B22", accent: "#242F3E" },
    dark: { stage: "#0D1014", card: "#151920", subcard: "#1D232C", text: "#EEF2F7", accent: "#D5E0EE" },
  },
  {
    id: "sage",
    name: "Oliva Sutil",
    light: { stage: "#EAECE8", card: "#F9FAF8", subcard: "#F0F2EE", text: "#1B201C", accent: "#2B362D" },
    dark: { stage: "#0F1210", card: "#171B18", subcard: "#202621", text: "#EEF2EE", accent: "#D6E2D8" },
  },
  {
    id: "contrast",
    name: "Alto Contraste",
    light: { stage: "#E4E4E7", card: "#FFFFFF", subcard: "#F4F4F5", text: "#09090B", accent: "#09090B" },
    dark: { stage: "#060607", card: "#111113", subcard: "#1B1B1F", text: "#FAFAFA", accent: "#FFFFFF" },
  },
]);

const COLOR_ROLES = [
  { key: "stage", label: "Fundo (Palco)" },
  { key: "card", label: "Cards" },
  { key: "subcard", label: "Sub-cards" },
  { key: "border", label: "Bordas das caixas" },
  { key: "text", label: "Texto principal" },
  { key: "accent", label: "Destaque e botões" },
];

const SETTINGS_SECTIONS = [
  { id: "sec-customization", label: "Aparência", fullLabel: "Aparência" },
  { id: "sec-layout", label: "Layout", fullLabel: "Layout" },
  { id: "sec-typography", label: "Editor", fullLabel: "Editor" },
  { id: "sec-notes", label: "Notas", fullLabel: "Notas" },
  { id: "sec-hotkey", label: "Atalhos", fullLabel: "Atalhos" },
  { id: "sec-window", label: "Janela e sistema", fullLabel: "Janela e sistema" },
  { id: "sec-storage", label: "Armazenamento", fullLabel: "Armazenamento" },
  { id: "sec-account", label: "Conta", fullLabel: "Conta" },
  { id: "sec-ai-mcp", label: "IA e MCP", fullLabel: "IA e MCP" },
  { id: "sec-security", label: "Privacidade", fullLabel: "Privacidade" },
];

const TOOLBAR_LAYOUTS = Object.freeze([
  { id: "figma", name: "Dock Inferior", sub: "Barra flutuante retrátil na base" },
  { id: "photoshop", name: "Rail Lateral", sub: "Coluna vertical discreta à esquerda" },
  { id: "word", name: "Faixa Superior", sub: "Linha compacta no topo do editor" },
]);

const NOTE_COLORS = Object.freeze([
  { id: "", name: "Padrão do tema", dot: "" },
  { id: "amber", name: "Âmbar", dot: "#F59E0B", light: "#FFFBEB", dark: "#1E1910" },
  { id: "emerald", name: "Esmeralda", dot: "#10B981", light: "#ECFDF5", dark: "#101E18" },
  { id: "sky", name: "Azul Céu", dot: "#0EA5E9", light: "#F0F9FF", dark: "#101A24" },
  { id: "violet", name: "Lavanda", dot: "#8B5CF6", light: "#F5F3FF", dark: "#181424" },
  { id: "rose", name: "Rosa Suave", dot: "#F43F5E", light: "#FFF1F2", dark: "#221318" },
  { id: "coral", name: "Coral", dot: "#F97316", light: "#FFF7ED", dark: "#211610" },
  { id: "slate", name: "Ardósia", dot: "#64748B", light: "#F1F5F9", dark: "#141921" },
]);

const LS_RECENT_ICONS = "folio_recent_icons_v1";

const LUCIDE_NOTE_ICONS = Object.freeze([
  { id: "icon:file-text", name: "nota documento texto arquivo" },
  { id: "icon:rocket", name: "foguete projeto lancamento startup" },
  { id: "icon:lightbulb", name: "ideia lampada insight" },
  { id: "icon:book-open", name: "livro estudo leitura caderno" },
  { id: "icon:target", name: "alvo meta objetivo foco" },
  { id: "icon:briefcase", name: "trabalho negocio maleta carreira" },
  { id: "icon:code", name: "codigo programacao dev" },
  { id: "icon:terminal", name: "terminal console cli dev" },
  { id: "icon:cpu", name: "tecnologia chip hardware ia" },
  { id: "icon:flame", name: "fogo urgente destaque energia" },
  { id: "icon:heart", name: "coracao amor saude favorito" },
  { id: "icon:star", name: "estrela destaque importante" },
  { id: "icon:sparkles", name: "brilho magia novo destaque" },
  { id: "icon:compass", name: "bussola hub exploracao mapa" },
  { id: "icon:zap", name: "raio rapido energia acao" },
  { id: "icon:calendar", name: "calendario agenda data reuniao" },
  { id: "icon:clock", name: "relogio tempo prazo horario" },
  { id: "icon:bookmark", name: "marcador salvo referencia" },
  { id: "icon:flag", name: "bandeira marco prioridade" },
  { id: "icon:tag", name: "etiqueta categoria tag" },
  { id: "icon:hash", name: "hashtag topico canal" },
  { id: "icon:inbox", name: "caixa entrada inbox tarefas" },
  { id: "icon:folder", name: "pasta diretorio arquivo" },
  { id: "icon:home", name: "casa inicio pessoal" },
  { id: "icon:globe", name: "globo web internet viagem" },
  { id: "icon:graduation-cap", name: "estudo faculdade curso diploma" },
  { id: "icon:trophy", name: "trofeu conquista premio meta" },
  { id: "icon:coffee", name: "cafe pausa rotina" },
  { id: "icon:palette", name: "paleta arte design cores" },
  { id: "icon:pen-tool", name: "caneta desenho escrita" },
  { id: "icon:music", name: "musica som playlist" },
  { id: "icon:headphones", name: "fone audio podcast" },
  { id: "icon:camera", name: "camera foto imagem midia" },
  { id: "icon:image", name: "imagem galeria foto" },
  { id: "icon:paperclip", name: "clipe anexo arquivo" },
  { id: "icon:table", name: "tabela planilha dados" },
  { id: "icon:shield-check", name: "escudo seguranca privacidade" },
  { id: "icon:lock", name: "cadeado cofre senha privado" },
  { id: "icon:layers", name: "camadas pilha arquitetura" },
  { id: "icon:link", name: "link conexao referencia" },
]);

const ICON_PICKER_CATEGORIES = Object.freeze([
  { id: "lucide", label: "Ícones", icon: "sparkles", items: LUCIDE_NOTE_ICONS },
  { id: "recent", label: "Recentes", icon: "clock", items: [] },
  {
    id: "smileys",
    label: "Rostos",
    icon: "smile",
    items: [
      ["😀", "feliz sorriso alegre"], ["😃", "sorriso animado"], ["😄", "risada feliz"], ["😁", "dentes sorriso"],
      ["😅", "suor alivio"], ["😂", "rir gargalhada"], ["🤣", "rindo muito"], ["😊", "contente gentil"],
      ["🙂", "leve sorriso"], ["😉", "piscada"], ["😍", "apaixonado amor"], ["🥰", "carinho coracoes"],
      ["😎", "oculos legal estilo"], ["🤓", "nerd estudo oculos"], ["🧐", "analise investigar"], ["🤔", "pensando duvida"],
      ["🤨", "desconfiado"], ["😐", "neutro"], ["😴", "sono dormir cansado"], ["🤯", "mente explodindo ideia"],
      ["🥳", "festa comemorar"], ["😇", "anjo"], ["🤩", "estrelas incrivel"], ["😤", "determinado foco"],
      ["😮", "surpreso"], ["😢", "triste"], ["🙏", "obrigado gratidao"], ["👏", "aplausos parabens"],
      ["👍", "joinha positivo ok"], ["👎", "negativo"], ["👌", "perfeito ok"], ["✌️", "paz vitoria"],
      ["🤝", "acordo parceria reuniao"], ["💪", "forca treino academia"], ["✍️", "escrever nota"], ["🧠", "cerebro mente estudo"],
      ["👀", "olhos ver revisar"], ["👤", "pessoa perfil"], ["👥", "equipe grupo time"], ["🧑‍💻", "programador trabalho pc"],
      ["🧑‍🎨", "artista design"], ["🧑‍🎓", "estudante curso"], ["🧑‍🚀", "astronauta espaco"], ["🤖", "robo ia automacao"],
      ["👻", "fantasma"], ["💀", "caveira"], ["🦊", "raposa"], ["🐱", "gato"],
    ],
  },
  {
    id: "work",
    label: "Trabalho",
    icon: "briefcase",
    items: [
      ["📝", "nota escrever rascunho"], ["📌", "fixar pin alfinete"], ["📍", "local pino"], ["📎", "anexo clipe"],
      ["📄", "documento pagina"], ["📃", "arquivo folha"], ["📑", "marcadores abas"], ["📊", "grafico dados relatorio"],
      ["📈", "crescimento lucro alta"], ["📉", "queda grafico"], ["📋", "prancheta lista tarefas"], ["📅", "calendario data agenda"],
      ["📆", "agenda mensal"], ["🗓️", "planejamento calendario"], ["🗂️", "pastas organizacao"], ["📁", "pasta arquivo"],
      ["📂", "pasta aberta"], ["🗃️", "arquivo caixa"], ["📚", "livros estudo biblioteca"], ["📖", "livro aberto leitura"],
      ["📓", "caderno diario"], ["📔", "caderno capa"], ["📒", "bloco amarelo"], ["📕", "livro vermelho"],
      ["📗", "livro verde"], ["📘", "livro azul"], ["📙", "livro laranja"], ["🔖", "marcador pagina"],
      ["💼", "trabalho negocio maleta"], ["💻", "notebook computador dev"], ["🖥️", "desktop monitor"], ["⌨️", "teclado atalho"],
      ["📱", "celular telefone app"], ["🎧", "fone audio musica"], ["🎙️", "microfone gravacao audio"], ["📷", "camera foto"],
      ["🎬", "video filme"], ["🛠️", "ferramentas config ajuste"], ["⚙️", "engrenagem sistema"], ["🔧", "chave conserto"],
      ["🔬", "ciencia pesquisa lab"], ["🧪", "experimento teste"], ["💡", "ideia lampada"], ["🔎", "lupa busca pesquisa"],
      ["🔒", "cadeado senha privado"], ["🔑", "chave acesso"], ["💰", "dinheiro financas"], ["💳", "cartao pagamento"],
      ["🧾", "recibo nota fiscal"], ["📦", "pacote entrega produto"], ["✉️", "email mensagem"], ["💬", "chat conversa"],
      ["🎯", "meta foco alvo"], ["🏆", "trofeu conquista"], ["🎨", "arte paleta design"], ["✏️", "lapis editar"],
    ],
  },
  {
    id: "nature",
    label: "Natureza",
    icon: "globe",
    items: [
      ["🏠", "casa lar hub inicio"], ["🏡", "casa jardim"], ["🏢", "escritorio predio"], ["🏛️", "instituicao museu"],
      ["🚀", "foguete lancamento"], ["✈️", "aviao viagem"], ["🚗", "carro transporte"], ["🚲", "bicicleta"],
      ["🧭", "bussola direcao"], ["🗺️", "mapa viagem"], ["🌍", "mundo terra global"], ["🌎", "americas globo"],
      ["🏔️", "montanha natureza"], ["🏖️", "praia ferias"], ["🌅", "nascer sol"], ["🌆", "cidade entardecer"],
      ["🌿", "folha planta verde"], ["🌱", "broto crescimento"], ["🌳", "arvore"], ["🌵", "cacto"],
      ["🌸", "flor cerejeira"], ["🌻", "girassol"], ["🌹", "rosa"], ["🍀", "trevo sorte"],
      ["☀️", "sol dia claro"], ["🌤️", "nuvem sol"], ["🌙", "lua noite escuro"], ["⭐", "estrela"],
      ["🌟", "estrela brilho"], ["✨", "brilhos magia"], ["⚡", "raio energia rapido"], ["🔥", "fogo quente destaque"],
      ["💧", "agua gota"], ["🌊", "onda mar"], ["❄️", "neve frio"], ["🌈", "arco iris cores"],
      ["☕", "cafe trabalho manha"], ["🍵", "cha calma"], ["🍕", "pizza comida"], ["🍎", "maca saude"],
      ["🥑", "abacate dieta"], ["🍰", "bolo aniversario"], ["🎵", "nota musical"], ["🎸", "guitarra musica"],
      ["⚽", "futebol esporte"], ["🏃", "corrida treino"], ["🧘", "meditacao calma"], ["🎮", "jogo game"],
    ],
  },
  {
    id: "symbols",
    label: "Símbolos",
    icon: "hash",
    items: [
      ["✅", "check concluido ok"], ["☑️", "marcado tarefa"], ["❌", "erro cancelar x"], ["⚠️", "aviso alerta"],
      ["❗", "importante exclamacao"], ["❓", "duvida pergunta"], ["ℹ️", "informacao info"], ["🔔", "notificacao sino"],
      ["🔗", "link vinculo"], ["🏷️", "tag etiqueta"], ["💬", "comentario"], ["💭", "pensamento"],
      ["➕", "mais adicionar"], ["➖", "menos"], ["🔄", "sincronizar atualizar"], ["🔁", "repetir rotina"],
      ["▶️", "play iniciar"], ["⏸️", "pausar"], ["⏹️", "parar"], ["🔊", "som audio volume"],
      ["❤️", "coracao vermelho"], ["🧡", "coracao laranja"], ["💛", "coracao amarelo"], ["💚", "coracao verde"],
      ["💙", "coracao azul"], ["💜", "coracao roxo"], ["🖤", "coracao preto"], ["🤍", "coracao branco"],
      ["🔴", "circulo vermelho"], ["🟠", "circulo laranja"], ["🟡", "circulo amarelo"], ["🟢", "circulo verde"],
      ["🔵", "circulo azul"], ["🟣", "circulo roxo"], ["⚫", "circulo preto"], ["⚪", "circulo branco"],
      ["🟥", "quadrado vermelho"], ["🟧", "quadrado laranja"], ["🟨", "quadrado amarelo"], ["🟩", "quadrado verde"],
      ["🟦", "quadrado azul"], ["🟪", "quadrado roxo"], ["🔺", "triangulo"], ["💎", "diamante premium"],
      ["🚩", "bandeira marco"], ["🏁", "chegada final"], ["1️⃣", "um numero"], ["2️⃣", "dois numero"],
    ],
  },
]);

function renderNoteIconHtml(iconVal, size = 16) {
  const clean = (iconVal || "").trim();
  if (!clean) return "";
  if (clean.startsWith("icon:")) {
    const name = clean.slice(5).trim();
    const svg = icon(name, size);
    if (svg) return `<span class="note-lucide-icon">${svg}</span>`;
  }
  return `<span class="note-emoji-glyph">${escapeHtml(clean)}</span>`;
}

// ============================================================================
// Application State
// ============================================================================

const state = {
  config: null,
  notes: [],
  folders: [],
  stats: null,
  activeNote: null,
  justAddedNoteId: null,
  justFavoritedNoteId: null,
  expandedFolders: new Set(),
  draggedNoteId: null,
  collection: "all", // all | pinned | trash
  activeFolder: null, // null = all folders, "" = root only, "Trabalho/Q4" = exact/prefix
  onlyFavorites: false,
  selectMode: false,
  selectedIds: new Set(),
  lastClickedNoteId: null,
  search: "",
  view: "editor", // editor | settings
  showHomepage: false,
  activeSettingsSection: "sec-customization",
  settingsSearch: "",
  outlineSearch: "",
  navHistory: [],
  navCursor: -1,
  navRestoring: false,
  openTabIds: [],
  selectedTabIds: new Set(),
  colorEditScope: "both", // light | dark | both
  editorMode: "rich", // rich (Word) | live (Obsidian) | markdown (.md)
  mdPreview: false, // when editorMode === "markdown", toggles raw .md vs preview
  liveActiveLine: 0,
  vaultUnlocked: false,
  maximized: false,
  dirty: false,
  saving: false,
  saveTimer: null,
  maxWaitTimer: null,
  lastSavedAt: null,
  toastTimer: null,
  recordingTarget: null, // null | "main" | "new_note"
  activeModalCleanup: null,
  history: [],
  historyIndex: -1,
  findMatches: [],
  findCursor: -1,
  syncStatus: "idle", // idle | syncing | ok | error
  syncError: null,
  iconPickerCat: "lucide",
  iconPickerSearch: "",
  mediaViewerZoom: 1,
  mediaViewerItem: null,
  preSettingsSnapshot: null,
  drawMode: false,
  drawTool: "pen", // pen | highlighter | line | arrow | rect | ellipse | eraser
  drawColor: "auto",
  drawSize: 3.5,
  drawInkVisible: true,
  ink: { v: 1, paper: "none", strokes: [], style: {} },
  inkUndoStack: [],
  inkRedoStack: [],
  inkDraftStroke: null,
  inkPointerActive: false,
  inkEraseSnapshot: null,
  inkLastErasePt: null,
  inkNoteId: null,
  inspectorTab: "outline", // outline | calendar | files | style
  activeInlineTextColor: "",
  savedRichRange: null,
  calendarViewYear: new Date().getFullYear(),
  calendarViewMonth: new Date().getMonth(),
  calendarSelectedDate: null,
  calendarScope: "month", // month | all
  lastNonGeneralNoteId: null,
};

const locale = navigator.language || "pt-BR";
const numberFmt = new Intl.NumberFormat(locale);
const dateTimeFmt = new Intl.DateTimeFormat(locale, {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const shortDateFmt = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short" });
const timeFmt = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });

// ============================================================================
// DOM References
// ============================================================================

const $ = (id) => document.getElementById(id);

const els = {
  app: $("app"),
  titlebar: $("titlebar"),
  toolbarBreadcrumb: $("toolbar-breadcrumb"),
  toolbarCenter: $("toolbar-editor-center"),
  toolbarDocActions: $("toolbar-doc-actions"),

  btnToggleSidebar: $("btn-toggle-sidebar"),
  btnNavBack: $("btn-nav-back"),
  btnNavForward: $("btn-nav-forward"),
  btnNewNote: $("btn-new-note"),
  btnCalendarToday: $("btn-calendar-today"),
  menuGeneralNoteLabel: $("menu-general-note-label"),
  menuCalendarDateLabel: $("menu-calendar-date-label"),
  generalNoteBar: $("general-note-bar"),
  btnGnAddTheme: $("btn-gn-add-theme"),
  btnGnAddTable: $("btn-gn-add-table"),
  btnGnAddTodo: $("btn-gn-add-todo"),
  btnGnBack: $("btn-gn-back"),
  calendarNoteBar: $("calendar-note-bar"),
  calendarNoteDateLabel: $("calendar-note-date-label"),
  calendarBackupPill: $("calendar-backup-pill"),
  btnCalOpenPanel: $("btn-cal-open-panel"),
  btnCalChangeDate: $("btn-cal-change-date"),
  btnCalMoveFolder: $("btn-cal-move-folder"),
  tabInspectorCalendar: $("tab-inspector-calendar"),
  inspectorPaneCalendar: $("inspector-pane-calendar"),
  btnCalPrevMonth: $("btn-cal-prev-month"),
  btnCalNextMonth: $("btn-cal-next-month"),
  btnCalMonthLabel: $("btn-cal-month-label"),
  rightCalendarGrid: $("right-calendar-grid"),
  calSelectedDayTitle: $("cal-selected-day-title"),
  btnCalTodayJump: $("btn-cal-today-jump"),
  calSelectedDayNotes: $("cal-selected-day-notes"),
  btnCalCreateDayNote: $("btn-cal-create-day-note"),
  btnCalCreateDayLabel: $("btn-cal-create-day-label"),
  calMonthView: $("cal-month-view"),
  calAllView: $("cal-all-view"),
  cfgGeneralNoteDesc: $("cfg-general-note-desc"),
  btnCfgPickGeneral: $("btn-cfg-pick-general"),
  btnCfgClearGeneral: $("btn-cfg-clear-general"),
  cfgCalendarSaveFolder: $("cfg-calendar-save-folder"),
  btnSidebarHome: $("btn-sidebar-home"),
  sidebarBrand: $("sidebar-brand"),
  sidebarNotesPanel: $("sidebar-notes-panel"),
  sidebarSettingsPanel: $("sidebar-settings-panel"),
  btnModeRich: $("mode-rich"),
  btnModeLive: $("mode-live"),
  btnModeMarkdown: $("mode-markdown"),
  btnMdPreview: $("btn-md-preview"),
  btnFormatBar: $("btn-format-bar"),
  btnToggleOutline: $("btn-toggle-outline"),
  btnDrawMode: $("btn-draw-mode"),
  btnPageStyle: $("btn-page-style"),
  btnNoteColor: $("btn-note-color"),
  btnTextColor: $("btn-text-color"),
  textColorBar: $("text-color-bar"),
  textColorPopover: $("text-color-popover"),
  inlineTextColors: $("inline-text-colors"),
  inlineTextCustomColor: $("inline-text-custom-color"),
  inlineHighlightColors: $("inline-highlight-colors"),
  noteColorDot: $("note-color-dot"),
  noteColorMenu: $("note-color-menu"),
  noteColorSwatches: $("note-color-swatches"),
  noteCustomColor: $("note-custom-color"),
  noteIconAnchor: $("note-icon-anchor"),
  btnNoteIcon: $("btn-note-icon"),
  noteIconDisplay: $("note-icon-display"),
  iconPickerBackdrop: $("icon-picker-backdrop"),
  iconPickerSheet: $("icon-picker-sheet"),
  iconPickerSearch: $("icon-picker-search"),
  iconPickerTabs: $("icon-picker-tabs"),
  iconPickerBody: $("icon-picker-body"),
  noteIconGrid: $("note-icon-grid"),
  btnClearNoteIcon: $("btn-clear-note-icon"),
  btnCloseIconPicker: $("btn-close-icon-picker"),
  menuPickIconLabel: $("menu-pick-icon-label"),
  btnFavNote: $("btn-fav-note"),
  btnPinNote: $("btn-pin-note"),
  btnLockNote: $("btn-lock-note"),
  btnTrashNote: $("btn-trash-note"),
  btnCloseNote: $("btn-close-note"),
  btnMoreMenu: $("btn-more-menu"),
  moreMenu: $("more-menu"),
  btnNavLayout: $("btn-nav-layout"),
  btnAlwaysOnTop: $("btn-always-on-top"),
  btnSettings: $("btn-settings"),
  btnTopHome: $("btn-top-home"),
  btnTopNavLayout: $("btn-top-nav-layout"),
  btnTopAlwaysOnTop: $("btn-top-always-on-top"),
  btnTopSettings: $("btn-top-settings"),
  sidebar: $("sidebar"),
  sidebarResizer: $("sidebar-resizer"),
  btnFilterMenu: $("btn-filter-menu"),
  activeFilterLabel: $("active-filter-label"),
  activeFilterCount: $("active-filter-count"),
  sidebarFilterPopover: $("sidebar-filter-popover"),
  topTabsBar: $("top-tabs-bar"),
  topTabsScroll: $("top-tabs-scroll"),
  btnTabNew: $("btn-tab-new"),
  btnTabsBrowse: $("btn-tabs-browse"),
  winMin: $("win-min"),
  winMax: $("win-max"),
  winClose: $("win-close"),

  sidebarBodyCard: $("sidebar-body-card"),
  searchInput: $("search-input"),
  btnClearSearch: $("btn-clear-search"),
  countAll: $("count-all"),
  countPinned: $("count-pinned"),
  countTrash: $("count-trash"),
  foldersStrip: $("folders-strip"),
  foldersChips: $("folders-chips"),
  btnSelectMode: $("btn-select-mode"),
  btnNewFolder: $("btn-new-folder"),
  batchBar: $("batch-bar"),
  batchCount: $("batch-count"),
  btnBatchAll: $("btn-batch-all"),
  btnBatchCancel: $("btn-batch-cancel"),
  batchActionsNormal: $("batch-actions-normal"),
  batchActionsTrash: $("batch-actions-trash"),
  trashBanner: $("trash-banner"),
  btnEmptyTrash: $("btn-empty-trash"),
  notesList: $("notes-list"),
  sidebarHotkeyEngraved: $("sidebar-hotkey-engraved"),

  editorView: $("editor-view"),
  btnToolsHandle: $("btn-tools-handle"),
  toolsHandleIcon: $("tools-handle-icon"),
  toolsHandleLabel: $("tools-handle-label"),
  formatBarWrap: $("format-bar-wrap"),
  formatBar: $("format-bar"),
  btnQaDock: $("btn-qa-dock"),
  btnQaLayout: $("btn-qa-layout"),
  qaLayoutMenu: $("qa-layout-menu"),
  btnQaRetract: $("btn-qa-retract"),
  findBar: $("find-bar"),
  findInput: $("find-input"),
  findCount: $("find-count"),
  findPrev: $("find-prev"),
  findNext: $("find-next"),
  findClose: $("find-close"),

  noteTrashedBar: $("note-trashed-bar"),
  btnRestoreActive: $("btn-restore-active"),
  btnDeleteActive: $("btn-delete-active"),
  lockedGate: $("locked-gate"),
  unlockForm: $("unlock-form"),
  unlockPassword: $("unlock-password"),
  unlockError: $("unlock-error"),
  emptyState: $("empty-state"),
  emptyTitle: $("empty-title"),
  emptyCopy: $("empty-copy"),
  btnEmptyCreate: $("btn-empty-create"),
  homeView: $("home-view"),
  homeGreeting: $("home-greeting"),
  homeSubtitle: $("home-subtitle"),
  homeQuickSearch: $("home-quick-search"),
  homeRecentGrid: $("home-recent-grid"),
  homeRecentCount: $("home-recent-count"),
  homeFoldersGrid: $("home-folders-grid"),
  btnHomeNewFolderInline: $("btn-home-new-folder-inline"),
  btnHomeAddHotkey: $("btn-home-add-hotkey"),
  btnHomeManageHotkeys: $("btn-home-manage-hotkeys"),
  homeCustomHotkeys: $("home-custom-hotkeys"),
  btnHomeAddLink: $("btn-home-add-link"),
  btnHomeAddLinkInline: $("btn-home-add-link-inline"),
  btnHomeBlankNote: $("btn-home-blank-note"),
  homePinnedSection: $("home-pinned-section"),
  homePinnedCount: $("home-pinned-count"),
  homePinnedGrid: $("home-pinned-grid"),
  homeQuickLinks: $("home-quick-links"),
  btnAddCustomHotkey: $("btn-add-custom-hotkey"),
  customHotkeysList: $("custom-hotkeys-list"),
  editorSplit: $("editor-split"),
  drawToolsTab: $("draw-tools-tab"),
  drawToolGroup: $("draw-tool-group"),
  drawColorsGroup: $("draw-colors-group"),
  drawCustomColor: $("draw-custom-color"),
  drawSizesGroup: $("draw-sizes-group"),
  btnDrawPaper: $("btn-draw-paper"),
  drawPaperLabel: $("draw-paper-label"),
  btnDrawUndo: $("btn-draw-undo"),
  btnDrawRedo: $("btn-draw-redo"),
  btnDrawToggleVis: $("btn-draw-toggle-vis"),
  btnDrawClear: $("btn-draw-clear"),
  btnDrawDone: $("btn-draw-done"),
  editorCanvas: $("editor-canvas"),
  workspaceFooter: $("workspace-footer"),
  editorMeasure: $("editor-measure"),
  notePageCover: $("note-page-cover"),
  btnCoverStyle: $("btn-cover-style"),
  btnCoverRemove: $("btn-cover-remove"),
  notePageStage: $("note-page-stage"),
  noteInkCanvas: $("note-ink-canvas"),
  editorDropOverlay: $("editor-drop-overlay"),
  noteAttachmentsSection: $("note-attachments-section"),
  noteAttachmentsCount: $("note-attachments-count"),
  noteAttachmentsGrid: $("note-attachments-grid"),
  btnAttachmentsAdd: $("btn-attachments-add"),
  docOutlinePanel: $("doc-outline-panel"),
  tabInspectorOutline: $("tab-inspector-outline"),
  tabInspectorFiles: $("tab-inspector-files"),
  tabInspectorStyle: $("tab-inspector-style"),
  inspectorPaneOutline: $("inspector-pane-outline"),
  inspectorPaneFiles: $("inspector-pane-files"),
  inspectorPaneStyle: $("inspector-pane-style"),
  rightFileTree: $("right-file-tree"),
  treeRootCount: $("tree-root-count"),
  btnTreeNewFolder: $("btn-tree-new-folder"),
  btnTreeNewNote: $("btn-tree-new-note"),
  btnSidebarNewFolder: $("btn-sidebar-new-folder"),
  btnSidebarSortMode: $("btn-sidebar-sort-mode"),
  sidebarSortLabel: $("sidebar-sort-label"),
  btnSidebarDisplayMode: $("btn-sidebar-display-mode"),
  sidebarDisplayIcon: $("sidebar-display-icon"),
  btnSidebarHierarchy: $("btn-sidebar-hierarchy"),
  cfgSidebarHierarchy: $("cfg-sidebar-hierarchy"),
  craftPresetGrid: $("craft-preset-grid"),
  craftFontGrid: $("craft-font-grid"),
  craftPageTextColors: $("craft-page-text-colors"),
  pageTextCustomColor: $("page-text-custom-color"),
  craftInlineTextColors: $("craft-inline-text-colors"),
  craftInlineCustomColor: $("craft-inline-custom-color"),
  craftCoverGrid: $("craft-cover-grid"),
  craftSurfaceSwatches: $("craft-surface-swatches"),
  craftPaperSeg: $("craft-paper-seg"),
  craftWidthSeg: $("craft-width-seg"),
  craftScaleSeg: $("craft-scale-seg"),
  btnResetPageStyle: $("btn-reset-page-style"),
  btnCollapseOutline: $("btn-collapse-outline"),
  btnOutlineProperties: $("btn-outline-properties"),
  outlineCount: $("outline-count"),
  outlineSearchWrap: $("outline-search-wrap"),
  outlineSearch: $("outline-search"),
  outlineList: $("outline-list"),
  detailFolder: $("detail-folder"),
  detailReading: $("detail-reading"),
  detailCreated: $("detail-created"),
  detailLines: $("detail-lines"),
  btnDetailNoteIcon: $("btn-detail-note-icon"),
  btnDetailAttachMedia: $("btn-detail-attach-media"),
  btnDetailExportPdf: $("btn-detail-export-pdf"),
  mediaViewerBackdrop: $("media-viewer-backdrop"),
  mediaViewerCard: $("media-viewer-card"),
  mediaViewerBadge: $("media-viewer-badge"),
  mediaViewerTitle: $("media-viewer-title"),
  mediaViewerStage: $("media-viewer-stage"),
  btnMvZoomOut: $("btn-mv-zoom-out"),
  mvZoomLabel: $("mv-zoom-label"),
  btnMvZoomIn: $("btn-mv-zoom-in"),
  btnMvDownload: $("btn-mv-download"),
  btnMvReveal: $("btn-mv-reveal"),
  btnMvClose: $("btn-mv-close"),
  mediaFileInput: $("media-file-input"),
  detailTasksRow: $("detail-tasks-row"),
  detailTasks: $("detail-tasks"),
  detailTasksBar: $("detail-tasks-bar"),
  detailTasksFill: $("detail-tasks-fill"),
  docPathControl: $("doc-path-control"),
  noteTimestamp: $("note-timestamp"),
  noteLockPill: $("note-lock-pill"),
  editorTitleWrap: $("editor-title-wrap"),
  editorTitle: $("editor-title"),
  editorTitleFx: $("editor-title-fx"),
  richEditor: $("rich-editor"),
  liveEditor: $("live-editor"),
  editorBody: $("editor-body"),
  markdownPreview: $("markdown-preview"),
  saveStatus: $("save-status"),
  btnSyncStatus: $("btn-sync-status"),
  metricWords: $("metric-words"),
  metricChars: $("metric-chars"),

  settingsView: $("settings-view"),
  settingsScroll: $("settings-scroll"),
  settingsSearchInput: $("settings-search-input"),
  btnClearSettingsSearch: $("btn-clear-settings-search"),
  settingsSearchBanner: $("settings-search-banner"),
  settingsSearchSummary: $("settings-search-summary"),
  btnResetSettingsSearch: $("btn-reset-settings-search"),
  settingsSearchEmpty: $("settings-search-empty"),
  btnEmptySettingsSearch: $("btn-empty-settings-search"),
  cfgShowOutline: $("cfg-show-outline"),
  btnRecordHotkey: $("btn-record-hotkey"),
  hotkeyRecorderKeys: $("hotkey-recorder-keys"),
  hotkeyRecorderHint: $("hotkey-recorder-hint"),
  hotkeyStatusMsg: $("hotkey-status-msg"),
  btnResetHotkey: $("btn-reset-hotkey"),
  btnRecordNewHotkey: $("btn-record-new-hotkey"),
  newHotkeyRecorderKeys: $("new-hotkey-recorder-keys"),
  newHotkeyRecorderHint: $("new-hotkey-recorder-hint"),
  newHotkeyStatusMsg: $("new-hotkey-status-msg"),
  btnResetNewHotkey: $("btn-reset-new-hotkey"),

  cfgCreateOnHotkey: $("cfg-create-on-hotkey"),
  cfgHideEsc: $("cfg-hide-esc"),
  cfgHideBlur: $("cfg-hide-blur"),
  cfgAlwaysTop: $("cfg-always-top"),

  btnCreateTheme: $("btn-create-theme"),
  themeGallery: $("theme-gallery"),
  colorEditorGrid: $("color-editor-grid"),
  btnResetColors: $("btn-reset-colors"),
  layoutGallery: $("layout-gallery"),

  cfgFontSize: $("cfg-font-size"),
  valFontSize: $("val-font-size"),
  cfgLineHeight: $("cfg-line-height"),
  valLineHeight: $("val-line-height"),
  cfgLineWidth: $("cfg-line-width"),
  valLineWidth: $("val-line-width"),
  cfgShowTools: $("cfg-show-tools"),
  cfgReduceMotion: $("cfg-reduce-motion"),
  cfgSidebarExcerpts: $("cfg-sidebar-excerpts"),
  cfgSidebarWidth: $("cfg-sidebar-width"),
  valSidebarWidth: $("val-sidebar-width"),
  cfgOpenHomepage: $("cfg-open-homepage"),

  cfgStoragePath: $("cfg-storage-path"),
  btnPickFolder: $("btn-pick-folder"),
  btnOpenFolder: $("btn-open-folder"),
  cfgAutosave: $("cfg-autosave"),
  storageStatsSummary: $("storage-stats-summary"),
  btnExportBackup: $("btn-export-backup"),
  syncAccountTitle: $("sync-account-title"),
  syncAccountDesc: $("sync-account-desc"),
  btnSyncNow: $("btn-sync-now"),
  btnSyncLogout: $("btn-sync-logout"),
  syncAutoRow: $("sync-auto-row"),
  cfgSyncAuto: $("cfg-sync-auto"),
  vaultStatusDesc: $("vault-status-desc"),
  btnManageVault: $("btn-manage-vault"),
  btnLockNow: $("btn-lock-now"),
  cfgAutoLock: $("cfg-auto-lock"),
  cfgStartup: $("cfg-startup"),
  cfgTrayClose: $("cfg-tray-close"),
  cfgStartMin: $("cfg-start-min"),

  noteContextMenu: $("note-context-menu"),

  modalBackdrop: $("modal-backdrop"),
  modalDialog: $("modal-dialog"),
  modalTitle: $("modal-title"),
  modalClose: $("modal-close"),
  modalBody: $("modal-body"),
  modalFooter: $("modal-footer"),

  toast: $("toast"),
  toastMessage: $("toast-message"),
  toastAction: $("toast-action"),
};

// ============================================================================
// Color Math & Dynamic Theme Engine (Guarantees WCAG Contrast Automatically)
// ============================================================================

function hexToRgb(hex) {
  const clean = (hex || "#000000").replace("#", "");
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r, g, b) {
  const toH = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${toH(r)}${toH(g)}${toH(b)}`;
}

function mixHex(a, b, t) {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function hexAlpha(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getAllThemes() {
  return [...BUILTIN_THEMES, ...(state.config?.custom_themes || [])];
}

function getActiveBaseTheme() {
  const id = state.config?.active_theme_id || "neutral";
  return getAllThemes().find((t) => t.id === id) || BUILTIN_THEMES[0];
}

function getEffectivePalettes() {
  const base = getActiveBaseTheme();
  return {
    light: { ...base.light, ...(state.config?.theme_overrides_light || {}) },
    dark: { ...base.dark, ...(state.config?.theme_overrides_dark || {}) },
  };
}

function applyThemeTokensToRoot(dark) {
  const root = document.documentElement;
  const palettes = getEffectivePalettes();
  const p = dark ? palettes.dark : palettes.light;

  const isAccentLight = relativeLuminance(p.accent) > 0.42;
  const accentText = isAccentLight ? "#141416" : "#FFFFFF";
  const accentHover = mixHex(p.accent, isAccentLight ? "#000000" : "#FFFFFF", 0.14);

  const hover = mixHex(p.subcard, p.text, dark ? 0.07 : 0.045);
  const active = mixHex(p.subcard, p.text, dark ? 0.13 : 0.085);
  const inputBg = dark ? mixHex(p.stage, p.card, 0.55) : p.card;
  const textSecondary = mixHex(p.text, p.card, 0.34);
  const textTertiary = mixHex(p.text, p.card, 0.50);

  root.style.setProperty("--bg-stage", p.stage);
  root.style.setProperty("--bg-card", p.card);
  root.style.setProperty("--bg-subcard", p.subcard);
  root.style.setProperty("--bg-hover", hover);
  root.style.setProperty("--bg-active", active);
  root.style.setProperty("--bg-input", inputBg);
  root.style.setProperty("--bg-kbd", mixHex(p.subcard, p.text, 0.04));

  root.style.setProperty("--text-primary", p.text);
  root.style.setProperty("--text-secondary", textSecondary);
  root.style.setProperty("--text-tertiary", textTertiary);
  root.style.setProperty("--text-inverse", accentText);

  root.style.setProperty("--btn-primary-bg", p.accent);
  root.style.setProperty("--btn-primary-hover", accentHover);
  root.style.setProperty("--btn-primary-text", accentText);
  root.style.setProperty("--focus-ring", hexAlpha(p.accent, 0.34));

  const borderCard =
    p.border && /^#[0-9a-f]{6}$/i.test(p.border)
      ? p.border
      : mixHex(p.card, p.text, dark ? 0.11 : 0.1);
  const borderSubcard = mixHex(p.card, borderCard, 0.72);
  const borderStrong = mixHex(borderCard, p.text, dark ? 0.18 : 0.15);

  root.style.setProperty("--border-card", borderCard);
  root.style.setProperty("--border-subcard", borderSubcard);
  root.style.setProperty("--border-strong", borderStrong);

  root.style.setProperty("--engrave-text", hexAlpha(p.text, dark ? 0.22 : 0.26));
  root.style.setProperty("--engrave-bg", hexAlpha(p.text, dark ? 0.032 : 0.035));
  root.style.setProperty("--engrave-highlight", dark ? "rgba(0, 0, 0, 0.55)" : "rgba(255, 255, 255, 0.85)");

  // Opaque versions for what floats above content (menus, dialogs, the bar)
  root.style.setProperty("--solid-card", p.card);
  root.style.setProperty("--solid-subcard", p.subcard);

  const glass = getFrostTransparency();
  if (glass !== null) {
    // Layers stack (window, card, inner card), so each one lets a share through
    const card = 1 - 0.95 * glass;
    const inner = card * (1 - 0.25 * glass);
    // Glass is milkier than the solid theme: surfaces lean toward white
    const milk = dark ? 0.07 : 0.4;
    const set = (name, color, alpha) =>
      root.style.setProperty(name, hexAlpha(mixHex(color, "#FFFFFF", milk), +alpha.toFixed(3)));
    set("--bg-stage", p.stage, 1 - 0.85 * glass);
    set("--bg-card", p.card, card);
    set("--bg-subcard", p.subcard, inner);
    set("--bg-kbd", p.subcard, inner);
    set("--bg-input", inputBg, inner);
    set("--bg-hover", hover, Math.min(1, inner + 0.18));
    set("--bg-active", active, Math.min(1, inner + 0.32));
    // Text and edges lean toward the ink colour to stay legible over the desktop
    root.style.setProperty("--text-secondary", mixHex(p.text, p.card, 0.34 - 0.22 * glass));
    root.style.setProperty("--text-tertiary", mixHex(p.text, p.card, 0.5 - 0.26 * glass));
    root.style.setProperty("--border-card", hexAlpha(p.text, 0.13));
    root.style.setProperty("--border-subcard", hexAlpha(p.text, 0.08));
    root.style.setProperty("--border-strong", hexAlpha(p.text, 0.22));
  }

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) themeMeta.setAttribute("content", p.stage);
}

// ============================================================================
// Hydrate Official Lucide SVGs (100% Unified Icon Family)
// ============================================================================

function hydrateStaticIcons() {
  document.querySelectorAll("[data-icon]").forEach((el) => {
    const name = el.getAttribute("data-icon");
    const size = el.closest(".empty-icon, .locked-icon") ? 20 : 15;
    el.innerHTML = icon(name, size);
  });

  els.btnNewNote.innerHTML = icon("square-pen", 16);
  if (els.btnCalendarToday) els.btnCalendarToday.innerHTML = icon("calendar", 16);
  const btnSidebarSearchEl = $("btn-sidebar-search");
  if (btnSidebarSearchEl) btnSidebarSearchEl.innerHTML = icon("search", 16);
  els.btnNavBack.innerHTML = icon("chevron-left", 16);
  if (els.btnNavForward) els.btnNavForward.innerHTML = icon("chevron-right", 16);
  if (els.btnSidebarHome) els.btnSidebarHome.innerHTML = icon("home", 16);
  els.btnNavLayout.innerHTML = icon("layout-panel-top", 16);
  if (els.btnTabNew) els.btnTabNew.innerHTML = icon("plus", 14);
  if (els.btnMdPreview) els.btnMdPreview.innerHTML = icon("eye", 15);
  if (els.btnFormatBar) els.btnFormatBar.innerHTML = icon("type", 16);
  if (els.btnToggleOutline) els.btnToggleOutline.innerHTML = icon("panel-right-close", 16);
  syncOutlineToggle(false);
  els.btnOutlineProperties.innerHTML = icon("info", 14);
  els.btnQaDock.innerHTML = icon("pin", 15);
  els.btnQaLayout.innerHTML = icon("layers", 15);
  els.btnFavNote.innerHTML = icon("star", 15);
  els.btnTrashNote.innerHTML = icon("trash-2", 15);
  if (els.btnCloseNote) els.btnCloseNote.innerHTML = icon("log-out", 15);
  els.btnMoreMenu.innerHTML = icon("ellipsis", 16);
  els.btnAlwaysOnTop.innerHTML = icon("app-window", 16);
  els.btnSettings.innerHTML = icon("settings", 16);
  if (els.btnTopHome) els.btnTopHome.innerHTML = icon("home", 15);
  if (els.btnTopNavLayout) els.btnTopNavLayout.innerHTML = icon("layout-panel-top", 15);
  if (els.btnTopAlwaysOnTop) els.btnTopAlwaysOnTop.innerHTML = icon("app-window", 15);
  if (els.btnTopSettings) els.btnTopSettings.innerHTML = icon("settings", 15);
  els.btnClearSearch.innerHTML = icon("x", 14);
  els.btnClearSettingsSearch.innerHTML = icon("x", 14);
  if (els.btnNewFolder) els.btnNewFolder.innerHTML = icon("folder-plus", 14);
  els.btnBatchAll.innerHTML = icon("check-check", 14);
  els.btnBatchCancel.innerHTML = icon("x", 14);
  els.btnResetHotkey.innerHTML = icon("rotate-ccw", 15);
  els.btnResetNewHotkey.innerHTML = icon("rotate-ccw", 15);
  els.modalClose.innerHTML = icon("x", 16);
  if (els.btnCloseIconPicker) els.btnCloseIconPicker.innerHTML = icon("x", 15);
  if (els.btnMvZoomOut) els.btnMvZoomOut.innerHTML = icon("zoom-out", 15);
  if (els.btnMvZoomIn) els.btnMvZoomIn.innerHTML = icon("zoom-in", 15);
  if (els.btnMvDownload) els.btnMvDownload.innerHTML = icon("download", 15);
  if (els.btnMvReveal) els.btnMvReveal.innerHTML = icon("external-link", 15);
  if (els.btnMvClose) els.btnMvClose.innerHTML = icon("x", 16);

  els.winMin.innerHTML = icon("minus", 14);
  els.winMax.innerHTML = icon("square", 12);
  els.winClose.innerHTML = icon("x", 15);

  const batchIcons = {
    favorite: "star",
    pin: "pin",
    lock: "lock",
    move: "folder-input",
    trash: "trash-2",
    restore: "rotate-ccw",
    delete: "trash-2",
  };
  Object.entries(batchIcons).forEach(([act, iconName]) => {
    const btn = document.querySelector(`[data-batch="${act}"]`);
    if (btn) btn.innerHTML = icon(iconName, 14);
  });

  const fmtIcons = {
    undo: "undo-2",
    redo: "redo-2",
    h1: "heading-1",
    h2: "heading-2",
    bold: "bold",
    italic: "italic",
    strike: "strikethrough",
    "align-left": "align-left",
    "align-center": "align-center",
    "align-right": "align-right",
    "align-justify": "align-justify",
    list: "list",
    ol: "list-ordered",
    checklist: "square-check",
    quote: "quote",
    code: "code",
    codeblock: "square-code",
    table: "table",
    drawing: "pen-tool",
    image: "image",
    video: "video",
    attachment: "paperclip",
    audio: "file-audio",
    hr: "minus",
    find: "search",
  };
  Object.entries(fmtIcons).forEach(([fmt, iconName]) => {
    const btn = document.querySelector(`[data-fmt="${fmt}"]`);
    if (btn) btn.innerHTML = icon(iconName, 17);
  });

  // Sub-bar trigger icons & carets inside the Quick Actions Bar
  const subBarIcons = {
    headings: "heading-1",
    align: "align-left",
    lists: "list",
    insert: "plus",
    "tbl-more": "ellipsis",
    overflow: "ellipsis",
  };
  Object.entries(subBarIcons).forEach(([id, iconName]) => {
    const slot = document.querySelector(`[data-sub-icon="${id}"]`);
    if (slot) slot.innerHTML = icon(iconName, 17);
  });
  // Table toolbar: item icons
  document.querySelectorAll("[data-tbl-ico]").forEach((el) => {
    el.className = "qa-tbl-ico";
    el.innerHTML = icon(el.getAttribute("data-tbl-ico"), 15);
  });
  // Table toolbar: the Google-style color box for cell fill and text
  document.querySelectorAll("[data-ft-color-slot]").forEach((slot) => {
    slot.replaceChildren(buildCellColorPanel());
  });
  document.querySelectorAll(".qa-sub-caret").forEach((el) => {
    el.innerHTML = icon("chevron-right", 11);
  });

  els.findPrev.innerHTML = icon("chevron-left", 14);
  els.findNext.innerHTML = icon("chevron-right", 14);
  els.findClose.innerHTML = icon("x", 14);

  // Dedicated Drawing Tools Tab icons
  if (els.btnDrawMode) els.btnDrawMode.innerHTML = icon("pen-tool", 15);
  if (els.btnPageStyle) els.btnPageStyle.innerHTML = icon("paintbrush", 15);
  const drawToolIcons = {
    pen: "pencil",
    highlighter: "highlighter",
    line: "minus",
    arrow: "arrow-up-right",
    rect: "square",
    ellipse: "circle",
    eraser: "eraser",
  };
  Object.entries(drawToolIcons).forEach(([tool, iconName]) => {
    const btn = document.querySelector(`[data-draw-tool="${tool}"]`);
    if (btn) btn.innerHTML = icon(iconName, 15);
  });
  if (els.btnDrawUndo) els.btnDrawUndo.innerHTML = icon("undo-2", 14);
  if (els.btnDrawRedo) els.btnDrawRedo.innerHTML = icon("redo-2", 14);
  if (els.btnDrawToggleVis) els.btnDrawToggleVis.innerHTML = icon("eye", 14);
  if (els.btnDrawClear) els.btnDrawClear.innerHTML = icon("trash-2", 14);
}

// ============================================================================
// Helpers
// ============================================================================

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderKbdGroup(container, shortcutStr) {
  container.innerHTML = "";
  (shortcutStr || "")
    .split("+")
    .filter(Boolean)
    .forEach((p) => {
      const k = document.createElement("kbd");
      k.textContent = p;
      k.setAttribute("translate", "no");
      container.appendChild(k);
    });
}

function renderEngravedHotkey(shortcutStr) {
  const el = els.sidebarHotkeyEngraved;
  if (!el) return;
  const formatted = (shortcutStr || "")
    .split("+")
    .filter(Boolean)
    .join(" + ");
  el.textContent = formatted;
}

function formatRelativeDate(isoStr) {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  return sameDay ? timeFmt.format(d) : shortDateFmt.format(d);
}

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${numberFmt.format(bytes || 0)}\u00A0B`;
  if (bytes < 1024 * 1024) {
    return `${numberFmt.format(Math.max(1, Math.round(bytes / 1024)))}\u00A0KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")}\u00A0MB`;
}

function showToast(message, actionLabel = null, onAction = null) {
  clearTimeout(state.toastTimer);
  els.toastMessage.textContent = message;
  if (actionLabel && onAction) {
    els.toastAction.textContent = actionLabel;
    els.toastAction.hidden = false;
    els.toastAction.onclick = () => {
      hideToast();
      onAction();
    };
  } else {
    els.toastAction.hidden = true;
    els.toastAction.onclick = null;
  }
  els.toast.hidden = false;
  state.toastTimer = setTimeout(hideToast, actionLabel ? 5500 : 2800);
}

function hideToast() {
  clearTimeout(state.toastTimer);
  els.toast.hidden = true;
}

function autoResizeTextarea() {
  const ta = els.editorBody;
  if (!ta) return;
  ta.style.height = "auto";
  ta.style.height = `${Math.max(320, ta.scrollHeight)}px`;
}

function updateWordMetrics(text) {
  const trimmed = (text || "").trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const chars = (text || "").length;
  els.metricWords.textContent = `${numberFmt.format(words)} ${words === 1 ? "palavra" : "palavras"}`;
  els.metricChars.textContent = `${numberFmt.format(chars)} ${chars === 1 ? "caractere" : "caracteres"}`;
}

function renderSaveStatusLabel() {
  if (!state.activeNote) {
    els.saveStatus.textContent = "Pronto";
    return;
  }
  if (state.activeNote.locked && !state.activeNote.unlocked) {
    els.saveStatus.textContent = "Nota criptografada localmente";
    return;
  }
  if (state.activeNote.isDraft && !state.saving && !state.dirty) {
    els.saveStatus.textContent = "Ainda não salva";
    return;
  }
  if (state.saving) {
    els.saveStatus.textContent = "Salvando localmente…";
    return;
  }
  if (state.dirty) {
    els.saveStatus.textContent = "Alterações pendentes…";
    return;
  }
  if (state.lastSavedAt) {
    els.saveStatus.textContent = `Salvo localmente · ${timeFmt.format(state.lastSavedAt)}`;
  } else {
    els.saveStatus.textContent = "Salvo localmente";
  }
}

// ============================================================================
// Undo / Redo History
// ============================================================================

function resetHistory(content) {
  state.history = [content];
  state.historyIndex = 0;
}

function pushHistory(content) {
  if (state.history[state.historyIndex] === content) return;
  state.history = state.history.slice(0, state.historyIndex + 1);
  state.history.push(content);
  if (state.history.length > 80) state.history.shift();
  state.historyIndex = state.history.length - 1;
}

function applyHistoryStep(delta) {
  if (!canEditActiveNote()) return;
  const nextIdx = state.historyIndex + delta;
  if (nextIdx < 0 || nextIdx >= state.history.length) return;
  state.historyIndex = nextIdx;
  const val = state.history[nextIdx];
  els.editorBody.value = val;
  state.activeNote.content = val;
  activeEditableTable = null;
  activeEditableCell = null;
  selectedTableCells.clear();
  wholeTableSelected = false;
  selectedTableBorder = null;
  activeEditableMedia = null;
  if (state.editorMode === "rich") {
    suppressRichRender = false;
    renderRichEditorFromMarkdown(val);
    if (typeof syncContextualToolbarMode === "function") syncContextualToolbarMode();
    els.richEditor?.focus();
  } else if (state.editorMode === "live") {
    renderLiveEditor(val);
  } else {
    autoResizeTextarea();
    els.editorBody.focus();
  }
  if (state.mdPreview) renderMarkdownPreview(val);
  updateWordMetrics(val);
  renderDocumentOutline();
  scheduleSave();
}

// ============================================================================
// Apply Visual Preferences, Custom Themes & Typography
// ============================================================================

function fontVarFromChoice(choice) {
  switch (choice) {
    case "serif": return "var(--font-serif)";
    case "mono": return "var(--font-mono)";
    case "humanist": return "var(--font-humanist)";
    default: return "var(--font-sans)";
  }
}

function applyConfigToDOM() {
  const cfg = state.config;
  if (!cfg) return;

  const root = document.documentElement;
  root.setAttribute("data-theme", cfg.resolved_dark ? "dark" : "light");
  root.setAttribute("data-reduce-motion", cfg.reduce_motion ? "true" : "false");
  root.setAttribute("data-show-code-lang", cfg.show_code_language === false ? "false" : "true");

  const cbShowCodeLang = $("cfg-show-code-language");
  if (cbShowCodeLang) cbShowCodeLang.checked = cfg.show_code_language !== false;
  const activeKeymap = cfg.vim_mode ? "vim" : "vscode";
  document.querySelectorAll("[data-nav-keymap]").forEach((btn) => {
    const active = btn.getAttribute("data-nav-keymap") === activeKeymap;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });
  if (typeof syncAiMcpSettingsUI === "function") syncAiMcpSettingsUI();
  if (typeof syncVimStatusUI === "function") syncVimStatusUI();

  applyThemeTokensToRoot(cfg.resolved_dark);
  if (typeof applyPageStyleToDOM === "function") applyPageStyleToDOM();
  if (typeof paintCraftStylePreviews === "function") paintCraftStylePreviews();
  if (typeof renderInkCanvas === "function") requestAnimationFrame(() => renderInkCanvas());

  root.style.setProperty("--editor-font", fontVarFromChoice(cfg.editor_font));
  root.style.setProperty("--editor-font-size", `${cfg.font_size}px`);
  root.style.setProperty("--ui-font-size", `${cfg.ui_scale || 14}px`);
  root.style.setProperty("--editor-line-height", String(cfg.line_height || 1.7));
  root.style.setProperty("--editor-measure", `${cfg.line_width_ch}ch`);

  const widthMode = cfg.editor_width_mode || "wide";
  els.editorView.setAttribute("data-width-mode", widthMode);

  const navLayout = cfg.nav_layout || "sidebar";
  const effectiveTopMode = state.view === "settings" ? "sidebar" : navLayout;
  els.app.setAttribute("data-nav-layout", navLayout);
  if (els.titlebar) {
    els.titlebar.setAttribute("data-nav-mode", effectiveTopMode);
  }
  els.topTabsBar.hidden = effectiveTopMode !== "tabs";
  els.btnNavLayout.setAttribute("aria-pressed", String(navLayout === "tabs"));
  const navLayoutTitle =
    navLayout === "tabs"
      ? "Navegação em abas — clique para usar barra lateral"
      : "Navegação lateral — clique para usar abas no topo";
  els.btnNavLayout.title = navLayoutTitle;
  if (els.btnTopNavLayout) {
    els.btnTopNavLayout.setAttribute("aria-pressed", String(navLayout === "tabs"));
    els.btnTopNavLayout.title = navLayoutTitle;
  }

  const sidebarW = Math.max(200, Math.min(380, Number(cfg.sidebar_width || 256)));
  root.style.setProperty("--sidebar-w", `${sidebarW}px`);
  if (els.cfgSidebarWidth) {
    els.cfgSidebarWidth.value = String(sidebarW);
    if (els.valSidebarWidth) els.valSidebarWidth.textContent = `${sidebarW}\u00A0px`;
  }

  const listStyle = cfg.note_list_style === "dividers" ? "dividers" : "cards";
  const displayMode = cfg.sidebar_display_mode === "compact" ? "compact" : "card";
  const sortMode = cfg.note_sort_mode === "date" ? "date" : "recent";
  const hierarchy = cfg.sidebar_hierarchy !== false;

  if (els.notesList) {
    els.notesList.setAttribute("data-list-style", listStyle);
    els.notesList.setAttribute("data-display-mode", displayMode);
    els.notesList.setAttribute("data-sort-mode", sortMode);
    els.notesList.setAttribute(
      "data-show-excerpts",
      cfg.show_sidebar_excerpts === false ? "false" : "true"
    );
  }
  document.querySelectorAll("[data-list-style]").forEach((btn) => {
    const active = btn.getAttribute("data-list-style") === listStyle;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });
  document.querySelectorAll("[data-sort-mode]").forEach((btn) => {
    const active = btn.getAttribute("data-sort-mode") === sortMode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });
  document.querySelectorAll("[data-display-mode]").forEach((btn) => {
    const active = btn.getAttribute("data-display-mode") === displayMode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });
  if (els.cfgSidebarHierarchy) {
    els.cfgSidebarHierarchy.checked = hierarchy;
  }
  if (els.sidebarSortLabel) {
    els.sidebarSortLabel.textContent = sortMode === "date" ? "Data" : "Recentes";
  }
  if (els.btnSidebarSortMode) {
    els.btnSidebarSortMode.classList.toggle("is-active", sortMode === "date");
  }
  if (els.sidebarDisplayIcon) {
    els.sidebarDisplayIcon.innerHTML = icon(displayMode === "compact" ? "list" : "layout-grid", 14);
  }
  if (els.btnSidebarDisplayMode) {
    els.btnSidebarDisplayMode.classList.toggle("is-active", displayMode === "compact");
    els.btnSidebarDisplayMode.title =
      displayMode === "compact"
        ? "Exibição: Compacto (lista) — clique para Normal"
        : "Exibição: Normal (quadrados) — clique para Compacto";
  }
  if (els.btnSidebarHierarchy) {
    els.btnSidebarHierarchy.classList.toggle("is-active", hierarchy);
    els.btnSidebarHierarchy.setAttribute("aria-pressed", String(hierarchy));
  }

  const pinnedLayout = cfg.pinned_layout === "list" ? "list" : "grid";
  document.querySelectorAll("[data-pinned-layout]").forEach((btn) => {
    const active = btn.getAttribute("data-pinned-layout") === pinnedLayout;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  if (els.cfgSidebarExcerpts) {
    els.cfgSidebarExcerpts.checked = cfg.show_sidebar_excerpts !== false;
  }
  if (els.cfgOpenHomepage) {
    els.cfgOpenHomepage.checked = Boolean(cfg.open_homepage_on_new);
  }
  applySidebarIconPrefs();
  syncGeneralNoteSettingsUI();
  syncCalendarFolderSelects();
  applySystemTextureToDOM();

  // Sidebar collapse state
  els.app.classList.toggle("sidebar-collapsed", !cfg.sidebar_open);
  els.btnToggleSidebar.setAttribute("aria-expanded", String(cfg.sidebar_open));
  els.btnToggleSidebar.innerHTML = icon(
    cfg.sidebar_open ? "panel-left-close" : "panel-left-open",
    16
  );

  els.btnAlwaysOnTop.setAttribute("aria-pressed", String(cfg.always_on_top));
  if (els.btnTopAlwaysOnTop) {
    els.btnTopAlwaysOnTop.setAttribute("aria-pressed", String(cfg.always_on_top));
  }
  syncQuickActionsUI();
  syncOutlinePanelVisibility();
  renderTopTabs();

  // Typewriter-stamped sidebar hotkey (passive, reflects current configured shortcut)
  renderEngravedHotkey(cfg.hotkey);

  if (state.recordingTarget !== "main") {
    renderKbdGroup(els.hotkeyRecorderKeys, cfg.hotkey);
    els.hotkeyRecorderHint.textContent = "Alterar";
  }

  if (cfg.hotkey_error) {
    els.hotkeyStatusMsg.textContent = cfg.hotkey_error;
    els.hotkeyStatusMsg.className = "hotkey-feedback is-error";
  } else if (cfg.hotkey_active) {
    els.hotkeyStatusMsg.textContent = `Ativo no sistema como ${cfg.hotkey}`;
    els.hotkeyStatusMsg.className = "hotkey-feedback is-ok";
  } else {
    els.hotkeyStatusMsg.textContent = "Atalho global não registrado";
    els.hotkeyStatusMsg.className = "hotkey-feedback is-error";
  }

  const newHk = cfg.new_note_hotkey || "Alt+Shift+N";
  if (state.recordingTarget !== "new_note") {
    renderKbdGroup(els.newHotkeyRecorderKeys, newHk);
    els.newHotkeyRecorderHint.textContent = "Alterar";
  }

  if (cfg.new_note_hotkey_error) {
    els.newHotkeyStatusMsg.textContent = cfg.new_note_hotkey_error;
    els.newHotkeyStatusMsg.className = "hotkey-feedback is-error";
  } else if (cfg.new_note_hotkey_active) {
    els.newHotkeyStatusMsg.textContent = `Ativo no sistema como ${newHk}`;
    els.newHotkeyStatusMsg.className = "hotkey-feedback is-ok";
  } else {
    els.newHotkeyStatusMsg.textContent = "Atalho de nova nota não registrado";
    els.newHotkeyStatusMsg.className = "hotkey-feedback is-error";
  }

  // Sync Settings form values
  els.cfgCreateOnHotkey.checked = cfg.create_note_on_hotkey;
  els.cfgHideEsc.checked = cfg.hide_on_escape;
  els.cfgHideBlur.checked = cfg.hide_on_blur;
  els.cfgAlwaysTop.checked = cfg.always_on_top;
  els.cfgShowOutline.checked = Boolean(cfg.show_outline_panel);

  els.cfgFontSize.value = String(cfg.font_size);
  els.valFontSize.textContent = `${cfg.font_size}\u00A0px`;
  const lh = Number(cfg.line_height || 1.7);
  els.cfgLineHeight.value = lh.toFixed(2);
  els.valLineHeight.textContent = lh.toFixed(2).replace(".", ",");
  els.cfgLineWidth.value = String(cfg.line_width_ch);
  els.valLineWidth.textContent = `${cfg.line_width_ch}\u00A0ch`;
  els.cfgShowTools.checked = cfg.show_format_bar;
  els.cfgReduceMotion.checked = cfg.reduce_motion;

  els.cfgStoragePath.textContent = cfg.storage_dir;
  els.cfgStoragePath.title = cfg.storage_dir;
  els.cfgAutosave.value = String(cfg.autosave_ms);
  syncAllCustomSelects();
  els.cfgAutoLock.checked = cfg.auto_lock_on_hide;
  els.cfgStartup.checked = cfg.launch_at_startup;
  els.cfgTrayClose.checked = cfg.minimize_to_tray_on_close;
  els.cfgStartMin.checked = cfg.start_minimized;

  document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
    const active = btn.getAttribute("data-theme-choice") === cfg.theme;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  document.querySelectorAll("[data-nav-layout]").forEach((btn) => {
    const active = btn.getAttribute("data-nav-layout") === navLayout;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  document.querySelectorAll("[data-width-mode]").forEach((btn) => {
    const active = btn.getAttribute("data-width-mode") === widthMode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  const defEdMode = cfg.default_editor_mode || "rich";
  document.querySelectorAll("[data-default-editor-mode]").forEach((btn) => {
    const active = btn.getAttribute("data-default-editor-mode") === defEdMode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  document.querySelectorAll("[data-font-choice]").forEach((btn) => {
    const active = btn.getAttribute("data-font-choice") === cfg.editor_font;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  document.querySelectorAll("[data-uiscale-choice]").forEach((btn) => {
    const active = Number(btn.getAttribute("data-uiscale-choice")) === Number(cfg.ui_scale || 14);
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  const summonBehavior = cfg.summon_behavior || "hub";
  document.querySelectorAll("[data-summon-behavior]").forEach((btn) => {
    const active = btn.getAttribute("data-summon-behavior") === summonBehavior;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  if (cfg.has_vault_password) {
    els.btnManageVault.textContent = "Gerenciar senha…";
    els.vaultStatusDesc.textContent =
      "Senha do cofre ativa. Notas protegidas são gravadas com criptografia local AES-256-GCM.";
    els.btnLockNow.hidden = !state.vaultUnlocked;
  } else {
    els.btnManageVault.textContent = "Configurar senha…";
    els.vaultStatusDesc.textContent =
      "Nenhuma senha configurada. Defina uma senha local para criptografar notas sensíveis em disco.";
    els.btnLockNow.hidden = true;
  }

  renderThemeGallery();
  renderColorEditor();
  renderLayoutGallery();
  renderStorageStats();
  renderSyncStatusUI();
  renderCustomHotkeys();
  applyActiveNoteColorTheme();
  renderNoteColorSwatches();
}

function getNoteColorMeta(colorStr) {
  const c = (colorStr || "").trim();
  if (!c) return null;
  const preset = NOTE_COLORS.find((p) => p.id === c);
  if (preset && preset.id) return preset;
  if (/^#[0-9A-Fa-f]{6}$/.test(c)) {
    return {
      id: c.toUpperCase(),
      name: c.toUpperCase(),
      dot: c.toUpperCase(),
      light: null,
      dark: null,
      isCustom: true,
    };
  }
  return null;
}

function applyActiveNoteColorTheme() {
  // Removed note-level color filter tint per user request — paper & backdrop customization
  // lives in Estilo da página and Settings › Personalização.
  if (!els.editorView) return;
  els.editorView.removeAttribute("data-note-tinted");
  els.editorView.style.removeProperty("--note-card-bg");
  els.editorView.style.removeProperty("--note-subcard-bg");
  els.editorView.style.removeProperty("--note-border-color");
}

function renderNoteColorSwatches() {
  if (!els.noteColorSwatches) return;
  const current = (state.activeNote?.color || "").trim();
  const dark = Boolean(state.config?.resolved_dark);
  const palettes = getEffectivePalettes();
  const base = dark ? palettes.dark : palettes.light;

  els.noteColorSwatches.innerHTML = "";
  NOTE_COLORS.forEach((item) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const active = item.id === current;
    btn.className = `note-color-swatch${active ? " is-active" : ""}`;
    btn.title = item.name;
    btn.setAttribute("aria-label", `Cor: ${item.name}`);
    btn.style.backgroundColor = item.dot || base.card;
    if (active) {
      btn.innerHTML = icon("check", 13);
      btn.style.color = item.dot ? "#FFFFFF" : base.text;
    }
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      setNoteColor(item.id);
      closeNoteColorMenu();
      closeMoreMenu();
    });
    els.noteColorSwatches.appendChild(btn);
  });

  if (els.noteCustomColor && /^#[0-9A-Fa-f]{6}$/.test(current)) {
    els.noteCustomColor.value = current;
  }
}

function closeNoteColorMenu() {
  if (!els.noteColorMenu) return;
  els.noteColorMenu.hidden = true;
  els.btnNoteColor?.setAttribute("aria-expanded", "false");
}

function toggleNoteColorMenu() {
  if (!els.noteColorMenu) return;
  closeMoreMenu();
  closeNoteContextMenu();
  const nextOpen = els.noteColorMenu.hidden;
  if (nextOpen) renderNoteColorSwatches();
  els.noteColorMenu.hidden = !nextOpen;
  els.btnNoteColor?.setAttribute("aria-expanded", String(nextOpen));
}

async function setNoteColor(color) {
  if (!state.activeNote || state.activeNote.trashed) return;
  await flushSave();
  try {
    const res = await invoke("set_note_color", {
      id: state.activeNote.id,
      color: color || "",
    });
    state.activeNote.color = res.meta?.color ?? (color || "");
    if (res.notes) state.notes = res.notes;
    if (res.stats) state.stats = res.stats;
    applyActiveNoteColorTheme();
    renderNoteColorSwatches();
    renderNotesList();
    renderHomepage();
    renderTopTabs();
  } catch (err) {
    showToast(err.message);
  }
}

function loadRecentIcons() {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_RECENT_ICONS) || "null");
    if (Array.isArray(arr) && arr.length > 0) return arr.slice(0, 24);
  } catch {}
  return [
    "icon:file-text", "icon:rocket", "icon:lightbulb", "icon:target",
    "icon:book-open", "icon:briefcase", "icon:flame", "icon:star",
    "icon:compass", "icon:zap", "icon:calendar", "icon:bookmark",
    "icon:home", "icon:table", "icon:palette", "icon:code",
  ];
}

function recordRecentIcon(iconVal) {
  if (!iconVal) return;
  const cur = loadRecentIcons().filter((x) => x !== iconVal);
  cur.unshift(iconVal);
  try {
    localStorage.setItem(LS_RECENT_ICONS, JSON.stringify(cur.slice(0, 24)));
  } catch {}
}

function syncActiveNoteIconDisplay() {
  const current = (state.activeNote?.icon || "").trim();
  const hasIcon = Boolean(current);
  if (els.noteIconAnchor) {
    els.noteIconAnchor.hidden = !hasIcon || Boolean(state.activeNote?.trashed);
  }
  if (els.noteIconDisplay) {
    els.noteIconDisplay.innerHTML = hasIcon ? renderNoteIconHtml(current, 18) : "";
  }
  if (els.menuPickIconLabel) {
    els.menuPickIconLabel.textContent = hasIcon
      ? "Alterar ícone / emoji"
      : "Adicionar ícone / emoji";
  }
  if (els.btnClearNoteIcon) {
    els.btnClearNoteIcon.hidden = !hasIcon;
  }
}

function renderIconPickerTabs() {
  if (!els.iconPickerTabs) return;
  els.iconPickerTabs.innerHTML = "";
  ICON_PICKER_CATEGORIES.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.role = "tab";
    const active = state.iconPickerCat === cat.id && !state.iconPickerSearch.trim();
    btn.className = `icon-picker-tab${active ? " is-active" : ""}`;
    btn.setAttribute("aria-selected", String(active));
    btn.innerHTML = `${icon(cat.icon, 14)}<span>${escapeHtml(cat.label)}</span>`;
    btn.addEventListener("click", () => {
      state.iconPickerCat = cat.id;
      state.iconPickerSearch = "";
      if (els.iconPickerSearch) els.iconPickerSearch.value = "";
      renderIconPickerTabs();
      renderNoteIconGrid();
      if (els.iconPickerBody) els.iconPickerBody.scrollTop = 0;
    });
    els.iconPickerTabs.appendChild(btn);
  });
}

function renderNoteIconGrid() {
  syncActiveNoteIconDisplay();
  if (!els.noteIconGrid) return;
  const current = (state.activeNote?.icon || "").trim();
  const query = normalizeSearchText(state.iconPickerSearch || "");
  els.noteIconGrid.innerHTML = "";

  let entries = [];
  if (query) {
    LUCIDE_NOTE_ICONS.forEach((it) => {
      if (normalizeSearchText(`${it.id} ${it.name}`).includes(query)) {
        entries.push({ value: it.id, label: it.name });
      }
    });
    ICON_PICKER_CATEGORIES.forEach((cat) => {
      if (cat.id === "recent" || cat.id === "lucide") return;
      cat.items.forEach(([em, tags]) => {
        if (normalizeSearchText(`${em} ${tags}`).includes(query)) {
          entries.push({ value: em, label: tags });
        }
      });
    });
  } else if (state.iconPickerCat === "recent") {
    entries = loadRecentIcons().map((v) => ({ value: v, label: v }));
  } else if (state.iconPickerCat === "lucide") {
    entries = LUCIDE_NOTE_ICONS.map((it) => ({ value: it.id, label: it.name }));
  } else {
    const cat = ICON_PICKER_CATEGORIES.find((c) => c.id === state.iconPickerCat);
    if (cat) {
      entries = cat.items.map(([em, tags]) => ({ value: em, label: tags }));
    }
  }

  if (entries.length === 0) {
    const empty = document.createElement("div");
    empty.className = "icon-picker-empty";
    empty.textContent = `Nenhum emoji ou ícone encontrado para “${state.iconPickerSearch.trim()}”.`;
    els.noteIconGrid.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  entries.forEach(({ value, label }) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const active = value === current;
    btn.className = `icon-picker-cell${active ? " is-active" : ""}`;
    btn.title = value.startsWith("icon:") ? label.split(" ")[0] : label.split(" ")[0];
    btn.setAttribute("aria-label", `Escolher ${label}`);
    btn.innerHTML = renderNoteIconHtml(value, 18);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      setNoteIcon(value);
      closeIconPicker();
    });
    frag.appendChild(btn);
  });
  els.noteIconGrid.appendChild(frag);
}

function closeIconPicker() {
  if (!els.iconPickerBackdrop) return;
  els.iconPickerBackdrop.hidden = true;
  els.btnNoteIcon?.setAttribute("aria-expanded", "false");
}

function openIconPicker() {
  if (!els.iconPickerBackdrop || !state.activeNote || state.activeNote.trashed) return;
  closeMoreMenu();
  closeNoteColorMenu();
  closeNoteContextMenu();
  state.iconPickerSearch = "";
  if (els.iconPickerSearch) els.iconPickerSearch.value = "";
  renderIconPickerTabs();
  renderNoteIconGrid();
  els.iconPickerBackdrop.hidden = false;
  els.btnNoteIcon?.setAttribute("aria-expanded", "true");
  requestAnimationFrame(() => els.iconPickerSearch?.focus());
}

async function setNoteIcon(iconValue) {
  if (!state.activeNote || state.activeNote.trashed) return;
  await flushSave();
  try {
    const res = await invoke("set_note_icon", {
      id: state.activeNote.id,
      icon: iconValue || "",
    });
    const savedIcon = res.meta?.icon ?? (iconValue || "");
    state.activeNote.icon = savedIcon;
    if (savedIcon) recordRecentIcon(savedIcon);
    if (res.notes) state.notes = res.notes;
    if (res.stats) state.stats = res.stats;
    syncActiveNoteIconDisplay();
    renderNotesList();
    renderHomepage();
    renderTopTabs();
  } catch (err) {
    showToast(err.message);
  }
}

// ============================================================================
// Custom Hotkeys Engine (In-App + Windows Global Rules)
// ============================================================================

const CUSTOM_HOTKEY_ACTIONS = Object.freeze([
  { id: "hub", label: "Abrir Hub inicial", needsTarget: false },
  { id: "new_note", label: "Criar nova nota", needsTarget: false },
  { id: "last_note", label: "Retomar última nota", needsTarget: false },
  { id: "pinned_slot", label: "Abrir nota fixada (slot 1 a 6)", needsTarget: true },
  { id: "note", label: "Abrir uma nota específica", needsTarget: true },
  { id: "folder", label: "Abrir uma pasta específica", needsTarget: true },
  { id: "search", label: "Buscar notas", needsTarget: false },
  { id: "settings", label: "Abrir Configurações", needsTarget: false },
]);

function describeCustomHotkeyRule(rule) {
  const act = CUSTOM_HOTKEY_ACTIONS.find((a) => a.id === rule.action);
  const scope = rule.global ? "Global no Windows" : "Dentro do Vinco";
  if (rule.action === "pinned_slot") {
    return `Nota fixada #${rule.target || "1"} · ${scope}`;
  }
  if (rule.action === "note") {
    const match = state.notes.find((n) => n.id === rule.target || n.title === rule.target);
    return `Nota: ${match ? match.title : rule.target || "—"} · ${scope}`;
  }
  if (rule.action === "folder") {
    return `Pasta: ${rule.target || "Raiz"} · ${scope}`;
  }
  return `${act ? act.label : rule.action} · ${scope}`;
}

function renderCustomHotkeys() {
  const rules = state.config?.custom_hotkeys || [];

  if (els.customHotkeysList) {
    els.customHotkeysList.innerHTML = "";
    if (rules.length === 0) {
      const empty = document.createElement("div");
      empty.className = "sidebar-empty";
      empty.style.padding = "16px";
      empty.textContent =
        "Nenhum atalho personalizado ainda. Clique em “Novo atalho personalizado” para abrir o Hub, uma nota/aba fixada ou uma pasta com uma tecla.";
      els.customHotkeysList.appendChild(empty);
    } else {
      rules.forEach((rule) => {
        const card = document.createElement("div");
        card.className = "custom-hotkey-card";
        card.innerHTML = `
          <div class="custom-hotkey-info">
            <span class="custom-hotkey-title truncate">${escapeHtml(rule.label || rule.action)}</span>
            <span class="custom-hotkey-sub truncate">${escapeHtml(describeCustomHotkeyRule(rule))}</span>
          </div>
          <div class="custom-hotkey-right">
            <span class="kbd-group"></span>
            <button type="button" class="icon-btn icon-btn-danger" title="Excluir atalho" aria-label="Excluir atalho">${icon("trash-2", 14)}</button>
          </div>
        `;
        renderKbdGroup(card.querySelector(".kbd-group"), rule.hotkey);
        card.querySelector("button")?.addEventListener("click", async () => {
          const next = (state.config?.custom_hotkeys || []).filter((r) => r.id !== rule.id);
          await patchConfig({ custom_hotkeys: next });
          showToast("Atalho personalizado removido.");
        });
        els.customHotkeysList.appendChild(card);
      });
    }
  }

  if (els.homeCustomHotkeys) {
    els.homeCustomHotkeys.innerHTML = "";
    if (rules.length === 0) {
      els.homeCustomHotkeys.hidden = true;
    } else {
      els.homeCustomHotkeys.hidden = false;
      rules.forEach((rule) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "hub-action-pill";
        btn.innerHTML = `
          <span class="hub-action-icon">${icon("zap", 14)}</span>
          <span class="hub-action-label">${escapeHtml(rule.label || rule.action)}</span>
          <span class="kbd-group"></span>
        `;
        renderKbdGroup(btn.querySelector(".kbd-group"), rule.hotkey);
        btn.addEventListener("click", () => executeCustomHotkeyRule(rule));
        els.homeCustomHotkeys.appendChild(btn);
      });
    }
  }
}

function eventToHotkeyCombo(e) {
  const mods = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Win");
  if (mods.length === 0) return null;
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return null;
  const mainKey = codeToHotkeyToken(e);
  if (!mainKey) return null;
  return [...mods, mainKey].join("+");
}

function openAddCustomHotkeyModal() {
  let capturedCombo = "";
  let capturing = false;
  const activeNotes = state.notes.filter((n) => !n.trashed);
  const folders = state.folders || [];

  const noteOpts = activeNotes
    .map((n) => `<option value="${escapeHtml(n.id)}">${escapeHtml(n.title || "Sem título")}</option>`)
    .join("");
  const folderOpts = folders
    .map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f.replaceAll("/", " › "))}</option>`)
    .join("");

  let modalKeyHandler = null;

  openModal({
    title: "Novo atalho personalizado",
    bodyHtml: `
      <div class="field-block">
        <label for="chk-action" class="field-label">Ação do atalho</label>
        <select id="chk-action" class="select-input" style="width:100%;height:36px">
          ${CUSTOM_HOTKEY_ACTIONS.map((a) => `<option value="${a.id}">${escapeHtml(a.label)}</option>`).join("")}
        </select>
      </div>
      <div class="field-block" id="chk-target-wrap" hidden>
        <label for="chk-target" id="chk-target-label" class="field-label">Destino</label>
        <select id="chk-target" class="select-input" style="width:100%;height:36px"></select>
      </div>
      <div class="field-block">
        <label for="chk-label" class="field-label">Nome do atalho</label>
        <input type="text" id="chk-label" class="text-input" placeholder="Ex.: Abrir Hub, Projetos, Fixada #1" autocomplete="off">
      </div>
      <div class="field-block">
        <span class="field-label">Combinação de teclas</span>
        <button type="button" id="chk-recorder" class="hotkey-modal-recorder">
          <span id="chk-recorder-keys" class="kbd-group"></span>
          <span id="chk-recorder-hint">Clique e pressione Ctrl/Alt/Shift + tecla</span>
        </button>
      </div>
      <label class="settings-row" style="padding:4px 0;border:none;cursor:pointer">
        <span class="settings-row-info">
          <span class="settings-label">Atalho global do Windows</span>
          <span class="settings-desc">Funciona mesmo quando o Vinco está minimizado na bandeja</span>
        </span>
        <span class="toggle">
          <input type="checkbox" id="chk-global">
          <span class="toggle-track" aria-hidden="true"></span>
        </span>
      </label>
      <p id="chk-err" class="field-error" hidden></p>
    `,
    confirmLabel: "Salvar atalho",
    onOpen: () => {
      const actSel = $("chk-action");
      const targetWrap = $("chk-target-wrap");
      const targetLabel = $("chk-target-label");
      const targetSel = $("chk-target");
      const labelInp = $("chk-label");
      const recBtn = $("chk-recorder");
      const recKeys = $("chk-recorder-keys");
      const recHint = $("chk-recorder-hint");

      const syncTargetUI = () => {
        const act = actSel.value;
        if (act === "pinned_slot") {
          targetWrap.hidden = false;
          targetLabel.textContent = "Bloco fixado (1 a 6)";
          targetSel.innerHTML = [1, 2, 3, 4, 5, 6]
            .map((i) => `<option value="${i}">Nota fixada #${i}</option>`)
            .join("");
          labelInp.value = "Abrir Fixada #1";
        } else if (act === "note") {
          targetWrap.hidden = false;
          targetLabel.textContent = "Escolher nota";
          targetSel.innerHTML = noteOpts || `<option value="">Nenhuma nota disponível</option>`;
          const firstNote = activeNotes[0];
          labelInp.value = firstNote ? `Abrir ${firstNote.title}` : "Abrir nota";
        } else if (act === "folder") {
          targetWrap.hidden = false;
          targetLabel.textContent = "Escolher pasta";
          targetSel.innerHTML = `<option value="">Pasta raiz</option>${folderOpts}`;
          labelInp.value = "Abrir pasta";
        } else {
          targetWrap.hidden = true;
          const meta = CUSTOM_HOTKEY_ACTIONS.find((a) => a.id === act);
          labelInp.value = meta ? meta.label : "";
        }
      };

      actSel?.addEventListener("change", syncTargetUI);
      targetSel?.addEventListener("change", () => {
        const act = actSel.value;
        if (act === "pinned_slot") labelInp.value = `Abrir Fixada #${targetSel.value}`;
        else if (act === "note") {
          const m = activeNotes.find((n) => n.id === targetSel.value);
          if (m) labelInp.value = `Abrir ${m.title}`;
        } else if (act === "folder") {
          labelInp.value = targetSel.value ? `Pasta ${targetSel.value}` : "Pasta raiz";
        }
      });
      syncTargetUI();

      recBtn?.addEventListener("click", () => {
        capturing = !capturing;
        recBtn.classList.toggle("is-recording", capturing);
        recHint.textContent = capturing ? "Pressione a combinação agora…" : capturedCombo ? "Alterar" : "Clique e pressione Ctrl/Alt/Shift + tecla";
      });

      modalKeyHandler = (e) => {
        if (!capturing) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Escape") {
          capturing = false;
          recBtn.classList.remove("is-recording");
          recHint.textContent = capturedCombo ? "Alterar" : "Clique e pressione Ctrl/Alt/Shift + tecla";
          return;
        }
        const combo = eventToHotkeyCombo(e);
        if (!combo) return;
        capturedCombo = combo;
        capturing = false;
        recBtn.classList.remove("is-recording");
        renderKbdGroup(recKeys, capturedCombo);
        recHint.textContent = "Alterar";
      };
      document.addEventListener("keydown", modalKeyHandler, true);
    },
    onClose: () => {
      if (modalKeyHandler) {
        document.removeEventListener("keydown", modalKeyHandler, true);
        modalKeyHandler = null;
      }
    },
    onConfirm: async () => {
      const action = $("chk-action").value;
      const target = $("chk-target-wrap").hidden ? "" : $("chk-target").value || "";
      const label = ($("chk-label").value || "").trim() || action;
      const isGlobal = Boolean($("chk-global").checked);
      const errEl = $("chk-err");

      if (!capturedCombo) {
        errEl.textContent = "Grave uma combinação de teclas primeiro (ex.: Ctrl+Alt+H ou Alt+Shift+1).";
        errEl.hidden = false;
        return false;
      }

      const next = [
        ...(state.config?.custom_hotkeys || []),
        {
          id: `hk_${Date.now()}`,
          label,
          hotkey: capturedCombo,
          action,
          target,
          global: isGlobal,
        },
      ];
      await patchConfig({ custom_hotkeys: next });
      renderHomepage();
      showToast(`Atalho ${capturedCombo} salvo.`);
      return true;
    },
  });
}

async function executeCustomHotkeyRule(rule) {
  if (!rule) return;
  const action = rule.action;
  const target = (rule.target || "").trim();

  switch (action) {
    case "hub":
      await closeActiveNoteToHub();
      break;
    case "new_note":
      await createNoteAndFocus({ forceBlank: true });
      break;
    case "last_note": {
      if (state.view === "settings") state.view = "editor";
      state.showHomepage = false;
      if (state.activeNote) {
        renderActiveView();
        requestAnimationFrame(() => focusCurrentEditorSurface());
      } else {
        const first = state.notes.find((n) => !n.trashed);
        if (first) await selectNote(first.id, true);
        else await closeActiveNoteToHub();
      }
      break;
    }
    case "pinned_slot": {
      const idx = Math.max(0, (parseInt(target, 10) || 1) - 1);
      const pinned = state.notes.filter((n) => !n.trashed && n.pinned).slice(0, 6);
      if (pinned[idx]) {
        await selectNote(pinned[idx].id, true);
      } else {
        showToast(`Nenhuma nota fixada no slot #${idx + 1}.`);
      }
      break;
    }
    case "note": {
      const match = state.notes.find(
        (n) => !n.trashed && (n.id === target || n.title.toLowerCase() === target.toLowerCase())
      );
      if (match) await selectNote(match.id, true);
      else showToast("Nota vinculada ao atalho não encontrada.");
      break;
    }
    case "folder": {
      state.view = "editor";
      state.collection = "all";
      state.onlyFavorites = false;
      state.activeFolder = target || null;
      if (!state.config?.sidebar_open) await patchConfig({ sidebar_open: true });
      renderFoldersStrip();
      renderNotesList();
      renderActiveView();
      showToast(target ? `Pasta aberta: ${target}` : "Mostrando todas as notas.");
      break;
    }
    case "search": {
      if (state.view === "settings") toggleSettings(false);
      if (!state.config?.sidebar_open) await patchConfig({ sidebar_open: true });
      els.searchInput.focus();
      els.searchInput.select();
      break;
    }
    case "settings":
      toggleSettings(true, target || "sec-customization");
      break;
  }
}

function closeSidebarFilterPopover() {
  if (!els.sidebarFilterPopover) return;
  els.sidebarFilterPopover.hidden = true;
  els.btnFilterMenu?.setAttribute("aria-expanded", "false");
}

function toggleSidebarFilterPopover() {
  if (!els.sidebarFilterPopover) return;
  const nextOpen = els.sidebarFilterPopover.hidden;
  els.sidebarFilterPopover.hidden = !nextOpen;
  els.btnFilterMenu?.setAttribute("aria-expanded", String(nextOpen));
}

function updateSidebarFilterButtonSummary() {
  if (!els.activeFilterLabel || !els.activeFilterCount) return;
  let label = "Notas";
  if (state.collection === "trash") {
    label = "Lixeira";
  } else if (state.onlyFavorites) {
    label = "Favoritas";
  } else if (state.activeFolder) {
    const parts = state.activeFolder.split("/").filter(Boolean);
    label = parts[parts.length - 1] || state.activeFolder;
  } else if (state.collection === "pinned") {
    label = "Fixadas";
  }
  els.activeFilterLabel.textContent = label;
  const count = getFilteredNotes().length;
  els.activeFilterCount.textContent = numberFmt.format(count);
}

function renderSyncStatusUI() {
  const cfg = state.config;
  if (!cfg) return;
  const loggedIn = Boolean(cfg.sync_logged_in);

  if (els.cfgSyncAuto) {
    els.cfgSyncAuto.checked = Boolean(cfg.sync_auto);
  }
  if (els.syncAutoRow) {
    els.syncAutoRow.classList.toggle("is-gated", !loggedIn);
  }
  syncAccountFormsUI(loggedIn);
  if (els.btnSyncNow) {
    els.btnSyncNow.disabled = state.syncStatus === "syncing";
    els.btnSyncNow.textContent =
      state.syncStatus === "syncing" ? "Sincronizando…" : "Sincronizar agora";
  }

  if (els.syncAccountTitle && els.syncAccountDesc) {
    if (loggedIn) {
      els.syncAccountTitle.textContent = cfg.sync_display_name
        ? `${cfg.sync_display_name} · ${cfg.sync_email}`
        : `Conectado como ${cfg.sync_email || "conta ativa"}`;
      const lastStr = cfg.last_sync_at
        ? `Última sincronização: ${formatRelativeDate(cfg.last_sync_at)}`
        : "Pronto para sincronizar deltas entre PCs e iPhone";
      els.syncAccountDesc.textContent =
        state.syncStatus === "error" && state.syncError
          ? `Falha recente: ${state.syncError}`
          : `${lastStr} · Notas locais permanecem salvas no disco`;
    } else {
      els.syncAccountTitle.textContent = "Sincronização na nuvem (opcional)";
      els.syncAccountDesc.textContent =
        "Modo 100% local ativo — nenhum dado de rede ou recurso em segundo plano é consumido sem conta conectada";
    }
  }

  if (els.btnSyncStatus) {
    if (!loggedIn) {
      els.btnSyncStatus.innerHTML = `${icon("cloud-off", 12)}<span>Apenas local</span>`;
      els.btnSyncStatus.className = "sync-status-pill is-local";
      els.btnSyncStatus.title = "Modo 100% local (0% uso de rede) — clique para entrar em uma conta";
    } else if (state.syncStatus === "syncing") {
      els.btnSyncStatus.innerHTML = `${icon("refresh-cw", 12, "is-spinning")}<span>Sincronizando…</span>`;
      els.btnSyncStatus.className = "sync-status-pill is-syncing";
      els.btnSyncStatus.title = "Sincronizando alterações na nuvem…";
    } else if (state.syncStatus === "error") {
      els.btnSyncStatus.innerHTML = `${icon("cloud", 12)}<span>Erro de sync</span>`;
      els.btnSyncStatus.className = "sync-status-pill is-error";
      els.btnSyncStatus.title = state.syncError || "Falha ao sincronizar — clique para tentar novamente";
    } else {
      const timeLabel = cfg.last_sync_at ? ` · ${formatRelativeDate(cfg.last_sync_at)}` : "";
      els.btnSyncStatus.innerHTML = `${icon("cloud", 12)}<span>Nuvem${escapeHtml(timeLabel)}</span>`;
      els.btnSyncStatus.className = "sync-status-pill is-ok";
      els.btnSyncStatus.title = `Sincronizado com ${cfg.sync_email || "nuvem"} — clique para sincronizar agora`;
    }
  }
}

// Settings > Conta: sign in, or manage the signed-in account
function openAccountSettings() {
  toggleSettings(true, "sec-account");
  if (!state.config?.sync_logged_in) setTimeout(() => $("account-email")?.focus(), 60);
}

function setAccountMessage(text, isError = false) {
  const el = $("account-message");
  if (!el) return;
  el.textContent = text || "";
  el.hidden = !text;
  el.classList.toggle("is-error", isError);
}

// Fill a field without overwriting what the person is typing
function fillAccountField(id, value) {
  const input = $(id);
  if (input && document.activeElement !== input && !input.dataset.dirty) input.value = value || "";
}

function syncAccountFormsUI(loggedIn) {
  const cfg = state.config || {};
  $("account-login-form")?.classList.toggle("is-gated", loggedIn);
  $("account-profile")?.classList.toggle("is-gated", !loggedIn);
  $("account-session-actions")?.classList.toggle("is-gated", !loggedIn);
  fillAccountField("account-email", cfg.sync_email);
  fillAccountField("account-url", cfg.sync_url);
  fillAccountField("account-key", cfg.sync_anon_key);
  fillAccountField("account-name", cfg.sync_display_name);
  if ($("account-server") && !(cfg.sync_url && cfg.sync_anon_key)) $("account-server").open = true;
}

function clearAccountFields(...ids) {
  ids.forEach((id) => {
    const input = $(id);
    if (!input) return;
    input.value = "";
    delete input.dataset.dirty;
  });
}

// Runs one account request at a time, reporting the result under the forms
async function runAccountRequest(form, pending, task) {
  if (state.accountBusy) return;
  state.accountBusy = true;
  const buttons = [...form.querySelectorAll("button")];
  buttons.forEach((b) => (b.disabled = true));
  setAccountMessage(pending);
  try {
    // Let the message paint before the native request blocks
    await new Promise((resolve) => setTimeout(resolve, 30));
    setAccountMessage(await task());
  } catch (err) {
    setAccountMessage(err.message, true);
  } finally {
    state.accountBusy = false;
    buttons.forEach((b) => (b.disabled = false));
  }
}

function readServerFields() {
  const url = ($("account-url")?.value || "").trim();
  const anon_key = ($("account-key")?.value || "").trim();
  if (!url || !anon_key) {
    $("account-server").open = true;
    throw new Error("Preencha a Project URL e a Anon Key do servidor.");
  }
  return { url, anon_key };
}

function submitSyncAuth(cmd) {
  return runAccountRequest($("account-login-form"), "Conectando…", async () => {
    const server = readServerFields();
    const email = ($("account-email")?.value || "").trim();
    const password = $("account-password")?.value || "";
    if (!email || !password) throw new Error("Digite seu e-mail e senha.");
    await flushSave();
    const res = await invoke(cmd, { ...server, email, password });
    state.config = res.config;
    state.syncStatus = "syncing";
    state.syncError = null;
    clearAccountFields("account-password", "account-email", "account-name");
    applyConfigToDOM();
    return cmd === "sync_signup"
      ? "Conta criada e conectada! Sincronizando notas…"
      : `Conectado como ${res.config.sync_email}. Sincronizando…`;
  });
}

function requestPasswordRecovery() {
  return runAccountRequest($("account-login-form"), "Enviando…", async () => {
    const server = readServerFields();
    const email = ($("account-email")?.value || "").trim();
    if (!email) throw new Error("Digite o e-mail da conta.");
    await invoke("sync_recover", { ...server, email });
    return `Se houver uma conta para ${email}, você receberá um e-mail para redefinir a senha.`;
  });
}

function updateAccount(form, changes, done, fields) {
  return runAccountRequest(form, "Salvando…", async () => {
    const res = await invoke("sync_update_account", changes());
    state.config = res.config;
    clearAccountFields(...fields);
    applyConfigToDOM();
    return done(res);
  });
}

function bindAccountSettings() {
  const on = (id, type, handler) => $(id)?.addEventListener(type, handler);
  document.querySelectorAll("#sec-account input").forEach((input) => {
    input.addEventListener("input", () => (input.dataset.dirty = "1"));
  });
  on("account-login-form", "submit", (e) => {
    e.preventDefault();
    submitSyncAuth("sync_login");
  });
  on("btn-account-signup", "click", () => submitSyncAuth("sync_signup"));
  on("btn-account-recover", "click", requestPasswordRecovery);
  on("account-name-form", "submit", (e) => {
    e.preventDefault();
    updateAccount(
      e.currentTarget,
      () => ({ display_name: $("account-name").value.trim() }),
      () => "Nome atualizado.",
      ["account-name"],
    );
  });
  on("account-email-form", "submit", (e) => {
    e.preventDefault();
    updateAccount(
      e.currentTarget,
      () => {
        const email = $("account-new-email").value.trim();
        if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Digite um e-mail válido.");
        if (email === state.config.sync_email) throw new Error("Esse já é o e-mail da conta.");
        return { email };
      },
      (res) =>
        res.pending_email
          ? `Enviamos uma confirmação para ${res.pending_email}. O e-mail muda depois de confirmar.`
          : "E-mail atualizado.",
      ["account-new-email"],
    );
  });
  on("account-password-form", "submit", (e) => {
    e.preventDefault();
    updateAccount(
      e.currentTarget,
      () => {
        const password = $("account-new-password").value;
        if (password.length < 6) throw new Error("A nova senha deve ter pelo menos 6 caracteres.");
        if (password !== $("account-confirm-password").value) throw new Error("As senhas não conferem.");
        return { password };
      },
      () => "Senha alterada.",
      ["account-new-password", "account-confirm-password"],
    );
  });
}

// ----------------------------------------------------------------------------
// "Sincronizar": shows where notes go, what is pending and lets the person choose
// ----------------------------------------------------------------------------

const SYNC_KIND_LABELS = { new: "Nova", changed: "Alterada", deleted: "Excluída", conflict: "Conflito" };
const SYNC_DIRECTIONS = [
  ["both", "Enviar e receber"],
  ["up", "Só enviar"],
  ["down", "Só receber"],
];

async function runManualSync() {
  if (!state.config?.sync_logged_in) {
    openAccountSettings();
    return;
  }
  if (state.syncStatus === "syncing") return;
  await flushSave();
  openSyncDialog();
}

/** Pending changes that the current direction and folder choice would move. */
function selectSyncItems(preview, direction, excluded) {
  // A note with something to receive is not sent while receiving is off
  const incoming = new Set(preview.items.filter((i) => !i.up).map((i) => i.id));
  return preview.items.filter(
    (i) =>
      (i.up ? direction !== "down" : direction !== "up") &&
      !(i.up && direction === "up" && incoming.has(i.id)) &&
      (i.folder === null || !excluded.has(i.folder)),
  );
}

/** Note text plus each attachment once. */
function syncItemsBytes(items) {
  const attachments = new Map(items.flatMap((i) => i.attachments || []));
  return items.reduce((sum, i) => sum + i.bytes, 0) + [...attachments.values()].reduce((a, b) => a + b, 0);
}

function syncCountLabel(items) {
  if (!items.length) return "nada pendente";
  const fresh = items.filter((i) => i.kind === "new").length;
  const total = `${items.length} ${items.length === 1 ? "nota" : "notas"}`;
  return `${total}${fresh ? ` (${fresh} ${fresh === 1 ? "nova" : "novas"})` : ""} · ${formatBytes(syncItemsBytes(items))}`;
}

function openSyncDialog() {
  let preview = null;
  let direction = "both";
  let closed = false;
  const excluded = new Set();
  const openFolders = new Set();
  const card = els.modalBody.closest(".modal-card");

  openModal({
    title: "Sincronizar",
    bodyHtml: '<div class="sync-dialog" id="sync-dialog" aria-live="polite"></div>',
    confirmLabel: "Sincronizar",
    onConfirm: () => {
      if (!preview) return false;
      startChosenSync({
        send: direction !== "down",
        receive: direction !== "up",
        excluded_folders: [...excluded],
      });
      return true;
    },
    onClose: () => {
      closed = true;
      card?.classList.remove("modal-card-sync");
    },
  });
  card?.classList.add("modal-card-sync");
  const root = $("sync-dialog");
  const confirmBtn = els.modalFooter.lastElementChild;

  const render = () => {
    const items = selectSyncItems(preview, direction, excluded);
    const up = items.filter((i) => i.up);
    const down = items.filter((i) => !i.up);

    const folders = new Map(preview.folders.map((f) => [f.folder, f]));
    for (const i of preview.items) {
      if (i.folder !== null && !folders.has(i.folder)) folders.set(i.folder, { folder: i.folder, notes: 0, bytes: 0 });
    }
    const rows = [...folders.values()]
      .sort((a, b) => a.folder.localeCompare(b.folder, "pt-BR"))
      .map((f) => {
        const on = !excluded.has(f.folder);
        // Counted as if the folder were selected, so the person sees what is in it
        const pending = selectSyncItems(preview, direction, new Set()).filter((i) => i.folder === f.folder);
        const sent = pending.filter((i) => i.up).length;
        const list = pending
          .map(
            (i) => `<li><span class="sync-item-dir">${i.up ? "↑" : "↓"}</span><span class="sync-item-title">${escapeHtml(i.title || "Nota sem título")}</span><span class="sync-tag" data-kind="${i.kind}">${SYNC_KIND_LABELS[i.kind]}</span><span class="sync-item-size">${formatBytes(syncItemsBytes([i]))}</span></li>`,
          )
          .join("");
        return `<div class="sync-folder${on ? "" : " is-off"}">
          <label class="sync-folder-main">
            <input type="checkbox" data-sync-folder="${escapeHtml(f.folder)}"${on ? " checked" : ""}>
            <span class="sync-folder-text">
              <span class="sync-folder-name">${escapeHtml(f.folder || "Sem pasta")}</span>
              <span class="sync-folder-size">${f.notes} ${f.notes === 1 ? "nota" : "notas"} aqui · ${formatBytes(f.bytes)}</span>
            </span>
            <span class="sync-folder-badges">${sent ? `<span class="sync-badge">↑ ${sent} · ${formatBytes(syncItemsBytes(pending.filter((i) => i.up)))}</span>` : ""}${pending.length - sent ? `<span class="sync-badge">↓ ${pending.length - sent} · ${formatBytes(syncItemsBytes(pending.filter((i) => !i.up)))}</span>` : ""}</span>
          </label>
          ${list ? `<details data-sync-details="${escapeHtml(f.folder)}"${openFolders.has(f.folder) ? " open" : ""}><summary>Ver ${pending.length === 1 ? "a nota pendente" : "as notas pendentes"}</summary><ul>${list}</ul></details>` : ""}
        </div>`;
      })
      .join("");

    const deletions = up.filter((i) => i.folder === null).length;
    const allOn = [...folders.keys()].every((f) => !excluded.has(f));
    const host = preview.server.replace(/^https?:\/\//, "");
    const scroll = root.querySelector(".sync-folders")?.scrollTop || 0;
    root.innerHTML = `
      <dl class="sync-paths">
        <div><dt>Este aparelho</dt><dd title="${escapeHtml(preview.local_path)}">${escapeHtml(preview.local_path)}</dd>${IS_NATIVE_DESKTOP ? '<button type="button" class="btn btn-ghost btn-sm" data-sync-act="folder">Alterar</button>' : ""}</div>
        <div><dt>Servidor</dt><dd title="${escapeHtml(preview.server)}">${escapeHtml(host)}${state.config.sync_email ? ` · ${escapeHtml(state.config.sync_email)}` : ""}</dd></div>
      </dl>
      <div class="sync-seg" role="group" aria-label="Fluxo">
        ${SYNC_DIRECTIONS.map(([id, label]) => `<button type="button" data-sync-direction="${id}" aria-pressed="${id === direction}">${label}</button>`).join("")}
      </div>
      <div class="sync-flow">
        <div class="${direction === "down" ? "is-off" : ""}"><strong>↑ Enviar</strong><span>${direction === "down" ? "desligado" : syncCountLabel(up)}</span></div>
        <div class="${direction === "up" ? "is-off" : ""}"><strong>↓ Receber</strong><span>${direction === "up" ? "desligado" : syncCountLabel(down)}</span></div>
      </div>
      <div class="sync-folders-head"><span>Pastas</span>${folders.size ? `<button type="button" class="btn btn-ghost btn-sm" data-sync-act="all">${allOn ? "Desmarcar todas" : "Marcar todas"}</button>` : ""}</div>
      <div class="sync-folders">${rows || '<p class="sync-note">Nenhuma nota ainda.</p>'}</div>
      ${deletions ? `<p class="sync-note">Também serão enviadas ${deletions} ${deletions === 1 ? "exclusão definitiva" : "exclusões definitivas"}.</p>` : ""}
      <p class="sync-note">A escolha de pastas vale também para a sincronização automática; o fluxo, só para esta vez.</p>`;
    root.querySelector(".sync-folders").scrollTop = scroll;
    confirmBtn.disabled = false;
    confirmBtn.textContent = items.length
      ? `Sincronizar ${items.length} ${items.length === 1 ? "alteração" : "alterações"} · ${formatBytes(syncItemsBytes(items))}`
      : "Sincronizar agora";
  };

  const loadPreview = async () => {
    confirmBtn.disabled = true;
    root.innerHTML = '<p class="sync-loading">Comparando este aparelho com o servidor…</p>';
    try {
      const res = await invoke("sync_preview");
      if (closed) return;
      preview = res;
      excluded.clear();
      (res.excluded_folders || []).forEach((f) => excluded.add(f));
      render();
    } catch (err) {
      if (closed) return;
      root.innerHTML = `<p class="sync-error">${escapeHtml(err.message)}</p><button type="button" class="btn btn-secondary" data-sync-act="retry">Tentar de novo</button>`;
    }
  };

  root.addEventListener("click", async (e) => {
    const dir = e.target.closest("[data-sync-direction]");
    if (dir) {
      direction = dir.dataset.syncDirection;
      render();
      return;
    }
    const act = e.target.closest("[data-sync-act]")?.dataset.syncAct;
    if (act === "retry") loadPreview();
    else if (act === "all") {
      const boxes = [...root.querySelectorAll("[data-sync-folder]")];
      const allOn = boxes.every((box) => box.checked);
      boxes.forEach((box) => (allOn ? excluded.add(box.dataset.syncFolder) : excluded.delete(box.dataset.syncFolder)));
      render();
    } else if (act === "folder" && (await pickStorageFolder())) {
      loadPreview();
    }
  });
  root.addEventListener("change", (e) => {
    const folder = e.target.dataset?.syncFolder;
    if (folder === undefined) return;
    if (e.target.checked) excluded.delete(folder);
    else excluded.add(folder);
    render();
  });
  // "toggle" does not bubble
  root.addEventListener(
    "toggle",
    (e) => {
      const folder = e.target.dataset?.syncDetails;
      if (folder === undefined) return;
      if (e.target.open) openFolders.add(folder);
      else openFolders.delete(folder);
    },
    true,
  );
  // The dialog element is recreated on every opening, so these listeners go with it
  loadPreview();
}

async function startChosenSync(choice) {
  state.syncStatus = "syncing";
  state.syncError = null;
  renderSyncStatusUI();
  try {
    const res = await invoke("sync_now", choice);
    const pulled = res?.pulled || 0;
    const pushed = res?.pushed || 0;
    if (pulled === 0 && pushed === 0) {
      showToast("Tudo sincronizado e atualizado.");
    } else {
      showToast(`Sincronizado (${pulled} recebidas · ${pushed} enviadas).`);
    }
  } catch (err) {
    state.syncStatus = "error";
    state.syncError = err.message;
    renderSyncStatusUI();
    showToast(`Falha na sincronização: ${err.message}`);
  }
}

/** Asks for another notes folder; true when it changed. */
async function pickStorageFolder() {
  await flushSave();
  try {
    const res = await invoke("pick_storage_dir");
    if (!res.changed) return false;
    state.config = res.config;
    state.notes = res.notes;
    state.folders = res.folders || [];
    state.activeFolder = null;
    state.stats = res.stats;
    state.activeNote = null;
    applyConfigToDOM();
    renderFoldersStrip();
    renderNotesList();
    const firstActive = state.notes.find((n) => !n.trashed);
    if (firstActive) await selectNote(firstActive.id);
    showToast("Pasta de armazenamento atualizada.");
    return true;
  } catch (err) {
    showToast(err.message);
    return false;
  }
}

async function runSyncLogout() {
  await flushSave();
  try {
    const res = await invoke("sync_logout");
    state.config = res.config;
    state.syncStatus = "idle";
    state.syncError = null;
    setAccountMessage("");
    clearAccountFields("account-name", "account-new-email", "account-new-password", "account-confirm-password", "account-email");
    applyConfigToDOM();
    showToast("Conta desconectada. Seus arquivos locais continuam salvos neste dispositivo.");
  } catch (err) {
    showToast(err.message);
  }
}

function syncQuickActionsUI() {
  const cfg = state.config;
  if (!cfg) return;
  // Layouts that no longer exist fall back to the bottom dock
  // A phone only has room for the bottom dock
  const layout =
    !isPhoneWeb() && TOOLBAR_LAYOUTS.some((l) => l.id === cfg.toolbar_layout) ? cfg.toolbar_layout : "figma";
  const isPurePreview = state.editorMode === "markdown" && state.mdPreview;
  const editable = canEditActiveNote() && !isPurePreview && !state.drawMode;
  const isOpen = editable && Boolean(cfg.show_format_bar);

  els.editorView.setAttribute("data-tools-layout", layout);
  els.editorView.setAttribute("data-tools-open", String(isOpen));
  // Only the bottom dock and the side rail can switch between floating and docked
  const canDock = layout === "figma" || layout === "photoshop";
  const docked = canDock && Boolean(cfg.toolbar_docked);
  els.editorView.setAttribute("data-tools-docked", String(docked));
  els.btnQaDock.hidden = !canDock;
  els.btnQaDock.setAttribute("aria-pressed", String(docked));
  els.btnQaDock.title = docked ? "Soltar a barra (flutuante)" : "Fixar na borda";
  els.btnQaDock.setAttribute("aria-label", els.btnQaDock.title);
  els.btnFormatBar?.setAttribute("aria-pressed", String(isOpen));

  els.formatBarWrap.hidden = !editable;
  els.btnToolsHandle.hidden = !editable || isOpen;

  // Directional Lucide icons matching each layout's natural motion axis
  if (layout === "photoshop") {
    els.toolsHandleIcon.innerHTML = icon("chevron-right", 14);
    els.btnQaRetract.innerHTML = icon("chevron-left", 14);
  } else if (layout === "word") {
    els.toolsHandleIcon.innerHTML = icon("chevron-down", 13);
    els.toolsHandleLabel.textContent = "Faixa";
    els.btnQaRetract.innerHTML = icon("chevron-up", 14);
  } else {
    els.toolsHandleIcon.innerHTML = icon("chevron-up", 13);
    els.toolsHandleLabel.textContent = "Ações";
    els.btnQaRetract.innerHTML = icon("chevron-down", 14);
  }

  document.querySelectorAll("[data-pick-layout]").forEach((item) => {
    item.classList.toggle("is-active", item.getAttribute("data-pick-layout") === layout);
  });
}

function renderLayoutGallery() {
  if (!els.layoutGallery || !state.config) return;
  const current = state.config.toolbar_layout || "figma";
  els.layoutGallery.innerHTML = "";

  TOOLBAR_LAYOUTS.forEach((l) => {
    const active = l.id === current;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `layout-card${active ? " is-active" : ""}`;
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(active));
    btn.innerHTML = `
      <div class="layout-wireframe lw-${l.id}" aria-hidden="true">
        <div class="lw-lines">
          <span class="lw-line"></span>
          <span class="lw-line"></span>
          <span class="lw-line short"></span>
        </div>
        <span class="lw-bar"></span>
      </div>
      <span class="layout-card-title">${escapeHtml(l.name)}</span>
      <span class="layout-card-sub">${escapeHtml(l.sub)}</span>
    `;
    btn.addEventListener("click", () => {
      patchConfig({ toolbar_layout: l.id });
      showToast(`Layout das ações rápidas alterado para ${l.name}.`);
    });
    els.layoutGallery.appendChild(btn);
  });
}

function renderStorageStats() {
  const s = state.stats;
  if (!s) return;
  els.countAll.textContent = numberFmt.format(s.total_notes);
  els.countPinned.textContent = numberFmt.format(s.pinned_notes);
  els.countTrash.textContent = numberFmt.format(s.trashed_notes);

  const labelNotes = s.total_notes === 1 ? "nota ativa" : "notas ativas";
  const labelLocked = s.locked_notes === 1 ? "protegida" : "protegidas";
  els.storageStatsSummary.textContent =
    `${numberFmt.format(s.total_notes)} ${labelNotes} · ${numberFmt.format(s.locked_notes)} ${labelLocked} · ${formatBytes(s.total_bytes)} em disco`;
}

// ============================================================================
// Customization Gallery & Light / Dark / Both Color Editor
// ============================================================================

function renderThemeGallery() {
  if (!els.themeGallery || !state.config) return;
  const all = getAllThemes();
  const activeId = state.config.active_theme_id || "neutral";
  els.themeGallery.innerHTML = "";

  all.forEach((t) => {
    const isCustom = !BUILTIN_THEMES.some((b) => b.id === t.id);
    const card = document.createElement("div");
    card.className = `theme-card${t.id === activeId ? " is-active" : ""}`;
    card.setAttribute("role", "radio");
    card.setAttribute("aria-checked", String(t.id === activeId));
    card.setAttribute("tabindex", "0");

    card.innerHTML = `
      <div class="theme-preview-split" aria-hidden="true">
        <div class="theme-half" style="background:${t.light.stage}">
          <div class="theme-mini-side" style="background:${t.light.subcard}"></div>
          <div class="theme-mini-card" style="background:${t.light.card}">
            <span class="theme-mini-dot" style="background:${t.light.accent}"></span>
          </div>
        </div>
        <div class="theme-half" style="background:${t.dark.stage}">
          <div class="theme-mini-side" style="background:${t.dark.subcard}"></div>
          <div class="theme-mini-card" style="background:${t.dark.card}">
            <span class="theme-mini-dot" style="background:${t.dark.accent}"></span>
          </div>
        </div>
      </div>
      <div class="theme-card-foot">
        <span class="theme-card-name truncate">${escapeHtml(t.name)}</span>
      </div>
    `;

    if (isCustom) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "theme-del-btn";
      del.setAttribute("aria-label", `Excluir tema ${t.name}`);
      del.title = "Excluir tema personalizado";
      del.innerHTML = icon("trash-2", 12);
      del.addEventListener("click", async (e) => {
        e.stopPropagation();
        try {
          const res = await invoke("delete_custom_theme", { id: t.id });
          state.config = res.config;
          applyConfigToDOM();
          showToast(`Tema “${t.name}” excluído.`);
        } catch (err) {
          showToast(err.message);
        }
      });
      card.querySelector(".theme-card-foot").appendChild(del);
    }

    const activate = () =>
      patchConfig({
        active_theme_id: t.id,
        theme_overrides_light: null,
        theme_overrides_dark: null,
      });

    card.addEventListener("click", activate);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        activate();
      }
    });

    els.themeGallery.appendChild(card);
  });
}

function renderColorEditor() {
  if (!els.colorEditorGrid || !state.config) return;
  const palettes = getEffectivePalettes();
  const scope = state.colorEditScope; // light | dark | both

  document.querySelectorAll("[data-color-scope]").forEach((btn) => {
    const active = btn.getAttribute("data-color-scope") === scope;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });

  els.colorEditorGrid.innerHTML = "";
  const modesToShow = scope === "both" ? ["light", "dark"] : [scope];

  COLOR_ROLES.forEach((role) => {
    const card = document.createElement("div");
    card.className = "color-field-card";

    const title = document.createElement("span");
    title.className = "color-field-title";
    title.textContent = role.label;

    const row = document.createElement("div");
    row.className = "color-pickers-row";

    modesToShow.forEach((mode) => {
      const rawVal = palettes[mode][role.key];
      const val =
        rawVal && /^#[0-9a-f]{6}$/i.test(rawVal)
          ? rawVal
          : mixHex(palettes[mode].card, palettes[mode].text, mode === "dark" ? 0.11 : 0.1);
      const lbl = document.createElement("label");
      lbl.className = "color-chip-label";

      const inp = document.createElement("input");
      inp.type = "color";
      inp.value = val;
      inp.setAttribute(
        "aria-label",
        `${role.label} — tema ${mode === "light" ? "claro" : "escuro"}`
      );

      const meta = document.createElement("span");
      meta.className = "color-chip-meta";
      meta.innerHTML = `
        <span class="color-chip-mode">${mode === "light" ? "Claro" : "Escuro"}</span>
        <span class="color-chip-hex" translate="no">${val.toUpperCase()}</span>
      `;
      const hexSpan = meta.querySelector(".color-chip-hex");

      inp.addEventListener("input", () => {
        const nextHex = inp.value.toUpperCase();
        hexSpan.textContent = nextHex;
        const current = getEffectivePalettes();
        current[mode][role.key] = nextHex;
        if (mode === "light") state.config.theme_overrides_light = current.light;
        else state.config.theme_overrides_dark = current.dark;
        applyThemeTokensToRoot(state.config.resolved_dark);
      });

      inp.addEventListener("change", () => {
        const nextHex = inp.value.toUpperCase();
        const current = getEffectivePalettes();
        current[mode][role.key] = nextHex;
        if (mode === "light") {
          patchConfig({ theme_overrides_light: current.light });
        } else {
          patchConfig({ theme_overrides_dark: current.dark });
        }
      });

      lbl.append(inp, meta);
      row.appendChild(lbl);
    });

    card.append(title, row);
    els.colorEditorGrid.appendChild(card);
  });
}

function openCreateThemeModal() {
  openModal({
    title: "Salvar tema personalizado",
    bodyHtml: `
      <p>As cores atuais dos modos Claro e Escuro serão salvas como um novo tema na sua galeria local.</p>
      <div class="field-block">
        <label for="new-theme-name" class="field-label">Nome do tema</label>
        <input type="text" id="new-theme-name" class="text-input" placeholder="Ex.: Grafite Suave…" autocomplete="off">
        <p id="new-theme-err" class="field-error" hidden></p>
      </div>
    `,
    confirmLabel: "Salvar tema",
    onOpen: () => $("new-theme-name")?.focus(),
    onConfirm: async () => {
      const name = ($("new-theme-name").value || "").trim();
      const errEl = $("new-theme-err");
      if (!name) {
        errEl.textContent = "Digite um nome para o novo tema.";
        errEl.hidden = false;
        $("new-theme-name").focus();
        return false;
      }
      const palettes = getEffectivePalettes();
      try {
        const res = await invoke("save_custom_theme", {
          theme: { id: "", name, light: palettes.light, dark: palettes.dark },
          activate: true,
        });
        state.config = res.config;
        applyConfigToDOM();
        showToast(`Tema “${name}” salvo e aplicado.`);
        return true;
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
        return false;
      }
    },
  });
}

// ============================================================================
// Local Folders UI & Breadcrumbs
// ============================================================================

const FOLDER_STYLE_ICONS = [
  "folder",
  "star",
  "heart",
  "sparkles",
  "file-text",
  "pin",
  "lock",
  "search",
  "settings",
  "list",
  "layout-grid",
  "palette",
];

const FOLDER_STYLE_COLORS = [
  { id: "", label: "Padrão", hex: "" },
  { id: "#3b82f6", label: "Azul", hex: "#3b82f6" },
  { id: "#10b981", label: "Verde", hex: "#10b981" },
  { id: "#f59e0b", label: "Âmbar", hex: "#f59e0b" },
  { id: "#ef4444", label: "Vermelho", hex: "#ef4444" },
  { id: "#8b5cf6", label: "Roxo", hex: "#8b5cf6" },
  { id: "#ec4899", label: "Rosa", hex: "#ec4899" },
  { id: "#06b6d4", label: "Ciano", hex: "#06b6d4" },
];

function getFolderStyle(folder) {
  const st = state.config?.folder_styles?.[folder];
  return {
    icon: st?.icon && ICONS[st.icon] ? st.icon : "folder",
    color: st?.color || "",
  };
}

async function moveNoteToFolderDirect(noteId, targetFolder) {
  if (!noteId) return;
  try {
    const res = await invoke("move_note", { id: noteId, folder: targetFolder || "" });
    state.notes = res.notes || state.notes;
    state.folders = res.folders || state.folders;
    state.stats = res.stats || state.stats;
    if (state.activeNote && state.activeNote.id === noteId) {
      state.activeNote.folder = targetFolder || "";
    }
    if (targetFolder) state.expandedFolders.add(targetFolder);
    renderFoldersStrip();
    renderNotesList();
    renderTopBreadcrumb();
    renderActiveView();
    showToast(targetFolder ? `Movida para “${targetFolder}”.` : "Movida para a raiz.");
  } catch (err) {
    showToast(err.message);
  }
}

function withNotesListFlip(renderFn, { pinnedId = null, movedId = null } = {}) {
  const list = els.notesList;
  if (!list || document.documentElement.dataset.reduceMotion === "true") {
    renderFn();
    return;
  }
  const before = new Map();
  list.querySelectorAll(".note-card[data-note-id]").forEach((el) => {
    before.set(el.dataset.noteId, el.getBoundingClientRect().top);
  });
  renderFn();
  const cards = list.querySelectorAll(".note-card[data-note-id]");
  cards.forEach((el) => {
    const id = el.dataset.noteId;
    const oldTop = before.get(id);
    if (oldTop === undefined) return;
    const newTop = el.getBoundingClientRect().top;
    const dy = oldTop - newTop;
    if (Math.abs(dy) < 1) return;
    el.style.transition = "none";
    el.style.transform = `translateY(${dy}px)${id === pinnedId ? " scale(1.025)" : ""}`;
    if (id === pinnedId) el.classList.add("is-pin-flying");
    el.getBoundingClientRect(); // force reflow
    el.style.transition =
      id === pinnedId
        ? "transform 320ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 320ms ease"
        : "transform 250ms cubic-bezier(0.22, 1, 0.36, 1)";
    el.style.transform = "translateY(0) scale(1)";
    const cleanup = () => {
      el.style.transition = "";
      el.style.transform = "";
      el.classList.remove("is-pin-flying");
    };
    el.addEventListener("transitionend", cleanup, { once: true });
    setTimeout(cleanup, 360);
  });
}

async function reorderNoteInFolder(draggedId, targetId, folderKey, placeAfter) {
  if (!draggedId || !targetId || draggedId === targetId) return;
  const key = folderKey || "";
  const currentNotes = getFilteredNotes().filter((n) => (n.folder || "") === key);
  const sorted = sortNotesForDisplay(currentNotes, key);
  const ids = sorted.map((n) => n.id).filter((id) => id !== draggedId);
  const targetIdx = ids.indexOf(targetId);
  if (targetIdx === -1) return;
  const insertAt = placeAfter ? targetIdx + 1 : targetIdx;
  ids.splice(insertAt, 0, draggedId);
  const nextOrder = { ...(state.config?.note_custom_order || {}), [key]: ids };
  withNotesListFlip(() => {
    if (state.config) state.config.note_custom_order = nextOrder;
    renderNotesList();
  }, { movedId: draggedId });
  await patchConfig({ note_custom_order: nextOrder });
}

function openFolderStyleModal(folder) {
  const cur = getFolderStyle(folder);
  let chosenIcon = cur.icon;
  let chosenColor = cur.color;

  const iconsHtml = FOLDER_STYLE_ICONS.map(
    (ic) =>
      `<button type="button" class="folder-style-icon-btn${ic === chosenIcon ? " is-active" : ""}" data-fs-icon="${ic}" title="${ic}">${icon(ic, 15)}</button>`
  ).join("");
  const colorsHtml = FOLDER_STYLE_COLORS.map(
    (c) =>
      `<button type="button" class="folder-style-color-btn${c.hex === chosenColor ? " is-active" : ""}" data-fs-color="${c.hex}" title="${c.label}" style="background:${c.hex || "var(--bg-hover)"};"></button>`
  ).join("");

  openModal({
    title: `Personalizar pasta “${folder.split("/").pop()}”`,
    bodyHtml: `
      <div class="field-block">
        <span class="field-label">Ícone da pasta</span>
        <div class="folder-style-icons">${iconsHtml}</div>
      </div>
      <div class="field-block">
        <span class="field-label">Cor da pasta</span>
        <div class="folder-style-colors">${colorsHtml}</div>
      </div>
    `,
    confirmLabel: "Salvar",
    onOpen: () => {
      document.querySelectorAll("[data-fs-icon]").forEach((btn) => {
        btn.addEventListener("click", () => {
          chosenIcon = btn.getAttribute("data-fs-icon");
          document.querySelectorAll("[data-fs-icon]").forEach((b) => b.classList.toggle("is-active", b === btn));
        });
      });
      document.querySelectorAll("[data-fs-color]").forEach((btn) => {
        btn.addEventListener("click", () => {
          chosenColor = btn.getAttribute("data-fs-color");
          document.querySelectorAll("[data-fs-color]").forEach((b) => b.classList.toggle("is-active", b === btn));
        });
      });
    },
    onConfirm: async () => {
      const nextStyles = { ...(state.config?.folder_styles || {}) };
      nextStyles[folder] = {
        icon: chosenIcon === "folder" ? null : chosenIcon,
        color: chosenColor || null,
      };
      await patchConfig({ folder_styles: nextStyles });
      renderFoldersStrip();
      renderNotesList();
      renderRightFileTree();
      showToast("Estilo da pasta atualizado.");
      return true;
    },
  });
}

function openRenameFolderModal(folder) {
  openModal({
    title: "Renomear pasta",
    bodyHtml: `
      <div class="field-block">
        <label for="rename-folder-input" class="field-label">Novo caminho da pasta</label>
        <input type="text" id="rename-folder-input" class="text-input" value="${escapeHtml(folder)}" autocomplete="off">
        <p id="rename-folder-err" class="field-error" hidden></p>
      </div>
    `,
    confirmLabel: "Renomear",
    onOpen: () => {
      const inp = $("rename-folder-input");
      inp?.focus();
      inp?.select();
    },
    onConfirm: async () => {
      const nextName = ($("rename-folder-input").value || "").trim();
      const errEl = $("rename-folder-err");
      if (!nextName) {
        errEl.textContent = "Digite o novo nome da pasta.";
        errEl.hidden = false;
        return false;
      }
      try {
        const res = await invoke("rename_folder", { old_folder: folder, new_folder: nextName });
        state.notes = res.notes || state.notes;
        state.folders = res.folders || state.folders;
        state.stats = res.stats || state.stats;
        if (state.activeFolder === res.old_folder) state.activeFolder = res.new_folder;
        if (state.activeNote && state.activeNote.folder === res.old_folder) {
          state.activeNote.folder = res.new_folder;
        }
        const styles = { ...(state.config?.folder_styles || {}) };
        if (styles[res.old_folder]) {
          styles[res.new_folder] = styles[res.old_folder];
          delete styles[res.old_folder];
          await patchConfig({ folder_styles: styles });
        }
        renderFoldersStrip();
        renderNotesList();
        renderRightFileTree();
        showToast(`Pasta renomeada para “${res.new_folder}”.`);
        return true;
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
        return false;
      }
    },
  });
}

function confirmDeleteFolder(folder) {
  openModal({
    title: `Excluir pasta “${folder.split("/").pop()}”?`,
    bodyHtml: "<p>A pasta será removida e todas as notas dentro dela serão movidas com segurança para a raiz.</p>",
    confirmLabel: "Excluir pasta",
    confirmClass: "btn-danger",
    onConfirm: async () => {
      const res = await invoke("delete_folder", { folder });
      state.notes = res.notes || state.notes;
      state.folders = res.folders || state.folders;
      state.stats = res.stats || state.stats;
      if (state.activeFolder === folder || state.activeFolder?.startsWith(`${folder}/`)) {
        state.activeFolder = null;
      }
      if (state.activeNote && (state.activeNote.folder === folder || state.activeNote.folder?.startsWith(`${folder}/`))) {
        state.activeNote.folder = "";
      }
      const styles = { ...(state.config?.folder_styles || {}) };
      if (styles[folder]) {
        delete styles[folder];
        await patchConfig({ folder_styles: styles });
      }
      renderFoldersStrip();
      renderNotesList();
      renderRightFileTree();
      showToast("Pasta excluída. Notas movidas para a raiz.");
    },
  });
}

function openFolderContextMenu(x, y, folder) {
  closeMoreMenu();
  const menu = els.noteContextMenu;
  menu.innerHTML = "";
  const addItem = (iconName, label, onClick, isDanger = false) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `menu-item${isDanger ? " menu-item-danger" : ""}`;
    btn.setAttribute("role", "menuitem");
    btn.innerHTML = `<span class="menu-item-icon">${icon(iconName, 15)}</span><span>${escapeHtml(label)}</span>`;
    btn.addEventListener("click", () => {
      closeNoteContextMenu();
      onClick();
    });
    menu.appendChild(btn);
  };

  addItem("plus", "Nova nota nesta pasta", async () => {
    state.activeFolder = folder;
    await createNoteAndFocus({ forceBlank: true });
  });
  addItem("folder-plus", "Nova subpasta…", () => openCreateFolderModal(folder));
  addItem("palette", "Ícone e cor da pasta…", () => openFolderStyleModal(folder));
  addItem("edit-3", "Renomear pasta…", () => openRenameFolderModal(folder));
  addItem("trash-2", "Excluir pasta", () => confirmDeleteFolder(folder), true);

  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, Math.max(10, window.innerWidth - rect.width - 12))}px`;
  menu.style.top = `${Math.min(y, Math.max(10, window.innerHeight - rect.height - 12))}px`;
}

function renderFoldersStrip() {
  els.foldersChips.innerHTML = "";

  const allChip = document.createElement("button");
  allChip.type = "button";
  allChip.className = `folder-chip${state.activeFolder === null && !state.onlyFavorites ? " is-active" : ""}`;
  allChip.innerHTML = `${icon("folder", 12)}<span>Todas</span>`;
  allChip.addEventListener("click", () => {
    state.activeFolder = null;
    state.onlyFavorites = false;
    renderFoldersStrip();
    renderNotesList();
  });
  els.foldersChips.appendChild(allChip);

  const favCount = state.notes.filter((n) => !n.trashed && n.favorite).length;
  const favChip = document.createElement("button");
  favChip.type = "button";
  favChip.className = `folder-chip${state.onlyFavorites ? " is-active" : ""}`;
  favChip.title = "Filtrar notas favoritas";
  favChip.innerHTML = `${icon("star", 12)}<span>Favoritas${favCount > 0 ? ` (${numberFmt.format(favCount)})` : ""}</span>`;
  favChip.addEventListener("click", () => {
    state.onlyFavorites = !state.onlyFavorites;
    if (state.onlyFavorites && state.collection === "trash") setCollection("all");
    renderFoldersStrip();
    renderNotesList();
  });
  els.foldersChips.appendChild(favChip);

  state.folders.forEach((folder) => {
    const fs = getFolderStyle(folder);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `folder-chip${state.activeFolder === folder ? " is-active" : ""}`;
    chip.title = folder;
    chip.innerHTML = `<span style="${fs.color ? `color:${fs.color}` : ""}">${icon(fs.icon, 12)}</span><span>${escapeHtml(folder.replaceAll("/", " / "))}</span>`;
    chip.addEventListener("click", () => {
      state.activeFolder = state.activeFolder === folder ? null : folder;
      if (state.collection === "trash") setCollection("all");
      renderFoldersStrip();
      renderNotesList();
    });
    chip.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openFolderContextMenu(e.clientX, e.clientY, folder);
    });
    chip.addEventListener("dragover", (e) => {
      if (!state.draggedNoteId) return;
      e.preventDefault();
      chip.classList.add("is-drag-over");
    });
    chip.addEventListener("dragleave", () => chip.classList.remove("is-drag-over"));
    chip.addEventListener("drop", (e) => {
      e.preventDefault();
      chip.classList.remove("is-drag-over");
      const nid = e.dataTransfer?.getData("text/plain") || state.draggedNoteId;
      if (nid) moveNoteToFolderDirect(nid, folder);
    });
    els.foldersChips.appendChild(chip);
  });
}

function openCreateFolderModal(parentPrefix = "") {
  openModal({
    title: "Nova pasta local",
    bodyHtml: `
      <p>Pastas são criadas diretamente no seu diretório local de notas. Use <code>/</code> para criar subpastas (ex.: Trabalho/Projetos).</p>
      <div class="field-block">
        <label for="new-folder-name" class="field-label">Caminho da pasta</label>
        <input type="text" id="new-folder-name" class="text-input" value="${escapeHtml(parentPrefix ? `${parentPrefix}/` : "")}" placeholder="Ex.: Trabalho/Projetos…" autocomplete="off">
        <p id="new-folder-err" class="field-error" hidden></p>
      </div>
    `,
    confirmLabel: "Criar pasta",
    onOpen: () => {
      const inp = $("new-folder-name");
      inp?.focus();
      if (inp && parentPrefix) inp.setSelectionRange(inp.value.length, inp.value.length);
    },
    onConfirm: async () => {
      const folder = ($("new-folder-name").value || "").trim();
      const errEl = $("new-folder-err");
      if (!folder) {
        errEl.textContent = "Digite o nome da pasta.";
        errEl.hidden = false;
        return false;
      }
      try {
        const res = await invoke("create_folder", { folder });
        state.folders = res.folders || [];
        state.expandedFolders.add(res.folder);
        renderFoldersStrip();
        renderNotesList();
        renderRightFileTree();
        showToast(`Pasta “${res.folder}” criada localmente.`);
        return true;
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
        return false;
      }
    },
  });
}

function openMoveNoteModal(noteId, currentFolder = "") {
  const optionsHtml = [
    `<option value="" ${currentFolder === "" ? "selected" : ""}>Pasta raiz</option>`,
    ...state.folders.map(
      (f) =>
        `<option value="${escapeHtml(f)}" ${currentFolder === f ? "selected" : ""}>${escapeHtml(
          f.replaceAll("/", " › ")
        )}</option>`
    ),
    `<option value="__new__">+ Criar nova pasta…</option>`,
  ].join("");

  openModal({
    title: "Mover ou criar pasta",
    bodyHtml: `
      <div class="field-block">
        <label for="move-folder-select" class="field-label">Pasta de destino</label>
        <select id="move-folder-select" class="select-input" style="width:100%;height:36px">${optionsHtml}</select>
        <input type="text" id="move-folder-custom" class="text-input" placeholder="Nome da nova pasta (ex.: Estudos/Rust)" autocomplete="off" hidden style="margin-top:8px">
        <p id="move-folder-err" class="field-error" hidden></p>
      </div>
    `,
    confirmLabel: "Mover nota",
    onOpen: () => {
      const sel = $("move-folder-select");
      const customInp = $("move-folder-custom");
      const syncNewField = () => {
        const isNew = sel?.value === "__new__";
        if (customInp) {
          customInp.hidden = !isNew;
          if (isNew) customInp.focus();
        }
      };
      sel?.addEventListener("change", syncNewField);
      syncNewField();
    },
    onConfirm: async () => {
      const selVal = $("move-folder-select").value;
      const custom = ($("move-folder-custom").value || "").trim();
      const errEl = $("move-folder-err");
      if (selVal === "__new__" && !custom) {
        errEl.textContent = "Digite o nome da nova pasta.";
        errEl.hidden = false;
        return false;
      }
      const target = selVal === "__new__" ? custom : selVal;
      try {
        await flushSave();
        if (selVal === "__new__") {
          await invoke("create_folder", { folder: target });
        }
        const res = await invoke("move_note", { id: noteId, folder: target });
        state.notes = res.notes;
        state.folders = res.folders || [];
        state.stats = res.stats;
        if (state.activeNote && state.activeNote.id === noteId) {
          state.activeNote.folder = res.meta.folder;
        }
        if (res.meta.folder) state.expandedFolders.add(res.meta.folder);
        renderFoldersStrip();
        renderNotesList();
        renderActiveView();
        showToast(
          res.meta.folder
            ? `Nota movida para ${res.meta.folder.replaceAll("/", " › ")}.`
            : "Nota movida para a pasta raiz."
        );
        return true;
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
        return false;
      }
    },
  });
}

function normalizeSearchText(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function renderTopBreadcrumb() {
  const box = els.toolbarBreadcrumb;
  box.innerHTML = "";
  const sep = () => {
    const s = document.createElement("span");
    s.className = "crumb-sep";
    s.innerHTML = icon("chevron-right", 13);
    return s;
  };

  if (state.view === "settings") {
    const cur = document.createElement("span");
    cur.className = "crumb-current";
    const sq = state.settingsSearch.trim();
    if (sq) {
      cur.textContent = `Busca: “${sq}”`;
    } else {
      const sec = SETTINGS_SECTIONS.find((s) => s.id === state.activeSettingsSection);
      cur.textContent = sec ? sec.fullLabel : "Atalho";
    }
    box.appendChild(cur);
    return;
  }

  const n = state.activeNote;
  if (!n || state.showHomepage) {
    const cur = document.createElement("span");
    cur.className = "crumb-current";
    cur.textContent = "Hub";
    box.appendChild(cur);
    return;
  }

  if (n.folder) {
    const parts = n.folder.split("/").filter(Boolean);
    const leaf = parts[parts.length - 1];
    const folderBtn = document.createElement("button");
    folderBtn.type = "button";
    folderBtn.className = "crumb-btn";
    folderBtn.innerHTML = `${icon("folder", 12)}<span>${escapeHtml(leaf)}</span>`;
    folderBtn.title = `Pasta local: ${n.folder}`;
    folderBtn.addEventListener("click", () => {
      state.activeFolder = n.folder;
      renderFoldersStrip();
      renderNotesList();
    });
    box.append(folderBtn, sep());
  }

  const cur = document.createElement("span");
  cur.className = "crumb-current";
  cur.textContent = n.title || "Nota sem título";
  cur.title = n.folder ? `${n.folder}/${cur.textContent}` : cur.textContent;
  box.appendChild(cur);
}

function renderDocPathControl(note) {
  const box = els.docPathControl;
  box.innerHTML = "";
  if (!note) return;

  if (note.folder) {
    const parts = note.folder.split("/").filter(Boolean);
    let acc = "";
    parts.forEach((seg, idx) => {
      acc = acc ? `${acc}/${seg}` : seg;
      const targetPath = acc;
      if (idx > 0) {
        const s = document.createElement("span");
        s.className = "crumb-sep";
        s.innerHTML = icon("chevron-right", 12);
        box.appendChild(s);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "path-segment-btn";
      btn.innerHTML = `${idx === 0 ? icon("folder", 12) : ""}<span>${escapeHtml(seg)}</span>`;
      btn.title = `Pasta local: ${targetPath} — clique para mover`;
      btn.addEventListener("click", () => openMoveNoteModal(note.id, note.folder));
      box.appendChild(btn);
    });
  } else if (!note.trashed) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "path-segment-btn";
    btn.innerHTML = `${icon("folder", 12)}<span>Pasta raiz</span>`;
    btn.title = "Organizar esta nota em uma pasta local";
    btn.addEventListener("click", () => openMoveNoteModal(note.id, ""));
    box.appendChild(btn);
  }
}

// ============================================================================
// Note List Rendering (With Folder Filter, Quick Actions & Context Menu)
// ============================================================================

function updateSearchPlaceholder() {
  if (!els.searchInput) return;
  if (state.collection === "trash") {
    els.searchInput.placeholder = "Buscar na lixeira";
  } else if (state.onlyFavorites) {
    els.searchInput.placeholder = "Buscar em favoritas";
  } else if (state.activeFolder) {
    els.searchInput.placeholder = `Buscar em ${state.activeFolder.replaceAll("/", " › ")}`;
  } else if (state.collection === "pinned") {
    els.searchInput.placeholder = "Buscar em fixadas";
  } else {
    els.searchInput.placeholder = "Buscar";
  }
}

function getFilteredNotes() {
  const q = normalizeSearchText(state.search.trim());
  return state.notes.filter((n) => {
    // Hide automatic Calendar backup copies whenever their primary note is still available
    if (n.calendar_backup_of && isPrimaryNoteAvailable(n.calendar_backup_of)) {
      return false;
    }
    if (state.collection === "trash") {
      if (!n.trashed) return false;
    } else if (state.collection === "pinned") {
      if (n.trashed || !n.pinned) return false;
    } else {
      if (n.trashed) return false;
    }

    if (state.collection !== "trash" && state.onlyFavorites && !n.favorite) {
      return false;
    }

    if (state.collection !== "trash" && state.activeFolder !== null) {
      const f = n.folder || "";
      if (f !== state.activeFolder && !f.startsWith(`${state.activeFolder}/`)) {
        return false;
      }
    }

    // Day notes are browsed in the Agenda tab (search, folders and pins still find them)
    if (
      !q &&
      state.collection === "all" &&
      !state.onlyFavorites &&
      state.activeFolder === null &&
      n.calendar_date &&
      n.folder === CALENDAR_FOLDER &&
      !n.pinned
    ) {
      return false;
    }

    if (!q) return true;
    return (
      normalizeSearchText(n.title).includes(q) ||
      normalizeSearchText(n.folder || "").includes(q) ||
      (!n.locked && normalizeSearchText(n.excerpt).includes(q))
    );
  });
}

// ============================================================================
// Multi-Select Notes & Batch Operations
// ============================================================================

function renderBatchBar() {
  const visibleIds = new Set(getFilteredNotes().map((n) => n.id));
  for (const id of Array.from(state.selectedIds)) {
    if (!visibleIds.has(id)) state.selectedIds.delete(id);
  }
  const count = state.selectedIds.size;
  const active = state.selectMode || count > 0;

  if (els.btnSelectMode) {
    els.btnSelectMode.setAttribute("aria-pressed", String(active));
    els.btnSelectMode.classList.toggle("is-active", active);
  }

  const topSlot = $("sidebar-top-slot");
  const wasSelectMode = els.notesList?.classList.contains("is-select-mode");
  if (topSlot) topSlot.classList.toggle("is-selecting", active);
  if (els.notesList) {
    els.notesList.classList.toggle("is-select-mode", active);
    if (active && !wasSelectMode) {
      els.notesList.classList.add("is-entering-select");
      setTimeout(() => els.notesList?.classList.remove("is-entering-select"), 220);
    }
  }
  if (!els.batchBar) return;
  els.batchBar.setAttribute("aria-hidden", String(!active));
  if (!active) return;

  els.batchCount.textContent =
    count === 0
      ? "Selecione notas"
      : count === 1
        ? "1 selecionada"
        : `${numberFmt.format(count)} selecionadas`;

  const isTrash = state.collection === "trash";
  els.batchActionsNormal.hidden = isTrash;
  els.batchActionsTrash.hidden = !isTrash;

  els.batchBar.querySelectorAll("[data-batch]").forEach((btn) => {
    btn.disabled = count === 0;
  });
}

function toggleSelectMode(force = null) {
  const next = force !== null ? force : !(state.selectMode || state.selectedIds.size > 0);
  state.selectMode = next;
  if (!next) {
    state.selectedIds.clear();
  }
  renderBatchBar();
  renderNotesList();
}

function clearNoteSelection() {
  state.selectMode = false;
  state.selectedIds.clear();
  renderBatchBar();
  renderNotesList();
}

function syncSelectedNoteCardsInPlace() {
  if (!els.notesList) return false;
  const checks = els.notesList.querySelectorAll(".note-card[data-note-id] .note-select-check");
  if (checks.length === 0) return false;
  els.notesList.querySelectorAll(".note-card[data-note-id]").forEach((card) => {
    const nid = card.dataset.noteId;
    const isChecked = state.selectedIds.has(nid);
    card.classList.toggle("is-checked", isChecked);
    const btn = card.querySelector(".note-select-check");
    if (btn) {
      btn.classList.toggle("is-checked", isChecked);
      btn.setAttribute("aria-pressed", String(isChecked));
      btn.innerHTML = isChecked ? icon("check", 11) : "";
    }
  });
  return true;
}

function toggleNoteSelection(id) {
  if (state.selectedIds.has(id)) {
    state.selectedIds.delete(id);
  } else {
    state.selectedIds.add(id);
  }
  state.lastClickedNoteId = id;
  renderBatchBar();
  if (!syncSelectedNoteCardsInPlace()) {
    renderNotesList();
  }
}

function selectRangeTo(targetId) {
  const list = getFilteredNotes();
  const fromIdx = list.findIndex((n) => n.id === state.lastClickedNoteId);
  const toIdx = list.findIndex((n) => n.id === targetId);
  if (fromIdx === -1 || toIdx === -1) {
    toggleNoteSelection(targetId);
    return;
  }
  const [lo, hi] = fromIdx < toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx];
  for (let i = lo; i <= hi; i++) {
    state.selectedIds.add(list[i].id);
  }
  state.selectMode = true;
  state.lastClickedNoteId = targetId;
  renderBatchBar();
  if (!syncSelectedNoteCardsInPlace()) {
    renderNotesList();
  }
}

function openBatchMoveModal(ids) {
  const optionsHtml = [
    `<option value="">Pasta raiz</option>`,
    ...state.folders.map(
      (f) => `<option value="${escapeHtml(f)}">${escapeHtml(f.replaceAll("/", " › "))}</option>`
    ),
    `<option value="__new__">+ Criar nova pasta…</option>`,
  ].join("");

  openModal({
    title: `Mover ${ids.length} ${ids.length === 1 ? "nota" : "notas"} ou criar pasta`,
    bodyHtml: `
      <div class="field-block">
        <label for="batch-move-select" class="field-label">Pasta de destino</label>
        <select id="batch-move-select" class="select-input" style="width:100%;height:36px">${optionsHtml}</select>
        <input type="text" id="batch-move-custom" class="text-input" placeholder="Nome da nova pasta (ex.: Trabalho/Projetos)" autocomplete="off" hidden style="margin-top:8px">
        <p id="batch-move-err" class="field-error" hidden></p>
      </div>
    `,
    confirmLabel: "Mover selecionadas",
    onOpen: () => {
      const sel = $("batch-move-select");
      const customInp = $("batch-move-custom");
      const syncNewField = () => {
        const isNew = sel?.value === "__new__";
        if (customInp) {
          customInp.hidden = !isNew;
          if (isNew) customInp.focus();
        }
      };
      sel?.addEventListener("change", syncNewField);
      syncNewField();
    },
    onConfirm: async () => {
      const selVal = $("batch-move-select").value;
      const custom = ($("batch-move-custom").value || "").trim();
      const errEl = $("batch-move-err");
      if (selVal === "__new__" && !custom) {
        errEl.textContent = "Digite o nome da nova pasta.";
        errEl.hidden = false;
        return false;
      }
      const target = selVal === "__new__" ? custom : selVal;
      try {
        if (selVal === "__new__") {
          await invoke("create_folder", { folder: target });
        }
        await runBatchAction("move", { folder: target, idsOverride: ids });
        if (target) state.expandedFolders.add(target);
        return true;
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
        return false;
      }
    },
  });
}

async function runBatchAction(rawAction, opts = {}) {
  const ids = opts.idsOverride ? [...opts.idsOverride] : Array.from(state.selectedIds);
  if (ids.length === 0) return;

  if (rawAction === "move" && opts.folder === undefined) {
    openBatchMoveModal(ids);
    return;
  }

  if (rawAction === "trash" && !opts.confirmed) {
    openModal({
      title: `Excluir ${ids.length} ${ids.length === 1 ? "nota" : "notas"}?`,
      bodyHtml: `<p>${
        ids.length === 1
          ? "A nota selecionada será movida para a lixeira."
          : `As ${ids.length} notas selecionadas serão movidas para a lixeira.`
      }</p>`,
      confirmLabel: "Mover para a lixeira",
      confirmClass: "btn-danger",
      onConfirm: async () => {
        await runBatchAction("trash", { confirmed: true, idsOverride: ids });
      },
    });
    return;
  }

  if (rawAction === "delete" && !opts.confirmed) {
    openModal({
      title: `Excluir ${ids.length} ${ids.length === 1 ? "nota" : "notas"} permanentemente?`,
      bodyHtml:
        "<p>Os arquivos Markdown selecionados serão removidos permanentemente do seu computador. Esta ação não pode ser desfeita.</p>",
      confirmLabel: "Excluir permanentemente",
      confirmClass: "btn-danger",
      onConfirm: async () => {
        await runBatchAction("delete", { confirmed: true, idsOverride: ids });
      },
    });
    return;
  }

  const selectedMetas = state.notes.filter((n) => ids.includes(n.id));
  let action = rawAction;
  if (rawAction === "favorite" && selectedMetas.length > 0 && selectedMetas.every((n) => n.favorite)) {
    action = "unfavorite";
  } else if (rawAction === "pin" && selectedMetas.length > 0 && selectedMetas.every((n) => n.pinned)) {
    action = "unpin";
  } else if (rawAction === "lock" && selectedMetas.length > 0 && selectedMetas.every((n) => n.locked)) {
    action = "unlock";
  }

  await flushSave();

  const payload = { ids, action };
  if (opts.folder !== undefined) payload.folder = opts.folder;
  if (opts.password) payload.password = opts.password;

  try {
    const res = await invoke("batch_action", payload);
    state.notes = res.notes;
    state.folders = res.folders || state.folders;
    state.stats = res.stats;
    if (res.vaultUnlocked !== undefined) state.vaultUnlocked = Boolean(res.vaultUnlocked);
    if (res.config && action === "delete") {
      state.config = res.config;
      applyConfigToDOM();
    }

    if (action === "trash" || action === "delete") {
      state.openTabIds = state.openTabIds.filter((tid) => !ids.includes(tid));
    }

    clearNoteSelection();
    renderFoldersStrip();
    renderStorageStats();

    if (state.activeNote && ids.includes(state.activeNote.id)) {
      if (action === "trash" || action === "delete") {
        const nextList = getFilteredNotes();
        if (nextList.length > 0) await selectNote(nextList[0].id);
        else {
          state.activeNote = null;
          renderNotesList();
          renderActiveView();
        }
      } else {
        await selectNote(state.activeNote.id, false, { skipHistory: true, keepSidebar: true });
      }
    } else {
      renderNotesList();
      renderActiveView();
    }
    renderTopTabs();

    const labels = {
      favorite: "favoritada(s)",
      unfavorite: "removida(s) dos favoritos",
      pin: "fixada(s)",
      unpin: "desafixada(s)",
      lock: "protegida(s) com senha",
      unlock: "desprotegida(s)",
      move: "movida(s)",
      trash: "movida(s) para a lixeira",
      restore: "restaurada(s)",
      delete: "excluída(s) permanentemente",
    };
    const n = res.affected || ids.length;
    showToast(`${numberFmt.format(n)} ${n === 1 ? "nota" : "notas"} ${labels[action] || "atualizada(s)"}.`);
  } catch (err) {
    if (err.message === "VAULT_NOT_CONFIGURED") {
      openVaultSetupModal(() => runBatchAction(action, { ...opts, idsOverride: ids }));
    } else if (err.message === "VAULT_LOCKED") {
      openVaultUnlockPrompt(
        (password) => runBatchAction(action, { ...opts, password, idsOverride: ids }),
        action === "unlock"
          ? "Digite a senha do cofre para remover a proteção das notas selecionadas."
          : "Digite a senha do cofre para proteger as notas selecionadas."
      );
    } else {
      showToast(err.message);
      throw err;
    }
  }
}

function attachTouchLongPressMultiSelect(el, noteId, onSuppressClick) {
  let pressTimer = null;
  let startX = 0;
  let startY = 0;

  const cancel = () => {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  };

  el.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) {
        cancel();
        return;
      }
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      cancel();
      pressTimer = setTimeout(() => {
        pressTimer = null;
        if (onSuppressClick) onSuppressClick();
        try {
          navigator.vibrate?.(15);
        } catch {}
        state.selectMode = true;
        if (state.selectedIds.has(noteId)) state.selectedIds.delete(noteId);
        else state.selectedIds.add(noteId);
        state.lastClickedNoteId = noteId;
        renderBatchBar();
        renderNotesList();
      }, 440);
    },
    { passive: true }
  );

  el.addEventListener(
    "touchmove",
    (e) => {
      if (!pressTimer || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (Math.hypot(t.clientX - startX, t.clientY - startY) > 10) {
        cancel();
      }
    },
    { passive: true }
  );
  el.addEventListener("touchend", cancel, { passive: true });
  el.addEventListener("touchcancel", cancel, { passive: true });
}

function buildNoteCardElement(n) {
  const card = document.createElement("div");
  card.className = "note-card";
  const selected = Boolean(state.activeNote && state.activeNote.id === n.id);
  const checked = state.selectedIds.has(n.id);
  const multiActive = state.selectMode || state.selectedIds.size > 0;
  card.classList.toggle("is-selected", selected);
  card.classList.toggle("is-checked", checked);
  if (state.justAddedNoteId && state.justAddedNoteId === n.id) {
    card.classList.add("is-entering");
  }
  if (state.justFavoritedNoteId && state.justFavoritedNoteId === n.id) {
    card.classList.add("is-favoriting");
  }
  card.dataset.noteId = n.id;
  card.draggable = !n.trashed;
  card.addEventListener("dragstart", (e) => {
    state.draggedNoteId = n.id;
    state.draggedNoteFolder = n.folder || "";
    state.dragReorderedLive = false;
    card.classList.add("is-dragging");
    e.dataTransfer?.setData("text/plain", n.id);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  });
  card.addEventListener("dragend", () => {
    const draggedId = state.draggedNoteId;
    const folderKey = state.draggedNoteFolder || "";
    const didLiveReorder = Boolean(state.dragReorderedLive);
    state.draggedNoteId = null;
    state.draggedNoteFolder = null;
    state.dragReorderedLive = false;
    card.classList.remove("is-dragging");
    document.querySelectorAll(".is-drag-over, .is-drop-before, .is-drop-after").forEach((el) => {
      el.classList.remove("is-drag-over", "is-drop-before", "is-drop-after");
    });
    // Persist live-reordered DOM order immediately in background
    if (didLiveReorder && draggedId && els.notesList) {
      const ids = Array.from(els.notesList.querySelectorAll(".note-card[data-note-id]"))
        .map((el) => el.dataset.noteId)
        .filter((id) => {
          const item = state.notes.find((x) => x.id === id);
          return item && (item.folder || "") === folderKey;
        });
      if (ids.length > 0) {
        const nextOrder = { ...(state.config?.note_custom_order || {}), [folderKey]: ids };
        if (state.config) state.config.note_custom_order = nextOrder;
        patchConfig({ note_custom_order: nextOrder });
      }
    }
  });
  card.addEventListener("dragover", (e) => {
    if (!state.draggedNoteId || state.draggedNoteId === n.id) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    const rect = card.getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    const draggedNote = state.notes.find((x) => x.id === state.draggedNoteId);
    const sameFolder = draggedNote && (draggedNote.folder || "") === (n.folder || "");
    const draggedEl = els.notesList?.querySelector(`.note-card[data-note-id="${CSS.escape(state.draggedNoteId)}"]`);

    if (sameFolder && draggedEl && draggedEl.parentNode === card.parentNode) {
      // Instant live DOM preview with smooth FLIP transition!
      const refNode = after ? card.nextSibling : card;
      if (refNode !== draggedEl && draggedEl.nextSibling !== refNode) {
        const siblings = Array.from(card.parentNode.querySelectorAll(".note-card[data-note-id]"));
        const beforeTops = new Map(siblings.map((el) => [el, el.getBoundingClientRect().top]));
        card.parentNode.insertBefore(draggedEl, refNode);
        siblings.forEach((el) => {
          if (el === draggedEl) return;
          const oldTop = beforeTops.get(el);
          const dy = oldTop - el.getBoundingClientRect().top;
          if (Math.abs(dy) >= 1) {
            el.style.transition = "none";
            el.style.transform = `translateY(${dy}px)`;
            el.getBoundingClientRect();
            el.style.transition = "transform 160ms cubic-bezier(0.22, 1, 0.36, 1)";
            el.style.transform = "translateY(0)";
            setTimeout(() => { el.style.transition = ""; el.style.transform = ""; }, 180);
          }
        });
        state.dragReorderedLive = true;
      }
      card.classList.remove("is-drop-before", "is-drop-after");
    } else {
      card.classList.toggle("is-drop-before", !after);
      card.classList.toggle("is-drop-after", after);
    }
  });
  card.addEventListener("dragleave", () => {
    card.classList.remove("is-drop-before", "is-drop-after");
  });
  card.addEventListener("drop", (e) => {
    const draggedId = e.dataTransfer?.getData("text/plain") || state.draggedNoteId;
    if (!draggedId || draggedId === n.id) return;
    e.preventDefault();
    const rect = card.getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    card.classList.remove("is-drop-before", "is-drop-after");
    const draggedNote = state.notes.find((x) => x.id === draggedId);
    if (draggedNote && (draggedNote.folder || "") !== (n.folder || "")) {
      state.dragReorderedLive = false;
      moveNoteToFolderDirect(draggedId, n.folder || "");
    } else if (!state.dragReorderedLive) {
      reorderNoteInFolder(draggedId, n.id, n.folder || "", after);
    }
  });

  let suppressNextClick = false;
  attachTouchLongPressMultiSelect(card, n.id, () => {
    suppressNextClick = true;
  });

  let checkBtn = null;
  if (multiActive) {
    checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = `note-select-check${checked ? " is-checked" : ""}`;
    checkBtn.setAttribute("aria-label", checked ? `Desmarcar ${n.title}` : `Selecionar ${n.title}`);
    checkBtn.setAttribute("aria-pressed", String(checked));
    checkBtn.innerHTML = checked ? icon("check", 11) : "";
    checkBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.shiftKey && state.lastClickedNoteId) selectRangeTo(n.id);
      else toggleNoteSelection(n.id);
    });
  }

  const mainBtn = document.createElement("button");
  mainBtn.type = "button";
  mainBtn.className = `note-card-main${n.calendar_date ? " has-cal-badge" : ""}`;
  mainBtn.setAttribute("role", "option");
  mainBtn.setAttribute("aria-selected", String(selected || checked));

  const head = document.createElement("div");
  head.className = "note-item-head";

  if (n.icon) {
    const em = document.createElement("span");
    em.className = "note-item-emoji";
    em.innerHTML = renderNoteIconHtml(n.icon, 14);
    head.appendChild(em);
  }

  const colorMeta = getNoteColorMeta(n.color);
  if (colorMeta) {
    const dot = document.createElement("span");
    dot.className = "note-card-color-dot";
    dot.style.backgroundColor = colorMeta.dot;
    dot.title = `Cor: ${colorMeta.name}`;
    head.appendChild(dot);
  }

  const title = document.createElement("span");
  title.className = "note-item-title truncate";
  title.textContent = n.title || "Nota sem título";
  head.appendChild(title);

  if (n.pinned || n.favorite || n.locked) {
    const badges = document.createElement("span");
    badges.className = "note-item-badges";
    const parts = [];
    if (n.pinned) parts.push(`<span class="pin-badge" title="Fixada">${icon("pin", 11)}</span>`);
    if (n.favorite) parts.push(`<span class="fav-badge" title="Favorita">${icon("star", 11, "star-badge-filled")}</span>`);
    if (n.locked) parts.push(`<span class="lock-badge" title="Trancada">${icon("lock", 11)}</span>`);
    badges.innerHTML = parts.join("");
    head.appendChild(badges);
  }

  const excerpt = document.createElement("span");
  excerpt.className = "note-item-excerpt truncate";
  excerpt.textContent = n.excerpt;

  const foot = document.createElement("div");
  foot.className = "note-item-foot";

  const date = document.createElement("span");
  date.className = "note-item-date";
  date.textContent = formatRelativeDate(n.updated_at);
  foot.appendChild(date);

  const showFolderInDateMode = (state.config?.note_sort_mode || "recent") === "date";
  if (n.folder || showFolderInDateMode) {
    const folderTag = document.createElement("span");
    folderTag.className = "note-item-folder truncate";
    const fLabel = n.folder ? n.folder.replaceAll("/", " / ") : "Raiz";
    const fStyle = n.folder ? getFolderStyle(n.folder) : { icon: "folder", color: "" };
    folderTag.innerHTML = `<span style="${fStyle.color ? `color:${fStyle.color}` : ""}">${icon(fStyle.icon, 11)}</span><span class="truncate">${escapeHtml(
      fLabel
    )}</span>`;
    foot.appendChild(folderTag);
  }

  if (n.calendar_date) {
    const parts = formatCalendarDateParts(n.calendar_date);
    const calBox = document.createElement("div");
    calBox.className = "note-cal-badge";
    calBox.title = formatCalendarDateLong(n.calendar_date);
    calBox.innerHTML = `<span class="note-cal-day">${parts.day}</span><span class="note-cal-month">${parts.monthShort}</span>`;
    const bodyCol = document.createElement("div");
    bodyCol.className = "note-card-col";
    bodyCol.append(head, excerpt, foot);
    mainBtn.append(calBox, bodyCol);
  } else {
    mainBtn.append(head, excerpt, foot);
  }
  mainBtn.addEventListener("click", (e) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      e.preventDefault();
      return;
    }
    if (e.shiftKey && state.lastClickedNoteId) {
      e.preventDefault();
      selectRangeTo(n.id);
      return;
    }
    if (e.ctrlKey || e.metaKey || state.selectMode) {
      e.preventDefault();
      state.selectMode = true;
      toggleNoteSelection(n.id);
      return;
    }
    state.lastClickedNoteId = n.id;
    selectNote(n.id);
  });

  const actions = document.createElement("div");
  actions.className = "note-card-actions";

  if (n.trashed) {
    const restoreBtn = document.createElement("button");
    restoreBtn.type = "button";
    restoreBtn.className = "note-quick-btn";
    restoreBtn.setAttribute("aria-label", `Restaurar nota ${n.title}`);
    restoreBtn.title = "Restaurar nota";
    restoreBtn.innerHTML = icon("rotate-ccw", 13);
    restoreBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      restoreNoteById(n.id);
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "note-quick-btn is-danger";
    delBtn.setAttribute("aria-label", `Excluir permanentemente ${n.title}`);
    delBtn.title = "Excluir permanentemente";
    delBtn.innerHTML = icon("trash-2", 13);
    delBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      confirmPermanentDelete(n.id);
    });

    actions.append(restoreBtn, delBtn);
  } else {
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "note-quick-btn";
    moreBtn.setAttribute("aria-label", `Opções de ${n.title || "nota"}`);
    moreBtn.title = "Opções da nota";
    moreBtn.innerHTML = icon("ellipsis", 15);
    moreBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const rect = moreBtn.getBoundingClientRect();
      openNoteContextMenu(rect.right, rect.bottom + 4, n);
    });
    actions.append(moreBtn);
  }

  card.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openNoteContextMenu(e.clientX, e.clientY, n);
  });

  if (checkBtn) {
    card.append(mainBtn, checkBtn);
  } else {
    card.append(mainBtn, actions);
  }
  return card;
}

function sortNotesForDisplay(notes, folderKey = "") {
  const sortMode = state.config?.note_sort_mode === "date" ? "date" : "recent";
  const copy = [...notes];
  if (sortMode === "date") {
    copy.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
    return copy;
  }
  const customIds = state.config?.note_custom_order?.[folderKey || ""];
  if (!Array.isArray(customIds) || customIds.length === 0) {
    copy.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
    return copy;
  }
  const rank = new Map(customIds.map((id, idx) => [id, idx]));
  copy.sort((a, b) => {
    const ra = rank.has(a.id) ? rank.get(a.id) : -1;
    const rb = rank.has(b.id) ? rank.get(b.id) : -1;
    // Newer unlisted notes stay on top
    if (ra === -1 && rb === -1) {
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    }
    if (ra === -1) return -1;
    if (rb === -1) return 1;
    return ra - rb;
  });
  return copy;
}

function buildFolderTreeModel(notes) {
  const root = { name: "", path: "", subfolders: new Map(), notes: [] };
  const ensureFolder = (folderPath) => {
    if (!folderPath) return root;
    const parts = folderPath.split("/").filter(Boolean);
    let node = root;
    let acc = "";
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      if (!node.subfolders.has(part)) {
        node.subfolders.set(part, { name: part, path: acc, subfolders: new Map(), notes: [] });
      }
      node = node.subfolders.get(part);
    }
    return node;
  };
  (state.folders || []).forEach((f) => ensureFolder(f));
  notes.forEach((n) => {
    const target = ensureFolder(n.folder || "");
    target.notes.push(n);
  });
  return root;
}

function countTreeNotes(node) {
  let count = node.notes.length;
  node.subfolders.forEach((sub) => {
    count += countTreeNotes(sub);
  });
  return count;
}

function renderSidebarHierarchyTree(treeRoot, frag) {
  const renderFolderNode = (node) => {
    const group = document.createElement("div");
    group.className = "folder-tree-group";

    const expanded = state.expandedFolders.has(node.path) || state.activeFolder === node.path;
    const fs = getFolderStyle(node.path);
    const total = countTreeNotes(node);

    const row = document.createElement("button");
    row.type = "button";
    row.className = `folder-row${expanded ? " is-expanded" : ""}${state.activeFolder === node.path ? " is-active" : ""}`;
    row.innerHTML = `
      <span class="folder-row-chevron">${icon("chevron-right", 12)}</span>
      <span class="folder-row-icon" style="${fs.color ? `color:${fs.color}` : ""}">${icon(fs.icon, 14)}</span>
      <span class="folder-row-name truncate">${escapeHtml(node.name)}</span>
      <span class="count-badge">${numberFmt.format(total)}</span>
    `;
    row.addEventListener("click", () => {
      if (state.expandedFolders.has(node.path)) state.expandedFolders.delete(node.path);
      else state.expandedFolders.add(node.path);
      renderNotesList();
    });
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openFolderContextMenu(e.clientX, e.clientY, node.path);
    });
    row.addEventListener("dragover", (e) => {
      if (!state.draggedNoteId) return;
      e.preventDefault();
      row.classList.add("is-drag-over");
    });
    row.addEventListener("dragleave", () => row.classList.remove("is-drag-over"));
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      row.classList.remove("is-drag-over");
      const nid = e.dataTransfer?.getData("text/plain") || state.draggedNoteId;
      if (nid) moveNoteToFolderDirect(nid, node.path);
    });
    group.appendChild(row);

    const children = document.createElement("div");
    children.className = "folder-row-children";
    children.hidden = !expanded;

    const sortedSubs = Array.from(node.subfolders.values()).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    sortedSubs.forEach((sub) => children.appendChild(renderFolderNode(sub)));
    sortNotesForDisplay(node.notes, node.path).forEach((n) => children.appendChild(buildNoteCardElement(n)));

    group.appendChild(children);
    return group;
  };

  const topFolders = Array.from(treeRoot.subfolders.values())
    // The Calendar folder lives in the Agenda tab; list it here only if it holds other notes
    .filter((sub) => sub.path !== CALENDAR_FOLDER || countTreeNotes(sub) > 0)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  topFolders.forEach((sub) => frag.appendChild(renderFolderNode(sub)));

  const rootNotes = sortNotesForDisplay(treeRoot.notes, "");
  if (rootNotes.length > 0 && topFolders.length > 0) {
    const head = document.createElement("div");
    head.className = "notes-section-head";
    head.innerHTML = `<span>Notas na raiz</span><span class="count-badge">${numberFmt.format(rootNotes.length)}</span>`;
    frag.appendChild(head);
  }
  rootNotes.forEach((n) => frag.appendChild(buildNoteCardElement(n)));
}

function renderRightFileTree() {
  if (!els.rightFileTree) return;
  const activeNotes = state.notes.filter((n) => !n.trashed);
  if (els.treeRootCount) {
    els.treeRootCount.textContent = numberFmt.format(activeNotes.length);
  }
  const tree = buildFolderTreeModel(activeNotes);
  els.rightFileTree.innerHTML = "";
  const frag = document.createDocumentFragment();

  const rootDrop = document.createElement("div");
  rootDrop.className = "tree-root-drop";
  rootDrop.innerHTML = `${icon("folder", 12)}<span>Arraste aqui para mover para a Raiz</span>`;
  rootDrop.addEventListener("dragover", (e) => {
    if (!state.draggedNoteId) return;
    e.preventDefault();
    rootDrop.classList.add("is-drag-over");
  });
  rootDrop.addEventListener("dragleave", () => rootDrop.classList.remove("is-drag-over"));
  rootDrop.addEventListener("drop", (e) => {
    e.preventDefault();
    rootDrop.classList.remove("is-drag-over");
    const nid = e.dataTransfer?.getData("text/plain") || state.draggedNoteId;
    if (nid) moveNoteToFolderDirect(nid, "");
  });
  frag.appendChild(rootDrop);

  const renderTreeFolder = (node) => {
    const wrap = document.createElement("div");
    wrap.className = "tree-folder-node";
    const expanded = state.expandedFolders.has(node.path) || (state.activeNote?.folder || "") === node.path;
    const fs = getFolderStyle(node.path);

    const row = document.createElement("button");
    row.type = "button";
    row.className = `tree-folder-row${expanded ? " is-expanded" : ""}`;
    row.innerHTML = `
      <span class="folder-row-chevron">${icon("chevron-right", 11)}</span>
      <span style="${fs.color ? `color:${fs.color}` : ""}">${icon(fs.icon, 13)}</span>
      <span class="truncate" style="flex:1 1 auto">${escapeHtml(node.name)}</span>
      <span class="count-badge">${numberFmt.format(countTreeNotes(node))}</span>
    `;
    row.addEventListener("click", () => {
      if (state.expandedFolders.has(node.path)) state.expandedFolders.delete(node.path);
      else state.expandedFolders.add(node.path);
      renderRightFileTree();
    });
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openFolderContextMenu(e.clientX, e.clientY, node.path);
    });
    row.addEventListener("dragover", (e) => {
      if (!state.draggedNoteId) return;
      e.preventDefault();
      row.classList.add("is-drag-over");
    });
    row.addEventListener("dragleave", () => row.classList.remove("is-drag-over"));
    row.addEventListener("drop", (e) => {
      e.preventDefault();
      row.classList.remove("is-drag-over");
      const nid = e.dataTransfer?.getData("text/plain") || state.draggedNoteId;
      if (nid) moveNoteToFolderDirect(nid, node.path);
    });
    wrap.appendChild(row);

    const children = document.createElement("div");
    children.className = "tree-folder-children";
    children.hidden = !expanded;
    Array.from(node.subfolders.values())
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
      .forEach((sub) => children.appendChild(renderTreeFolder(sub)));
    sortNotesForDisplay(node.notes, node.path).forEach((n) => children.appendChild(buildTreeNoteRow(n)));
    wrap.appendChild(children);
    return wrap;
  };

  const buildTreeNoteRow = (n) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tree-note-row${state.activeNote?.id === n.id ? " is-active" : ""}`;
    btn.draggable = true;
    btn.innerHTML = `${icon(n.locked ? "lock" : "file-text", 12)}<span class="truncate">${escapeHtml(n.title || "Nota sem título")}</span>`;
    btn.addEventListener("click", () => selectNote(n.id));
    btn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openNoteContextMenu(e.clientX, e.clientY, n);
    });
    btn.addEventListener("dragstart", (e) => {
      state.draggedNoteId = n.id;
      e.dataTransfer?.setData("text/plain", n.id);
    });
    btn.addEventListener("dragend", () => {
      state.draggedNoteId = null;
      document.querySelectorAll(".is-drag-over").forEach((el) => el.classList.remove("is-drag-over"));
    });
    return btn;
  };

  Array.from(tree.subfolders.values())
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    .forEach((sub) => frag.appendChild(renderTreeFolder(sub)));

  sortNotesForDisplay(tree.notes, "").forEach((n) => frag.appendChild(buildTreeNoteRow(n)));
  els.rightFileTree.appendChild(frag);
}

function groupNotesIntoSections(notes) {
  if (state.search.trim()) {
    return [{ label: "Resultados", items: notes }];
  }
  if (state.collection === "trash") {
    return [{ label: null, items: notes }];
  }
  if (state.collection === "pinned") {
    return [{ label: "Fixadas", items: notes }];
  }

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const sevenDaysAgo = startOfToday - 6 * 86400000;

  const pinned = [];
  const today = [];
  const recent = [];
  const older = [];

  notes.forEach((n) => {
    if (n.pinned) {
      pinned.push(n);
      return;
    }
    const ts = new Date(n.updated_at).getTime();
    if (!Number.isNaN(ts) && ts >= startOfToday) today.push(n);
    else if (!Number.isNaN(ts) && ts >= sevenDaysAgo) recent.push(n);
    else older.push(n);
  });

  const sections = [];
  if (pinned.length) sections.push({ label: "Fixadas", items: pinned });
  if (today.length) sections.push({ label: "Hoje", items: today });
  if (recent.length) sections.push({ label: "Últimos 7 dias", items: recent });
  if (older.length) sections.push({ label: "Anteriores", items: older });
  return sections;
}

function buildPinnedBentoCard(n, slotIdx = null) {
  const card = document.createElement("button");
  card.type = "button";
  const selected = Boolean(state.activeNote && state.activeNote.id === n.id && !state.showHomepage);
  const checked = state.selectedIds.has(n.id);
  card.className = `pinned-bento-card${selected ? " is-selected" : ""}${checked ? " is-checked" : ""}`;
  card.dataset.noteId = n.id;

  const dark = Boolean(state.config?.resolved_dark);
  const palettes = getEffectivePalettes();
  const base = dark ? palettes.dark : palettes.light;
  const colorMeta = getNoteColorMeta(n.color);

  if (colorMeta) {
    const bg = colorMeta.isCustom
      ? mixHex(base.subcard, colorMeta.dot, dark ? 0.25 : 0.22)
      : dark
        ? colorMeta.dark
        : colorMeta.light;
    card.style.backgroundColor = bg;
    card.style.borderColor = hexAlpha(colorMeta.dot, dark ? 0.42 : 0.36);
  }

  const top = document.createElement("div");
  top.className = "pinned-bento-top";

  const iconEl = document.createElement("span");
  iconEl.className = "pinned-bento-icon";
  if (n.icon) {
    iconEl.innerHTML = renderNoteIconHtml(n.icon, 16);
  } else {
    iconEl.innerHTML = icon("pin", 14);
    if (colorMeta) iconEl.style.color = colorMeta.dot;
  }
  top.appendChild(iconEl);

  if (typeof slotIdx === "number" && slotIdx >= 0 && slotIdx < 6) {
    const kbdBadge = document.createElement("span");
    kbdBadge.className = "pinned-bento-kbd";
    kbdBadge.textContent = `Alt+${slotIdx + 1}`;
    top.appendChild(kbdBadge);
  }

  const unpinBtn = document.createElement("span");
  unpinBtn.className = "pinned-bento-unpin";
  unpinBtn.title = "Desafixar bloco";
  unpinBtn.innerHTML = icon("x", 11);
  unpinBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    togglePinById(n.id, false);
  });
  top.appendChild(unpinBtn);

  const titleEl = document.createElement("span");
  titleEl.className = "pinned-bento-title";
  titleEl.textContent = n.title || "Sem título";

  card.append(top, titleEl);
  let suppressBentoClick = false;
  attachTouchLongPressMultiSelect(card, n.id, () => {
    suppressBentoClick = true;
  });
  card.addEventListener("click", (e) => {
    if (suppressBentoClick) {
      suppressBentoClick = false;
      e.preventDefault();
      return;
    }
    if (e.ctrlKey || e.metaKey || state.selectMode) {
      e.preventDefault();
      state.selectMode = true;
      toggleNoteSelection(n.id);
      return;
    }
    state.showHomepage = false;
    selectNote(n.id);
  });
  card.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openNoteContextMenu(e.clientX, e.clientY, n);
  });
  return card;
}

function buildSidebarEmptySpaceHint() {
  const hint = document.createElement("div");
  hint.className = "sidebar-empty-hint";
  hint.innerHTML = `
    <div class="sidebar-empty-hint-row">
      ${icon("mouse-pointer-click", 14)}
      <span>Clique duplo para nova nota</span>
    </div>
    <div class="sidebar-empty-hint-sub">
      ${icon("keyboard", 13)}
      <span>ou pressione</span>
      <span class="kbd-group"><kbd>Ctrl</kbd><kbd>N</kbd></span>
    </div>
  `;
  return hint;
}

function renderNotesList() {
  const savedScrollTop = els.notesList.scrollTop;
  updateSearchPlaceholder();
  updateSidebarFilterButtonSummary();
  syncCalendarFolderSelects();
  const filtered = getFilteredNotes();
  renderBatchBar();
  els.trashBanner.hidden = state.collection !== "trash" || filtered.length === 0;
  els.notesList.innerHTML = "";

  if (filtered.length === 0 && !(state.config?.sidebar_hierarchy !== false && state.folders.some((f) => f !== CALENDAR_FOLDER) && !state.search.trim() && state.collection === "all" && !state.onlyFavorites && state.activeFolder === null)) {
    const empty = document.createElement("div");
    empty.className = "sidebar-empty";
    if (state.search.trim()) {
      empty.textContent = `Nenhum resultado para “${state.search.trim()}”.`;
    } else if (state.collection === "trash") {
      empty.textContent = "A lixeira está vazia.";
    } else if (state.onlyFavorites) {
      empty.textContent = "Nenhuma nota marcada como favorita.";
    } else if (state.activeFolder) {
      empty.textContent = `Sem notas em “${state.activeFolder}”.`;
    } else if (state.collection === "pinned") {
      empty.textContent = "Nenhuma nota fixada.";
    } else {
      empty.textContent = "Nenhuma nota criada ainda.";
    }
    els.notesList.appendChild(empty);
    if (state.collection !== "trash") {
      els.notesList.appendChild(buildSidebarEmptySpaceHint());
    }
    renderRightCalendar();
    return;
  }

  const frag = document.createDocumentFragment();
  const sortMode = state.config?.note_sort_mode === "date" ? "date" : "recent";
  const useHierarchy =
    sortMode === "recent" &&
    !state.search.trim() &&
    state.collection === "all" &&
    !state.onlyFavorites &&
    state.activeFolder === null;

  if (useHierarchy) {
    renderSidebarHierarchyTree(buildFolderTreeModel(filtered), frag);
    els.notesList.appendChild(frag);
    els.notesList.scrollTop = savedScrollTop;
    renderRightFileTree();
    renderRightCalendar();
    return;
  }

  const orderedFiltered = sortNotesForDisplay(filtered, state.activeFolder || "");
  if (sortMode === "date") {
    const head = document.createElement("div");
    head.className = "notes-section-head";
    head.innerHTML = `<span>Por data</span><span class="count-badge">${numberFmt.format(orderedFiltered.length)}</span>`;
    frag.appendChild(head);
    orderedFiltered.forEach((n) => frag.appendChild(buildNoteCardElement(n)));
    els.notesList.appendChild(frag);
    els.notesList.scrollTop = savedScrollTop;
    renderRightFileTree();
    return;
  }

  const sections = groupNotesIntoSections(orderedFiltered);
  const usePinnedBento = (state.config?.pinned_layout || "grid") === "grid";

  sections.forEach((sec) => {
    if (sec.label === "Fixadas" && usePinnedBento && !state.selectMode) {
      const bentoItems = sec.items.slice(0, 6);
      const head = document.createElement("div");
      head.className = "notes-section-head";
      head.innerHTML = `<span>Fixadas</span><span class="count-badge">${numberFmt.format(bentoItems.length)} / 6</span>`;
      frag.appendChild(head);

      const grid = document.createElement("div");
      grid.className = "pinned-bento-grid";
      grid.setAttribute("data-count", String(bentoItems.length));
      bentoItems.forEach((n, i) => grid.appendChild(buildPinnedBentoCard(n, i)));
      frag.appendChild(grid);
      return;
    }

    if (sec.label) {
      const head = document.createElement("div");
      head.className = "notes-section-head";
      head.innerHTML = `<span>${escapeHtml(sec.label)}</span><span class="count-badge">${numberFmt.format(sec.items.length)}</span>`;
      frag.appendChild(head);
    }
    sec.items.forEach((n) => frag.appendChild(buildNoteCardElement(n)));
  });

  els.notesList.appendChild(frag);
  els.notesList.scrollTop = savedScrollTop;
  renderRightFileTree();
}

function closeNoteContextMenu() {
  els.noteContextMenu.hidden = true;
}

function openNoteContextMenu(x, y, noteMeta) {
  closeMoreMenu();
  const menu = els.noteContextMenu;
  menu.innerHTML = "";

  const addItem = (iconName, label, onClick, isDanger = false, inGapGroup = false) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `menu-item${isDanger ? " menu-item-danger" : ""}`;
    btn.setAttribute("role", "menuitem");
    btn.innerHTML = `<span class="menu-item-icon">${icon(iconName, 15)}</span><span>${escapeHtml(label)}</span>`;
    btn.addEventListener("click", () => {
      closeNoteContextMenu();
      onClick();
    });
    if (inGapGroup) {
      const wrap = document.createElement("div");
      wrap.className = "menu-group-gap";
      wrap.appendChild(btn);
      menu.appendChild(wrap);
    } else {
      menu.appendChild(btn);
    }
  };

  const isAlreadyChecked = state.selectedIds.has(noteMeta.id);
  const multiActive = state.selectMode || state.selectedIds.size > 0;

  if (noteMeta.trashed) {
    addItem(
      "list-checks",
      multiActive
        ? isAlreadyChecked
          ? "Remover da seleção"
          : "Adicionar à seleção"
        : "Selecionar várias notas",
      () => {
        state.selectMode = true;
        if (isAlreadyChecked) state.selectedIds.delete(noteMeta.id);
        else state.selectedIds.add(noteMeta.id);
        state.lastClickedNoteId = noteMeta.id;
        renderBatchBar();
        renderNotesList();
      }
    );
    if (state.selectedIds.size > 0) {
      const selCount = state.selectedIds.size;
      addItem("rotate-ccw", `Restaurar selecionadas (${selCount})`, () => runBatchAction("restore"));
      addItem("trash-2", `Excluir selecionadas (${selCount})`, () => runBatchAction("delete"), true);
      addItem("x", "Cancelar seleção", () => clearNoteSelection(), false, true);
    } else {
      addItem("info", "Propriedades da nota", () => openNotePropertiesModal(noteMeta.id));
      addItem("rotate-ccw", "Restaurar nota", () => restoreNoteById(noteMeta.id));
      addItem(
        "trash-2",
        "Excluir permanentemente",
        () => confirmPermanentDelete(noteMeta.id),
        true,
        true
      );
    }
  } else {
    addItem(
      "list-checks",
      multiActive
        ? isAlreadyChecked
          ? "Remover da seleção"
          : "Adicionar à seleção"
        : "Selecionar várias notas",
      () => {
        state.selectMode = true;
        if (isAlreadyChecked) state.selectedIds.delete(noteMeta.id);
        else state.selectedIds.add(noteMeta.id);
        state.lastClickedNoteId = noteMeta.id;
        renderBatchBar();
        if (!syncSelectedNoteCardsInPlace()) renderNotesList();
      }
    );
    if (state.selectedIds.size > 0) {
      const selCount = state.selectedIds.size;
      addItem("folder-plus", `Agrupar em nova pasta (${selCount}) — Ctrl+G`, () => groupSelectedNotesIntoNewFolder());
      addItem("folder-input", `Mover selecionadas (${selCount})…`, () => runBatchAction("move"));
      addItem("star", `Favoritar selecionadas (${selCount})`, () => runBatchAction("favorite"));
      addItem("pin", `Fixar selecionadas (${selCount})`, () => runBatchAction("pin"));
      addItem("trash-2", `Excluir selecionadas (${selCount})`, () => runBatchAction("trash"), true, true);
      addItem("x", "Cancelar seleção", () => clearNoteSelection());
    } else {
      addItem("info", "Propriedades da nota", () => openNotePropertiesModal(noteMeta.id));
      addItem("sparkles", noteMeta.icon ? "Alterar ícone / emoji" : "Adicionar ícone / emoji", async () => {
        if (!state.activeNote || state.activeNote.id !== noteMeta.id) {
          await selectNote(noteMeta.id);
        }
        openIconPicker();
      });
      addItem("star", noteMeta.favorite ? "Remover dos favoritos" : "Favoritar nota", () =>
        toggleFavoriteById(noteMeta.id, !noteMeta.favorite)
      );
      addItem("pin", noteMeta.pinned ? "Desafixar nota" : "Fixar no topo", () =>
        togglePinById(noteMeta.id, !noteMeta.pinned)
      );
      addItem(
        "calendar",
        noteMeta.calendar_date ? "Alterar data do Calendário…" : "Vincular a uma data…",
        () => openCalendarDateModal(noteMeta.id, noteMeta.calendar_date)
      );
      addItem("folder-input", "Mover ou criar pasta…", () =>
        openMoveNoteModal(noteMeta.id, noteMeta.folder)
      );
      addItem("copy", "Duplicar nota", () => duplicateNoteById(noteMeta.id));
      addItem("download", "Exportar (.md)…", async () => {
        try {
          const res = await invoke("export_note", { id: noteMeta.id });
          if (res.exported) showToast("Nota exportada com sucesso.");
        } catch (err) {
          showToast(err.message);
        }
      });
      addItem("trash-2", "Mover para a lixeira", () => trashNoteById(noteMeta.id), true, true);
    }
  }

  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, Math.max(10, window.innerWidth - rect.width - 12))}px`;
  menu.style.top = `${Math.min(y, Math.max(10, window.innerHeight - rect.height - 12))}px`;
}

// ============================================================================
// Active View, Right Lateral Document Outline & Separated Settings Categories
// ============================================================================

let lastOutlineNoteId = null;

function canEditActiveNote() {
  const n = state.activeNote;
  return Boolean(n && !n.trashed && (!n.locked || n.unlocked) && state.view === "editor");
}

// One button, in one place, opens and closes the right panel
function syncOutlineToggle(open) {
  const btn = els.btnCollapseOutline;
  const state_ = open ? "open" : "closed";
  if (btn.dataset.panel === state_) return;
  btn.dataset.panel = state_;
  btn.innerHTML = icon(open ? "panel-right-close" : "panel-right-open", 15);
  btn.title = `${open ? "Minimizar" : "Expandir"} painel direito (Ctrl+Shift+O)`;
  btn.setAttribute("aria-label", btn.title);
  btn.setAttribute("aria-expanded", String(open));
}

function syncOutlinePanelVisibility() {
  const onHome = state.showHomepage || !state.activeNote;
  els.titlebar?.classList.toggle("is-on-home", onHome);
  const allowOnHome = state.inspectorTab === "calendar" || state.inspectorTab === "files";

  if (onHome && !allowOnHome) {
    els.docOutlinePanel.hidden = true;
    els.docOutlinePanel.classList.add("is-collapsed");
    els.btnCollapseOutline.hidden = false;
    syncOutlineToggle(false);
    els.editorView.setAttribute("data-outline-open", "false");
    els.titlebar?.classList.remove("has-outline-open");
    if (els.btnToggleOutline) {
      els.btnToggleOutline.hidden = true;
    }
    return;
  }

  const canShow = onHome
    ? true
    : Boolean(state.activeNote && (!state.activeNote.locked || state.activeNote.unlocked));
  const open = canShow && Boolean(state.config?.show_outline_panel);

  els.docOutlinePanel.hidden = false;
  els.docOutlinePanel.classList.toggle("is-collapsed", !open);
  els.editorView.setAttribute("data-outline-open", String(open));
  els.titlebar?.classList.toggle("has-outline-open", open);
  els.btnCollapseOutline.hidden = !canShow;
  syncOutlineToggle(open);
  if (els.btnToggleOutline) {
    els.btnToggleOutline.hidden = !canShow;
    els.btnToggleOutline.setAttribute("aria-pressed", String(open));
    els.btnToggleOutline.innerHTML = icon(
      open ? "panel-right-close" : "panel-right-open",
      16
    );
  }
  if (typeof syncCraftStyleInspectorUI === "function") {
    syncCraftStyleInspectorUI();
  }
}

function parseNoteOutlineAndTasks(content) {
  const lines = (content || "").split(/\r?\n/);
  const headings = [];
  let inCode = false;
  let offset = 0;
  let tasksTotal = 0;
  let tasksDone = 0;

  lines.forEach((raw, idx) => {
    const trimmed = raw.trim();
    if (trimmed.startsWith("```")) {
      inCode = !inCode;
    } else if (!inCode) {
      const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        headings.push({
          level: hMatch[1].length,
          text: hMatch[2].replace(/[*_`~]/g, "").trim(),
          lineIndex: idx,
          charStart: offset,
          charEnd: offset + raw.length,
        });
      }
      const taskMatch = raw.match(/^\s*[-*]\s+\[([ xX])\]\s+/);
      if (taskMatch) {
        tasksTotal++;
        if (taskMatch[1].toLowerCase() === "x") tasksDone++;
      }
    }
    offset += raw.length + 1;
  });

  return { headings, totalLines: Math.max(1, lines.length), tasksTotal, tasksDone };
}

function jumpToHeading(heading, totalLines) {
  const behavior = state.config?.reduce_motion ? "auto" : "smooth";
  if (state.editorMode === "rich" && els.richEditor) {
    const target = els.richEditor.querySelector(`[data-heading-line="${heading.lineIndex}"]`);
    if (target) target.scrollIntoView({ behavior, block: "start" });
    return;
  }
  if (state.editorMode === "live" && els.liveEditor) {
    const target = els.liveEditor.querySelector(`[data-heading-line="${heading.lineIndex}"]`);
    if (target) target.scrollIntoView({ behavior, block: "start" });
    return;
  }
  if (state.editorMode === "markdown" && state.mdPreview) {
    const target = els.markdownPreview.querySelector(`[data-heading-line="${heading.lineIndex}"]`);
    if (target) target.scrollIntoView({ behavior, block: "start" });
    return;
  }
  const ta = els.editorBody;
  ta.focus();
  ta.setSelectionRange(heading.charStart, heading.charEnd);
  const ratio = heading.lineIndex / Math.max(1, totalLines);
  const targetY = ta.offsetTop + ratio * ta.scrollHeight - 72;
  els.editorCanvas.scrollTo({ top: Math.max(0, targetY), behavior });
}

function renderDocumentOutline() {
  const n = state.activeNote;
  if (!n || (n.locked && !n.unlocked)) return;

  if (lastOutlineNoteId !== n.id) {
    lastOutlineNoteId = n.id;
    state.outlineSearch = "";
    if (els.outlineSearch) els.outlineSearch.value = "";
  }

  const content = n.content || "";
  const { headings, totalLines, tasksTotal, tasksDone } = parseNoteOutlineAndTasks(content);
  els.outlineCount.textContent = numberFmt.format(headings.length);
  els.outlineSearchWrap.hidden = headings.length === 0;

  const q = normalizeSearchText(state.outlineSearch.trim());
  const visible = q ? headings.filter((h) => normalizeSearchText(h.text).includes(q)) : headings;

  els.outlineList.innerHTML = "";
  if (headings.length === 0) {
    const empty = document.createElement("div");
    empty.className = "outline-empty";
    empty.textContent = "Use # ou ## para criar seções navegáveis.";
    els.outlineList.appendChild(empty);

    if (!n.trashed && state.editorMode === "edit") {
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "btn btn-secondary outline-add-btn";
      addBtn.textContent = "+ Inserir seção";
      addBtn.addEventListener("click", () => applyFormat("h2"));
      els.outlineList.appendChild(addBtn);
    }
  } else if (visible.length === 0) {
    const empty = document.createElement("div");
    empty.className = "outline-empty";
    empty.textContent = "Nenhuma seção encontrada.";
    els.outlineList.appendChild(empty);
  } else {
    const frag = document.createDocumentFragment();
    visible.forEach((h) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `outline-item lvl-${h.level}`;
      btn.textContent = h.text;
      btn.title = h.text;
      btn.addEventListener("click", () => jumpToHeading(h, totalLines));
      frag.appendChild(btn);
    });
    els.outlineList.appendChild(frag);
  }

  // Details block
  els.detailFolder.innerHTML = "";
  const folderBtn = document.createElement("button");
  folderBtn.type = "button";
  folderBtn.className = "detail-link-btn";
  folderBtn.textContent = n.folder ? n.folder.replaceAll("/", " › ") : "Pasta raiz";
  folderBtn.title = n.folder ? `${n.folder} — clique para mover` : "Pasta raiz — clique para organizar";
  folderBtn.addEventListener("click", () => {
    if (!n.trashed) openMoveNoteModal(n.id, n.folder || "");
  });
  els.detailFolder.appendChild(folderBtn);

  const trimmed = content.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  els.detailReading.textContent = words === 0 ? "0 min" : `${Math.max(1, Math.ceil(words / 200))} min`;

  const createdDt = new Date(n.created_at);
  els.detailCreated.textContent = Number.isNaN(createdDt.getTime()) ? "—" : shortDateFmt.format(createdDt);

  if (els.detailLines) {
    els.detailLines.textContent = numberFmt.format(totalLines);
  }

  if (tasksTotal > 0) {
    els.detailTasksRow.hidden = false;
    els.detailTasksBar.hidden = false;
    els.detailTasks.textContent = `${tasksDone}/${tasksTotal}`;
    els.detailTasksFill.style.width = `${Math.round((tasksDone / tasksTotal) * 100)}%`;
  } else {
    els.detailTasksRow.hidden = true;
    els.detailTasksBar.hidden = true;
  }
}

// ============================================================================
// Browser-Style Back/Forward History & Top Tabs Engine
// ============================================================================

function getCurrentNavSnapshot() {
  if (state.view === "settings") {
    return { view: "settings", settingsSection: state.activeSettingsSection };
  }
  return {
    view: "editor",
    noteId: state.activeNote && !state.showHomepage ? state.activeNote.id : null,
    showHomepage: Boolean(state.showHomepage || !state.activeNote),
    collection: state.collection,
    activeFolder: state.activeFolder,
    onlyFavorites: Boolean(state.onlyFavorites),
  };
}

function isSameNavSnapshot(a, b) {
  if (!a || !b || a.view !== b.view) return false;
  if (a.view === "settings") return a.settingsSection === b.settingsSection;
  return (
    a.noteId === b.noteId &&
    Boolean(a.showHomepage) === Boolean(b.showHomepage) &&
    a.collection === b.collection &&
    a.activeFolder === b.activeFolder &&
    Boolean(a.onlyFavorites) === Boolean(b.onlyFavorites)
  );
}

function groupSelectedNotesIntoNewFolder(explicitIds = null) {
  const ids = explicitIds
    ? Array.from(explicitIds)
    : state.selectedIds.size > 0
      ? Array.from(state.selectedIds)
      : state.selectedTabIds.size > 0
        ? Array.from(state.selectedTabIds)
        : [];
  if (ids.length === 0) return;
  openModal({
    title: `Agrupar ${ids.length} ${ids.length === 1 ? "nota" : "notas"} em nova pasta`,
    bodyHtml: `
      <div class="field-block">
        <label for="group-folder-name" class="field-label">Nome da pasta</label>
        <input type="text" id="group-folder-name" class="text-input" placeholder="Ex.: Projeto X…" autocomplete="off">
        <p id="group-folder-err" class="field-error" hidden></p>
      </div>
    `,
    confirmLabel: "Criar e agrupar",
    onOpen: () => $("group-folder-name")?.focus(),
    onConfirm: async () => {
      const folder = ($("group-folder-name").value || "").trim();
      const errEl = $("group-folder-err");
      if (!folder) {
        errEl.textContent = "Digite o nome da pasta.";
        errEl.hidden = false;
        return false;
      }
      try {
        const cf = await invoke("create_folder", { folder });
        const targetFolder = cf.folder || folder;
        const res = await invoke("batch_notes", { action: "move", ids, folder: targetFolder });
        state.notes = res.notes || state.notes;
        state.folders = res.folders || cf.folders || state.folders;
        state.stats = res.stats || state.stats;
        state.expandedFolders.add(targetFolder);
        state.selectedIds.clear();
        state.selectedTabIds.clear();
        state.selectMode = false;
        renderFoldersStrip();
        renderNotesList();
        renderTopTabs();
        renderActiveView();
        showToast(`${ids.length} notas agrupadas em “${targetFolder}”.`);
        return true;
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
        return false;
      }
    },
  });
}

function openTabContextMenu(x, y, tabNoteId) {
  closeMoreMenu();
  const menu = els.noteContextMenu;
  menu.innerHTML = "";
  const selected = state.selectedTabIds.has(tabNoteId)
    ? Array.from(state.selectedTabIds)
    : [tabNoteId];
  const multi = selected.length > 1;

  const addItem = (iconName, label, onClick, isDanger = false) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `menu-item${isDanger ? " menu-item-danger" : ""}`;
    btn.setAttribute("role", "menuitem");
    btn.innerHTML = `<span class="menu-item-icon">${icon(iconName, 15)}</span><span>${escapeHtml(label)}</span>`;
    btn.addEventListener("click", () => {
      closeNoteContextMenu();
      onClick();
    });
    menu.appendChild(btn);
  };

  addItem("x", multi ? `Fechar ${selected.length} abas selecionadas` : "Fechar aba", () => {
    selected.forEach((tid) => closeTabById(tid));
    state.selectedTabIds.clear();
    renderTopTabs();
  });

  if (state.openTabIds.length > selected.length) {
    addItem("x", "Fechar outras abas", () => {
      const keep = new Set(selected);
      state.openTabIds = state.openTabIds.filter((tid) => keep.has(tid));
      if (state.activeNote && !keep.has(state.activeNote.id)) {
        const nextId = state.openTabIds[0];
        if (nextId) selectNote(nextId);
        else closeActiveNoteToHub();
      }
      state.selectedTabIds.clear();
      renderTopTabs();
    });
  }

  addItem(
    "folder-plus",
    multi ? `Agrupar ${selected.length} abas em nova pasta…` : "Mover nota para nova pasta…",
    () => groupSelectedNotesIntoNewFolder(selected)
  );

  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, Math.max(10, window.innerWidth - rect.width - 12))}px`;
  menu.style.top = `${Math.min(y, Math.max(10, window.innerHeight - rect.height - 12))}px`;
}

function openEditorContextMenu(x, y, targetEl) {
  closeMoreMenu();
  const menu = els.noteContextMenu;
  menu.innerHTML = "";
  const isTitle = targetEl === els.editorTitle;
  const selText = window.getSelection()?.toString() || (targetEl && "selectionStart" in targetEl ? targetEl.value.slice(targetEl.selectionStart, targetEl.selectionEnd) : "");
  const hasSelection = selText.length > 0;
  const trimmedSel = selText.trim();
  const isMultiWordSelection = hasSelection && /\s/.test(trimmedSel);
  const wordInfo = !isMultiWordSelection ? extractWordAtTarget(targetEl) : null;

  const spellSlot = document.createElement("div");
  spellSlot.className = "spell-context-slot";
  menu.appendChild(spellSlot);

  const addItem = (iconName, label, onClick, disabled = false, inGapGroup = false, container = menu) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "menu-item";
    btn.setAttribute("role", "menuitem");
    btn.disabled = disabled;
    btn.innerHTML = `<span class="menu-item-icon">${icon(iconName, 15)}</span><span>${escapeHtml(label)}</span>`;
    btn.addEventListener("click", () => {
      closeNoteContextMenu();
      targetEl?.focus();
      onClick();
    });
    if (inGapGroup) {
      const wrap = document.createElement("div");
      wrap.className = "menu-gap-group";
      wrap.appendChild(btn);
      container.appendChild(wrap);
    } else {
      container.appendChild(btn);
    }
  };

  if (isMultiWordSelection && isSpellcheckEnabled()) {
    addItem("check", "Corrigir ortografia da seleção", () => correctSelectionSpelling(targetEl), false, false, spellSlot);
  }

  addItem("scissors", "Recortar (Ctrl+X)", () => document.execCommand("cut"), !hasSelection);
  addItem("copy", "Copiar (Ctrl+C)", async () => {
    if (selText && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(selText).catch(() => document.execCommand("copy"));
    } else {
      document.execCommand("copy");
    }
  }, !hasSelection);
  addItem("clipboard", "Colar (Ctrl+V)", async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) document.execCommand("insertText", false, txt);
    } catch {
      document.execCommand("paste");
    }
  });
  addItem("check-square", "Selecionar tudo (Ctrl+A)", () => {
    if (targetEl && "select" in targetEl) targetEl.select();
    else document.execCommand("selectAll");
  });

  if (!isTitle) {
    addItem("bold", "Negrito (Ctrl+B)", () => applyFormat("bold"), false, true);
    addItem("italic", "Itálico (Ctrl+I)", () => applyFormat("italic"));
    addItem("strikethrough", "Tachado", () => applyFormat("strike"));
    addItem("code", "Código", () => applyFormat("code"));
  }

  addItem("check", "Corrigir ortografia da nota", () => correctActiveNoteSpelling(), false, true);
  addItem("sparkles", "Corretor ortográfico (Editor)", () => toggleSettings(true, "sec-typography"));

  const positionMenu = () => {
    const rect = menu.getBoundingClientRect();
    menu.style.left = `${Math.min(x, Math.max(10, window.innerWidth - rect.width - 12))}px`;
    menu.style.top = `${Math.min(y, Math.max(10, window.innerHeight - rect.height - 12))}px`;
  };

  menu.hidden = false;
  positionMenu();

  if (wordInfo && isSpellcheckEnabled()) {
    invoke("spell_suggest", { word: wordInfo.word, lang: getSpellcheckLang() })
      .then((res) => {
        if (menu.hidden || !res?.misspelled || !Array.isArray(res.suggestions) || res.suggestions.length === 0) return;
        const head = document.createElement("div");
        head.className = "spell-menu-heading";
        head.textContent = `Sugestões · ${wordInfo.word}`;
        spellSlot.appendChild(head);
        res.suggestions.slice(0, 5).forEach((sugg) => {
          addItem("check", sugg, () => wordInfo.replace(sugg), false, false, spellSlot);
        });
        positionMenu();
      })
      .catch(() => {});
  }
}

function openSidebarEmptyContextMenu(x, y) {
  closeMoreMenu();
  const menu = els.noteContextMenu;
  menu.innerHTML = "";
  const addItem = (iconName, label, onClick) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "menu-item";
    btn.setAttribute("role", "menuitem");
    btn.innerHTML = `<span class="menu-item-icon">${icon(iconName, 15)}</span><span>${escapeHtml(label)}</span>`;
    btn.addEventListener("click", () => {
      closeNoteContextMenu();
      onClick();
    });
    menu.appendChild(btn);
  };

  addItem("plus", "Nova nota (Ctrl+N)", () => createNoteAndFocus({ forceBlank: true }));
  addItem("folder-plus", "Nova pasta…", () => openCreateFolderModal());
  addItem("list-checks", state.selectMode ? "Sair da seleção" : "Selecionar várias notas", () => {
    state.selectMode = !state.selectMode;
    if (!state.selectMode) state.selectedIds.clear();
    renderBatchBar();
    renderNotesList();
  });
  const isDate = state.config?.note_sort_mode === "date";
  addItem("list-ordered", isDate ? "Ordenar por Mais recentes (hierarquia)" : "Ordenar por Data", async () => {
    const next = isDate ? "recent" : "date";
    if (state.config) state.config.note_sort_mode = next;
    applyConfigToDOM(state.config);
    renderNotesList();
    await patchConfig({ note_sort_mode: next });
    renderNotesList();
  });

  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, Math.max(10, window.innerWidth - rect.width - 12))}px`;
  menu.style.top = `${Math.min(y, Math.max(10, window.innerHeight - rect.height - 12))}px`;
}

function updateNavHistoryButtons() {
  if (!els.btnNavBack) return;
  if (state.view === "settings") {
    els.btnNavBack.disabled = false;
    els.btnNavBack.title = "Voltar para onde você estava antes das Configurações (Esc)";
    if (els.btnNavForward) els.btnNavForward.disabled = true;
    return;
  }
  els.btnNavBack.disabled = state.navCursor <= 0;
  els.btnNavBack.title = "Voltar (Alt+←)";
  if (els.btnNavForward) {
    els.btnNavForward.disabled = state.navCursor >= state.navHistory.length - 1;
    els.btnNavForward.title = "Avançar (Alt+→)";
  }
}

function pushNavHistory() {
  if (state.navRestoring || state.activeNote?.isDraft) return;
  const snap = getCurrentNavSnapshot();
  if (state.navCursor >= 0 && isSameNavSnapshot(state.navHistory[state.navCursor], snap)) {
    updateNavHistoryButtons();
    return;
  }
  state.navHistory = state.navHistory.slice(0, state.navCursor + 1);
  state.navHistory.push(snap);
  if (state.navHistory.length > 60) state.navHistory.shift();
  state.navCursor = state.navHistory.length - 1;
  updateNavHistoryButtons();
}

async function exitSettingsToPreviousLocation() {
  if (state.view !== "settings") return;
  state.navRestoring = true;
  try {
    closeMoreMenu();
    closeNoteContextMenu();
    stopHotkeyRecording();
    const snap = state.preSettingsSnapshot;
    state.preSettingsSnapshot = null;
    state.view = "editor";

    if (snap && snap.view === "editor") {
      state.collection = snap.collection || "all";
      state.activeFolder = snap.activeFolder ?? null;
      state.onlyFavorites = Boolean(snap.onlyFavorites);
      document.querySelectorAll(".collection-tab").forEach((btn) => {
        const active = btn.dataset.collection === state.collection;
        btn.classList.toggle("is-active", active);
        if (active) btn.setAttribute("aria-current", "page");
        else btn.removeAttribute("aria-current");
      });
      renderFoldersStrip();

      if (snap.showHomepage || !snap.noteId) {
        state.activeNote = null;
        state.showHomepage = true;
        renderNotesList();
        renderActiveView();
        renderTopTabs();
      } else if (state.notes.some((n) => n.id === snap.noteId)) {
        if (state.activeNote && state.activeNote.id === snap.noteId) {
          state.showHomepage = false;
          renderNotesList();
          renderActiveView();
          renderTopTabs();
        } else {
          await selectNote(snap.noteId, false, { skipHistory: true });
        }
      } else {
        state.activeNote = null;
        state.showHomepage = true;
        renderNotesList();
        renderActiveView();
        renderTopTabs();
      }
    } else {
      renderNotesList();
      renderActiveView();
      renderTopTabs();
    }

    // Pop any trailing settings snapshot from history so subsequent Back works cleanly
    while (
      state.navHistory.length > 1 &&
      state.navHistory[state.navHistory.length - 1]?.view === "settings"
    ) {
      state.navHistory.pop();
    }
    state.navCursor = Math.max(0, state.navHistory.length - 1);
  } finally {
    state.navRestoring = false;
    updateNavHistoryButtons();
  }
}

async function navigateHistory(delta) {
  if (state.view === "settings" && delta < 0) {
    await exitSettingsToPreviousLocation();
    return;
  }
  const nextIdx = state.navCursor + delta;
  if (nextIdx < 0 || nextIdx >= state.navHistory.length) return;
  const target = state.navHistory[nextIdx];
  state.navRestoring = true;
  state.navCursor = nextIdx;
  updateNavHistoryButtons();

  try {
    await flushSave();
    if (target.view !== "settings") await discardEmptyDayNote(target.noteId);
    closeMoreMenu();
    closeNoteContextMenu();

    if (target.view === "settings") {
      state.view = "settings";
      state.activeSettingsSection = target.settingsSection || "sec-customization";
      state.settingsSearch = "";
      if (els.settingsSearchInput) els.settingsSearchInput.value = "";
      renderActiveView();
      renderTopTabs();
      els.settingsScroll.scrollTop = 0;
    } else {
      state.view = "editor";
      stopHotkeyRecording();
      state.collection = target.collection || "all";
      state.activeFolder = target.activeFolder ?? null;
      document.querySelectorAll(".collection-tab").forEach((btn) => {
        const active = btn.dataset.collection === state.collection;
        btn.classList.toggle("is-active", active);
        if (active) btn.setAttribute("aria-current", "page");
        else btn.removeAttribute("aria-current");
      });
      renderFoldersStrip();

      if (!target.noteId) {
        state.activeNote = null;
        state.showHomepage = true;
        renderNotesList();
        renderActiveView();
        renderTopTabs();
      } else if (state.notes.some((n) => n.id === target.noteId)) {
        await selectNote(target.noteId, false, { skipHistory: true });
      } else {
        state.activeNote = null;
        state.showHomepage = true;
        renderNotesList();
        renderActiveView();
        renderTopTabs();
      }
    }
  } finally {
    state.navRestoring = false;
    updateNavHistoryButtons();
  }
}

function syncInitialTabs() {
  const active = state.notes.filter((n) => !n.trashed);
  state.openTabIds = active.slice(0, 6).map((n) => n.id);
}

let justOpenedTabId = null;

function ensureNoteInTabs(noteId) {
  if (!noteId) return;
  if (!state.openTabIds.includes(noteId)) {
    state.openTabIds.push(noteId);
    justOpenedTabId = noteId;
  }
}

let closedTabHistoryStack = [];

async function closeTabById(noteId) {
  const idx = state.openTabIds.indexOf(noteId);
  if (idx === -1) return;

  const tabEl = els.topTabsScroll?.querySelector(`.doc-tab[data-tab-id="${CSS.escape(noteId)}"]`);
  if (tabEl && !tabEl.classList.contains("is-closing")) {
    tabEl.classList.add("is-closing");
    await new Promise((r) => setTimeout(r, 165));
  }

  const freshIdx = state.openTabIds.indexOf(noteId);
  if (freshIdx === -1) return;
  state.openTabIds.splice(freshIdx, 1);
  state.selectedTabIds.delete(noteId);
  closedTabHistoryStack = [noteId, ...closedTabHistoryStack.filter((x) => x !== noteId)].slice(0, 20);

  if (state.activeNote && state.activeNote.id === noteId) {
    await flushSave();
    const nextId = state.openTabIds[freshIdx] || state.openTabIds[freshIdx - 1] || null;
    if (nextId && state.notes.some((n) => n.id === nextId)) {
      await selectNote(nextId);
    } else {
      state.activeNote = null;
      state.showHomepage = true;
      renderNotesList();
      renderActiveView();
      renderTopTabs();
      pushNavHistory();
    }
  } else {
    renderTopTabs();
  }
}

function renderTopTabs() {
  if (!els.topTabsBar || !els.topTabsScroll) return;
  if (state.config?.nav_layout !== "tabs") return;

  const validIds = state.openTabIds.filter((id) =>
    state.notes.some((n) => n.id === id && (!n.trashed || state.activeNote?.id === id))
  );
  state.openTabIds = validIds;

  els.topTabsScroll.innerHTML = "";
  const frag = document.createDocumentFragment();

  validIds.forEach((id) => {
    const meta = state.notes.find((n) => n.id === id);
    if (!meta) return;
    const isActive = state.view === "editor" && state.activeNote?.id === id;

    const tab = document.createElement("div");
    tab.dataset.tabId = id;
    const isTabSelected = state.selectedTabIds.has(id);
    const isEntering = state.justAddedNoteId === id || justOpenedTabId === id;
    tab.className = `doc-tab${isActive ? " is-active" : ""}${isTabSelected ? " is-tab-selected" : ""}${isEntering ? " is-entering" : ""}`;
    if (justOpenedTabId === id) justOpenedTabId = null;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", String(isActive));
    tab.setAttribute("tabindex", isActive ? "0" : "-1");

    const titleText =
      (isActive && state.activeNote?.title ? state.activeNote.title : meta.title) ||
      "Nota sem título";
    tab.title = meta.folder ? `${meta.folder}/${titleText}` : titleText;

    if (meta.icon || meta.locked || meta.pinned || meta.favorite) {
      const ic = document.createElement("span");
      ic.className = "doc-tab-icon";
      ic.innerHTML = meta.icon
        ? renderNoteIconHtml(meta.icon, 13)
        : meta.locked
          ? icon("lock", 12)
          : meta.pinned
            ? icon("pin", 12)
            : icon("star", 12, "star-badge-filled");
      tab.appendChild(ic);
    }

    const label = document.createElement("span");
    label.className = "doc-tab-title";
    label.textContent = titleText;
    tab.appendChild(label);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "doc-tab-close";
    closeBtn.setAttribute("aria-label", `Fechar aba ${titleText}`);
    closeBtn.title = "Fechar aba";
    closeBtn.innerHTML = icon("x", 12);
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeTabById(id);
    });
    tab.appendChild(closeBtn);

    tab.addEventListener("click", (e) => {
      if (e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        if (state.selectedTabIds.size > 0 && state.selectedTabIds.has(id)) {
          const toClose = Array.from(state.selectedTabIds);
          state.selectedTabIds.clear();
          (async () => {
            for (const tid of toClose) await closeTabById(tid);
            showToast(toClose.length > 1 ? `${toClose.length} abas fechadas.` : "Aba fechada.");
          })();
        } else {
          closeTabById(id);
        }
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (state.selectedTabIds.has(id)) state.selectedTabIds.delete(id);
        else state.selectedTabIds.add(id);
        renderTopTabs();
        return;
      }
      state.selectedTabIds.clear();
      if (state.view === "settings") toggleSettings(false);
      selectNote(id);
    });
    tab.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openTabContextMenu(e.clientX, e.clientY, id);
    });
    tab.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectNote(id);
      }
    });
    tab.addEventListener("auxclick", (e) => {
      if (e.button === 1) {
        e.preventDefault();
        closeTabById(id);
      }
    });

    frag.appendChild(tab);
  });

  els.topTabsScroll.appendChild(frag);
}

function setNavLayout(mode) {
  const next = mode === "tabs" ? "tabs" : "sidebar";
  if (next === "tabs" && state.openTabIds.length === 0) {
    syncInitialTabs();
    if (state.activeNote) ensureNoteInTabs(state.activeNote.id);
  }
  patchConfig({ nav_layout: next });
  renderTopTabs();
  showToast(
    next === "tabs"
      ? "Abas no topo ativadas ao lado do título."
      : "Navegação alterada para barra lateral."
  );
}

function selectSettingsCategory(sectionId, opts = {}) {
  if (state.settingsSearch) {
    state.settingsSearch = "";
    els.settingsSearchInput.value = "";
  }
  state.activeSettingsSection = sectionId;
  renderSettingsViewState();
  els.settingsScroll.scrollTop = 0;
}

function renderSettingsViewState() {
  const rawQuery = state.settingsSearch.trim();
  const normQuery = normalizeSearchText(rawQuery);
  els.btnClearSettingsSearch.hidden = rawQuery.length === 0;

  if (!normQuery) {
    els.settingsSearchBanner.hidden = true;
    els.settingsSearchEmpty.hidden = true;

    SETTINGS_SECTIONS.forEach(({ id }) => {
      const sec = $(id);
      const active = id === state.activeSettingsSection;
      if (sec) {
        sec.hidden = !active;
        if (active) {
          sec.querySelectorAll(".settings-subhead, .settings-row").forEach((r) => {
            r.hidden = false;
          });
        }
      }
      const catBtn = document.querySelector(`[data-settings-cat="${id}"]`);
      if (catBtn) {
        catBtn.classList.toggle("is-active", active);
        catBtn.classList.remove("is-dimmed");
        if (active) catBtn.setAttribute("aria-current", "page");
        else catBtn.removeAttribute("aria-current");
      }
      const badge = document.querySelector(`[data-cat-badge="${id}"]`);
      if (badge) badge.hidden = true;

      const topBtn = document.querySelector(`[data-settings-nav="${id}"]`);
      if (topBtn) topBtn.classList.toggle("is-active", active);
    });

    renderTopBreadcrumb();
    return;
  }

  const tokens = normQuery.split(/\s+/).filter(Boolean);
  let totalMatches = 0;
  let matchedCats = 0;

  SETTINGS_SECTIONS.forEach(({ id, label, fullLabel }) => {
    const sec = $(id);
    if (!sec) return;
    const secText = normalizeSearchText(`${label} ${fullLabel}`);
    let secMatches = 0;

    sec.querySelectorAll(".settings-row").forEach((row) => {
      const hay = `${normalizeSearchText(row.getAttribute("data-search-terms") || "")} ${normalizeSearchText(row.textContent)} ${secText}`;
      const hit = tokens.every((t) => hay.includes(t));
      row.hidden = !hit;
      if (hit) secMatches++;
    });

    sec.querySelectorAll(".settings-group").forEach((grp) => {
      const head = grp.querySelector(".settings-subhead");
      if (head) head.hidden = !grp.querySelector(".settings-row:not([hidden]):not(.is-gated)");
    });

    sec.hidden = secMatches === 0;
    if (secMatches > 0) {
      totalMatches += secMatches;
      matchedCats++;
    }

    const catBtn = document.querySelector(`[data-settings-cat="${id}"]`);
    if (catBtn) {
      catBtn.classList.remove("is-active");
      catBtn.classList.toggle("is-dimmed", secMatches === 0);
      catBtn.removeAttribute("aria-current");
    }
    const badge = document.querySelector(`[data-cat-badge="${id}"]`);
    if (badge) {
      badge.textContent = String(secMatches);
      badge.hidden = secMatches === 0;
    }
  });

  els.settingsSearchEmpty.hidden = totalMatches > 0;
  els.settingsSearchBanner.hidden = totalMatches === 0;
  if (totalMatches > 0) {
    const optWord = totalMatches === 1 ? "opção encontrada" : "opções encontradas";
    const catWord = matchedCats === 1 ? "categoria" : "categorias";
    els.settingsSearchSummary.textContent =
      `${numberFmt.format(totalMatches)} ${optWord} em ${numberFmt.format(matchedCats)} ${catWord} para “${rawQuery}”`;
  }

  renderTopBreadcrumb();
}

let hubDensityLimit = 6;
let hubQuery = "";

function updateHubDensity() {
  if (!els.homeView) return;
  const w = els.homeView.clientWidth || window.innerWidth;
  const h = els.homeView.clientHeight || window.innerHeight;
  let nextLimit = 6;
  if (w < 600 || h < 520) nextLimit = 3;
  else if (w < 920 || h < 660) nextLimit = 4;
  if (nextLimit !== hubDensityLimit) {
    hubDensityLimit = nextLimit;
    if (state.showHomepage) renderHomepage();
  }
}

function renderHomepage() {
  if (!els.homeView) return;
  const activeNotes = state.notes.filter((n) => !n.trashed);

  if (els.homeGreeting) {
    const rawMonth = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date());
    els.homeGreeting.textContent = rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1);
  }
  if (els.homeSubtitle) {
    const fCount = (state.folders || []).length;
    els.homeSubtitle.textContent = `${numberFmt.format(activeNotes.length)} ${activeNotes.length === 1 ? "nota" : "notas"} · ${numberFmt.format(fCount)} ${fCount === 1 ? "pasta" : "pastas"}`;
  }

  // Recent notes (filtered by Hub quick jump if typed, dynamically sized to viewport)
  const q = hubQuery.trim().toLowerCase();
  const recentPool = activeNotes
    .filter((n) => !q || (n.title || "").toLowerCase().includes(q) || (n.excerpt || "").toLowerCase().includes(q) || (n.folder || "").toLowerCase().includes(q))
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());

  if (els.homeRecentCount) {
    els.homeRecentCount.textContent = numberFmt.format(recentPool.length);
  }
  if (els.homeRecentGrid) {
    els.homeRecentGrid.innerHTML = "";
    const slice = recentPool.slice(0, hubDensityLimit);
    if (slice.length === 0) {
      const emp = document.createElement("div");
      emp.className = "sidebar-empty";
      emp.style.padding = "16px";
      emp.textContent = q
        ? `Nenhuma nota para “${hubQuery.trim()}”. Pressione Enter para criar.`
        : "Crie sua primeira nota para começar.";
      els.homeRecentGrid.appendChild(emp);
    } else {
      slice.forEach((n) => {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "home-recent-card";
        const fStyle = n.folder ? getFolderStyle(n.folder) : null;
        card.innerHTML = `
          <div class="home-recent-head">
            ${n.icon ? `<span class="note-item-emoji">${renderNoteIconHtml(n.icon, 14)}</span>` : ""}
            <span class="home-recent-title truncate">${escapeHtml(n.title || "Nota sem título")}</span>
          </div>
          <span class="home-recent-excerpt">${escapeHtml(n.excerpt || "Sem conteúdo ainda…")}</span>
          <div class="home-recent-foot">
            <span class="truncate">${n.folder ? `<span style="${fStyle?.color ? `color:${fStyle.color}` : ""}">${escapeHtml(n.folder.replaceAll("/", " / "))}</span>` : "Raiz"}</span>
            <span>${escapeHtml(formatRelativeDate(n.updated_at))}</span>
          </div>
        `;
        card.addEventListener("click", async () => {
          state.showHomepage = false;
          await selectNote(n.id);
        });
        card.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          openNoteContextMenu(e.clientX, e.clientY, n);
        });
        els.homeRecentGrid.appendChild(card);
      });
    }
  }

  // Interactive Folders section on Hub
  if (els.homeFoldersGrid) {
    els.homeFoldersGrid.innerHTML = "";
    const folders = state.folders || [];
    if (folders.length === 0) {
      const emp = document.createElement("div");
      emp.className = "sidebar-empty";
      emp.style.padding = "8px";
      emp.textContent = "Crie pastas para organizar suas notas com ícones e cores.";
      els.homeFoldersGrid.appendChild(emp);
    } else {
      folders.slice(0, hubDensityLimit * 2).forEach((folder) => {
        const fs = getFolderStyle(folder);
        const count = activeNotes.filter((n) => n.folder === folder || n.folder.startsWith(`${folder}/`)).length;
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "home-folder-pill";
        pill.innerHTML = `
          <span style="${fs.color ? `color:${fs.color}` : ""}">${icon(fs.icon, 13)}</span>
          <span class="truncate">${escapeHtml(folder.replaceAll("/", " / "))}</span>
          <span class="count-badge">${numberFmt.format(count)}</span>
        `;
        pill.addEventListener("click", () => {
          state.activeFolder = folder;
          state.expandedFolders.add(folder);
          if (!state.config?.sidebar_open) patchConfig({ sidebar_open: true });
          renderFoldersStrip();
          renderNotesList();
        });
        pill.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          openFolderContextMenu(e.clientX, e.clientY, folder);
        });
        els.homeFoldersGrid.appendChild(pill);
      });
    }
  }

  const pinned = activeNotes.filter((n) => n.pinned).slice(0, 6);
  if (els.homePinnedCount) {
    els.homePinnedCount.textContent = `${pinned.length} / 6`;
  }
  if (els.homePinnedGrid) {
    els.homePinnedGrid.innerHTML = "";
    els.homePinnedGrid.setAttribute("data-count", String(pinned.length));
    if (pinned.length === 0) {
      const emp = document.createElement("div");
      emp.className = "sidebar-empty";
      emp.style.padding = "16px";
      emp.textContent = "Fixe até 6 notas para exibi-las aqui em blocos com ícone e cor.";
      els.homePinnedGrid.appendChild(emp);
    } else {
      pinned.forEach((n, i) => els.homePinnedGrid.appendChild(buildPinnedBentoCard(n, i)));
    }
  }

  renderCustomHotkeys();

  if (els.homeQuickLinks) {
    els.homeQuickLinks.innerHTML = "";
    const links = state.config?.quick_links || [];
    if (links.length === 0) {
      const emp = document.createElement("div");
      emp.className = "sidebar-empty";
      emp.style.padding = "16px";
      emp.textContent = "Adicione links rápidos para outras notas [[Nota]] ou sites externos (https://...).";
      els.homeQuickLinks.appendChild(emp);
    } else {
      links.forEach((lnk) => {
        const card = document.createElement("div");
        card.className = "home-link-card";
        const isExt = lnk.kind === "url" || /^https?:\/\//i.test(lnk.target || "");
        const noteMatch = !isExt
          ? state.notes.find(
              (n) =>
                !n.trashed &&
                (n.id === lnk.target ||
                  n.title.toLowerCase() === (lnk.target || "").toLowerCase())
            )
          : null;

        card.innerHTML = `
          <span class="home-link-icon">${renderNoteIconHtml(lnk.icon || (isExt ? "icon:globe" : "icon:file-text"), 15)}</span>
          <div class="home-link-body">
            <span class="home-link-title">${escapeHtml(lnk.title || (noteMatch ? noteMatch.title : lnk.target))}</span>
            <span class="home-link-meta">${escapeHtml(isExt ? lnk.target : noteMatch ? `Nota vinculada · ${noteMatch.folder || "Raiz"}` : `Nota: [[${lnk.target}]]`)}</span>
          </div>
          <button type="button" class="home-link-del" title="Remover atalho">${icon("x", 12)}</button>
        `;

        card.querySelector(".home-link-del")?.addEventListener("click", (e) => {
          e.stopPropagation();
          const next = (state.config?.quick_links || []).filter((x) => x.id !== lnk.id);
          patchConfig({ quick_links: next });
        });

        card.addEventListener("click", async () => {
          if (isExt) {
            openExternalUrlSafe(lnk.target);
          } else if (noteMatch) {
            state.showHomepage = false;
            await selectNote(noteMatch.id);
          } else {
            await openOrCreateWikiLinkedNote(lnk.target);
          }
        });
        els.homeQuickLinks.appendChild(card);
      });
    }
  }
}

function openAddQuickLinkModal() {
  const activeNotes = state.notes.filter((n) => !n.trashed);
  const noteOpts = activeNotes
    .map((n) => `<option value="${escapeHtml(n.title)}">${escapeHtml(n.title)}</option>`)
    .join("");
  const presetIcons = [
    "icon:file-text",
    "icon:globe",
    "icon:link",
    "icon:bookmark",
    "icon:rocket",
    "icon:star",
    "icon:briefcase",
    "icon:book-open",
    "icon:folder",
    "icon:compass",
  ];
  let selectedIcon = "icon:file-text";

  openModal({
    title: "Novo acesso rápido / link",
    bodyHtml: `
      <div class="field-block">
        <label for="ql-kind" class="field-label">Tipo de link</label>
        <select id="ql-kind" class="select-input" style="width:100%;height:36px">
          <option value="note">Vincular a outra nota do Vinco</option>
          <option value="url">Link externo para site (https://...)</option>
        </select>
      </div>
      <div class="field-block" id="ql-note-wrap">
        <label for="ql-note-select" class="field-label">Escolher nota existente (ou digite abaixo)</label>
        <select id="ql-note-select" class="select-input" style="width:100%;height:36px">
          <option value="">— Selecionar nota —</option>
          ${noteOpts}
        </select>
      </div>
      <div class="field-block">
        <label for="ql-target" class="field-label">Destino (Nome da nota ou URL https://...)</label>
        <input type="text" id="ql-target" class="text-input" placeholder="Ex.: Projetos 2026 ou https://github.com" autocomplete="off">
      </div>
      <div class="field-block">
        <label for="ql-title" class="field-label">Título do cartão (opcional)</label>
        <input type="text" id="ql-title" class="text-input" placeholder="Ex.: Painel do Projeto" autocomplete="off">
      </div>
      <div class="field-block">
        <span class="field-label">Ícone (ou emoji personalizado opcional)</span>
        <div id="ql-icon-row" class="ql-icon-row">
          ${presetIcons
            .map(
              (ic) =>
                `<button type="button" class="ql-icon-chip${ic === selectedIcon ? " is-active" : ""}" data-ql-icon="${ic}" title="${ic.slice(5)}">${renderNoteIconHtml(ic, 15)}</button>`
            )
            .join("")}
        </div>
        <input type="text" id="ql-icon-custom" class="text-input" placeholder="Opcional: digite um emoji personalizado" maxlength="8" style="margin-top:8px">
        <p id="ql-err" class="field-error" hidden></p>
      </div>
    `,
    confirmLabel: "Adicionar atalho",
    onOpen: () => {
      const kindSel = $("ql-kind");
      const noteWrap = $("ql-note-wrap");
      const noteSel = $("ql-note-select");
      const targetInp = $("ql-target");
      const titleInp = $("ql-title");
      const iconRow = $("ql-icon-row");
      const customInp = $("ql-icon-custom");

      const syncChips = () => {
        iconRow?.querySelectorAll(".ql-icon-chip").forEach((btn) => {
          btn.classList.toggle(
            "is-active",
            !(customInp?.value || "").trim() && btn.getAttribute("data-ql-icon") === selectedIcon
          );
        });
      };

      iconRow?.addEventListener("click", (e) => {
        const chip = e.target.closest("[data-ql-icon]");
        if (!chip) return;
        selectedIcon = chip.getAttribute("data-ql-icon");
        if (customInp) customInp.value = "";
        syncChips();
      });

      customInp?.addEventListener("input", syncChips);

      kindSel?.addEventListener("change", () => {
        const isUrl = kindSel.value === "url";
        if (noteWrap) noteWrap.hidden = isUrl;
        selectedIcon = isUrl ? "icon:globe" : "icon:file-text";
        syncChips();
      });
      noteSel?.addEventListener("change", () => {
        if (noteSel.value) {
          targetInp.value = noteSel.value;
          if (!titleInp.value) titleInp.value = noteSel.value;
        }
      });
      targetInp?.focus();
    },
    onConfirm: async () => {
      const kind = $("ql-kind").value;
      const target = ($("ql-target").value || "").trim();
      const title = ($("ql-title").value || "").trim() || target;
      const customVal = ($("ql-icon-custom")?.value || "").trim();
      const iconValue = customVal || selectedIcon || (kind === "url" ? "icon:globe" : "icon:file-text");
      const errEl = $("ql-err");
      if (!target) {
        errEl.textContent = "Informe a nota ou URL de destino.";
        errEl.hidden = false;
        return false;
      }
      const finalTarget =
        kind === "url" && !/^https?:\/\//i.test(target) ? `https://${target}` : target;
      const next = [
        ...(state.config?.quick_links || []),
        {
          id: `ql_${Date.now()}`,
          title,
          target: finalTarget,
          kind,
          icon: iconValue,
        },
      ];
      await patchConfig({ quick_links: next });
      renderHomepage();
      showToast("Atalho adicionado ao Hub.");
      return true;
    },
  });
}

async function openExternalUrlSafe(url) {
  if (!url) return;
  try {
    await invoke("open_external_url", { url });
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

async function openOrCreateWikiLinkedNote(rawTitle) {
  const clean = (rawTitle || "").trim();
  if (!clean) return;
  const existing = state.notes.find(
    (n) => !n.trashed && n.title.trim().toLowerCase() === clean.toLowerCase()
  );
  state.showHomepage = false;
  if (existing) {
    await selectNote(existing.id);
    return;
  }
  await flushSave();
  try {
    const res = await invoke("create_note", {
      title: clean,
      content: `# ${clean}\n\n`,
      folder: state.activeFolder || "",
    });
    state.notes = res.notes;
    state.folders = res.folders || state.folders;
    state.stats = res.stats;
    await selectNote(res.note.id, true);
    showToast(`Nota vinculada “${clean}” criada.`);
  } catch (err) {
    showToast(err.message);
  }
}

async function closeActiveNoteToHub() {
  await flushSave();
  await discardEmptyDayNote();
  state.drawMode = false;
  state.inkNoteId = null;
  state.ink = createEmptyInk();
  state.inkUndoStack = [];
  state.inkRedoStack = [];
  applyPageStyleToDOM();
  invoke("clear_quick_note", {}).catch(() => {});
  closeMoreMenu();
  closeNoteColorMenu();
  closeIconPicker();
  state.view = "editor";
  state.activeNote = null;
  state.showHomepage = true;
  renderNotesList();
  renderActiveView();
  renderTopTabs();
  pushNavHistory();
}

function renderActiveView() {
  const isSettings = state.view === "settings";
  const n = state.activeNote;
  // Rule: whenever no note is open, ALWAYS show the Hub behind any modal
  const isHome = state.showHomepage || !n;
  if (!n) state.showHomepage = true;

  els.editorView.hidden = false;
  els.settingsView.hidden = !isSettings;
  els.sidebarNotesPanel.hidden = false;
  if (els.sidebarSettingsPanel) els.sidebarSettingsPanel.hidden = true;
  if (els.sidebarBrand) els.sidebarBrand.textContent = "Vinco";
  els.app.classList.remove("force-sidebar-open");
  const navLayout = state.config?.nav_layout || "sidebar";
  if (els.titlebar) {
    els.titlebar.setAttribute("data-nav-mode", navLayout);
  }
  if (els.topTabsBar) {
    els.topTabsBar.hidden = navLayout !== "tabs";
  }
  els.btnSettings.setAttribute("aria-pressed", String(isSettings));
  if (els.btnTopSettings) {
    els.btnTopSettings.setAttribute("aria-pressed", String(isSettings));
  }
  if (els.btnSidebarHome) {
    els.btnSidebarHome.setAttribute("aria-pressed", String(!isSettings && isHome));
  }
  if (els.btnTopHome) {
    els.btnTopHome.setAttribute("aria-pressed", String(!isSettings && isHome));
  }
  updateNavHistoryButtons();

  const showDocTools = !isHome && Boolean(n);
  if (els.toolbarCenter) {
    els.toolbarCenter.hidden = !showDocTools || !canEditActiveNote();
  }
  if (els.toolbarDocActions) {
    els.toolbarDocActions.hidden = !showDocTools || Boolean(n.isDraft);
  }

  if (isSettings) {
    if (state.drawMode) state.drawMode = false;
    closeFindBar();
    renderSettingsViewState();
  }

  renderTopBreadcrumb();

  if (els.homeView) {
    els.homeView.hidden = !isHome;
  }
  if (els.workspaceFooter) {
    els.workspaceFooter.hidden = isHome;
  }
  els.emptyState.hidden = true;

  if (isHome) {
    applyActiveNoteColorTheme();
    els.editorSplit.hidden = true;
    els.lockedGate.hidden = true;
    els.noteTrashedBar.hidden = true;
    syncQuickActionsUI();
    syncOutlinePanelVisibility();
    syncGeneralAndCalendarActiveUI();
    closeFindBar();
    renderHomepage();
    els.saveStatus.textContent = "Hub inicial";
    if (els.docPathControl) els.docPathControl.innerHTML = "";
    updateWordMetrics("");
    return;
  }

  applyActiveNoteColorTheme();
  renderNoteColorSwatches();
  syncActiveNoteIconDisplay();
  syncGeneralAndCalendarActiveUI();

  if (els.btnNoteColor) {
    els.btnNoteColor.hidden = n.trashed;
  }
  if (els.btnDrawMode) {
    els.btnDrawMode.hidden = n.trashed || (n.locked && !n.unlocked);
  }
  if (els.btnPageStyle) {
    els.btnPageStyle.hidden = n.trashed || (n.locked && !n.unlocked);
  }

  els.btnFavNote.innerHTML = icon("star", 15);
  els.btnFavNote.setAttribute("aria-pressed", String(Boolean(n.favorite)));
  els.btnFavNote.setAttribute("aria-label", n.favorite ? "Remover dos favoritos" : "Favoritar nota");
  els.btnFavNote.title = n.favorite ? "Remover dos favoritos" : "Favoritar nota";
  els.btnFavNote.hidden = n.trashed;

  els.btnPinNote.innerHTML = icon("pin", 15);
  els.btnPinNote.setAttribute("aria-pressed", String(n.pinned));
  els.btnPinNote.setAttribute("aria-label", n.pinned ? "Desafixar nota" : "Fixar nota no topo");
  els.btnPinNote.title = n.pinned ? "Desafixar nota (Ctrl+Shift+P)" : "Fixar nota (Ctrl+Shift+P)";
  els.btnPinNote.hidden = n.trashed;

  els.btnLockNote.innerHTML = icon(n.locked ? "lock" : "lock-open", 15);
  els.btnLockNote.setAttribute("aria-pressed", String(n.locked));
  els.btnLockNote.setAttribute(
    "aria-label",
    n.locked ? "Remover proteção da nota" : "Proteger nota com senha local"
  );
  els.btnLockNote.title = n.locked
    ? "Remover proteção da nota (Ctrl+L)"
    : "Proteger nota (Ctrl+L)";
  els.btnLockNote.hidden = n.trashed;

  els.btnTrashNote.hidden = n.trashed;
  els.noteTrashedBar.hidden = !n.trashed;

  if (n.locked && !n.unlocked) {
    els.lockedGate.hidden = false;
    els.editorSplit.hidden = true;
    syncQuickActionsUI();
    syncOutlinePanelVisibility();
    closeFindBar();
    els.unlockError.hidden = true;
    els.unlockPassword.value = "";
    updateWordMetrics("");
    renderSaveStatusLabel();
    requestAnimationFrame(() => els.unlockPassword.focus());
    return;
  }

  els.lockedGate.hidden = true;
  els.editorSplit.hidden = false;

  const mode = state.editorMode || "rich"; // "rich" | "live" | "markdown"
  const isMdPreview = mode === "markdown" && state.mdPreview && !n.trashed;
  if (isMdPreview) {
    closeFindBar();
  }
  syncQuickActionsUI();
  syncOutlinePanelVisibility();

  renderDocPathControl(n);

  const dt = new Date(n.updated_at);
  if (Number.isNaN(dt.getTime())) {
    els.noteTimestamp.textContent = "—";
    els.noteTimestamp.title = "";
  } else {
    els.noteTimestamp.textContent = `${shortDateFmt.format(dt)}, ${timeFmt.format(dt)}`;
    els.noteTimestamp.title = `Atualizada em ${dateTimeFmt.format(dt)}`;
  }
  els.noteLockPill.hidden = !n.locked;

  const parsedNote = extractInkFromMarkdown(n.content || "");
  const cleanText = parsedNote.text;
  if (state.inkNoteId !== n.id) {
    state.inkNoteId = n.id;
    state.ink = parsedNote.ink;
    state.inkUndoStack = [];
    state.inkRedoStack = [];
    state.inkDraftStroke = null;
    state.drawInkVisible = true;
  }

  const isBlankTitle = n.title === "Nota sem título" && !cleanText && state.ink.strokes.length === 0;
  // "Tabela" is the automatic list label of a note that starts with a table
  const isTableTitle = n.title === "Tabela" && /^\s*(<!--\s*folio-table:.*-->\s*)?\|/.test(cleanText);
  els.editorTitle.value = isBlankTitle || isTableTitle ? "" : n.title;
  els.editorTitle.readOnly = n.trashed;
  syncEditorTitleFx(els.editorTitle.value, { animate: false, noteId: n.id });
  els.editorBody.value = cleanText;
  els.editorBody.readOnly = n.trashed;

  if (els.btnMdPreview) {
    els.btnMdPreview.hidden = mode !== "markdown";
    els.btnMdPreview.setAttribute("aria-pressed", String(Boolean(state.mdPreview)));
    els.btnMdPreview.innerHTML = icon(state.mdPreview ? "eye-off" : "eye", 15);
    els.btnMdPreview.title = state.mdPreview
      ? "Voltar ao código Markdown (.md) (Ctrl+E)"
      : "Pré-visualizar Markdown renderizado (Ctrl+E)";
  }
  const menuMdItem = $("menu-md-preview-item");
  if (menuMdItem) {
    menuMdItem.hidden = mode !== "markdown";
  }

  if (els.richEditor) {
    els.richEditor.hidden = mode !== "rich";
    els.richEditor.contentEditable = n.trashed ? "false" : "true";
  }
  if (els.liveEditor) {
    els.liveEditor.hidden = mode !== "live";
  }
  els.editorBody.hidden = !(mode === "markdown" && !isMdPreview);
  els.markdownPreview.hidden = !isMdPreview;

  if (mode === "rich") {
    renderRichEditorFromMarkdown(cleanText);
  } else if (mode === "live") {
    renderLiveEditor(cleanText);
  } else if (isMdPreview) {
    renderMarkdownPreview(cleanText);
  } else {
    autoResizeTextarea();
  }

  updateWordMetrics(cleanText);
  renderDocumentOutline();
  renderNoteAttachmentsTray();
  applyPageStyleToDOM();
  syncCraftStyleInspectorUI();
  syncDrawModeUI();
  requestAnimationFrame(() => resizeAndRenderInkCanvas());
  renderSaveStatusLabel();
}

// ============================================================================
// Optimized Media & Attachments Engine (Images, Videos, PDF Thumbs, Cards,
// Free Resize & Positioning: Inline, Float Left/Right, Over/Behind Text)
// ============================================================================

const AUDIO_EXTS = new Set(["mp3", "m4a", "wav", "ogg", "aac", "flac"]);
const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "m4v", "mkv", "avi", "ogv"]);
const IMAGE_EXTS = new Set(["webp", "png", "jpg", "jpeg", "gif", "svg", "bmp"]);
const TEXT_PREVIEW_EXTS = new Set([
  "txt", "csv", "md", "json", "xml", "html", "htm", "yml", "yaml",
  "log", "ini", "toml", "js", "ts", "py", "rs", "css", "sql",
]);

const MEDIA_LAYOUTS = new Set([
  "left", "center", "right", "full", "float-left", "float-right", "over-text", "behind-text",
]);

function extractAttachmentIdFromUrl(url) {
  const s = String(url || "");
  const m = s.match(/^(?:folio:\/\/localhost|https?:\/\/folio\.localhost)?\/attachments\/([a-zA-Z0-9._-]+)$/);
  return m ? m[1] : null;
}

function resolveAttachmentDisplayUrl(src) {
  const attId = extractAttachmentIdFromUrl(src);
  if (attId && IS_NATIVE_DESKTOP) {
    // On Windows WebView2, wry serves custom protocol `folio` at http://folio.localhost
    const origin = window.location?.origin;
    if (origin && origin !== "null" && /^https?:|^folio:/i.test(origin)) {
      return `${origin}/attachments/${attId}`;
    }
    return `/attachments/${attId}`;
  }
  return src;
}

function getFileExtension(nameOrUrl) {
  const clean = String(nameOrUrl || "").split(/[?#]/)[0];
  const dot = clean.lastIndexOf(".");
  return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : "";
}

function supportsMediaPreview(kind, ext) {
  if (kind === "image" || kind === "video" || kind === "pdf") return true;
  if (kind === "file" && TEXT_PREVIEW_EXTS.has((ext || "").toLowerCase())) return true;
  return false;
}

function parseMediaMeta(rawLabel, kind, ext) {
  const parts = String(rawLabel || "").split("|");
  const name = (parts[0] || "").trim() || (kind === "image" ? "Imagem" : kind === "video" ? "Vídeo" : kind === "pdf" ? "Documento.pdf" : kind === "audio" ? "Áudio" : "Arquivo");
  const canPreview = supportsMediaPreview(kind, ext);
  const meta = {
    name,
    width: 0, // 0 = full/auto
    layout: "center",
    mode: canPreview ? "preview" : "card",
    x: 0,
    y: 0,
  };

  for (let i = 1; i < parts.length; i++) {
    const tok = parts[i].trim();
    if (!tok) continue;
    const low = tok.toLowerCase();
    if (low === "sm") { meta.width = 280; continue; }
    if (low === "md") { meta.width = 480; continue; }
    if (low === "lg") { meta.width = 0; continue; }
    const kv = tok.match(/^([a-z]+)=(.+)$/i);
    if (!kv) continue;
    const k = kv[1].toLowerCase();
    const v = kv[2].trim();
    if (k === "w") {
      const n = Math.round(Number(v));
      if (Number.isFinite(n) && n >= 120 && n <= 1400) meta.width = n;
    } else if (k === "layout" && MEDIA_LAYOUTS.has(v.toLowerCase())) {
      meta.layout = v.toLowerCase();
    } else if (k === "mode" && (v === "preview" || v === "card")) {
      meta.mode = v === "preview" && !canPreview ? "card" : v;
    } else if (k === "x") {
      const n = Math.round(Number(v));
      if (Number.isFinite(n)) meta.x = n;
    } else if (k === "y") {
      const n = Math.round(Number(v));
      if (Number.isFinite(n)) meta.y = n;
    }
  }
  return meta;
}

function serializeMediaMeta(meta, kind, ext) {
  const cleanName = String(meta.name || "Anexo").replace(/[|\[\]()]/g, " ").trim() || "Anexo";
  const tokens = [cleanName];
  const canPreview = supportsMediaPreview(kind, ext);
  const defaultMode = canPreview ? "preview" : "card";
  if (meta.width && meta.width > 0) tokens.push(`w=${Math.round(meta.width)}`);
  if (meta.layout && meta.layout !== "center") tokens.push(`layout=${meta.layout}`);
  if (meta.mode && meta.mode !== defaultMode) tokens.push(`mode=${meta.mode}`);
  if ((meta.layout === "over-text" || meta.layout === "behind-text") && (meta.x || meta.y)) {
    tokens.push(`x=${Math.round(meta.x || 0)}`);
    tokens.push(`y=${Math.round(meta.y || 0)}`);
  }
  return tokens.join("|");
}

function formatAudioDuration(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function buildMediaInlineStyle(meta) {
  const styles = [];
  if (meta.width && meta.width > 0) {
    styles.push(`width:${meta.width}px`);
  }
  if (meta.layout === "over-text" || meta.layout === "behind-text") {
    styles.push(`left:${meta.x || 0}px`);
    styles.push(`top:${meta.y || 0}px`);
    if (!meta.width || meta.width <= 0) {
      styles.push("width:340px");
    }
  }
  return styles.length ? ` style="${styles.join(";")}"` : "";
}

function buildMediaControlsHtml({ kind, meta, canPreview }) {
  const isSm = meta.width > 0 && meta.width <= 300;
  const isMd = meta.width > 300 && meta.width <= 540;
  const isLg = meta.width > 540;
  const lay = meta.layout || "center";
  const isFree = lay === "over-text" || lay === "behind-text";

  return (
    `<div class="folio-media-toolbar" contenteditable="false">` +
      (isFree
        ? `<button type="button" class="folio-media-tb-btn folio-media-drag-handle" data-media-drag="1" title="Arrastar posição">${icon("move", 12)}</button>`
        : "") +
      `<button type="button" class="folio-media-tb-btn${isSm ? " is-active" : ""}" data-media-resize="260" title="Pequeno (260px)">P</button>` +
      `<button type="button" class="folio-media-tb-btn${isMd ? " is-active" : ""}" data-media-resize="440" title="Médio (440px)">M</button>` +
      `<button type="button" class="folio-media-tb-btn${isLg ? " is-active" : ""}" data-media-resize="full" title="Largura total">G</button>` +
      `<button type="button" class="folio-media-tb-btn${meta.width ? "" : " is-active"}" data-media-resize="0" title="Tamanho original">1:1</button>` +
      `<span class="folio-media-tb-sep"></span>` +
      `<button type="button" class="folio-media-tb-btn${lay === "left" ? " is-active" : ""}" data-media-layout="left" title="Alinhar à esquerda">${icon("align-left", 12)}</button>` +
      `<button type="button" class="folio-media-tb-btn${lay === "center" ? " is-active" : ""}" data-media-layout="center" title="Centralizar">${icon("align-center", 12)}</button>` +
      `<button type="button" class="folio-media-tb-btn${lay === "right" ? " is-active" : ""}" data-media-layout="right" title="Alinhar à direita">${icon("align-right", 12)}</button>` +
      `<button type="button" class="folio-media-tb-btn${lay === "float-left" ? " is-active" : ""}" data-media-layout="float-left" title="Ao lado do texto (Esquerda)">◧</button>` +
      `<button type="button" class="folio-media-tb-btn${lay === "float-right" ? " is-active" : ""}" data-media-layout="float-right" title="Ao lado do texto (Direita)">◨</button>` +
      `<button type="button" class="folio-media-tb-btn${lay === "over-text" ? " is-active" : ""}" data-media-layout="over-text" title="Por cima do texto (arrastável)">${icon("bring-to-front", 12)}</button>` +
      `<button type="button" class="folio-media-tb-btn${lay === "behind-text" ? " is-active" : ""}" data-media-layout="behind-text" title="Por baixo do texto (arrastável)">${icon("send-to-back", 12)}</button>` +
      `<span class="folio-media-tb-sep"></span>` +
      (canPreview
        ? `<button type="button" class="folio-media-tb-btn" data-media-toggle-mode="${meta.mode === "preview" ? "card" : "preview"}" title="${meta.mode === "preview" ? "Mostrar como cartão compacto" : "Mostrar pré-visualização"}">${icon(meta.mode === "preview" ? "layout-list" : "eye", 12)}</button>`
        : "") +
      `<button type="button" class="folio-media-tb-btn" data-media-open="${escapeHtml(kind)}" title="Abrir visualizador">${icon("zoom-in", 12)}</button>` +
      `<button type="button" class="folio-media-tb-btn" data-media-download="1" title="Baixar arquivo">${icon("download", 12)}</button>` +
      `<button type="button" class="folio-media-tb-btn is-danger" data-media-remove="1" title="Remover da nota">${icon("trash-2", 12)}</button>` +
    `</div>`
  );
}

function buildMediaBlockHtml({ kind, rawLabel, src }) {
  const attId = extractAttachmentIdFromUrl(src) || "";
  const ext = (getFileExtension(rawLabel.split("|")[0]) || getFileExtension(src) || "").toLowerCase();
  const meta = parseMediaMeta(rawLabel, kind, ext);
  const canPreview = supportsMediaPreview(kind, ext);
  const displaySrc = resolveAttachmentDisplayUrl(src);
  const safeSrc = escapeHtml(src);
  const safeDisplaySrc = escapeHtml(displaySrc);
  const safeName = escapeHtml(meta.name);
  const dataAttrs =
    `data-media-kind="${escapeHtml(kind)}" ` +
    `data-media-src="${safeSrc}" ` +
    `data-media-name="${safeName}" ` +
    `data-media-alt="${safeName}" ` +
    `data-media-width="${meta.width || 0}" ` +
    `data-media-layout="${escapeHtml(meta.layout)}" ` +
    `data-media-mode="${escapeHtml(meta.mode)}" ` +
    `data-media-x="${meta.x || 0}" ` +
    `data-media-y="${meta.y || 0}" ` +
    `data-att-id="${escapeHtml(attId)}" ` +
    `contenteditable="false"`;
  const styleAttr = buildMediaInlineStyle(meta);

  // Audio card (always inline player with resize/layout support)
  if (kind === "audio") {
    return (
      `<div class="folio-media-block folio-audio-card" ${dataAttrs}${styleAttr}>` +
        `<audio class="folio-audio-el" preload="metadata" src="${safeDisplaySrc}"></audio>` +
        `<button type="button" class="folio-audio-play" data-audio-toggle="1" aria-label="Reproduzir ou pausar áudio">${icon("play", 14)}</button>` +
        `<div class="folio-audio-main">` +
          `<div class="folio-audio-top">` +
            `<span class="folio-audio-name" title="${safeName}">${safeName}</span>` +
            `<span class="folio-audio-time">0:00 / 0:00</span>` +
          `</div>` +
          `<input type="range" class="folio-audio-seek" min="0" max="100" value="0" step="0.1" aria-label="Progresso do áudio">` +
        `</div>` +
        `<div class="folio-audio-actions">` +
          `<button type="button" class="icon-btn" data-audio-mute="1" title="Silenciar / Ativar som">${icon("volume-2", 14)}</button>` +
          `<button type="button" class="icon-btn" data-media-download="1" title="Baixar áudio">${icon("download", 14)}</button>` +
          `<button type="button" class="icon-btn icon-btn-danger" data-media-remove="1" title="Remover da nota">${icon("trash-2", 14)}</button>` +
        `</div>` +
        `<div class="folio-media-resize-handle" data-media-resize-handle="1" title="Arraste para redimensionar"></div>` +
      `</div>`
    );
  }

  // Compact Card Mode (default for non-previewable docs, or user-toggled for any media)
  if (meta.mode === "card") {
    const extBadge = (ext || (kind === "pdf" ? "pdf" : kind === "video" ? "mp4" : kind === "image" ? "img" : "doc")).toUpperCase().slice(0, 5);
    const sub =
      kind === "pdf"
        ? "Documento PDF · Clique para abrir"
        : kind === "video"
          ? `Vídeo ${extBadge} · Clique para reproduzir`
          : kind === "image"
            ? `Imagem ${extBadge} · Clique para ampliar`
            : TEXT_PREVIEW_EXTS.has(ext)
              ? `Arquivo ${extBadge} · Clique para visualizar`
              : `Documento ${extBadge} · Clique para abrir`;

    return (
      `<div class="folio-media-block folio-doc-card${kind === "pdf" ? " is-pdf" : ""}${kind === "video" ? " is-video" : ""}" ${dataAttrs}${styleAttr} data-media-open="${escapeHtml(kind)}">` +
        buildMediaControlsHtml({ kind, meta, canPreview }) +
        `<span class="folio-doc-badge">${escapeHtml(extBadge)}</span>` +
        `<div class="folio-doc-info">` +
          `<span class="folio-doc-name" title="${safeName}">${safeName}</span>` +
          `<span class="folio-doc-sub">${escapeHtml(sub)}</span>` +
        `</div>` +
        `<div class="folio-doc-actions">` +
          (canPreview
            ? `<button type="button" class="icon-btn" data-media-toggle-mode="preview" title="Mostrar pré-visualização">${icon("eye", 14)}</button>`
            : `<button type="button" class="icon-btn" data-media-open="${escapeHtml(kind)}" title="Abrir">${icon("eye", 14)}</button>`) +
          `<button type="button" class="icon-btn" data-media-download="1" title="Salvar cópia">${icon("download", 14)}</button>` +
          `<button type="button" class="icon-btn icon-btn-danger" data-media-remove="1" title="Remover da nota">${icon("trash-2", 14)}</button>` +
        `</div>` +
        `<div class="folio-media-resize-handle" data-media-resize-handle="1" title="Arraste para redimensionar"></div>` +
      `</div>`
    );
  }

  // Rich Preview Mode (Default for Image, Video, PDF, and Text/Code files)
  let bodyHtml = "";
  let extraClass = "";

  if (kind === "image") {
    extraClass = "folio-drawing-figure folio-image-figure";
    bodyHtml = `<img src="${safeDisplaySrc}" alt="${safeName}" class="folio-drawing-img folio-media-img" data-media-open="image" draggable="false">`;
  } else if (kind === "video") {
    extraClass = "folio-image-figure folio-video-figure";
    bodyHtml =
      `<div class="folio-video-wrap">` +
        `<video class="folio-media-video" src="${safeDisplaySrc}" controls preload="metadata" playsinline></video>` +
      `</div>`;
  } else if (kind === "pdf") {
    extraClass = "folio-image-figure folio-pdf-figure";
    bodyHtml =
      `<div class="folio-pdf-preview-wrap" data-media-open="pdf">` +
        `<iframe class="folio-pdf-thumb-frame" src="${safeDisplaySrc}#page=1&toolbar=0&navpanes=0&scrollbar=0&view=FitH" title="${safeName}" loading="lazy"></iframe>` +
        `<div class="folio-pdf-thumb-overlay" data-media-open="pdf">` +
          `<span class="folio-pdf-pill">PDF · 1ª página · Clique para ler</span>` +
        `</div>` +
      `</div>`;
  } else {
    // Text / Code / CSV / JSON / Markdown miniature first-page preview
    extraClass = "folio-image-figure folio-text-figure";
    bodyHtml =
      `<div class="folio-text-preview-wrap" data-text-preview-src="${safeDisplaySrc}" data-media-open="file">` +
        `<pre class="folio-text-preview-body">Carregando pré-visualização…</pre>` +
      `</div>`;
  }

  return (
    `<figure class="folio-media-block ${extraClass}" ${dataAttrs}${styleAttr}>` +
      bodyHtml +
      buildMediaControlsHtml({ kind, meta, canPreview }) +
      `<figcaption class="folio-image-caption">` +
        `<span class="truncate">${safeName}</span>` +
        `<span class="folio-media-dim-badge" aria-hidden="true"></span>` +
      `</figcaption>` +
      `<div class="folio-media-resize-handle" data-media-resize-handle="1" title="Arraste para redimensionar"></div>` +
    `</figure>`
  );
}

function buildImageFigureHtml(altRaw, src) {
  return buildMediaBlockHtml({ kind: "image", rawLabel: altRaw || "Imagem", src });
}

function buildVideoFigureHtml(nameRaw, src) {
  return buildMediaBlockHtml({ kind: "video", rawLabel: nameRaw || "Vídeo", src });
}

function buildAudioCardHtml(nameRaw, src) {
  return buildMediaBlockHtml({ kind: "audio", rawLabel: nameRaw || "Áudio", src });
}

function buildDocCardHtml(nameRaw, src, isPdf) {
  return buildMediaBlockHtml({ kind: isPdf ? "pdf" : "file", rawLabel: nameRaw || "Documento", src });
}

// Widest a block may be: the note's column and, for pictures and video, the
// width at which they reach the maximum preview height
function getMediaWidthLimits(block) {
  const column = Math.max(160, block.parentElement?.clientWidth || 720);
  const audio = block.classList.contains("folio-audio-card");
  let max = column;
  const media = block.querySelector("img.folio-media-img, video.folio-media-video");
  const w = media?.naturalWidth || media?.videoWidth;
  const h = media?.naturalHeight || media?.videoHeight;
  if (w && h) {
    const maxHeight = parseFloat(getComputedStyle(block).getPropertyValue("--media-max-h")) || 480;
    const css = getComputedStyle(block);
    const frame = ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce(
      (sum, key) => sum + (parseFloat(css[key]) || 0),
      0,
    );
    max = Math.min(column, Math.round((w / h) * maxHeight + frame));
  }
  // The audio player and file cards need more room than a picture to stay usable
  const card = block.classList.contains("folio-doc-card");
  const min = Math.min(audio ? 360 : card ? 260 : 140, max);
  return { min, max };
}

// Letting go after moving or resizing a block must not count as a click on it
function initMediaDragGuard() {
  let press = null;
  document.addEventListener(
    "pointerdown",
    (e) => {
      press = e.target.closest?.(".folio-media-block") ? { x: e.clientX, y: e.clientY } : null;
    },
    true,
  );
  document.addEventListener(
    "click",
    (e) => {
      const moved = press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4;
      press = null;
      if (!moved) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
}

function persistMediaBlockMutation(mediaEl) {
  if (!mediaEl || !state.activeNote) return;
  if (state.editorMode === "rich") {
    syncRichEditorToNote();
    return;
  }
  const src = mediaEl.getAttribute("data-media-src") || "";
  if (!src) return;
  const kind = mediaEl.getAttribute("data-media-kind") || "file";
  const name = mediaEl.getAttribute("data-media-name") || mediaEl.getAttribute("data-media-alt") || "Anexo";
  const ext = getFileExtension(name) || getFileExtension(src);
  const meta = {
    name,
    width: Number(mediaEl.getAttribute("data-media-width")) || 0,
    layout: mediaEl.getAttribute("data-media-layout") || "center",
    mode: mediaEl.getAttribute("data-media-mode") || (supportsMediaPreview(kind, ext) ? "preview" : "card"),
    x: Number(mediaEl.getAttribute("data-media-x")) || 0,
    y: Number(mediaEl.getAttribute("data-media-y")) || 0,
  };
  const label = serializeMediaMeta(meta, kind, ext);
  const replacement = kind === "image" ? `![${label}](${src})` : `[${kind}:${label}](${src})`;
  const esc = src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const updated = String(state.activeNote.content || "").replace(
    new RegExp(`!?\\[[^\\]]*\\]\\(${esc}\\)`),
    replacement
  );
  state.activeNote.content = updated;
  els.editorBody.value = updated;
  scheduleSave();
  if (state.editorMode === "live") renderLiveEditor(updated, false);
  else if (state.mdPreview) renderMarkdownPreview(updated);
}

function hydrateMediaElementsIn(container) {
  if (!container) return;

  // Resolve IndexedDB blob URLs when running in Web/PWA mode
  if (!IS_NATIVE_DESKTOP) {
    container.querySelectorAll("[data-att-id]").forEach(async (el) => {
      const attId = el.getAttribute("data-att-id");
      if (!attId) return;
      const blobUrl = await resolvePwaAttachmentUrl(attId);
      if (!blobUrl) return;
      const img = el.querySelector("img");
      if (img) img.src = blobUrl;
      const vid = el.querySelector("video");
      if (vid) vid.src = blobUrl;
      const aud = el.querySelector("audio");
      if (aud) aud.src = blobUrl;
      const pdfFrame = el.querySelector(".folio-pdf-thumb-frame");
      if (pdfFrame) pdfFrame.src = `${blobUrl}#page=1&toolbar=0&navpanes=0&scrollbar=0&view=FitH`;
      const txtWrap = el.querySelector(".folio-text-preview-wrap");
      if (txtWrap) txtWrap.setAttribute("data-text-preview-src", blobUrl);
    });
  }

  // Hydrate first-page text/code previews
  container.querySelectorAll(".folio-text-preview-wrap[data-text-preview-src]").forEach(async (wrap) => {
    if (wrap.dataset.previewLoaded === "1") return;
    wrap.dataset.previewLoaded = "1";
    const pre = wrap.querySelector(".folio-text-preview-body");
    const url = wrap.getAttribute("data-text-preview-src");
    if (!pre || !url) return;
    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      const text = await resp.text();
      const previewLines = text.replace(/\r\n/g, "\n").split("\n").slice(0, 14).join("\n");
      pre.textContent = previewLines.length > 1200 ? `${previewLines.slice(0, 1200)}…` : (previewLines || "(Arquivo vazio)");
    } catch {
      pre.textContent = "Clique para abrir a pré-visualização completa.";
    }
  });

  // Bind free drag-to-resize handles on all media blocks
  container.querySelectorAll(".folio-media-block").forEach((block) => {
    if (block.dataset.mediaInteractiveBound === "1") return;
    block.dataset.mediaInteractiveBound = "1";

    const resizeHandle = block.querySelector("[data-media-resize-handle]");
    if (resizeHandle) {
      resizeHandle.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startW = block.getBoundingClientRect().width;
        const { min: minW, max: maxW } = getMediaWidthLimits(block);
        // A centred block grows on both sides, a right-aligned one towards the left
        const layout = block.getAttribute("data-media-layout") || "center";
        const factor = /^(center|full)$/.test(layout) ? 2 : /right$/.test(layout) ? -1 : 1;
        const badge = block.querySelector(".folio-media-dim-badge");
        block.classList.add("is-resizing");

        const onMove = (ev) => {
          const delta = (ev.clientX - startX) * factor;
          const nextW = Math.round(Math.max(minW, Math.min(maxW, startW + delta)));
          block.style.width = `${nextW}px`;
          block.setAttribute("data-media-width", String(nextW));
          if (badge) badge.textContent = `${nextW} px`;
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          block.classList.remove("is-resizing");
          if (badge) setTimeout(() => { badge.textContent = ""; }, 900);
          persistMediaBlockMutation(block);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    }

    // Bind free drag-to-move handle for over-text / behind-text modes
    const free = /^(over|behind)-text$/.test(block.getAttribute("data-media-layout") || "");
    const dragHandle = block.querySelector("[data-media-drag]");
    if (free || dragHandle) {
      // A free block moves by its body as well as by the handle in its toolbar
      block.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        if (!e.target.closest("[data-media-drag]") && e.target.closest("button, input, video, [data-media-resize-handle]")) return;
        e.preventDefault();
        e.stopPropagation();
        const startClientX = e.clientX;
        const startClientY = e.clientY;
        const origX = Number(block.getAttribute("data-media-x")) || 0;
        const origY = Number(block.getAttribute("data-media-y")) || 0;
        block.classList.add("is-dragging-media");

        const onMove = (ev) => {
          const nx = Math.round(origX + (ev.clientX - startClientX));
          const ny = Math.round(origY + (ev.clientY - startClientY));
          block.style.left = `${nx}px`;
          block.style.top = `${ny}px`;
          block.setAttribute("data-media-x", String(nx));
          block.setAttribute("data-media-y", String(ny));
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          block.classList.remove("is-dragging-media");
          persistMediaBlockMutation(block);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    }
  });

  // Bind minimalist custom audio players
  container.querySelectorAll(".folio-audio-card").forEach((card) => {
    if (card.dataset.audioBound === "1") return;
    card.dataset.audioBound = "1";
    const audioEl = card.querySelector(".folio-audio-el");
    const playBtn = card.querySelector("[data-audio-toggle]");
    const muteBtn = card.querySelector("[data-audio-mute]");
    const seekEl = card.querySelector(".folio-audio-seek");
    const timeEl = card.querySelector(".folio-audio-time");
    if (!audioEl || !playBtn || !seekEl || !timeEl) return;

    const updateTimeUI = () => {
      const cur = audioEl.currentTime || 0;
      const dur = Number.isFinite(audioEl.duration) ? audioEl.duration : 0;
      timeEl.textContent = `${formatAudioDuration(cur)} / ${formatAudioDuration(dur)}`;
      if (dur > 0) {
        seekEl.value = String((cur / dur) * 100);
      }
    };

    audioEl.addEventListener("loadedmetadata", updateTimeUI);
    audioEl.addEventListener("timeupdate", updateTimeUI);
    audioEl.addEventListener("ended", () => {
      playBtn.innerHTML = icon("play", 14);
      seekEl.value = "0";
    });
    audioEl.addEventListener("pause", () => {
      playBtn.innerHTML = icon("play", 14);
    });
    audioEl.addEventListener("play", () => {
      document.querySelectorAll(".folio-audio-el").forEach((other) => {
        if (other !== audioEl && !other.paused) other.pause();
      });
      playBtn.innerHTML = icon("pause", 14);
    });

    playBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (audioEl.paused) {
        audioEl.play().catch(() => showToast("Não foi possível reproduzir este áudio."));
      } else {
        audioEl.pause();
      }
    });

    seekEl.addEventListener("input", (e) => {
      e.stopPropagation();
      if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        audioEl.currentTime = (Number(seekEl.value) / 100) * audioEl.duration;
      }
    });
    seekEl.addEventListener("mousedown", (e) => e.stopPropagation());

    muteBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      audioEl.muted = !audioEl.muted;
      muteBtn.innerHTML = icon(audioEl.muted ? "volume-x" : "volume-2", 14);
    });
  });
}

function parseAttachmentsFromMarkdown(md) {
  const found = [];
  const seen = new Set();
  const text = String(md || "");

  // Match images: ![alt](folio://localhost/attachments/id)
  const imgRe = /!\[([^\]]*)\]\((folio:\/\/localhost\/attachments\/[a-zA-Z0-9._-]+)\)/g;
  let m;
  while ((m = imgRe.exec(text)) !== null) {
    const src = m[2];
    const attId = extractAttachmentIdFromUrl(src);
    if (!attId || seen.has(src)) continue;
    seen.add(src);
    const cleanName = (m[1] || attId).split("|")[0].trim() || attId;
    found.push({ kind: "image", name: cleanName, src, attId });
  }

  // Match video / audio / pdf / file links: [prefix:name|...](folio://localhost/attachments/id)
  const linkRe = /(?<!!)\[([^\]]+)\]\((folio:\/\/localhost\/attachments\/[a-zA-Z0-9._-]+)\)/g;
  while ((m = linkRe.exec(text)) !== null) {
    const src = m[2];
    const attId = extractAttachmentIdFromUrl(src);
    if (!attId || seen.has(src)) continue;
    seen.add(src);
    let rawLabel = m[1];
    let kind = "file";
    const prefMatch = rawLabel.match(/^(video|audio|pdf|file):(.*)$/i);
    if (prefMatch) {
      kind = prefMatch[1].toLowerCase();
      rawLabel = prefMatch[2].split("|")[0].trim() || attId;
    } else {
      rawLabel = rawLabel.split("|")[0].trim() || attId;
      const ext = getFileExtension(attId);
      if (VIDEO_EXTS.has(ext)) kind = "video";
      else if (AUDIO_EXTS.has(ext)) kind = "audio";
      else if (ext === "pdf") kind = "pdf";
      else if (IMAGE_EXTS.has(ext)) kind = "image";
    }
    found.push({ kind, name: rawLabel, src, attId });
  }
  return found;
}

function renderNoteAttachmentsTray() {
  if (!els.noteAttachmentsSection || !els.noteAttachmentsGrid) return;
  if (!state.activeNote || (state.activeNote.locked && !state.activeNote.unlocked)) {
    els.noteAttachmentsSection.hidden = true;
    return;
  }
  const items = parseAttachmentsFromMarkdown(state.activeNote.content || "");
  if (items.length === 0) {
    els.noteAttachmentsSection.hidden = true;
    els.noteAttachmentsGrid.innerHTML = "";
    return;
  }

  els.noteAttachmentsSection.hidden = false;
  if (els.noteAttachmentsCount) {
    els.noteAttachmentsCount.textContent = String(items.length);
  }
  els.noteAttachmentsGrid.innerHTML = "";

  const frag = document.createDocumentFragment();
  items.forEach((item) => {
    const card = document.createElement("div");
    card.className = "att-tray-card";
    card.dataset.attId = item.attId;

    const ext = (getFileExtension(item.name) || getFileExtension(item.attId) || "ARQ").toUpperCase();
    const displaySrc = resolveAttachmentDisplayUrl(item.src);
    const kindLabel =
      item.kind === "image"
        ? "Imagem"
        : item.kind === "video"
          ? `Vídeo · ${ext}`
          : item.kind === "pdf"
            ? "PDF · Visualizador interno"
            : item.kind === "audio"
              ? "Áudio"
              : `Documento · ${ext}`;

    const thumbHtml =
      item.kind === "image"
        ? `<span class="att-tray-thumb"><img src="${escapeHtml(displaySrc)}" alt="${escapeHtml(item.name)}"></span>`
        : item.kind === "video"
          ? `<span class="att-tray-thumb">${icon("video", 15)}</span>`
          : `<span class="att-tray-thumb">${item.kind === "audio" ? icon("file-audio", 15) : escapeHtml(ext.slice(0, 4))}</span>`;

    card.innerHTML = `
      ${thumbHtml}
      <div class="att-tray-meta">
        <span class="att-tray-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span>
        <span class="att-tray-kind">${escapeHtml(kindLabel)}</span>
      </div>
      <div class="att-tray-btns">
        <button type="button" class="icon-btn" data-tray-dl="1" title="Salvar cópia">${icon("download", 13)}</button>
        <button type="button" class="icon-btn icon-btn-danger" data-tray-del="1" title="Remover anexo da nota">${icon("trash-2", 13)}</button>
      </div>
    `;

    card.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      if (item.kind === "audio") {
        const audioCard = document.querySelector(`.folio-audio-card[data-att-id="${CSS.escape(item.attId)}"]`);
        if (audioCard) {
          audioCard.scrollIntoView({ behavior: "smooth", block: "center" });
          audioCard.querySelector("[data-audio-toggle]")?.click();
          return;
        }
      }
      openMediaViewer(item);
    });

    card.querySelector("[data-tray-dl]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      exportAttachmentById(item.attId, item.name);
    });

    card.querySelector("[data-tray-del]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      removeAttachmentFromActiveNote(item.src, item.attId);
    });

    frag.appendChild(card);
  });

  els.noteAttachmentsGrid.appendChild(frag);
  if (!IS_NATIVE_DESKTOP) {
    els.noteAttachmentsGrid.querySelectorAll(".att-tray-card[data-att-id]").forEach(async (card) => {
      const img = card.querySelector("img");
      if (!img) return;
      const u = await resolvePwaAttachmentUrl(card.dataset.attId);
      if (u) img.src = u;
    });
  }
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUint8Array(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function compressImageBlob(blob, originalName) {
  const maxDim = 1920;
  const imgUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Não foi possível decodificar a imagem."));
      el.src = imgUrl;
    });

    let targetW = img.naturalWidth || img.width;
    let targetH = img.naturalHeight || img.height;
    const longest = Math.max(targetW, targetH);
    if (longest > maxDim) {
      const scale = maxDim / longest;
      targetW = Math.max(1, Math.round(targetW * scale));
      targetH = Math.max(1, Math.round(targetH * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let outBlob = await new Promise((res) => canvas.toBlob(res, "image/webp", 0.85));
    let outExt = "webp";
    if (!outBlob || outBlob.type !== "image/webp") {
      outBlob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.86));
      outExt = "jpg";
    }

    // If compressed blob somehow grew larger than an already-small original image (<= 1920px), keep original
    if (longest <= maxDim && outBlob && blob.size < outBlob.size && blob.size <= 5 * 1024 * 1024) {
      const origExt = getFileExtension(originalName) || "png";
      return {
        blob,
        name: originalName.includes(".") ? originalName : `imagem.${origExt}`,
        mime: blob.type || "image/png",
      };
    }

    if (!outBlob) throw new Error("Falha ao otimizar imagem.");
    if (outBlob.size > 5 * 1024 * 1024) {
      outBlob = await new Promise((res) => canvas.toBlob(res, "image/webp", 0.72));
    }
    if (!outBlob || outBlob.size > 5 * 1024 * 1024) {
      throw new Error("A imagem continua acima de 5 MB mesmo após compressão.");
    }

    const baseName = originalName.replace(/\.[^.]+$/, "") || "imagem";
    return {
      blob: outBlob,
      name: `${baseName}.${outExt}`,
      mime: outBlob.type || "image/webp",
    };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

function insertAttachmentIntoActiveEditor(att) {
  if (!att || !canEditActiveNote()) return;
  const cleanLabel = (att.name || att.id).replace(/[|\[\]()]/g, " ").trim() || att.id;
  let mdBlock = "";
  let htmlBlock = "";

  if (att.kind === "image") {
    mdBlock = `![${cleanLabel}](${att.url})`;
    htmlBlock = buildImageFigureHtml(cleanLabel, att.url);
  } else if (att.kind === "video") {
    mdBlock = `[video:${cleanLabel}](${att.url})`;
    htmlBlock = buildVideoFigureHtml(cleanLabel, att.url);
  } else if (att.kind === "audio") {
    mdBlock = `[audio:${cleanLabel}](${att.url})`;
    htmlBlock = buildAudioCardHtml(cleanLabel, att.url);
  } else if (att.kind === "pdf") {
    mdBlock = `[pdf:${cleanLabel}](${att.url})`;
    htmlBlock = buildDocCardHtml(cleanLabel, att.url, true);
  } else {
    mdBlock = `[file:${cleanLabel}](${att.url})`;
    htmlBlock = buildDocCardHtml(cleanLabel, att.url, false);
  }

  insertMarkdownBlockIntoActiveEditor(mdBlock, htmlBlock);
  if (state.editorMode === "rich" && els.richEditor) {
    hydrateMediaElementsIn(els.richEditor);
  } else if (state.editorMode === "live" && els.liveEditor) {
    hydrateMediaElementsIn(els.liveEditor);
  } else if (state.mdPreview && els.markdownPreview) {
    hydrateMediaElementsIn(els.markdownPreview);
  }
  renderNoteAttachmentsTray();
}

async function attachFilesToActiveNote(fileList) {
  if (!canEditActiveNote()) {
    showToast("Abra uma nota desbloqueada para anexar arquivos.");
    return;
  }
  const files = Array.from(fileList || []).filter(Boolean);
  if (files.length === 0) return;

  for (const file of files) {
    try {
      const origName = file.name || `anexo_${Date.now()}.png`;
      const ext = getFileExtension(origName);
      const isImg = (file.type && file.type.startsWith("image/")) || IMAGE_EXTS.has(ext);
      const isVideo = (file.type && file.type.startsWith("video/")) || VIDEO_EXTS.has(ext);
      const isAudio = !isVideo && ((file.type && file.type.startsWith("audio/")) || AUDIO_EXTS.has(ext));

      let uploadName = origName;
      let uploadMime = file.type || "application/octet-stream";
      let uploadBlob = file;
      let savedPct = 0;

      if (isImg && ext !== "gif" && ext !== "svg") {
        const origSize = file.size;
        const compressed = await compressImageBlob(file, origName);
        uploadBlob = compressed.blob;
        uploadName = compressed.name;
        uploadMime = compressed.mime;
        if (origSize > uploadBlob.size) {
          savedPct = Math.round(((origSize - uploadBlob.size) / origSize) * 100);
        }
      } else {
        const maxMb = isImg ? 5 : isVideo ? 50 : isAudio ? 10 : 15;
        if (file.size > maxMb * 1024 * 1024) {
          showToast(`“${origName}” excede o limite de ${maxMb} MB.`);
          continue;
        }
      }

      const buf = await uploadBlob.arrayBuffer();
      const b64 = arrayBufferToBase64(buf);
      const res = await invoke("save_attachment", {
        name: uploadName,
        mime: uploadMime,
        data_base64: b64,
      });
      insertAttachmentIntoActiveEditor(res.attachment);
      if (res.attachment.deduplicated) {
        showToast(`Anexo reutilizado sem duplicação: ${res.attachment.name}`);
      } else if (savedPct >= 10) {
        showToast(`Imagem otimizada (-${savedPct}% · ${formatBytes(res.attachment.size)}) anexada.`);
      } else {
        showToast(`Anexo salvo (${formatBytes(res.attachment.size)}): ${res.attachment.name}`);
      }
    } catch (err) {
      showToast(err.message || "Não foi possível anexar o arquivo.");
    }
  }
}

async function pickAndAttachMedia(kind = "any") {
  if (!canEditActiveNote()) {
    showToast("Abra uma nota desbloqueada para anexar mídia.");
    return;
  }
  captureRichSelectionIfInside();
  if (!IS_NATIVE_DESKTOP) {
    if (!els.mediaFileInput) return;
    els.mediaFileInput.accept =
      kind === "image"
        ? "image/*"
        : kind === "video"
          ? "video/*,.mp4,.webm,.mov,.m4v,.mkv,.avi,.ogv"
          : kind === "audio"
            ? "audio/*"
            : kind === "pdf"
              ? ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.md,.json,.xml,.html,.yml,.yaml,.rtf,.odt,.zip"
              : "image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.md,.json,.xml,.html,.yml,.yaml,.rtf,.odt,.zip";
    els.mediaFileInput.value = "";
    els.mediaFileInput.click();
    return;
  }

  try {
    const res = await invoke("pick_attachment_file", { kind });
    if (!res?.picked) return;
    if (res.needsCompression && res.data_base64) {
      const rawBytes = base64ToUint8Array(res.data_base64);
      const rawBlob = new Blob([rawBytes], { type: res.mime || "image/png" });
      const origSize = rawBlob.size;
      const compressed = await compressImageBlob(rawBlob, res.name || "imagem.png");
      const buf = await compressed.blob.arrayBuffer();
      const saveRes = await invoke("save_attachment", {
        name: compressed.name,
        mime: compressed.mime,
        data_base64: arrayBufferToBase64(buf),
      });
      insertAttachmentIntoActiveEditor(saveRes.attachment);
      const pct = origSize > compressed.blob.size
        ? Math.round(((origSize - compressed.blob.size) / origSize) * 100)
        : 0;
      showToast(
        pct >= 10
          ? `Imagem otimizada (-${pct}% · ${formatBytes(saveRes.attachment.size)}) inserida.`
          : `Imagem inserida (${formatBytes(saveRes.attachment.size)}).`
      );
    } else if (res.attachment) {
      insertAttachmentIntoActiveEditor(res.attachment);
      showToast(
        res.attachment.deduplicated
          ? `Anexo reutilizado sem duplicar: ${res.attachment.name}`
          : `Anexo adicionado (${formatBytes(res.attachment.size)}): ${res.attachment.name}`
      );
    }
  } catch (err) {
    showToast(err.message);
  }
}

async function removeAttachmentFromActiveNote(src, attId) {
  if (!state.activeNote || state.activeNote.trashed) return;
  if (state.editorMode === "rich" && els.richEditor && !els.richEditor.hidden) {
    state.activeNote.content = serializeRichEditorToMarkdown();
  }
  const escapedSrc = src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const next = String(state.activeNote.content || "")
    .replace(new RegExp(`!?\\[[^\\]]*\\]\\(${escapedSrc}\\)`, "g"), "")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();

  state.activeNote.content = next;
  els.editorBody.value = next;
  pushHistory(next);
  renderActiveView();
  await flushSave();
  // Keep the attachment file on disk so Ctrl+Z / Undo restores the image cleanly without turning into a broken file!
  showToast("Anexo removido da nota (Ctrl+Z para desfazer).");
}

async function exportAttachmentById(attId, name) {
  if (!attId) return;
  try {
    const res = await invoke("export_attachment", { id: attId, name: name || attId });
    if (res?.exported) showToast("Cópia do anexo salva.");
  } catch (err) {
    showToast(err.message);
  }
}

function setMediaViewerZoom(nextZoom) {
  state.mediaViewerZoom = Math.max(0.5, Math.min(3, Math.round(nextZoom * 10) / 10));
  const img = els.mediaViewerStage?.querySelector(".media-viewer-img");
  if (img) {
    img.style.transform = `scale(${state.mediaViewerZoom})`;
  }
  if (els.mvZoomLabel) {
    els.mvZoomLabel.textContent = `${Math.round(state.mediaViewerZoom * 100)}%`;
  }
}

function closeMediaViewer() {
  if (!els.mediaViewerBackdrop) return;
  els.mediaViewerBackdrop.hidden = true;
  if (els.mediaViewerStage) els.mediaViewerStage.innerHTML = "";
  state.mediaViewerItem = null;
}

async function openMediaViewer({ kind, src, name, attId }) {
  if (!els.mediaViewerBackdrop || !els.mediaViewerStage) return;
  const resolvedUrl =
    !IS_NATIVE_DESKTOP && attId
      ? (await resolvePwaAttachmentUrl(attId)) || resolveAttachmentDisplayUrl(src)
      : resolveAttachmentDisplayUrl(src);
  const ext = (getFileExtension(name) || getFileExtension(attId || src) || "").toLowerCase();

  // For binary office docs (docx, xlsx, pptx, zip), open directly with Windows default app
  if (kind === "file" && !TEXT_PREVIEW_EXTS.has(ext)) {
    if (attId) {
      invoke("open_attachment", { id: attId }).catch((err) => showToast(err.message));
    }
    return;
  }

  state.mediaViewerItem = { kind, src: resolvedUrl, name: name || attId || "Arquivo", attId };
  state.mediaViewerZoom = 1;

  if (els.mediaViewerTitle) els.mediaViewerTitle.textContent = state.mediaViewerItem.name;
  if (els.mediaViewerBadge) {
    els.mediaViewerBadge.textContent =
      kind === "image" ? "IMAGEM" : kind === "video" ? "VÍDEO" : kind === "pdf" ? "PDF" : (ext || "DOC").toUpperCase();
  }

  const isImg = kind === "image";
  if (els.btnMvZoomOut) els.btnMvZoomOut.hidden = !isImg;
  if (els.btnMvZoomIn) els.btnMvZoomIn.hidden = !isImg;
  if (els.mvZoomLabel) {
    els.mvZoomLabel.hidden = !isImg;
    els.mvZoomLabel.textContent = "100%";
  }
  if (els.btnMvDownload) els.btnMvDownload.hidden = !attId;
  if (els.btnMvReveal) els.btnMvReveal.hidden = !attId || !IS_NATIVE_DESKTOP;

  els.mediaViewerStage.innerHTML = "";
  if (isImg) {
    const img = document.createElement("img");
    img.className = "media-viewer-img";
    img.src = resolvedUrl;
    img.alt = state.mediaViewerItem.name;
    els.mediaViewerStage.appendChild(img);
  } else if (kind === "video") {
    const vid = document.createElement("video");
    vid.className = "media-viewer-video";
    vid.src = resolvedUrl;
    vid.controls = true;
    vid.autoplay = true;
    vid.playsInline = true;
    els.mediaViewerStage.appendChild(vid);
  } else if (kind === "pdf") {
    const iframe = document.createElement("iframe");
    iframe.className = "media-viewer-pdf-frame";
    iframe.src = `${resolvedUrl}#toolbar=1&view=FitH`;
    iframe.title = state.mediaViewerItem.name;
    els.mediaViewerStage.appendChild(iframe);
  } else {
    const pre = document.createElement("pre");
    pre.className = "media-viewer-text";
    pre.textContent = "Carregando documento…";
    els.mediaViewerStage.appendChild(pre);
    try {
      const resp = await fetch(resolvedUrl);
      pre.textContent = await resp.text();
    } catch {
      pre.textContent = "Não foi possível carregar a pré-visualização deste documento.";
    }
  }

  els.mediaViewerBackdrop.hidden = false;
}

// ============================================================================
// Safe Local Markdown Renderer
// ============================================================================

function renderStandaloneMediaLine(trimmed) {
  const imgOnly = trimmed.match(/^!\[([^\]]*)\]\((folio:\/\/localhost\/attachments\/[a-zA-Z0-9._-]+|data:image\/[^)]+|https?:\/\/[^)]+)\)$/);
  if (imgOnly) {
    return buildImageFigureHtml(imgOnly[1], imgOnly[2]);
  }
  const linkOnly = trimmed.match(/^\[([^\]]+)\]\((folio:\/\/localhost\/attachments\/[a-zA-Z0-9._-]+)\)$/);
  if (linkOnly) {
    const label = linkOnly[1];
    const src = linkOnly[2];
    const prefMatch = label.match(/^(video|audio|pdf|file):(.*)$/i);
    if (prefMatch) {
      const pKind = prefMatch[1].toLowerCase();
      const raw = prefMatch[2].trim() || extractAttachmentIdFromUrl(src) || "Anexo";
      if (pKind === "video") return buildVideoFigureHtml(raw, src);
      if (pKind === "audio") return buildAudioCardHtml(raw, src);
      return buildDocCardHtml(raw, src, pKind === "pdf");
    }
    const ext = getFileExtension(src);
    if (VIDEO_EXTS.has(ext)) return buildVideoFigureHtml(label, src);
    if (AUDIO_EXTS.has(ext)) return buildAudioCardHtml(label, src);
    if (IMAGE_EXTS.has(ext)) return buildImageFigureHtml(label, src);
    return buildDocCardHtml(label, src, ext === "pdf");
  }
  return null;
}

function parseAlignedBlockLine(trimmed) {
  const m = trimmed.match(/^<(?:p|div)\s+align="(left|center|right|justify)">([\s\S]*?)<\/(?:p|div)>$/i);
  if (!m) return null;
  return { align: m[1].toLowerCase(), inner: m[2] };
}

function renderInlineMarkdown(line) {
  let out = escapeHtml(line);
  // Embedded Drawings / Optimized Images ![alt](folio://localhost/attachments/... or data:image/... or http...)
  out = out.replace(
    /!\[([^\]]*)\]\((folio:\/\/localhost\/attachments\/[a-zA-Z0-9._-]+|data:image\/[^)]+|https?:\/\/[^)]+)\)/g,
    (_, alt, src) => buildImageFigureHtml(alt, src)
  );
  // Embedded Local Attachments (Video, Audio, PDF, Documents)
  out = out.replace(
    /\[([^\]]+)\]\((folio:\/\/localhost\/attachments\/[a-zA-Z0-9._-]+)\)/g,
    (_, label, src) => {
      const prefMatch = label.match(/^(video|audio|pdf|file):(.*)$/i);
      if (prefMatch) {
        const pKind = prefMatch[1].toLowerCase();
        const raw = prefMatch[2].trim() || extractAttachmentIdFromUrl(src) || "Anexo";
        if (pKind === "video") return buildVideoFigureHtml(raw, src);
        if (pKind === "audio") return buildAudioCardHtml(raw, src);
        return buildDocCardHtml(raw, src, pKind === "pdf");
      }
      const ext = getFileExtension(src);
      if (VIDEO_EXTS.has(ext)) return buildVideoFigureHtml(label, src);
      if (AUDIO_EXTS.has(ext)) return buildAudioCardHtml(label, src);
      return buildDocCardHtml(label, src, ext === "pdf");
    }
  );
  // Internal WikiLinks [[Note Title]]
  out = out.replace(
    /\[\[([^\]]+)\]\]/g,
    `<a href="#note" class="folio-wikilink" data-wikilink="$1" contenteditable="false">${icon("file-text", 13)}<span>$1</span></a>`
  );
  // External Markdown Links [label](https://...)
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
    '<a href="$2" class="folio-extlink" data-extlink="$2" contenteditable="false">$1 ↗</a>'
  );
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  out = out.replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/g, "<u>$1</u>");
  // Table cell interactive dropdown {{drop:Opt1|Opt2=Opt1}}
  out = out.replace(/\{\{drop:([^}=]+)=([^}]*)\}\}/g, (_, optsRaw, valRaw) => {
    const opts = optsRaw.replace(/&quot;/g, '"');
    const val = valRaw.replace(/&quot;/g, '"');
    return `<span class="ft-dropdown" contenteditable="false" data-options="${escapeHtml(opts)}" data-value="${escapeHtml(val)}">${escapeHtml(val || opts.split("|")[0] || "Opção")}</span>`;
  });
  // Table cell interactive checkbox [x] / [ ]
  out = out.replace(/(^|\s)\[(x|X|\s)\](?=\s|$)/g, (_, pre, mark) => {
    const checked = mark.toLowerCase() === "x" ? " checked" : "";
    return `${pre}<input type="checkbox" class="ft-cell-check"${checked}>`;
  });
  // Safe inline text color & highlight tags
  out = out.replace(
    /&lt;span\s+style=&quot;color:\s*(#[0-9a-fA-F]{3,8})&quot;&gt;([\s\S]*?)&lt;\/span&gt;/g,
    '<span class="folio-text-color" data-text-color="$1" style="color:$1">$2</span>'
  );
  out = out.replace(
    /&lt;mark\s+style=&quot;background-color:\s*(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s]+\))&quot;&gt;([\s\S]*?)&lt;\/mark&gt;/g,
    '<mark class="folio-text-hl" data-text-hl="$1" style="background-color:$1">$2</mark>'
  );
  return out;
}

function parsePipeRowCells(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}

function isTableSeparatorLine(line) {
  const t = (line || "").trim();
  return t.includes("|") && /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(t);
}

// ============================================================================
// Typed table columns (Notion-like properties) & task tables
// A column spec is { t: "text"|"number"|"select"|"date"|"check", o?: [{ v, c }] }
// and lives in the table's `data-cols` attribute / `cols` in the folio-table meta.
// ============================================================================

const FT_COL_TYPES = [
  { id: "text", label: "Texto", icon: "type" },
  { id: "number", label: "Número", icon: "hash" },
  { id: "select", label: "Seleção", icon: "circle-dot" },
  { id: "date", label: "Data", icon: "calendar" },
  { id: "check", label: "Caixa de seleção", icon: "square-check" },
];
const FT_COL_TYPE_IDS = new Set(FT_COL_TYPES.map((t) => t.id));
// Icons the user can give a column header in place of the type icon (spec.i)
const FT_COL_ICONS = [
  "type", "hash", "circle-dot", "calendar", "square-check", "list",
  "user", "tag", "flag", "star", "heart", "bookmark",
  "clock", "target", "flame", "zap", "lightbulb", "rocket",
  "briefcase", "folder", "file-text", "link", "paperclip", "image",
  "globe", "home", "lock", "inbox", "trophy", "coffee",
];
// Cells of these types hold a widget instead of free text
const FT_WIDGET_TYPES = new Set(["select", "date", "check"]);
const FT_COLORS = [
  { id: "default", label: "Padrão" },
  { id: "gray", label: "Cinza" },
  { id: "brown", label: "Marrom" },
  { id: "orange", label: "Laranja" },
  { id: "yellow", label: "Amarelo" },
  { id: "green", label: "Verde" },
  { id: "blue", label: "Azul" },
  { id: "purple", label: "Roxo" },
  { id: "pink", label: "Rosa" },
  { id: "red", label: "Vermelho" },
];
const FT_COLOR_IDS = new Set(FT_COLORS.map((c) => c.id));
const FT_MONTHS_SHORT = ["jan.", "fev.", "mar.", "abr.", "mai.", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
const FT_MONTHS_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function normalizeColSpec(raw) {
  const t = FT_COL_TYPE_IDS.has(raw?.t) ? raw.t : "text";
  const spec = { t };
  if (FT_COL_ICONS.includes(raw?.i)) spec.i = raw.i;
  if (t === "select") {
    const seen = new Set();
    spec.o = (Array.isArray(raw?.o) ? raw.o : [])
      .filter((o) => o && typeof o.v === "string" && o.v.trim() && !seen.has(o.v) && seen.add(o.v))
      .map((o) => ({ v: o.v, c: FT_COLOR_IDS.has(o.c) ? o.c : "default" }));
  }
  return spec;
}

// A table only needs `data-cols` when some column differs from plain text
function hasCustomColSpec(spec) {
  return spec.t !== "text" || Boolean(spec.i);
}

function applyHeaderIcon(th, spec) {
  if (spec?.i) {
    const svg = icon(spec.i, 24)
      .replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"')
      .replace('stroke="currentColor"', 'stroke="#000"');
    th.setAttribute("data-col-icon", spec.i);
    th.style.setProperty("--ft-th-icon", `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  } else if (th.hasAttribute("data-col-icon")) {
    th.removeAttribute("data-col-icon");
    th.style.removeProperty("--ft-th-icon");
    if (!th.getAttribute("style")) th.removeAttribute("style");
  }
}

function isCheckedCellValue(value) {
  return /^\[(x|X)\]/.test(String(value || "").trim());
}

function toIsoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseIsoDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

// Accepts 2026-12-04, 04/12/2026 and 04/12 (current year)
function parseLooseDate(raw) {
  const s = String(raw || "").trim();
  if (parseIsoDate(s)) return s;
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec(s);
  if (!m) return "";
  let y = m[3] ? Number(m[3]) : new Date().getFullYear();
  if (y < 100) y += 2000;
  const d = new Date(y, Number(m[2]) - 1, Number(m[1]));
  return d.getDate() === Number(m[1]) ? toIsoDate(d) : "";
}

function formatTaskDate(iso) {
  const d = parseIsoDate(iso);
  if (!d) return "";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((d - today) / 86400000);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Amanhã";
  if (diff === -1) return "Ontem";
  const base = `${d.getDate()} de ${FT_MONTHS_SHORT[d.getMonth()]}`;
  return d.getFullYear() === today.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

function dateCellStateClass(iso) {
  const key = toIsoDate(new Date());
  if (!iso) return "";
  if (iso < key) return " is-overdue";
  if (iso === key) return " is-today";
  return "";
}

function renderTypedCellInner(spec, rawValue) {
  const value = String(rawValue ?? "").trim();
  if (spec.t === "check") {
    return `<input type="checkbox" class="ft-cell-check" contenteditable="false"${isCheckedCellValue(value) ? " checked" : ""} aria-label="Concluir">`;
  }
  if (spec.t === "select") {
    if (!value) return '<span class="ft-select is-empty" contenteditable="false" data-value=""></span>';
    const color = spec.o?.find((o) => o.v === value)?.c || "default";
    return `<span class="ft-select" contenteditable="false" data-value="${escapeHtml(value)}" data-color="${color}">${escapeHtml(value)}</span>`;
  }
  if (spec.t === "date") {
    const iso = parseLooseDate(value);
    if (!iso) return '<span class="ft-date is-empty" contenteditable="false" data-value=""></span>';
    return `<span class="ft-date${dateCellStateClass(iso)}" contenteditable="false" data-value="${iso}">${escapeHtml(formatTaskDate(iso))}</span>`;
  }
  return renderInlineMarkdown(value);
}

function buildHtmlTableFromMarkdownRows(tableLines, meta = null) {
  if (!tableLines || tableLines.length === 0) return "";
  const hasSep = tableLines.length >= 2 && isTableSeparatorLine(tableLines[1]);
  const headerCells = parsePipeRowCells(tableLines[0]);
  const bodyLines = hasSep ? tableLines.slice(2) : tableLines.slice(1);

  const attrs = ['class="folio-table"'];
  if (meta?.style) attrs.push(`data-table-style="${escapeHtml(meta.style)}"`);
  if (meta?.accent) attrs.push(`data-table-accent="${escapeHtml(meta.accent)}"`);
  if (meta?.align) attrs.push(`data-table-align="${escapeHtml(meta.align)}"`);
  if (meta?.compact) attrs.push('data-table-compact="true"');
  if (meta?.kind === "tasks") attrs.push('data-table-kind="tasks"');
  if (meta?.sized) attrs.push('data-table-sized="true"');

  // Typed columns (Notion-like): text, number, select, date, check
  const colSpecs = headerCells.map((_, idx) => normalizeColSpec(Array.isArray(meta?.cols) ? meta.cols[idx] : null));
  if (colSpecs.some(hasCustomColSpec)) attrs.push(`data-cols="${escapeHtml(JSON.stringify(colSpecs))}"`);

  const colWidths = Array.isArray(meta?.colWidths) ? meta.colWidths : [];
  const colgroup =
    colWidths.length > 0
      ? `<colgroup>${headerCells
          .map((_, idx) => {
            const w = Number(colWidths[idx]);
            return w >= 36 && w <= 600 ? `<col style="width:${Math.round(w)}px">` : "<col>";
          })
          .join("")}</colgroup>`
      : "";

  const cellStyleAttr = (rIdx, cIdx) => {
    const key = `${rIdx},${cIdx}`;
    const bg = meta?.cellBg?.[key] || "";
    const fg = meta?.cellFg?.[key] || "";
    const al = meta?.cellAlign?.[key] || "";
    const bdr = meta?.cellBorders?.[key] || null;
    const parts = [];
    const styleParts = [];
    if (bg) {
      parts.push(`data-cell-bg="${escapeHtml(bg)}"`);
      styleParts.push(`background-color:${bg}`);
    }
    if (fg) {
      parts.push(`data-cell-fg="${escapeHtml(fg)}"`);
      styleParts.push(`color:${fg}`);
    } else if (bg) {
      const auto = ftReadableTextOn(bg);
      if (auto) styleParts.push(`color:${auto}`);
    }
    if (al) {
      parts.push(`data-cell-align="${escapeHtml(al)}"`);
      styleParts.push(`text-align:${al}`);
    }
    if (bdr && typeof bdr === "object") {
      parts.push(`data-cell-borders="${escapeHtml(JSON.stringify(bdr))}"`);
      ["top", "right", "bottom", "left"].forEach((side) => {
        if (bdr[side]) styleParts.push(`border-${side}:${bdr[side]}`);
      });
    }
    if (styleParts.length) parts.push(`style="${escapeHtml(styleParts.join(";"))}"`);
    return parts.length ? " " + parts.join(" ") : "";
  };

  const thead = `<thead><tr>${headerCells
    .map((c, cIdx) => `<th data-col-type="${colSpecs[cIdx].t}"${cellStyleAttr(0, cIdx)}>${renderInlineMarkdown(c)}</th>`)
    .join("")}</tr></thead>`;
  const tbodyRows = bodyLines
    .filter((l) => !isTableSeparatorLine(l))
    .map((l, rIdx) => {
      const cells = parsePipeRowCells(l);
      return `<tr>${headerCells
        .map((_, cIdx) => {
          const spec = colSpecs[cIdx];
          const lock = FT_WIDGET_TYPES.has(spec.t) ? ' contenteditable="false"' : "";
          return `<td data-col-type="${spec.t}"${lock}${cellStyleAttr(rIdx + 1, cIdx)}>${renderTypedCellInner(spec, cells[cIdx] ?? "")}</td>`;
        })
        .join("")}</tr>`;
    })
    .join("");
  return `<table ${attrs.join(" ")}>${colgroup}${thead}<tbody>${tbodyRows}</tbody></table>`;
}

function renderMarkdownPreview(md) {
  const lines = (md || "").split(/\r?\n/);
  const html = [];
  let listTag = null;
  let inCode = false;
  let codeLang = "";
  let codeBuf = [];
  let tableBuf = [];
  let pendingTableMeta = null;

  const flushTable = () => {
    if (tableBuf.length > 0) {
      if (tableBuf.length >= 2) {
        html.push(buildHtmlTableFromMarkdownRows(tableBuf, pendingTableMeta));
      } else {
        tableBuf.forEach((tl) => html.push(`<p>${renderInlineMarkdown(tl)}</p>`));
      }
      tableBuf = [];
      pendingTableMeta = null;
    }
  };

  const closeList = () => {
    flushTable();
    if (listTag) {
      html.push(`</${listTag}>`);
      listTag = null;
    }
  };

  lines.forEach((raw, idx) => {
    if (raw.trim().startsWith("```")) {
      closeList();
      if (inCode) {
        html.push(buildCodeBlockHtml(codeBuf.join("\n"), codeLang, false));
        codeBuf = [];
        codeLang = "";
        inCode = false;
      } else {
        codeLang = raw.trim().slice(3).trim().toLowerCase();
        inCode = true;
      }
      return;
    }
    if (inCode) { codeBuf.push(raw); return; }

    const trimmed = raw.trim();
    const tblMetaMatch = trimmed.match(/^<!--\s*folio-table:(\{[\s\S]*\})\s*-->$/);
    if (tblMetaMatch) {
      try {
        pendingTableMeta = JSON.parse(tblMetaMatch[1]);
      } catch {
        pendingTableMeta = null;
      }
      return;
    }
    if (trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length > 2) {
      if (listTag) {
        html.push(`</${listTag}>`);
        listTag = null;
      }
      tableBuf.push(trimmed);
      return;
    }
    flushTable();

    if (!trimmed) { closeList(); return; }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) { closeList(); html.push("<hr>"); return; }

    const standaloneMedia = renderStandaloneMediaLine(trimmed);
    if (standaloneMedia) {
      closeList();
      html.push(standaloneMedia);
      return;
    }

    const aligned = parseAlignedBlockLine(trimmed);
    if (aligned) {
      closeList();
      const innerT = aligned.inner.trim();
      const alignAttr = ` data-align="${aligned.align}" style="text-align:${aligned.align}"`;
      const ahMatch = innerT.match(/^(#{1,3})\s+(.+)$/);
      if (ahMatch) {
        const lvl = ahMatch[1].length;
        html.push(`<h${lvl} data-heading-line="${idx}"${alignAttr}>${renderInlineMarkdown(ahMatch[2])}</h${lvl}>`);
      } else if (innerT.startsWith("> ")) {
        html.push(`<blockquote${alignAttr}>${renderInlineMarkdown(innerT.slice(2))}</blockquote>`);
      } else {
        html.push(`<p${alignAttr}>${renderInlineMarkdown(aligned.inner)}</p>`);
      }
      return;
    }

    const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      closeList();
      const lvl = hMatch[1].length;
      html.push(`<h${lvl} data-heading-line="${idx}">${renderInlineMarkdown(hMatch[2])}</h${lvl}>`);
      return;
    }
    if (trimmed.startsWith("> ")) {
      closeList();
      html.push(`<blockquote>${renderInlineMarkdown(trimmed.slice(2))}</blockquote>`);
      return;
    }
    const taskMatch = raw.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      if (listTag !== "ul") { closeList(); html.push("<ul>"); listTag = "ul"; }
      const checked = taskMatch[1].toLowerCase() === "x";
      html.push(
        `<li class="task-item ${checked ? "is-done" : ""}"><input type="checkbox" data-task-line="${idx}" ${checked ? "checked" : ""} aria-label="Alternar tarefa"><span>${renderInlineMarkdown(taskMatch[2])}</span></li>`
      );
      return;
    }
    const olMatch = raw.match(/^\s*\d+\.\s+(.*)$/);
    if (olMatch) {
      if (listTag !== "ol") { closeList(); html.push("<ol>"); listTag = "ol"; }
      html.push(`<li>${renderInlineMarkdown(olMatch[1])}</li>`);
      return;
    }
    const liMatch = raw.match(/^\s*[-*]\s+(.*)$/);
    if (liMatch) {
      if (listTag !== "ul") { closeList(); html.push("<ul>"); listTag = "ul"; }
      html.push(`<li>${renderInlineMarkdown(liMatch[1])}</li>`);
      return;
    }

    closeList();
    html.push(`<p>${renderInlineMarkdown(trimmed)}</p>`);
  });

  closeList();
  if (inCode && codeBuf.length) {
    html.push(buildCodeBlockHtml(codeBuf.join("\n"), codeLang, false));
  }

  els.markdownPreview.innerHTML =
    html.join("") || '<p style="color:var(--text-tertiary)">Nada para visualizar ainda.</p>';
  hydrateMediaElementsIn(els.markdownPreview);
  enhanceCodeBlocksIn(els.markdownPreview);

  els.markdownPreview.querySelectorAll("input[data-task-line]").forEach((cb) => {
    cb.addEventListener("change", () => {
      if (!state.activeNote || state.activeNote.trashed) return;
      const lineIdx = Number(cb.dataset.taskLine);
      const currentLines = state.activeNote.content.split(/\r?\n/);
      if (currentLines[lineIdx] !== undefined) {
        currentLines[lineIdx] = cb.checked
          ? currentLines[lineIdx].replace(/\[ \]/, "[x]")
          : currentLines[lineIdx].replace(/\[[xX]\]/, "[ ]");
        state.activeNote.content = currentLines.join("\n");
        els.editorBody.value = state.activeNote.content;
        pushHistory(state.activeNote.content);
        renderMarkdownPreview(state.activeNote.content);
        renderDocumentOutline();
        scheduleSave();
      }
    });
  });
}

// ============================================================================
// Mode 1: Normal / Word-Style Rich Editor (Zero Markdown Symbols Visible)
// ============================================================================

let suppressRichRender = false;

function renderRichEditorFromMarkdown(md) {
  if (!els.richEditor || suppressRichRender) return;
  const raw = String(md || "");
  if (!raw.trim()) {
    els.richEditor.innerHTML = "";
    return;
  }

  const lines = raw.split(/\r?\n/);
  const html = [];
  let listTag = null;
  let inCode = false;
  let codeLang = "";
  let codeBuf = [];
  let tableBuf = [];
  let pendingTableMeta = null;
  // Checklist items of the current run; checked ones go to its "Concluídas" section
  let taskBuf = [];

  const flushTable = () => {
    if (tableBuf.length > 0) {
      if (tableBuf.length >= 2) {
        html.push(buildHtmlTableFromMarkdownRows(tableBuf, pendingTableMeta));
      } else {
        tableBuf.forEach((tl) => html.push(`<p>${renderInlineMarkdown(tl)}</p>`));
      }
      tableBuf = [];
      pendingTableMeta = null;
    }
  };

  const flushTasks = () => {
    const open = taskBuf.filter((t) => !t.checked);
    const done = taskBuf.filter((t) => t.checked);
    if (open.length) html.push(`<ul class="rich-checklist">${open.map((t) => t.html).join("")}</ul>`);
    if (done.length) {
      const section = buildTaskDoneSectionHtml("list", done.map((t) => t.html).join(""));
      html.push(section.replace('<span class="done-count">0</span>', `<span class="done-count">${done.length}</span>`));
    }
    taskBuf = [];
  };

  const closeList = () => {
    flushTable();
    if (listTag === "ul-task") {
      flushTasks();
      listTag = null;
    } else if (listTag) {
      html.push(`</${listTag}>`);
      listTag = null;
    }
  };

  lines.forEach((line, idx) => {
    if (line.trim().startsWith("```")) {
      closeList();
      if (inCode) {
        html.push(buildCodeBlockHtml(codeBuf.join("\n"), codeLang, true));
        codeBuf = [];
        codeLang = "";
        inCode = false;
      } else {
        codeLang = line.trim().slice(3).trim().toLowerCase();
        inCode = true;
      }
      return;
    }
    if (inCode) {
      codeBuf.push(line);
      return;
    }

    const trimmed = line.trim();
    const tblMetaMatch = trimmed.match(/^<!--\s*folio-table:(\{[\s\S]*\})\s*-->$/);
    if (tblMetaMatch) {
      try {
        pendingTableMeta = JSON.parse(tblMetaMatch[1]);
      } catch {
        pendingTableMeta = null;
      }
      return;
    }
    if (trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length > 2) {
      if (listTag) closeList();
      tableBuf.push(trimmed);
      return;
    }
    flushTable();

    if (!trimmed) {
      closeList();
      html.push("<p><br></p>");
      return;
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      closeList();
      html.push("<hr>");
      return;
    }

    const standaloneMedia = renderStandaloneMediaLine(trimmed);
    if (standaloneMedia) {
      closeList();
      html.push(standaloneMedia);
      return;
    }

    const aligned = parseAlignedBlockLine(trimmed);
    if (aligned) {
      closeList();
      const innerT = aligned.inner.trim();
      const alignAttr = ` data-align="${aligned.align}" style="text-align:${aligned.align}"`;
      const ahMatch = innerT.match(/^(#{1,3})\s+(.+)$/);
      if (ahMatch) {
        const lvl = ahMatch[1].length;
        html.push(`<h${lvl} data-heading-line="${idx}"${alignAttr}>${renderInlineMarkdown(ahMatch[2])}</h${lvl}>`);
      } else if (innerT.startsWith("> ")) {
        html.push(`<blockquote${alignAttr}>${renderInlineMarkdown(innerT.slice(2))}</blockquote>`);
      } else {
        html.push(`<p${alignAttr}>${renderInlineMarkdown(aligned.inner) || "<br>"}</p>`);
      }
      return;
    }

    const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      closeList();
      const lvl = hMatch[1].length;
      html.push(`<h${lvl} data-heading-line="${idx}">${renderInlineMarkdown(hMatch[2])}</h${lvl}>`);
      return;
    }

    if (trimmed.startsWith("> ")) {
      closeList();
      html.push(`<blockquote>${renderInlineMarkdown(trimmed.slice(2))}</blockquote>`);
      return;
    }

    const taskMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      if (listTag !== "ul-task") {
        closeList();
        listTag = "ul-task";
      }
      const checked = taskMatch[1].toLowerCase() === "x";
      taskBuf.push({
        checked,
        html: `<li class="task-item ${checked ? "is-done" : ""}" data-checked="${checked}"><input type="checkbox" contenteditable="false" ${checked ? "checked" : ""}><span class="task-text">${renderInlineMarkdown(taskMatch[2]) || "<br>"}</span></li>`,
      });
      return;
    }

    const olMatch = line.match(/^\s*\d+\.\s+(.*)$/);
    if (olMatch) {
      if (listTag !== "ol") {
        closeList();
        html.push("<ol>");
        listTag = "ol";
      }
      html.push(`<li>${renderInlineMarkdown(olMatch[1])}</li>`);
      return;
    }

    const liMatch = line.match(/^\s*[-*]\s+(.*)$/);
    if (liMatch) {
      if (listTag !== "ul") {
        closeList();
        html.push("<ul>");
        listTag = "ul";
      }
      html.push(`<li>${renderInlineMarkdown(liMatch[1])}</li>`);
      return;
    }

    closeList();
    html.push(`<p>${renderInlineMarkdown(line)}</p>`);
  });

  closeList();

  if (inCode && codeBuf.length) {
    html.push(buildCodeBlockHtml(codeBuf.join("\n"), codeLang, true));
  }

  els.richEditor.innerHTML = html.join("");
  hydrateMediaElementsIn(els.richEditor);
  enhanceRichTablesIn(els.richEditor);
  enhanceCodeBlocksIn(els.richEditor);
}

function serializeInlineNodeToMd(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.nodeValue || "";
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const tag = node.tagName.toUpperCase();
  if (tag === "BR") return "";
  if (node.classList?.contains("ft-col-resizer") || node.hasAttribute?.("data-ft-ui")) return "";
  if (node.classList?.contains("ft-select") || node.classList?.contains("ft-date")) {
    return (node.getAttribute("data-value") || "").replace(/[|{}]/g, "/").trim();
  }
  if (tag === "INPUT") {
    if (node.classList?.contains("ft-cell-check")) {
      return node.checked ? "[x] " : "[ ] ";
    }
    return "";
  }
  if (node.classList?.contains("ft-dropdown")) {
    const opts = (node.getAttribute("data-options") || "Opção 1|Opção 2").replace(/[{}]/g, "");
    const val = (node.getAttribute("data-value") || node.textContent || "").replace(/[{}]/g, "").trim();
    return `{{drop:${opts}=${val}}}`;
  }
  if (node.classList?.contains("folio-media-block") || node.classList?.contains("folio-audio-card") || node.classList?.contains("folio-doc-card") || tag === "FIGURE") {
    const src = node.getAttribute("data-media-src") || node.querySelector("img")?.getAttribute("src") || "";
    if (!src) return "";
    const kind =
      node.getAttribute("data-media-kind") ||
      (node.classList?.contains("folio-audio-card") ? "audio" : node.classList?.contains("folio-doc-card") ? "file" : "image");
    const name =
      node.getAttribute("data-media-name") ||
      node.getAttribute("data-media-alt") ||
      node.querySelector("img")?.getAttribute("alt") ||
      "Anexo";
    const ext = getFileExtension(name) || getFileExtension(src);
    const meta = {
      name,
      width: Number(node.getAttribute("data-media-width")) || 0,
      layout: node.getAttribute("data-media-layout") || "center",
      mode: node.getAttribute("data-media-mode") || (supportsMediaPreview(kind, ext) ? "preview" : "card"),
      x: Number(node.getAttribute("data-media-x")) || 0,
      y: Number(node.getAttribute("data-media-y")) || 0,
    };
    const label = serializeMediaMeta(meta, kind, ext);
    return kind === "image" ? `![${label}](${src})` : `[${kind}:${label}](${src})`;
  }
  if (tag === "IMG") {
    const src = node.getAttribute("src") || "";
    const alt = node.getAttribute("alt") || "Imagem";
    return src ? `![${alt}](${src})` : "";
  }
  if (tag === "A") {
    const wiki = node.getAttribute("data-wikilink");
    if (wiki) return `[[${wiki}]]`;
    const ext = node.getAttribute("data-extlink") || node.getAttribute("href");
    if (ext && /^https?:\/\//i.test(ext)) {
      const label = (node.textContent || "").replace(/\s*↗$/, "").trim() || ext;
      return `[${label}](${ext})`;
    }
  }
  const inner = Array.from(node.childNodes).map(serializeInlineNodeToMd).join("");
  if (!inner.trim() && !["CODE"].includes(tag)) return inner;

  switch (tag) {
    case "STRONG":
    case "B":
      return `**${inner}**`;
    case "EM":
    case "I":
      return `*${inner}*`;
    case "DEL":
    case "S":
    case "STRIKE":
      return `~~${inner}~~`;
    case "U":
      return `<u>${inner}</u>`;
    case "CODE":
      return `\`${inner}\``;
    case "MARK": {
      const hl = node.getAttribute("data-text-hl") || node.style?.backgroundColor || "";
      const safeHl = sanitizeInlineHighlight(hl);
      return safeHl ? `<mark style="background-color:${safeHl}">${inner}</mark>` : inner;
    }
    case "FONT":
    case "SPAN": {
      const rawCol = node.getAttribute("data-text-color") || node.getAttribute("color") || node.style?.color || "";
      const hex = cssColorToHex(rawCol);
      const rawHl = node.getAttribute("data-text-hl") || node.style?.backgroundColor || "";
      const safeHl = sanitizeInlineHighlight(rawHl);
      let wrapped = inner;
      if (hex) wrapped = `<span style="color:${hex}">${wrapped}</span>`;
      if (safeHl) wrapped = `<mark style="background-color:${safeHl}">${wrapped}</mark>`;
      return wrapped;
    }
    default:
      return inner;
  }
}

function serializeRichEditorToMarkdown() {
  if (!els.richEditor) return "";
  const lines = [];

  const walkBlock = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.nodeValue || "";
      if (txt) lines.push(txt);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName.toUpperCase();

    const getBlockAlign = (el) => {
      const a = (el.getAttribute("data-align") || el.style?.textAlign || "").toLowerCase();
      return a === "center" || a === "right" || a === "justify" ? a : "";
    };
    const wrapAlign = (mdLine, el) => {
      const al = getBlockAlign(el);
      return al && mdLine.trim() ? `<p align="${al}">${mdLine}</p>` : mdLine;
    };

    if (tag === "H1") {
      lines.push(wrapAlign(`# ${serializeInlineNodeToMd(node).trim()}`, node));
      return;
    }
    if (tag === "H2") {
      lines.push(wrapAlign(`## ${serializeInlineNodeToMd(node).trim()}`, node));
      return;
    }
    if (tag === "H3") {
      lines.push(wrapAlign(`### ${serializeInlineNodeToMd(node).trim()}`, node));
      return;
    }
    if (tag === "HR") {
      lines.push("---");
      return;
    }
    if (tag === "BLOCKQUOTE") {
      const qTxt = serializeInlineNodeToMd(node).trim();
      lines.push(wrapAlign(`> ${qTxt}`, node));
      return;
    }
    if (tag === "PRE" || node.classList?.contains("folio-code-block")) {
      const codeEl = node.querySelector("code") || node;
      const lang = (node.getAttribute("data-lang") || codeEl.getAttribute("data-lang") || "").trim();
      const codeTxt = (codeEl.textContent || "").replace(/\r\n/g, "\n");
      lines.push(`\`\`\`${lang}\n${codeTxt}\n\`\`\``);
      return;
    }
    if (tag === "FIGURE" || node.classList?.contains("folio-media-block") || node.classList?.contains("folio-audio-card") || node.classList?.contains("folio-doc-card")) {
      const mdMedia = serializeInlineNodeToMd(node);
      if (mdMedia) lines.push(mdMedia);
      return;
    }
    if (tag === "TABLE" || node.classList?.contains("folio-table-wrap")) {
      const tbl = tag === "TABLE" ? node : node.querySelector("table.folio-table");
      if (!tbl) return;
      const md = serializeFolioTableToMd(tbl);
      if (md) lines.push(md);
      return;
    }
    if (node.classList?.contains("task-done-section")) {
      node.querySelectorAll("li.task-item").forEach((li) => {
        const txtEl = li.querySelector(".task-text") || li;
        lines.push(`- [x] ${serializeInlineNodeToMd(txtEl).trim()}`);
      });
      return;
    }
    if (tag === "UL") {
      const isChecklist = node.classList.contains("rich-checklist");
      Array.from(node.children).forEach((li) => {
        if (li.tagName?.toUpperCase() !== "LI") return;
        const cb = li.querySelector('input[type="checkbox"]');
        if (isChecklist || cb || li.classList.contains("task-item")) {
          const checked = cb ? cb.checked : li.dataset.checked === "true";
          const txtEl = li.querySelector(".task-text") || li;
          const txt = serializeInlineNodeToMd(txtEl).trim();
          lines.push(`- [${checked ? "x" : " "}] ${txt}`);
        } else {
          lines.push(`- ${serializeInlineNodeToMd(li).trim()}`);
        }
      });
      return;
    }
    if (tag === "OL") {
      Array.from(node.children).forEach((li, idx) => {
        if (li.tagName?.toUpperCase() !== "LI") return;
        lines.push(`${idx + 1}. ${serializeInlineNodeToMd(li).trim()}`);
      });
      return;
    }
    if (tag === "P" || tag === "DIV") {
      const hasBlockChildren = Array.from(node.children).some((c) =>
        ["P", "DIV", "H1", "H2", "H3", "UL", "OL", "BLOCKQUOTE", "PRE", "HR", "FIGURE"].includes(
          c.tagName?.toUpperCase()
        )
      );
      if (hasBlockChildren) {
        Array.from(node.childNodes).forEach(walkBlock);
      } else {
        lines.push(wrapAlign(serializeInlineNodeToMd(node), node));
      }
      return;
    }
    lines.push(serializeInlineNodeToMd(node));
  };

  Array.from(els.richEditor.childNodes).forEach(walkBlock);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
}

function placeCaretAtStart(el) {
  const range = document.createRange();
  const sel = window.getSelection();
  range.selectNodeContents(el);
  range.collapse(true);
  sel?.removeAllRanges();
  sel?.addRange(range);
}

function placeCaretAtEnd(el) {
  const range = document.createRange();
  const sel = window.getSelection();
  range.selectNodeContents(el);
  range.collapse(false);
  sel?.removeAllRanges();
  sel?.addRange(range);
}

/**
 * Automatically transforms Markdown prefixes (`# `, `## `, `- `, `1. `, `- [ ] `, `> `, `---`)
 * and inline delimiters (`**bold**`, `*italic*`, `` `code` ``, `~~strike~~`) into rich HTML
 * immediately as the user types in Normal mode so symbols disappear right away.
 */
function tryRichAutoFormatOnInput() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return;
  const anchor = sel.anchorNode;
  if (!anchor || !els.richEditor.contains(anchor)) return;

  // Find enclosing block element inside `#rich-editor`
  let block = anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement;
  while (block && block.parentElement && block.parentElement !== els.richEditor) {
    if (["LI", "BLOCKQUOTE", "PRE", "H1", "H2", "H3"].includes(block.tagName)) break;
    block = block.parentElement;
  }
  if (!block || block === els.richEditor) return;

  // 1. Block-start prefix triggers on plain paragraphs/divs
  if (["P", "DIV"].includes(block.tagName)) {
    const text = block.textContent || "";

    const replaceBlockWith = (newEl, focusTarget = newEl) => {
      block.replaceWith(newEl);
      placeCaretAtStart(focusTarget);
    };

    const hMatch = text.match(/^(#{1,3})\s(.*)$/);
    if (hMatch) {
      const h = document.createElement(`h${hMatch[1].length}`);
      h.textContent = hMatch[2] || "";
      if (!h.textContent) h.innerHTML = "<br>";
      replaceBlockWith(h);
      return;
    }

    const taskMatch = text.match(/^(?:[-*]\s+\[([ xX])\]|\[\])\s(.*)$/);
    if (taskMatch) {
      const checked = (taskMatch[1] || "").toLowerCase() === "x";
      const ul = document.createElement("ul");
      ul.className = "rich-checklist";
      const li = document.createElement("li");
      li.className = `task-item${checked ? " is-done" : ""}`;
      li.dataset.checked = String(checked);
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.contentEditable = "false";
      const span = document.createElement("span");
      span.className = "task-text";
      span.textContent = taskMatch[2] || "";
      if (!span.textContent) span.innerHTML = "<br>";
      li.append(cb, span);
      ul.appendChild(li);
      replaceBlockWith(ul, span);
      return;
    }

    const ulMatch = text.match(/^[-*]\s(.*)$/);
    if (ulMatch) {
      const ul = document.createElement("ul");
      const li = document.createElement("li");
      li.textContent = ulMatch[1] || "";
      if (!li.textContent) li.innerHTML = "<br>";
      ul.appendChild(li);
      replaceBlockWith(ul, li);
      return;
    }

    const olMatch = text.match(/^1\.\s(.*)$/);
    if (olMatch) {
      const ol = document.createElement("ol");
      const li = document.createElement("li");
      li.textContent = olMatch[1] || "";
      if (!li.textContent) li.innerHTML = "<br>";
      ol.appendChild(li);
      replaceBlockWith(ol, li);
      return;
    }

    const quoteMatch = text.match(/^>\s(.*)$/);
    if (quoteMatch) {
      const bq = document.createElement("blockquote");
      bq.textContent = quoteMatch[1] || "";
      if (!bq.textContent) bq.innerHTML = "<br>";
      replaceBlockWith(bq, bq);
      return;
    }

    if (/^---$/.test(text.trim())) {
      const hr = document.createElement("hr");
      const p = document.createElement("p");
      p.innerHTML = "<br>";
      block.replaceWith(hr, p);
      placeCaretAtStart(p);
      return;
    }
  }

  // 2. Inline pattern auto-conversion (`**bold**`, `*italic*`, `~~strike~~`, `` `code` ``)
  if (anchor.nodeType === Node.TEXT_NODE) {
    const val = anchor.nodeValue || "";
    const patterns = [
      { regex: /\*\*([^*]+)\*\*$/, tag: "strong" },
      { regex: /~~([^~]+)~~$/, tag: "del" },
      { regex: /`([^`]+)`$/, tag: "code" },
      { regex: /(?<!\*)\*([^*]+)\*$/, tag: "em" },
    ];
    for (const pat of patterns) {
      const m = val.match(pat.regex);
      if (m && m.index !== undefined) {
        const before = val.slice(0, m.index);
        const styled = document.createElement(pat.tag);
        styled.textContent = m[1];
        const afterNode = document.createTextNode("\u00A0");
        const parent = anchor.parentNode;
        if (!parent) break;
        if (before) {
          parent.insertBefore(document.createTextNode(before), anchor);
        }
        parent.insertBefore(styled, anchor);
        parent.insertBefore(afterNode, anchor);
        parent.removeChild(anchor);
        placeCaretAtEnd(afterNode);
        break;
      }
    }
  }
}

function syncRichEditorToNote() {
  if (!state.activeNote || state.activeNote.trashed) return;
  tryRichAutoFormatOnInput();
  const md = serializeRichEditorToMarkdown();
  suppressRichRender = true;
  state.activeNote.content = md;
  els.editorBody.value = md;
  pushHistory(md);
  updateWordMetrics(md);
  renderDocumentOutline();
  scheduleSave();
  suppressRichRender = false;
}

// ============================================================================
// Mode 2: Real-Time Obsidian Live Preview Editor
// (Renders formatted blocks everywhere EXCEPT the active line with the cursor)
// ============================================================================

function renderSingleLiveLineHtml(rawLine, lineIdx) {
  const trimmed = rawLine.trim();
  if (!trimmed) return "<p><br></p>";
  if (/^(-{3,}|\*{3,})$/.test(trimmed)) return "<hr>";

  const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
  if (hMatch) {
    const lvl = hMatch[1].length;
    return `<h${lvl} data-heading-line="${lineIdx}">${renderInlineMarkdown(hMatch[2])}</h${lvl}>`;
  }
  if (trimmed.startsWith("> ")) {
    return `<blockquote>${renderInlineMarkdown(trimmed.slice(2))}</blockquote>`;
  }
  const taskMatch = rawLine.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
  if (taskMatch) {
    const checked = taskMatch[1].toLowerCase() === "x";
    return `<div class="task-item ${checked ? "is-done" : ""}"><input type="checkbox" data-live-task="${lineIdx}" ${checked ? "checked" : ""}><span>${renderInlineMarkdown(taskMatch[2])}</span></div>`;
  }
  const olMatch = rawLine.match(/^\s*(\d+\.)\s+(.*)$/);
  if (olMatch) {
    return `<div style="padding-left:8px"><strong style="color:var(--text-tertiary);margin-right:8px">${escapeHtml(olMatch[1])}</strong>${renderInlineMarkdown(olMatch[2])}</div>`;
  }
  const liMatch = rawLine.match(/^\s*[-*]\s+(.*)$/);
  if (liMatch) {
    return `<div style="padding-left:8px"><span style="color:var(--text-tertiary);margin-right:8px">•</span>${renderInlineMarkdown(liMatch[1])}</div>`;
  }
  return `<p>${renderInlineMarkdown(rawLine)}</p>`;
}

function renderLiveEditor(md, focusActive = false, caretOffset = null) {
  if (!els.liveEditor) return;
  const lines = String(md ?? state.activeNote?.content ?? "").split(/\r?\n/);
  if (lines.length === 0) lines.push("");

  const activeIdx = Math.max(0, Math.min(lines.length - 1, state.liveActiveLine || 0));
  state.liveActiveLine = activeIdx;
  els.liveEditor.innerHTML = "";

  lines.forEach((rawLine, idx) => {
    if (idx === activeIdx && !state.activeNote?.trashed) {
      const inp = document.createElement("textarea");
      inp.rows = 1;
      inp.className = "live-line-input";
      const t = rawLine.trim();
      if (t.startsWith("# ")) inp.classList.add("is-h1");
      else if (t.startsWith("## ")) inp.classList.add("is-h2");
      else if (t.startsWith("### ")) inp.classList.add("is-h3");
      inp.value = rawLine;

      const autoSize = () => {
        inp.style.height = "auto";
        inp.style.height = `${Math.max(24, inp.scrollHeight)}px`;
      };

      inp.addEventListener("input", () => {
        autoSize();
        const nextClass = inp.value.trim();
        inp.classList.toggle("is-h1", nextClass.startsWith("# "));
        inp.classList.toggle("is-h2", nextClass.startsWith("## "));
        inp.classList.toggle("is-h3", nextClass.startsWith("### "));
        lines[idx] = inp.value;
        const joined = lines.join("\n");
        state.activeNote.content = joined;
        els.editorBody.value = joined;
        pushHistory(joined);
        updateWordMetrics(joined);
        renderDocumentOutline();
        scheduleSave();
      });

      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          const pos = inp.selectionStart ?? inp.value.length;
          const before = inp.value.slice(0, pos);
          const after = inp.value.slice(pos);

          // Auto-continue list/task prefixes on Enter
          let nextPrefix = "";
          const taskPref = before.match(/^(\s*[-*]\s+\[[ xX]\]\s+)(.*)$/);
          const bulletPref = before.match(/^(\s*[-*]\s+)(.*)$/);
          const numPref = before.match(/^(\s*)(\d+)\.\s+(.*)$/);
          if (taskPref) {
            if (!taskPref[2].trim()) {
              lines[idx] = "";
              state.liveActiveLine = idx;
              const joined = lines.join("\n");
              state.activeNote.content = joined;
              els.editorBody.value = joined;
              renderLiveEditor(joined, true, 0);
              scheduleSave();
              return;
            }
            nextPrefix = taskPref[1].replace(/\[[xX]\]/, "[ ]");
          } else if (bulletPref) {
            if (!bulletPref[2].trim()) {
              lines[idx] = "";
              const joined = lines.join("\n");
              state.activeNote.content = joined;
              els.editorBody.value = joined;
              renderLiveEditor(joined, true, 0);
              scheduleSave();
              return;
            }
            nextPrefix = bulletPref[1];
          } else if (numPref) {
            if (!numPref[3].trim()) {
              lines[idx] = "";
              const joined = lines.join("\n");
              state.activeNote.content = joined;
              els.editorBody.value = joined;
              renderLiveEditor(joined, true, 0);
              scheduleSave();
              return;
            }
            nextPrefix = `${numPref[1]}${Number(numPref[2]) + 1}. `;
          }

          lines[idx] = before;
          lines.splice(idx + 1, 0, `${nextPrefix}${after}`);
          state.liveActiveLine = idx + 1;
          const joined = lines.join("\n");
          state.activeNote.content = joined;
          els.editorBody.value = joined;
          pushHistory(joined);
          updateWordMetrics(joined);
          renderDocumentOutline();
          scheduleSave();
          renderLiveEditor(joined, true, nextPrefix.length);
          return;
        }

        if (e.key === "Backspace" && inp.selectionStart === 0 && inp.selectionEnd === 0 && idx > 0) {
          e.preventDefault();
          const prevLen = lines[idx - 1].length;
          lines[idx - 1] = `${lines[idx - 1]}${inp.value}`;
          lines.splice(idx, 1);
          state.liveActiveLine = idx - 1;
          const joined = lines.join("\n");
          state.activeNote.content = joined;
          els.editorBody.value = joined;
          pushHistory(joined);
          updateWordMetrics(joined);
          renderDocumentOutline();
          scheduleSave();
          renderLiveEditor(joined, true, prevLen);
          return;
        }

        if (e.key === "ArrowUp" && idx > 0) {
          e.preventDefault();
          const col = inp.selectionStart ?? 0;
          state.liveActiveLine = idx - 1;
          renderLiveEditor(lines.join("\n"), true, col);
          return;
        }

        if (e.key === "ArrowDown" && idx < lines.length - 1) {
          e.preventDefault();
          const col = inp.selectionStart ?? 0;
          state.liveActiveLine = idx + 1;
          renderLiveEditor(lines.join("\n"), true, col);
        }
      });

      els.liveEditor.appendChild(inp);
      requestAnimationFrame(() => {
        autoSize();
        if (focusActive) {
          inp.focus();
          const pos =
            caretOffset !== null ? Math.min(inp.value.length, caretOffset) : inp.value.length;
          inp.setSelectionRange(pos, pos);
        }
      });
    } else {
      const row = document.createElement("div");
      row.className = "live-line-rendered";
      row.innerHTML = renderSingleLiveLineHtml(rawLine, idx);

      const cb = row.querySelector("input[data-live-task]");
      if (cb) {
        cb.addEventListener("click", (e) => e.stopPropagation());
        cb.addEventListener("change", () => {
          lines[idx] = cb.checked
            ? lines[idx].replace(/\[ \]/, "[x]")
            : lines[idx].replace(/\[[xX]\]/, "[ ]");
          const joined = lines.join("\n");
          state.activeNote.content = joined;
          els.editorBody.value = joined;
          pushHistory(joined);
          renderLiveEditor(joined, false);
          renderDocumentOutline();
          scheduleSave();
        });
      }

      row.addEventListener("mousedown", (e) => {
        if (e.target.closest("input, button, .folio-audio-card, .folio-doc-card, .folio-image-figure, a")) return;
        e.preventDefault();
        state.liveActiveLine = idx;
        renderLiveEditor(lines.join("\n"), true);
      });

      els.liveEditor.appendChild(row);
    }
  });
  hydrateMediaElementsIn(els.liveEditor);
}

// ============================================================================
// Find in Active Note (Ctrl+F)
// ============================================================================

function openFindBar() {
  if (!canEditActiveNote()) return;
  // The rich editor is searched in place; only other views fall back to the source
  if (state.editorMode !== "rich" && (state.editorMode !== "markdown" || state.mdPreview)) {
    state.editorMode = "markdown";
    state.mdPreview = false;
    renderActiveView();
  }
  els.findBar.hidden = false;
  els.findInput.focus();
  els.findInput.select();
  computeFindMatches();
}

function closeFindBar() {
  els.findBar.hidden = true;
  state.findMatches = [];
  state.findCursor = -1;
  paintRichFindMatches();
}

function leaveFindBar() {
  closeFindBar();
  if (state.editorMode === "rich") els.richEditor?.focus({ preventScroll: true });
  else els.editorBody.focus();
}

// Ranges of every occurrence in the rendered note; text may span several nodes of a block
function findRichMatches(query) {
  const needle = query.toLowerCase();
  const walker = document.createTreeWalker(els.richEditor, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement.closest("button, .done-head, .ft-col-headers, .ft-row-headers")
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  const blocks = new Map();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const block = n.parentElement.closest("td, th, li, p, h1, h2, h3, h4, blockquote, pre, div") || els.richEditor;
    if (!blocks.has(block)) blocks.set(block, []);
    blocks.get(block).push(n);
  }
  const ranges = [];
  blocks.forEach((nodes) => {
    const text = nodes.map((n) => n.data).join("").toLowerCase();
    const locate = (offset, isEnd) => {
      for (const n of nodes) {
        if (offset < n.length || (isEnd && offset === n.length)) return [n, offset];
        offset -= n.length;
      }
      return [nodes[nodes.length - 1], nodes[nodes.length - 1].length];
    };
    for (let pos = text.indexOf(needle); pos !== -1; pos = text.indexOf(needle, pos + needle.length)) {
      const range = document.createRange();
      range.setStart(...locate(pos, false));
      range.setEnd(...locate(pos + needle.length, true));
      // Text inside a collapsed section is not on screen
      if (range.getClientRects().length) ranges.push(range);
    }
  });
  return ranges;
}

function paintRichFindMatches() {
  if (!window.CSS?.highlights) return;
  CSS.highlights.delete("folio-find");
  CSS.highlights.delete("folio-find-current");
  if (state.editorMode !== "rich" || els.findBar.hidden || !state.findMatches.length) return;
  CSS.highlights.set("folio-find", new Highlight(...state.findMatches));
  const current = state.findMatches[state.findCursor];
  if (!current) return;
  const hl = new Highlight(current);
  hl.priority = 1;
  CSS.highlights.set("folio-find-current", hl);
}

function revealRichFindMatch() {
  paintRichFindMatches();
  const current = state.findMatches[state.findCursor];
  current?.startContainer.parentElement?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function computeFindMatches(jump = false) {
  const q = els.findInput.value;
  state.findMatches = [];
  state.findCursor = -1;
  if (!q) { els.findCount.textContent = "0/0"; paintRichFindMatches(); return; }
  if (state.editorMode === "rich") {
    state.findMatches = findRichMatches(q);
    state.findCursor = state.findMatches.length ? 0 : -1;
    els.findCount.textContent = `${state.findCursor + 1}/${state.findMatches.length}`;
    revealRichFindMatch();
    return;
  }
  const haystack = els.editorBody.value.toLowerCase();
  const needle = q.toLowerCase();
  let pos = haystack.indexOf(needle);
  while (pos !== -1) {
    state.findMatches.push([pos, pos + q.length]);
    pos = haystack.indexOf(needle, pos + needle.length);
  }
  if (state.findMatches.length === 0) { els.findCount.textContent = "0/0"; return; }
  if (jump) stepFindMatch(1);
  else {
    state.findCursor = 0;
    els.findCount.textContent = `1/${state.findMatches.length}`;
  }
}

function stepFindMatch(delta) {
  if (state.editorMode === "rich") {
    // Searched again on each step, so edits made meanwhile are taken into account
    state.findMatches = els.findInput.value ? findRichMatches(els.findInput.value) : [];
  }
  if (state.findMatches.length === 0) {
    els.findCount.textContent = "0/0";
    paintRichFindMatches();
    return;
  }
  state.findCursor =
    (state.findCursor + delta + state.findMatches.length) % state.findMatches.length;
  els.findCount.textContent = `${state.findCursor + 1}/${state.findMatches.length}`;
  if (state.editorMode === "rich") {
    // Focus stays in the search field, so Enter keeps stepping
    revealRichFindMatch();
    return;
  }
  const [start, end] = state.findMatches[state.findCursor];
  els.editorBody.focus();
  els.editorBody.setSelectionRange(start, end);
}

// ============================================================================
// Continuous Zero-Loss Smart Auto-Save (Pause Debounce + 2s Max-Wait + Triggers)
// ============================================================================

async function flushSave() {
  clearTimeout(state.saveTimer);
  state.saveTimer = null;
  clearTimeout(state.maxWaitTimer);
  state.maxWaitTimer = null;

  if (!state.dirty || !state.activeNote || state.activeNote.trashed) return;
  if (state.activeNote.locked && !state.activeNote.unlocked) return;

  const target = state.activeNote;
  const title = els.editorTitle.value;
  if (state.editorMode === "rich" && els.richEditor && !els.richEditor.hidden) {
    els.editorBody.value = serializeRichEditorToMarkdown();
  }
  const cleanText = extractInkFromMarkdown(els.editorBody.value).text;
  const content =
    state.inkNoteId === target.id
      ? combineMarkdownWithInk(cleanText, state.ink)
      : cleanText;
  if (target.isDraft && !target.creating && !hasTypedContent(target, title, cleanText)) {
    state.dirty = false;
    renderSaveStatusLabel();
    return;
  }
  target.title = title;
  target.content = content;
  state.dirty = false;
  state.saving = true;
  renderSaveStatusLabel();

  try {
    if (target.isDraft) await materializeDraft(target);
    const res = await invoke("save_note", { id: target.id, title, content });
    state.saving = false;
    state.lastSavedAt = new Date();
    if (res.meta) {
      target.updated_at = res.meta.updated_at;
      const idx = state.notes.findIndex((n) => n.id === res.meta.id);
      if (idx >= 0) state.notes[idx] = res.meta;
      else state.notes.unshift(res.meta);
      state.notes.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updated_at.localeCompare(a.updated_at);
      });
      renderNotesList();
      renderTopBreadcrumb();
    }
    if (res.stats) {
      state.stats = res.stats;
      renderStorageStats();
    }
    renderSaveStatusLabel();
  } catch (err) {
    state.saving = false;
    state.dirty = true;
    els.saveStatus.textContent = "Falha ao salvar — tentando novamente…";
    showToast(err.message);
    state.saveTimer = setTimeout(flushSave, 1500);
  }
}

function scheduleSave() {
  if (!state.activeNote || state.activeNote.trashed) return;
  state.dirty = true;
  renderSaveStatusLabel();

  // Typing-pause save
  clearTimeout(state.saveTimer);
  const delay = state.config?.autosave_ms || 300;
  state.saveTimer = setTimeout(flushSave, delay);

  // Max-wait safety flush so continuous typing without pausing still persists every 2s
  if (!state.maxWaitTimer) {
    state.maxWaitTimer = setTimeout(flushSave, 2000);
  }
}

// ============================================================================
// Note Actions
// ============================================================================

async function selectNote(id, focusBody = false, opts = {}) {
  await flushSave();
  await discardEmptyDayNote(id);
  state.drawMode = false;
  if (state.view !== "editor") state.view = "editor";
  state.showHomepage = false;
  try {
    const prevId = state.activeNote?.id;
    const generalId = state.config?.general_note_id;
    if (prevId && prevId !== generalId && id === generalId) {
      state.lastNonGeneralNoteId = prevId;
    }
    const res = await invoke("get_note", { id });
    state.activeNote = res.note;
    if (res.note?.calendar_date) {
      state.calendarSelectedDate = res.note.calendar_date;
      const parts = res.note.calendar_date.split("-").map(Number);
      if (parts.length === 3 && !parts.some(Number.isNaN)) {
        state.calendarViewYear = parts[0];
        state.calendarViewMonth = parts[1] - 1;
      }
    }
    if (res.note?.folder) {
      let acc = "";
      for (const seg of res.note.folder.split("/").filter(Boolean)) {
        acc = acc ? `${acc}/${seg}` : seg;
        state.expandedFolders.add(acc);
      }
    }
    const parsed = extractInkFromMarkdown(res.note.content || "");
    state.inkNoteId = res.note.id;
    state.ink = parsed.ink;
    state.inkUndoStack = [];
    state.inkRedoStack = [];
    state.inkDraftStroke = null;
    state.drawInkVisible = true;
    state.dirty = false;
    state.lastSavedAt = res.note.updated_at ? new Date(res.note.updated_at) : null;
    ensureNoteInTabs(res.note.id);
    resetHistory(parsed.text);
    renderNotesList();
    renderActiveView();
    renderTopTabs();
    if (!opts.skipHistory) pushNavHistory();
    if (
      window.innerWidth <= 760 &&
      state.config?.sidebar_open &&
      !opts.keepSidebar
    ) {
      patchConfig({ sidebar_open: false });
    }
    if (focusBody && canEditActiveNote()) {
      requestAnimationFrame(() => focusCurrentEditorSurface());
    }
  } catch (err) {
    showToast(err.message);
  }
}

function focusCurrentEditorSurface() {
  if (!canEditActiveNote()) return;
  if (state.editorMode === "rich" && els.richEditor) {
    els.richEditor.focus();
  } else if (state.editorMode === "live" && els.liveEditor) {
    const activeInp = els.liveEditor.querySelector(".live-line-input");
    if (activeInp) activeInp.focus();
  } else if (state.editorMode === "markdown" && !state.mdPreview) {
    els.editorBody.focus();
  }
}

async function createNoteAndFocus(opts = {}) {
  await flushSave();
  await discardEmptyDayNote();
  if (state.collection === "trash") setCollection("all");
  state.view = "editor";

  if (!opts.forceBlank && state.config?.open_homepage_on_new && !state.showHomepage) {
    state.showHomepage = true;
    renderActiveView();
    return;
  }
  state.showHomepage = false;
  state.editorMode = state.config?.default_editor_mode || state.editorMode || "rich";
  state.mdPreview = false;
  const folder = opts.folder !== undefined ? opts.folder : (state.activeFolder || "");
  const payload = folder ? { folder } : {};
  if (opts.title) payload.title = opts.title;
  if (opts.content) payload.content = opts.content;
  if (opts.calendarDate) payload.calendar_date = opts.calendarDate;
  try {
    const res = await invoke("create_note", payload);
    state.notes = res.notes;
    state.folders = res.folders || state.folders;
    state.stats = res.stats;
    state.activeNote = res.note;
    state.justAddedNoteId = res.note.id;
    setTimeout(() => {
      if (state.justAddedNoteId === res.note.id) state.justAddedNoteId = null;
    }, 380);
    if (opts.icon) {
      const icRes = await invoke("set_note_icon", { id: res.note.id, icon: opts.icon });
      state.activeNote.icon = icRes.meta?.icon || opts.icon;
      if (icRes.notes) state.notes = icRes.notes;
    }
    state.dirty = false;
    state.lastSavedAt = new Date();
    const parsedNew = extractInkFromMarkdown(res.note.content || "");
    state.inkNoteId = res.note.id;
    state.ink = parsedNew.ink;
    if (opts.paper && state.ink.paper === "none") {
      state.ink.paper = opts.paper;
      state.dirty = true;
    }
    state.inkUndoStack = [];
    state.inkRedoStack = [];
    state.inkDraftStroke = null;
    state.drawInkVisible = true;
    state.drawMode = Boolean(opts.openDrawing);
    ensureNoteInTabs(res.note.id);
    resetHistory(parsedNew.text);
    renderFoldersStrip();
    renderStorageStats();
    renderNotesList();
    renderActiveView();
    renderTopTabs();
    pushNavHistory();
    if (window.innerWidth <= 760 && state.config?.sidebar_open) {
      patchConfig({ sidebar_open: false });
    }
    if (opts.paper && state.dirty) {
      scheduleSave();
    }
    requestAnimationFrame(() => {
      if (opts.openDrawing) {
        setDrawMode(true);
      } else {
        els.editorTitle.focus();
      }
    });
  } catch (err) {
    showToast(err.message);
  }
}

async function toggleFavoriteById(id, nextFavorite) {
  await flushSave();
  try {
    const res = await invoke("toggle_favorite", { id, favorite: nextFavorite });
    if (state.activeNote && state.activeNote.id === id) state.activeNote.favorite = nextFavorite;
    state.notes = res.notes;
    state.stats = res.stats;
    if (nextFavorite) {
      state.justFavoritedNoteId = id;
      setTimeout(() => {
        if (state.justFavoritedNoteId === id) state.justFavoritedNoteId = null;
      }, 450);
    }
    renderFoldersStrip();
    renderStorageStats();
    renderNotesList();
    renderActiveView();
    renderTopTabs();
    showToast(nextFavorite ? "Nota adicionada aos favoritos." : "Nota removida dos favoritos.");
  } catch (err) {
    showToast(err.message);
  }
}

async function toggleFavoriteActive() {
  if (!state.activeNote || state.activeNote.trashed) return;
  await toggleFavoriteById(state.activeNote.id, !state.activeNote.favorite);
}

async function openNotePropertiesModal(noteId) {
  await flushSave();
  try {
    const res = await invoke("get_note_properties", { id: noteId });
    const p = res.properties;
    const fmtDate = (iso) => {
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? "—" : dateTimeFmt.format(d);
    };
    const badges = [];
    if (p.favorite) badges.push("Favorita");
    if (p.pinned) badges.push("Fixada");
    if (p.locked) badges.push("Protegida (AES-256-GCM)");
    if (p.trashed) badges.push("Na lixeira");
    if (badges.length === 0) badges.push("Nota ativa");

    const readingMin =
      p.word_count === 0 ? "0 min" : `${Math.max(1, Math.ceil(p.word_count / 200))} min`;

    const metricsRows =
      p.locked && !p.unlocked
        ? `<div class="props-row"><dt>Conteúdo</dt><dd>Criptografado (desbloqueie para contar)</dd></div>`
        : `
          <div class="props-row"><dt>Palavras</dt><dd>${numberFmt.format(p.word_count)}</dd></div>
          <div class="props-row"><dt>Caracteres</dt><dd>${numberFmt.format(p.char_count)}</dd></div>
          <div class="props-row"><dt>Linhas · Parágrafos</dt><dd>${numberFmt.format(p.line_count)} · ${numberFmt.format(p.paragraph_count)}</dd></div>
          <div class="props-row"><dt>Tempo de leitura</dt><dd>${readingMin}</dd></div>
          ${p.tasks_total > 0 ? `<div class="props-row"><dt>Tarefas concluídas</dt><dd>${p.tasks_done}/${p.tasks_total}</dd></div>` : ""}
        `;

    openModal({
      title: "Propriedades da nota",
      bodyHtml: `
        <dl class="props-grid">
          <div class="props-row"><dt>Título</dt><dd>${escapeHtml(p.title)}</dd></div>
          <div class="props-row"><dt>Ícone / Emoji</dt><dd style="display:inline-flex;align-items:center;gap:8px">${p.icon ? renderNoteIconHtml(p.icon, 16) : '<span style="color:var(--text-tertiary)">Nenhum</span>'}${!p.trashed ? ' <button type="button" id="btn-props-pick-icon" class="btn-text-link">Alterar</button>' : ""}</dd></div>
          <div class="props-row"><dt>Pasta</dt><dd>${escapeHtml(p.folder ? p.folder.replaceAll("/", " › ") : "Pasta raiz")}</dd></div>
          <div class="props-row"><dt>Status</dt><dd><span class="props-badges">${badges.map((b) => `<span class="props-tag">${escapeHtml(b)}</span>`).join("")}</span></dd></div>
          <div class="props-row"><dt>Arquivo</dt><dd translate="no">${escapeHtml(p.file_name)} · ${formatBytes(p.file_size)}</dd></div>
          <div class="props-row"><dt>Criada em</dt><dd>${escapeHtml(fmtDate(p.created_at))}</dd></div>
          <div class="props-row"><dt>Atualizada em</dt><dd>${escapeHtml(fmtDate(p.updated_at))}</dd></div>
          ${metricsRows}
        </dl>
        <div class="field-block">
          <span class="field-label">Caminho em disco</span>
          <code class="props-path-box" translate="no">${escapeHtml(p.disk_path)}</code>
        </div>
      `,
      confirmLabel: "Copiar caminho",
      onOpen: () => {
        $("btn-props-pick-icon")?.addEventListener("click", async () => {
          closeModal();
          if (!state.activeNote || state.activeNote.id !== p.id) {
            await selectNote(p.id);
          }
          openIconPicker();
        });
      },
      extraAction: {
        label: "Abrir no Explorer",
        className: "btn-ghost",
        onClick: () => {
          invoke("reveal_note_file", { id: p.id }).catch((err) => showToast(err.message));
        },
      },
      onConfirm: async () => {
        try {
          await navigator.clipboard.writeText(p.disk_path);
          showToast("Caminho do arquivo copiado.");
        } catch {
          showToast("Não foi possível copiar o caminho.");
        }
        return true;
      },
    });
  } catch (err) {
    showToast(err.message);
  }
}

async function togglePinById(id, nextPinned) {
  await flushSave();
  try {
    const res = await invoke("toggle_pin", { id, pinned: nextPinned });
    if (state.activeNote && state.activeNote.id === id) state.activeNote.pinned = nextPinned;
    state.notes = res.notes;
    state.stats = res.stats;
    renderStorageStats();
    withNotesListFlip(() => {
      renderNotesList();
    }, { pinnedId: nextPinned ? id : null });
    renderActiveView();
    showToast(nextPinned ? "Nota fixada no topo." : "Nota desafixada.");
  } catch (err) {
    showToast(err.message);
  }
}

async function togglePinActive() {
  if (!state.activeNote || state.activeNote.trashed) return;
  await togglePinById(state.activeNote.id, !state.activeNote.pinned);
}

async function duplicateNoteById(id) {
  await flushSave();
  try {
    const res = await invoke("duplicate_note", { id });
    state.notes = res.notes;
    state.stats = res.stats;
    state.activeNote = res.note;
    state.justAddedNoteId = res.note.id;
    setTimeout(() => {
      if (state.justAddedNoteId === res.note.id) state.justAddedNoteId = null;
    }, 380);
    state.lastSavedAt = new Date();
    resetHistory(res.note.content || "");
    renderStorageStats();
    renderNotesList();
    renderActiveView();
    showToast("Nota duplicada.");
  } catch (err) {
    showToast(err.message);
  }
}

const graphemeSegmenter =
  typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;

function splitGraphemes(str) {
  if (!str) return [];
  if (graphemeSegmenter) {
    return Array.from(graphemeSegmenter.segment(str), (s) => s.segment);
  }
  return Array.from(str);
}

let titleFxPrevValue = "";
let titleFxPrevNoteId = null;
let titleFxCleanupTimer = null;

function syncEditorTitleFx(nextVal, { animate = true, noteId = null } = {}) {
  const fx = els.editorTitleFx;
  const wrap = els.editorTitleWrap;
  if (!fx || !wrap || !els.editorTitle) return;

  const val = String(nextVal || "");
  const reduced = document.documentElement.dataset.reduceMotion === "true";
  const sameNote = noteId && titleFxPrevNoteId === noteId;
  const prev = sameNote ? titleFxPrevValue : "";

  if (titleFxCleanupTimer) {
    clearTimeout(titleFxCleanupTimer);
    titleFxCleanupTimer = null;
  }

  if (!animate || !sameNote || reduced || prev === val) {
    fx.textContent = val;
    wrap.classList.toggle("has-fx", val.length > 0);
    fx.scrollLeft = els.editorTitle.scrollLeft;
    titleFxPrevValue = val;
    titleFxPrevNoteId = noteId;
    return;
  }

  const prevChars = splitGraphemes(prev);
  const nextChars = splitGraphemes(val);
  let p = 0;
  while (p < prevChars.length && p < nextChars.length && prevChars[p] === nextChars[p]) {
    p++;
  }
  let prevEnd = prevChars.length - 1;
  let nextEnd = nextChars.length - 1;
  while (prevEnd >= p && nextEnd >= p && prevChars[prevEnd] === nextChars[nextEnd]) {
    prevEnd--;
    nextEnd--;
  }

  const removed = prevChars.slice(p, prevEnd + 1);
  const added = nextChars.slice(p, nextEnd + 1);

  const frag = document.createDocumentFragment();
  if (p > 0) {
    frag.appendChild(document.createTextNode(nextChars.slice(0, p).join("")));
  }

  let hasGhost = false;
  if (removed.length > 0 && removed.length <= 24) {
    const anchor = document.createElement("span");
    anchor.className = "title-char-ghost-anchor";
    const ghost = document.createElement("span");
    ghost.className = "title-char is-exit";
    ghost.textContent = removed.join("");
    anchor.appendChild(ghost);
    frag.appendChild(anchor);
    hasGhost = true;
  }

  if (added.length > 0) {
    if (added.length <= 24) {
      added.forEach((ch, idx) => {
        const span = document.createElement("span");
        span.className = "title-char is-enter";
        if (idx > 0) span.style.animationDelay = `${Math.min(idx * 14, 70)}ms`;
        span.textContent = ch;
        frag.appendChild(span);
      });
    } else {
      const span = document.createElement("span");
      span.className = "title-char is-enter";
      span.textContent = added.join("");
      frag.appendChild(span);
    }
  }

  if (nextEnd + 1 < nextChars.length) {
    frag.appendChild(document.createTextNode(nextChars.slice(nextEnd + 1).join("")));
  }

  fx.replaceChildren(frag);
  wrap.classList.toggle("has-fx", val.length > 0 || hasGhost);
  fx.scrollLeft = els.editorTitle.scrollLeft;

  if (hasGhost) {
    titleFxCleanupTimer = setTimeout(() => {
      titleFxCleanupTimer = null;
      if (!els.editorTitleFx || !els.editorTitleWrap) return;
      els.editorTitleFx.querySelectorAll(".title-char-ghost-anchor").forEach((el) => el.remove());
      if (!els.editorTitle.value) {
        els.editorTitleWrap.classList.remove("has-fx");
      }
    }, 165);
  }

  titleFxPrevValue = val;
  titleFxPrevNoteId = noteId;
}

async function animateNoteCardDelete(id) {
  if (!id || document.documentElement.dataset.reduceMotion === "true") return;
  const card = els.notesList?.querySelector(`.note-card[data-note-id="${CSS.escape(id)}"]`);
  if (!card) return;
  card.classList.add("is-deleting");
  await new Promise((r) => setTimeout(r, 215));
}

async function trashNoteById(id, opts = {}) {
  if (id.startsWith(DRAFT_PREFIX) && state.activeNote?.id === id) {
    // Nothing on disk yet: just drop it
    clearTimeout(state.saveTimer);
    clearTimeout(state.maxWaitTimer);
    state.maxWaitTimer = null;
    state.dirty = false;
    state.activeNote = null;
    await closeActiveNoteToHub();
    return;
  }
  if (!opts.confirmed) {
    const meta = state.notes.find((n) => n.id === id);
    const title = meta?.title || "esta nota";
    openModal({
      title: "Excluir nota?",
      bodyHtml: `<p>Deseja mover <strong>${escapeHtml(title)}</strong> para a lixeira?</p>`,
      confirmLabel: "Mover para a lixeira",
      confirmClass: "btn-danger",
      onConfirm: async () => {
        await trashNoteById(id, { confirmed: true });
      },
    });
    return;
  }
  await flushSave();
  try {
    await animateNoteCardDelete(id);
    const res = await invoke("trash_note", { id });
    state.notes = res.notes;
    state.stats = res.stats;
    state.openTabIds = state.openTabIds.filter((tid) => tid !== id);
    renderStorageStats();
    renderTopTabs();

    if (state.activeNote && state.activeNote.id === id) {
      const nextList = getFilteredNotes();
      if (nextList.length > 0) await selectNote(nextList[0].id);
      else {
        state.activeNote = null;
        renderNotesList();
        renderActiveView();
      }
    } else {
      renderNotesList();
    }

    showToast("Nota movida para a lixeira.", "Desfazer", () => restoreNoteById(id));
  } catch (err) {
    showToast(err.message);
  }
}

async function trashActiveNote() {
  if (!state.activeNote || state.activeNote.trashed) return;
  await trashNoteById(state.activeNote.id);
}

async function restoreNoteById(id) {
  try {
    const res = await invoke("restore_note", { id });
    state.notes = res.notes;
    state.stats = res.stats;
    renderStorageStats();
    if (state.collection === "trash") setCollection("all");
    await selectNote(id);
    showToast("Nota restaurada.");
  } catch (err) {
    showToast(err.message);
  }
}

// Everything that shows or remembers a note forgets the deleted ones
function applyDeletion(res, ids) {
  state.notes = res.notes;
  state.stats = res.stats;
  state.openTabIds = state.openTabIds.filter((id) => !ids.includes(id));
  if (res.config) {
    state.config = res.config;
    applyConfigToDOM();
  }
  renderStorageStats();
  renderTopTabs();
  renderRightCalendar();
}

function confirmPermanentDelete(noteId) {
  openModal({
    title: "Excluir permanentemente?",
    bodyHtml:
      "<p>A nota será apagada do seu computador, junto com a cópia no calendário, os anexos que só ela usa e os atalhos que apontam para ela. Esta ação não pode ser desfeita.</p>",
    confirmLabel: "Excluir permanentemente",
    confirmClass: "btn-danger",
    onConfirm: async () => {
      await animateNoteCardDelete(noteId);
      const res = await invoke("delete_permanent", { id: noteId });
      applyDeletion(res, [noteId]);
      if (state.activeNote && state.activeNote.id === noteId) {
        const nextList = getFilteredNotes();
        if (nextList.length > 0) await selectNote(nextList[0].id);
        else {
          state.activeNote = null;
          renderNotesList();
          renderActiveView();
        }
      } else {
        renderNotesList();
      }
      showToast("Nota excluída permanentemente.");
    },
  });
}

function confirmEmptyTrash() {
  openModal({
    title: "Esvaziar lixeira?",
    bodyHtml:
      "<p>Todas as notas na lixeira serão apagadas definitivamente do armazenamento local. Esta ação não pode ser desfeita.</p>",
    confirmLabel: "Esvaziar lixeira",
    confirmClass: "btn-danger",
    onConfirm: async () => {
      const gone = state.notes.filter((n) => n.trashed).map((n) => n.id);
      const res = await invoke("empty_trash");
      if (state.activeNote && state.activeNote.trashed) state.activeNote = null;
      applyDeletion(res, gone);
      renderNotesList();
      renderActiveView();
      showToast("Lixeira esvaziada.");
    },
  });
}

// ============================================================================
// Vault & Local Note Encryption
// ============================================================================

async function handleToggleLockNote() {
  if (!state.activeNote || state.activeNote.trashed) return;
  await flushSave();
  const note = state.activeNote;

  if (!note.locked) {
    if (!state.config.has_vault_password) {
      openVaultSetupModal(async () => lockNoteById(note.id));
      return;
    }
    if (!state.vaultUnlocked) {
      openVaultUnlockPrompt(async (password) => lockNoteById(note.id, password));
      return;
    }
    await lockNoteById(note.id);
  } else {
    if (!state.vaultUnlocked) {
      openVaultUnlockPrompt(
        async (password) => unlockNotePermanently(note.id, password),
        "Digite a senha do cofre para remover a criptografia desta nota."
      );
      return;
    }
    await unlockNotePermanently(note.id);
  }
}

async function lockNoteById(id, password = undefined) {
  try {
    const res = await invoke("lock_note", password ? { id, password } : { id });
    state.notes = res.notes;
    state.stats = res.stats;
    state.vaultUnlocked = true;
    await selectNote(id);
    applyConfigToDOM();
    showToast("Nota protegida com criptografia AES-256-GCM.");
  } catch (err) {
    if (err.message === "VAULT_NOT_CONFIGURED") openVaultSetupModal(() => lockNoteById(id));
    else if (err.message === "VAULT_LOCKED") openVaultUnlockPrompt((pwd) => lockNoteById(id, pwd));
    else showToast(err.message);
  }
}

async function unlockNotePermanently(id, password = undefined) {
  try {
    const res = await invoke("unlock_note_permanent", password ? { id, password } : { id });
    state.activeNote = res.note;
    state.notes = res.notes;
    state.stats = res.stats;
    renderStorageStats();
    renderNotesList();
    renderActiveView();
    showToast("Proteção removida desta nota.");
  } catch (err) {
    showToast(err.message);
  }
}

function openVaultUnlockPrompt(
  onSuccess,
  description = "Digite a senha local do cofre para continuar."
) {
  openModal({
    title: "Desbloquear cofre",
    bodyHtml: `
      <p>${escapeHtml(description)}</p>
      <div class="field-block">
        <label for="modal-vault-pwd" class="field-label">Senha do cofre</label>
        <input type="password" id="modal-vault-pwd" class="text-input" placeholder="Digite sua senha…" autocomplete="off">
        <p id="modal-vault-err" class="field-error" hidden></p>
      </div>
    `,
    confirmLabel: "Desbloquear",
    onOpen: () => $("modal-vault-pwd")?.focus(),
    onConfirm: async () => {
      const pwd = $("modal-vault-pwd").value;
      const errEl = $("modal-vault-err");
      try {
        await invoke("unlock_session", { password: pwd });
        state.vaultUnlocked = true;
        applyConfigToDOM();
        closeModal();
        await onSuccess(pwd);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
        $("modal-vault-pwd").focus();
        return false;
      }
      return true;
    },
  });
}

function openVaultSetupModal(onAfterSave = null) {
  const hasExisting = Boolean(state.config?.has_vault_password);
  openModal({
    title: hasExisting ? "Alterar senha do cofre" : "Criar senha do cofre local",
    bodyHtml: `
      <p>As notas protegidas são criptografadas apenas no seu disco com AES-256-GCM. Guarde esta senha em segurança: ela nunca é enviada a servidores e não pode ser recuperada.</p>
      ${
        hasExisting
          ? `<div class="field-block">
               <label for="vault-old" class="field-label">Senha atual</label>
               <input type="password" id="vault-old" class="text-input" placeholder="Digite a senha atual…" autocomplete="off">
             </div>`
          : ""
      }
      <div class="field-block">
        <label for="vault-new" class="field-label">Nova senha (mínimo 4 caracteres)</label>
        <input type="password" id="vault-new" class="text-input" placeholder="Crie uma senha…" autocomplete="off">
      </div>
      <div class="field-block">
        <label for="vault-confirm" class="field-label">Confirmar nova senha</label>
        <input type="password" id="vault-confirm" class="text-input" placeholder="Repita a senha…" autocomplete="off">
        <p id="vault-setup-err" class="field-error" hidden></p>
      </div>
    `,
    confirmLabel: hasExisting ? "Salvar nova senha" : "Ativar cofre",
    extraAction: hasExisting
      ? {
          label: "Remover senha",
          className: "btn-ghost",
          onClick: async () => {
            const oldPwd = $("vault-old")?.value || "";
            const errEl = $("vault-setup-err");
            try {
              const res = await invoke("remove_vault_password", { current_password: oldPwd });
              state.config = res.config;
              state.vaultUnlocked = false;
              applyConfigToDOM();
              closeModal();
              showToast("Senha do cofre removida.");
            } catch (err) {
              errEl.textContent = err.message;
              errEl.hidden = false;
            }
          },
        }
      : null,
    onOpen: () => $(hasExisting ? "vault-old" : "vault-new")?.focus(),
    onConfirm: async () => {
      const oldPwd = $("vault-old")?.value || "";
      const newPwd = $("vault-new").value;
      const confirmPwd = $("vault-confirm").value;
      const errEl = $("vault-setup-err");

      if (newPwd.length < 4) {
        errEl.textContent = "Use pelo menos 4 caracteres na senha.";
        errEl.hidden = false;
        $("vault-new").focus();
        return false;
      }
      if (newPwd !== confirmPwd) {
        errEl.textContent = "As senhas digitadas não coincidem.";
        errEl.hidden = false;
        $("vault-confirm").focus();
        return false;
      }

      try {
        const res = await invoke("set_vault_password", {
          current_password: oldPwd,
          new_password: newPwd,
        });
        state.config = res.config;
        state.vaultUnlocked = true;
        applyConfigToDOM();
        closeModal();
        showToast("Senha do cofre configurada.");
        if (onAfterSave) await onAfterSave();
        return true;
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
        return false;
      }
    },
  });
}

// ============================================================================
// Modal System
// ============================================================================

function openModal({
  title,
  bodyHtml,
  confirmLabel,
  confirmClass = "btn-primary",
  extraAction = null,
  onOpen = null,
  onClose = null,
  onConfirm,
}) {
  els.modalTitle.textContent = title;
  els.modalBody.innerHTML = bodyHtml;
  els.modalFooter.innerHTML = "";

  if (extraAction) {
    const extraBtn = document.createElement("button");
    extraBtn.type = "button";
    extraBtn.className = `btn ${extraAction.className || "btn-ghost"}`;
    extraBtn.style.marginRight = "auto";
    extraBtn.textContent = extraAction.label;
    extraBtn.addEventListener("click", extraAction.onClick);
    els.modalFooter.appendChild(extraBtn);
  }

  const cancelBtn = document.createElement("button");
  cancelBtn.type = "button";
  cancelBtn.className = "btn btn-secondary";
  cancelBtn.textContent = "Cancelar";
  cancelBtn.addEventListener("click", closeModal);

  const confirmBtn = document.createElement("button");
  confirmBtn.type = "button";
  confirmBtn.className = `btn ${confirmClass}`;
  confirmBtn.textContent = confirmLabel;
  confirmBtn.addEventListener("click", async () => {
    confirmBtn.disabled = true;
    try {
      const keepClosed = await onConfirm();
      if (keepClosed !== false) closeModal();
    } finally {
      confirmBtn.disabled = false;
    }
  });

  els.modalFooter.append(cancelBtn, confirmBtn);
  els.modalBackdrop.hidden = false;

  const onKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeModal();
    } else if (e.key === "Enter" && e.target.tagName === "INPUT") {
      e.preventDefault();
      confirmBtn.click();
    }
  };
  document.addEventListener("keydown", onKey, true);
  state.activeModalCleanup = () => {
    document.removeEventListener("keydown", onKey, true);
    if (onClose) onClose();
  };

  if (onOpen) requestAnimationFrame(onOpen);
}

function closeModal() {
  if (state.activeModalCleanup) {
    state.activeModalCleanup();
    state.activeModalCleanup = null;
  }
  els.modalBackdrop.hidden = true;
}

// ============================================================================
// Standard Formatting Helpers
// ============================================================================

function insertMarkdownBlockIntoActiveEditor(mdBlock, htmlForRich = null) {
  if (!canEditActiveNote()) return;
  if (state.editorMode === "rich" && els.richEditor) {
    const html = htmlForRich || `<p>${escapeHtml(mdBlock)}</p>`;
    const tpl = document.createElement("template");
    tpl.innerHTML = html.trim();
    const blockNode = tpl.content.firstElementChild;
    const spacer = document.createElement("p");
    spacer.innerHTML = "<br>";

    if (blockNode) {
      // Find top-level child of richEditor containing current or saved selection
      let anchorBlock = null;
      const sel = window.getSelection();
      let refNode =
        (sel && sel.rangeCount > 0 && els.richEditor.contains(sel.anchorNode) ? sel.anchorNode : null) ||
        (state.savedRichRange && els.richEditor.contains(state.savedRichRange.commonAncestorContainer)
          ? state.savedRichRange.commonAncestorContainer
          : null);
      if (refNode && refNode !== els.richEditor) {
        let cur = refNode.nodeType === Node.ELEMENT_NODE ? refNode : refNode.parentElement;
        while (cur && cur.parentElement && cur.parentElement !== els.richEditor) {
          cur = cur.parentElement;
        }
        if (cur && cur.parentElement === els.richEditor) {
          anchorBlock = cur;
        }
      }

      if (anchorBlock) {
        const isEmptyP = anchorBlock.tagName === "P" && !(anchorBlock.textContent || "").trim() && !anchorBlock.querySelector("img,video,audio,iframe,.folio-media-block");
        if (isEmptyP) {
          anchorBlock.replaceWith(blockNode, spacer);
        } else {
          anchorBlock.after(blockNode, spacer);
        }
      } else {
        els.richEditor.appendChild(blockNode);
        els.richEditor.appendChild(spacer);
      }

      enhanceRichTablesIn(els.richEditor);
      els.richEditor.focus();
      placeCaretAtStart(spacer);
      syncRichEditorToNote();
      return;
    }
  }

  const cur = els.editorBody.value || "";
  const sep = cur && !cur.endsWith("\n") ? "\n\n" : "\n";
  const next = `${cur}${sep}${mdBlock}\n`;
  els.editorBody.value = next;
  state.activeNote.content = combineMarkdownWithInk(next, state.ink);
  pushHistory(next);
  if (state.editorMode === "live") {
    state.liveActiveLine = next.split(/\r?\n/).length - 1;
    renderLiveEditor(next, true);
  } else if (state.mdPreview) {
    renderMarkdownPreview(next);
  } else {
    autoResizeTextarea();
    els.editorBody.focus();
  }
  updateWordMetrics(next);
  renderDocumentOutline();
  scheduleSave();
}

function openInsertTableModal(anchor = null) {
  // Hover the squares to pick the size, like Word / Google Docs
  const toolbarBtn = Array.from(document.querySelectorAll('[data-fmt="table"]')).find((b) => b.offsetParent !== null);
  const shownBtn = toolbarBtn?.closest(".is-overflowed")
    ? els.formatBar.querySelector('[data-sub-toggle="overflow"]')
    : toolbarBtn;
  openTableGridPicker(anchor || shownBtn || null);
}

// ============================================================================
// Native In-Note Vector Drawing Engine & Dedicated Drawing Tools Tab
// ============================================================================

const FOLIO_INK_RE = /\n*<!--\s*folio-ink:v1:([\s\S]*?)\s*-->\s*$/;
const DRAW_PAPER_CYCLE = ["none", "paper", "crumpled", "grain", "linen", "dots", "grid", "ruled"];
const DRAW_PAPER_LABELS = {
  none: "Limpo",
  paper: "Papel",
  crumpled: "Papel amassado",
  grain: "Granulado",
  linen: "Linho",
  dots: "Pontilhado",
  grid: "Grade",
  ruled: "Pautado",
};

function createEmptyInk() {
  return { v: 1, paper: "none", strokes: [], style: {} };
}

function sanitizePageStyle(raw) {
  if (!raw || typeof raw !== "object") return {};
  const out = {};
  if (["sans", "serif", "rounded", "mono"].includes(raw.font)) out.font = raw.font;
  if (["narrow", "balanced", "wide", "full"].includes(raw.width)) out.width = raw.width;
  if (["sm", "md", "lg"].includes(raw.scale)) out.scale = raw.scale;
  if (typeof raw.cover === "string" && raw.cover.trim()) out.cover = raw.cover.trim().slice(0, 32);
  if (typeof raw.surface === "string" && raw.surface.trim()) out.surface = raw.surface.trim().slice(0, 24);
  if (typeof raw.backdropColor === "string" && raw.backdropColor.trim()) {
    out.backdropColor = raw.backdropColor.trim().slice(0, 24);
  }
  if (["none", "paper", "crumpled", "grain", "dots", "grid", "linen"].includes(raw.backdropTexture)) {
    out.backdropTexture = raw.backdropTexture;
  }
  if (["compact", "normal", "airy"].includes(raw.lineSpacing)) {
    out.lineSpacing = raw.lineSpacing;
  }
  if (raw.paperIntensity !== undefined && raw.paperIntensity !== null && raw.paperIntensity !== "") {
    const n = Number(raw.paperIntensity);
    if (Number.isFinite(n)) out.paperIntensity = Math.max(0, Math.min(100, Math.round(n)));
  }
  if (typeof raw.textColor === "string" && /^#[0-9a-fA-F]{3,8}$/.test(raw.textColor.trim())) {
    out.textColor = raw.textColor.trim();
  }
  if (typeof raw.preset === "string" && raw.preset.trim()) out.preset = raw.preset.trim().slice(0, 24);
  return out;
}

function extractInkFromMarkdown(raw) {
  const str = String(raw || "");
  const m = str.match(FOLIO_INK_RE);
  if (!m) {
    return { text: str, ink: createEmptyInk() };
  }
  const text = str.slice(0, m.index).replace(/\s+$/, "");
  try {
    const parsed = JSON.parse(m[1]);
    const paper = DRAW_PAPER_CYCLE.includes(parsed?.paper) ? parsed.paper : "none";
    const strokes = Array.isArray(parsed?.strokes)
      ? parsed.strokes.filter((s) => s && typeof s.t === "string" && Array.isArray(s.pts) && s.pts.length >= 2)
      : [];
    const style = sanitizePageStyle(parsed?.style);
    return { text, ink: { v: 1, paper, strokes, style } };
  } catch {
    return { text, ink: createEmptyInk() };
  }
}

function combineMarkdownWithInk(text, ink) {
  const cleanText = extractInkFromMarkdown(text).text;
  const strokes = Array.isArray(ink?.strokes) ? ink.strokes : [];
  const paper = DRAW_PAPER_CYCLE.includes(ink?.paper) ? ink.paper : "none";
  const style = sanitizePageStyle(ink?.style);
  const hasStyle = Object.keys(style).length > 0;
  if (strokes.length === 0 && paper === "none" && !hasStyle) {
    return cleanText;
  }
  const data = { v: 1, paper, strokes };
  if (hasStyle) data.style = style;
  const marker = `<!-- folio-ink:v1:${JSON.stringify(data)} -->`;
  return cleanText ? `${cleanText}\n\n${marker}` : marker;
}

function cloneStrokes(strokes) {
  return (strokes || []).map((s) => ({
    t: s.t,
    c: s.c,
    w: s.w,
    pts: s.pts.slice(),
  }));
}

function pushInkUndoSnapshot(prevStrokes) {
  state.inkUndoStack.push(cloneStrokes(prevStrokes));
  if (state.inkUndoStack.length > 50) state.inkUndoStack.shift();
  state.inkRedoStack = [];
}

function resolveInkStrokeColor(colorVal) {
  if (!colorVal || colorVal === "auto") {
    const computed = getComputedStyle(document.documentElement)
      .getPropertyValue("--text-primary")
      .trim();
    return computed || (state.config?.resolved_dark ? "#F4F4F5" : "#18181B");
  }
  return colorVal;
}

function getInkCanvasNeededHeight() {
  let maxY = 0;
  for (const s of state.ink.strokes) {
    for (let i = 1; i < s.pts.length; i += 2) {
      if (s.pts[i] > maxY) maxY = s.pts[i];
    }
  }
  if (state.inkDraftStroke) {
    for (let i = 1; i < state.inkDraftStroke.pts.length; i += 2) {
      if (state.inkDraftStroke.pts[i] > maxY) maxY = state.inkDraftStroke.pts[i];
    }
  }
  const baseMin = state.drawMode ? 520 : 440;
  return maxY > 0 ? Math.max(baseMin, Math.ceil(maxY + 220)) : baseMin;
}

function drawStrokeOnCtx(ctx, s) {
  const pts = s.pts;
  if (!pts || pts.length < 2) return;

  const isHighlighter = s.t === "h";
  const color = resolveInkStrokeColor(s.c);
  const baseWidth = Number(s.w) || 3.5;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = isHighlighter ? "square" : "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = isHighlighter ? 0.32 : 1;
  ctx.lineWidth = isHighlighter ? baseWidth * 3.4 : baseWidth;

  if (s.t === "p" || s.t === "h") {
    if (pts.length === 2) {
      ctx.beginPath();
      ctx.arc(pts[0], pts[1], ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (pts.length === 4) {
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      ctx.lineTo(pts[2], pts[3]);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length - 2; i += 2) {
        const mx = (pts[i] + pts[i + 2]) / 2;
        const my = (pts[i + 1] + pts[i + 3]) / 2;
        ctx.quadraticCurveTo(pts[i], pts[i + 1], mx, my);
      }
      ctx.lineTo(pts[pts.length - 2], pts[pts.length - 1]);
      ctx.stroke();
    }
  } else if (s.t === "l" && pts.length >= 4) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    ctx.lineTo(pts[2], pts[3]);
    ctx.stroke();
  } else if (s.t === "a" && pts.length >= 4) {
    const [x0, y0, x1, y1] = pts;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    const angle = Math.atan2(y1 - y0, x1 - x0);
    const headLen = Math.max(10, baseWidth * 3.8);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - headLen * Math.cos(angle - Math.PI / 6), y1 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - headLen * Math.cos(angle + Math.PI / 6), y1 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.stroke();
  } else if (s.t === "r" && pts.length >= 4) {
    const [x0, y0, x1, y1] = pts;
    ctx.beginPath();
    ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    ctx.stroke();
  } else if (s.t === "e" && pts.length >= 4) {
    const [x0, y0, x1, y1] = pts;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const rx = Math.abs(x1 - x0) / 2;
    const ry = Math.abs(y1 - y0) / 2;
    if (rx > 0.5 || ry > 0.5) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(rx, 0.5), Math.max(ry, 0.5), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function resizeAndRenderInkCanvas() {
  const stage = els.notePageStage;
  const canvas = els.noteInkCanvas;
  if (!stage || !canvas || els.editorSplit?.hidden) return;

  const neededH = getInkCanvasNeededHeight();
  stage.style.minHeight = `${neededH}px`;
  stage.setAttribute("data-paper", state.ink.paper || "none");

  const rect = stage.getBoundingClientRect();
  const cssW = Math.max(1, Math.round(rect.width));
  const cssH = Math.max(neededH, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  renderInkCanvas();
}

function renderInkCanvas() {
  const canvas = els.noteInkCanvas;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  canvas.classList.toggle("is-hidden-ink", !state.drawInkVisible);
  if (!state.drawInkVisible) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Render highlighter strokes first so pen strokes stay crisp on top
  for (const s of state.ink.strokes) {
    if (s.t === "h") drawStrokeOnCtx(ctx, s);
  }
  for (const s of state.ink.strokes) {
    if (s.t !== "h") drawStrokeOnCtx(ctx, s);
  }
  if (state.inkDraftStroke) {
    drawStrokeOnCtx(ctx, state.inkDraftStroke);
  }
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function strokeHitTest(stroke, px, py, radius) {
  const pts = stroke.pts;
  if (!pts || pts.length < 2) return false;
  const pad = radius + ((Number(stroke.w) || 3.5) * (stroke.t === "h" ? 1.8 : 0.6));

  if (stroke.t === "p" || stroke.t === "h") {
    if (pts.length === 2) {
      return Math.hypot(px - pts[0], py - pts[1]) <= pad;
    }
    for (let i = 0; i < pts.length - 2; i += 2) {
      if (pointToSegmentDist(px, py, pts[i], pts[i + 1], pts[i + 2], pts[i + 3]) <= pad) {
        return true;
      }
    }
    return false;
  }
  if ((stroke.t === "l" || stroke.t === "a") && pts.length >= 4) {
    return pointToSegmentDist(px, py, pts[0], pts[1], pts[2], pts[3]) <= pad;
  }
  if (stroke.t === "r" && pts.length >= 4) {
    const minX = Math.min(pts[0], pts[2]);
    const maxX = Math.max(pts[0], pts[2]);
    const minY = Math.min(pts[1], pts[3]);
    const maxY = Math.max(pts[1], pts[3]);
    return (
      pointToSegmentDist(px, py, minX, minY, maxX, minY) <= pad ||
      pointToSegmentDist(px, py, maxX, minY, maxX, maxY) <= pad ||
      pointToSegmentDist(px, py, maxX, maxY, minX, maxY) <= pad ||
      pointToSegmentDist(px, py, minX, maxY, minX, minY) <= pad
    );
  }
  if (stroke.t === "e" && pts.length >= 4) {
    const cx = (pts[0] + pts[2]) / 2;
    const cy = (pts[1] + pts[3]) / 2;
    const rx = Math.max(Math.abs(pts[2] - pts[0]) / 2, 1);
    const ry = Math.max(Math.abs(pts[3] - pts[1]) / 2, 1);
    const nx = (px - cx) / rx;
    const ny = (py - cy) / ry;
    const normDist = Math.hypot(nx, ny);
    const tol = pad / Math.min(rx, ry);
    return Math.abs(normDist - 1) <= Math.max(tol, 0.14);
  }
  return false;
}

function eraseStrokesAt(x, y) {
  const prevLen = state.ink.strokes.length;
  if (prevLen === 0) return false;
  const radius = 14;
  const remaining = state.ink.strokes.filter((s) => !strokeHitTest(s, x, y, radius));
  if (remaining.length !== prevLen) {
    state.ink.strokes = remaining;
    return true;
  }
  return false;
}

function syncDrawModeUI() {
  const editable = canEditActiveNote();
  const active = Boolean(state.drawMode && editable);
  const hasInk = state.ink.strokes.length > 0 || (state.ink.paper && state.ink.paper !== "none");

  if (els.btnDrawMode) {
    els.btnDrawMode.setAttribute("aria-pressed", String(active));
    els.btnDrawMode.classList.toggle("has-ink", hasInk);
    els.btnDrawMode.title = active
      ? "Sair da aba de desenho (Esc)"
      : "Desenhar direto na nota (Ctrl+Shift+D)";
  }
  if (els.drawToolsTab) {
    els.drawToolsTab.hidden = !active;
  }
  if (els.notePageStage) {
    els.notePageStage.classList.toggle("is-drawing-active", active);
    els.notePageStage.setAttribute("data-draw-tool", state.drawTool);
    els.notePageStage.setAttribute("data-paper", state.ink.paper || "none");
  }

  document.querySelectorAll("[data-draw-tool]").forEach((btn) => {
    const isSel = btn.getAttribute("data-draw-tool") === state.drawTool;
    btn.classList.toggle("is-active", isSel);
    btn.setAttribute("aria-pressed", String(isSel));
  });

  document.querySelectorAll("[data-draw-color]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-draw-color") === state.drawColor);
  });
  const customWrap = els.drawCustomColor?.closest(".draw-swatch-custom");
  if (customWrap) {
    const isCustom =
      state.drawColor !== "auto" &&
      !document.querySelector(`[data-draw-color="${CSS.escape(state.drawColor)}"]`);
    customWrap.classList.toggle("is-active", isCustom);
  }

  document.querySelectorAll("[data-draw-size]").forEach((btn) => {
    btn.classList.toggle("is-active", Number(btn.getAttribute("data-draw-size")) === state.drawSize);
  });

  if (els.drawPaperLabel) {
    const p = state.ink.paper || "none";
    els.drawPaperLabel.textContent = DRAW_PAPER_LABELS[p] || "Limpo";
    els.btnDrawPaper?.classList.toggle("is-active", p !== "none");
  }
  if (els.btnDrawUndo) {
    els.btnDrawUndo.disabled = state.inkUndoStack.length === 0;
  }
  if (els.btnDrawRedo) {
    els.btnDrawRedo.disabled = state.inkRedoStack.length === 0;
  }
  if (els.btnDrawClear) {
    els.btnDrawClear.disabled = state.ink.strokes.length === 0;
  }
  if (els.btnDrawToggleVis) {
    els.btnDrawToggleVis.innerHTML = icon(state.drawInkVisible ? "eye" : "eye-off", 14);
    els.btnDrawToggleVis.setAttribute("aria-pressed", String(state.drawInkVisible));
  }

  syncQuickActionsUI();
}

function setDrawMode(nextActive) {
  if (nextActive && !canEditActiveNote()) return;
  const active = Boolean(nextActive);
  if (active && state.editorMode === "markdown" && state.mdPreview) {
    state.mdPreview = false;
  }
  state.drawMode = active;
  if (active) {
    state.drawInkVisible = true;
    closeFindBar();
    closeMoreMenu();
    closeNoteColorMenu();
  } else {
    state.inkDraftStroke = null;
    state.inkPointerActive = false;
  }
  syncDrawModeUI();
  requestAnimationFrame(() => resizeAndRenderInkCanvas());
}

function toggleDrawMode() {
  setDrawMode(!state.drawMode);
}

function inkUndo() {
  if (state.inkUndoStack.length === 0) return;
  state.inkRedoStack.push(cloneStrokes(state.ink.strokes));
  state.ink.strokes = state.inkUndoStack.pop();
  renderInkCanvas();
  syncDrawModeUI();
  scheduleSave();
}

function inkRedo() {
  if (state.inkRedoStack.length === 0) return;
  state.inkUndoStack.push(cloneStrokes(state.ink.strokes));
  state.ink.strokes = state.inkRedoStack.pop();
  renderInkCanvas();
  syncDrawModeUI();
  scheduleSave();
}

function clearNoteInk() {
  if (state.ink.strokes.length === 0) return;
  pushInkUndoSnapshot(state.ink.strokes);
  state.ink.strokes = [];
  state.inkDraftStroke = null;
  resizeAndRenderInkCanvas();
  syncDrawModeUI();
  scheduleSave();
  showToast("Traços limpos (Ctrl+Z para desfazer).");
}

function cycleDrawPaper() {
  const cur = state.ink.paper || "none";
  const next = DRAW_PAPER_CYCLE[(DRAW_PAPER_CYCLE.indexOf(cur) + 1) % DRAW_PAPER_CYCLE.length];
  state.ink.paper = next;
  syncDrawModeUI();
  resizeAndRenderInkCanvas();
  scheduleSave();
}

function bindInNoteDrawingEvents() {
  els.btnDrawMode?.addEventListener("click", () => toggleDrawMode());
  els.btnDrawDone?.addEventListener("click", () => setDrawMode(false));
  els.btnDrawUndo?.addEventListener("click", () => inkUndo());
  els.btnDrawRedo?.addEventListener("click", () => inkRedo());
  els.btnDrawClear?.addEventListener("click", () => clearNoteInk());
  els.btnDrawPaper?.addEventListener("click", () => cycleDrawPaper());
  els.btnDrawToggleVis?.addEventListener("click", () => {
    state.drawInkVisible = !state.drawInkVisible;
    renderInkCanvas();
    syncDrawModeUI();
  });

  els.drawToolGroup?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-draw-tool]");
    if (!btn) return;
    state.drawTool = btn.getAttribute("data-draw-tool") || "pen";
    syncDrawModeUI();
  });

  els.drawColorsGroup?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-draw-color]");
    if (!btn) return;
    state.drawColor = btn.getAttribute("data-draw-color") || "auto";
    if (state.drawTool === "eraser") state.drawTool = "pen";
    syncDrawModeUI();
  });

  els.drawCustomColor?.addEventListener("input", (e) => {
    state.drawColor = e.target.value || "#EC4899";
    if (state.drawTool === "eraser") state.drawTool = "pen";
    syncDrawModeUI();
  });

  els.drawSizesGroup?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-draw-size]");
    if (!btn) return;
    state.drawSize = Number(btn.getAttribute("data-draw-size")) || 3.5;
    syncDrawModeUI();
  });

  const canvas = els.noteInkCanvas;
  const stage = els.notePageStage;
  if (!canvas || !stage) return;

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => {
      if (!els.editorSplit?.hidden) {
        resizeAndRenderInkCanvas();
      }
    });
    ro.observe(stage);
  }

  const getStagePos = (e) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.round((e.clientX - rect.left) * 10) / 10,
      y: Math.round((e.clientY - rect.top) * 10) / 10,
    };
  };

  const shapeCodeMap = {
    line: "l",
    arrow: "a",
    rect: "r",
    ellipse: "e",
  };

  canvas.addEventListener("pointerdown", (e) => {
    if (!state.drawMode || !canEditActiveNote()) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    state.inkPointerActive = true;
    const pos = getStagePos(e);

    if (state.drawTool === "eraser") {
      state.inkEraseSnapshot = cloneStrokes(state.ink.strokes);
      state.inkLastErasePt = pos;
      if (eraseStrokesAt(pos.x, pos.y)) {
        renderInkCanvas();
      }
      return;
    }

    const pressureScale =
      e.pointerType === "pen" && e.pressure > 0 ? 0.65 + e.pressure * 0.75 : 1;
    const width = Math.round(state.drawSize * pressureScale * 10) / 10;

    if (state.drawTool === "pen" || state.drawTool === "highlighter") {
      state.inkDraftStroke = {
        t: state.drawTool === "highlighter" ? "h" : "p",
        c: state.drawColor,
        w: width,
        pts: [pos.x, pos.y],
      };
    } else {
      const code = shapeCodeMap[state.drawTool] || "l";
      state.inkDraftStroke = {
        t: code,
        c: state.drawColor,
        w: state.drawSize,
        pts: [pos.x, pos.y, pos.x, pos.y],
      };
    }
    renderInkCanvas();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!state.inkPointerActive || !state.drawMode) return;
    const pos = getStagePos(e);

    if (state.drawTool === "eraser") {
      let changed = false;
      const prev = state.inkLastErasePt || pos;
      const dist = Math.hypot(pos.x - prev.x, pos.y - prev.y);
      const steps = Math.max(1, Math.ceil(dist / 8));
      for (let i = 1; i <= steps; i++) {
        const ix = prev.x + ((pos.x - prev.x) * i) / steps;
        const iy = prev.y + ((pos.y - prev.y) * i) / steps;
        if (eraseStrokesAt(ix, iy)) changed = true;
      }
      state.inkLastErasePt = pos;
      if (changed) renderInkCanvas();
      return;
    }

    const draft = state.inkDraftStroke;
    if (!draft) return;

    if (draft.t === "p" || draft.t === "h") {
      const lx = draft.pts[draft.pts.length - 2];
      const ly = draft.pts[draft.pts.length - 1];
      if (Math.hypot(pos.x - lx, pos.y - ly) >= 2.2) {
        draft.pts.push(pos.x, pos.y);
        renderInkCanvas();
      }
    } else {
      let ex = pos.x;
      let ey = pos.y;
      if (e.shiftKey) {
        const sx = draft.pts[0];
        const sy = draft.pts[1];
        const dx = ex - sx;
        const dy = ey - sy;
        if (draft.t === "l" || draft.t === "a") {
          const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(dx, dy);
          ex = Math.round((sx + Math.cos(angle) * len) * 10) / 10;
          ey = Math.round((sy + Math.sin(angle) * len) * 10) / 10;
        } else {
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          ex = Math.round((sx + Math.sign(dx || 1) * side) * 10) / 10;
          ey = Math.round((sy + Math.sign(dy || 1) * side) * 10) / 10;
        }
      }
      draft.pts[2] = ex;
      draft.pts[3] = ey;
      renderInkCanvas();
    }
  });

  const finishInkPointer = () => {
    if (!state.inkPointerActive) return;
    state.inkPointerActive = false;

    if (state.drawTool === "eraser") {
      if (
        state.inkEraseSnapshot &&
        state.inkEraseSnapshot.length !== state.ink.strokes.length
      ) {
        pushInkUndoSnapshot(state.inkEraseSnapshot);
        syncDrawModeUI();
        scheduleSave();
      }
      state.inkEraseSnapshot = null;
      state.inkLastErasePt = null;
      return;
    }

    const draft = state.inkDraftStroke;
    state.inkDraftStroke = null;
    if (draft) {
      pushInkUndoSnapshot(state.ink.strokes);
      state.ink.strokes.push(draft);
      resizeAndRenderInkCanvas();
      syncDrawModeUI();
      scheduleSave();
    }
  };

  canvas.addEventListener("pointerup", finishInkPointer);
  canvas.addEventListener("pointercancel", finishInkPointer);
}

// ============================================================================
// Inline Text Color & Craft-Inspired Central Page Style Engine
// ============================================================================

const CRAFT_COVERS = [
  { id: "", label: "Sem capa", css: "" },
  { id: "sunrise", label: "Amanhecer", css: "linear-gradient(125deg, #FDBA74 0%, #FB7185 52%, #A78BFA 100%)" },
  { id: "ocean", label: "Oceano", css: "linear-gradient(125deg, #38BDF8 0%, #6366F1 55%, #312E81 100%)" },
  { id: "forest", label: "Floresta", css: "linear-gradient(125deg, #34D399 0%, #059669 52%, #064E3B 100%)" },
  { id: "lavender", label: "Lavanda", css: "linear-gradient(125deg, #DDD6FE 0%, #A78BFA 52%, #6D28D9 100%)" },
  { id: "sand", label: "Areia", css: "linear-gradient(125deg, #FDE68A 0%, #D97706 58%, #78350F 100%)" },
  { id: "obsidian", label: "Obsidiana", css: "linear-gradient(125deg, #334155 0%, #1E293B 52%, #09090B 100%)" },
  { id: "mist", label: "Névoa", css: "linear-gradient(125deg, #E2E8F0 0%, #94A3B8 55%, #475569 100%)" },
];

// Paper colours, Craft-style: each one has a real light and a real dark version
// Lighter, more saturated editorial stationery surfaces (auto-adapts ink via data-page-tone)
const CRAFT_SURFACES = [
  { id: "", label: "Padrão do tema", light: "", dark: "" },
  { id: "cream", label: "Manteiga", light: "#FFF2BD", dark: "#F6E08E" },
  { id: "sand", label: "Pêssego", light: "#FDE0B2", dark: "#F3C582" },
  { id: "mist", label: "Céu", light: "#C6E2FF", dark: "#9CC9FA" },
  { id: "sage", label: "Menta", light: "#C2F0D4", dark: "#98DEB4" },
  { id: "lavender", label: "Lavanda", light: "#DEC9FF", dark: "#C3A6F7" },
  { id: "rose", label: "Rosé", light: "#FFCAD8", dark: "#F5A8BE" },
];

// Desk colour around the floating sheet (side margins) — vivid, lighter & saturated framing tones
const CRAFT_BACKDROPS = [
  { id: "", label: "Sem margens", light: "", dark: "" },
  { id: "stone", label: "Âmbar", light: "#FCD34D", dark: "#F59E0B" },
  { id: "slate", label: "Azul", light: "#93C5FD", dark: "#60A5FA" },
  { id: "sage", label: "Verde", light: "#86EFAC", dark: "#4ADE80" },
  { id: "sand", label: "Coral", light: "#FDBA74", dark: "#FB923C" },
  { id: "blush", label: "Rosa", light: "#F9A8D4", dark: "#F472B6" },
  { id: "graphite", label: "Violeta", light: "#C4B5FD", dark: "#A78BFA" },
];

// Real high-resolution desaturated textures bundled locally (offline, instant, CSP-safe)
// Filter parameters are calibrated against each image's actual luminance histogram so
// dark mode stays dark (screen blend) and light mode stays clean (multiply blend).
const UNSPLASH_TEXTURES = {
  paper: {
    url: "textures/paper.jpg",
    darkFilter: "invert(1) brightness(3.8) contrast(2.2)",
    lightFilter: "contrast(2.4) brightness(1.06)",
    darkOpacity: 0.34,
    lightOpacity: 0.95,
  },
  crumpled: {
    url: "textures/crumpled.jpg",
    darkFilter: "invert(1) brightness(3.6) contrast(2.2)",
    lightFilter: "contrast(2.4) brightness(1.06)",
    darkOpacity: 0.36,
    lightOpacity: 0.95,
  },
  linen: {
    url: "textures/linen.jpg",
    darkFilter: "invert(1) brightness(1.9) contrast(2.0)",
    lightFilter: "contrast(1.6) brightness(1.12)",
    darkOpacity: 0.36,
    lightOpacity: 0.85,
  },
};

const CRAFT_PAPER_TEXTURES = [
  { id: "none", label: "Nenhuma" },
  { id: "paper", label: "Papel" },
  { id: "crumpled", label: "Amassado" },
  { id: "grain", label: "Grão" },
  { id: "linen", label: "Linho" },
  { id: "dots", label: "Pontos" },
  { id: "grid", label: "Grade" },
  { id: "ruled", label: "Pautado" },
];

const CRAFT_BACKDROP_TEXTURES = CRAFT_PAPER_TEXTURES.filter((t) => t.id !== "ruled");

const CRAFT_PAGE_PRESETS = [
  { id: "default", name: "Padrão", paper: "none", style: { preset: "default" } },
  {
    id: "editorial",
    name: "Editorial",
    paper: "paper",
    style: { preset: "editorial", font: "serif", surface: "cream", textColor: "#4A3728", width: "narrow", paperIntensity: 40 },
  },
  {
    id: "notebook",
    name: "Caderno",
    paper: "dots",
    style: { preset: "notebook", font: "sans", surface: "mist", textColor: "#1E3A8A", width: "balanced", paperIntensity: 44 },
  },
  {
    id: "studio",
    name: "Estúdio",
    paper: "none",
    style: { preset: "studio", font: "rounded", cover: "ocean", width: "narrow" },
  },
  {
    id: "technical",
    name: "Técnico",
    paper: "grid",
    style: { preset: "technical", font: "mono", width: "wide", paperIntensity: 36 },
  },
  {
    id: "calm",
    name: "Calmo",
    paper: "linen",
    style: { preset: "calm", font: "rounded", surface: "sage", textColor: "#14532D", cover: "forest", width: "balanced", scale: "lg", paperIntensity: 30 },
  },
];

const PAGE_FONT_STACKS = {
  sans: "var(--font-sans)",
  serif: "var(--font-serif)",
  rounded: "var(--font-rounded)",
  mono: "var(--font-mono)",
};

function craftHexToRgb(hex) {
  let h = String(hex || "").replace("#", "").trim();
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}/.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function hexLuminance(hex) {
  const rgb = craftHexToRgb(hex);
  if (!rgb) return 0.5;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function craftMixHex(a, b, t) {
  const ra = craftHexToRgb(a);
  const rb = craftHexToRgb(b);
  if (!ra || !rb) return a;
  const out = ra.map((c, i) => Math.round(c + (rb[i] - c) * t));
  return `#${out.map((c) => c.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

function toneOfHex(hex) {
  return hexLuminance(hex) > 0.3 ? "light" : "dark";
}

function themeTone() {
  return state.config?.resolved_dark ? "dark" : "light";
}

// Keeps a chosen text colour readable on the page it sits on (navy on dark paper
// becomes a soft blue instead of disappearing).
function adaptInkForTone(hex, tone) {
  if (!hex) return "";
  const l = hexLuminance(hex);
  if (tone === "dark" && l < 0.2) return craftMixHex(hex, "#FFFFFF", 0.58);
  if (tone === "light" && l > 0.45) return craftMixHex(hex, "#000000", 0.55);
  return hex;
}

function svgDataUrl(svg) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s{2,}/g, " "))}")`;
}

const paperTextureCache = new Map();

// Builds one seamless tile for a paper texture. Strength (0-100) and the page
// tone are baked into the SVG so every texture responds to the slider and
// reads correctly on light and dark paper.
function buildPaperTexture(kind, intensity, tone, opts = {}) {
  const t = Math.max(0, Math.min(100, Number(intensity) || 0)) / 100;
  if (!kind || kind === "none" || t <= 0) return null;
  const isThumb = Boolean(opts.thumb);
  const key = `${kind}|${Math.round(t * 100)}|${tone}|${isThumb ? "t" : "f"}`;
  if (paperTextureCache.has(key)) return paperTextureCache.get(key);

  const dark = tone === "dark";

  // Real high-res desaturated photographic textures bundled locally for paper, crumpled, and linen.
  // Calibrated per-image histogram filters keep dark mode dark (screen) and light mode crisp (multiply).
  if (UNSPLASH_TEXTURES[kind]) {
    const cfg = UNSPLASH_TEXTURES[kind];
    const out = {
      img: `url("${cfg.url}")`,
      size: "cover",
      blend: dark ? "screen" : "multiply",
      filter: dark ? cfg.darkFilter : cfg.lightFilter,
      opacity: (t * (dark ? cfg.darkOpacity : cfg.lightOpacity)).toFixed(3),
      isPhoto: true,
    };
    paperTextureCache.set(key, out);
    return out;
  }

  // Uniform fine grain + geometric stationery guides (dots, grid, ruled)
  const ink = dark ? "#FFFFFF" : "#2B2217";
  const [r, g, b] = dark ? [1, 1, 1] : [0.17, 0.13, 0.09];
  const noiseScale = dark ? 0.6 : 1;
  const op = (max) => (max * t * noiseScale).toFixed(3);
  const lineOp = (max) => (max * t * (dark ? 0.75 : 1)).toFixed(3);
  const inkMatrix = (gain, offset) =>
    `<feColorMatrix type='matrix' values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} ${gain} 0 0 0 ${offset}'/>`;

  let svg = "";
  let size = "";
  switch (kind) {
    case "grain": {
      svg = `<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'>
        <filter id='g' x='0' y='0' width='100%' height='100%' color-interpolation-filters='sRGB'><feTurbulence type='fractalNoise' baseFrequency='0.92' numOctaves='3' seed='4' stitchTiles='stitch'/>${inkMatrix(3, -1.3)}</filter>
        <rect width='100%' height='100%' filter='url(#g)' opacity='${op(0.55)}'/>
      </svg>`;
      size = "180px 180px";
      break;
    }
    case "dots": {
      svg = `<svg xmlns='http://www.w3.org/2000/svg' width='22' height='22'><circle cx='11' cy='11' r='1.15' fill='${ink}' fill-opacity='${lineOp(0.62)}'/></svg>`;
      size = "22px 22px";
      break;
    }
    case "grid": {
      svg = `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24'><path d='M0 23.5H24M23.5 0V24' fill='none' stroke='${ink}' stroke-width='1' stroke-opacity='${lineOp(0.32)}'/></svg>`;
      size = "24px 24px";
      break;
    }
    case "ruled": {
      svg = `<svg xmlns='http://www.w3.org/2000/svg' width='8' height='28'><path d='M0 27.5H8' fill='none' stroke='${ink}' stroke-width='1' stroke-opacity='${lineOp(0.4)}'/></svg>`;
      size = "8px 28px";
      break;
    }
    default:
      return null;
  }
  const out = { img: svgDataUrl(svg), size, blend: "normal", filter: "none", opacity: "1", isPhoto: false };
  paperTextureCache.set(key, out);
  return out;
}

function resolveCraftBackdropColor(id) {
  if (!id) return "";
  const found = CRAFT_BACKDROPS.find((b) => b.id && b.id === id);
  if (found) return state.config?.resolved_dark ? found.dark : found.light;
  if (/^#[0-9a-fA-F]{6}$/.test(id)) return id;
  return "";
}

function cssColorToHex(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toUpperCase();
  }
  const m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!m) return "";
  const toH = (n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, "0");
  return `#${toH(m[1])}${toH(m[2])}${toH(m[3])}`.toUpperCase();
}

function sanitizeInlineHighlight(raw) {
  const s = String(raw || "").trim();
  if (!s || s === "transparent" || s === "rgba(0, 0, 0, 0)") return "";
  if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
  if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*(?:0?\.\d+|1|0))?\s*\)$/i.test(s)) return s;
  return "";
}

function resolveCraftSurfaceColor(surfaceId) {
  if (!surfaceId) return "";
  const dark = Boolean(state.config?.resolved_dark);
  const found = CRAFT_SURFACES.find((s) => s.id === surfaceId);
  if (found) return dark ? found.dark : found.light;
  if (/^#[0-9a-fA-F]{6}$/.test(surfaceId)) return surfaceId;
  return "";
}

function applyPageStyleToDOM() {
  const split = els.editorSplit;
  if (!split) return;
  const st = state.ink?.style || {};

  // Font
  if (st.font) split.setAttribute("data-page-font", st.font);
  else split.removeAttribute("data-page-font");

  // Width
  if (st.width) split.setAttribute("data-page-width", st.width);
  else split.removeAttribute("data-page-width");

  // Page-wide alignment was dropped (the toolbar aligns blocks); clear old notes
  split.removeAttribute("data-page-align");

  // Font scale
  if (st.scale && st.scale !== "md") split.setAttribute("data-page-scale", st.scale);
  else split.removeAttribute("data-page-scale");

  // Paper colour of the page (falls back to the global default paper colour).
  // When it does not match the app theme the page gets its own ink (data-page-tone).
  const effectiveSurface = st.surface || state.config?.default_paper_color || "";
  const surfaceColor = resolveCraftSurfaceColor(effectiveSurface);
  const pageTone = surfaceColor ? toneOfHex(surfaceColor) : themeTone();
  if (surfaceColor) {
    split.setAttribute("data-page-surface", "custom");
    split.style.setProperty("--page-surface-bg", surfaceColor);
  } else {
    split.removeAttribute("data-page-surface");
    split.style.removeProperty("--page-surface-bg");
  }
  if (surfaceColor && pageTone !== themeTone()) split.setAttribute("data-page-tone", pageTone);
  else split.removeAttribute("data-page-tone");

  // Base text colour, adapted so it stays legible on the current paper
  if (st.textColor) {
    split.setAttribute("data-page-text", "custom");
    split.style.setProperty("--page-text-color", adaptInkForTone(st.textColor, pageTone));
  } else {
    split.removeAttribute("data-page-text");
    split.style.removeProperty("--page-text-color");
  }

  // Paper texture (per-note or global default), generated for this paper's tone
  const effectivePaperTex =
    state.ink?.paper && state.ink.paper !== "none"
      ? state.ink.paper
      : state.config?.default_paper_texture || "none";
  const paperIntensity = Math.max(0, Math.min(100, Number(st.paperIntensity ?? 34)));
  if (els.notePageStage) els.notePageStage.setAttribute("data-paper", effectivePaperTex);
  const paperTex = buildPaperTexture(effectivePaperTex, paperIntensity, pageTone);
  if (paperTex) {
    split.setAttribute("data-paper-on", "true");
    if (paperTex.isPhoto) split.setAttribute("data-paper-photo", "true");
    else split.removeAttribute("data-paper-photo");
    split.style.setProperty("--paper-tex", paperTex.img);
    split.style.setProperty("--paper-tex-size", paperTex.size);
    split.style.setProperty("--paper-tex-blend", paperTex.blend || "normal");
    split.style.setProperty("--paper-tex-filter", paperTex.filter || "none");
    split.style.setProperty("--paper-tex-opacity", paperTex.opacity ?? "1");
  } else {
    split.removeAttribute("data-paper-on");
    split.removeAttribute("data-paper-photo");
    split.style.removeProperty("--paper-tex");
    split.style.removeProperty("--paper-tex-size");
    split.style.removeProperty("--paper-tex-blend");
    split.style.removeProperty("--paper-tex-filter");
    split.style.removeProperty("--paper-tex-opacity");
  }

  // Per-note line spacing
  if (st.lineSpacing && st.lineSpacing !== "normal") {
    split.setAttribute("data-page-spacing", st.lineSpacing);
  } else {
    split.removeAttribute("data-page-spacing");
  }

  // Side margins: the sheet floats over a coloured / textured desk
  const effectiveBackdropColor = st.backdropColor || state.config?.default_backdrop_color || "";
  const effectiveBackdropTex = st.backdropTexture || state.config?.default_backdrop_texture || "none";
  const backdropHex = resolveCraftBackdropColor(effectiveBackdropColor);
  if (backdropHex || (effectiveBackdropTex && effectiveBackdropTex !== "none")) {
    split.setAttribute("data-has-backdrop", "true");
    split.setAttribute("data-backdrop-tex", effectiveBackdropTex || "none");
    if (backdropHex) split.style.setProperty("--page-backdrop-bg", backdropHex);
    else split.style.removeProperty("--page-backdrop-bg");
    const bdTone = backdropHex ? toneOfHex(backdropHex) : themeTone();
    const bdTex = buildPaperTexture(effectiveBackdropTex, Math.max(15, paperIntensity || 46), bdTone);
    if (bdTex) {
      if (bdTex.isPhoto) split.setAttribute("data-backdrop-photo", "true");
      else split.removeAttribute("data-backdrop-photo");
      split.style.setProperty("--backdrop-tex", bdTex.img);
      split.style.setProperty("--backdrop-tex-size", bdTex.size);
      split.style.setProperty("--backdrop-tex-blend", bdTex.blend || "normal");
      split.style.setProperty("--backdrop-tex-filter", bdTex.filter || "none");
      split.style.setProperty("--backdrop-tex-opacity", bdTex.opacity ?? "1");
    } else {
      split.removeAttribute("data-backdrop-photo");
      split.style.removeProperty("--backdrop-tex");
      split.style.removeProperty("--backdrop-tex-size");
      split.style.removeProperty("--backdrop-tex-blend");
      split.style.removeProperty("--backdrop-tex-filter");
      split.style.removeProperty("--backdrop-tex-opacity");
    }
  } else {
    split.removeAttribute("data-has-backdrop");
    split.removeAttribute("data-backdrop-tex");
    split.removeAttribute("data-backdrop-photo");
    split.style.removeProperty("--page-backdrop-bg");
    split.style.removeProperty("--backdrop-tex");
    split.style.removeProperty("--backdrop-tex-size");
    split.style.removeProperty("--backdrop-tex-blend");
    split.style.removeProperty("--backdrop-tex-filter");
    split.style.removeProperty("--backdrop-tex-opacity");
  }

  // Editorial Cover Banner
  const coverMeta = CRAFT_COVERS.find((c) => c.id && c.id === st.cover);
  if (els.notePageCover) {
    if (coverMeta && state.activeNote && !state.showHomepage) {
      els.notePageCover.hidden = false;
      els.notePageCover.style.setProperty("--cover-bg", coverMeta.css);
    } else {
      els.notePageCover.hidden = true;
    }
  }
}

function renderCraftStyleInspector() {
  if (els.craftPresetGrid) {
    els.craftPresetGrid.innerHTML = "";
    CRAFT_PAGE_PRESETS.forEach((p) => {
      const coverMeta = CRAFT_COVERS.find((c) => c.id && c.id === p.style.cover);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "craft-preset-card";
      btn.dataset.craftPreset = p.id;
      btn.innerHTML = `
        <span class="craft-preset-thumb">
          ${coverMeta ? `<span class="craft-preset-cover-bar" style="background:${coverMeta.css}"></span>` : ""}
          <span class="craft-preset-aa" style="font-family:${PAGE_FONT_STACKS[p.style.font] || PAGE_FONT_STACKS.sans}">Aa</span>
          <span class="craft-preset-lines"><span style="width:76%"></span><span style="width:52%"></span></span>
        </span>
        <span class="craft-preset-name">${p.name}</span>
      `;
      els.craftPresetGrid.appendChild(btn);
    });
  }

  const buildColorTiles = (container, list, attr, customId, customLabel) => {
    if (!container) return;
    container.innerHTML = "";
    list.forEach((s) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `craft-tile${!s.id ? " is-default" : ""}`;
      btn.setAttribute(attr, s.id);
      btn.title = s.label;
      btn.setAttribute("aria-label", s.label);
      container.appendChild(btn);
    });
    const custom = document.createElement("label");
    custom.className = "craft-tile is-custom";
    custom.title = customLabel;
    custom.innerHTML = `<span aria-hidden="true">+</span><input type="color" id="${customId}" value="#FBF6EC" aria-label="${customLabel}">`;
    container.appendChild(custom);
  };
  buildColorTiles(els.craftSurfaceSwatches, CRAFT_SURFACES, "data-craft-surface", "craft-surface-custom-color", "Cor personalizada do papel");
  buildColorTiles($("craft-backdrop-swatches"), CRAFT_BACKDROPS, "data-page-backdrop-color", "craft-backdrop-custom-color", "Cor personalizada das margens");

  const buildTexTiles = (container, list, attr) => {
    if (!container) return;
    container.innerHTML = "";
    list.forEach((t) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "craft-tex-card";
      btn.setAttribute(attr, t.id);
      btn.title = t.label;
      btn.innerHTML = `<span class="craft-tex-swatch"></span><span class="craft-tex-name">${t.label}</span>`;
      container.appendChild(btn);
    });
  };
  buildTexTiles(els.craftPaperSeg, CRAFT_PAPER_TEXTURES, "data-craft-paper");
  buildTexTiles($("craft-backdrop-tex-seg"), CRAFT_BACKDROP_TEXTURES, "data-page-backdrop-tex");

  if (els.craftCoverGrid) {
    els.craftCoverGrid.innerHTML = "";
    CRAFT_COVERS.forEach((c) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "craft-cover-chip";
      btn.dataset.craftCover = c.id;
      btn.title = c.label;
      btn.setAttribute("aria-label", c.label);
      if (c.css) {
        btn.style.setProperty("--cover-swatch", c.css);
      } else {
        btn.innerHTML = icon("x", 12);
      }
      els.craftCoverGrid.appendChild(btn);
    });
  }

}

// Paints every preview in the Style panel with what the page will really show
// in the current theme: paper tiles, preset thumbnails, texture tiles, inks.
function paintCraftStylePreviews() {
  const st = state.ink?.style || {};
  const tTone = themeTone();
  const effectiveSurface = st.surface || state.config?.default_paper_color || "";
  const pageBg = resolveCraftSurfaceColor(effectiveSurface);
  const pageTone = pageBg ? toneOfHex(pageBg) : tTone;
  const pageBgCss = pageBg || "var(--bg-card)";

  document.querySelectorAll("[data-craft-surface]").forEach((btn) => {
    const c = resolveCraftSurfaceColor(btn.getAttribute("data-craft-surface"));
    btn.style.setProperty("--tile", c || "var(--bg-card)");
  });
  document.querySelectorAll("[data-page-backdrop-color]").forEach((btn) => {
    const c = resolveCraftBackdropColor(btn.getAttribute("data-page-backdrop-color"));
    btn.style.setProperty("--tile", c || "var(--bg-card)");
  });

  const paintTex = (btn, kind, bg, tone, intensity) => {
    const sw = btn.querySelector(".craft-tex-swatch");
    if (!sw) return;
    sw.style.setProperty("--tex-bg", bg);
    const tex = buildPaperTexture(kind, intensity, tone, { thumb: true });
    if (tex) {
      sw.style.setProperty("--tex-img", tex.img);
      sw.style.setProperty("--tex-size", tex.size);
      sw.style.setProperty("--tex-blend", tex.blend || "normal");
      sw.style.setProperty("--tex-filter", tex.filter || "none");
      sw.style.setProperty("--tex-opacity", tex.opacity ?? "1");
    } else {
      sw.style.removeProperty("--tex-img");
      sw.style.removeProperty("--tex-size");
      sw.style.removeProperty("--tex-blend");
      sw.style.removeProperty("--tex-filter");
      sw.style.removeProperty("--tex-opacity");
    }
  };
  const previewIntensity = Math.max(12, Number(st.paperIntensity ?? 34));
  document.querySelectorAll("[data-craft-paper]").forEach((btn) => {
    paintTex(btn, btn.getAttribute("data-craft-paper"), pageBgCss, pageTone, previewIntensity);
  });
  const bdHex = resolveCraftBackdropColor(st.backdropColor || state.config?.default_backdrop_color || "");
  document.querySelectorAll("[data-page-backdrop-tex]").forEach((btn) => {
    paintTex(btn, btn.getAttribute("data-page-backdrop-tex"), bdHex || "var(--bg-stage, var(--bg-subcard))", bdHex ? toneOfHex(bdHex) : tTone, 60);
  });

  document.querySelectorAll(".craft-preset-card[data-craft-preset]").forEach((card) => {
    const p = CRAFT_PAGE_PRESETS.find((x) => x.id === card.getAttribute("data-craft-preset"));
    const thumb = card.querySelector(".craft-preset-thumb");
    if (!p || !thumb) return;
    const bg = resolveCraftSurfaceColor(p.style.surface || "");
    const tone = bg ? toneOfHex(bg) : tTone;
    thumb.style.backgroundColor = bg || "var(--bg-card)";
    thumb.style.color = p.style.textColor ? adaptInkForTone(p.style.textColor, tone) : bg ? (tone === "dark" ? "#ECECEE" : "#1D1D1F") : "var(--text-primary)";
    const tex = buildPaperTexture(p.paper, Math.max(40, p.style.paperIntensity || 0), tone, { thumb: true });
    thumb.style.backgroundImage = tex ? tex.img : "";
    thumb.style.backgroundSize = tex ? tex.size : "";
    thumb.style.backgroundBlendMode = tex ? tex.blend || "normal" : "";
  });

  document.querySelectorAll("[data-page-text-color]").forEach((btn) => {
    const hex = btn.getAttribute("data-page-text-color");
    if (hex) btn.style.setProperty("--dot", adaptInkForTone(hex, pageTone));
  });
}

function syncCraftStyleInspectorUI() {
  const st = state.ink?.style || {};
  const paper = state.ink?.paper || "none";
  const isStyleOpen = Boolean(state.config?.show_outline_panel && state.inspectorTab === "style");

  if (els.btnPageStyle) {
    els.btnPageStyle.setAttribute("aria-pressed", String(isStyleOpen));
  }
  if (els.tabInspectorOutline && els.tabInspectorStyle) {
    els.tabInspectorOutline.classList.toggle("is-active", state.inspectorTab === "outline");
    els.tabInspectorOutline.setAttribute("aria-selected", String(state.inspectorTab === "outline"));
    if (els.tabInspectorCalendar) {
      els.tabInspectorCalendar.classList.toggle("is-active", state.inspectorTab === "calendar");
      els.tabInspectorCalendar.setAttribute("aria-selected", String(state.inspectorTab === "calendar"));
    }
    if (els.tabInspectorFiles) {
      els.tabInspectorFiles.classList.toggle("is-active", state.inspectorTab === "files");
      els.tabInspectorFiles.setAttribute("aria-selected", String(state.inspectorTab === "files"));
    }
    els.tabInspectorStyle.classList.toggle("is-active", state.inspectorTab === "style");
    els.tabInspectorStyle.setAttribute("aria-selected", String(state.inspectorTab === "style"));
  }
  if (els.inspectorPaneOutline && els.inspectorPaneStyle) {
    els.inspectorPaneOutline.hidden = state.inspectorTab !== "outline";
    if (els.inspectorPaneCalendar) els.inspectorPaneCalendar.hidden = state.inspectorTab !== "calendar";
    if (els.inspectorPaneFiles) els.inspectorPaneFiles.hidden = state.inspectorTab !== "files";
    els.inspectorPaneStyle.hidden = state.inspectorTab !== "style";
  }

  const activePreset = st.preset || (Object.keys(st).length === 0 && paper === "none" ? "default" : "");
  document.querySelectorAll("[data-craft-preset]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-craft-preset") === activePreset);
  });

  const activeFont = st.font || "sans";
  document.querySelectorAll("[data-page-font]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-page-font") === activeFont);
  });

  const activeCover = st.cover || "";
  document.querySelectorAll("[data-craft-cover]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-craft-cover") === activeCover);
  });

  const syncCustomTile = (inputId, value, presetIds) => {
    const input = $(inputId);
    const tile = input?.closest(".craft-tile");
    if (!tile) return;
    const isCustom = /^#[0-9a-fA-F]{6}$/.test(value) && !presetIds.includes(value);
    tile.classList.toggle("is-active", isCustom);
    tile.classList.toggle("has-value", isCustom);
    if (isCustom) {
      tile.style.setProperty("--tile", value);
      if (document.activeElement !== input) input.value = value.toLowerCase();
    } else {
      tile.style.removeProperty("--tile");
    }
  };

  const activeSurface = st.surface || "";
  document.querySelectorAll("[data-craft-surface]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-craft-surface") === activeSurface);
  });
  syncCustomTile("craft-surface-custom-color", activeSurface, CRAFT_SURFACES.map((s) => s.id));

  const activeTextColor = st.textColor || "";
  document.querySelectorAll("[data-page-text-color]").forEach((btn) => {
    btn.classList.toggle("is-active", (btn.getAttribute("data-page-text-color") || "").toUpperCase() === activeTextColor.toUpperCase());
  });
  const customTextWrap = els.pageTextCustomColor?.closest(".craft-color-dot");
  if (customTextWrap) {
    const isCustom = Boolean(activeTextColor) && !document.querySelector(`[data-page-text-color="${CSS.escape(activeTextColor)}"]`);
    customTextWrap.classList.toggle("is-active", isCustom);
  }

  document.querySelectorAll("[data-craft-paper]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-craft-paper") === paper);
  });

  const activeWidth = st.width === "wide" ? "full" : st.width || "balanced";
  document.querySelectorAll("[data-page-width]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-page-width") === activeWidth);
  });

  const activeBackdropColor = st.backdropColor || "";
  document.querySelectorAll("[data-page-backdrop-color]").forEach((btn) => {
    btn.classList.toggle("is-active", (btn.getAttribute("data-page-backdrop-color") || "") === activeBackdropColor);
  });
  syncCustomTile("craft-backdrop-custom-color", activeBackdropColor, CRAFT_BACKDROPS.map((b) => b.id));
  const activeBackdropTex = st.backdropTexture || "none";
  document.querySelectorAll("[data-page-backdrop-tex]").forEach((btn) => {
    btn.classList.toggle("is-active", (btn.getAttribute("data-page-backdrop-tex") || "none") === activeBackdropTex);
  });

  const activeScale = st.scale || "md";
  document.querySelectorAll("[data-page-scale]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-page-scale") === activeScale);
  });

  const activeSpacing = st.lineSpacing || "normal";
  document.querySelectorAll("[data-page-spacing]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-page-spacing") === activeSpacing);
  });

  const activePaperIntensity = Math.max(0, Math.min(100, Number(st.paperIntensity ?? 34)));
  const intensityInput = $("craft-paper-intensity");
  const intensityLabel = $("val-craft-paper-intensity");
  if (intensityInput && document.activeElement !== intensityInput) intensityInput.value = String(activePaperIntensity);
  if (intensityLabel) intensityLabel.textContent = `${activePaperIntensity}%`;
  const effectivePaper = paper !== "none" ? paper : state.config?.default_paper_texture || "none";
  const intensityRow = $("craft-paper-intensity-row");
  if (intensityRow) intensityRow.hidden = !effectivePaper || effectivePaper === "none";

  paintCraftStylePreviews();
}

function updatePageStyle(patch) {
  if (!canEditActiveNote()) return;
  if (!state.ink) state.ink = createEmptyInk();
  const nextStyle = { ...(state.ink.style || {}) };
  Object.entries(patch).forEach(([k, v]) => {
    if (v === "" || v === null || v === undefined) delete nextStyle[k];
    else nextStyle[k] = v;
  });
  if (!("preset" in patch)) delete nextStyle.preset;
  state.ink.style = sanitizePageStyle(nextStyle);
  applyPageStyleToDOM();
  syncCraftStyleInspectorUI();
  requestAnimationFrame(() => resizeAndRenderInkCanvas());
  scheduleSave();
}

function applyCraftPreset(presetId) {
  if (!canEditActiveNote()) return;
  const p = CRAFT_PAGE_PRESETS.find((x) => x.id === presetId);
  if (!p) return;
  if (!state.ink) state.ink = createEmptyInk();
  state.ink.paper = p.paper || "none";
  state.ink.style = p.id === "default" ? {} : sanitizePageStyle(p.style);
  applyPageStyleToDOM();
  syncCraftStyleInspectorUI();
  syncDrawModeUI();
  requestAnimationFrame(() => resizeAndRenderInkCanvas());
  scheduleSave();
}

function resetPageStyle() {
  if (!canEditActiveNote()) return;
  if (!state.ink) state.ink = createEmptyInk();
  state.ink.style = {};
  state.ink.paper = "none";
  applyPageStyleToDOM();
  syncCraftStyleInspectorUI();
  syncDrawModeUI();
  requestAnimationFrame(() => resizeAndRenderInkCanvas());
  scheduleSave();
  showToast("Estilo da página restaurado.");
}

const SIDEBAR_ICON_GROUPS = [
  {
    title: "Barra esquerda",
    items: [
      { id: "new-note", label: "Nova nota", icon: "square-pen" },
      { id: "calendar-today", label: "Nota de hoje", icon: "calendar" },
      { id: "sidebar-search", label: "Buscar notas", icon: "search" },
      { id: "nav-back", label: "Voltar", icon: "chevron-left" },
      { id: "nav-forward", label: "Avançar", icon: "chevron-right" },
      { id: "hub", label: "Hub inicial", icon: "home" },
      { id: "nav-layout", label: "Abas no topo", icon: "layout-panel-top" },
      { id: "always-on-top", label: "Sempre no topo", icon: "pin" },
    ],
  },
  {
    title: "Barra direita",
    items: [
      { id: "tab-outline", label: "Seções", icon: "list" },
      { id: "tab-calendar", label: "Agenda", icon: "calendar" },
      { id: "tab-files", label: "Arquivos", icon: "folder" },
      { id: "tab-style", label: "Estilo", icon: "paintbrush" },
    ],
  },
];

// Buttons without a data-sidebar-icon attribute in the markup
const SIDEBAR_ICON_BUTTONS = {
  "new-note": ["btn-new-note"],
  "calendar-today": ["btn-calendar-today"],
  "sidebar-search": ["btn-sidebar-search"],
  "nav-back": ["btn-nav-back"],
  "nav-forward": ["btn-nav-forward"],
  hub: ["btn-sidebar-home", "btn-top-home"],
  "nav-layout": ["btn-nav-layout", "btn-top-nav-layout"],
  "always-on-top": ["btn-always-on-top", "btn-top-always-on-top"],
};

function getHiddenSidebarIcons() {
  return new Set(state.config?.hidden_sidebar_icons || []);
}

function applySidebarIconPrefs() {
  const hidden = getHiddenSidebarIcons();
  for (const { items } of SIDEBAR_ICON_GROUPS) {
    for (const { id } of items) {
      const buttons = [
        ...(SIDEBAR_ICON_BUTTONS[id] || []).map($),
        ...document.querySelectorAll(`[data-sidebar-icon="${id}"]`),
      ];
      buttons.forEach((btn) => btn?.classList.toggle("is-user-hidden", hidden.has(id)));
    }
  }
  const activeTab = `tab-${state.inspectorTab}`;
  if (hidden.has(activeTab)) {
    const next = SIDEBAR_ICON_GROUPS[1].items.find((item) => !hidden.has(item.id));
    if (next) setInspectorTab(next.id.slice(4));
  }
}

function openSidebarIconsModal() {
  const hidden = getHiddenSidebarIcons();
  openModal({
    title: "Ícones das barras laterais",
    bodyHtml: `<p class="field-hint">As mudanças são aplicadas na hora.</p>` + SIDEBAR_ICON_GROUPS.map(
      (group) => `
        <div class="sidebar-icon-group">
          <span class="field-label">${group.title}</span>
          ${group.items
            .map(
              (item) => `
                <label class="sidebar-icon-option">
                  ${icon(item.icon, 15)}
                  <span>${item.label}</span>
                  <input type="checkbox" data-sidebar-icon-toggle="${item.id}"${hidden.has(item.id) ? "" : " checked"}>
                </label>`
            )
            .join("")}
        </div>`
    ).join(""),
    confirmLabel: "Concluir",
    onOpen: () => {
      document.querySelectorAll("[data-sidebar-icon-toggle]").forEach((box) => {
        box.addEventListener("change", async () => {
          const next = getHiddenSidebarIcons();
          const id = box.dataset.sidebarIconToggle;
          if (box.checked) next.delete(id);
          else next.add(id);
          if (SIDEBAR_ICON_GROUPS[1].items.every((item) => next.has(item.id))) {
            box.checked = true;
            showToast("Mantenha pelo menos uma seção na barra direita.");
            return;
          }
          state.config.hidden_sidebar_icons = [...next];
          applySidebarIconPrefs();
          await patchConfig({ hidden_sidebar_icons: [...next] });
        });
      });
    },
    onConfirm: () => true,
  });
}

function bindSidebarIconCustomization() {
  $("btn-cfg-sidebar-icons")?.addEventListener("click", openSidebarIconsModal);
  [
    "#leading-dock",
    ".sidebar-head-card",
    ".sidebar-footer-actions",
    "#inspector-top-tabs",
    "#topbar-utility-cluster",
  ].forEach((selector) => {
    document.querySelector(selector)?.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openSidebarIconsModal();
    });
  });
}

async function openTodayInAgenda() {
  state.inspectorTab = "calendar";
  state.calendarScope = "month";
  if (!state.config?.show_outline_panel) await patchConfig({ show_outline_panel: true });
  await openOrCreateCalendarNoteForDate(getTodayDateKey());
  setInspectorTab("calendar");
}

function setInspectorTab(tab) {
  const allowed = ["outline", "calendar", "files", "style"];
  state.inspectorTab = allowed.includes(tab) ? tab : "outline";
  syncOutlinePanelVisibility();
  syncCraftStyleInspectorUI();
  if (state.inspectorTab === "calendar") renderRightCalendar();
  if (state.inspectorTab === "files") renderRightFileTree();
}

function openPageStyleInspector(toggleIfOpen = true) {
  if (!canEditActiveNote()) return;
  const panelOpen = Boolean(state.config?.show_outline_panel);
  if (toggleIfOpen && panelOpen && state.inspectorTab === "style") {
    patchConfig({ show_outline_panel: false });
    return;
  }
  state.inspectorTab = "style";
  if (!panelOpen) {
    patchConfig({ show_outline_panel: true });
  }
  syncCraftStyleInspectorUI();
}

function ensurePopoverPortaled(popoverEl) {
  if (!popoverEl) return;
  if (popoverEl.parentElement !== document.body) {
    document.body.appendChild(popoverEl);
  }
  popoverEl.classList.add("folio-floating-popover");
}

function positionFloatingPopover(popoverEl, anchorEl) {
  if (!popoverEl || !anchorEl) return;
  ensurePopoverPortaled(popoverEl);
  const layout = state.config?.toolbar_layout || "figma";
  const rect = anchorEl.getBoundingClientRect();
  const vw = window.innerWidth || document.documentElement.clientWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const margin = 10;

  // Measure popover while visible
  const popRect = popoverEl.getBoundingClientRect();
  const pw = popRect.width || 220;
  const ph = popRect.height || 180;

  let left = rect.left + rect.width / 2 - pw / 2;
  let top = rect.bottom + 8;

  if (layout === "photoshop") {
    left = rect.right + 10;
    top = rect.top + rect.height / 2 - ph / 2;
    if (left + pw > vw - margin) {
      left = rect.left - pw - 10;
    }
  } else if (layout === "figma") {
    top = rect.top - ph - 8;
    if (top < margin) {
      top = rect.bottom + 8;
    }
  } else {
    top = rect.bottom + 8;
    if (top + ph > vh - margin && rect.top - ph - 8 >= margin) {
      top = rect.top - ph - 8;
    }
  }

  left = Math.max(margin, Math.min(vw - pw - margin, left));
  top = Math.max(margin, Math.min(vh - ph - margin, top));

  popoverEl.style.left = `${Math.round(left)}px`;
  popoverEl.style.top = `${Math.round(top)}px`;
  popoverEl.style.right = "auto";
  popoverEl.style.bottom = "auto";
  popoverEl.style.transform = "none";
}

function closeTextColorPopover() {
  const grp = els.formatBar?.querySelector('.qa-subbar-group[data-subbar="text-color"]');
  if (grp && grp.getAttribute("data-open") === "true") {
    closeAllQaSubbars();
  }
}

function closeQaLayoutMenu() {
  if (!els.qaLayoutMenu) return;
  els.qaLayoutMenu.hidden = true;
  els.btnQaLayout?.setAttribute("aria-expanded", "false");
}

function captureRichSelectionIfInside() {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !els.richEditor) return;
  const range = sel.getRangeAt(0);
  if (els.richEditor.contains(range.commonAncestorContainer)) {
    state.savedRichRange = range.cloneRange();
  }
}

function restoreRichSelection() {
  if (!state.savedRichRange || !els.richEditor) return null;
  const sel = window.getSelection();
  if (!sel) return null;
  els.richEditor.focus();
  sel.removeAllRanges();
  sel.addRange(state.savedRichRange);
  return sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
}

function applyInlineTextColor(colorHex) {
  if (!canEditActiveNote()) return;
  const hex = cssColorToHex(colorHex);
  state.activeInlineTextColor = hex;
  if (els.textColorBar) {
    els.textColorBar.style.backgroundColor = hex || "var(--text-primary)";
  }

  // Mode 1: Rich WYSIWYG Editor
  if (state.editorMode === "rich" && els.richEditor) {
    const range = restoreRichSelection();
    const sel = window.getSelection();
    if (!range || !sel || range.collapsed) {
      // No text selected: apply to current word if inside a text node, or set typing foreColor
      if (range && sel && range.startContainer?.nodeType === Node.TEXT_NODE) {
        const txt = range.startContainer.nodeValue || "";
        const pos = range.startOffset;
        let wStart = pos;
        let wEnd = pos;
        while (wStart > 0 && !/\s/.test(txt[wStart - 1])) wStart--;
        while (wEnd < txt.length && !/\s/.test(txt[wEnd])) wEnd++;
        if (wEnd > wStart) {
          range.setStart(range.startContainer, wStart);
          range.setEnd(range.startContainer, wEnd);
          sel.removeAllRanges();
          sel.addRange(range);
          state.savedRichRange = range.cloneRange();
        }
      }
    }
    const activeRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    if (!activeRange || activeRange.collapsed) {
      if (hex) {
        document.execCommand("styleWithCSS", false, true);
        document.execCommand("foreColor", false, hex);
        showToast("Cor aplicada para o próximo texto digitado.");
      } else {
        document.execCommand("removeFormat", false, null);
        showToast("Cor padrão restaurada.");
      }
      return;
    }
    if (!hex) {
      document.execCommand("removeFormat", false, null);
      // Also unwrap any explicit .folio-text-color ancestor if selection is inside it
      const ancestor = activeRange.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? activeRange.commonAncestorContainer.closest(".folio-text-color")
        : activeRange.commonAncestorContainer.parentElement?.closest(".folio-text-color");
      if (ancestor && els.richEditor.contains(ancestor)) {
        const frag = document.createDocumentFragment();
        while (ancestor.firstChild) frag.appendChild(ancestor.firstChild);
        ancestor.replaceWith(frag);
      }
    } else {
      const span = document.createElement("span");
      span.className = "folio-text-color";
      span.setAttribute("data-text-color", hex);
      span.style.color = hex;
      try {
        span.appendChild(activeRange.extractContents());
        activeRange.insertNode(span);
        const newRange = document.createRange();
        newRange.selectNodeContents(span);
        sel.removeAllRanges();
        sel.addRange(newRange);
        state.savedRichRange = newRange.cloneRange();
      } catch {
        document.execCommand("styleWithCSS", false, true);
        document.execCommand("foreColor", false, hex);
      }
    }
    const md = serializeRichEditorToMarkdown();
    els.editorBody.value = md;
    state.activeNote.content = combineMarkdownWithInk(md, state.ink);
    pushHistory(md);
    updateWordMetrics(md);
    scheduleSave();
    return;
  }

  // Mode 2 & 3: Live or Raw Markdown
  const inp =
    state.editorMode === "live"
      ? els.liveEditor?.querySelector(".live-line-input")
      : els.editorBody;
  if (!inp) return;
  const start = inp.selectionStart ?? 0;
  const end = inp.selectionEnd ?? 0;
  if (end <= start) {
    showToast("Selecione um trecho de texto para aplicar a cor.");
    return;
  }
  const selected = inp.value.slice(start, end);
  const cleaned = selected.replace(/<\/?span[^>]*>/gi, "");
  const replacement = hex ? `<span style="color:${hex}">${cleaned}</span>` : cleaned;
  inp.setRangeText(replacement, start, end, "select");
  inp.dispatchEvent(new Event("input", { bubbles: true }));
}

function applyInlineHighlight(hlColor) {
  if (!canEditActiveNote()) return;
  const safeHl = sanitizeInlineHighlight(hlColor);

  if (state.editorMode === "rich" && els.richEditor) {
    const range = restoreRichSelection();
    const sel = window.getSelection();
    if (!range || !sel || range.collapsed) {
      showToast("Selecione um trecho de texto para destacar.");
      return;
    }
    if (!safeHl) {
      const ancestor = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer.closest("mark, .folio-text-hl")
        : range.commonAncestorContainer.parentElement?.closest("mark, .folio-text-hl");
      if (ancestor && els.richEditor.contains(ancestor)) {
        const frag = document.createDocumentFragment();
        while (ancestor.firstChild) frag.appendChild(ancestor.firstChild);
        ancestor.replaceWith(frag);
      } else {
        document.execCommand("hiliteColor", false, "transparent");
      }
    } else {
      const mark = document.createElement("mark");
      mark.className = "folio-text-hl";
      mark.setAttribute("data-text-hl", safeHl);
      mark.style.backgroundColor = safeHl;
      try {
        mark.appendChild(range.extractContents());
        range.insertNode(mark);
        const newRange = document.createRange();
        newRange.selectNodeContents(mark);
        sel.removeAllRanges();
        sel.addRange(newRange);
        state.savedRichRange = newRange.cloneRange();
      } catch {
        document.execCommand("hiliteColor", false, safeHl);
      }
    }
    const md = serializeRichEditorToMarkdown();
    els.editorBody.value = md;
    state.activeNote.content = combineMarkdownWithInk(md, state.ink);
    pushHistory(md);
    updateWordMetrics(md);
    scheduleSave();
    return;
  }

  const inp =
    state.editorMode === "live"
      ? els.liveEditor?.querySelector(".live-line-input")
      : els.editorBody;
  if (!inp) return;
  const start = inp.selectionStart ?? 0;
  const end = inp.selectionEnd ?? 0;
  if (end <= start) {
    showToast("Selecione um trecho de texto para destacar.");
    return;
  }
  const selected = inp.value.slice(start, end);
  const cleaned = selected.replace(/<\/?mark[^>]*>/gi, "");
  const replacement = safeHl ? `<mark style="background-color:${safeHl}">${cleaned}</mark>` : cleaned;
  inp.setRangeText(replacement, start, end, "select");
  inp.dispatchEvent(new Event("input", { bubbles: true }));
}

function bindCraftStyleAndTextColorEvents() {
  renderCraftStyleInspector();

  // Keep saved selection fresh when user selects text in rich editor
  document.addEventListener("selectionchange", () => {
    if (state.editorMode === "rich" && !state.drawMode) {
      captureRichSelectionIfInside();
    }
  });

  // Top bar Page Style button (Craft Inspector toggle)
  els.btnPageStyle?.addEventListener("click", () => openPageStyleInspector(true));
  els.btnCoverStyle?.addEventListener("click", () => openPageStyleInspector(false));
  els.btnCoverRemove?.addEventListener("click", () => updatePageStyle({ cover: "" }));

  // Inspector tabs (Seções | Estilo)
  els.tabInspectorOutline?.addEventListener("click", () => setInspectorTab("outline"));
  els.tabInspectorCalendar?.addEventListener("click", () => setInspectorTab("calendar"));
  els.tabInspectorFiles?.addEventListener("click", () => setInspectorTab("files"));
  els.tabInspectorStyle?.addEventListener("click", () => setInspectorTab("style"));

  // Craft Preset cards
  els.craftPresetGrid?.addEventListener("click", (e) => {
    const card = e.target.closest("[data-craft-preset]");
    if (!card) return;
    applyCraftPreset(card.getAttribute("data-craft-preset"));
  });

  // Craft Typography Aa cards
  els.craftFontGrid?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page-font]");
    if (!btn) return;
    updatePageStyle({ font: btn.getAttribute("data-page-font") });
  });

  // Craft Cover thumbnails
  els.craftCoverGrid?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-craft-cover]");
    if (!btn) return;
    updatePageStyle({ cover: btn.getAttribute("data-craft-cover") });
  });

  // Craft Surface swatches
  els.craftSurfaceSwatches?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-craft-surface]");
    if (!btn) return;
    updatePageStyle({ surface: btn.getAttribute("data-craft-surface") });
  });

  // Craft Paper Guide segmented control (synced with Drawing tab)
  els.craftPaperSeg?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-craft-paper]");
    if (!btn || !canEditActiveNote()) return;
    state.ink.paper = btn.getAttribute("data-craft-paper") || "none";
    applyPageStyleToDOM();
    syncCraftStyleInspectorUI();
    syncDrawModeUI();
    requestAnimationFrame(() => resizeAndRenderInkCanvas());
    scheduleSave();
  });

  // Page Base Text Color swatches & custom picker
  els.craftPageTextColors?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page-text-color]");
    if (!btn) return;
    updatePageStyle({ textColor: btn.getAttribute("data-page-text-color") || "" });
  });
  els.pageTextCustomColor?.addEventListener("input", (e) => {
    updatePageStyle({ textColor: e.target.value || "" });
  });

  // Layout controls: Width, Title Alignment, Scale
  els.craftWidthSeg?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page-width]");
    if (!btn) return;
    updatePageStyle({ width: btn.getAttribute("data-page-width") });
  });
  // Custom paper colour (tile with a hidden colour input)
  els.craftSurfaceSwatches?.addEventListener("input", (e) => {
    if (e.target.matches?.('input[type="color"]')) updatePageStyle({ surface: e.target.value.toUpperCase() });
  });

  // Side margins: colour tiles, custom colour and texture tiles
  const backdropSwatches = $("craft-backdrop-swatches");
  backdropSwatches?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page-backdrop-color]");
    if (!btn) return;
    updatePageStyle({ backdropColor: btn.getAttribute("data-page-backdrop-color") || "" });
  });
  backdropSwatches?.addEventListener("input", (e) => {
    if (e.target.matches?.('input[type="color"]')) updatePageStyle({ backdropColor: e.target.value.toUpperCase() });
  });
  $("craft-backdrop-tex-seg")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page-backdrop-tex]");
    if (!btn) return;
    updatePageStyle({ backdropTexture: btn.getAttribute("data-page-backdrop-tex") || "none" });
  });
  els.craftScaleSeg?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page-scale]");
    if (!btn) return;
    updatePageStyle({ scale: btn.getAttribute("data-page-scale") });
  });

  els.btnResetPageStyle?.addEventListener("click", resetPageStyle);

  // Inline Text Color uses the unified .qa-subbar-group / .qa-sub-tray flyout (no separate portaled popover)
  ensurePopoverPortaled(els.qaLayoutMenu);

  els.btnTextColor?.addEventListener("mousedown", (e) => {
    e.preventDefault();
    captureRichSelectionIfInside();
  });
  els.textColorPopover?.addEventListener("mousedown", (e) => {
    if (e.target.tagName !== "INPUT") e.preventDefault();
  });
  els.textColorPopover?.addEventListener("click", (e) => {
    const colorBtn = e.target.closest("[data-inline-color]");
    if (colorBtn) {
      applyInlineTextColor(colorBtn.getAttribute("data-inline-color") || "");
      closeTextColorPopover();
      return;
    }
    const hlBtn = e.target.closest("[data-inline-hl]");
    if (hlBtn) {
      applyInlineHighlight(hlBtn.getAttribute("data-inline-hl") || "");
      closeTextColorPopover();
    }
  });

  const handleInlineColorContainer = (container) => {
    if (!container) return;
    container.addEventListener("mousedown", (e) => {
      if (e.target.tagName !== "INPUT") e.preventDefault();
    });
    container.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-inline-color]");
      if (!btn) return;
      applyInlineTextColor(btn.getAttribute("data-inline-color") || "");
      closeTextColorPopover();
    });
  };
  handleInlineColorContainer(els.craftInlineTextColors);

  els.inlineTextCustomColor?.addEventListener("input", (e) => {
    applyInlineTextColor(e.target.value || "");
  });
  els.craftInlineCustomColor?.addEventListener("input", (e) => {
    applyInlineTextColor(e.target.value || "");
  });
}

async function exportActiveNoteAsPdf() {
  if (!state.activeNote) return;
  if (state.activeNote.locked && !state.activeNote.unlocked) {
    showToast("Desbloqueie a nota antes de exportar como PDF.");
    return;
  }
  await flushSave();
  // Ensure rendered view is visible for printing if user is in raw Markdown mode
  const prevMode = state.editorMode;
  const prevPreview = state.mdPreview;
  if (prevMode === "markdown" && !prevPreview) {
    state.mdPreview = true;
    renderActiveView();
  }
  showToast("Escolha 'Salvar como PDF' ou 'Microsoft Print to PDF' na janela de impressão.");
  setTimeout(() => {
    window.print();
    if (prevMode === "markdown" && !prevPreview) {
      state.mdPreview = false;
      renderActiveView();
    }
  }, 160);
}

function applyBlockTextAlignment(align) {
  if (!canEditActiveNote()) return;
  const normalized = ["left", "center", "right", "justify"].includes(align) ? align : "left";

  // Mode 1: Rich WYSIWYG Editor
  if (state.editorMode === "rich" && els.richEditor) {
    const range = restoreRichSelection();
    const sel = window.getSelection();
    const targets = new Set();

    const findTopBlock = (node) => {
      if (!node || !els.richEditor.contains(node)) return null;
      let cur = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      if (cur === els.richEditor) return null;
      while (cur && cur.parentElement && cur.parentElement !== els.richEditor) {
        cur = cur.parentElement;
      }
      return cur && cur.parentElement === els.richEditor ? cur : null;
    };

    if (range) {
      const startBlock = findTopBlock(range.startContainer);
      const endBlock = findTopBlock(range.endContainer);
      if (startBlock && endBlock) {
        let cur = startBlock;
        while (cur) {
          if (!cur.classList?.contains("folio-media-block")) targets.add(cur);
          if (cur === endBlock) break;
          cur = cur.nextElementSibling;
        }
      } else if (startBlock && !startBlock.classList?.contains("folio-media-block")) {
        targets.add(startBlock);
      }
    }

    // If editor is empty or caret not inside a block, wrap or align first block
    if (targets.size === 0 && els.richEditor.firstElementChild) {
      const first = els.richEditor.firstElementChild;
      if (!first.classList?.contains("folio-media-block")) targets.add(first);
    }

    if (targets.size === 0) {
      updatePageStyle({ align: normalized });
      return;
    }

    targets.forEach((el) => {
      if (normalized === "left") {
        el.removeAttribute("data-align");
        el.style.removeProperty("text-align");
      } else {
        el.setAttribute("data-align", normalized);
        el.style.textAlign = normalized;
      }
    });
    if (sel && range) {
      state.savedRichRange = range.cloneRange();
    }
    syncRichEditorToNote();
    return;
  }

  // Mode 2 & 3: Live or Raw Markdown
  const inp =
    state.editorMode === "live"
      ? els.liveEditor?.querySelector(".live-line-input") || els.editorBody
      : els.editorBody;
  if (!inp) return;
  const val = inp.value || "";
  const selStart = inp.selectionStart ?? 0;
  const selEnd = inp.selectionEnd ?? selStart;
  const lineStart = val.lastIndexOf("\n", Math.max(0, selStart - 1)) + 1;
  const nextNl = val.indexOf("\n", selEnd);
  const lineEnd = nextNl === -1 ? val.length : nextNl;
  const blockText = val.slice(lineStart, lineEnd);
  const alignedLines = blockText.split("\n").map((ln) => {
    const clean = ln.replace(/^<(?:p|div)\s+align="(?:left|center|right|justify)">([\s\S]*?)<\/(?:p|div)>$/i, "$1");
    if (!clean.trim() || normalized === "left") return clean;
    return `<p align="${normalized}">${clean}</p>`;
  });
  inp.setRangeText(alignedLines.join("\n"), lineStart, lineEnd, "select");
  inp.dispatchEvent(new Event("input", { bubbles: true }));
}

function applyFormat(kind) {
  if (kind === "find") { openFindBar(); return; }
  if (kind === "undo") { applyHistoryStep(-1); return; }
  if (kind === "redo") { applyHistoryStep(1); return; }
  if (kind === "table") { openInsertTableModal(); return; }
  if (kind === "drawing") { toggleDrawMode(); return; }
  if (kind === "image") { pickAndAttachMedia("image"); return; }
  if (kind === "video") { pickAndAttachMedia("video"); return; }
  if (kind === "attachment") { pickAndAttachMedia("pdf"); return; }
  if (kind === "audio") { pickAndAttachMedia("audio"); return; }
  if (kind === "align-left") { applyBlockTextAlignment("left"); return; }
  if (kind === "align-center") { applyBlockTextAlignment("center"); return; }
  if (kind === "align-right") { applyBlockTextAlignment("right"); return; }
  if (kind === "align-justify") { applyBlockTextAlignment("justify"); return; }
  if (!canEditActiveNote()) return;

  // 1. Normal Mode (Word-like Rich WYSIWYG without visible Markdown symbols)
  if (state.editorMode === "rich" && els.richEditor) {
    els.richEditor.focus();
    switch (kind) {
      case "bold":
        document.execCommand("bold");
        break;
      case "italic":
        document.execCommand("italic");
        break;
      case "underline":
        document.execCommand("underline");
        break;
      case "strike":
        document.execCommand("strikeThrough");
        break;
      case "h1":
        document.execCommand("formatBlock", false, "H1");
        break;
      case "h2":
        document.execCommand("formatBlock", false, "H2");
        break;
      case "list":
        document.execCommand("insertUnorderedList");
        break;
      case "ol":
        document.execCommand("insertOrderedList");
        break;
      case "quote":
        document.execCommand("formatBlock", false, "BLOCKQUOTE");
        break;
      case "hr":
        document.execCommand("insertHorizontalRule");
        break;
      case "checklist": {
        const ul = document.createElement("ul");
        ul.className = "rich-checklist";
        const li = document.createElement("li");
        li.className = "task-item";
        li.dataset.checked = "false";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.contentEditable = "false";
        const span = document.createElement("span");
        span.className = "task-text";
        const selText = window.getSelection()?.toString()?.trim() || "Nova tarefa";
        span.textContent = selText;
        li.append(cb, span);
        ul.appendChild(li);
        const sel = window.getSelection();
        if (sel && sel.rangeCount && els.richEditor.contains(sel.anchorNode)) {
          const r = sel.getRangeAt(0);
          r.deleteContents();
          r.insertNode(ul);
        } else {
          els.richEditor.appendChild(ul);
        }
        placeCaretAtEnd(span);
        break;
      }
      case "code": {
        const selText = window.getSelection()?.toString() || "código";
        document.execCommand("insertHTML", false, `<code>${escapeHtml(selText)}</code>&nbsp;`);
        break;
      }
      case "codeblock": {
        const selText = window.getSelection()?.toString() || "// código";
        document.execCommand("insertHTML", false, `${buildCodeBlockHtml(selText, "javascript", true)}<p><br></p>`);
        enhanceCodeBlocksIn(els.richEditor);
        break;
      }
      default:
        return;
    }
    syncRichEditorToNote();
    return;
  }

  // 2. Real-Time Mode (Obsidian Live Preview) & 3. Markdown (.md) Mode
  const ta =
    state.editorMode === "live"
      ? els.liveEditor?.querySelector(".live-line-input") || els.editorBody
      : els.editorBody;
  const start = ta.selectionStart ?? 0;
  const end = ta.selectionEnd ?? 0;
  const selected = ta.value.slice(start, end);
  let replacement = "";
  let selectInnerStart = null;
  let selectInnerEnd = null;

  switch (kind) {
    case "h1":
      replacement = `# ${selected || "Título"}`;
      if (!selected) { selectInnerStart = 2; selectInnerEnd = replacement.length; }
      break;
    case "h2":
      replacement = `## ${selected || "Subtítulo"}`;
      if (!selected) { selectInnerStart = 3; selectInnerEnd = replacement.length; }
      break;
    case "bold":
      replacement = `**${selected || "negrito"}**`;
      if (!selected) { selectInnerStart = 2; selectInnerEnd = replacement.length - 2; }
      break;
    case "italic":
      replacement = `*${selected || "itálico"}*`;
      if (!selected) { selectInnerStart = 1; selectInnerEnd = replacement.length - 1; }
      break;
    case "strike":
      replacement = `~~${selected || "tachado"}~~`;
      if (!selected) { selectInnerStart = 2; selectInnerEnd = replacement.length - 2; }
      break;
    case "underline":
      replacement = `<u>${selected || "sublinhado"}</u>`;
      if (!selected) { selectInnerStart = 3; selectInnerEnd = replacement.length - 4; }
      break;
    case "list":
      replacement = selected ? selected.split("\n").map((l) => `- ${l}`).join("\n") : "- ";
      break;
    case "ol":
      replacement = selected ? selected.split("\n").map((l, i) => `${i + 1}. ${l}`).join("\n") : "1. ";
      break;
    case "checklist":
      replacement = selected ? selected.split("\n").map((l) => `- [ ] ${l}`).join("\n") : "- [ ] ";
      break;
    case "quote":
      replacement = selected ? selected.split("\n").map((l) => `> ${l}`).join("\n") : "> ";
      break;
    case "code":
      replacement = `\`${selected || "código"}\``;
      if (!selected) { selectInnerStart = 1; selectInnerEnd = replacement.length - 1; }
      break;
    case "codeblock":
      replacement = `\n\`\`\`\n${selected || "código"}\n\`\`\`\n`;
      if (!selected) { selectInnerStart = 5; selectInnerEnd = 11; }
      break;
    case "hr":
      replacement = `\n---\n`;
      break;
    default:
      return;
  }

  ta.focus();
  ta.setRangeText(replacement, start, end, "end");
  if (selectInnerStart !== null) {
    ta.setSelectionRange(start + selectInnerStart, start + selectInnerEnd);
  }
  if (ta !== els.editorBody) {
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  state.activeNote.content = ta.value;
  pushHistory(ta.value);
  autoResizeTextarea();
  updateWordMetrics(ta.value);
  renderDocumentOutline();
  scheduleSave();
}

// ============================================================================
// Config Updates & Hotkey Recorder
// ============================================================================

async function patchConfig(patch) {
  try {
    const res = await invoke("update_config", patch);
    state.config = res.config;
    if (res.stats) state.stats = res.stats;
    applyConfigToDOM();
  } catch (err) {
    showToast(err.message);
  }
}

function setCollection(col) {
  state.collection = col;
  if (col === "trash") state.onlyFavorites = false;
  state.selectedIds.clear();
  state.selectMode = false;
  document.querySelectorAll(".collection-tab").forEach((btn) => {
    const active = btn.dataset.collection === col;
    btn.classList.toggle("is-active", active);
    if (active) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });
  renderFoldersStrip();
  renderNotesList();
  const filtered = getFilteredNotes();
  if (!state.activeNote || !filtered.some((n) => n.id === state.activeNote.id)) {
    if (filtered.length > 0) selectNote(filtered[0].id);
    else {
      state.activeNote = null;
      renderActiveView();
    }
  }
}

function toggleSettings(forceOpen = null, jumpSection = null) {
  const open = forceOpen !== null ? forceOpen : state.view !== "settings";
  if (!open) {
    exitSettingsToPreviousLocation();
    return;
  }
  if (state.view !== "settings") {
    state.preSettingsSnapshot = getCurrentNavSnapshot();
  }
  flushSave();
  state.view = "settings";
  if (jumpSection) {
    state.activeSettingsSection = jumpSection;
    state.settingsSearch = "";
    if (els.settingsSearchInput) els.settingsSearchInput.value = "";
  }
  closeMoreMenu();
  closeNoteContextMenu();
  renderActiveView();
  renderTopTabs();
  updateNavHistoryButtons();
  els.settingsScroll.scrollTop = 0;
  closePhoneDrawer();
}

function getHotkeyRecorderEls(target) {
  if (target === "new_note") {
    return {
      btn: els.btnRecordNewHotkey,
      keys: els.newHotkeyRecorderKeys,
      hint: els.newHotkeyRecorderHint,
      status: els.newHotkeyStatusMsg,
    };
  }
  return {
    btn: els.btnRecordHotkey,
    keys: els.hotkeyRecorderKeys,
    hint: els.hotkeyRecorderHint,
    status: els.hotkeyStatusMsg,
  };
}

function startHotkeyRecording(target = "main") {
  if (state.recordingTarget && state.recordingTarget !== target) {
    stopHotkeyRecording();
  }
  state.recordingTarget = target;
  const ui = getHotkeyRecorderEls(target);
  ui.btn.classList.add("is-recording");
  ui.keys.innerHTML = "";
  ui.hint.textContent = "Pressione a combinação…";
  ui.status.textContent =
    "Use ao menos um modificador (Ctrl, Alt, Shift ou Win) + uma tecla. Esc cancela.";
  ui.status.className = "hotkey-feedback";
}

function stopHotkeyRecording() {
  if (!state.recordingTarget) return;
  const ui = getHotkeyRecorderEls(state.recordingTarget);
  state.recordingTarget = null;
  ui.btn.classList.remove("is-recording");
  applyConfigToDOM();
}

function codeToHotkeyToken(e) {
  const code = e.code || "";
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  const map = {
    Space: "Space", Enter: "Enter", Tab: "Tab", Backspace: "Backspace",
    Insert: "Insert", Delete: "Delete", Home: "Home", End: "End",
    PageUp: "PageUp", PageDown: "PageDown",
    ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
    Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]",
    Semicolon: ";", Quote: "'", Backquote: "`", Comma: ",", Period: ".",
    Slash: "/", Backslash: "\\",
  };
  return map[code] || null;
}

async function handleHotkeyRecorderKeydown(e) {
  if (!state.recordingTarget) return false;
  e.preventDefault();
  e.stopPropagation();

  if (e.key === "Escape") { stopHotkeyRecording(); return true; }

  const target = state.recordingTarget;
  const ui = getHotkeyRecorderEls(target);

  const mods = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (e.metaKey) mods.push("Win");

  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) {
    renderKbdGroup(ui.keys, mods.join("+"));
    return true;
  }

  const mainKey = codeToHotkeyToken(e);
  if (!mainKey || mods.length === 0) {
    ui.status.textContent =
      "Inclua ao menos um modificador (Ctrl, Alt, Shift ou Win) junto com uma tecla válida.";
    ui.status.className = "hotkey-feedback is-error";
    return true;
  }

  const combo = [...mods, mainKey].join("+");
  state.recordingTarget = null;
  ui.btn.classList.remove("is-recording");

  try {
    const cmd = target === "new_note" ? "set_new_note_hotkey" : "set_hotkey";
    const res = await invoke(cmd, { hotkey: combo });
    state.config = res.config;
    applyConfigToDOM();
    showToast(
      target === "new_note"
        ? `Atalho de nova nota atualizado para ${state.config.new_note_hotkey}.`
        : `Atalho global atualizado para ${state.config.hotkey}.`
    );
  } catch (err) {
    applyConfigToDOM();
    ui.status.textContent = err.message;
    ui.status.className = "hotkey-feedback is-error";
  }
  return true;
}

function closeMoreMenu() {
  els.moreMenu.hidden = true;
  els.btnMoreMenu.setAttribute("aria-expanded", "false");
}

function toggleMoreMenu() {
  closeNoteContextMenu();
  const open = els.moreMenu.hidden;
  els.moreMenu.hidden = !open;
  els.btnMoreMenu.setAttribute("aria-expanded", String(open));
}

// ============================================================================
// Native Rust -> JS Events
// ============================================================================

window.__folioEvent = async ({ event, data }) => {
  switch (event) {
    case "custom-hotkey": {
      await executeCustomHotkeyRule(data);
      break;
    }
    case "close-quick-note": {
      await closeActiveNoteToHub();
      break;
    }
    case "quick-summon": {
      const behavior =
        data?.behavior ||
        (data?.createNew ? "new_note" : state.config?.summon_behavior || "hub");
      if (behavior === "new_note") {
        await createNoteAndFocus({ forceBlank: true });
      } else if (behavior === "hub") {
        await closeActiveNoteToHub();
      } else {
        if (state.view === "settings") {
          state.view = "editor";
        }
        state.showHomepage = false;
        if (!state.activeNote) {
          const first = state.notes.find((n) => !n.trashed);
          if (first) await selectNote(first.id, true);
          else await closeActiveNoteToHub();
        } else {
          renderActiveView();
          requestAnimationFrame(() => {
            if (canEditActiveNote()) {
              focusCurrentEditorSurface();
            } else if (state.activeNote?.locked && !state.activeNote.unlocked) {
              els.unlockPassword.focus();
            }
          });
        }
      }
      break;
    }
    case "open-settings":
      toggleSettings(true, "sec-hotkey");
      break;
    case "theme-changed":
      if (state.config) {
        state.config.resolved_dark = Boolean(data?.resolvedDark);
        applyConfigToDOM();
      }
      break;
    case "window-state":
      state.maximized = Boolean(data?.maximized);
      els.winMax.title = state.maximized ? "Restaurar" : "Maximizar";
      els.winMax.innerHTML = icon(state.maximized ? "copy" : "square", 12);
      syncAlwaysOnTopVisibility();
      break;
    case "vault-locked":
      state.vaultUnlocked = false;
      if (state.activeNote && state.activeNote.locked) {
        state.activeNote.unlocked = false;
        state.activeNote.content = "";
      }
      applyConfigToDOM();
      renderActiveView();
      break;
    case "flush-before-hide":
      flushSave();
      break;
    case "disk-refresh": {
      if (data?.config) state.config = data.config;
      if (data?.notes) state.notes = data.notes;
      if (data?.folders) state.folders = data.folders;
      if (data?.stats) state.stats = data.stats;
      applyConfigToDOM();
      renderFoldersStrip();
      renderNotesList();
      if (state.activeNote && !state.dirty) {
        const updatedMeta = state.notes.find((n) => n.id === state.activeNote.id);
        if (updatedMeta && updatedMeta.updated_at !== state.activeNote.updated_at) {
          await selectNote(state.activeNote.id, false, { skipHistory: true, keepSidebar: true });
        }
      }
      break;
    }
    case "sync-state": {
      const st = data?.status || "idle";
      state.syncStatus = st;
      if (st === "error") {
        state.syncError = data?.error || "Erro de sincronização";
      } else if (st === "ok") {
        state.syncError = null;
        if (data?.config) state.config = data.config;
        if (data?.notes) state.notes = data.notes;
        if (data?.folders) state.folders = data.folders;
        if (data?.stats) state.stats = data.stats;
        applyConfigToDOM();
        renderFoldersStrip();
        renderNotesList();
        if (data?.changedOnDisk && state.activeNote && !state.activeNote.isDraft && !state.dirty) {
          const stillExists = state.notes.some((n) => n.id === state.activeNote.id);
          if (stillExists) {
            await selectNote(state.activeNote.id, false, { skipHistory: true, keepSidebar: true });
          } else {
            const first = state.notes.find((n) => !n.trashed);
            if (first) await selectNote(first.id, false, { skipHistory: true, keepSidebar: true });
            else {
              state.activeNote = null;
              renderActiveView();
            }
          }
        }
        if (data?.conflicts > 0) {
          showToast(
            `${data.conflicts} conflito(s) detectado(s) — ambas as versões foram preservadas.`
          );
        }
      }
      renderSyncStatusUI();
      break;
    }
  }
};

// ============================================================================
// Event Binding
// ============================================================================

function syncAlwaysOnTopVisibility() {
  const hide = Boolean(state.maximized || document.fullscreenElement);
  if (els.btnAlwaysOnTop) els.btnAlwaysOnTop.hidden = hide;
  if (els.btnTopAlwaysOnTop) els.btnTopAlwaysOnTop.hidden = hide;
  const cfgRow = els.cfgAlwaysTop?.closest(".settings-row");
  if (cfgRow) cfgRow.hidden = hide;
}

let activeCustomSelectMenu = null;
let activeCustomSelectTrigger = null;

function closeCustomSelectMenu() {
  if (activeCustomSelectMenu) {
    activeCustomSelectMenu.remove();
    activeCustomSelectMenu = null;
  }
  if (activeCustomSelectTrigger) {
    activeCustomSelectTrigger.setAttribute("aria-expanded", "false");
    activeCustomSelectTrigger = null;
  }
}

function syncCustomSelectLabel(sel) {
  const trigger = sel?._folioTrigger;
  if (!trigger) return;
  const opt = sel.options[sel.selectedIndex];
  const lbl = trigger.querySelector(".folio-select-label");
  if (lbl) lbl.textContent = opt ? opt.textContent : "";
  trigger.disabled = Boolean(sel.disabled);
}

function syncAllCustomSelects() {
  document.querySelectorAll("select.folio-select-native").forEach((sel) => syncCustomSelectLabel(sel));
}

function enhanceCustomSelect(sel) {
  if (!sel || sel.dataset.folioSelectEnhanced === "1") return;
  sel.dataset.folioSelectEnhanced = "1";
  const isBlock = sel.style.width === "100%" || sel.classList.contains("is-block");
  sel.classList.add("folio-select-native");

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = `folio-select-trigger${isBlock ? " is-block" : ""}`;
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");
  trigger.innerHTML = `<span class="folio-select-label"></span><span class="folio-select-chevron">${icon("chevron-down", 14)}</span>`;
  sel._folioTrigger = trigger;
  sel.insertAdjacentElement("afterend", trigger);
  syncCustomSelectLabel(sel);

  sel.addEventListener("change", () => syncCustomSelectLabel(sel));

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const alreadyOpen = activeCustomSelectTrigger === trigger;
    closeCustomSelectMenu();
    if (alreadyOpen) return;

    const menu = document.createElement("div");
    menu.className = "folio-select-menu";
    menu.setAttribute("role", "listbox");

    Array.from(sel.options).forEach((opt, idx) => {
      const item = document.createElement("button");
      item.type = "button";
      const isSelected = idx === sel.selectedIndex;
      item.className = `folio-select-opt${isSelected ? " is-selected" : ""}`;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(isSelected));
      item.innerHTML = `<span class="truncate">${escapeHtml(opt.textContent || "")}</span>${isSelected ? `<span class="folio-select-opt-check">${icon("check", 13)}</span>` : ""}`;
      item.addEventListener("click", (ev) => {
        ev.stopPropagation();
        sel.selectedIndex = idx;
        syncCustomSelectLabel(sel);
        closeCustomSelectMenu();
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        trigger.focus();
      });
      menu.appendChild(item);
    });

    document.body.appendChild(menu);
    const rect = trigger.getBoundingClientRect();
    menu.style.minWidth = `${rect.width}px`;
    menu.style.maxWidth = `${Math.max(rect.width, 320)}px`;
    const menuH = Math.min(menu.scrollHeight, 248);
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const top = spaceBelow >= menuH || spaceBelow >= rect.top ? rect.bottom + 5 : Math.max(8, rect.top - menuH - 5);
    const left = Math.min(rect.left, Math.max(8, window.innerWidth - Math.max(rect.width, menu.offsetWidth) - 8));
    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;

    trigger.setAttribute("aria-expanded", "true");
    activeCustomSelectMenu = menu;
    activeCustomSelectTrigger = trigger;
  });
}

function initCustomSelectEnhancer() {
  document.querySelectorAll("select").forEach(enhanceCustomSelect);
  const mo = new MutationObserver((mutations) => {
    for (const m of mutations) {
      m.addedNodes.forEach((node) => {
        if (node.nodeType !== 1) return;
        if (node.tagName === "SELECT") enhanceCustomSelect(node);
        else node.querySelectorAll?.("select").forEach(enhanceCustomSelect);
      });
    }
  });
  mo.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("click", closeCustomSelectMenu);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && activeCustomSelectMenu) closeCustomSelectMenu();
  });
  window.addEventListener("resize", closeCustomSelectMenu);
}

// Glue a flyout to the bar's outer edge and keep it inside the card
function placeQaTray(grp) {
  const tray = grp.querySelector(".qa-sub-tray");
  const card = grp.closest(".workspace-card");
  if (!tray || !card) return;
  const layout = card.getAttribute("data-tools-layout");
  const g = grp.getBoundingClientRect();
  const bar = els.formatBar.getBoundingClientRect();
  const area = card.getBoundingClientRect();
  const vertical = layout === "photoshop";
  const gap = vertical
    ? bar.right - g.right
    : layout === "word"
      ? bar.bottom - g.bottom
      : g.top - bar.top;
  // 1px overlap so the flyout covers the bar's border at the junction
  tray.style.setProperty("--qa-edge", `${gap - 1}px`);
  const size = tray.getBoundingClientRect()[vertical ? "height" : "width"];
  const center = vertical ? g.top + g.height / 2 : g.left + g.width / 2;
  // Stay on the straight part of the bar's edge so both corners stay joined;
  // a flyout longer than the bar only has to stay inside the card
  const onBar = size <= (vertical ? bar.height : bar.width) - 40;
  const box = onBar ? bar : area;
  const inset = onBar ? 20 : 14;
  const min = (vertical ? box.top : box.left) + inset;
  const max = (vertical ? box.bottom : box.right) - inset;
  const start = Math.max(min, Math.min(center - size / 2, max - size));
  // Land the flyout's edge on a whole pixel so its corners render without seams
  tray.style.setProperty("--qa-shift", `${Math.round(start) + size / 2 - center}px`);
}

// The flyout and its two joins are a single outline. `p` goes from 0 (flat on
// the bar) to 1 (open): depth, corners and width all follow it together.
function drawQaTray(tray, p) {
  const layout = tray.closest(".workspace-card")?.getAttribute("data-tools-layout");
  const vertical = layout === "photoshop";
  const downward = layout === "word";
  const box = tray.getBoundingClientRect();
  const along = vertical ? box.height : box.width;
  const depth = vertical ? box.width : box.height;
  // It swells out of the button that opened it
  const origin = along / 2 - (parseFloat(tray.style.getPropertyValue("--qa-shift")) || 0);
  const span = along * (0.5 + 0.5 * p);
  const center = origin + (along / 2 - origin) * p;
  const a = center - span / 2 + 0.5;
  const b = center + span / 2 - 0.5;
  const d = Math.max(1, depth * p);
  const join = Math.min(10, (d - 1) / 2);
  const corner = Math.min(11, (d - 1) / 2);
  const k = 0.4477; // 1 - the circle constant for cubic curves
  // u runs along the bar, v away from it
  const at = (u, v) => {
    const [x, y] = vertical ? [v, u] : [u, downward ? v : depth - v];
    return `${x.toFixed(2)} ${y.toFixed(2)}`;
  };
  const line =
    `M${at(a - join, 0.5)}C${at(a - join * k, 0.5)} ${at(a, 0.5 + join * k)} ${at(a, 0.5 + join)}` +
    `L${at(a, d - 0.5 - corner)}C${at(a, d - 0.5 - corner * k)} ${at(a + corner * k, d - 0.5)} ${at(a + corner, d - 0.5)}` +
    `L${at(b - corner, d - 0.5)}C${at(b - corner * k, d - 0.5)} ${at(b, d - 0.5 - corner * k)} ${at(b, d - 0.5 - corner)}` +
    `L${at(b, 0.5 + join)}C${at(b, 0.5 + join * k)} ${at(b + join * k, 0.5)} ${at(b + join, 0.5)}`;
  // The fill also covers the bar's border between the two joins
  tray.querySelector(".qa-shape-fill").setAttribute("d", `${line}L${at(b + join, -0.6)}L${at(a - join, -0.6)}Z`);
  tray.querySelector(".qa-shape-line").setAttribute("d", line);

  // The buttons ride along: they shrink toward the bar and fade
  const inner = tray.querySelector(".qa-sub-tray-inner");
  const toBar = (1 - p) * depth * 0.55;
  const dx = vertical ? -toBar : 0;
  const dy = vertical ? 0 : downward ? -toBar : toBar;
  inner.style.transform = p >= 1 ? "" : `translate(${dx}px, ${dy}px) scale(${0.6 + 0.4 * p})`;
  inner.style.opacity = p >= 1 ? "" : String(Math.max(0, (p - 0.25) / 0.75));
}

function animateQaTray(grp) {
  const tray = grp.querySelector(".qa-sub-tray");
  if (!tray) return;
  const to = grp.getAttribute("data-open") === "true" ? 1 : 0;
  if (tray.qaTarget === to || (tray.qaTarget === undefined && !to)) return;
  tray.qaTarget = to;
  cancelAnimationFrame(tray.qaFrame);
  const from = tray.qaProgress || 0;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const duration = still ? 0 : (to ? 240 : 208) * Math.max(0.35, Math.abs(to - from));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  let start = null;
  const step = (now) => {
    start ??= now;
    const t = duration ? Math.min(1, (now - start) / duration) : 1;
    const p = from + (to - from) * (to ? easeOut(t) : ease(t));
    tray.qaProgress = p;
    tray.style.visibility = p > 0.001 ? "visible" : "";
    if (p > 0.001) drawQaTray(tray, p);
    if (t < 1) tray.qaFrame = requestAnimationFrame(step);
  };
  tray.style.visibility = "visible";
  drawQaTray(tray, from);
  tray.qaFrame = requestAnimationFrame(step);
}

function initQaFlyouts() {
  if (!els.formatBar) return;
  els.formatBar.querySelectorAll(".qa-sub-tray").forEach((tray) => {
    tray.insertAdjacentHTML(
      "afterbegin",
      '<svg class="qa-shape" aria-hidden="true"><path class="qa-shape-fill"/><path class="qa-shape-line"/></svg>',
    );
  });
  // Every way of opening or closing goes through data-open
  new MutationObserver((records) => records.forEach((r) => animateQaTray(r.target))).observe(els.formatBar, {
    subtree: true,
    attributes: true,
    attributeFilter: ["data-open"],
  });
}

// Tools the top ribbon gives up first when the line is too short
const RIBBON_OVERFLOW_ORDER = [
  '[data-fmt="find"]', '[data-fmt="drawing"]', '[data-subbar="insert"]', '[data-subbar="lists"]',
  '[data-subbar="align"]', '[data-subbar="headings"]', '[data-fmt="table"]', '[data-fmt="underline"]',
  '[data-fmt="italic"]', '[data-fmt="bold"]', '[data-fmt="redo"]', '[data-fmt="undo"]',
];

// Moves tools into the "more" flyout until the bar's groups fit in `room` pixels
function fitRibbonTools(bar, room) {
  bar.querySelectorAll(".is-overflowed").forEach((el) => el.classList.remove("is-overflowed"));
  bar.classList.remove("has-overflow");
  const tableGroup = $("qa-table-group");
  // Room is kept for the table tools even while hidden, so entering a table never reshuffles
  const need = () =>
    [...bar.querySelectorAll(":scope > .qa-group")].reduce((sum, g) => sum + g.offsetWidth, 0) +
    (tableGroup?.hidden ? measureHiddenRibbonGroup(bar, tableGroup) : 0);
  const moved = [];
  if (room > 0 && need() > room) {
    bar.classList.add("has-overflow");
    for (const selector of RIBBON_OVERFLOW_ORDER) {
      const unit = bar.querySelector(`.qa-group:not(.qa-group-overflow) .qa-buttons > ${selector}`);
      if (!unit) continue;
      unit.classList.add("is-overflowed");
      moved.push(unit);
      const group = unit.closest(".qa-group");
      const left = [...unit.parentElement.children].some((el) => !el.classList.contains("is-overflowed"));
      group.classList.toggle("is-overflowed", !left);
      if (need() <= room) break;
    }
  }
  renderRibbonOverflow(bar, moved);
  // Two "..." side by side would be ambiguous: the table tools change icon meanwhile
  const tableIcon = bar.querySelector('[data-sub-icon="tbl-more"]');
  const wanted = moved.length ? "sliders-horizontal" : "ellipsis";
  if (tableIcon && tableIcon.dataset.icon !== wanted) {
    tableIcon.dataset.icon = wanted;
    tableIcon.innerHTML = icon(wanted, 17);
  }
}

// The flyout holds a stand-in for each moved button; clicking it presses the real one
function renderRibbonOverflow(bar, moved) {
  const list = bar.querySelector(".qa-overflow");
  if (!list) return;
  const sources = moved
    .slice()
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .flatMap((unit) => (unit.matches("[data-fmt]") ? [unit] : [...unit.querySelectorAll(".qa-sub-tray [data-fmt]")]));
  list.replaceChildren(
    ...sources.map((source) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tool-btn";
      b.title = source.title;
      b.setAttribute("aria-label", source.getAttribute("aria-label") || source.title);
      b.setAttribute("data-proxy-fmt", source.getAttribute("data-fmt"));
      b.innerHTML = source.innerHTML;
      b.addEventListener("mousedown", (e) => {
        e.preventDefault();
        captureRichSelectionIfInside();
      });
      b.addEventListener("click", () => {
        const grp = b.closest(".qa-subbar-group");
        grp.setAttribute("data-open", "false");
        grp.querySelector(".qa-sub-trigger")?.setAttribute("aria-expanded", "false");
        source.click();
      });
      return b;
    }),
  );
}

// Top ribbon: always a single line, in the title row between the sidebar buttons and
// the note actions when there is one
function placeTopRibbon() {
  const card = els.editorView;
  const bar = els.formatBar;
  if (!card || !bar) return;
  const eligible =
    card.getAttribute("data-tools-layout") === "word" &&
    (card.getAttribute("data-tools-open") === "true" || card.hasAttribute("data-tools-anim")) &&
    els.titlebar?.getAttribute("data-nav-mode") === "sidebar";
  const area = card.getBoundingClientRect();
  let fits = false;
  if (card.getAttribute("data-tools-layout") !== "word") fitRibbonTools(bar, 0);
  if (eligible && area.width) {
    const shown = (selector) =>
      [...document.querySelectorAll(selector)]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width && r.right > area.left && r.left < area.right);
    const middle = area.left + area.width / 2;
    // Only what shares the title row competes for space with the ribbon
    const right = shown("#titlebar button").filter((r) => r.left > middle && r.top < area.top + 40);
    const left = shown("#titlebar button, #leading-dock button").filter((r) => r.left < middle);
    const freeLeft = Math.max(area.left, ...left.map((r) => r.right + 6));
    const freeRight = Math.min(area.right, ...right.map((r) => r.left - 6));
    card.setAttribute("data-ribbon-top", "true");
    const room = freeRight - freeLeft;
    // Below this not even the essentials fit: the ribbon takes its own row
    fits = room >= 200;
    if (fits) {
      fitRibbonTools(bar, room);
      bar.style.setProperty("--ribbon-left", Math.round(freeLeft - area.left) + "px");
      bar.style.setProperty("--ribbon-right", Math.round(area.right - freeRight) + "px");
    }
  }
  card.setAttribute("data-ribbon-top", String(fits));
  bar.toggleAttribute("data-drag-region", fits);
  if (!fits && card.getAttribute("data-tools-layout") === "word" && bar.offsetWidth) {
    const s = getComputedStyle(bar);
    fitRibbonTools(bar, bar.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight));
  }
}

// Width a hidden toolbar group takes once shown, measured on a detached copy
function measureHiddenRibbonGroup(bar, group) {
  if (group.ribbonWidth) return group.ribbonWidth;
  const probe = group.cloneNode(true);
  probe.removeAttribute("id");
  probe.hidden = false;
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;left:0;top:0";
  bar.appendChild(probe);
  const w = probe.offsetWidth;
  probe.remove();
  if (w) group.ribbonWidth = w;
  return w;
}

function initTopRibbon() {
  const observer = new ResizeObserver(() => placeTopRibbon());
  [els.editorView, document.querySelector("#titlebar .note-header-actions")].forEach((el) => el && observer.observe(el));
  new MutationObserver(() => placeTopRibbon()).observe(els.editorView, {
    attributes: true,
    attributeFilter: ["data-tools-layout", "data-tools-open"],
  });
  new MutationObserver(() => placeTopRibbon()).observe(els.titlebar, {
    attributes: true,
    attributeFilter: ["data-nav-mode", "class"],
  });
  // Table and media tools appear and hide inside the ribbon: measure the room again
  if (els.formatBar) {
    new MutationObserver(() => placeTopRibbon()).observe(els.formatBar, {
      attributes: true,
      subtree: true,
      attributeFilter: ["hidden", "data-context-mode"],
    });
  }
}

// The bar opens the way its flyouts do: it swells out of its handle (or out of
// the edge it is attached to) and shrinks back into it. `p` goes from 0 to 1.
function animateQaBar(open) {
  const card = els.editorView;
  const bar = els.formatBar;
  const layout = card.getAttribute("data-tools-layout");
  const docked = card.getAttribute("data-tools-docked") === "true";
  cancelAnimationFrame(bar.qaFrame);
  const from = card.hasAttribute("data-tools-anim") ? bar.qaProgress : open ? 0 : 1;
  const reset = () => {
    ["width", "height"].forEach((key) => (bar.style[key] = ""));
    [...bar.children].forEach((child) => {
      child.style.opacity = "";
      child.style.transform = "";
    });
  };
  reset();
  card.setAttribute("data-tools-anim", "true");
  card.style.setProperty("--qa-open-transform", layout === "figma" && !docked ? "translate3d(-50%, 0, 0)" : "none");
  placeTopRibbon();
  const full = { w: bar.offsetWidth, h: bar.offsetHeight };
  // Where it grows from: the size of the handle, or a sliver on the edge
  const seed =
    layout === "word"
      ? { w: full.w, h: 0 }
      : docked
        ? layout === "figma"
          ? { w: full.w * 0.5, h: 0 }
          : { w: 0, h: full.h * 0.5 }
        : layout === "figma"
          ? { w: 92, h: 28 }
          : { w: 22, h: 54 };
  const finish = () => {
    reset();
    card.removeAttribute("data-tools-anim");
    placeTopRibbon();
  };
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still || !full.w) return finish();
  // The buttons gather toward the middle as one, so they fit the shrinking box
  const vertical = layout === "photoshop";
  const parts = [...bar.children].map((child) => ({
    child,
    offset: vertical
      ? child.offsetTop + child.offsetHeight / 2 - full.h / 2
      : child.offsetLeft + child.offsetWidth / 2 - full.w / 2,
  }));
  const to = open ? 1 : 0;
  const duration = (open ? 240 : 208) * Math.max(0.35, Math.abs(to - from));
  const ease = open ? (t) => 1 - Math.pow(1 - t, 3) : (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const draw = (p) => {
    bar.qaProgress = p;
    bar.style.width = `${seed.w + (full.w - seed.w) * p}px`;
    bar.style.height = `${seed.h + (full.h - seed.h) * p}px`;
    const along = vertical ? seed.h / full.h : seed.w / full.w;
    const fit = layout === "word" ? 0.6 + 0.4 * p : Math.max(0.2, along + (1 - along) * p);
    parts.forEach(({ child, offset }) => {
      const pull = -offset * (1 - fit);
      child.style.opacity = String(Math.max(0, (p - 0.25) / 0.75));
      child.style.transform = `translate(${vertical ? 0 : pull}px, ${vertical ? pull : 0}px) scale(${fit})`;
    });
  };
  let start = null;
  const step = (now) => {
    start ??= now;
    const t = Math.min(1, (now - start) / duration);
    draw(from + (to - from) * ease(t));
    if (t < 1) bar.qaFrame = requestAnimationFrame(step);
    else finish();
  };
  draw(from);
  bar.qaFrame = requestAnimationFrame(step);
}

function initQaBarAnimation() {
  if (!els.editorView || !els.formatBar) return;
  const ready = performance.now() + 900; // nothing moves while the app is starting
  new MutationObserver(([record]) => {
    const now = els.editorView.getAttribute("data-tools-open");
    if (record.oldValue === now || performance.now() < ready || els.formatBarWrap.hidden) return;
    animateQaBar(now === "true");
  }).observe(els.editorView, { attributes: true, attributeOldValue: true, attributeFilter: ["data-tools-open"] });
}

function bindEvents() {
  initQaBarAnimation();
  initTopRibbon();
  initQaFlyouts();
  initCustomSelectEnhancer();
  document.addEventListener("fullscreenchange", syncAlwaysOnTopVisibility);
  // Native frameless dragging
  bindInNoteDrawingEvents();
  bindCraftStyleAndTextColorEvents();
  document.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    if (!e.target.closest("[data-drag-region]")) return;
    if (e.target.closest("button, input, .segmented, .cmd-cluster, .win-cluster, .top-tabs-bar, .doc-tab, .popover-card")) return;
    if (e.detail === 2) invoke("window_action", { action: "maximize" });
    else invoke("window_action", { action: "drag" });
  });

  // Zero-loss auto-save triggers on blur, visibility hide, and unload
  window.addEventListener("blur", () => { flushSave(); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushSave();
  });
  window.addEventListener("beforeunload", () => {
    flushSave();
    try {
      sessionStorage.setItem(
        "folio_reload_state",
        JSON.stringify({
          activeNoteId: state.activeNote?.isDraft ? null : state.activeNote?.id || null,
          showHomepage: Boolean(state.showHomepage || state.activeNote?.isDraft),
          ts: Date.now(),
        })
      );
    } catch {}
  });

  // Window controls
  els.winMin.addEventListener("click", () => invoke("window_action", { action: "minimize" }));
  els.winMax.addEventListener("click", () => invoke("window_action", { action: "maximize" }));
  els.winClose.addEventListener("click", async () => {
    await flushSave();
    invoke("window_action", { action: "close" });
  });

  // Single native Back/Forward buttons + Mouse side buttons (Alt+Left / Alt+Right also supported)
  [els.editorTitle, els.richEditor, els.liveEditor, els.editorBody].forEach((el) => {
    el?.addEventListener("contextmenu", (e) => {
      if (e.shiftKey) return; // Shift+Right-Click opens native Windows spellcheck suggestions
      e.preventDefault();
      if (el === els.richEditor && canEditActiveNote()) {
        // Tables and completed tasks have their own menus
        const doneRow = e.target.closest(".done-section tr, .done-section li.task-item");
        if (doneRow) {
          openDoneRowContextMenu(e.clientX, e.clientY, doneRow);
          return;
        }
        const cell = e.target.closest("td, th");
        if (cell?.closest("table.folio-table") && els.richEditor.contains(cell)) {
          openTableContextMenu(e.clientX, e.clientY, cell, e.target.closest(".ft-th-menu") ? "column" : "cell");
          return;
        }
      }
      openEditorContextMenu(e.clientX, e.clientY, el);
    });
  });

  els.notesList?.addEventListener("contextmenu", (e) => {
    if (e.target.closest(".note-card, .folder-row, .pinned-bento-card")) return;
    e.preventDefault();
    openSidebarEmptyContextMenu(e.clientX, e.clientY);
  });

  els.btnNavBack.addEventListener("click", () => navigateHistory(-1));
  els.btnNavForward?.addEventListener("click", () => navigateHistory(1));
  document.addEventListener("mousedown", (e) => {
    if (e.button === 3) {
      e.preventDefault();
      navigateHistory(-1);
    } else if (e.button === 4) {
      e.preventDefault();
      navigateHistory(1);
    }
  });

  // Top Tabs & Navigation Layout switching
  els.btnNavLayout.addEventListener("click", () => {
    const next = state.config?.nav_layout === "tabs" ? "sidebar" : "tabs";
    setNavLayout(next);
  });
  els.btnTabNew?.addEventListener("click", createNoteAndFocus);
  els.btnTabsBrowse?.addEventListener("click", async () => {
    if (!state.config?.sidebar_open) {
      await patchConfig({ sidebar_open: true });
    }
    if (state.view === "settings") toggleSettings(false);
    els.searchInput.focus();
    els.searchInput.select();
  });
  document.querySelectorAll("[data-nav-layout]").forEach((btn) => {
    btn.addEventListener("click", () => setNavLayout(btn.getAttribute("data-nav-layout")));
  });

  // Toolbar controls
  els.btnToggleSidebar.addEventListener("click", () => {
    patchConfig({ sidebar_open: !state.config.sidebar_open });
  });
  els.btnNewNote.addEventListener("click", createNoteAndFocus);
  els.btnEmptyCreate.addEventListener("click", createNoteAndFocus);

  // Double-click blank space inside Sidebar (Editor mode only) creates a new note
  els.sidebarBodyCard.addEventListener("dblclick", (e) => {
    if (state.view === "settings") return;
    if (
      e.target.closest(
        ".note-card, .note-select-check, .batch-bar, .notes-section-head, button, input, .sidebar-controls, .trash-subcard, .sidebar-engraved-footer"
      )
    ) {
      return;
    }
    createNoteAndFocus();
  });

  // Folder creation & Multi-select mode
  els.btnNewFolder?.addEventListener("click", openCreateFolderModal);
  els.btnSelectMode.addEventListener("click", () => toggleSelectMode());
  els.btnBatchAll.addEventListener("click", () => {
    const list = getFilteredNotes();
    if (state.selectedIds.size === list.length && list.length > 0) {
      state.selectedIds.clear();
    } else {
      list.forEach((n) => state.selectedIds.add(n.id));
    }
    renderBatchBar();
    renderNotesList();
  });
  els.btnBatchCancel.addEventListener("click", clearNoteSelection);
  els.batchBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-batch]");
    if (!btn || btn.disabled) return;
    runBatchAction(btn.getAttribute("data-batch"));
  });

  // Settings sidebar category switching (Single source of truth)
  document.querySelectorAll("[data-settings-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectSettingsCategory(btn.getAttribute("data-settings-cat"));
    });
  });

  // Live search across all Settings categories
  const clearSettingsSearch = (refocus = true) => {
    state.settingsSearch = "";
    els.settingsSearchInput.value = "";
    renderSettingsViewState();
    els.settingsScroll.scrollTop = 0;
    if (refocus) els.settingsSearchInput.focus();
  };

  els.settingsSearchInput.addEventListener("input", () => {
    state.settingsSearch = els.settingsSearchInput.value;
    renderSettingsViewState();
    els.settingsScroll.scrollTop = 0;
  });
  els.btnClearSettingsSearch.addEventListener("click", () => clearSettingsSearch(true));
  els.btnResetSettingsSearch.addEventListener("click", () => clearSettingsSearch(false));
  els.btnEmptySettingsSearch.addEventListener("click", () => clearSettingsSearch(true));

  // Right Lateral Document Outline Panel minimize, reopen, properties & section filter
  els.btnToggleOutline?.addEventListener("click", () => {
    patchConfig({ show_outline_panel: !state.config.show_outline_panel });
  });
  els.btnCollapseOutline.addEventListener("click", async () => {
    const open = els.btnCollapseOutline.dataset.panel === "open";
    // The home screen only has room for the agenda and the file tree
    const needsTab =
      !open &&
      (state.showHomepage || !state.activeNote) &&
      !["calendar", "files"].includes(state.inspectorTab);
    if (needsTab) setInspectorTab("calendar");
    await patchConfig({ show_outline_panel: !open });
    syncOutlinePanelVisibility();
  });
  els.btnOutlineProperties.addEventListener("click", () => {
    if (state.activeNote) openNotePropertiesModal(state.activeNote.id);
  });
  els.outlineSearch.addEventListener("input", () => {
    state.outlineSearch = els.outlineSearch.value;
    renderDocumentOutline();
  });

  // 3 Writing Modes: Normal (Word WYSIWYG), Tempo real (Obsidian Live Preview), Markdown (.md)
  const switchEditorMode = (nextMode) => {
    if (state.editorMode === "rich" && els.richEditor && !els.richEditor.hidden && state.activeNote) {
      const md = serializeRichEditorToMarkdown();
      state.activeNote.content = combineMarkdownWithInk(md, state.ink);
      els.editorBody.value = md;
    }
    state.editorMode = nextMode;
    state.mdPreview = false;
    renderActiveView();
    requestAnimationFrame(() => focusCurrentEditorSurface());
  };

  els.btnModeRich?.addEventListener("click", () => switchEditorMode("rich"));
  els.btnModeLive?.addEventListener("click", () => switchEditorMode("live"));
  els.btnModeMarkdown?.addEventListener("click", () => switchEditorMode("markdown"));
  els.btnMdPreview?.addEventListener("click", () => {
    state.mdPreview = !state.mdPreview;
    renderActiveView();
    if (!state.mdPreview) requestAnimationFrame(() => els.editorBody.focus());
  });

  document.querySelectorAll("[data-default-editor-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.getAttribute("data-default-editor-mode");
      state.editorMode = mode;
      state.mdPreview = false;
      patchConfig({ default_editor_mode: mode });
      showToast(
        mode === "rich"
          ? "Modo padrão definido como Normal (estilo Word)."
          : mode === "live"
            ? "Modo padrão definido como Tempo real (estilo Obsidian)."
            : "Modo padrão definido como Markdown (.md)."
      );
    });
  });

  // Note Color & Phone-Style Icon/Emoji Picker
  els.btnNoteColor?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleNoteColorMenu();
  });
  els.noteCustomColor?.addEventListener("change", () => {
    setNoteColor(els.noteCustomColor.value.toUpperCase());
    closeNoteColorMenu();
    closeMoreMenu();
  });
  els.btnNoteIcon?.addEventListener("click", (e) => {
    e.stopPropagation();
    openIconPicker();
  });
  els.btnDetailNoteIcon?.addEventListener("click", () => openIconPicker());
  els.btnClearNoteIcon?.addEventListener("click", (e) => {
    e.stopPropagation();
    setNoteIcon("");
    closeIconPicker();
  });
  els.btnCloseIconPicker?.addEventListener("click", closeIconPicker);
  els.iconPickerBackdrop?.addEventListener("click", (e) => {
    if (e.target === els.iconPickerBackdrop) closeIconPicker();
  });
  els.iconPickerSearch?.addEventListener("input", () => {
    state.iconPickerSearch = els.iconPickerSearch.value;
    renderIconPickerTabs();
    renderNoteIconGrid();
  });

  // Grouped Sidebar Filter Popover & Draggable Sidebar Resizer
  els.btnFilterMenu?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSidebarFilterPopover();
  });

  if (els.sidebarResizer) {
    let draggingSidebar = false;
    els.sidebarResizer.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      els.sidebarResizer.setPointerCapture(e.pointerId);
      draggingSidebar = true;
      els.sidebarResizer.classList.add("is-dragging");
      els.app?.classList.add("is-sidebar-resizing");
    });
    els.sidebarResizer.addEventListener("pointermove", (e) => {
      if (!draggingSidebar) return;
      const rect = els.sidebar?.getBoundingClientRect();
      const left = rect ? rect.left : 8;
      const nextW = Math.max(200, Math.min(380, Math.round(e.clientX - left)));
      document.documentElement.style.setProperty("--sidebar-w", `${nextW}px`);
      if (els.cfgSidebarWidth) els.cfgSidebarWidth.value = String(nextW);
      if (els.valSidebarWidth) els.valSidebarWidth.textContent = `${nextW}\u00A0px`;
    });
    const finishSidebarDrag = () => {
      if (!draggingSidebar) return;
      draggingSidebar = false;
      els.sidebarResizer.classList.remove("is-dragging");
      els.app?.classList.remove("is-sidebar-resizing");
      const currentW = parseInt(
        document.documentElement.style.getPropertyValue("--sidebar-w") || "256",
        10
      );
      if (!Number.isNaN(currentW)) {
        patchConfig({ sidebar_width: currentW });
      }
    };
    els.sidebarResizer.addEventListener("pointerup", finishSidebarDrag);
    els.sidebarResizer.addEventListener("pointercancel", finishSidebarDrag);
  }

  // System Texture (Zen-style), Paper Defaults, Fixed Docs Ribbon & Interactive Table Bar
  initSystemTextureAndPaperBindings();
  initDocsRibbonAndTableInspector();

  // Nota Geral & Calendar Mode Event Bindings
  els.btnCalendarToday?.addEventListener("click", () => openTodayInAgenda());
  document.querySelectorAll("[data-cal-scope]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.calendarScope = btn.dataset.calScope;
      renderRightCalendar();
    });
  });
  bindSidebarIconCustomization();

  els.btnGnAddTheme?.addEventListener("click", () => {
    openModal({
      title: "Novo tema na Nota Geral",
      bodyHtml: `
        <div class="field-block">
          <label for="gn-theme-name" class="field-label">Nome do tema</label>
          <input type="text" id="gn-theme-name" class="text-input" placeholder="Ex.: Trabalho, Estudos, Pessoal…" autocomplete="off" required>
        </div>
      `,
      confirmLabel: "Adicionar tema",
      onOpen: () => $("gn-theme-name")?.focus(),
      onConfirm: () => {
        const name = ($("gn-theme-name")?.value || "").trim() || "Novo tema";
        const md = `\n## ${name}\n- [ ] Primeira tarefa de ${name}\n`;
        const html = `<h2>${escapeHtml(name)}</h2><ul><li><label><input type="checkbox"> Primeira tarefa de ${escapeHtml(name)}</label></li></ul>`;
        insertMarkdownBlockIntoActiveEditor(md, html);
        showToast(`Tema “${name}” adicionado à Nota Geral.`);
      },
    });
  });
  els.btnGnAddTable?.addEventListener("click", () => {
    const md = [
      "",
      "| Tema | Tarefa | Prioridade | Status |",
      "| --- | --- | --- | --- |",
      "| Geral | Definir próximas etapas | Alta | Pendente |",
      "| Trabalho | Revisar entregas | Média | Em andamento |",
      "",
    ].join("\n");
    const html = `<table><thead><tr><th>Tema</th><th>Tarefa</th><th>Prioridade</th><th>Status</th></tr></thead><tbody><tr><td>Geral</td><td>Definir próximas etapas</td><td>Alta</td><td>Pendente</td></tr><tr><td>Trabalho</td><td>Revisar entregas</td><td>Média</td><td>Em andamento</td></tr></tbody></table>`;
    insertMarkdownBlockIntoActiveEditor(md, html);
    showToast("Tabela de to-dos inserida.");
  });
  els.btnGnAddTodo?.addEventListener("click", () => {
    const md = `\n- [ ] Nova tarefa\n`;
    const html = `<ul><li><label><input type="checkbox"> Nova tarefa</label></li></ul>`;
    insertMarkdownBlockIntoActiveEditor(md, html);
  });
  els.btnGnBack?.addEventListener("click", async () => {
    if (state.lastNonGeneralNoteId && state.notes.some((n) => n.id === state.lastNonGeneralNoteId && !n.trashed)) {
      await selectNote(state.lastNonGeneralNoteId);
    } else if (state.navIndex > 0) {
      await navigateHistory(-1);
    } else {
      await closeActiveNoteToHub();
    }
  });

  els.btnCalOpenPanel?.addEventListener("click", async () => {
    state.inspectorTab = "calendar";
    if (!state.config?.show_outline_panel) {
      await patchConfig({ show_outline_panel: true });
    }
    setInspectorTab("calendar");
  });
  els.btnCalChangeDate?.addEventListener("click", () => {
    if (!state.activeNote) return;
    openCalendarDateModal(state.activeNote.id, state.activeNote.calendar_date);
  });
  els.btnCalMoveFolder?.addEventListener("click", () => {
    if (!state.activeNote) return;
    openMoveNoteModal(state.activeNote.id, state.activeNote.folder);
  });

  els.btnCalPrevMonth?.addEventListener("click", () => {
    state.calendarViewMonth -= 1;
    if (state.calendarViewMonth < 0) {
      state.calendarViewMonth = 11;
      state.calendarViewYear -= 1;
    }
    renderRightCalendar();
  });
  els.btnCalNextMonth?.addEventListener("click", () => {
    state.calendarViewMonth += 1;
    if (state.calendarViewMonth > 11) {
      state.calendarViewMonth = 0;
      state.calendarViewYear += 1;
    }
    renderRightCalendar();
  });
  els.btnCalMonthLabel?.addEventListener("click", () => {
    const now = new Date();
    state.calendarViewYear = now.getFullYear();
    state.calendarViewMonth = now.getMonth();
    state.calendarSelectedDate = getTodayDateKey();
    renderRightCalendar();
  });
  els.btnCalTodayJump?.addEventListener("click", () => {
    openOrCreateCalendarNoteForDate(getTodayDateKey());
  });
  els.btnCalCreateDayNote?.addEventListener("click", () => {
    const targetDate = state.calendarSelectedDate || getTodayDateKey();
    createCalendarNoteForDate(targetDate);
  });
  els.btnCfgPickGeneral?.addEventListener("click", () => openPickOrCreateGeneralNoteModal());
  els.btnCfgClearGeneral?.addEventListener("click", () => setGeneralNoteId(null));
  els.cfgCalendarSaveFolder?.addEventListener("change", (e) => {
    const folder = e.target.value;
    patchConfig({ calendar_save_folder: folder });
    showToast(
      folder === CALENDAR_FOLDER
        ? "Pasta padrão do Calendário definida para “Calendário”."
        : `Notas do Calendário serão salvas em “${folder || "Raiz (Recentes)"}” (com backup em Calendário).`
    );
  });

  // Hub / Home Navigation, Sidebar Top Home Button, Realigned Top Bar Utilities, Close Note & Quick Actions
  els.btnSidebarHome?.addEventListener("click", closeActiveNoteToHub);
  els.btnTopHome?.addEventListener("click", closeActiveNoteToHub);
  els.btnTopNavLayout?.addEventListener("click", () => {
    const next = state.config?.nav_layout === "tabs" ? "sidebar" : "tabs";
    setNavLayout(next);
  });
  els.btnTopAlwaysOnTop?.addEventListener("click", () => {
    patchConfig({ always_on_top: !state.config.always_on_top });
  });
  els.btnTopSettings?.addEventListener("click", () => toggleSettings());
  els.btnCloseNote?.addEventListener("click", closeActiveNoteToHub);
  els.btnHomeAddHotkey?.addEventListener("click", () => toggleSettings(true, "sec-hotkey"));
  els.btnHomeManageHotkeys?.addEventListener("click", () => toggleSettings(true, "sec-hotkey"));
  els.btnAddCustomHotkey?.addEventListener("click", openAddCustomHotkeyModal);
  document.querySelectorAll("[data-summon-behavior]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.getAttribute("data-summon-behavior");
      patchConfig({ summon_behavior: val });
      showToast(
        val === "hub"
          ? "Atalho principal configurado para abrir o Hub inicial."
          : val === "new_note"
            ? "Atalho principal configurado para criar nova nota."
            : "Atalho principal configurado para retomar a última nota."
      );
    });
  });

  document.querySelectorAll("[data-hub-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const act = btn.getAttribute("data-hub-action");
      switch (act) {
        case "new-note":
          await createNoteAndFocus({ forceBlank: true });
          break;
        case "today-note":
          await openOrCreateCalendarNoteForDate(getTodayDateKey());
          break;
        case "search":
          if (!state.config?.sidebar_open) await patchConfig({ sidebar_open: true });
          if (typeof openSidebarSearch === "function") openSidebarSearch();
          else {
            els.searchInput.focus();
            els.searchInput.select();
          }
          break;
        case "new-folder":
          openCreateFolderModal();
          break;
        case "table-note":
          await createNoteAndFocus({
            forceBlank: true,
            title: "Tabela e Planejamento",
            icon: "icon:table",
            content: [
              "| Item | Responsável | Status |",
              "| --- | --- | --- |",
              "| Etapa 1 | Eu | Em andamento |",
              "| Etapa 2 | Equipe | Pendente |",
              "",
            ].join("\n"),
          });
          break;
        case "sketch-note":
          await createNoteAndFocus({
            forceBlank: true,
            title: "Desenho livre",
            icon: "icon:pen-tool",
            content: "",
            openDrawing: true,
          });
          break;
        case "settings":
          toggleSettings(true);
          break;
      }
    });
  });

  els.btnHomeAddLink?.addEventListener("click", openAddQuickLinkModal);
  els.btnHomeAddLinkInline?.addEventListener("click", openAddQuickLinkModal);
  els.btnHomeBlankNote?.addEventListener("click", () =>
    createNoteAndFocus({ forceBlank: true })
  );
  document.querySelectorAll("[data-template]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tpl = btn.getAttribute("data-template");
      if (tpl === "homepage") {
        createNoteAndFocus({
          forceBlank: true,
          title: "Homepage Pessoal",
          icon: "icon:home",
          content: [
            "## Acessos rápidos",
            "- [[Bem-vindo ao Vinco]]",
            "- [Google](https://google.com)",
            "",
            "## Tarefas da semana",
            "- [ ] Revisar notas fixadas",
            "- [ ] Organizar projetos",
            "",
            "## Resumo em tabela",
            "| Área | Status | Link |",
            "| --- | --- | --- |",
            "| Projetos | Ativo | [[Projetos]] |",
            "| Estudos | Em dia | [[Estudos]] |",
          ].join("\n"),
        });
      } else if (tpl === "table") {
        createNoteAndFocus({
          forceBlank: true,
          title: "Tabela e Planejamento",
          icon: "icon:table",
          content: [
            "| Item | Responsável | Status |",
            "| --- | --- | --- |",
            "| Etapa 1 | Eu | Em andamento |",
            "| Etapa 2 | Equipe | Pendente |",
            "",
          ].join("\n"),
        });
      } else if (tpl === "sketch") {
        createNoteAndFocus({
          forceBlank: true,
          title: "Caderno de Desenho",
          icon: "icon:palette",
          content: "",
          paper: "dots",
          openDrawing: true,
        });
      }
    });
  });

  // Details panel quick actions & Attachments / Media Viewer controls
  els.btnDetailExportPdf?.addEventListener("click", exportActiveNoteAsPdf);
  els.btnDetailAttachMedia?.addEventListener("click", () => pickAndAttachMedia("any"));
  els.btnAttachmentsAdd?.addEventListener("click", () => pickAndAttachMedia("any"));
  els.mediaFileInput?.addEventListener("change", () => {
    if (els.mediaFileInput.files?.length) {
      attachFilesToActiveNote(els.mediaFileInput.files);
      els.mediaFileInput.value = "";
    }
  });

  // Media Viewer Lightbox & PDF Viewer controls
  els.btnMvClose?.addEventListener("click", closeMediaViewer);
  els.mediaViewerBackdrop?.addEventListener("click", (e) => {
    if (e.target === els.mediaViewerBackdrop) closeMediaViewer();
  });
  els.btnMvZoomIn?.addEventListener("click", () => setMediaViewerZoom(state.mediaViewerZoom + 0.25));
  els.btnMvZoomOut?.addEventListener("click", () => setMediaViewerZoom(state.mediaViewerZoom - 0.25));
  els.mediaViewerStage?.addEventListener("wheel", (e) => {
    if (state.mediaViewerItem?.kind !== "image") return;
    e.preventDefault();
    setMediaViewerZoom(state.mediaViewerZoom + (e.deltaY < 0 ? 0.15 : -0.15));
  }, { passive: false });
  els.btnMvDownload?.addEventListener("click", () => {
    if (state.mediaViewerItem?.attId) {
      exportAttachmentById(state.mediaViewerItem.attId, state.mediaViewerItem.name);
    }
  });
  els.btnMvReveal?.addEventListener("click", () => {
    if (state.mediaViewerItem?.attId) {
      invoke("reveal_attachment", { id: state.mediaViewerItem.attId }).catch((err) =>
        showToast(err.message)
      );
    }
  });

  // Drag & Drop files directly onto the Editor Canvas
  if (els.editorView) {
    let dragDepth = 0;
    const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");
    els.editorView.addEventListener("dragenter", (e) => {
      if (!canEditActiveNote() || !hasFiles(e)) return;
      e.preventDefault();
      dragDepth++;
      if (els.editorDropOverlay) els.editorDropOverlay.hidden = false;
    });
    els.editorView.addEventListener("dragover", (e) => {
      if (!canEditActiveNote() || !hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    });
    els.editorView.addEventListener("dragleave", (e) => {
      if (!hasFiles(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 && els.editorDropOverlay) els.editorDropOverlay.hidden = true;
    });
    els.editorView.addEventListener("drop", (e) => {
      dragDepth = 0;
      if (els.editorDropOverlay) els.editorDropOverlay.hidden = true;
      if (!canEditActiveNote()) return;
      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        attachFilesToActiveNote(files);
      }
    });
  }

  // Clipboard Paste (Ctrl+V) of Images, PDFs, Documents or Audio directly into Editor
  const handleEditorPasteFiles = (e) => {
    if (!canEditActiveNote()) return;
    const items = Array.from(e.clipboardData?.items || []);
    const files = items
      .filter((it) => it.kind === "file")
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (files.length > 0) {
      e.preventDefault();
      attachFilesToActiveNote(files);
    }
  };
  els.richEditor?.addEventListener("paste", handleEditorPasteFiles);
  els.liveEditor?.addEventListener("paste", handleEditorPasteFiles);
  els.editorBody?.addEventListener("paste", handleEditorPasteFiles);

  // Delegated click handler for [[WikiLinks]], [External](https://...), and Embedded Media Cards
  const handleNoteLinkClick = (e) => {
    // 1. Media resize preset buttons (P | M | G)
    const resizeBtn = e.target.closest("[data-media-resize]");
    if (resizeBtn) {
      e.preventDefault();
      e.stopPropagation();
      const block = resizeBtn.closest(".folio-media-block");
      const rawVal = resizeBtn.getAttribute("data-media-resize");
      if (block && rawVal !== null) {
        const wanted = rawVal === "full" ? Infinity : Math.max(0, Number(rawVal) || 0);
        const limits = getMediaWidthLimits(block);
        const w = wanted ? Math.round(Math.max(limits.min, Math.min(limits.max, wanted))) : 0;
        block.setAttribute("data-media-width", String(w));
        if (w > 0) block.style.width = `${w}px`;
        else block.style.removeProperty("width");
        block.querySelectorAll("[data-media-resize]").forEach((b) =>
          b.classList.toggle("is-active", b === resizeBtn)
        );
        persistMediaBlockMutation(block);
      }
      return;
    }

    // 1b. Media positioning / text wrap format buttons (left, center, right, float-left, float-right, over-text, behind-text)
    const layoutBtn = e.target.closest("[data-media-layout]");
    if (layoutBtn && layoutBtn.tagName === "BUTTON") {
      e.preventDefault();
      e.stopPropagation();
      const block = layoutBtn.closest(".folio-media-block");
      const nextLayout = layoutBtn.getAttribute("data-media-layout");
      if (block && nextLayout && MEDIA_LAYOUTS.has(nextLayout)) {
        const prevLayout = block.getAttribute("data-media-layout") || "center";
        block.setAttribute("data-media-layout", nextLayout);
        // When entering float or over/behind-text from full width, set a comfortable default width
        const curW = Number(block.getAttribute("data-media-width")) || 0;
        if (
          (nextLayout === "float-left" || nextLayout === "float-right" || nextLayout === "over-text" || nextLayout === "behind-text") &&
          curW === 0
        ) {
          block.setAttribute("data-media-width", "340");
          block.style.width = "340px";
        }
        if (nextLayout === "over-text" || nextLayout === "behind-text") {
          if (prevLayout !== "over-text" && prevLayout !== "behind-text") {
            const parentRect = block.parentElement?.getBoundingClientRect();
            const blockRect = block.getBoundingClientRect();
            const initY = parentRect ? Math.max(0, Math.round(blockRect.top - parentRect.top)) : 24;
            const initX = 24;
            block.setAttribute("data-media-x", String(initX));
            block.setAttribute("data-media-y", String(initY));
          }
        } else {
          block.style.removeProperty("left");
          block.style.removeProperty("top");
          block.setAttribute("data-media-x", "0");
          block.setAttribute("data-media-y", "0");
        }
        // Re-render this block in place so drag handle & active states stay 100% in sync
        const kind = block.getAttribute("data-media-kind") || "file";
        const src = block.getAttribute("data-media-src") || "";
        const name = block.getAttribute("data-media-name") || block.getAttribute("data-media-alt") || "Anexo";
        const ext = getFileExtension(name) || getFileExtension(src);
        const meta = {
          name,
          width: Number(block.getAttribute("data-media-width")) || 0,
          layout: nextLayout,
          mode: block.getAttribute("data-media-mode") || (supportsMediaPreview(kind, ext) ? "preview" : "card"),
          x: Number(block.getAttribute("data-media-x")) || 0,
          y: Number(block.getAttribute("data-media-y")) || 0,
        };
        const tpl = document.createElement("template");
        tpl.innerHTML = buildMediaBlockHtml({ kind, rawLabel: serializeMediaMeta(meta, kind, ext), src }).trim();
        const nextEl = tpl.content.firstElementChild;
        if (nextEl) {
          const host = block.parentElement;
          block.replaceWith(nextEl);
          hydrateMediaElementsIn(host);
          persistMediaBlockMutation(nextEl);
        }
      }
      return;
    }

    // 1c. Toggle between Preview mode and Compact Card mode
    const toggleModeBtn = e.target.closest("[data-media-toggle-mode]");
    if (toggleModeBtn) {
      e.preventDefault();
      e.stopPropagation();
      const block = toggleModeBtn.closest(".folio-media-block");
      const nextMode = toggleModeBtn.getAttribute("data-media-toggle-mode");
      if (block && (nextMode === "preview" || nextMode === "card")) {
        const kind = block.getAttribute("data-media-kind") || "file";
        const src = block.getAttribute("data-media-src") || "";
        const name = block.getAttribute("data-media-name") || block.getAttribute("data-media-alt") || "Anexo";
        const ext = getFileExtension(name) || getFileExtension(src);
        const meta = {
          name,
          width: Number(block.getAttribute("data-media-width")) || 0,
          layout: block.getAttribute("data-media-layout") || "center",
          mode: nextMode,
          x: Number(block.getAttribute("data-media-x")) || 0,
          y: Number(block.getAttribute("data-media-y")) || 0,
        };
        const tpl = document.createElement("template");
        tpl.innerHTML = buildMediaBlockHtml({ kind, rawLabel: serializeMediaMeta(meta, kind, ext), src }).trim();
        const nextEl = tpl.content.firstElementChild;
        if (nextEl) {
          const host = block.parentElement;
          block.replaceWith(nextEl);
          hydrateMediaElementsIn(host);
          persistMediaBlockMutation(nextEl);
        }
      }
      return;
    }

    // 2. Remove media button
    const removeBtn = e.target.closest("[data-media-remove]");
    if (removeBtn) {
      e.preventDefault();
      e.stopPropagation();
      const mediaEl = removeBtn.closest("[data-media-src]");
      if (mediaEl) {
        removeAttachmentFromActiveNote(
          mediaEl.getAttribute("data-media-src") || "",
          mediaEl.getAttribute("data-att-id") || ""
        );
      }
      return;
    }

    // 3. Download media button
    const dlBtn = e.target.closest("[data-media-download]");
    if (dlBtn) {
      e.preventDefault();
      e.stopPropagation();
      const mediaEl = dlBtn.closest("[data-media-src]");
      const attId = mediaEl?.getAttribute("data-att-id");
      const name = mediaEl?.getAttribute("data-media-name") || mediaEl?.getAttribute("data-media-alt") || attId;
      if (attId) exportAttachmentById(attId, name);
      return;
    }

    // 4. Open image lightbox or embedded PDF/Document viewer
    const openTrigger = e.target.closest("[data-media-open]");
    if (openTrigger) {
      e.preventDefault();
      e.stopPropagation();
      const mediaEl = openTrigger.closest("[data-media-src]");
      if (mediaEl) {
        openMediaViewer({
          kind: openTrigger.getAttribute("data-media-open") || mediaEl.getAttribute("data-media-kind") || "file",
          src: mediaEl.getAttribute("data-media-src") || "",
          name: mediaEl.getAttribute("data-media-name") || mediaEl.getAttribute("data-media-alt") || "Arquivo",
          attId: mediaEl.getAttribute("data-att-id") || "",
        });
      }
      return;
    }

    const wiki = e.target.closest("[data-wikilink]");
    if (wiki) {
      e.preventDefault();
      e.stopPropagation();
      openOrCreateWikiLinkedNote(wiki.getAttribute("data-wikilink"));
      return;
    }
    const ext = e.target.closest("[data-extlink]");
    if (ext) {
      e.preventDefault();
      e.stopPropagation();
      openExternalUrlSafe(ext.getAttribute("data-extlink"));
    }
  };
  initMediaDragGuard();
  els.richEditor?.addEventListener("click", handleNoteLinkClick);
  els.liveEditor?.addEventListener("click", handleNoteLinkClick);
  els.markdownPreview?.addEventListener("click", handleNoteLinkClick);

  els.btnFormatBar?.addEventListener("click", () => {
    const next = !state.config.show_format_bar;
    patchConfig({ show_format_bar: next });
  });

  els.btnToolsHandle.addEventListener("click", () => {
    patchConfig({ show_format_bar: true });
  });

  const closeAllQaSubbars = (exceptId = null) => {
    els.formatBar?.querySelectorAll(".qa-subbar-group").forEach((grp) => {
      const id = grp.getAttribute("data-subbar");
      if (id === exceptId) return;
      grp.setAttribute("data-open", "false");
      grp.querySelector(".qa-sub-trigger")?.setAttribute("aria-expanded", "false");
    });
  };

  els.formatBar?.addEventListener("click", (e) => {
    const trigger = e.target.closest("[data-sub-toggle]");
    if (!trigger) return;
    e.stopPropagation();
    els.qaLayoutMenu.hidden = true;
    els.btnQaLayout.setAttribute("aria-expanded", "false");
    const subId = trigger.getAttribute("data-sub-toggle");
    const grp = trigger.closest(".qa-subbar-group");
    if (!grp) return;
    const willOpen = grp.getAttribute("data-open") !== "true";
    closeAllQaSubbars(willOpen ? subId : null);
    if (willOpen) placeQaTray(grp);
    grp.setAttribute("data-open", String(willOpen));
    trigger.setAttribute("aria-expanded", String(willOpen));
  });

  document.addEventListener("click", (e) => {
    if (!els.formatBar?.contains(e.target)) {
      closeAllQaSubbars();
    }
  });

  els.btnQaRetract.addEventListener("click", () => {
    closeAllQaSubbars();
    els.qaLayoutMenu.hidden = true;
    els.btnQaLayout.setAttribute("aria-expanded", "false");
    if (state.config.show_format_bar) {
      patchConfig({ show_format_bar: false });
    } else {
      syncQuickActionsUI();
    }
  });

  els.btnQaDock.addEventListener("click", async () => {
    closeAllQaSubbars();
    await patchConfig({ toolbar_docked: !state.config.toolbar_docked });
    syncQuickActionsUI();
  });

  els.btnQaLayout.addEventListener("click", (e) => {
    e.stopPropagation();
    closeTextColorPopover();
    const open = els.qaLayoutMenu.hidden;
    els.qaLayoutMenu.hidden = !open;
    els.btnQaLayout.setAttribute("aria-expanded", String(open));
    if (open) {
      positionFloatingPopover(els.qaLayoutMenu, els.btnQaLayout);
    }
  });

  els.qaLayoutMenu.addEventListener("click", (e) => {
    const item = e.target.closest("[data-pick-layout]");
    if (!item) return;
    const layout = item.getAttribute("data-pick-layout");
    els.qaLayoutMenu.hidden = true;
    els.btnQaLayout.setAttribute("aria-expanded", "false");
    patchConfig({ toolbar_layout: layout });
    const meta = TOOLBAR_LAYOUTS.find((l) => l.id === layout);
    if (meta) showToast(`Layout alterado para ${meta.name}.`);
  });

  els.btnFavNote.addEventListener("click", toggleFavoriteActive);
  els.btnPinNote.addEventListener("click", togglePinActive);
  els.btnLockNote.addEventListener("click", handleToggleLockNote);
  els.btnTrashNote.addEventListener("click", trashActiveNote);

  els.btnMoreMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleMoreMenu();
  });

  els.moreMenu.addEventListener("click", async (e) => {
    const item = e.target.closest("[data-menu-action]");
    if (!item || !state.activeNote) return;
    closeMoreMenu();
    const action = item.dataset.menuAction;

    switch (action) {
      case "calendar-date":
        openCalendarDateModal(state.activeNote.id, state.activeNote.calendar_date);
        break;
      case "spellcheck-note":
        correctActiveNoteSpelling();
        break;
      case "spellcheck-settings":
        toggleSettings(true, "sec-typography");
        break;
      case "toggle-md-preview":
        state.mdPreview = !state.mdPreview;
        renderActiveView();
        break;
      case "pick-icon":
        openIconPicker();
        break;
      case "export-pdf":
        await exportActiveNoteAsPdf();
        break;
      case "properties":
        await openNotePropertiesModal(state.activeNote.id);
        break;
      case "move-folder":
        openMoveNoteModal(state.activeNote.id, state.activeNote.folder);
        break;
      case "duplicate":
        await duplicateNoteById(state.activeNote.id);
        break;
      case "copy-md": {
        if (state.activeNote.locked && !state.activeNote.unlocked) {
          showToast("Desbloqueie a nota antes de copiar.");
          return;
        }
        const md = `# ${state.activeNote.title}\n\n${els.editorBody.value}`;
        try {
          await navigator.clipboard.writeText(md);
          showToast("Markdown copiado para a área de transferência.");
        } catch {
          showToast("Não foi possível acessar a área de transferência.");
        }
        break;
      }
      case "export-md": {
        await flushSave();
        try {
          const res = await invoke("export_note", { id: state.activeNote.id });
          if (res.exported) showToast("Nota exportada com sucesso.");
        } catch (err) {
          showToast(err.message);
        }
        break;
      }
      case "reveal-folder":
        invoke("reveal_storage_dir").catch((err) => showToast(err.message));
        break;
    }
  });

  document.addEventListener("click", (e) => {
    if (!els.moreMenu.hidden && !e.target.closest(".menu-anchor")) closeMoreMenu();
    if (els.noteColorMenu && !els.noteColorMenu.hidden && !e.target.closest(".menu-anchor")) {
      closeNoteColorMenu();
    }
    if (
      els.sidebarFilterPopover &&
      !els.sidebarFilterPopover.hidden &&
      !e.target.closest(".sidebar-filter-anchor")
    ) {
      closeSidebarFilterPopover();
    }
    if (!els.noteContextMenu.hidden && !e.target.closest("#note-context-menu, .ft-th-menu")) {
      closeNoteContextMenu();
    }
    if (
      !els.qaLayoutMenu.hidden &&
      !els.qaLayoutMenu.contains(e.target) &&
      !els.btnQaLayout?.contains(e.target)
    ) {
      closeQaLayoutMenu();
    }
  });

  els.btnAlwaysOnTop.addEventListener("click", () => {
    patchConfig({ always_on_top: !state.config.always_on_top });
  });
  els.btnSettings.addEventListener("click", () => toggleSettings());
  $("btn-close-settings-modal")?.addEventListener("click", () => toggleSettings(false));
  els.settingsView?.addEventListener("click", (e) => {
    if (e.target === els.settingsView) toggleSettings(false);
  });

  // Search
  els.searchInput.addEventListener("input", () => {
    state.search = els.searchInput.value;
    els.btnClearSearch.hidden = state.search.length === 0;
    renderNotesList();
  });
  els.btnClearSearch.addEventListener("click", () => {
    els.searchInput.value = "";
    state.search = "";
    els.btnClearSearch.hidden = true;
    renderNotesList();
    els.searchInput.focus();
  });

  document.querySelectorAll(".collection-tab").forEach((btn) => {
    btn.addEventListener("click", () => setCollection(btn.dataset.collection));
  });

  els.btnEmptyTrash.addEventListener("click", confirmEmptyTrash);
  els.btnRestoreActive.addEventListener("click", () => {
    if (state.activeNote) restoreNoteById(state.activeNote.id);
  });
  els.btnDeleteActive.addEventListener("click", () => {
    if (state.activeNote) confirmPermanentDelete(state.activeNote.id);
  });

  // Editor typing
  els.editorTitle.addEventListener("input", () => {
    if (!state.activeNote) return;
    state.activeNote.title = els.editorTitle.value;
    syncEditorTitleFx(els.editorTitle.value, { animate: true, noteId: state.activeNote.id });
    const activeCardTitle = els.notesList?.querySelector(
      `.note-card[data-note-id="${CSS.escape(state.activeNote.id)}"] .note-item-title`
    );
    if (activeCardTitle) {
      activeCardTitle.textContent = state.activeNote.title || "Nota sem título";
    }
    renderTopBreadcrumb();
    renderTopTabs();
    scheduleSave();
  });

  ["scroll", "keyup", "click"].forEach((evt) => {
    els.editorTitle.addEventListener(evt, () => {
      if (els.editorTitleFx) els.editorTitleFx.scrollLeft = els.editorTitle.scrollLeft;
    });
  });

  els.editorTitle.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      focusCurrentEditorSurface();
    }
  });

  // Rich Editor (Mode 1: Word-like WYSIWYG without symbols)
  if (els.richEditor) {
    els.richEditor.addEventListener("input", () => {
      syncRichEditorToNote();
    });
    els.richEditor.addEventListener("change", (e) => {
      if (e.target.tagName === "INPUT" && e.target.type === "checkbox") {
        const li = e.target.closest("li.task-item");
        if (li) {
          handleChecklistToggle(li, e.target.checked);
          return;
        }
        if (e.target.classList.contains("ft-cell-check")) {
          handleTableCheckChange(e.target);
          return;
        }
        syncRichEditorToNote();
      }
    });
    els.richEditor.addEventListener("keydown", (e) => {
      if (e.key === "Backspace" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const sel = window.getSelection();
        if (sel && sel.isCollapsed && sel.rangeCount > 0) {
          const anchorEl =
            sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
          if (!anchorEl?.closest("table, .folio-code-block")) {
            const hasBlocks = Boolean(
              els.richEditor.querySelector("table, .folio-media-block, .folio-code-block, hr")
            );
            const bodyEmpty = !(els.richEditor.textContent || "").trim() && !hasBlocks;
            let atVeryStart = false;
            if (bodyEmpty) {
              atVeryStart = true;
            } else {
              try {
                const pre = document.createRange();
                pre.selectNodeContents(els.richEditor);
                pre.setEnd(sel.anchorNode, sel.anchorOffset);
                const firstBlk = els.richEditor.firstElementChild;
                const curBlk = anchorEl?.closest("p, div, h1, h2, h3, li, blockquote");
                if (
                  pre.toString().length === 0 &&
                  curBlk &&
                  curBlk === firstBlk &&
                  !(curBlk.textContent || "").trim()
                ) {
                  atVeryStart = true;
                }
              } catch {}
            }
            if (atVeryStart && els.editorTitle) {
              e.preventDefault();
              els.editorTitle.focus();
              const len = els.editorTitle.value.length;
              els.editorTitle.setSelectionRange(len, len);
              return;
            }
          }
        }
      }
      if (e.key === "Enter" && !e.shiftKey) {
        const sel = window.getSelection();
        const li = sel?.anchorNode?.parentElement?.closest("li.task-item");
        if (li) {
          e.preventDefault();
          const txtEl = li.querySelector(".task-text") || li;
          if (!(txtEl.textContent || "").trim()) {
            const p = document.createElement("p");
            p.innerHTML = "<br>";
            const ul = li.closest("ul");
            if (ul && ul.children.length <= 1) {
              ul.replaceWith(p);
            } else {
              ul?.after(p);
              li.remove();
            }
            placeCaretAtStart(p);
            syncRichEditorToNote();
            return;
          }
          const nextLi = document.createElement("li");
          nextLi.className = "task-item";
          nextLi.dataset.checked = "false";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.contentEditable = "false";
          const span = document.createElement("span");
          span.className = "task-text";
          span.innerHTML = "<br>";
          nextLi.append(cb, span);
          li.after(nextLi);
          placeCaretAtStart(span);
          syncRichEditorToNote();
        }
      }
    });
  }

  els.editorBody.addEventListener("input", () => {
    if (!state.activeNote) return;
    state.activeNote.content = els.editorBody.value;
    pushHistory(els.editorBody.value);
    autoResizeTextarea();
    updateWordMetrics(els.editorBody.value);
    renderDocumentOutline();
    scheduleSave();
  });

  els.editorBody.addEventListener("keydown", (e) => {
    if (
      e.key === "Backspace" &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.metaKey &&
      els.editorBody.selectionStart === 0 &&
      els.editorBody.selectionEnd === 0 &&
      !els.editorBody.value.trim() &&
      els.editorTitle
    ) {
      e.preventDefault();
      els.editorTitle.focus();
      const len = els.editorTitle.value.length;
      els.editorTitle.setSelectionRange(len, len);
      return;
    }
    if (e.key === "Tab" && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const ta = els.editorBody;
      ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end");
      pushHistory(ta.value);
      scheduleSave();
    }
  });

  els.formatBar.addEventListener("mousedown", (e) => {
    const btn = e.target.closest("[data-fmt]");
    if (btn) {
      e.preventDefault();
      captureRichSelectionIfInside();
    }
  });
  els.formatBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fmt]");
    if (btn) applyFormat(btn.dataset.fmt);
  });

  // Find-in-note
  els.findInput.addEventListener("input", () => computeFindMatches(false));
  els.findInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      stepFindMatch(e.shiftKey ? -1 : 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      leaveFindBar();
    }
  });
  els.findPrev.addEventListener("click", () => stepFindMatch(-1));
  els.findNext.addEventListener("click", () => stepFindMatch(1));
  els.findClose.addEventListener("click", leaveFindBar);

  // Unlock form
  els.unlockForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.activeNote) return;
    const pwd = els.unlockPassword.value;
    els.unlockError.hidden = true;
    try {
      await invoke("unlock_session", { password: pwd });
      state.vaultUnlocked = true;
      applyConfigToDOM();
      await selectNote(state.activeNote.id, true);
    } catch (err) {
      els.unlockError.textContent = err.message;
      els.unlockError.hidden = false;
      els.unlockPassword.select();
    }
  });

  // Settings — Hotkeys (Main Summon + Direct New Note)
  els.btnRecordHotkey.addEventListener("click", () => {
    if (state.recordingTarget === "main") stopHotkeyRecording();
    else startHotkeyRecording("main");
  });

  els.btnResetHotkey.addEventListener("click", async () => {
    stopHotkeyRecording();
    try {
      const res = await invoke("set_hotkey", { hotkey: "Ctrl+Alt+N" });
      state.config = res.config;
      applyConfigToDOM();
      showToast("Atalho principal restaurado para Ctrl+Alt+N.");
    } catch (err) {
      showToast(err.message);
    }
  });

  els.btnRecordNewHotkey.addEventListener("click", () => {
    if (state.recordingTarget === "new_note") stopHotkeyRecording();
    else startHotkeyRecording("new_note");
  });

  els.btnResetNewHotkey.addEventListener("click", async () => {
    stopHotkeyRecording();
    try {
      const res = await invoke("set_new_note_hotkey", { hotkey: "Alt+Shift+N" });
      state.config = res.config;
      applyConfigToDOM();
      showToast("Atalho de nova nota restaurado para Alt+Shift+N.");
    } catch (err) {
      showToast(err.message);
    }
  });

  els.cfgCreateOnHotkey.addEventListener("change", () =>
    patchConfig({ create_note_on_hotkey: els.cfgCreateOnHotkey.checked })
  );
  els.cfgHideEsc.addEventListener("change", () =>
    patchConfig({ hide_on_escape: els.cfgHideEsc.checked })
  );
  els.cfgHideBlur.addEventListener("change", () =>
    patchConfig({ hide_on_blur: els.cfgHideBlur.checked })
  );
  els.cfgAlwaysTop.addEventListener("change", () =>
    patchConfig({ always_on_top: els.cfgAlwaysTop.checked })
  );

  // Settings — Customization & Themes
  document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
    btn.addEventListener("click", () =>
      patchConfig({ theme: btn.getAttribute("data-theme-choice") })
    );
  });

  els.btnCreateTheme.addEventListener("click", openCreateThemeModal);

  document.querySelectorAll("[data-color-scope]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const scope = btn.getAttribute("data-color-scope");
      state.colorEditScope = scope;
      // When selecting individual Light or Dark editor, switch live preview to match so user sees edits immediately
      if (scope === "light" && state.config.resolved_dark) {
        patchConfig({ theme: "light" });
      } else if (scope === "dark" && !state.config.resolved_dark) {
        patchConfig({ theme: "dark" });
      } else {
        renderColorEditor();
      }
    });
  });

  els.btnResetColors.addEventListener("click", () => {
    patchConfig({ theme_overrides_light: null, theme_overrides_dark: null });
    showToast("Cores restauradas para o padrão do tema.");
  });

  document.querySelectorAll("[data-font-choice]").forEach((btn) => {
    btn.addEventListener("click", () =>
      patchConfig({ editor_font: btn.getAttribute("data-font-choice") })
    );
  });

  document.querySelectorAll("[data-uiscale-choice]").forEach((btn) => {
    btn.addEventListener("click", () =>
      patchConfig({ ui_scale: Number(btn.getAttribute("data-uiscale-choice")) })
    );
  });

  els.cfgFontSize.addEventListener("input", () => {
    const val = Number(els.cfgFontSize.value);
    els.valFontSize.textContent = `${val}\u00A0px`;
    document.documentElement.style.setProperty("--editor-font-size", `${val}px`);
  });
  els.cfgFontSize.addEventListener("change", () =>
    patchConfig({ font_size: Number(els.cfgFontSize.value) })
  );

  els.cfgLineHeight.addEventListener("input", () => {
    const val = Number(els.cfgLineHeight.value);
    els.valLineHeight.textContent = val.toFixed(2).replace(".", ",");
    document.documentElement.style.setProperty("--editor-line-height", String(val));
  });
  els.cfgLineHeight.addEventListener("change", () =>
    patchConfig({ line_height: Number(els.cfgLineHeight.value) })
  );

  document.querySelectorAll("[data-width-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.getAttribute("data-width-mode");
      const patch = { editor_width_mode: mode };
      if (mode === "wide" && (state.config?.line_width_ch || 0) < 90) {
        patch.line_width_ch = 98;
      } else if (mode === "focused" && (state.config?.line_width_ch || 0) > 74) {
        patch.line_width_ch = 70;
      }
      patchConfig(patch);
    });
  });

  els.cfgShowOutline.addEventListener("change", () =>
    patchConfig({ show_outline_panel: els.cfgShowOutline.checked })
  );

  els.cfgLineWidth.addEventListener("input", () => {
    const val = Number(els.cfgLineWidth.value);
    els.valLineWidth.textContent = `${val}\u00A0ch`;
    document.documentElement.style.setProperty("--editor-measure", `${val}ch`);
  });
  els.cfgLineWidth.addEventListener("change", () => {
    const val = Number(els.cfgLineWidth.value);
    const patch = { line_width_ch: val };
    if (state.config?.editor_width_mode === "full") {
      patch.editor_width_mode = "wide";
    }
    patchConfig(patch);
  });

  els.cfgShowTools.addEventListener("change", () =>
    patchConfig({ show_format_bar: els.cfgShowTools.checked })
  );
  els.cfgReduceMotion.addEventListener("change", () =>
    patchConfig({ reduce_motion: els.cfgReduceMotion.checked })
  );

  document.querySelectorAll("[data-list-style]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const style = btn.getAttribute("data-list-style");
      patchConfig({ note_list_style: style });
      showToast(
        style === "dividers"
          ? "Lista alterada para apenas divisórias."
          : "Lista alterada para formato de cards."
      );
    });
  });

  document.querySelectorAll("[data-sort-mode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const mode = btn.getAttribute("data-sort-mode");
      if (state.config) state.config.note_sort_mode = mode;
      renderNotesList();
      await patchConfig({ note_sort_mode: mode });
      renderNotesList();
    });
  });

  document.querySelectorAll("[data-display-mode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const mode = btn.getAttribute("data-display-mode");
      if (state.config) state.config.sidebar_display_mode = mode;
      renderNotesList();
      await patchConfig({ sidebar_display_mode: mode });
      renderNotesList();
    });
  });

  els.cfgSidebarHierarchy?.addEventListener("change", async () => {
    const val = els.cfgSidebarHierarchy.checked;
    if (state.config) state.config.sidebar_hierarchy = val;
    renderNotesList();
    await patchConfig({ sidebar_hierarchy: val });
    renderNotesList();
  });

  els.btnSidebarNewFolder?.addEventListener("click", () => openCreateFolderModal());
  els.btnSidebarSortMode?.addEventListener("click", async () => {
    const next = state.config?.note_sort_mode === "date" ? "recent" : "date";
    if (state.config) state.config.note_sort_mode = next;
    applyConfigToDOM(state.config);
    renderNotesList();
    await patchConfig({ note_sort_mode: next });
    renderNotesList();
  });
  els.btnSidebarDisplayMode?.addEventListener("click", async () => {
    const next = state.config?.sidebar_display_mode === "compact" ? "card" : "compact";
    if (state.config) state.config.sidebar_display_mode = next;
    applyConfigToDOM(state.config);
    renderNotesList();
    await patchConfig({ sidebar_display_mode: next });
    renderNotesList();
  });
  els.btnSidebarHierarchy?.addEventListener("click", async () => {
    const next = !(state.config?.sidebar_hierarchy !== false);
    if (state.config) state.config.sidebar_hierarchy = next;
    applyConfigToDOM(state.config);
    renderNotesList();
    await patchConfig({ sidebar_hierarchy: next });
    renderNotesList();
  });
  els.btnTreeNewFolder?.addEventListener("click", () => openCreateFolderModal());
  els.btnTreeNewNote?.addEventListener("click", () => {
    state.activeFolder = "";
    createNoteAndFocus({ forceBlank: true });
  });
  els.btnHomeNewFolderInline?.addEventListener("click", () => openCreateFolderModal());
  if (els.homeQuickSearch) {
    els.homeQuickSearch.addEventListener("input", () => {
      hubQuery = els.homeQuickSearch.value || "";
      renderHomepage();
    });
    els.homeQuickSearch.addEventListener("keydown", async (e) => {
      if (e.key === "Enter") {
        const title = (els.homeQuickSearch.value || "").trim();
        if (!title) return;
        e.preventDefault();
        hubQuery = "";
        els.homeQuickSearch.value = "";
        await createNoteAndFocus({ forceBlank: true, title });
      }
    });
  }
  if (els.homeView && typeof ResizeObserver !== "undefined") {
    const hubRo = new ResizeObserver(() => updateHubDensity());
    hubRo.observe(els.homeView);
  }

  document.querySelectorAll("[data-pinned-layout]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const layout = btn.getAttribute("data-pinned-layout");
      patchConfig({ pinned_layout: layout });
      renderNotesList();
    });
  });

  els.cfgSidebarExcerpts?.addEventListener("change", () => {
    patchConfig({ show_sidebar_excerpts: els.cfgSidebarExcerpts.checked });
  });

  els.cfgSidebarWidth?.addEventListener("input", () => {
    els.app?.classList.add("is-sidebar-resizing");
    const val = Number(els.cfgSidebarWidth.value);
    if (els.valSidebarWidth) els.valSidebarWidth.textContent = `${val}\u00A0px`;
    document.documentElement.style.setProperty("--sidebar-w", `${val}px`);
  });
  els.cfgSidebarWidth?.addEventListener("change", () => {
    els.app?.classList.remove("is-sidebar-resizing");
    patchConfig({ sidebar_width: Number(els.cfgSidebarWidth.value) });
  });

  els.cfgOpenHomepage?.addEventListener("change", () => {
    patchConfig({ open_homepage_on_new: els.cfgOpenHomepage.checked });
  });

  // Settings — Storage & Security
  els.btnPickFolder.addEventListener("click", () => pickStorageFolder());

  els.btnOpenFolder.addEventListener("click", () => {
    invoke("reveal_storage_dir").catch((err) => showToast(err.message));
  });

  els.cfgAutosave.addEventListener("change", () =>
    patchConfig({ autosave_ms: Number(els.cfgAutosave.value) })
  );

  els.btnExportBackup.addEventListener("click", async () => {
    await flushSave();
    try {
      const res = await invoke("export_backup");
      if (res.exported) showToast("Backup local salvo com sucesso.");
    } catch (err) {
      showToast(err.message);
    }
  });

  bindAccountSettings();
  if (els.btnSyncNow) {
    els.btnSyncNow.addEventListener("click", runManualSync);
  }
  if (els.btnSyncLogout) {
    els.btnSyncLogout.addEventListener("click", runSyncLogout);
  }
  if (els.cfgSyncAuto) {
    els.cfgSyncAuto.addEventListener("change", () =>
      patchConfig({ sync_auto: els.cfgSyncAuto.checked })
    );
  }
  if (els.btnSyncStatus) {
    els.btnSyncStatus.addEventListener("click", () => {
      if (state.config?.sync_logged_in) {
        runManualSync();
      } else {
        openAccountSettings();
      }
    });
  }

  els.btnManageVault.addEventListener("click", () => openVaultSetupModal());
  els.btnLockNow.addEventListener("click", async () => {
    await flushSave();
    await invoke("lock_session");
    state.vaultUnlocked = false;
    if (state.activeNote && state.activeNote.locked) {
      state.activeNote.unlocked = false;
      state.activeNote.content = "";
    }
    applyConfigToDOM();
    renderActiveView();
    showToast("Sessão do cofre bloqueada.");
  });

  els.cfgAutoLock.addEventListener("change", () =>
    patchConfig({ auto_lock_on_hide: els.cfgAutoLock.checked })
  );
  els.cfgStartup.addEventListener("change", () =>
    patchConfig({ launch_at_startup: els.cfgStartup.checked })
  );
  els.cfgTrayClose.addEventListener("change", () =>
    patchConfig({ minimize_to_tray_on_close: els.cfgTrayClose.checked })
  );
  els.cfgStartMin.addEventListener("change", () =>
    patchConfig({ start_minimized: els.cfgStartMin.checked })
  );

  els.modalClose.addEventListener("click", closeModal);
  els.modalBackdrop.addEventListener("click", (e) => {
    if (e.target === els.modalBackdrop) closeModal();
  });

  // In-app keyboard shortcuts
  document.addEventListener("keydown", async (e) => {
    if (await handleHotkeyRecorderKeydown(e)) return;

    // Close media viewer or icon picker on Escape first
    if (e.key === "Escape") {
      if (els.mediaViewerBackdrop && !els.mediaViewerBackdrop.hidden) {
        e.preventDefault();
        closeMediaViewer();
        return;
      }
      if (els.iconPickerBackdrop && !els.iconPickerBackdrop.hidden) {
        e.preventDefault();
        closeIconPicker();
        return;
      }
    }

    if (!els.modalBackdrop.hidden) return;
    if (els.mediaViewerBackdrop && !els.mediaViewerBackdrop.hidden) return;
    if (els.iconPickerBackdrop && !els.iconPickerBackdrop.hidden) return;

    // Match user-configured Custom Hotkey Rules inside the app
    const pressedCombo = eventToHotkeyCombo(e);
    if (pressedCombo) {
      const matchedRule = (state.config?.custom_hotkeys || []).find(
        (r) => (r.hotkey || "").toLowerCase() === pressedCombo.toLowerCase()
      );
      if (matchedRule) {
        e.preventDefault();
        await executeCustomHotkeyRule(matchedRule);
        return;
      }
    }

    // Alt+1..Alt+6 opens pinned block slots 1..6 directly
    if (e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey && /^Digit[1-6]$/.test(e.code || "")) {
      e.preventDefault();
      await executeCustomHotkeyRule({ action: "pinned_slot", target: e.code.slice(5) });
      return;
    }

    if (e.altKey && !e.ctrlKey && e.key === "ArrowLeft") {
      e.preventDefault();
      navigateHistory(-1);
      return;
    }
    if (e.altKey && !e.ctrlKey && e.key === "ArrowRight") {
      e.preventDefault();
      navigateHistory(1);
      return;
    }

    const ctrl = e.ctrlKey && !e.altKey;
    const key = e.key.toLowerCase();

    if (ctrl && !e.shiftKey && key === "w") {
      e.preventDefault();
      await closeActiveNoteToHub();
      return;
    }
    if (ctrl && key === "g" && (state.selectedIds.size > 0 || state.selectedTabIds.size > 0)) {
      e.preventDefault();
      groupSelectedNotesIntoNewFolder();
      return;
    }
    if (ctrl && key === "n") { e.preventDefault(); await createNoteAndFocus(); return; }
    if (ctrl && e.key === ",") { e.preventDefault(); toggleSettings(); return; }
    if (ctrl && e.key === "\\") {
      e.preventDefault();
      patchConfig({ sidebar_open: !state.config.sidebar_open });
      return;
    }
    if (ctrl && key === "k") {
      e.preventDefault();
      if (state.view === "settings") {
        els.settingsSearchInput.focus();
        els.settingsSearchInput.select();
        return;
      }
      const searchWrap = $("sidebar-search-wrap");
      if (searchWrap && !searchWrap.hidden && state.config.sidebar_open) {
        if (typeof closeSidebarSearch === "function") closeSidebarSearch(true);
        els.searchInput?.blur();
      } else {
        if (!state.config.sidebar_open) await patchConfig({ sidebar_open: true });
        if (typeof openSidebarSearch === "function") openSidebarSearch();
        else {
          els.searchInput.focus();
          els.searchInput.select();
        }
      }
      return;
    }
    if (ctrl && !e.shiftKey && key === "f" && state.view === "settings") {
      e.preventDefault();
      els.settingsSearchInput.focus();
      els.settingsSearchInput.select();
      return;
    }
    if (ctrl && !e.shiftKey && key === "f" && canEditActiveNote()) {
      e.preventDefault();
      openFindBar();
      return;
    }
    if (ctrl && e.shiftKey && key === "d" && canEditActiveNote()) {
      e.preventDefault();
      toggleDrawMode();
      return;
    }
    if (state.drawMode && canEditActiveNote()) {
      const inInput =
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA";
      if (!inInput) {
        if (ctrl && !e.shiftKey && key === "z") { e.preventDefault(); inkUndo(); return; }
        if ((ctrl && key === "y") || (ctrl && e.shiftKey && key === "z")) { e.preventDefault(); inkRedo(); return; }
        if (!ctrl && !e.altKey && !e.shiftKey) {
          const toolKeys = {
            p: "pen",
            h: "highlighter",
            l: "line",
            a: "arrow",
            r: "rect",
            o: "ellipse",
            e: "eraser",
          };
          if (toolKeys[key]) {
            e.preventDefault();
            state.drawTool = toolKeys[key];
            syncDrawModeUI();
            return;
          }
        }
      }
    }
    if (canEditActiveNote() && !state.drawMode) {
      const ae = document.activeElement;
      const inSmallInput =
        ae && (ae.tagName === "INPUT" || ae.tagName === "SELECT") && ae !== els.editorBody;
      if (!inSmallInput) {
        if (ctrl && !e.shiftKey && key === "z") {
          e.preventDefault();
          applyHistoryStep(-1);
          return;
        }
        if ((ctrl && key === "y") || (ctrl && e.shiftKey && key === "z")) {
          e.preventDefault();
          applyHistoryStep(1);
          return;
        }
      }
    }
    if (ctrl && e.shiftKey && key === "f" && canEditActiveNote()) {
      e.preventDefault();
      patchConfig({ show_format_bar: !state.config.show_format_bar });
      return;
    }
    if (ctrl && e.shiftKey && key === "o" && state.view === "editor") {
      e.preventDefault();
      patchConfig({ show_outline_panel: !state.config.show_outline_panel });
      return;
    }
    if (ctrl && key === "s") {
      e.preventDefault();
      await flushSave();
      showToast("Nota salva localmente.");
      return;
    }
    if (ctrl && key === "e" && canEditActiveNote()) {
      e.preventDefault();
      if (state.editorMode === "markdown") {
        state.mdPreview = !state.mdPreview;
      } else if (state.editorMode === "rich") {
        state.editorMode = "live";
      } else {
        state.editorMode = "rich";
      }
      renderActiveView();
      return;
    }
    if (ctrl && e.shiftKey && key === "p") { e.preventDefault(); await togglePinActive(); return; }
    if (ctrl && e.shiftKey && key === "c" && !window.getSelection()?.toString()) {
      e.preventDefault();
      await openOrCreateCalendarNoteForDate(getTodayDateKey());
      return;
    }
    if (ctrl && !e.shiftKey && key === "l" && state.view === "editor") {
      e.preventDefault();
      await handleToggleLockNote();
      return;
    }
    if (ctrl && e.shiftKey && key === "t") {
      e.preventDefault();
      patchConfig({ always_on_top: !state.config.always_on_top });
      return;
    }
    if (ctrl && e.key === "Backspace" && state.view === "editor" && state.activeNote) {
      const inEditor =
        document.activeElement === els.editorBody ||
        document.activeElement === els.editorTitle ||
        document.activeElement === els.richEditor ||
        els.richEditor?.contains(document.activeElement) ||
        els.liveEditor?.contains(document.activeElement);
      if (e.shiftKey || !inEditor) {
        e.preventDefault();
        await trashActiveNote();
        return;
      }
    }
    if (
      ctrl &&
      (document.activeElement === els.editorBody ||
        document.activeElement === els.richEditor ||
        els.richEditor?.contains(document.activeElement) ||
        els.liveEditor?.contains(document.activeElement))
    ) {
      if (key === "b") { e.preventDefault(); applyFormat("bold"); return; }
      if (key === "i") { e.preventDefault(); applyFormat("italic"); return; }
      if (e.shiftKey && key === "x") { e.preventDefault(); applyFormat("strike"); return; }
    }

    if (e.key === "Escape") {
      if (!els.qaLayoutMenu.hidden) {
        els.qaLayoutMenu.hidden = true;
        els.btnQaLayout.setAttribute("aria-expanded", "false");
        return;
      }
    const openSub = els.formatBar?.querySelector('.qa-subbar-group[data-open="true"]');
    if (openSub) { closeAllQaSubbars(); return; }
      if (!els.noteContextMenu.hidden) { closeNoteContextMenu(); return; }
      if (!els.moreMenu.hidden) { closeMoreMenu(); return; }
      if (!els.findBar.hidden) { leaveFindBar(); return; }
      if (state.drawMode) { setDrawMode(false); return; }
      if (state.selectMode || state.selectedIds.size > 0) { clearNoteSelection(); return; }
      if (state.view === "settings") {
        if (state.settingsSearch.trim()) {
          state.settingsSearch = "";
          els.settingsSearchInput.value = "";
          renderSettingsViewState();
          return;
        }
        toggleSettings(false);
        return;
      }
      if (document.activeElement === els.searchInput && els.searchInput.value) {
        els.btnClearSearch.click();
        return;
      }
      if (state.config?.hide_on_escape) {
        await flushSave();
        invoke("window_action", { action: "hide" });
      }
    }
  });
}

// ============================================================================
// Nota Geral (Central To-dos & Tables) & Modo Calendário (Daily Notes + Backup)
// ============================================================================

const CALENDAR_FOLDER = "Calendário";
const PT_MONTHS_SHORT = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const PT_MONTHS_LONG = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function getTodayDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatCalendarDateParts(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ""));
  if (!m) return { year: "", monthShort: "", day: "" };
  const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return {
    year: m[1],
    monthShort: PT_MONTHS_SHORT[monthIdx],
    monthLong: PT_MONTHS_LONG[monthIdx],
    day: String(Number(m[3])),
    dayPad: m[3],
  };
}

function formatCalendarDateLong(dateStr) {
  const p = formatCalendarDateParts(dateStr);
  if (!p.day) return String(dateStr || "");
  return `${p.day} de ${p.monthLong.toLowerCase()} de ${p.year}`;
}

function isPrimaryNoteAvailable(primaryId) {
  if (!primaryId) return false;
  return state.notes.some((x) => x.id === primaryId);
}

/**
 * Returns active calendar notes deduplicated so backup copies in `Calendário`
 * stay hidden while their primary note exists (even in the trash, so deleting a
 * note removes it from the calendar), and serve as fallback if it goes missing.
 */
function getEffectiveCalendarNotes() {
  return state.notes
    .filter((n) => {
      if (n.trashed || !n.calendar_date) return false;
      if (n.calendar_backup_of && isPrimaryNoteAvailable(n.calendar_backup_of)) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const dateCmp = String(b.calendar_date || "").localeCompare(String(a.calendar_date || ""));
      if (dateCmp !== 0) return dateCmp;
      // Prefer primary notes outside Calendário over primary in Calendário over backup fallback
      const rank = (n) => {
        if (n.calendar_backup_of) return 2;
        if ((n.folder || "") !== CALENDAR_FOLDER) return 0;
        return 1;
      };
      const rCmp = rank(a) - rank(b);
      if (rCmp !== 0) return rCmp;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
}

function getEffectiveCalendarNotesForDate(dateStr) {
  return getEffectiveCalendarNotes().filter((n) => n.calendar_date === dateStr);
}

function resolveCalendarNoteForDate(dateStr) {
  const candidates = getEffectiveCalendarNotesForDate(dateStr);
  return candidates[0] || null;
}

function getPreferredCalendarSaveFolder() {
  const raw = state.config?.calendar_save_folder;
  if (raw === undefined || raw === null) return CALENDAR_FOLDER;
  return String(raw);
}

function hasTypedContent(note, title, text) {
  const body = String(text || "")
    .replace(/<br\s*\/?>|&nbsp;/gi, "")
    .replace(/[\s\u200B\uFEFF]/g, "");
  const typedTitle = String(title || "").trim();
  const strokes = state.inkNoteId === note.id ? state.ink?.strokes?.length : 0;
  return Boolean(body || strokes || (typedTitle && typedTitle !== note.defaultTitle));
}

/** Writes an in-memory day note to disk, keeping the same object so the editor is untouched. */
function materializeDraft(note) {
  if (!note.isDraft) return Promise.resolve(note);
  note.creating ??= (async () => {
    const { title, content } = note;
    const res = await rawInvoke("create_note", {
      title,
      content,
      calendar_date: note.calendar_date,
      ...(note.folder ? { folder: note.folder } : {}),
    });
    const latest = { title: note.title, content: note.content };
    Object.assign(note, res.note, latest, { isDraft: false, fromDraft: true });
    state.notes = res.notes;
    state.folders = res.folders || state.folders;
    state.stats = res.stats || state.stats;
    if (state.inkNoteId === note.draftId) state.inkNoteId = note.id;
    if (state.activeNote === note) {
      ensureNoteInTabs(note.id);
      if (els.toolbarDocActions) els.toolbarDocActions.hidden = false;
      pushNavHistory();
    }
    renderFoldersStrip();
    renderNotesList();
    renderTopTabs();
    renderRightCalendar();
  })().finally(() => {
    note.creating = null;
  });
  return note.creating.then(() => note);
}

/** A day note created in this session and emptied again is not kept. */
async function discardEmptyDayNote(nextId = null) {
  const note = state.activeNote;
  if (!note?.fromDraft || note.id === nextId || note.trashed || note.locked) return;
  if (note.favorite || note.pinned || note.icon || note.color) return;
  const text = extractInkFromMarkdown(note.content || "").text;
  if (hasTypedContent(note, note.title, text)) return;
  note.fromDraft = false;
  try {
    let res = await rawInvoke("delete_permanent", { id: note.id });
    const backupId = `calbak_${note.id}`;
    if (res.notes.some((n) => n.id === backupId)) {
      res = await rawInvoke("delete_permanent", { id: backupId });
    }
    state.notes = res.notes;
    state.stats = res.stats || state.stats;
    state.openTabIds = state.openTabIds.filter((id) => id !== note.id);
    if (state.activeNote === note) state.activeNote = null;
    renderStorageStats();
  } catch (err) {
    showToast(err.message);
  }
}

/** Opens a blank day note with the cursor in the body. Nothing is saved until the user types. */
async function createCalendarNoteForDate(dateStr) {
  const targetDate = dateStr || getTodayDateKey();
  await flushSave();
  if (!(state.activeNote?.isDraft && state.activeNote.calendar_date === targetDate)) {
    await discardEmptyDayNote();
    const pretty = formatCalendarDateLong(targetDate);
    const title = pretty.charAt(0).toUpperCase() + pretty.slice(1);
    const id = `${DRAFT_PREFIX}${targetDate}-${Date.now()}`;
    const now = new Date().toISOString();
    state.activeNote = {
      id,
      draftId: id,
      isDraft: true,
      defaultTitle: title,
      title,
      content: "",
      folder: getPreferredCalendarSaveFolder(),
      calendar_date: targetDate,
      calendar_backup_of: null,
      favorite: false,
      pinned: false,
      locked: false,
      unlocked: true,
      trashed: false,
      color: null,
      icon: null,
      created_at: now,
      updated_at: now,
    };
    state.dirty = false;
    state.lastSavedAt = null;
    state.inkNoteId = null;
    resetHistory("");
  }
  if (state.collection === "trash") setCollection("all");
  state.view = "editor";
  state.showHomepage = false;
  state.drawMode = false;
  state.editorMode = state.config?.default_editor_mode || state.editorMode || "rich";
  state.mdPreview = false;
  state.liveActiveLine = 0;
  state.calendarSelectedDate = targetDate;
  renderNotesList();
  renderActiveView();
  renderTopTabs();
  requestAnimationFrame(() => focusCurrentEditorSurface());
}

async function openOrCreateCalendarNoteForDate(dateStr) {
  const targetDate = dateStr || getTodayDateKey();
  state.calendarSelectedDate = targetDate;
  const parts = targetDate.split("-").map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    state.calendarViewYear = parts[0];
    state.calendarViewMonth = parts[1] - 1;
  }

  const resolved = resolveCalendarNoteForDate(targetDate);
  if (resolved) {
    await selectNote(resolved.id, true);
    if (resolved.calendar_backup_of) {
      showToast("Nota principal indisponível — abrindo cópia de backup do Calendário.");
    }
    renderRightCalendar();
    return;
  }
  await createCalendarNoteForDate(targetDate);
}

function openCalendarDateModal(noteId, currentDate) {
  const defaultVal = currentDate || getTodayDateKey();
  openModal({
    title: currentDate ? "Data da nota no Calendário" : "Vincular nota a uma data",
    bodyHtml: `
      <div class="field-block">
        <label for="cal-date-input" class="field-label">Data vinculada</label>
        <input type="date" id="cal-date-input" class="text-input" value="${escapeHtml(defaultVal)}">
        <p class="field-hint">Notas vinculadas a datas aparecem no Calendário da barra direita e exibem o quadrado da data na lista.</p>
      </div>
    `,
    confirmLabel: "Salvar data",
    extraAction: currentDate
      ? {
          label: "Remover data",
          className: "btn-ghost",
          onClick: async () => {
            try {
              const res = await invoke("set_calendar_date", { id: noteId, calendar_date: null });
              state.notes = res.notes || state.notes;
              state.folders = res.folders || state.folders;
              state.stats = res.stats || state.stats;
              if (state.activeNote?.id === noteId) {
                state.activeNote.calendar_date = null;
              }
              renderNotesList();
              renderActiveView();
              showToast("Vínculo de data removido.");
            } catch (err) {
              showToast(err.message);
            }
          },
        }
      : null,
    onOpen: () => $("cal-date-input")?.focus(),
    onConfirm: async () => {
      const val = ($("cal-date-input")?.value || "").trim();
      if (!val) return;
      try {
        const res = await invoke("set_calendar_date", { id: noteId, calendar_date: val });
        state.notes = res.notes || state.notes;
        state.folders = res.folders || state.folders;
        state.stats = res.stats || state.stats;
        if (state.activeNote?.id === noteId) {
          state.activeNote.calendar_date = res.meta?.calendar_date || val;
        }
        renderNotesList();
        renderActiveView();
        showToast(`Nota vinculada a ${formatCalendarDateLong(val)}.`);
      } catch (err) {
        showToast(err.message);
      }
    },
  });
}

function buildGeneralNoteTemplateContent() {
  return [
    "Centralize aqui todos os seus **to-dos gerais** e acompanhamentos de todos os temas.",
    "",
    "## Visão geral por tema",
    "| Tema | Tarefa | Prioridade | Status |",
    "| --- | --- | --- | --- |",
    "| Trabalho | Revisar metas da semana | Alta | Em andamento |",
    "| Pessoal | Organizar pendências | Média | Pendente |",
    "| Estudos | Ler documentação | Baixa | Pendente |",
    "",
    "## Trabalho",
    "- [ ] Definir prioridades da semana",
    "- [ ] Revisar entregas pendentes",
    "",
    "## Pessoal",
    "- [ ] Planejar compromissos do mês",
    "",
    "## Estudos & Projetos",
    "- [ ] Consolidar anotações importantes",
    "",
  ].join("\n");
}

async function setGeneralNoteId(noteId) {
  await patchConfig({ general_note_id: noteId || null });
  renderNotesList();
  renderActiveView();
  syncGeneralNoteSettingsUI();
  if (noteId) {
    const meta = state.notes.find((n) => n.id === noteId);
    showToast(`“${meta?.title || "Nota"}” definida como Nota Geral.`);
  } else {
    showToast("Nota Geral removida.");
  }
}

async function createAndSetGeneralNote() {
  await createNoteAndFocus({
    forceBlank: true,
    folder: "",
    title: "Nota Geral",
    icon: "icon:list-checks",
    content: buildGeneralNoteTemplateContent(),
  });
  if (state.activeNote?.id) {
    await patchConfig({ general_note_id: state.activeNote.id });
    renderNotesList();
    renderActiveView();
    syncGeneralNoteSettingsUI();
    showToast("Nota Geral criada e pronta para organizar seus to-dos.");
  }
}

function openPickOrCreateGeneralNoteModal() {
  const activeNotes = state.notes.filter((n) => !n.trashed && !n.calendar_backup_of);
  const currentId = state.config?.general_note_id || "";
  const optionsHtml = activeNotes
    .map(
      (n) =>
        `<option value="${escapeHtml(n.id)}"${n.id === currentId ? " selected" : ""}>${escapeHtml(
          n.title || "Nota sem título"
        )}${n.folder ? ` (${escapeHtml(n.folder)})` : ""}</option>`
    )
    .join("");

  openModal({
    title: "Definir Nota Geral",
    bodyHtml: `
      <p class="field-hint" style="margin-bottom:16px">A Nota Geral fica a 1 clique de distância em qualquer tela (ou via <kbd>Ctrl+Shift+G</kbd>) para centralizar tabelas e to-dos de todos os temas.</p>
      ${
        activeNotes.length > 0
          ? `<div class="field-block">
              <label for="pick-general-note-select" class="field-label">Escolher uma nota existente</label>
              <select id="pick-general-note-select" class="select-input" style="width:100%">
                ${optionsHtml}
              </select>
            </div>`
          : `<p class="field-hint">Você ainda não tem notas ativas. Clique em “Criar Nota Geral” para começar com um modelo pronto de tabelas e to-dos.</p>`
      }
    `,
    confirmLabel: activeNotes.length > 0 ? "Definir selecionada" : "Criar Nota Geral",
    extraAction:
      activeNotes.length > 0
        ? {
            label: "Criar nova Nota Geral",
            className: "btn-secondary",
            onClick: async () => {
              await createAndSetGeneralNote();
            },
          }
        : null,
    onConfirm: async () => {
      const sel = $("pick-general-note-select");
      if (sel && sel.value) {
        await setGeneralNoteId(sel.value);
        await selectNote(sel.value, true);
      } else {
        await createAndSetGeneralNote();
      }
    },
  });
}

async function openGeneralNote(opts = {}) {
  const generalId = state.config?.general_note_id;
  if (!generalId) {
    openPickOrCreateGeneralNoteModal();
    return;
  }

  const meta = state.notes.find((n) => n.id === generalId && !n.trashed);
  if (!meta) {
    showToast("A Nota Geral anterior não está mais disponível. Escolha ou crie uma nova.");
    openPickOrCreateGeneralNoteModal();
    return;
  }

  // Easy back-and-forth navigation: clicking Nota Geral while already viewing it returns to previous note
  if (opts.toggleBack && !state.showHomepage && state.activeNote?.id === generalId) {
    if (
      state.lastNonGeneralNoteId &&
      state.notes.some((n) => n.id === state.lastNonGeneralNoteId && !n.trashed)
    ) {
      await selectNote(state.lastNonGeneralNoteId);
      return;
    }
    if (state.navIndex > 0) {
      await navigateHistory(-1);
      return;
    }
  }

  await selectNote(generalId, true);
}

function syncGeneralNoteSettingsUI() {
  if (!els.cfgGeneralNoteDesc) return;
  const generalId = state.config?.general_note_id;
  const meta = generalId ? state.notes.find((n) => n.id === generalId && !n.trashed) : null;
  if (meta) {
    els.cfgGeneralNoteDesc.textContent = `Atual: “${meta.title || "Nota sem título"}” — abre com Ctrl+Shift+G`;
    if (els.btnCfgPickGeneral) els.btnCfgPickGeneral.textContent = "Trocar";
    if (els.btnCfgClearGeneral) els.btnCfgClearGeneral.hidden = false;
  } else {
    els.cfgGeneralNoteDesc.textContent =
      "Nenhuma nota definida — centralize to-dos e tabelas de todos os temas em um clique (Ctrl+Shift+G)";
    if (els.btnCfgPickGeneral) els.btnCfgPickGeneral.textContent = "Definir";
    if (els.btnCfgClearGeneral) els.btnCfgClearGeneral.hidden = true;
  }
}

function syncGeneralAndCalendarActiveUI() {
  const n = state.activeNote;
  const isHome = state.showHomepage || !n;
  const generalId = state.config?.general_note_id;
  const isGeneral = !isHome && Boolean(generalId && n.id === generalId);
  const isTodayCal = !isHome && Boolean(n.calendar_date && n.calendar_date === getTodayDateKey());

  if (els.btnCalendarToday) {
    els.btnCalendarToday.setAttribute("aria-pressed", String(isTodayCal));
    els.btnCalendarToday.classList.toggle("is-active", isTodayCal);
  }
  if (els.generalNoteBar) {
    els.generalNoteBar.hidden = !isGeneral || !canEditActiveNote();
  }
  if (els.calendarNoteBar) {
    const showCalBar = !isHome && Boolean(n?.calendar_date);
    els.calendarNoteBar.hidden = !showCalBar;
    if (showCalBar) {
      if (els.calendarNoteDateLabel) {
        els.calendarNoteDateLabel.textContent = formatCalendarDateLong(n.calendar_date);
      }
      if (els.calendarBackupPill) {
        els.calendarBackupPill.hidden = !n.calendar_backup_of;
      }
    }
  }
  if (els.menuGeneralNoteLabel && n) {
    els.menuGeneralNoteLabel.textContent =
      generalId === n.id ? "Remover como Nota Geral" : "Definir como Nota Geral";
  }
  if (els.menuCalendarDateLabel && n) {
    els.menuCalendarDateLabel.textContent = n.calendar_date
      ? "Alterar data do Calendário"
      : "Vincular a uma data";
  }
  renderRightCalendar();
}

function syncCalendarFolderSelects() {
  const selects = [els.cfgCalendarSaveFolder].filter(Boolean);
  if (selects.length === 0) return;

  const currentVal = getPreferredCalendarSaveFolder();
  const folderSet = new Set(state.folders || []);
  folderSet.delete(CALENDAR_FOLDER);
  const customFolders = Array.from(folderSet).sort((a, b) => a.localeCompare(b, "pt-BR"));

  for (const sel of selects) {
    sel.innerHTML = "";
    const optCal = document.createElement("option");
    optCal.value = CALENDAR_FOLDER;
    optCal.textContent = "Pasta Calendário (padrão)";
    sel.appendChild(optCal);

    const optRoot = document.createElement("option");
    optRoot.value = "";
    optRoot.textContent = "Raiz / Recentes (com backup em Calendário)";
    sel.appendChild(optRoot);

    for (const f of customFolders) {
      const opt = document.createElement("option");
      opt.value = f;
      opt.textContent = `${f.replaceAll("/", " / ")} (com backup)`;
      sel.appendChild(opt);
    }

    if (currentVal && currentVal !== CALENDAR_FOLDER && !folderSet.has(currentVal)) {
      const optExtra = document.createElement("option");
      optExtra.value = currentVal;
      optExtra.textContent = `${currentVal.replaceAll("/", " / ")} (com backup)`;
      sel.appendChild(optExtra);
    }
    sel.value = currentVal;
  }
}

function renderCalendarAllNotes(calNotes) {
  const root = els.calAllView;
  if (!root) return;
  root.innerHTML = "";
  if (calNotes.length === 0) {
    root.innerHTML = '<p class="cal-day-empty">Nenhuma nota na agenda ainda.</p>';
    return;
  }
  let month = "";
  let list = null;
  for (const n of calNotes) {
    const p = formatCalendarDateParts(n.calendar_date);
    const label = `${p.monthLong} ${p.year}`;
    if (label !== month) {
      month = label;
      const head = document.createElement("span");
      head.className = "outline-title cal-month-group";
      head.textContent = label;
      list = document.createElement("div");
      list.className = "cal-day-notes-list";
      root.append(head, list);
    }
    const item = document.createElement("button");
    item.type = "button";
    const active = !state.showHomepage && state.activeNote?.id === n.id;
    item.className = `cal-day-note-item has-date${active ? " is-active" : ""}`;
    const preview = n.locked ? "Protegida" : n.excerpt || "Sem conteúdo";
    item.innerHTML = `
      <span class="note-cal-badge"><span class="note-cal-day">${p.day}</span><span class="note-cal-month">${p.monthShort}</span></span>
      <span class="cal-day-note-col">
        <span class="cal-day-note-title truncate">${escapeHtml(n.title || "Nota sem título")}</span>
        <span class="cal-day-note-meta truncate">${escapeHtml(preview)}</span>
      </span>
    `;
    item.addEventListener("click", () => selectNote(n.id, true));
    item.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openNoteContextMenu(e.clientX, e.clientY, n);
    });
    list.appendChild(item);
  }
}

function renderRightCalendar() {
  if (!els.rightCalendarGrid) return;
  const year = state.calendarViewYear;
  const month = state.calendarViewMonth;
  const todayKey = getTodayDateKey();
  const selectedKey = state.calendarSelectedDate || todayKey;

  const showAll = state.calendarScope === "all";
  if (els.calMonthView) els.calMonthView.hidden = showAll;
  if (els.calAllView) els.calAllView.hidden = !showAll;
  document.querySelectorAll("[data-cal-scope]").forEach((btn) => {
    const active = btn.dataset.calScope === state.calendarScope;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  if (showAll) renderCalendarAllNotes(getEffectiveCalendarNotes());

  if (els.btnCalMonthLabel) {
    els.btnCalMonthLabel.textContent = `${PT_MONTHS_LONG[month]} ${year}`;
  }

  // Index dates that have at least one effective calendar note
  const calNotes = getEffectiveCalendarNotes();
  const dateCounts = new Map();
  for (const n of calNotes) {
    if (!n.calendar_date) continue;
    dateCounts.set(n.calendar_date, (dateCounts.get(n.calendar_date) || 0) + 1);
  }

  const firstDay = new Date(year, month, 1);
  const startWeekday = firstDay.getDay(); // 0 = Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  els.rightCalendarGrid.innerHTML = "";
  const frag = document.createDocumentFragment();

  for (let i = 0; i < startWeekday; i++) {
    const blank = document.createElement("span");
    blank.className = "cal-day-spacer";
    blank.setAttribute("aria-hidden", "true");
    frag.appendChild(blank);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const hasNote = dateCounts.has(key);
    const isToday = key === todayKey;
    const isSelected = key === selectedKey;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `cal-day-btn${isToday ? " is-today" : ""}${isSelected ? " is-selected" : ""}${hasNote ? " has-note" : ""}`;
    btn.setAttribute("aria-label", `${formatCalendarDateLong(key)}${hasNote ? " (com nota)" : ""}`);
    btn.setAttribute("aria-pressed", String(isSelected));
    btn.innerHTML = `<span class="cal-day-num">${day}</span>${hasNote ? '<span class="cal-day-dot" aria-hidden="true"></span>' : ""}`;

    btn.addEventListener("click", async () => {
      state.calendarSelectedDate = key;
      const resolved = resolveCalendarNoteForDate(key);
      if (resolved) {
        await selectNote(resolved.id, true);
        if (resolved.calendar_backup_of) {
          showToast("Nota principal indisponível — abrindo backup do Calendário.");
        }
      }
      renderRightCalendar();
    });
    btn.addEventListener("dblclick", () => {
      openOrCreateCalendarNoteForDate(key);
    });
    frag.appendChild(btn);
  }

  els.rightCalendarGrid.appendChild(frag);

  // Selected day notes list
  if (els.calSelectedDayTitle) {
    els.calSelectedDayTitle.textContent =
      selectedKey === todayKey ? `Hoje · ${formatCalendarDateParts(selectedKey).day} ${formatCalendarDateParts(selectedKey).monthShort}` : formatCalendarDateLong(selectedKey);
  }
  if (els.btnCalCreateDayLabel) {
    const dayNotes = getEffectiveCalendarNotesForDate(selectedKey);
    els.btnCalCreateDayLabel.textContent =
      dayNotes.length > 0 ? "Nova nota neste dia" : "Criar nota para este dia";
  }
  if (els.calSelectedDayNotes) {
    const dayNotes = getEffectiveCalendarNotesForDate(selectedKey);
    els.calSelectedDayNotes.innerHTML = "";
    if (dayNotes.length === 0) {
      const empty = document.createElement("p");
      empty.className = "cal-day-empty";
      empty.textContent = "Nenhuma nota vinculada a esta data.";
      els.calSelectedDayNotes.appendChild(empty);
    } else {
      dayNotes.forEach((n) => {
        const item = document.createElement("button");
        item.type = "button";
        const active = !state.showHomepage && state.activeNote?.id === n.id;
        item.className = `cal-day-note-item${active ? " is-active" : ""}`;
        const folderLabel = n.folder ? n.folder.replaceAll("/", " / ") : "Raiz";
        item.innerHTML = `
          <span class="cal-day-note-title truncate">${escapeHtml(n.title || "Nota sem título")}</span>
          <span class="cal-day-note-meta truncate">${escapeHtml(n.calendar_backup_of ? "Calendário · Backup" : folderLabel)}</span>
        `;
        item.addEventListener("click", () => selectNote(n.id, true));
        els.calSelectedDayNotes.appendChild(item);
      });
    }
  }
}

// ============================================================================
// Zen System Texture, Craft Paper Defaults, Docs Ribbon & Customizable Tables
// ============================================================================

const SYSTEM_TEXTURES = ["none", "grain-soft", "grain-heavy", "frosted"];
// Textures saved by earlier versions
const LEGACY_SYSTEM_TEXTURES = { grain: "grain-soft", paper: "grain-heavy" };

function setSystemTextureLevel(intensity) {
  document.documentElement.style.setProperty("--sys-tex-level", String(intensity / 100));
}

// 0 (opaque) to 0.9 while the frosted texture is on; null otherwise
function getFrostTransparency() {
  const cfg = state.config || {};
  if (cfg.system_texture !== "frosted" || document.documentElement.dataset.platform === "pwa") return null;
  return Math.max(0, Math.min(90, Number(cfg.system_transparency ?? 50))) / 100;
}

function applySystemTextureToDOM() {
  const cfg = state.config || {};
  const saved = LEGACY_SYSTEM_TEXTURES[cfg.system_texture] || cfg.system_texture;
  const tex = SYSTEM_TEXTURES.includes(saved) ? saved : "none";
  const intensity = Math.max(0, Math.min(100, Number(cfg.system_texture_intensity ?? 28)));
  $("system-texture-layer")?.setAttribute("data-sys-texture", tex);
  document.documentElement.toggleAttribute("data-frosted", tex === "frosted");
  setSystemTextureLevel(intensity);
  const transparency = Math.max(0, Math.min(90, Number(cfg.system_transparency ?? 50)));
  const transparencyRow = $("row-sys-transparency");
  transparencyRow?.classList.toggle("is-gated", tex !== "frosted");
  if ($("cfg-sys-transparency")) $("cfg-sys-transparency").value = String(transparency);
  if ($("val-sys-transparency")) $("val-sys-transparency").textContent = `${transparency}%`;
  document.querySelectorAll("[data-sys-texture]").forEach((btn) => {
    if (btn.id === "system-texture-layer") return;
    const active = btn.getAttribute("data-sys-texture") === tex;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });
  const slider = $("cfg-sys-texture-intensity");
  const valEl = $("val-sys-texture-intensity");
  if (slider) slider.value = String(intensity);
  if (valEl) valEl.textContent = `${intensity}%`;

  const pCol = $("cfg-default-paper-color");
  const pTex = $("cfg-default-paper-texture");
  const bCol = $("cfg-default-backdrop-color");
  const bTex = $("cfg-default-backdrop-texture");
  if (pCol) pCol.value = cfg.default_paper_color || "";
  if (pTex) pTex.value = cfg.default_paper_texture || "none";
  if (bCol) bCol.value = cfg.default_backdrop_color || "";
  if (bTex) bTex.value = cfg.default_backdrop_texture || "none";
}

function initSystemTextureAndPaperBindings() {
  document.querySelectorAll("button[data-sys-texture]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tex = btn.getAttribute("data-sys-texture") || "none";
      patchConfig({ system_texture: tex });
    });
  });
  const slider = $("cfg-sys-texture-intensity");
  slider?.addEventListener("input", (e) => {
    const val = Number(e.target.value) || 0;
    const valEl = $("val-sys-texture-intensity");
    if (valEl) valEl.textContent = `${val}%`;
    setSystemTextureLevel(val);
  });
  slider?.addEventListener("change", (e) => {
    patchConfig({ system_texture_intensity: Number(e.target.value) || 0 });
  });

  const glass = $("cfg-sys-transparency");
  glass?.addEventListener("input", (e) => {
    // Preview while dragging
    state.config.system_transparency = Number(e.target.value) || 0;
    $("val-sys-transparency").textContent = `${state.config.system_transparency}%`;
    applyThemeTokensToRoot(state.config.resolved_dark);
  });
  glass?.addEventListener("change", (e) => {
    patchConfig({ system_transparency: Number(e.target.value) || 0 });
  });

  $("cfg-default-paper-color")?.addEventListener("change", (e) => {
    patchConfig({ default_paper_color: e.target.value });
  });
  $("cfg-default-paper-texture")?.addEventListener("change", (e) => {
    patchConfig({ default_paper_texture: e.target.value });
  });
  $("cfg-default-backdrop-color")?.addEventListener("change", (e) => {
    patchConfig({ default_backdrop_color: e.target.value });
  });
  $("cfg-default-backdrop-texture")?.addEventListener("change", (e) => {
    patchConfig({ default_backdrop_texture: e.target.value });
  });

  document.querySelectorAll("[data-page-spacing]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.getAttribute("data-page-spacing") || "normal";
      updatePageStyle({ lineSpacing: val });
    });
  });
  $("craft-paper-intensity")?.addEventListener("input", (e) => {
    const v = Number(e.target.value) || 0;
    const lbl = $("val-craft-paper-intensity");
    if (lbl) lbl.textContent = `${v}%`;
    updatePageStyle({ paperIntensity: v });
  });
}

let activeEditableTable = null;
let activeEditableCell = null;
let selectedTableCells = new Set();
let wholeTableSelected = false;
let selectedTableBorder = null; // { tbl, targets: Array<{ cell, side: "top"|"right"|"bottom"|"left" }> }
let blockSelectedCell = null; // a single cell selected as a block (dragged inside it), shown like a range

// True when the point is over the cell's text, not over its empty padding
function isPointOnCellText(cell, x, y) {
  if (!cell) return false;
  const rg = document.createRange();
  rg.selectNodeContents(cell);
  return Array.from(rg.getClientRects()).some(
    (r) => r.width > 0 && x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2,
  );
}
let currentBorderWidth = "1";
let currentBorderStyle = "solid";
let currentBorderColor = "#71717A";

function clearTableBorderSelectionVisuals() {
  document.querySelectorAll(
    ".folio-table .is-border-top-selected, .folio-table .is-border-bottom-selected, .folio-table .is-border-left-selected, .folio-table .is-border-right-selected"
  ).forEach((el) => {
    el.classList.remove(
      "is-border-top-selected",
      "is-border-bottom-selected",
      "is-border-left-selected",
      "is-border-right-selected"
    );
  });
}

function applyBorderChangeToTarget({ color, width, style }) {
  if (!activeEditableTable || !document.contains(activeEditableTable)) return;
  if (color !== undefined) currentBorderColor = color;
  if (width !== undefined) currentBorderWidth = width;
  if (style !== undefined) currentBorderStyle = style;

  const wPx = Number(currentBorderWidth);
  const cssVal = wPx <= 0 ? "none" : `${wPx}px ${currentBorderStyle || "solid"} ${currentBorderColor || "var(--border-card)"}`;

  const applySide = (cell, side) => {
    let bdr = {};
    try {
      bdr = JSON.parse(cell.getAttribute("data-cell-borders") || "{}") || {};
    } catch {
      bdr = {};
    }
    if (color === "" && width === undefined && style === undefined) {
      delete bdr[side];
      cell.style[`border${side[0].toUpperCase()}${side.slice(1)}`] = "";
    } else {
      bdr[side] = cssVal;
      cell.style[`border${side[0].toUpperCase()}${side.slice(1)}`] = cssVal;
    }
    if (Object.keys(bdr).length > 0) cell.setAttribute("data-cell-borders", JSON.stringify(bdr));
    else cell.removeAttribute("data-cell-borders");
  };

  if (selectedTableBorder && selectedTableBorder.tbl === activeEditableTable && selectedTableBorder.targets.length) {
    selectedTableBorder.targets.forEach(({ cell, side }) => applySide(cell, side));
  } else {
    const cells = getEffectiveSelectedCells();
    cells.forEach((cell) => {
      ["top", "right", "bottom", "left"].forEach((side) => applySide(cell, side));
    });
  }
  syncRichEditorToNote();
}

function colIndexToLetter(idx) {
  let s = "";
  let n = idx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function getSelectedTableBounds(tbl) {
  if (!tbl) return null;
  const cells = getEffectiveSelectedCells().filter((c) => tbl.contains(c));
  if (!cells.length) return null;
  let minR = Infinity, maxR = -1, minC = Infinity, maxC = -1;
  cells.forEach((c) => {
    const r = c.parentElement?.rowIndex ?? -1;
    const col = c.cellIndex ?? -1;
    if (r >= 0 && col >= 0) {
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (col < minC) minC = col;
      if (col > maxC) maxC = col;
    }
  });
  return minR <= maxR && minC <= maxC ? { minR, maxR, minC, maxC } : null;
}

function selectTableRectRange(tbl, r1, c1, r2, c2) {
  const minR = Math.max(0, Math.min(r1, r2));
  const maxR = Math.min(tbl.rows.length - 1, Math.max(r1, r2));
  const maxCols = (tbl.rows[0]?.cells.length || 1) - 1;
  const minC = Math.max(0, Math.min(c1, c2));
  const maxC = Math.min(maxCols, Math.max(c1, c2));
  const next = new Set();
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const cell = tbl.rows[r]?.cells[c];
      if (cell) next.add(cell);
    }
  }
  selectedTableCells = next;
  wholeTableSelected = minR === 0 && maxR === tbl.rows.length - 1 && minC === 0 && maxC === maxCols;
}

function clearTableSelectionVisuals() {
  document.querySelectorAll(".folio-table-wrap.is-table-active, .folio-table-wrap.is-table-selected").forEach((w) => {
    w.classList.remove("is-table-active", "is-table-selected");
  });
  document.querySelectorAll(".folio-table.has-multi-cell-selection").forEach((t) => {
    t.classList.remove("has-multi-cell-selection");
  });
  document.querySelectorAll(".folio-table th.is-cell-selected, .folio-table td.is-cell-selected, .folio-table th.is-cell-anchor, .folio-table td.is-cell-anchor").forEach((c) => {
    c.classList.remove("is-cell-selected", "is-cell-anchor");
  });
  document.querySelectorAll(".ft-col-hdr.is-hdr-selected, .ft-row-hdr.is-hdr-selected").forEach((h) => {
    h.classList.remove("is-hdr-selected");
  });
  clearTableBorderSelectionVisuals();
}

function syncTableHeaderStrips(tbl) {
  if (!tbl || !tbl.rows.length) return;
  const wrap = tbl.closest(".folio-table-wrap");
  if (!wrap) return;
  syncDoneTableLook(tbl);
  const colBar = wrap.querySelector(".ft-col-headers");
  const rowBar = wrap.querySelector(".ft-row-headers");
  const scrollArea = wrap.querySelector(".ft-scroll-area");
  if (!colBar || !rowBar) return;

  const colCount = tbl.rows[0]?.cells.length || 0;
  colBar.innerHTML = "";
  for (let c = 0; c < colCount; c++) {
    const cell = tbl.rows[0].cells[c];
    const hdr = document.createElement("div");
    hdr.className = "ft-col-hdr";
    hdr.setAttribute("contenteditable", "false");
    hdr.setAttribute("data-col-idx", String(c));
    hdr.title = `Coluna ${colIndexToLetter(c)} — Clique ou arraste para selecionar`;
    hdr.textContent = colIndexToLetter(c);
    const w = cell ? Math.round(cell.getBoundingClientRect().width) : 0;
    if (w > 20) hdr.style.width = `${w}px`;
    else hdr.style.flex = "1 1 0";
    colBar.appendChild(hdr);
  }
  if (scrollArea) {
    colBar.scrollLeft = scrollArea.scrollLeft;
  }

  rowBar.innerHTML = "";
  Array.from(tbl.rows).forEach((row, rIdx) => {
    const hdr = document.createElement("div");
    hdr.className = "ft-row-hdr";
    hdr.setAttribute("contenteditable", "false");
    hdr.setAttribute("data-row-idx", String(rIdx));
    hdr.title = `Linha ${rIdx + 1} — Clique ou arraste para selecionar`;
    hdr.textContent = String(rIdx + 1);
    const h = Math.round(row.getBoundingClientRect().height);
    hdr.style.height = `${Math.max(28, h)}px`;
    rowBar.appendChild(hdr);
  });
}

let activeEditableMedia = null;

function clearMediaSelectionVisuals() {
  document.querySelectorAll(".folio-media-block.is-media-selected").forEach((m) => {
    m.classList.remove("is-media-selected");
  });
}

function syncContextualToolbarMode() {
  if (!els.formatBar) return;
  const hasTable = Boolean(activeEditableTable && document.contains(activeEditableTable) && canEditActiveNote());
  const hasMedia = Boolean(activeEditableMedia && document.contains(activeEditableMedia) && canEditActiveNote());
  const mode = hasTable ? "table" : hasMedia ? "media" : "text";
  els.formatBar.setAttribute("data-context-mode", mode);

  const tblGrp = $("qa-table-group");
  const mediaGrp = $("qa-media-group");
  if (tblGrp) tblGrp.hidden = mode !== "table";
  if (mediaGrp) mediaGrp.hidden = mode !== "media";

  if ((mode === "table" || mode === "media") && state.config && !state.config.show_format_bar && els.editorView) {
    els.editorView.setAttribute("data-tools-open", "true");
    if (els.formatBarWrap) els.formatBarWrap.hidden = false;
  }
}

function syncMediaToolsBarUI() {
  clearMediaSelectionVisuals();
  const valid = Boolean(activeEditableMedia && document.contains(activeEditableMedia) && canEditActiveNote());
  if (!valid) {
    activeEditableMedia = null;
    syncContextualToolbarMode();
    return;
  }
  activeEditableMedia.classList.add("is-media-selected");
  syncContextualToolbarMode();

  const mediaGrp = $("qa-media-group");
  if (!mediaGrp) return;
  const kind = activeEditableMedia.getAttribute("data-media-kind") || "file";
  const w = Number(activeEditableMedia.getAttribute("data-media-width")) || 0;
  const lay = activeEditableMedia.getAttribute("data-media-layout") || "center";
  const mode = activeEditableMedia.getAttribute("data-media-mode") || "preview";
  const name = activeEditableMedia.getAttribute("data-media-name") || activeEditableMedia.getAttribute("data-media-alt") || "";
  const src = activeEditableMedia.getAttribute("data-media-src") || "";
  const ext = getFileExtension(name) || getFileExtension(src);
  const canPreview = supportsMediaPreview(kind, ext);

  const lbl = $("qa-media-ribbon-label");
  if (lbl) {
    const map = { image: "Imagem", video: "Vídeo", pdf: "PDF", audio: "Áudio", file: "Arquivo" };
    lbl.textContent = map[kind] || "Mídia";
  }

  mediaGrp.querySelectorAll("[data-qa-media-resize]").forEach((b) => {
    const v = b.getAttribute("data-qa-media-resize");
    const active =
      (v === "0" && w === 0) ||
      (v === "260" && w > 0 && w <= 300) ||
      (v === "440" && w > 300 && w <= 540) ||
      (v === "full" && w > 540);
    b.classList.toggle("is-active", active);
  });

  mediaGrp.querySelectorAll("[data-qa-media-layout]").forEach((b) => {
    b.classList.toggle("is-active", b.getAttribute("data-qa-media-layout") === lay);
  });

  const toggleBtn = $("btn-qa-media-toggle-mode");
  if (toggleBtn) {
    toggleBtn.hidden = !canPreview;
    toggleBtn.textContent = mode === "preview" ? "Cartão" : "Prévia";
    toggleBtn.title = mode === "preview" ? "Mostrar como cartão compacto" : "Mostrar pré-visualização";
  }
}

function exitContextualToolbarToText() {
  activeEditableTable = null;
  activeEditableCell = null;
  selectedTableCells.clear();
  wholeTableSelected = false;
  activeEditableMedia = null;
  clearTableSelectionVisuals();
  clearMediaSelectionVisuals();
  syncContextualToolbarMode();
  if (state.config && !state.config.show_format_bar) {
    syncQuickActionsUI();
  }
}

function applyCellsBg(cells, bg) {
  cells.forEach((c) => {
    if (bg) {
      c.setAttribute("data-cell-bg", bg);
      c.style.backgroundColor = bg;
    } else {
      c.removeAttribute("data-cell-bg");
      c.style.backgroundColor = "";
    }
    applyCellAutoTextColor(c);
  });
  if (cells.length) syncRichEditorToNote();
}

function applyCellsFg(cells, fg) {
  cells.forEach((c) => {
    if (fg) {
      c.setAttribute("data-cell-fg", fg);
      c.style.color = fg;
    } else {
      c.removeAttribute("data-cell-fg");
      c.style.color = "";
      applyCellAutoTextColor(c);
    }
  });
  if (cells.length) syncRichEditorToNote();
}

function applyCellsAlign(cells, align) {
  cells.forEach((c) => {
    if (align && align !== "left") {
      c.setAttribute("data-cell-align", align);
      c.style.textAlign = align;
    } else {
      c.removeAttribute("data-cell-align");
      c.style.textAlign = "";
    }
  });
  if (cells.length) syncRichEditorToNote();
}

function insertTableRowAt(tbl, rowIndex) {
  const colCount = tbl.rows[0]?.cells.length || 3;
  const tbody = tbl.tBodies[0] || tbl;
  const tr = document.createElement("tr");
  for (let i = 0; i < colCount; i++) {
    const td = document.createElement("td");
    td.textContent = "";
    tr.appendChild(td);
  }
  const bodyIdx = Math.max(0, rowIndex - (tbl.tHead ? tbl.tHead.rows.length : 0));
  const refRow = tbody.rows[bodyIdx] || null;
  tbody.insertBefore(tr, refRow);
  hydrateRowTypes(tbl, tr);
  activeEditableTable = tbl;
  activeEditableCell = tr.cells[0];
  selectedTableCells = new Set([tr.cells[0]]);
  wholeTableSelected = false;
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
}

function insertTableColAt(tbl, colIndex) {
  const targetIdx = insertColumnCells(tbl, colIndex);
  activeEditableTable = tbl;
  activeEditableCell = tbl.rows[0]?.cells[targetIdx] || null;
  selectedTableCells = activeEditableCell ? new Set([activeEditableCell]) : new Set();
  wholeTableSelected = false;
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
}

function deleteSelectedTableRows(tbl) {
  if (!tbl) return;
  const bounds = getSelectedTableBounds(tbl);
  const startR = bounds ? bounds.minR : (activeEditableCell?.parentElement?.rowIndex ?? -1);
  const endR = bounds ? bounds.maxR : startR;
  if (startR < 0) return;

  // Collect rows to remove (keep at least header + 1 body row if possible, or at least 1 row)
  const rowsToRemove = [];
  for (let r = endR; r >= startR; r--) {
    if (r === 0 && tbl.rows.length - rowsToRemove.length <= 1) continue;
    if (r > 0) rowsToRemove.push(tbl.rows[r]);
  }
  if (!rowsToRemove.length) {
    showToast("Não é possível remover a linha de cabeçalho única.");
    return;
  }
  if (tbl.rows.length - rowsToRemove.length < 1) {
    rowsToRemove.pop();
  }
  if (!rowsToRemove.length) {
    showToast("A tabela precisa manter pelo menos uma linha.");
    return;
  }
  rowsToRemove.forEach((tr) => tr?.remove());
  const nextR = Math.min(startR, tbl.rows.length - 1);
  activeEditableCell = tbl.rows[nextR]?.cells[0] || null;
  selectedTableCells = activeEditableCell ? new Set([activeEditableCell]) : new Set();
  wholeTableSelected = false;
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
  showToast(rowsToRemove.length > 1 ? `${rowsToRemove.length} linhas removidas.` : "Linha removida.");
}

function deleteSelectedTableCols(tbl) {
  if (!tbl || !tbl.rows[0]) return;
  const colCount = tbl.rows[0].cells.length;
  const bounds = getSelectedTableBounds(tbl);
  const startC = bounds ? bounds.minC : (activeEditableCell?.cellIndex ?? -1);
  const endC = bounds ? bounds.maxC : startC;
  if (startC < 0) return;

  const numToDel = Math.min(endC - startC + 1, colCount - 1);
  if (numToDel <= 0) {
    showToast("A tabela precisa manter pelo menos uma coluna.");
    return;
  }
  const colSpecs = getTableCols(tbl);
  const cg0 = tbl.querySelector(":scope > colgroup");
  for (let c = startC + numToDel - 1; c >= startC; c--) {
    getAllTableRows(tbl).forEach((row) => {
      if (row.cells[c]) row.cells[c].remove();
    });
    cg0?.children[c]?.remove();
  }
  colSpecs.splice(startC, numToDel);
  writeTableCols(tbl, colSpecs);
  ensureTableColgroup(tbl);
  syncTaskTableStructure(tbl);
  refreshTableColumnResizers(tbl);
  const nextC = Math.max(0, Math.min(startC, (tbl.rows[0]?.cells.length || 1) - 1));
  activeEditableCell = tbl.rows[0]?.cells[nextC] || null;
  selectedTableCells = activeEditableCell ? new Set([activeEditableCell]) : new Set();
  wholeTableSelected = false;
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
  showToast(numToDel > 1 ? `${numToDel} colunas removidas.` : "Coluna removida.");
}

function clearSelectedTableCells(tbl) {
  const cells = getEffectiveSelectedCells().filter((c) => tbl.contains(c));
  if (!cells.length) return;
  const cols = getTableCols(tbl);
  cells.forEach((c) => {
    const spec = cols[c.cellIndex] || { t: "text" };
    if (c.tagName === "TD" && spec.t !== "text") applyCellType(c, spec, spec.t === "check" ? "[ ]" : "");
    else c.textContent = "";
  });
  refreshTableColumnResizers(tbl);
  syncRichEditorToNote();
}

function getEffectiveSelectedCells() {
  if (!activeEditableTable) return [];
  if (wholeTableSelected) return Array.from(activeEditableTable.querySelectorAll("th, td"));
  if (selectedTableCells.size > 0) {
    return Array.from(selectedTableCells).filter((c) => activeEditableTable.contains(c));
  }
  return activeEditableCell && activeEditableTable.contains(activeEditableCell) ? [activeEditableCell] : [];
}

function ensureTableColgroup(tbl) {
  if (!tbl || !tbl.rows[0]) return null;
  const colCount = tbl.rows[0].cells.length;
  let cg = tbl.querySelector("colgroup");
  if (!cg) {
    cg = document.createElement("colgroup");
    tbl.insertBefore(cg, tbl.firstChild);
  }
  while (cg.children.length < colCount) {
    const col = document.createElement("col");
    cg.appendChild(col);
  }
  while (cg.children.length > colCount) {
    cg.lastElementChild?.remove();
  }
  return cg;
}

function refreshTableColumnResizers(tbl) {
  if (!tbl || !tbl.rows[0]) return;
  const cols = getTableCols(tbl);
  const headCells = Array.from(tbl.rows[0].cells);
  const taskCheckIdx = isTaskTable(tbl) ? taskCheckColIndex(tbl) : -1;
  headCells.forEach((th, idx) => {
    th.querySelectorAll(".ft-col-resizer, .ft-th-menu").forEach((r) => r.remove());
    th.setAttribute("data-col-type", cols[idx]?.t || "text");
    applyHeaderIcon(th, cols[idx]);
    th.classList.toggle("is-task-check", idx === taskCheckIdx);
    const menuBtn = document.createElement("button");
    menuBtn.type = "button";
    menuBtn.className = "ft-th-menu";
    menuBtn.setAttribute("contenteditable", "false");
    menuBtn.setAttribute("data-ft-ui", "1");
    menuBtn.setAttribute("data-col-idx", String(idx));
    menuBtn.title = "Tipo, ordem e opções da coluna";
    menuBtn.innerHTML = icon("chevron-down", 13);
    th.appendChild(menuBtn);
    const handle = document.createElement("span");
    handle.className = "ft-col-resizer";
    handle.setAttribute("contenteditable", "false");
    handle.setAttribute("data-col-idx", String(idx));
    handle.title = "Arraste para redimensionar coluna";
    th.appendChild(handle);
  });
  applyTableSizing(tbl);
}

// Once its right edge is dragged, a table is as wide as its columns instead of 100%
function applyTableSizing(tbl) {
  const sized = tbl.getAttribute("data-table-sized") === "true";
  tbl.closest(".folio-table-wrap")?.classList.toggle("is-sized", sized);
  if (!sized) return;
  const cg = ensureTableColgroup(tbl);
  let total = 0;
  Array.from(cg?.children || []).forEach((col) => {
    if (!parseFloat(col.style.width)) col.style.width = "160px";
    total += parseFloat(col.style.width);
  });
  tbl.style.width = `${total + 2}px`;
  tbl.style.minWidth = "0";
}

function enhanceRichTablesIn(root) {
  if (!root) return;
  root.querySelectorAll("table.folio-table:not(.ft-done-table)").forEach((tbl) => {
    let wrap = tbl.closest(".folio-table-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "folio-table-wrap";
      const align = tbl.getAttribute("data-table-align") || "full";
      wrap.setAttribute("data-table-align", align);

      const cornerBtn = document.createElement("button");
      cornerBtn.type = "button";
      cornerBtn.className = "ft-corner-select";
      cornerBtn.setAttribute("contenteditable", "false");
      cornerBtn.title = "Selecionar toda a tabela (estilo Excel/Sheets)";
      cornerBtn.textContent = "⊞";

      const colHeaders = document.createElement("div");
      colHeaders.className = "ft-col-headers";
      colHeaders.setAttribute("contenteditable", "false");

      const rowHeaders = document.createElement("div");
      rowHeaders.className = "ft-row-headers";
      rowHeaders.setAttribute("contenteditable", "false");

      const scrollArea = document.createElement("div");
      scrollArea.className = "ft-scroll-area";
      scrollArea.addEventListener("scroll", () => {
        colHeaders.scrollLeft = scrollArea.scrollLeft;
      });

      const addColBtn = document.createElement("button");
      addColBtn.type = "button";
      addColBtn.className = "ft-edge-add-col";
      addColBtn.setAttribute("contenteditable", "false");
      addColBtn.title = "Adicionar coluna";
      addColBtn.textContent = "+";

      const addRowBtn = document.createElement("button");
      addRowBtn.type = "button";
      addRowBtn.className = "ft-edge-add-row";
      addRowBtn.setAttribute("contenteditable", "false");
      addRowBtn.title = "Adicionar linha";
      addRowBtn.textContent = "+ Nova linha";

      tbl.parentNode.insertBefore(wrap, tbl);
      scrollArea.appendChild(tbl);
      wrap.appendChild(cornerBtn);
      wrap.appendChild(colHeaders);
      wrap.appendChild(rowHeaders);
      wrap.appendChild(scrollArea);
      wrap.appendChild(addColBtn);
      wrap.appendChild(addRowBtn);
    } else {
      const align = tbl.getAttribute("data-table-align") || "full";
      wrap.setAttribute("data-table-align", align);
    }
    ensureTableColgroup(tbl);
    refreshTableColumnResizers(tbl);
    syncTaskTableStructure(tbl);
    requestAnimationFrame(() => syncTableHeaderStrips(tbl));
  });
}

function closeTableDropdownPopover() {
  const pop = $("ft-dropdown-popover");
  if (pop) {
    pop.hidden = true;
    pop.innerHTML = "";
  }
}

function openTableDropdownPopover(pillEl) {
  const pop = $("ft-dropdown-popover");
  if (!pop || !pillEl) return;

  const renderPop = () => {
    const rawOpts = (pillEl.getAttribute("data-options") || "Pendente|Em andamento|Concluído")
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    const curVal = pillEl.getAttribute("data-value") || rawOpts[0] || "";

    pop.innerHTML = "";
    rawOpts.forEach((opt) => {
      const row = document.createElement("div");
      row.className = "ft-drop-opt-row";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `ft-drop-opt-btn${opt === curVal ? " is-active" : ""}`;
      btn.textContent = opt;
      btn.addEventListener("click", () => {
        pillEl.setAttribute("data-value", opt);
        pillEl.textContent = opt;
        closeTableDropdownPopover();
        syncRichEditorToNote();
      });

      const del = document.createElement("button");
      del.type = "button";
      del.className = "ft-drop-opt-del";
      del.title = "Remover opção";
      del.textContent = "×";
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        const next = rawOpts.filter((o) => o !== opt);
        if (next.length === 0) return;
        pillEl.setAttribute("data-options", next.join("|"));
        if (curVal === opt) {
          pillEl.setAttribute("data-value", next[0]);
          pillEl.textContent = next[0];
        }
        syncRichEditorToNote();
        renderPop();
      });

      row.appendChild(btn);
      if (rawOpts.length > 1) row.appendChild(del);
      pop.appendChild(row);
    });

    const addRow = document.createElement("div");
    addRow.className = "ft-drop-add-row";
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "ft-drop-add-input";
    inp.placeholder = "Nova opção…";
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "tbl-pill-btn";
    addBtn.textContent = "+";
    const commitNew = () => {
      const val = inp.value.replace(/[|{}=]/g, "").trim();
      if (!val) return;
      const next = rawOpts.includes(val) ? rawOpts : [...rawOpts, val];
      pillEl.setAttribute("data-options", next.join("|"));
      pillEl.setAttribute("data-value", val);
      pillEl.textContent = val;
      syncRichEditorToNote();
      renderPop();
    };
    addBtn.addEventListener("click", commitNew);
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commitNew();
      }
    });
    addRow.appendChild(inp);
    addRow.appendChild(addBtn);
    pop.appendChild(addRow);
  };

  renderPop();
  pop.hidden = false;
  const r = pillEl.getBoundingClientRect();
  const pr = pop.getBoundingClientRect();
  const left = Math.max(12, Math.min(r.left, window.innerWidth - pr.width - 12));
  const top = r.bottom + 6 + pr.height < window.innerHeight ? r.bottom + 6 : Math.max(12, r.top - pr.height - 6);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

// Picks the page of the table options flyout (and redraws its outline if it is open)
function showTableOptionsPage(page) {
  const grp = els.formatBar?.querySelector('[data-subbar="tbl-more"]');
  if (!grp) return;
  grp.querySelectorAll("[data-tbl-tab]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.getAttribute("data-tbl-tab") === page));
  });
  grp.querySelectorAll("[data-tbl-page]").forEach((p) => {
    p.hidden = p.getAttribute("data-tbl-page") !== page;
  });
  if (grp.getAttribute("data-open") === "true") {
    placeQaTray(grp);
    drawQaTray(grp.querySelector(".qa-sub-tray"), 1);
  }
}

function syncTableToolsBarUI() {
  const grp = $("qa-table-group");
  if (!grp) return;
  const valid = Boolean(activeEditableTable && document.contains(activeEditableTable) && canEditActiveNote());
  if (valid && activeEditableMedia) {
    activeEditableMedia = null;
    clearMediaSelectionVisuals();
  }
  syncContextualToolbarMode();

  clearTableSelectionVisuals();
  if (!valid) return;

  const wrap = activeEditableTable.closest(".folio-table-wrap");
  if (wrap) {
    wrap.classList.add("is-table-active");
    if (wholeTableSelected) wrap.classList.add("is-table-selected");
  }
  const effCells = getEffectiveSelectedCells();
  if (blockSelectedCell && (effCells.length !== 1 || effCells[0] !== blockSelectedCell)) blockSelectedCell = null;
  const isMulti = wholeTableSelected || effCells.length > 1 || Boolean(blockSelectedCell);
  activeEditableTable.classList.toggle("has-multi-cell-selection", isMulti);
  syncCellColorPanels();
  effCells.forEach((c) => c.classList.add("is-cell-selected"));
  if (activeEditableCell && activeEditableTable.contains(activeEditableCell)) {
    activeEditableCell.classList.add("is-cell-anchor");
  }
  if (selectedTableBorder && selectedTableBorder.tbl === activeEditableTable) {
    selectedTableBorder.targets.forEach(({ cell, side }) => {
      cell.classList.add(`is-border-${side}-selected`);
    });
  }
  if (wrap) {
    const selRows = new Set();
    const selCols = new Set();
    effCells.forEach((c) => {
      if (c.parentElement) selRows.add(c.parentElement.rowIndex);
      if (c.cellIndex >= 0) selCols.add(c.cellIndex);
    });
    wrap.querySelectorAll(".ft-row-hdr").forEach((h) => {
      h.classList.toggle("is-hdr-selected", selRows.has(Number(h.getAttribute("data-row-idx"))));
    });
    wrap.querySelectorAll(".ft-col-hdr").forEach((h) => {
      h.classList.toggle("is-hdr-selected", selCols.has(Number(h.getAttribute("data-col-idx"))));
    });
  }

  // Ensure the Quick-Actions Bar is visible when editing a table (like Docs)
  if (state.config && !state.config.show_format_bar && els.editorView) {
    els.editorView.setAttribute("data-tools-open", "true");
    if (els.formatBarWrap) els.formatBarWrap.hidden = false;
  }

  const curStyle = activeEditableTable.getAttribute("data-table-style") || "minimal";
  const curAccent = activeEditableTable.getAttribute("data-table-accent") || "";
  const curAlign = activeEditableTable.getAttribute("data-table-align") || "full";
  const isCompact = activeEditableTable.getAttribute("data-table-compact") === "true";

  grp.querySelectorAll("[data-tbl-style]").forEach((b) => {
    b.classList.toggle("is-active", b.getAttribute("data-tbl-style") === curStyle);
  });
  grp.querySelectorAll("[data-tbl-accent]").forEach((b) => {
    b.classList.toggle("is-active", (b.getAttribute("data-tbl-accent") || "") === curAccent);
  });
  grp.querySelectorAll("[data-tbl-align]").forEach((b) => {
    b.classList.toggle("is-active", b.getAttribute("data-tbl-align") === curAlign);
  });
  const cmpBtn = grp.querySelector('[data-tbl-act="toggle-compact"]');
  if (cmpBtn) {
    cmpBtn.classList.toggle("is-active", isCompact);
    cmpBtn.setAttribute("aria-pressed", String(isCompact));
  }
  const tasksBtn = grp.querySelector('[data-tbl-act="toggle-tasks"]');
  if (tasksBtn) {
    tasksBtn.classList.toggle("is-active", isTaskTable(activeEditableTable));
    tasksBtn.setAttribute("aria-pressed", String(isTaskTable(activeEditableTable)));
  }
  const colIdx = activeEditableCell && activeEditableTable.contains(activeEditableCell) ? activeEditableCell.cellIndex : -1;
  const colType = colIdx >= 0 ? getTableCols(activeEditableTable)[colIdx]?.t || "text" : "";
  grp.querySelectorAll("[data-tbl-col-type]").forEach((b) => {
    b.classList.toggle("is-active", b.getAttribute("data-tbl-col-type") === colType);
  });
  const alignNow = activeEditableCell?.getAttribute("data-cell-align") || "left";
  grp.querySelectorAll('[data-tbl-act^="align-"]').forEach((b) => {
    b.classList.toggle("is-active", b.getAttribute("data-tbl-act") === `align-${alignNow}`);
  });
  const isHeaderCell = activeEditableCell?.parentElement?.rowIndex === 0;
  grp.querySelectorAll('[data-tbl-act="add-row-above"], [data-tbl-act="dup-row"], [data-tbl-act="move-row-up"], [data-tbl-act="move-row-down"], [data-tbl-act="del-row"]').forEach((b) => {
    b.disabled = Boolean(isHeaderCell);
  });
}

function addTableRow(tbl, afterRow = null) {
  const tbody = tbl.tBodies[0] || tbl;
  const colCount = tbl.rows[0]?.cells.length || 3;
  const tr = document.createElement("tr");
  for (let i = 0; i < colCount; i++) {
    const td = document.createElement("td");
    td.textContent = "";
    tr.appendChild(td);
  }
  if (afterRow && afterRow.parentNode === tbody) {
    tbody.insertBefore(tr, afterRow.nextSibling);
  } else {
    tbody.appendChild(tr);
  }
  hydrateRowTypes(tbl, tr);
  const firstText = Array.from(tr.cells).find((c) => c.getAttribute("data-col-type") === "text") || tr.cells[0];
  activeEditableTable = tbl;
  activeEditableCell = firstText;
  selectedTableCells = new Set([firstText]);
  wholeTableSelected = false;
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
}

function addTableColumn(tbl) {
  insertColumnCells(tbl, tbl.rows[0]?.cells.length || 0);
  activeEditableTable = tbl;
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
}

// ----------------------------------------------------------------------------
// Table serialization shared by the editor, copy/paste and duplication.
// Completed task rows live in the table's "Concluídas" section but are saved
// in the same Markdown table, after the open ones.
// ----------------------------------------------------------------------------

function getDoneTable(tbl) {
  return tbl?.closest(".folio-table-wrap")?.querySelector(":scope > .ft-done-section .ft-done-table") || null;
}

function getAllTableRows(tbl) {
  if (!tbl) return [];
  const done = getDoneTable(tbl);
  return [...Array.from(tbl.rows), ...(done ? Array.from(done.rows) : [])].filter((tr) => !tr.classList.contains("ft-row-spacer"));
}

function isTaskTable(tbl) {
  return tbl?.getAttribute("data-table-kind") === "tasks";
}

function getTableCols(tbl) {
  const n = tbl?.rows[0]?.cells.length || 0;
  let raw = [];
  try {
    raw = JSON.parse(tbl?.getAttribute("data-cols") || "[]");
  } catch {
    raw = [];
  }
  if (!Array.isArray(raw)) raw = [];
  return Array.from({ length: n }, (_, i) => normalizeColSpec(raw[i]));
}

function writeTableCols(tbl, cols) {
  const clean = cols.map(normalizeColSpec);
  if (clean.some(hasCustomColSpec)) tbl.setAttribute("data-cols", JSON.stringify(clean));
  else tbl.removeAttribute("data-cols");
  Array.from(tbl.rows[0]?.cells || []).forEach((th, i) => {
    th.setAttribute("data-col-type", clean[i]?.t || "text");
    applyHeaderIcon(th, clean[i]);
  });
}

function setColumnIcon(tbl, cIdx, iconName) {
  const cols = getTableCols(tbl);
  if (!cols[cIdx]) return;
  cols[cIdx].i = iconName || undefined;
  writeTableCols(tbl, cols);
  syncRichEditorToNote();
}

function taskCheckColIndex(tbl) {
  return getTableCols(tbl).findIndex((c) => c.t === "check");
}

function readCellValue(cell) {
  if (!cell) return "";
  return serializeInlineNodeToMd(cell).replace(/\|/g, "/").replace(/\r?\n/g, " ").trim();
}

function applyCellType(cell, spec, value) {
  if (!cell) return;
  cell.setAttribute("data-col-type", spec.t);
  if (cell.tagName === "TH") return;
  if (FT_WIDGET_TYPES.has(spec.t)) cell.setAttribute("contenteditable", "false");
  else cell.removeAttribute("contenteditable");
  cell.innerHTML = renderTypedCellInner(spec, value);
}

// New rows get the widgets of their columns (checkbox, empty select, empty date)
function hydrateRowTypes(tbl, tr) {
  const cols = getTableCols(tbl);
  Array.from(tr.cells).forEach((cell, i) => {
    const spec = cols[i] || { t: "text" };
    if (spec.t === "text") {
      cell.setAttribute("data-col-type", "text");
      cell.removeAttribute("contenteditable");
    } else {
      applyCellType(cell, spec, readCellValue(cell));
    }
  });
}

// Re-renders one column's cells after its options were renamed or recolored
function refreshColumnCells(tbl, cIdx, renameMap = null) {
  const spec = getTableCols(tbl)[cIdx];
  if (!spec) return;
  getAllTableRows(tbl).forEach((tr) => {
    if (tr === tbl.rows[0]) return;
    const cell = tr.cells[cIdx];
    if (!cell) return;
    let v = readCellValue(cell);
    if (renameMap && Object.prototype.hasOwnProperty.call(renameMap, v)) v = renameMap[v];
    applyCellType(cell, spec, v);
  });
}

function serializeFolioTableToMd(tbl) {
  const lines = [];
  const trs = getAllTableRows(tbl);
  if (!trs.length) return "";
  const meta = {};
  const st = tbl.getAttribute("data-table-style");
  if (st && st !== "minimal") meta.style = st;
  const acc = tbl.getAttribute("data-table-accent");
  if (acc) meta.accent = acc;
  const align = tbl.getAttribute("data-table-align") || tbl.closest(".folio-table-wrap")?.getAttribute("data-table-align");
  if (align && align !== "full") meta.align = align;
  if (tbl.getAttribute("data-table-compact") === "true") meta.compact = true;
  if (isTaskTable(tbl)) meta.kind = "tasks";
  const colSpecs = getTableCols(tbl);
  if (colSpecs.some(hasCustomColSpec)) meta.cols = colSpecs;
  if (tbl.getAttribute("data-table-sized") === "true") meta.sized = true;
  const cols = Array.from(tbl.querySelectorAll(":scope > colgroup > col"));
  if (cols.length) {
    const widths = cols.map((c) => Math.round(parseFloat(c.style.width) || 0));
    if (widths.some((w) => w > 0)) meta.colWidths = widths;
  }
  const cellBg = {};
  const cellFg = {};
  const cellAlign = {};
  const cellBorders = {};
  trs.forEach((tr, rIdx) => {
    Array.from(tr.cells).forEach((cell, cIdx) => {
      const key = `${rIdx},${cIdx}`;
      const bg = cell.getAttribute("data-cell-bg");
      const fg = cell.getAttribute("data-cell-fg");
      const al = cell.getAttribute("data-cell-align");
      const bdrRaw = cell.getAttribute("data-cell-borders");
      if (bg) cellBg[key] = bg;
      if (fg) cellFg[key] = fg;
      if (al) cellAlign[key] = al;
      if (bdrRaw) {
        try {
          const parsed = JSON.parse(bdrRaw);
          if (parsed && Object.keys(parsed).length) cellBorders[key] = parsed;
        } catch {}
      }
    });
  });
  if (Object.keys(cellBg).length) meta.cellBg = cellBg;
  if (Object.keys(cellFg).length) meta.cellFg = cellFg;
  if (Object.keys(cellAlign).length) meta.cellAlign = cellAlign;
  if (Object.keys(cellBorders).length) meta.cellBorders = cellBorders;
  if (Object.keys(meta).length) lines.push(`<!-- folio-table:${JSON.stringify(meta).replace(/--/g, "\\u002d\\u002d")} -->`);
  trs.forEach((tr, rIdx) => {
    const cells = Array.from(tr.cells).map((cell) => readCellValue(cell));
    if (!cells.length) return;
    lines.push(`| ${cells.join(" | ")} |`);
    if (rIdx === 0) lines.push(`| ${cells.map(() => "---").join(" | ")} |`);
  });
  return lines.join("\n");
}

function getSelectedCellsTsv(tbl) {
  const b = getSelectedTableBounds(tbl);
  if (!b) return "";
  const rowsTxt = [];
  for (let r = b.minR; r <= b.maxR; r++) {
    const rowCells = [];
    for (let c = b.minC; c <= b.maxC; c++) {
      const td = tbl.rows[r]?.cells[c];
      const typed = td && FT_WIDGET_TYPES.has(td.getAttribute("data-col-type"));
      const txt = typed ? readCellValue(td) : td?.textContent || "";
      rowCells.push(txt.replace(/\t/g, " ").replace(/\r?\n/g, " ").trim());
    }
    rowsTxt.push(rowCells.join("\t"));
  }
  return rowsTxt.join("\n");
}

// Paste a TSV grid (Excel / Google Sheets) starting at the active cell
function pasteTextGridAtActiveCell(text) {
  const tbl = activeEditableTable;
  if (!tbl || !activeEditableCell || !tbl.contains(activeEditableCell)) return false;
  if (!text.includes("\t") && !text.includes("\n")) return false;
  const grid = text
    .replace(/\r\n/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => line.split("\t"));
  if (grid.length <= 1 && (grid[0]?.length || 0) <= 1) return false;
  const startR = activeEditableCell.parentElement.rowIndex;
  const startC = activeEditableCell.cellIndex;
  const width = Math.max(...grid.map((r) => r.length));
  while ((tbl.rows[0]?.cells.length || 0) < startC + width) addTableColumn(tbl);
  while (tbl.rows.length < startR + grid.length) addTableRow(tbl);
  for (let cOff = 0; cOff < width; cOff++) ensureSelectOptions(tbl, startC + cOff, grid.map((r) => r[cOff]));
  const cols = getTableCols(tbl);
  grid.forEach((rowVals, rOff) => {
    rowVals.forEach((val, cOff) => {
      const target = tbl.rows[startR + rOff]?.cells[startC + cOff];
      if (!target) return;
      const spec = cols[startC + cOff] || { t: "text" };
      if (target.tagName === "TD" && spec.t !== "text") {
        applyCellType(target, spec, val.trim());
      } else {
        target.textContent = val.trim();
      }
    });
  });
  refreshTableColumnResizers(tbl);
  activeEditableTable = tbl;
  selectTableRectRange(tbl, startR, startC, startR + grid.length - 1, startC + width - 1);
  syncTableToolsBarUI();
  syncRichEditorToNote();
  return true;
}

// ----------------------------------------------------------------------------
// Column types, sorting and task tables
// ----------------------------------------------------------------------------

// Values pasted or typed into a select column become options of that column
function ensureSelectOptions(tbl, cIdx, values) {
  const cols = getTableCols(tbl);
  const spec = cols[cIdx];
  if (spec?.t !== "select") return;
  let changed = false;
  values.forEach((raw) => {
    const v = String(raw || "").replace(/[|{}]/g, "").trim();
    if (v && !spec.o.some((o) => o.v === v)) {
      spec.o.push({ v, c: FT_COLORS[(spec.o.length % (FT_COLORS.length - 1)) + 1].id });
      changed = true;
    }
  });
  if (changed) writeTableCols(tbl, cols);
}

function setColumnType(tbl, cIdx, type) {
  if (!tbl || !FT_COL_TYPE_IDS.has(type)) return;
  const cols = getTableCols(tbl);
  const prev = cols[cIdx];
  if (!prev || prev.t === type) return;
  const rows = getAllTableRows(tbl).filter((tr) => tr !== tbl.rows[0]);
  const values = rows.map((tr) => readCellValue(tr.cells[cIdx]));
  const next = { t: type, i: prev.i };
  if (type === "select") {
    // Like Notion: the values already typed in the column become its options
    const opts = prev.t === "select" ? [...prev.o] : [];
    values.forEach((v) => {
      const s = v.replace(/^\[( |x|X)\]$/, "").trim();
      if (s && !opts.some((o) => o.v === s)) opts.push({ v: s, c: FT_COLORS[(opts.length % (FT_COLORS.length - 1)) + 1].id });
    });
    next.o = opts;
  }
  cols[cIdx] = next;
  writeTableCols(tbl, cols);
  rows.forEach((tr, i) => {
    let v = values[i];
    if (type === "check") v = /^(\[x\]|x|sim|ok|feito|feita|concluído|concluída|true|1)$/i.test(v) ? "[x]" : "[ ]";
    else if (prev.t === "check") v = isCheckedCellValue(v) ? "Sim" : "";
    else if (type === "date") v = parseLooseDate(v);
    applyCellType(tr.cells[cIdx], next, v);
  });
  syncTaskTableStructure(tbl);
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
  const label = FT_COL_TYPES.find((t) => t.id === type)?.label || type;
  showToast(`Coluna convertida em ${label.toLowerCase()}.`);
}

function cellSortKey(cell, spec) {
  const v = readCellValue(cell);
  if (spec.t === "check") return isCheckedCellValue(v) ? 1 : 0;
  if (spec.t === "number") {
    const n = parseFloat(v.replace(/\./g, "").replace(",", "."));
    return Number.isNaN(n) ? null : n;
  }
  if (spec.t === "select") {
    const idx = spec.o.findIndex((o) => o.v === v);
    return v ? (idx < 0 ? 9999 : idx) : null;
  }
  if (spec.t === "date") return parseLooseDate(v) || null;
  const txt = (cell?.textContent || "").trim();
  return txt || null;
}

function sortTableByColumn(tbl, cIdx, dir = 1) {
  const tbody = tbl?.tBodies[0];
  if (!tbody) return;
  const spec = getTableCols(tbl)[cIdx];
  if (!spec) return;
  const rows = Array.from(tbody.rows).map((tr, i) => ({ tr, i, k: cellSortKey(tr.cells[cIdx], spec) }));
  rows.sort((a, b) => {
    if (a.k === null && b.k === null) return a.i - b.i;
    if (a.k === null) return 1; // empty cells always last
    if (b.k === null) return -1;
    const cmp =
      typeof a.k === "number" && typeof b.k === "number"
        ? a.k - b.k
        : String(a.k).localeCompare(String(b.k), "pt-BR", { numeric: true, sensitivity: "base" });
    return cmp ? cmp * dir : a.i - b.i;
  });
  rows.forEach(({ tr }) => tbody.appendChild(tr));
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
}

function buildTaskDoneSectionHtml(kind, innerHtml = "") {
  const body =
    kind === "table"
      ? `<table class="folio-table ft-done-table"><colgroup></colgroup><tbody>${innerHtml}</tbody></table>`
      : `<ul class="task-done-list">${innerHtml}</ul>`;
  return `<div class="${kind === "table" ? "ft-done-section" : "task-done-section"} done-section" contenteditable="false" data-open="false"><div class="done-head"><button type="button" class="done-toggle" aria-expanded="false" title="Mostrar ou esconder as tarefas concluídas"><span class="done-chevron">${icon("chevron-right", 13)}</span><span>Concluídas</span><span class="done-count">0</span></button><button type="button" class="done-clear" title="Excluir todas as tarefas concluídas">Limpar</button></div><div class="done-body">${body}</div></div>`;
}

function buildTaskDoneSectionEl(kind) {
  const tpl = document.createElement("template");
  tpl.innerHTML = buildTaskDoneSectionHtml(kind);
  return tpl.content.firstElementChild;
}

function updateDoneSectionCount(section) {
  if (!section) return 0;
  const isTable = section.classList.contains("ft-done-section");
  const n = section.querySelectorAll(isTable ? ".ft-done-table tr" : "li.task-item").length;
  const countEl = section.querySelector(".done-count");
  if (countEl) countEl.textContent = String(n);
  if (!isTable && n === 0) section.remove();
  else section.hidden = n === 0;
  return n;
}

function pulseDoneCount(section) {
  const countEl = section?.querySelector(".done-count");
  if (!countEl) return;
  countEl.classList.remove("is-pulsing");
  void countEl.offsetWidth;
  countEl.classList.add("is-pulsing");
}

// Keeps the completed rows table aligned with the main one
function syncDoneTableLook(tbl) {
  const done = getDoneTable(tbl);
  if (!done) return;
  ["data-table-style", "data-table-accent", "data-table-compact"].forEach((attr) => {
    const v = tbl.getAttribute(attr);
    if (v) done.setAttribute(attr, v);
    else done.removeAttribute(attr);
  });
  const total = tbl.getBoundingClientRect().width;
  const heads = Array.from(tbl.rows[0]?.cells || []);
  if (!total || !heads.length) return;
  const cg = done.querySelector("colgroup") || done.insertBefore(document.createElement("colgroup"), done.firstChild);
  cg.innerHTML = heads.map((th) => `<col style="width:${((th.getBoundingClientRect().width / total) * 100).toFixed(3)}%">`).join("");
}

// Moves checked rows of a task table into its "Concluídas" section (and back)
function syncTaskTableStructure(tbl) {
  const wrap = tbl?.closest(".folio-table-wrap");
  if (!wrap) return;
  const isTasks = isTaskTable(tbl);
  wrap.classList.toggle("is-task-table", isTasks);
  const addRowBtn = wrap.querySelector(":scope > .ft-edge-add-row");
  if (addRowBtn) addRowBtn.textContent = isTasks ? "+ Nova tarefa" : "+ Nova linha";
  const tbody = tbl.tBodies[0];
  let section = wrap.querySelector(":scope > .ft-done-section");
  const checkIdx = isTasks ? taskCheckColIndex(tbl) : -1;
  if (checkIdx < 0) {
    if (section) {
      Array.from(section.querySelector(".ft-done-table")?.rows || []).forEach((tr) => tbody?.appendChild(tr));
      section.remove();
    }
    return;
  }
  if (!section) {
    section = buildTaskDoneSectionEl("table");
    wrap.appendChild(section);
  }
  const doneBody = section.querySelector(".ft-done-table tbody");
  Array.from(tbody?.rows || []).forEach((tr) => {
    const cb = tr.cells[checkIdx]?.querySelector(".ft-cell-check");
    if (cb?.checked && !taskCompletionTimers.has(tr)) doneBody.appendChild(tr);
  });
  Array.from(doneBody.rows).forEach((tr) => {
    const cb = tr.cells[checkIdx]?.querySelector(".ft-cell-check");
    if (!cb?.checked) tbody?.appendChild(tr);
  });
  syncDoneTableLook(tbl);
  updateDoneSectionCount(section);
}

function toggleTaskTable(tbl) {
  if (!tbl) return;
  if (isTaskTable(tbl)) {
    tbl.removeAttribute("data-table-kind");
    syncTaskTableStructure(tbl);
    showToast("A tabela voltou a ser uma tabela comum.");
  } else {
    tbl.setAttribute("data-table-kind", "tasks");
    if (taskCheckColIndex(tbl) < 0) {
      insertColumnCells(tbl, 0, "");
      const cols = getTableCols(tbl);
      cols[0] = { t: "check" };
      writeTableCols(tbl, cols);
      getAllTableRows(tbl).forEach((tr) => {
        if (tr !== tbl.rows[0]) applyCellType(tr.cells[0], cols[0], "[ ]");
      });
      const cg = ensureTableColgroup(tbl);
      if (cg?.children[0]) cg.children[0].style.width = "44px";
      refreshTableColumnResizers(tbl);
    }
    syncTaskTableStructure(tbl);
    showToast("Tabela de tarefas: marque a caixa para concluir uma linha.");
  }
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
}

// ----------------------------------------------------------------------------
// Completing tasks: strike-through, then after 5 s the item slides out to the
// right, the ones below move up and it lands in the "Concluídas" section.
// ----------------------------------------------------------------------------

const TASK_COMPLETE_DELAY_MS = 5000;
const taskCompletionTimers = new Map();

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function scheduleTaskCompletion(el, run) {
  cancelTaskCompletion(el);
  taskCompletionTimers.set(
    el,
    setTimeout(() => {
      taskCompletionTimers.delete(el);
      if (el.isConnected) run();
    }, TASK_COMPLETE_DELAY_MS)
  );
}

function cancelTaskCompletion(el) {
  const t = taskCompletionTimers.get(el);
  if (t) clearTimeout(t);
  taskCompletionTimers.delete(el);
}

// Runs `done` once the element's exit animation ends (with a timeout fallback)
function afterExitAnimation(el, done) {
  let fired = false;
  const finish = () => {
    if (fired) return;
    fired = true;
    done();
  };
  if (prefersReducedMotion()) {
    finish();
    return;
  }
  el.addEventListener("animationend", finish, { once: true });
  setTimeout(finish, 420);
}

function handleTableCheckChange(input) {
  const tr = input.closest("tr");
  const doneTbl = input.closest(".ft-done-table");
  if (doneTbl) {
    const tbl = doneTbl.closest(".folio-table-wrap")?.querySelector("table.folio-table");
    if (tbl && tr && !input.checked) restoreTableTaskRow(tbl, tr);
    return;
  }
  const tbl = input.closest("table.folio-table");
  const td = input.closest("td");
  const checkIdx = isTaskTable(tbl) ? taskCheckColIndex(tbl) : -1;
  if (!tbl || !tr || checkIdx < 0 || td?.cellIndex !== checkIdx) {
    syncRichEditorToNote();
    return;
  }
  if (input.checked) {
    tr.classList.add("is-completing");
    scheduleTaskCompletion(tr, () => completeTableTaskRow(tbl, tr));
  } else {
    cancelTaskCompletion(tr);
    tr.classList.remove("is-completing");
  }
  syncRichEditorToNote();
}

function completeTableTaskRow(tbl, tr) {
  const wrap = tbl.closest(".folio-table-wrap");
  if (!wrap || !tr.isConnected || !tbl.contains(tr)) return;
  if (activeEditableCell && tr.contains(activeEditableCell)) {
    activeEditableCell = null;
    selectedTableCells.clear();
  }
  tr.classList.add("is-leaving");
  afterExitAnimation(tr, () => {
    if (!tr.isConnected || !tbl.contains(tr)) return;
    // An empty row takes its place and shrinks, so the rows below (and the
    // rest of the note) move up smoothly
    let spacerCell = null;
    if (!prefersReducedMotion()) {
      const spacer = document.createElement("tr");
      spacer.className = "ft-row-spacer";
      spacer.setAttribute("contenteditable", "false");
      spacerCell = document.createElement("td");
      spacerCell.colSpan = tr.cells.length;
      spacerCell.style.height = `${tr.getBoundingClientRect().height}px`;
      spacer.appendChild(spacerCell);
      tr.before(spacer);
    }
    let section = wrap.querySelector(":scope > .ft-done-section");
    if (!section) {
      section = buildTaskDoneSectionEl("table");
      wrap.appendChild(section);
    }
    const body = section.querySelector(".ft-done-table tbody");
    tr.classList.remove("is-completing", "is-leaving");
    body.insertBefore(tr, body.firstChild);
    syncDoneTableLook(tbl);
    updateDoneSectionCount(section);
    pulseDoneCount(section);
    if (spacerCell) {
      void spacerCell.offsetHeight;
      spacerCell.style.height = "0px";
      setTimeout(() => spacerCell.parentElement?.remove(), 320);
    }
    syncTableHeaderStrips(tbl);
    syncTableToolsBarUI();
    syncRichEditorToNote();
  });
}

function restoreTableTaskRow(tbl, tr) {
  const section = tr.closest(".ft-done-section");
  const tbody = tbl.tBodies[0];
  if (!tbody) return;
  cancelTaskCompletion(tr);
  tr.classList.remove("is-completing", "is-leaving");
  tbody.appendChild(tr);
  tr.classList.add("is-restored");
  setTimeout(() => tr.classList.remove("is-restored"), 450);
  updateDoneSectionCount(section);
  syncTableHeaderStrips(tbl);
  syncRichEditorToNote();
}

function handleChecklistToggle(li, checked) {
  li.dataset.checked = String(checked);
  if (li.closest(".task-done-section")) {
    if (!checked) restoreChecklistItem(li);
    return;
  }
  if (checked) {
    li.classList.add("is-done", "is-completing");
    scheduleTaskCompletion(li, () => completeChecklistItem(li));
  } else {
    cancelTaskCompletion(li);
    li.classList.remove("is-done", "is-completing");
  }
  syncRichEditorToNote();
}

function completeChecklistItem(li) {
  const ul = li.parentElement;
  if (!ul || !li.isConnected) return;
  // Keep the caret out of the item that is about to leave
  const sel = window.getSelection();
  if (sel?.anchorNode && li.contains(sel.anchorNode)) {
    const neighbor = li.nextElementSibling || li.previousElementSibling;
    const txt = neighbor?.querySelector(".task-text");
    if (txt) placeCaretAtEnd(txt);
    else sel.removeAllRanges();
  }
  li.classList.add("is-leaving");
  afterExitAnimation(li, () => {
    if (!li.isConnected) return;
    const moveIntoSection = () => {
      let section = ul.nextElementSibling?.classList.contains("task-done-section") ? ul.nextElementSibling : null;
      if (!section) {
        section = buildTaskDoneSectionEl("list");
        ul.after(section);
      }
      li.classList.remove("is-completing", "is-leaving", "is-collapsing");
      li.classList.add("is-done");
      li.removeAttribute("style");
      section.querySelector(".task-done-list")?.prepend(li);
      updateDoneSectionCount(section);
      pulseDoneCount(section);
      syncRichEditorToNote();
    };
    if (prefersReducedMotion()) {
      moveIntoSection();
      return;
    }
    // Collapse the item's height so everything below glides up
    const h = li.getBoundingClientRect().height;
    li.style.height = `${h}px`;
    li.classList.add("is-collapsing");
    void li.offsetHeight;
    li.style.height = "0px";
    setTimeout(moveIntoSection, 260);
  });
}

function restoreChecklistItem(li) {
  const section = li.closest(".task-done-section");
  if (!section) return;
  cancelTaskCompletion(li);
  let ul = section.previousElementSibling;
  if (!ul?.matches("ul.rich-checklist")) {
    ul = document.createElement("ul");
    ul.className = "rich-checklist";
    section.before(ul);
  }
  li.classList.remove("is-done", "is-completing", "is-leaving", "is-collapsing");
  li.dataset.checked = "false";
  const cb = li.querySelector('input[type="checkbox"]');
  if (cb) cb.checked = false;
  ul.appendChild(li);
  li.classList.add("is-restored");
  setTimeout(() => li.classList.remove("is-restored"), 450);
  updateDoneSectionCount(section);
  syncRichEditorToNote();
}

function toggleDoneSection(section) {
  const open = section.getAttribute("data-open") !== "true";
  section.setAttribute("data-open", String(open));
  section.querySelector(".done-toggle")?.setAttribute("aria-expanded", String(open));
  if (open && section.classList.contains("ft-done-section")) {
    const tbl = section.closest(".folio-table-wrap")?.querySelector("table.folio-table");
    if (tbl) syncDoneTableLook(tbl);
  }
}

function clearDoneSection(section) {
  const isTable = section.classList.contains("ft-done-section");
  const items = section.querySelectorAll(isTable ? ".ft-done-table tr" : "li.task-item");
  const n = items.length;
  if (!n) return;
  items.forEach((el) => el.remove());
  updateDoneSectionCount(section);
  syncRichEditorToNote();
  showToast(n === 1 ? "1 tarefa concluída excluída (Ctrl+Z desfaz)." : `${n} tarefas concluídas excluídas (Ctrl+Z desfaz).`);
}

// ----------------------------------------------------------------------------
// Cell editors: select options (with colors) and a small calendar
// ----------------------------------------------------------------------------

let cellPopoverCell = null;

function getCellPopover() {
  let pop = $("ft-cell-popover");
  if (!pop) {
    pop = document.createElement("div");
    pop.id = "ft-cell-popover";
    pop.className = "popover-card ft-cell-popover";
    pop.setAttribute("role", "dialog");
    pop.hidden = true;
    pop.addEventListener("mousedown", (e) => {
      if (!e.target.closest("input")) e.preventDefault();
    });
    document.body.appendChild(pop);
  }
  return pop;
}

function closeCellPopover() {
  const pop = $("ft-cell-popover");
  if (pop && !pop.hidden) {
    pop.hidden = true;
    pop.innerHTML = "";
  }
  pop?.classList.remove("is-color");
  cellPopoverCell?.classList.remove("is-editing-cell");
  cellPopoverCell = null;
}

function placeFloatingNear(pop, rect) {
  const pr = pop.getBoundingClientRect();
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - pr.width - 8));
  const below = rect.bottom + 4;
  const top = below + pr.height <= window.innerHeight - 8 ? below : Math.max(8, rect.top - pr.height - 4);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function openCellEditor(cell) {
  if (!cell || !canEditActiveNote() || cell.closest(".ft-done-table")) return;
  const type = cell.getAttribute("data-col-type");
  if (type === "select") openSelectCellPopover(cell);
  else if (type === "date") openDateCellPopover(cell);
}

function openSelectCellPopover(cell) {
  const tbl = cell.closest("table.folio-table");
  if (!tbl) return;
  const cIdx = cell.cellIndex;
  const pop = getCellPopover();
  closeCellPopover();
  cellPopoverCell = cell;
  cell.classList.add("is-editing-cell");
  let query = "";
  let hi = 0;
  let editing = null;

  const spec = () => getTableCols(tbl)[cIdx] || { t: "select", o: [] };
  const current = () => readCellValue(cell);
  const nextColor = () => FT_COLORS[(spec().o.length % (FT_COLORS.length - 1)) + 1].id;
  const saveOptions = (opts, renameMap = null) => {
    const cols = getTableCols(tbl);
    cols[cIdx] = { t: "select", o: opts };
    writeTableCols(tbl, cols);
    refreshColumnCells(tbl, cIdx, renameMap);
    syncRichEditorToNote();
  };
  const pick = (value) => {
    applyCellType(cell, spec(), value);
    syncRichEditorToNote();
    closeCellPopover();
  };
  const create = (raw) => {
    const v = raw.replace(/[|{}]/g, "").trim().slice(0, 60);
    if (!v) return;
    if (!spec().o.some((o) => o.v === v)) saveOptions([...spec().o, { v, c: nextColor() }]);
    pick(v);
  };
  const visibleOptions = () => {
    const q = normalizeSearchText(query);
    return spec().o.filter((o) => !q || normalizeSearchText(o.v).includes(q));
  };
  const chip = (v, c) => `<span class="ft-select" data-color="${c}">${escapeHtml(v)}</span>`;

  const renderList = () => {
    const list = pop.querySelector(".ftp-list");
    if (!list) return;
    const opts = visibleOptions();
    const exact = spec().o.some((o) => o.v.toLowerCase() === query.trim().toLowerCase());
    const canCreate = query.trim() && !exact;
    const total = opts.length + (canCreate ? 1 : 0);
    hi = total ? Math.max(0, Math.min(hi, total - 1)) : 0;
    const cur = current();
    let html = opts
      .map(
        (o, i) =>
          `<div class="ftp-opt${i === hi ? " is-hi" : ""}${o.v === cur ? " is-current" : ""}" data-opt="${escapeHtml(o.v)}">${chip(o.v, o.c)}<span class="ftp-opt-check">${o.v === cur ? icon("check", 14) : ""}</span><button type="button" class="ftp-more" data-edit-opt="${escapeHtml(o.v)}" title="Editar opção">${icon("ellipsis", 14)}</button></div>`
      )
      .join("");
    if (canCreate) {
      html += `<div class="ftp-opt ftp-create${opts.length === hi ? " is-hi" : ""}" data-create="1"><span class="ftp-create-lbl">Criar</span>${chip(query.trim(), nextColor())}</div>`;
    }
    if (!html) html = '<div class="ftp-empty">Digite para criar a primeira opção</div>';
    list.innerHTML = html;
  };

  const render = () => {
    if (editing !== null) {
      const opt = spec().o.find((o) => o.v === editing);
      if (!opt) {
        editing = null;
        render();
        return;
      }
      pop.innerHTML = `
        <div class="ftp-edit-head">
          <button type="button" class="ftp-icon-btn" data-back="1" title="Voltar">${icon("chevron-left", 15)}</button>
          <span>Editar opção</span>
        </div>
        <input type="text" class="ftp-input" data-rename="1" value="${escapeHtml(opt.v)}" maxlength="60" aria-label="Nome da opção">
        <div class="ftp-sec-lbl">Cor</div>
        <div class="ftp-colors">${FT_COLORS.map(
          (c) =>
            `<button type="button" class="ftp-color-row${c.id === opt.c ? " is-current" : ""}" data-pick-color="${c.id}"><span class="ftp-swatch" data-color="${c.id}"></span><span>${c.label}</span><span class="ftp-opt-check">${c.id === opt.c ? icon("check", 14) : ""}</span></button>`
        ).join("")}</div>
        <button type="button" class="menu-item menu-item-danger ftp-delete" data-delete-opt="1"><span class="menu-item-icon">${icon("trash-2", 15)}</span><span>Excluir opção</span></button>`;
      const inp = pop.querySelector("[data-rename]");
      const commitRename = () => {
        const nv = inp.value.replace(/[|{}]/g, "").trim().slice(0, 60);
        if (!nv || nv === editing || spec().o.some((o) => o.v === nv)) return;
        saveOptions(
          spec().o.map((o) => (o.v === editing ? { ...o, v: nv } : o)),
          { [editing]: nv }
        );
        editing = nv;
      };
      inp.addEventListener("change", commitRename);
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commitRename();
          editing = null;
          render();
        }
      });
      return;
    }
    pop.innerHTML = `
      <input type="text" class="ftp-input" data-search="1" placeholder="Buscar ou criar opção" value="${escapeHtml(query)}" aria-label="Buscar ou criar opção">
      <div class="ftp-sec-lbl">Selecione uma opção ou crie uma</div>
      <div class="ftp-list"></div>
      ${current() ? `<button type="button" class="ftp-clear" data-clear="1">${icon("x", 13)}<span>Remover seleção</span></button>` : ""}`;
    renderList();
    const inp = pop.querySelector("[data-search]");
    inp.addEventListener("input", () => {
      query = inp.value;
      hi = 0;
      renderList();
    });
    inp.addEventListener("keydown", (e) => {
      const opts = visibleOptions();
      const exact = spec().o.some((o) => o.v.toLowerCase() === query.trim().toLowerCase());
      const total = opts.length + (query.trim() && !exact ? 1 : 0);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (total) hi = (hi + (e.key === "ArrowDown" ? 1 : -1) + total) % total;
        renderList();
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (hi < opts.length) pick(opts[hi].v);
        else if (query.trim()) create(query);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeCellPopover();
      }
    });
    requestAnimationFrame(() => inp.focus());
  };

  pop.onclick = (e) => {
    const editBtn = e.target.closest("[data-edit-opt]");
    if (editBtn) {
      e.stopPropagation();
      editing = editBtn.getAttribute("data-edit-opt");
      render();
      return;
    }
    if (e.target.closest("[data-back]")) {
      editing = null;
      render();
      return;
    }
    const colorBtn = e.target.closest("[data-pick-color]");
    if (colorBtn && editing !== null) {
      const c = colorBtn.getAttribute("data-pick-color");
      saveOptions(spec().o.map((o) => (o.v === editing ? { ...o, c } : o)));
      render();
      return;
    }
    if (e.target.closest("[data-delete-opt]") && editing !== null) {
      const gone = editing;
      editing = null;
      saveOptions(
        spec().o.filter((o) => o.v !== gone),
        { [gone]: "" }
      );
      render();
      return;
    }
    if (e.target.closest("[data-clear]")) {
      pick("");
      return;
    }
    if (e.target.closest("[data-create]")) {
      create(query);
      return;
    }
    const optRow = e.target.closest("[data-opt]");
    if (optRow) pick(optRow.getAttribute("data-opt"));
  };

  render();
  pop.hidden = false;
  placeFloatingNear(pop, cell.getBoundingClientRect());
}

function openDateCellPopover(cell) {
  const tbl = cell.closest("table.folio-table");
  if (!tbl) return;
  const pop = getCellPopover();
  closeCellPopover();
  cellPopoverCell = cell;
  cell.classList.add("is-editing-cell");
  const value = parseLooseDate(readCellValue(cell));
  const shown = parseIsoDate(value) || new Date();
  let viewY = shown.getFullYear();
  let viewM = shown.getMonth();
  const todayIso = toIsoDate(new Date());

  const setDate = (iso) => {
    applyCellType(cell, getTableCols(tbl)[cell.cellIndex] || { t: "date" }, iso);
    syncRichEditorToNote();
    closeCellPopover();
  };

  const render = () => {
    const first = new Date(viewY, viewM, 1);
    const startPad = first.getDay();
    const daysIn = new Date(viewY, viewM + 1, 0).getDate();
    let days = "";
    for (let i = 0; i < startPad; i++) days += '<span class="ftp-day is-pad"></span>';
    for (let d = 1; d <= daysIn; d++) {
      const iso = toIsoDate(new Date(viewY, viewM, d));
      const cls = `${iso === todayIso ? " is-today" : ""}${iso === value ? " is-current" : ""}`;
      days += `<button type="button" class="ftp-day${cls}" data-day="${iso}">${d}</button>`;
    }
    pop.innerHTML = `
      <div class="ftp-cal-head">
        <button type="button" class="ftp-icon-btn" data-month="-1" title="Mês anterior">${icon("chevron-left", 15)}</button>
        <span class="ftp-cal-title">${FT_MONTHS_LONG[viewM][0].toUpperCase()}${FT_MONTHS_LONG[viewM].slice(1)} de ${viewY}</span>
        <button type="button" class="ftp-icon-btn" data-month="1" title="Próximo mês">${icon("chevron-right", 15)}</button>
      </div>
      <div class="ftp-cal">${["D", "S", "T", "Q", "Q", "S", "S"].map((w) => `<span class="ftp-wd">${w}</span>`).join("")}${days}</div>
      <div class="ftp-quick">
        <button type="button" data-quick="0">Hoje</button>
        <button type="button" data-quick="1">Amanhã</button>
        <button type="button" data-quick="7">Em 1 semana</button>
      </div>
      ${value ? `<button type="button" class="ftp-clear" data-clear="1">${icon("x", 13)}<span>Limpar data</span></button>` : ""}`;
  };

  pop.onclick = (e) => {
    const monthBtn = e.target.closest("[data-month]");
    if (monthBtn) {
      viewM += Number(monthBtn.getAttribute("data-month"));
      if (viewM < 0) {
        viewM = 11;
        viewY--;
      } else if (viewM > 11) {
        viewM = 0;
        viewY++;
      }
      render();
      return;
    }
    const dayBtn = e.target.closest("[data-day]");
    if (dayBtn) {
      setDate(dayBtn.getAttribute("data-day"));
      return;
    }
    const quick = e.target.closest("[data-quick]");
    if (quick) {
      const d = new Date();
      d.setDate(d.getDate() + Number(quick.getAttribute("data-quick")));
      setDate(toIsoDate(d));
      return;
    }
    if (e.target.closest("[data-clear]")) setDate("");
  };

  render();
  pop.hidden = false;
  placeFloatingNear(pop, cell.getBoundingClientRect());
}

// ----------------------------------------------------------------------------
// Table actions shared by the toolbar, the right-click menu and the column menu
// ----------------------------------------------------------------------------

// Google-style color box for cell fill and text color. The colors are the same
// in every theme; text on a filled cell picks black or white for contrast.
const FT_PALETTE_ROWS = [
  ["#000000", "#434343", "#666666", "#999999", "#B7B7B7", "#CCCCCC", "#D9D9D9", "#EFEFEF", "#F3F3F3", "#FFFFFF"],
  ["#980000", "#FF0000", "#FF9900", "#FFFF00", "#00FF00", "#00FFFF", "#4A86E8", "#0000FF", "#9900FF", "#FF00FF"],
  ["#E6B8AF", "#F4CCCC", "#FCE5CD", "#FFF2CC", "#D9EAD3", "#D0E0E3", "#C9DAF8", "#CFE2F3", "#D9D2E9", "#EAD1DC"],
  ["#DD7E6B", "#EA9999", "#F9CB9C", "#FFE599", "#B6D7A8", "#A2C4C9", "#A4C2F4", "#9FC5E8", "#B4A7D6", "#D5A6BD"],
  ["#CC4125", "#E06666", "#F6B26B", "#FFD966", "#93C47D", "#76A5AF", "#6D9EEB", "#6FA8DC", "#8E7CC3", "#C27BA0"],
  ["#A61C00", "#CC0000", "#E69138", "#F1C232", "#6AA84F", "#45818E", "#3C78D8", "#3D85C6", "#674EA7", "#A64D79"],
  ["#85200C", "#990000", "#B45F06", "#BF9000", "#38761D", "#134F5C", "#1155CC", "#0B5394", "#351C75", "#741B47"],
  ["#5B0F00", "#660000", "#783F04", "#7F6000", "#274E13", "#0C343D", "#1C4587", "#073763", "#20124D", "#4C1130"],
];
const FT_PALETTE_GRAYS = ["Preto", "Cinza-escuro 4", "Cinza-escuro 3", "Cinza-escuro 2", "Cinza-escuro 1", "Cinza", "Cinza-claro 1", "Cinza-claro 2", "Cinza-claro 3", "Branco"];
const FT_PALETTE_HUES = ["Vermelho-escuro", "Vermelho", "Laranja", "Amarelo", "Verde", "Ciano", "Azul-claro", "Azul", "Roxo", "Magenta"];
const FT_PALETTE_TONES = ["", "", " claro 3", " claro 2", " claro 1", " escuro 1", " escuro 2", " escuro 3"];

function ftPaletteName(r, c) {
  return r === 0 ? FT_PALETTE_GRAYS[c] : FT_PALETTE_HUES[c] + FT_PALETTE_TONES[r];
}

function ftParseColor(value) {
  const v = String(value || "").trim();
  let m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h.split("").map((ch) => ch + ch).join("");
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  m = v.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
  }
  return null;
}

// Black or white text, whichever reads better on a solid fill ("" for translucent fills)
function ftReadableTextOn(bg) {
  const c = ftParseColor(bg);
  if (!c || c.a < 0.6) return "";
  const lin = (x) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  return lum > 0.18 ? "#1F1F1F" : "#FFFFFF";
}

function applyCellAutoTextColor(cell) {
  if (!cell || cell.getAttribute("data-cell-fg")) return;
  cell.style.color = ftReadableTextOn(cell.getAttribute("data-cell-bg"));
}

// Color box: Preenchimento / Texto tabs, the palette, "Nenhuma" and a custom color.
// Used by the Células tray and by the "Cores…" item of the table right-click menu.
function buildCellColorPanel() {
  const panel = document.createElement("div");
  panel.className = "ft-color-panel";
  panel.setAttribute("data-target", "bg");
  const swatches = FT_PALETTE_ROWS.map((row, r) =>
    row
      .map((hex, c) => {
        const name = ftPaletteName(r, c);
        return `<button type="button" class="docs-swatch" data-ft-sw="${hex}" style="--sw:${hex}" title="${name}" aria-label="${name}"></button>`;
      })
      .join(""),
  ).join("");
  panel.innerHTML = `
    <div class="ft-color-head">
      <div class="qa-tbl-seg" role="group" aria-label="Aplicar a cor em">
        <button type="button" data-ft-color-tab="bg" aria-pressed="true">Preenchimento</button>
        <button type="button" data-ft-color-tab="fg" aria-pressed="false">Texto</button>
      </div>
      <button type="button" class="docs-color-reset" data-ft-color-reset title="Remover a cor">Nenhuma</button>
    </div>
    <div class="docs-color-matrix">${swatches}</div>
    <label class="docs-color-custom-btn" title="Escolher cor personalizada">
      <span>+ Personalizada</span>
      <input type="color" value="#4A86E8" aria-label="Cor personalizada">
    </label>`;
  const pick = (value) => {
    const target = panel.getAttribute("data-target") === "fg" ? "fg" : "bg";
    runTableAction(target === "bg" ? "cell-bg" : "cell-fg", value);
    syncCellColorPanels();
  };
  panel.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-ft-color-tab]");
    if (tab) {
      e.preventDefault();
      e.stopPropagation();
      panel.setAttribute("data-target", tab.getAttribute("data-ft-color-tab"));
      syncCellColorPanels();
      return;
    }
    const sw = e.target.closest("[data-ft-sw]");
    if (sw) {
      e.preventDefault();
      e.stopPropagation();
      pick(sw.getAttribute("data-ft-sw"));
      return;
    }
    if (e.target.closest("[data-ft-color-reset]")) {
      e.preventDefault();
      e.stopPropagation();
      pick("");
    }
  });
  const custom = panel.querySelector('input[type="color"]');
  custom.addEventListener("change", () => pick(custom.value.toUpperCase()));
  return panel;
}

// Marks the tab and the swatch of the selected cell's current color
function syncCellColorPanels() {
  const cell = activeEditableCell && activeEditableTable?.contains(activeEditableCell) ? activeEditableCell : null;
  document.querySelectorAll(".ft-color-panel").forEach((panel) => {
    const target = panel.getAttribute("data-target") === "fg" ? "fg" : "bg";
    panel.querySelectorAll("[data-ft-color-tab]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-ft-color-tab") === target));
    });
    const reset = panel.querySelector("[data-ft-color-reset]");
    if (reset) reset.textContent = target === "bg" ? "Nenhuma" : "Automática";
    const current = (cell?.getAttribute(target === "bg" ? "data-cell-bg" : "data-cell-fg") || "").toUpperCase();
    panel.querySelectorAll("[data-ft-sw]").forEach((sw) => {
      sw.classList.toggle("is-active", Boolean(current) && sw.getAttribute("data-ft-sw") === current);
    });
  });
}

// Removes fill, text color, alignment and borders from the cells (content stays)
function resetCellsStyle(cells) {
  cells.forEach((c) => {
    ["data-cell-bg", "data-cell-fg", "data-cell-align", "data-cell-borders"].forEach((a) => c.removeAttribute(a));
    c.style.backgroundColor = "";
    c.style.color = "";
    c.style.textAlign = "";
    ["Top", "Right", "Bottom", "Left"].forEach((s) => {
      c.style[`border${s}`] = "";
    });
    if (!c.getAttribute("style")) c.removeAttribute("style");
  });
  if (cells.length) syncRichEditorToNote();
}

function cellsHaveStyle(cells) {
  return cells.some((c) => ["data-cell-bg", "data-cell-fg", "data-cell-align", "data-cell-borders"].some((a) => c.hasAttribute(a)));
}

function openCellColorPopover(x, y) {
  closeCellPopover();
  const pop = getCellPopover();
  pop.innerHTML = "";
  pop.classList.add("is-color");
  pop.appendChild(buildCellColorPanel());
  syncCellColorPanels();
  pop.hidden = false;
  placeFloatingNear(pop, { left: x, right: x, top: y, bottom: y });
}

// Inserts an empty column at `idx` in the table and its completed rows
function insertColumnCells(tbl, idx, headerText = null) {
  const colCount = tbl.rows[0]?.cells.length || 0;
  const target = Math.max(0, Math.min(colCount, idx));
  const cols = getTableCols(tbl);
  getAllTableRows(tbl).forEach((row) => {
    const isHead = row === tbl.rows[0];
    const cell = document.createElement(isHead ? "th" : "td");
    cell.textContent = isHead ? headerText ?? `Coluna ${colCount + 1}` : "";
    cell.setAttribute("data-col-type", "text");
    row.insertBefore(cell, row.cells[target] || null);
  });
  cols.splice(target, 0, { t: "text" });
  writeTableCols(tbl, cols);
  const cg = tbl.querySelector(":scope > colgroup");
  if (cg && cg.children.length === colCount) cg.insertBefore(document.createElement("col"), cg.children[target] || null);
  ensureTableColgroup(tbl);
  refreshTableColumnResizers(tbl);
  return target;
}

function moveTableRow(tbl, tr, dir) {
  const tbody = tbl.tBodies[0];
  if (!tr || tr.parentElement !== tbody) return;
  if (dir < 0 && tr.previousElementSibling) tbody.insertBefore(tr, tr.previousElementSibling);
  else if (dir > 0 && tr.nextElementSibling) tbody.insertBefore(tr.nextElementSibling, tr);
  else return;
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
}

function moveTableColumn(tbl, colIdx, dir) {
  const colCount = tbl.rows[0]?.cells.length || 0;
  const other = colIdx + dir;
  if (other < 0 || other >= colCount) return;
  getAllTableRows(tbl).forEach((row) => {
    const a = row.cells[Math.min(colIdx, other)];
    const b = row.cells[Math.max(colIdx, other)];
    if (a && b) row.insertBefore(b, a);
  });
  const cols = getTableCols(tbl);
  [cols[colIdx], cols[other]] = [cols[other], cols[colIdx]];
  writeTableCols(tbl, cols);
  const cg = ensureTableColgroup(tbl);
  if (cg) {
    const wa = cg.children[colIdx]?.style.width || "";
    const wb = cg.children[other]?.style.width || "";
    if (cg.children[colIdx]) cg.children[colIdx].style.width = wb;
    if (cg.children[other]) cg.children[other].style.width = wa;
  }
  refreshTableColumnResizers(tbl);
  activeEditableCell = tbl.rows[activeEditableCell?.parentElement?.rowIndex ?? 0]?.cells[other] || null;
  selectedTableCells = activeEditableCell ? new Set([activeEditableCell]) : new Set();
  wholeTableSelected = false;
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
}

function duplicateTableColumn(tbl, colIdx) {
  getAllTableRows(tbl).forEach((row) => {
    const src = row.cells[colIdx];
    if (!src) return;
    const clone = src.cloneNode(true);
    clone.querySelectorAll(".ft-col-resizer, [data-ft-ui]").forEach((r) => r.remove());
    clone.classList.remove("is-cell-selected", "is-cell-anchor");
    row.insertBefore(clone, src.nextSibling);
  });
  const cols = getTableCols(tbl);
  cols.splice(colIdx + 1, 0, JSON.parse(JSON.stringify(cols[colIdx] || { t: "text" })));
  writeTableCols(tbl, cols);
  ensureTableColgroup(tbl);
  refreshTableColumnResizers(tbl);
  syncTableHeaderStrips(tbl);
  syncTableToolsBarUI();
  syncRichEditorToNote();
  showToast("Coluna duplicada.");
}

function removeTableBlock(tbl) {
  const wrap = tbl.closest(".folio-table-wrap") || tbl;
  wrap.remove();
  activeEditableTable = null;
  activeEditableCell = null;
  selectedTableCells.clear();
  wholeTableSelected = false;
  syncTableToolsBarUI();
  syncRichEditorToNote();
}

function runTableAction(act, arg = null) {
  const tbl = activeEditableTable;
  if (!tbl || !document.contains(tbl) || !canEditActiveNote()) return;
  const tbody = tbl.tBodies[0] || tbl;
  const headerRow = tbl.rows[0];
  const colCount = headerRow ? headerRow.cells.length : 0;
  const curRow = activeEditableCell?.closest("tr") || null;
  const bodyRow = curRow && curRow !== headerRow && curRow.parentElement === tbody ? curRow : null;
  const colIdx = activeEditableCell && tbl.contains(activeEditableCell) ? activeEditableCell.cellIndex : Math.max(0, colCount - 1);

  switch (act) {
    case "add-row-above":
      insertTableRowAt(tbl, Math.max(1, curRow ? curRow.rowIndex : 1));
      break;
    case "add-row":
      addTableRow(tbl, bodyRow);
      syncTableHeaderStrips(tbl);
      break;
    case "add-col-left":
      insertTableColAt(tbl, colIdx);
      break;
    case "add-col":
      insertTableColAt(tbl, colIdx + 1);
      break;
    case "dup-row": {
      const src = bodyRow || tbody.rows[tbody.rows.length - 1];
      if (!src) return;
      const clone = src.cloneNode(true);
      clone.classList.remove("is-completing", "is-leaving", "is-restored");
      clone.querySelectorAll(".is-cell-selected, .is-cell-anchor").forEach((c) => c.classList.remove("is-cell-selected", "is-cell-anchor"));
      tbody.insertBefore(clone, src.nextSibling);
      syncTableHeaderStrips(tbl);
      syncRichEditorToNote();
      showToast("Linha duplicada.");
      break;
    }
    case "dup-col":
      duplicateTableColumn(tbl, colIdx);
      break;
    case "move-row-up":
      moveTableRow(tbl, bodyRow, -1);
      break;
    case "move-row-down":
      moveTableRow(tbl, bodyRow, 1);
      break;
    case "move-col-left":
      moveTableColumn(tbl, colIdx, -1);
      break;
    case "move-col-right":
      moveTableColumn(tbl, colIdx, 1);
      break;
    case "del-row":
      deleteSelectedTableRows(tbl);
      break;
    case "del-col":
      deleteSelectedTableCols(tbl);
      break;
    case "clear-cells":
      clearSelectedTableCells(tbl);
      break;
    case "align-left":
    case "align-center":
    case "align-right":
      applyCellsAlign(getEffectiveSelectedCells(), act.slice(6));
      syncTableToolsBarUI();
      break;
    case "cell-bg":
      applyCellsBg(getEffectiveSelectedCells(), arg || "");
      break;
    case "reset-style":
      resetCellsStyle(getEffectiveSelectedCells());
      syncTableToolsBarUI();
      break;
    case "cell-fg":
      applyCellsFg(getEffectiveSelectedCells(), arg || "");
      break;
    case "col-type":
      setColumnType(tbl, colIdx, arg);
      break;
    case "sort-asc":
      sortTableByColumn(tbl, colIdx, 1);
      break;
    case "sort-desc":
      sortTableByColumn(tbl, colIdx, -1);
      break;
    case "complete-row": {
      const checkIdx = taskCheckColIndex(tbl);
      const cb = bodyRow?.cells[checkIdx]?.querySelector(".ft-cell-check");
      if (cb && !cb.checked) {
        cb.checked = true;
        handleTableCheckChange(cb);
      }
      break;
    }
    case "select-row":
      if (curRow) {
        selectTableRectRange(tbl, curRow.rowIndex, 0, curRow.rowIndex, colCount - 1);
        syncTableToolsBarUI();
      }
      break;
    case "select-col":
      selectTableRectRange(tbl, 0, colIdx, tbl.rows.length - 1, colIdx);
      syncTableToolsBarUI();
      break;
    case "select-table":
      wholeTableSelected = true;
      selectedTableCells = new Set(Array.from(tbl.querySelectorAll("th, td")));
      syncTableToolsBarUI();
      break;
    case "dup-table": {
      const wrap = tbl.closest(".folio-table-wrap") || tbl;
      const tpl = document.createElement("template");
      tpl.innerHTML = renderTableMarkdownToHtml(serializeFolioTableToMd(tbl));
      const fresh = tpl.content.firstElementChild;
      if (!fresh) return;
      wrap.after(fresh);
      enhanceRichTablesIn(els.richEditor);
      syncRichEditorToNote();
      showToast("Tabela duplicada.");
      break;
    }
    case "toggle-compact":
      tbl.setAttribute("data-table-compact", String(tbl.getAttribute("data-table-compact") !== "true"));
      syncTableHeaderStrips(tbl);
      syncTableToolsBarUI();
      syncRichEditorToNote();
      break;
    case "toggle-tasks":
      toggleTaskTable(tbl);
      break;
    case "del-table":
      openModal({
        title: "Excluir tabela",
        description: "Tem certeza que deseja excluir esta tabela da nota?",
        confirmLabel: "Excluir tabela",
        danger: true,
        onConfirm: () => {
          removeTableBlock(tbl);
          showToast("Tabela excluída (Ctrl+Z desfaz).");
        },
      });
      break;
    default:
      break;
  }
}

// Turns "<!-- folio-table:… -->\n| … |" back into table HTML
function renderTableMarkdownToHtml(md) {
  const lines = String(md || "").split(/\r?\n/);
  let meta = null;
  const m = lines[0]?.trim().match(/^<!--\s*folio-table:(\{[\s\S]*\})\s*-->$/);
  if (m) {
    try {
      meta = JSON.parse(m[1]);
    } catch {
      meta = null;
    }
    lines.shift();
  }
  return buildHtmlTableFromMarkdownRows(lines.filter((l) => l.trim()), meta);
}

// ----------------------------------------------------------------------------
// Right-click menu inside tables (and the column header menu)
// ----------------------------------------------------------------------------

function openTableContextMenu(x, y, cell, mode = "cell") {
  const tbl = cell?.closest("table.folio-table");
  if (!tbl || !canEditActiveNote()) return;
  closeMoreMenu();
  closeCellPopover();
  const inSelection = getEffectiveSelectedCells().includes(cell);
  activeEditableTable = tbl;
  if (mode === "column") {
    activeEditableCell = tbl.rows[0]?.cells[cell.cellIndex] || cell;
    selectTableRectRange(tbl, 0, cell.cellIndex, tbl.rows.length - 1, cell.cellIndex);
  } else if (!inSelection) {
    activeEditableCell = cell;
    selectedTableCells = new Set([cell]);
    wholeTableSelected = false;
  }
  syncTableToolsBarUI();

  const menu = els.noteContextMenu;
  menu.innerHTML = "";
  const rIdx = cell.parentElement?.rowIndex ?? 0;
  const cIdx = cell.cellIndex;
  const isHeader = rIdx === 0;
  const cols = getTableCols(tbl);
  const spec = cols[cIdx] || { t: "text" };
  const colCount = tbl.rows[0]?.cells.length || 0;
  const bodyCount = tbl.tBodies[0]?.rows.length || 0;
  const multi = getEffectiveSelectedCells().length > 1;

  const addItem = (iconName, label, act, opts = {}) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `menu-item${opts.danger ? " menu-item-danger" : ""}`;
    btn.setAttribute("role", "menuitem");
    btn.disabled = Boolean(opts.disabled);
    btn.innerHTML = `<span class="menu-item-icon">${icon(iconName, 15)}</span><span>${escapeHtml(label)}</span>${opts.kbd ? `<span class="menu-item-kbd">${escapeHtml(opts.kbd)}</span>` : ""}`;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeNoteContextMenu();
      if (typeof act === "function") act();
      else runTableAction(act, opts.arg ?? null);
    });
    menu.appendChild(btn);
  };
  const sep = () => {
    const s = document.createElement("div");
    s.className = "ctx-sep";
    menu.appendChild(s);
  };
  const heading = (text) => {
    const h = document.createElement("div");
    h.className = "ctx-heading";
    h.textContent = text;
    menu.appendChild(h);
  };
  const typeRow = () => {
    heading(`Tipo da coluna · ${FT_COL_TYPES.find((t) => t.id === spec.t)?.label || "Texto"}`);
    const row = document.createElement("div");
    row.className = "ctx-chip-row";
    FT_COL_TYPES.forEach((t) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `ctx-chip${t.id === spec.t ? " is-active" : ""}`;
      b.title = t.label;
      b.setAttribute("aria-label", t.label);
      b.innerHTML = icon(t.icon, 15);
      b.addEventListener("click", () => {
        closeNoteContextMenu();
        runTableAction("col-type", t.id);
      });
      row.appendChild(b);
    });
    menu.appendChild(row);
  };
  if (mode === "column") {
    typeRow();
    addItem("smile", "Alterar ícone…", () => openColumnIconMenu(x, y, tbl, cIdx));
    sep();
    addItem("arrow-down-a-z", "Ordenar A → Z", "sort-asc");
    addItem("arrow-down-z-a", "Ordenar Z → A", "sort-desc");
    sep();
    addItem("arrow-left", "Inserir coluna à esquerda", "add-col-left");
    addItem("arrow-right", "Inserir coluna à direita", "add-col");
    addItem("copy", "Duplicar coluna", "dup-col");
    sep();
    addItem("trash-2", "Excluir coluna", "del-col", { danger: true, disabled: colCount <= 1 });
  } else {
    if (multi) {
      addItem("copy", "Copiar células", () => {
        navigator.clipboard?.writeText(getSelectedCellsTsv(tbl)).catch(() => {});
        showToast("Células copiadas.");
      }, { kbd: "Ctrl+C" });
    }
    addItem("clipboard", "Colar", async () => {
      let txt = "";
      try {
        txt = (await navigator.clipboard.readText()) || "";
      } catch {}
      if (!txt) return;
      if (!pasteTextGridAtActiveCell(txt) && activeEditableCell && !FT_WIDGET_TYPES.has(activeEditableCell.getAttribute("data-col-type"))) {
        placeCaretAtEnd(activeEditableCell);
        document.execCommand("insertText", false, txt);
      }
    }, { kbd: "Ctrl+V" });
    sep();
    addItem("arrow-up", "Inserir linha acima", "add-row-above", { disabled: isHeader });
    addItem("arrow-down", "Inserir linha abaixo", "add-row");
    addItem("arrow-left", "Inserir coluna à esquerda", "add-col-left");
    addItem("arrow-right", "Inserir coluna à direita", "add-col");
    addItem("copy", "Duplicar linha", "dup-row", { disabled: isHeader });
    sep();
    typeRow();
    addItem("arrow-down-a-z", "Ordenar A → Z", "sort-asc");
    addItem("arrow-down-z-a", "Ordenar Z → A", "sort-desc");
    sep();
    addItem("palette", "Cores…", () => openCellColorPopover(x, y));
    addItem("rotate-ccw", multi ? "Redefinir estilo das células" : "Redefinir estilo da célula", "reset-style", {
      disabled: !cellsHaveStyle(getEffectiveSelectedCells()),
    });
    addItem("eraser", multi ? "Limpar células" : "Limpar célula", "clear-cells");
    sep();
    if (isTaskTable(tbl) && !isHeader && taskCheckColIndex(tbl) >= 0) addItem("square-check", "Concluir tarefa", "complete-row");
    addItem("trash-2", "Excluir linha", "del-row", { danger: true, disabled: isHeader || bodyCount <= 1 });
    addItem("trash-2", "Excluir coluna", "del-col", { danger: true, disabled: colCount <= 1 });
    addItem("trash-2", "Excluir tabela", "del-table", { danger: true });
  }

  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, Math.max(8, window.innerWidth - rect.width - 8))}px`;
  menu.style.top = `${Math.min(y, Math.max(8, window.innerHeight - rect.height - 8))}px`;
}

function openColumnIconMenu(x, y, tbl, cIdx) {
  const menu = els.noteContextMenu;
  menu.innerHTML = "";
  const spec = getTableCols(tbl)[cIdx] || { t: "text" };
  const heading = document.createElement("div");
  heading.className = "ctx-heading";
  heading.textContent = "Ícone da coluna";
  const grid = document.createElement("div");
  grid.className = "ctx-chip-row ctx-icon-grid";
  const typeIcon = FT_COL_TYPES.find((t) => t.id === spec.t)?.icon || "type";
  const current = spec.i || typeIcon;
  FT_COL_ICONS.forEach((name) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `ctx-chip${name === current ? " is-active" : ""}`;
    b.setAttribute("data-icon", name);
    b.setAttribute("aria-label", name);
    b.innerHTML = icon(name, 15);
    b.addEventListener("click", () => {
      closeNoteContextMenu();
      // Picking the type's own icon goes back to following the type
      setColumnIcon(tbl, cIdx, name === typeIcon ? "" : name);
    });
    grid.appendChild(b);
  });
  menu.append(heading, grid);
  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, Math.max(8, window.innerWidth - rect.width - 8))}px`;
  menu.style.top = `${Math.min(y, Math.max(8, window.innerHeight - rect.height - 8))}px`;
}

function openDoneRowContextMenu(x, y, row) {
  const menu = els.noteContextMenu;
  menu.innerHTML = "";
  const add = (iconName, label, fn, danger = false) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `menu-item${danger ? " menu-item-danger" : ""}`;
    btn.innerHTML = `<span class="menu-item-icon">${icon(iconName, 15)}</span><span>${escapeHtml(label)}</span>`;
    btn.addEventListener("click", () => {
      closeNoteContextMenu();
      fn();
    });
    menu.appendChild(btn);
  };
  const section = row.closest(".done-section");
  add("rotate-ccw", "Restaurar tarefa", () => {
    const cb = row.querySelector('input[type="checkbox"]');
    if (!cb) return;
    cb.checked = false;
    if (row.tagName === "LI") handleChecklistToggle(row, false);
    else handleTableCheckChange(cb);
  });
  add("trash-2", "Excluir tarefa", () => {
    row.remove();
    updateDoneSectionCount(section);
    syncRichEditorToNote();
    showToast("Tarefa excluída (Ctrl+Z desfaz).");
  }, true);
  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(x, Math.max(8, window.innerWidth - rect.width - 8))}px`;
  menu.style.top = `${Math.min(y, Math.max(8, window.innerHeight - rect.height - 8))}px`;
}

// ----------------------------------------------------------------------------
// Table size picker (hover the squares, click to insert) + task table template
// ----------------------------------------------------------------------------

const FT_GRID_COLS = 10;
const FT_GRID_ROWS = 8;
let gridPickerCleanup = null;

function closeTableGridPicker() {
  const pop = $("ft-grid-picker");
  if (pop) pop.hidden = true;
  gridPickerCleanup?.();
  gridPickerCleanup = null;
}

function focusInsertedTable(selectHeader) {
  const sel = window.getSelection();
  const anchor = sel?.anchorNode;
  const spacer = anchor ? (anchor.nodeType === 1 ? anchor : anchor.parentElement)?.closest("#rich-editor > *") : null;
  const wrap = spacer?.previousElementSibling?.classList.contains("folio-table-wrap") ? spacer.previousElementSibling : null;
  const tbl = wrap?.querySelector("table.folio-table");
  if (!tbl) return;
  const target = selectHeader ? tbl.rows[0]?.cells[0] : tbl.rows[1]?.cells[Math.max(0, getTableCols(tbl).findIndex((c) => c.t === "text"))];
  if (!target) return;
  const range = document.createRange();
  const textNode = Array.from(target.childNodes).find((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue.trim());
  if (selectHeader && textNode) range.selectNodeContents(textNode);
  else {
    range.selectNodeContents(target);
    range.collapse(true);
  }
  sel.removeAllRanges();
  sel.addRange(range);
  activeEditableTable = tbl;
  activeEditableCell = target;
  selectedTableCells = new Set([target]);
  wholeTableSelected = false;
  syncTableToolsBarUI();
}

function insertBlankTable(cols, rows) {
  const headers = Array.from({ length: cols }, (_, i) => `Coluna ${i + 1}`);
  const empty = `| ${headers.map(() => "").join(" | ")} |`;
  const lines = [
    `| ${headers.join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...Array.from({ length: Math.max(1, rows - 1) }, () => empty),
  ];
  const md = lines.join("\n");
  restoreRichSelection();
  insertMarkdownBlockIntoActiveEditor(md, buildHtmlTableFromMarkdownRows(lines));
  if (state.editorMode === "rich") focusInsertedTable(true);
}

function insertTaskTable() {
  const meta = {
    kind: "tasks",
    cols: [
      { t: "check" },
      { t: "text" },
      { t: "select", o: [] },
      { t: "date" },
      {
        t: "select",
        o: [
          { v: "Pendente", c: "yellow" },
          { v: "Em andamento", c: "blue" },
          { v: "Bloqueada", c: "red" },
        ],
      },
    ],
    colWidths: [44, 0, 150, 130, 150],
  };
  const lines = ["|  | Tarefa | Área | Prazo | Status |", "| --- | --- | --- | --- | --- |", "| [ ] |  |  |  | Pendente |"];
  const md = [`<!-- folio-table:${JSON.stringify(meta)} -->`, ...lines].join("\n");
  restoreRichSelection();
  insertMarkdownBlockIntoActiveEditor(md, buildHtmlTableFromMarkdownRows(lines, meta));
  if (state.editorMode === "rich") focusInsertedTable(false);
}

function openTableGridPicker(anchor = null) {
  if (!canEditActiveNote()) return;
  captureRichSelectionIfInside();
  closeTableGridPicker();
  let pop = $("ft-grid-picker");
  if (!pop) {
    pop = document.createElement("div");
    pop.id = "ft-grid-picker";
    pop.className = "popover-card ft-grid-picker";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Inserir tabela");
    document.body.appendChild(pop);
  }
  const cells = [];
  for (let r = 1; r <= FT_GRID_ROWS; r++) {
    for (let c = 1; c <= FT_GRID_COLS; c++) cells.push(`<span class="ftg-cell" data-c="${c}" data-r="${r}"></span>`);
  }
  pop.innerHTML = `
    <div class="ftg-head"><span>Tabela</span><span class="ftg-size">Escolha o tamanho</span></div>
    <div class="ftg-grid" style="--ftg-cols:${FT_GRID_COLS}">${cells.join("")}</div>
    <div class="ctx-sep"></div>
    <button type="button" class="menu-item ftg-option" data-ftg="tasks"><span class="menu-item-icon">${icon("list-todo", 16)}</span><span class="ftg-option-text"><span>Tabela de tarefas</span><small>Caixa de conclusão, área, prazo e status</small></span></button>
    <button type="button" class="menu-item ftg-option" data-ftg="checklist"><span class="menu-item-icon">${icon("square-check", 16)}</span><span class="ftg-option-text"><span>Lista de tarefas</span><small>Itens com caixa, um por linha</small></span></button>`;
  let cur = { c: 0, r: 0 };
  const sizeEl = pop.querySelector(".ftg-size");
  const paint = () => {
    pop.querySelectorAll(".ftg-cell").forEach((el) => {
      el.classList.toggle("is-on", Number(el.dataset.c) <= cur.c && Number(el.dataset.r) <= cur.r);
    });
    sizeEl.textContent = cur.c ? `${cur.c} × ${cur.r}  ·  colunas × linhas` : "Escolha o tamanho";
  };
  const insert = () => {
    if (!cur.c) return;
    const { c, r } = cur;
    closeTableGridPicker();
    insertBlankTable(c, r);
  };
  pop.onmouseover = (e) => {
    const cell = e.target.closest(".ftg-cell");
    if (!cell) return;
    cur = { c: Number(cell.dataset.c), r: Number(cell.dataset.r) };
    paint();
  };
  pop.onmousedown = (e) => e.preventDefault();
  pop.onclick = (e) => {
    if (e.target.closest(".ftg-cell")) {
      insert();
      return;
    }
    const opt = e.target.closest("[data-ftg]");
    if (!opt) return;
    closeTableGridPicker();
    if (opt.getAttribute("data-ftg") === "tasks") insertTaskTable();
    else {
      restoreRichSelection();
      applyFormat("checklist");
      syncRichEditorToNote();
    }
  };
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeTableGridPicker();
      return;
    }
    const delta = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (delta) {
      e.preventDefault();
      e.stopPropagation();
      cur = {
        c: Math.max(1, Math.min(FT_GRID_COLS, (cur.c || 1) + (cur.c ? delta[0] : 0))),
        r: Math.max(1, Math.min(FT_GRID_ROWS, (cur.r || 1) + (cur.r ? delta[1] : 0))),
      };
      paint();
    } else if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      if (!cur.c) cur = { c: 3, r: 3 };
      insert();
    }
  };
  const onOutside = (e) => {
    if (!pop.contains(e.target) && !(anchor instanceof Element && anchor.contains(e.target))) closeTableGridPicker();
  };
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("mousedown", onOutside, true);
  gridPickerCleanup = () => {
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("mousedown", onOutside, true);
  };
  paint();
  pop.hidden = false;
  let rect;
  if (anchor instanceof Element) rect = anchor.getBoundingClientRect();
  else {
    const r = window.getSelection()?.rangeCount ? window.getSelection().getRangeAt(0).getBoundingClientRect() : null;
    rect = r && (r.width || r.height) ? r : { left: window.innerWidth / 2 - 140, right: window.innerWidth / 2 + 140, top: window.innerHeight / 3, bottom: window.innerHeight / 3 };
  }
  placeFloatingNear(pop, rect);
}

function initDocsRibbonAndTableInspector() {
  // Column resize + Excel/Sheets drag-selection state
  let resizingState = null;
  let cellDragState = null; // { mode: "cell"|"col"|"row", tbl, startR, startC, moved: false }

  const TABLE_ZONE_PX = 10;
  const tableSelectZone = (e) => {
    if (e.target.closest?.(".ft-col-resizer, .ft-th-menu, .ft-cell-check")) return null;
    const cell = e.target.closest?.("td, th");
    const tbl = cell?.closest("table.folio-table:not(.ft-done-table)");
    if (!tbl || !els.richEditor.contains(tbl) || !canEditActiveNote()) return null;
    const rect = cell.getBoundingClientRect();
    const r = cell.parentElement.rowIndex;
    const c = cell.cellIndex;
    if (c === 0 && e.clientX - rect.left <= TABLE_ZONE_PX) return { tbl, r, c, mode: "row" };
    if (r === 0 && e.clientY - rect.top <= TABLE_ZONE_PX) return { tbl, r, c, mode: "col" };
    return null;
  };
  els.richEditor?.addEventListener("mousemove", (e) => {
    const mode = cellDragState || resizingState ? null : tableSelectZone(e)?.mode;
    els.richEditor.classList.toggle("is-zone-row", mode === "row");
    els.richEditor.classList.toggle("is-zone-col", mode === "col");
  });

  document.addEventListener("mousemove", (e) => {
    if (resizingState) {
      const dx = e.clientX - resizingState.startX;
      const minW = 56;
      if (resizingState.nextColEl) {
        // Google Docs paired resize: adjusts current & adjacent column only, never distorts other columns!
        const combined = resizingState.startW + resizingState.nextStartW;
        const nextLeft = Math.max(minW, Math.min(combined - minW, Math.round(resizingState.startW + dx)));
        const nextRight = combined - nextLeft;
        resizingState.colEl.style.width = `${nextLeft}px`;
        resizingState.nextColEl.style.width = `${nextRight}px`;
      } else {
        const nextW = Math.max(minW, Math.min(600, Math.round(resizingState.startW + dx)));
        resizingState.colEl.style.width = `${nextW}px`;
        if (dx) {
          resizingState.tbl.setAttribute("data-table-sized", "true");
          applyTableSizing(resizingState.tbl);
          syncDoneTableLook(resizingState.tbl);
        }
      }
      return;
    }
    if (!cellDragState) return;
    const { mode, tbl, startR, startC } = cellDragState;
    if (mode === "cell") {
      const hoverCell = document.elementFromPoint(e.clientX, e.clientY)?.closest("td, th");
      if (hoverCell && tbl.contains(hoverCell)) {
        const r2 = hoverCell.parentElement?.rowIndex ?? startR;
        const c2 = hoverCell.cellIndex ?? startC;
        const startDrag = () => {
          cellDragState.moved = true;
          tbl.classList.add("is-dragging-cells");
          window.getSelection()?.removeAllRanges();
        };
        if (r2 !== startR || c2 !== startC) {
          if (!cellDragState.moved) startDrag();
          blockSelectedCell = null;
          selectTableRectRange(tbl, startR, startC, r2, c2);
          syncTableToolsBarUI();
        } else if (
          cellDragState.moved ||
          (!cellDragState.onText && Math.hypot(e.clientX - cellDragState.x, e.clientY - cellDragState.y) > 6)
        ) {
          // Back on the first cell, or a drag inside it away from its text: that one cell is selected
          if (!cellDragState.moved) startDrag();
          const only = tbl.rows[startR]?.cells[startC];
          if (only && blockSelectedCell !== only) {
            selectTableRectRange(tbl, startR, startC, startR, startC);
            blockSelectedCell = only;
            syncTableToolsBarUI();
          }
        }
      }
    } else {
      // Dragging from a row or column edge extends over whole rows / columns
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest("td, th");
      if (over && tbl.contains(over)) {
        if (mode === "col") selectTableRectRange(tbl, 0, startC, tbl.rows.length - 1, over.cellIndex);
        else selectTableRectRange(tbl, startR, 0, over.parentElement.rowIndex, (tbl.rows[0]?.cells.length || 1) - 1);
        syncTableToolsBarUI();
      }
    }
  });

  document.addEventListener("mouseup", () => {
    if (resizingState) {
      resizingState.handle.classList.remove("is-resizing");
      applyTableSizing(resizingState.tbl);
      syncTableHeaderStrips(resizingState.tbl);
      resizingState = null;
      syncRichEditorToNote();
    }
    if (cellDragState) {
      cellDragState.tbl.classList.remove("is-dragging-cells");
      cellDragState = null;
    }
  });

  // Delegated interactions inside #rich-editor for tables & media
  els.richEditor?.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    blockSelectedCell = null;

    // 0. Media block click selects it and switches toolbar to Media mode
    const mediaBlock = e.target.closest(".folio-media-block");
    if (mediaBlock && els.richEditor.contains(mediaBlock)) {
      activeEditableTable = null;
      activeEditableCell = null;
      selectedTableCells.clear();
      wholeTableSelected = false;
      clearTableSelectionVisuals();
      activeEditableMedia = mediaBlock;
      syncMediaToolsBarUI();
      return;
    }

    // 1. Column resizer handle
    const resizer = e.target.closest(".ft-col-resizer");
    if (resizer) {
      e.preventDefault();
      e.stopPropagation();
      const tbl = resizer.closest("table.folio-table");
      if (!tbl) return;
      const cg = ensureTableColgroup(tbl);
      const colIdx = Number(resizer.getAttribute("data-col-idx") || 0);
      const colEl = cg?.children[colIdx];
      const th = tbl.rows[0]?.cells[colIdx];
      if (!colEl || !th) return;
      Array.from(tbl.rows[0].cells).forEach((c, idx) => {
        if (cg.children[idx]) {
          cg.children[idx].style.width = `${Math.round(c.getBoundingClientRect().width)}px`;
        }
      });
      const nextColEl = cg?.children[colIdx + 1] || null;
      const nextTh = tbl.rows[0]?.cells[colIdx + 1] || null;
      resizer.classList.add("is-resizing");
      resizingState = {
        tbl,
        colEl,
        nextColEl,
        handle: resizer,
        startX: e.clientX,
        startW: Math.round(th.getBoundingClientRect().width),
        nextStartW: nextTh ? Math.round(nextTh.getBoundingClientRect().width) : 0,
      };
      return;
    }

    // 1b. Column menu button inside a header cell (type, sorting, insert, delete)
    const thMenu = e.target.closest(".ft-th-menu");
    if (thMenu) {
      e.preventDefault();
      e.stopPropagation();
      const th = thMenu.closest("th");
      if (th && canEditActiveNote()) {
        const r = thMenu.getBoundingClientRect();
        openTableContextMenu(r.left, r.bottom + 4, th, "column");
      }
      return;
    }

    // 1c. Completed tasks section: buttons only, never a caret
    if (e.target.closest(".done-section")) {
      if (!e.target.closest('input[type="checkbox"]')) e.preventDefault();
      return;
    }

    // 2. Column Header Strip (A, B, C...) — click or drag to select whole columns
    const colHdr = e.target.closest(".ft-col-hdr");
    if (colHdr) {
      e.preventDefault();
      e.stopPropagation();
      const tbl = colHdr.closest(".folio-table-wrap")?.querySelector("table.folio-table");
      if (!tbl) return;
      const colIdx = Number(colHdr.getAttribute("data-col-idx") || 0);
      activeEditableTable = tbl;
      activeEditableCell = tbl.rows[0]?.cells[colIdx] || null;
      if (e.shiftKey && selectedTableCells.size > 0) {
        const b = getSelectedTableBounds(tbl);
        selectTableRectRange(tbl, 0, b ? b.minC : colIdx, tbl.rows.length - 1, colIdx);
      } else {
        selectTableRectRange(tbl, 0, colIdx, tbl.rows.length - 1, colIdx);
      }
      cellDragState = { mode: "col", tbl, startR: 0, startC: colIdx, moved: true };
      syncTableToolsBarUI();
      return;
    }

    // 3. Row Header Strip (1, 2, 3...) — click or drag to select whole rows
    const rowHdr = e.target.closest(".ft-row-hdr");
    if (rowHdr) {
      e.preventDefault();
      e.stopPropagation();
      const tbl = rowHdr.closest(".folio-table-wrap")?.querySelector("table.folio-table");
      if (!tbl) return;
      const rowIdx = Number(rowHdr.getAttribute("data-row-idx") || 0);
      const maxC = (tbl.rows[0]?.cells.length || 1) - 1;
      activeEditableTable = tbl;
      activeEditableCell = tbl.rows[rowIdx]?.cells[0] || null;
      if (e.shiftKey && selectedTableCells.size > 0) {
        const b = getSelectedTableBounds(tbl);
        selectTableRectRange(tbl, b ? b.minR : rowIdx, 0, rowIdx, maxC);
      } else {
        selectTableRectRange(tbl, rowIdx, 0, rowIdx, maxC);
      }
      cellDragState = { mode: "row", tbl, startR: rowIdx, startC: 0, moved: true };
      syncTableToolsBarUI();
      return;
    }

    // 3b. Start of a row selects the row, top of a header cell selects the column
    const zone = tableSelectZone(e);
    if (zone && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const { tbl, r, c, mode } = zone;
      const lastR = tbl.rows.length - 1;
      const lastC = (tbl.rows[0]?.cells.length || 1) - 1;
      const extend = e.shiftKey && activeEditableTable === tbl && activeEditableCell && tbl.contains(activeEditableCell);
      const fromR = extend ? activeEditableCell.parentElement.rowIndex : r;
      const fromC = extend ? activeEditableCell.cellIndex : c;
      els.richEditor.focus({ preventScroll: true });
      activeEditableTable = tbl;
      if (!extend) activeEditableCell = tbl.rows[r].cells[c];
      // The caret goes to a cell so that Delete and Ctrl+C act on the selection
      placeCaretAtEnd(activeEditableCell);
      selectedTableBorder = null;
      if (mode === "row") selectTableRectRange(tbl, fromR, 0, r, lastC);
      else selectTableRectRange(tbl, 0, fromC, lastR, c);
      cellDragState = { mode, tbl, startR: fromR, startC: fromC, moved: true };
      syncTableToolsBarUI();
      return;
    }

    // 4. Cell mousedown — detect Google Docs border-click OR text/cell selection
    const cell = e.target.closest("td, th");
    const tbl = cell?.closest("table.folio-table");
    if (tbl && els.richEditor.contains(tbl) && !e.target.closest(".ft-dropdown, .ft-cell-check")) {
      const r = cell.parentElement?.rowIndex ?? 0;
      const c = cell.cellIndex ?? 0;
      const rect = cell.getBoundingClientRect();
      // Only the outermost pixels pick a border, so a plain click always selects the cell
      const edgeThresh = 3;
      // Select / date / checkbox cells hold a widget: no caret, the click opens its editor.
      // Their header stays plain text, so the column can always be renamed.
      if (cell.tagName === "TD" && FT_WIDGET_TYPES.has(cell.getAttribute("data-col-type")) && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        selectedTableBorder = null;
        activeEditableTable = tbl;
        activeEditableCell = cell;
        selectedTableCells = new Set([cell]);
        wholeTableSelected = false;
        cellDragState = { mode: "cell", tbl, startR: r, startC: c, moved: false };
        syncTableToolsBarUI();
        return;
      }
      const nearTop = e.clientY - rect.top <= edgeThresh;
      const nearBottom = rect.bottom - e.clientY <= edgeThresh;
      const nearLeft = e.clientX - rect.left <= edgeThresh;
      const nearRight = rect.right - e.clientX <= edgeThresh;

      if (!e.shiftKey && !e.ctrlKey && !e.metaKey && (nearTop || nearBottom || nearLeft || nearRight)) {
        e.preventDefault();
        activeEditableTable = tbl;
        activeEditableCell = cell;
        selectedTableCells = new Set([cell]);
        wholeTableSelected = false;
        const side = nearTop ? "top" : nearBottom ? "bottom" : nearLeft ? "left" : "right";
        selectedTableBorder = { tbl, targets: [{ cell, side }] };
        syncTableToolsBarUI();
        showTableOptionsPage("cell");
        return;
      }

      selectedTableBorder = null;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        activeEditableTable = tbl;
        activeEditableCell = cell;
        wholeTableSelected = false;
        if (selectedTableCells.has(cell) && selectedTableCells.size > 1) {
          selectedTableCells.delete(cell);
        } else {
          selectedTableCells.add(cell);
        }
        syncTableToolsBarUI();
      } else if (e.shiftKey && activeEditableTable === tbl && activeEditableCell && tbl.contains(activeEditableCell)) {
        e.preventDefault();
        const r1 = activeEditableCell.parentElement.rowIndex;
        const c1 = activeEditableCell.cellIndex;
        selectTableRectRange(tbl, r1, c1, r, c);
        syncTableToolsBarUI();
      } else {
        activeEditableTable = tbl;
        activeEditableCell = cell;
        selectedTableCells = new Set([cell]);
        wholeTableSelected = false;
        cellDragState = {
          mode: "cell",
          tbl,
          startR: r,
          startC: c,
          moved: false,
          x: e.clientX,
          y: e.clientY,
          // A drag that starts on the text selects text; anywhere else in the cell it selects the cell
          onText: isPointOnCellText(cell, e.clientX, e.clientY),
        };
        syncTableToolsBarUI();
      }
    }
  });

  // Click outside media/table returns toolbar to Text mode
  els.richEditor?.addEventListener("click", (e) => {
    if (!e.target.closest(".folio-media-block") && activeEditableMedia) {
      activeEditableMedia = null;
      syncMediaToolsBarUI();
    }
  });

  els.richEditor?.addEventListener("click", (e) => {
    // 0. Completed tasks section header (lists and task tables)
    const doneSection = e.target.closest(".done-section");
    if (doneSection) {
      if (e.target.closest(".done-toggle")) {
        e.preventDefault();
        toggleDoneSection(doneSection);
      } else if (e.target.closest(".done-clear")) {
        e.preventDefault();
        if (canEditActiveNote()) clearDoneSection(doneSection);
      }
      return;
    }

    // 0b. Select / date cells open their editor
    const typedCell = e.target.closest('td[data-col-type="select"], td[data-col-type="date"]');
    if (typedCell && typedCell.closest("table.folio-table") && selectedTableCells.size <= 1) {
      e.preventDefault();
      openCellEditor(typedCell);
      return;
    }

    // 1. Edge Add Column button
    const addColBtn = e.target.closest(".ft-edge-add-col");
    if (addColBtn) {
      e.preventDefault();
      e.stopPropagation();
      const tbl = addColBtn.closest(".folio-table-wrap")?.querySelector("table.folio-table");
      if (tbl) addTableColumn(tbl);
      return;
    }

    // 2. Edge Add Row button
    const addRowBtn = e.target.closest(".ft-edge-add-row");
    if (addRowBtn) {
      e.preventDefault();
      e.stopPropagation();
      const tbl = addRowBtn.closest(".folio-table-wrap")?.querySelector("table.folio-table");
      if (tbl) addTableRow(tbl);
      return;
    }

    // 3. Top-left Corner Select Whole Table button
    const cornerBtn = e.target.closest(".ft-corner-select");
    if (cornerBtn) {
      e.preventDefault();
      e.stopPropagation();
      const tbl = cornerBtn.closest(".folio-table-wrap")?.querySelector("table.folio-table");
      if (tbl) {
        activeEditableTable = tbl;
        activeEditableCell = tbl.rows[0]?.cells[0] || null;
        wholeTableSelected = true;
        selectedTableCells = new Set(Array.from(tbl.querySelectorAll("th, td")));
        syncTableToolsBarUI();
        showTableOptionsPage("whole");
      }
      return;
    }

    // 4. Interactive Dropdown Pill inside cell
    const dropPill = e.target.closest(".ft-dropdown");
    if (dropPill) {
      e.preventDefault();
      e.stopPropagation();
      openTableDropdownPopover(dropPill);
      return;
    }

    // 6. Click outside any table clears active table selection
    // (Cell & range selection are handled in mousedown/mousemove for Excel/Sheets drag support)
    if (!e.target.closest(".folio-table-wrap")) {
      activeEditableTable = null;
      activeEditableCell = null;
      selectedTableCells.clear();
      wholeTableSelected = false;
      syncTableToolsBarUI();
      if (state.config && !state.config.show_format_bar) {
        syncQuickActionsUI();
      }
    }
  });

  // The frame around a table (the gaps above, below and beside it) is editable too,
  // so the caret can land there. Text typed there would push the table away from its
  // controls and never be saved: it goes to a paragraph outside the frame instead.
  const tableFrameAt = (node) => {
    const el = node?.nodeType === 1 ? node : node?.parentElement;
    const wrap = el?.closest(".folio-table-wrap");
    return wrap && els.richEditor.contains(wrap) && !el.closest("td, th, input, textarea") ? wrap : null;
  };
  let tableFrameClickBelow = false;
  els.richEditor?.addEventListener("mousedown", (e) => {
    const tbl = tableFrameAt(e.target)?.querySelector("table.folio-table");
    tableFrameClickBelow = Boolean(tbl) && e.clientY >= tbl.getBoundingClientRect().bottom - 1;
  });
  els.richEditor?.addEventListener("beforeinput", (e) => {
    const sel = window.getSelection();
    const wrap = tableFrameAt(sel?.anchorNode);
    if (!wrap) return;
    e.preventDefault();
    if (!canEditActiveNote() || !e.inputType.startsWith("insert")) return;
    const tbl = wrap.querySelector("table.folio-table");
    const caret = document.createRange();
    caret.setStart(sel.anchorNode, sel.anchorOffset);
    const tblRange = document.createRange();
    tblRange.selectNode(tbl);
    const after = tableFrameClickBelow || caret.compareBoundaryPoints(Range.START_TO_START, tblRange) > 0;
    const p = document.createElement("p");
    p.innerHTML = "<br>";
    if (after) wrap.after(p);
    else wrap.before(p);
    activeEditableTable = null;
    activeEditableCell = null;
    selectedTableCells.clear();
    wholeTableSelected = false;
    syncTableToolsBarUI();
    placeCaretAtStart(p);
    const text = e.data || e.dataTransfer?.getData("text/plain") || "";
    if (text) document.execCommand("insertText", false, text);
    syncRichEditorToNote();
  });

  // Excel / Google Sheets keyboard navigation, multi-cell clear, and TSV copy/paste
  els.richEditor?.addEventListener("keydown", (e) => {
    const sel = window.getSelection();
    const anchor = sel?.anchorNode;
    const cellFromCaret = anchor ? (anchor.nodeType === 1 ? anchor : anchor.parentElement)?.closest("td, th") : null;
    // Caret in the table's frame (not in a cell): handled by the beforeinput guard
    if (!cellFromCaret && tableFrameAt(anchor)) return;
    const cell = cellFromCaret || activeEditableCell;
    const tbl = cell?.closest("table.folio-table");
    if (!tbl || !els.richEditor.contains(tbl)) return;

    const focusCell = (target) => {
      if (!target) return;
      activeEditableTable = tbl;
      activeEditableCell = target;
      selectedTableCells = new Set([target]);
      wholeTableSelected = false;
      const range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);
      syncTableToolsBarUI();
    };

    // Delete / Backspace clears all selected cells when >1 cell is selected
    if ((e.key === "Delete" || e.key === "Backspace") && (selectedTableCells.size > 1 || blockSelectedCell === cell)) {
      e.preventDefault();
      clearSelectedTableCells(tbl);
      return;
    }

    // One cell selected as a block (by dragging): Enter edits it, typing replaces it, like a spreadsheet
    if (blockSelectedCell === cell && !FT_WIDGET_TYPES.has(cell.getAttribute("data-col-type")) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === "Enter" || e.key === "F2") {
        e.preventDefault();
        blockSelectedCell = null;
        placeCaretAtEnd(cell);
        syncTableToolsBarUI();
        return;
      }
      if (e.key.length === 1) {
        blockSelectedCell = null;
        cell.textContent = "";
        placeCaretAtEnd(cell);
        syncTableToolsBarUI();
      }
    }

    // Widget cells (select, date, checkbox): Enter/Space edit, Delete clears
    const cellType = cell.getAttribute("data-col-type");
    if (cell.tagName === "TD" && FT_WIDGET_TYPES.has(cellType) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === "Enter" || (e.key === " " && cellType !== "check")) {
        e.preventDefault();
        openCellEditor(cell);
        return;
      }
      if (e.key === " " && cellType === "check") {
        e.preventDefault();
        const cb = cell.querySelector(".ft-cell-check");
        if (cb) {
          cb.checked = !cb.checked;
          handleTableCheckChange(cb);
        }
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        clearSelectedTableCells(tbl);
        return;
      }
    }

    // Tab / Shift+Tab
    if (e.key === "Tab") {
      e.preventDefault();
      const cells = Array.from(tbl.querySelectorAll("th, td"));
      const idx = cells.indexOf(cell);
      let next = cells[e.shiftKey ? idx - 1 : idx + 1];
      if (!next && !e.shiftKey) {
        addTableRow(tbl);
        next = tbl.rows[tbl.rows.length - 1]?.cells[0];
      }
      focusCell(next);
      return;
    }

    // Enter moves down a row like Excel / Sheets (Shift+Enter stays inside cell)
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const r = cell.parentElement?.rowIndex ?? 0;
      const c = cell.cellIndex ?? 0;
      let next = tbl.rows[r + 1]?.cells[c];
      if (!next) {
        addTableRow(tbl);
        next = tbl.rows[tbl.rows.length - 1]?.cells[c];
      }
      focusCell(next);
      return;
    }

    // Shift+Arrow extends rectangular cell selection
    if (e.shiftKey && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      const b = getSelectedTableBounds(tbl);
      if (b && activeEditableCell) {
        e.preventDefault();
        const anchorR = activeEditableCell.parentElement.rowIndex;
        const anchorC = activeEditableCell.cellIndex;
        let endR = b.maxR === anchorR ? b.minR : b.maxR;
        let endC = b.maxC === anchorC ? b.minC : b.maxC;
        if (e.key === "ArrowDown") endR = Math.min(tbl.rows.length - 1, endR + 1);
        if (e.key === "ArrowUp") endR = Math.max(0, endR - 1);
        if (e.key === "ArrowRight") endC = Math.min((tbl.rows[0]?.cells.length || 1) - 1, endC + 1);
        if (e.key === "ArrowLeft") endC = Math.max(0, endC - 1);
        selectTableRectRange(tbl, anchorR, anchorC, endR, endC);
        syncTableToolsBarUI();
        return;
      }
    }

    // ArrowUp / ArrowDown moves between rows like Sheets
    if (!e.shiftKey && !e.ctrlKey && !e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      const r = cell.parentElement?.rowIndex ?? 0;
      const c = cell.cellIndex ?? 0;
      const targetRow = e.key === "ArrowDown" ? r + 1 : r - 1;
      const next = tbl.rows[targetRow]?.cells[c];
      if (next) {
        e.preventDefault();
        focusCell(next);
      }
    }
  });

  // Copy/Cut/Paste/Delete for Tables (whole table & multi-cells) and Media/Images!
  let folioBlockClipboard = null; // { kind: "table" | "media", markdown: string }

  const serializeSingleTableToMd = serializeFolioTableToMd;

  const pasteMarkdownBlockIntoRich = (mdBlock) => {
    if (!state.activeNote || !els.richEditor || !mdBlock.trim()) return;
    const curMd = serializeRichEditorToMarkdown();
    const nextMd = curMd.trim() ? `${curMd.trimEnd()}\n\n${mdBlock.trim()}\n` : `${mdBlock.trim()}\n`;
    state.activeNote.content = nextMd;
    els.editorBody.value = nextMd;
    pushHistory(nextMd);
    renderRichEditorFromMarkdown(nextMd);
    updateWordMetrics(nextMd);
    renderDocumentOutline();
    scheduleSave();
  };

  // Document-level Ctrl+C / Ctrl+X / Ctrl+V / Delete for selected Media & Tables
  document.addEventListener("keydown", async (e) => {
    if (!canEditActiveNote() || state.editorMode !== "rich" || state.drawMode) return;
    if (!els.modalBackdrop.hidden) return;
    const ae = document.activeElement;
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT")) return;

    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    const key = e.key.toLowerCase();

    // 1. Selected Media / Image block
    if (activeEditableMedia && document.contains(activeEditableMedia)) {
      if (ctrl && (key === "c" || key === "x")) {
        e.preventDefault();
        const md = serializeInlineNodeToMd(activeEditableMedia).trim();
        if (md) {
          folioBlockClipboard = { kind: "media", markdown: md };
          navigator.clipboard?.writeText(md).catch(() => {});
        }
        if (key === "x") {
          activeEditableMedia.remove();
          activeEditableMedia = null;
          syncMediaToolsBarUI();
          syncRichEditorToNote();
          showToast("Mídia recortada.");
        } else {
          showToast("Mídia copiada.");
        }
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        activeEditableMedia.remove();
        activeEditableMedia = null;
        syncMediaToolsBarUI();
        syncRichEditorToNote();
        showToast("Mídia removida (Ctrl+Z para desfazer).");
        return;
      }
    }

    // 2. Selected Whole Table or Multi-cell Range
    if (activeEditableTable && document.contains(activeEditableTable)) {
      const hasMulti = wholeTableSelected || selectedTableCells.size > 1;
      if (hasMulti && ctrl && (key === "c" || key === "x")) {
        e.preventDefault();
        if (wholeTableSelected) {
          const md = serializeSingleTableToMd(activeEditableTable);
          folioBlockClipboard = { kind: "table", markdown: md };
          navigator.clipboard?.writeText(md).catch(() => {});
          if (key === "x") {
            const wrap = activeEditableTable.closest(".folio-table-wrap") || activeEditableTable;
            wrap.remove();
            activeEditableTable = null;
            activeEditableCell = null;
            selectedTableCells.clear();
            wholeTableSelected = false;
            syncTableToolsBarUI();
            syncRichEditorToNote();
            showToast("Tabela recortada.");
          } else {
            showToast("Tabela copiada.");
          }
        } else {
          const tsv = getSelectedCellsTsv(activeEditableTable);
          folioBlockClipboard = null;
          navigator.clipboard?.writeText(tsv).catch(() => {});
          if (key === "x") {
            clearSelectedTableCells(activeEditableTable);
            showToast(`${selectedTableCells.size} células recortadas.`);
          } else {
            showToast(`${selectedTableCells.size} células copiadas.`);
          }
        }
        return;
      }
      if (wholeTableSelected && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        const wrap = activeEditableTable.closest(".folio-table-wrap") || activeEditableTable;
        wrap.remove();
        activeEditableTable = null;
        activeEditableCell = null;
        selectedTableCells.clear();
        wholeTableSelected = false;
        syncTableToolsBarUI();
        syncRichEditorToNote();
        showToast("Tabela removida (Ctrl+Z para desfazer).");
        return;
      }
    }

    // 3. Ctrl+V when pasting a copied Vinco Table or Media block
    if (ctrl && key === "v" && folioBlockClipboard && (!activeEditableTable || wholeTableSelected)) {
      let clipText = "";
      try { clipText = (await navigator.clipboard.readText()) || ""; } catch {}
      if (!clipText || clipText.trim() === folioBlockClipboard.markdown.trim()) {
        e.preventDefault();
        pasteMarkdownBlockIntoRich(folioBlockClipboard.markdown);
        showToast(folioBlockClipboard.kind === "table" ? "Tabela colada." : "Mídia colada.");
        return;
      }
    }
  });

  // Copy selected cells as Excel/Sheets-compatible TSV (fallback for native copy event)
  els.richEditor?.addEventListener("copy", (e) => {
    if (!activeEditableTable || selectedTableCells.size <= 1) return;
    const tsv = getSelectedCellsTsv(activeEditableTable);
    if (!tsv) return;
    e.preventDefault();
    e.clipboardData?.setData("text/plain", tsv);
    showToast(`${selectedTableCells.size} células copiadas.`);
  });

  // Cut selected cells as TSV
  els.richEditor?.addEventListener("cut", (e) => {
    if (!activeEditableTable || selectedTableCells.size <= 1) return;
    const tsv = getSelectedCellsTsv(activeEditableTable);
    if (!tsv) return;
    e.preventDefault();
    e.clipboardData?.setData("text/plain", tsv);
    clearSelectedTableCells(activeEditableTable);
    showToast(`${selectedTableCells.size} células recortadas.`);
  });

  // Paste TSV grid from Excel / Google Sheets into cells OR paste copied Vinco table/media
  els.richEditor?.addEventListener("paste", (e) => {
    const text = e.clipboardData?.getData("text/plain") || "";
    if (folioBlockClipboard && text.trim() === folioBlockClipboard.markdown.trim() && (!activeEditableTable || wholeTableSelected)) {
      e.preventDefault();
      pasteMarkdownBlockIntoRich(folioBlockClipboard.markdown);
      showToast(folioBlockClipboard.kind === "table" ? "Tabela colada." : "Mídia colada.");
      return;
    }
    if (!activeEditableTable || !activeEditableCell || !activeEditableTable.contains(activeEditableCell)) return;
    // Pasted grid (Excel / Sheets) fills the cells; a single value into a widget cell sets it
    const anchorType = activeEditableCell.getAttribute("data-col-type");
    if (activeEditableCell.tagName === "TD" && FT_WIDGET_TYPES.has(anchorType) && !text.includes("\t") && !text.includes("\n")) {
      e.preventDefault();
      ensureSelectOptions(activeEditableTable, activeEditableCell.cellIndex, [text]);
      applyCellType(activeEditableCell, getTableCols(activeEditableTable)[activeEditableCell.cellIndex] || { t: anchorType }, text.trim());
      syncRichEditorToNote();
      return;
    }
    if (pasteTextGridAtActiveCell(text)) e.preventDefault();
  });

  // Dismiss dropdown popover on outside click
  document.addEventListener("mousedown", (e) => {
    const pop = $("ft-dropdown-popover");
    if (pop && !pop.hidden && !pop.contains(e.target) && !e.target.closest(".ft-dropdown")) {
      closeTableDropdownPopover();
    }
  });

  // Dynamic Table Controls inside #qa-table-group (merged into Quick-Actions Bar)
  const qaTableGrp = $("qa-table-group");
  qaTableGrp?.addEventListener("mousedown", (e) => {
    if (e.target.closest("button") && !e.target.closest('input[type="color"]')) {
      e.preventDefault();
    }
  });

  $("tbl-custom-cell-bg")?.addEventListener("input", (e) => {
    const hex = e.target.value;
    applyCellsBg(getEffectiveSelectedCells(), hex);
  });

  $("tbl-custom-cell-fg")?.addEventListener("input", (e) => {
    const hex = e.target.value;
    applyCellsFg(getEffectiveSelectedCells(), hex);
  });

  $("tbl-custom-border-color")?.addEventListener("input", (e) => {
    applyBorderChangeToTarget({ color: e.target.value });
  });

  qaTableGrp?.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-tbl-tab]");
    if (tab) {
      showTableOptionsPage(tab.getAttribute("data-tbl-tab"));
      return;
    }
    if (!activeEditableTable || !document.contains(activeEditableTable)) return;
    const tbl = activeEditableTable;

    const styleBtn = e.target.closest("[data-tbl-style]");
    if (styleBtn) {
      tbl.setAttribute("data-table-style", styleBtn.getAttribute("data-tbl-style"));
      syncTableHeaderStrips(tbl);
      syncTableToolsBarUI();
      syncRichEditorToNote();
      return;
    }

    const accentBtn = e.target.closest("[data-tbl-accent]");
    if (accentBtn) {
      const acc = accentBtn.getAttribute("data-tbl-accent") || "";
      if (acc) tbl.setAttribute("data-table-accent", acc);
      else tbl.removeAttribute("data-table-accent");
      syncTableHeaderStrips(tbl);
      syncTableToolsBarUI();
      syncRichEditorToNote();
      return;
    }

    const alignBtn = e.target.closest("[data-tbl-align]");
    if (alignBtn) {
      const al = alignBtn.getAttribute("data-tbl-align") || "full";
      tbl.setAttribute("data-table-align", al);
      tbl.closest(".folio-table-wrap")?.setAttribute("data-table-align", al);
      syncTableToolsBarUI();
      requestAnimationFrame(() => syncTableHeaderStrips(tbl));
      syncRichEditorToNote();
      return;
    }

    const bgBtn = e.target.closest("[data-tbl-cell-bg]");
    if (bgBtn) {
      runTableAction("cell-bg", bgBtn.getAttribute("data-tbl-cell-bg") || "");
      return;
    }

    const fgBtn = e.target.closest("[data-tbl-cell-fg]");
    if (fgBtn) {
      runTableAction("cell-fg", fgBtn.getAttribute("data-tbl-cell-fg") || "");
      return;
    }

    const typeBtn = e.target.closest("[data-tbl-col-type]");
    if (typeBtn) {
      runTableAction("col-type", typeBtn.getAttribute("data-tbl-col-type"));
      return;
    }

    const bdrColorBtn = e.target.closest("[data-tbl-border-color]");
    if (bdrColorBtn) {
      applyBorderChangeToTarget({ color: bdrColorBtn.getAttribute("data-tbl-border-color") || "" });
      return;
    }

    const bdrWidthBtn = e.target.closest("[data-tbl-border-width]");
    if (bdrWidthBtn) {
      applyBorderChangeToTarget({ width: bdrWidthBtn.getAttribute("data-tbl-border-width") || "1" });
      return;
    }

    const bdrStyleBtn = e.target.closest("[data-tbl-border-style]");
    if (bdrStyleBtn) {
      applyBorderChangeToTarget({ style: bdrStyleBtn.getAttribute("data-tbl-border-style") || "solid" });
      return;
    }

    const actBtn = e.target.closest("[data-tbl-act]");
    if (actBtn && !actBtn.disabled) runTableAction(actBtn.getAttribute("data-tbl-act"));
  });

  // Close the select / date editors on outside click or Escape
  document.addEventListener("mousedown", (e) => {
    const pop = $("ft-cell-popover");
    if (pop && !pop.hidden && !pop.contains(e.target) && !(cellPopoverCell && cellPopoverCell.contains(e.target))) {
      closeCellPopover();
    }
  });
  document.addEventListener("keydown", (e) => {
    const cellPop = $("ft-cell-popover");
    if (e.key === "Escape" && cellPop && !cellPop.hidden) {
      e.stopPropagation();
      closeCellPopover();
    }
  }, true);

  // Contextual "← Texto" back buttons in Table & Media toolbars
  els.formatBar?.addEventListener("click", (e) => {
    if (e.target.closest("[data-ctx-exit]")) {
      e.preventDefault();
      exitContextualToolbarToText();
    }
  });

  // Dynamic Media Controls inside #qa-media-group (replaces text tools when image/video/PDF/audio is selected)
  const qaMediaGrp = $("qa-media-group");
  qaMediaGrp?.addEventListener("mousedown", (e) => {
    if (e.target.closest("button")) e.preventDefault();
  });
  qaMediaGrp?.addEventListener("click", (e) => {
    if (!activeEditableMedia || !document.contains(activeEditableMedia)) return;
    const block = activeEditableMedia;

    const resizeBtn = e.target.closest("[data-qa-media-resize]");
    if (resizeBtn) {
      const rawVal = resizeBtn.getAttribute("data-qa-media-resize");
      const wanted = rawVal === "full" ? Infinity : Math.max(0, Number(rawVal) || 0);
      const limits = getMediaWidthLimits(block);
      const w = wanted ? Math.round(Math.max(limits.min, Math.min(limits.max, wanted))) : 0;
      block.setAttribute("data-media-width", String(w));
      if (w > 0) block.style.width = `${w}px`;
      else block.style.removeProperty("width");
      persistMediaBlockMutation(block);
      syncMediaToolsBarUI();
      return;
    }

    const layoutBtn = e.target.closest("[data-qa-media-layout]");
    if (layoutBtn) {
      const nextLayout = layoutBtn.getAttribute("data-qa-media-layout");
      if (nextLayout && MEDIA_LAYOUTS.has(nextLayout)) {
        const prevLayout = block.getAttribute("data-media-layout") || "center";
        block.setAttribute("data-media-layout", nextLayout);
        const curW = Number(block.getAttribute("data-media-width")) || 0;
        if (
          (nextLayout === "float-left" || nextLayout === "float-right" || nextLayout === "over-text" || nextLayout === "behind-text") &&
          curW === 0
        ) {
          block.setAttribute("data-media-width", "340");
          block.style.width = "340px";
        }
        if (nextLayout === "over-text" || nextLayout === "behind-text") {
          if (prevLayout !== "over-text" && prevLayout !== "behind-text") {
            const parentRect = block.parentElement?.getBoundingClientRect();
            const blockRect = block.getBoundingClientRect();
            block.setAttribute("data-media-x", "24");
            block.setAttribute("data-media-y", String(parentRect ? Math.max(0, Math.round(blockRect.top - parentRect.top)) : 24));
          }
        } else {
          block.style.removeProperty("left");
          block.style.removeProperty("top");
          block.setAttribute("data-media-x", "0");
          block.setAttribute("data-media-y", "0");
        }
        const kind = block.getAttribute("data-media-kind") || "file";
        const src = block.getAttribute("data-media-src") || "";
        const name = block.getAttribute("data-media-name") || block.getAttribute("data-media-alt") || "Anexo";
        const ext = getFileExtension(name) || getFileExtension(src);
        const meta = {
          name,
          width: Number(block.getAttribute("data-media-width")) || 0,
          layout: nextLayout,
          mode: block.getAttribute("data-media-mode") || (supportsMediaPreview(kind, ext) ? "preview" : "card"),
          x: Number(block.getAttribute("data-media-x")) || 0,
          y: Number(block.getAttribute("data-media-y")) || 0,
        };
        const tpl = document.createElement("template");
        tpl.innerHTML = buildMediaBlockHtml({ kind, rawLabel: serializeMediaMeta(meta, kind, ext), src }).trim();
        const nextEl = tpl.content.firstElementChild;
        if (nextEl) {
          const host = block.parentElement;
          block.replaceWith(nextEl);
          hydrateMediaElementsIn(host);
          activeEditableMedia = nextEl;
          persistMediaBlockMutation(nextEl);
          syncMediaToolsBarUI();
        }
      }
      return;
    }

    const actBtn = e.target.closest("[data-qa-media-act]");
    if (!actBtn) return;
    const act = actBtn.getAttribute("data-qa-media-act");
    if (act === "toggle-mode") {
      const kind = block.getAttribute("data-media-kind") || "file";
      const src = block.getAttribute("data-media-src") || "";
      const name = block.getAttribute("data-media-name") || block.getAttribute("data-media-alt") || "Anexo";
      const ext = getFileExtension(name) || getFileExtension(src);
      const curMode = block.getAttribute("data-media-mode") || "preview";
      const nextMode = curMode === "preview" ? "card" : "preview";
      const meta = {
        name,
        width: Number(block.getAttribute("data-media-width")) || 0,
        layout: block.getAttribute("data-media-layout") || "center",
        mode: nextMode,
        x: Number(block.getAttribute("data-media-x")) || 0,
        y: Number(block.getAttribute("data-media-y")) || 0,
      };
      const tpl = document.createElement("template");
      tpl.innerHTML = buildMediaBlockHtml({ kind, rawLabel: serializeMediaMeta(meta, kind, ext), src }).trim();
      const nextEl = tpl.content.firstElementChild;
      if (nextEl) {
        const host = block.parentElement;
        block.replaceWith(nextEl);
        hydrateMediaElementsIn(host);
        activeEditableMedia = nextEl;
        persistMediaBlockMutation(nextEl);
        syncMediaToolsBarUI();
      }
    } else if (act === "open") {
      const kind = block.getAttribute("data-media-kind") || "file";
      const src = block.getAttribute("data-media-src") || "";
      const name = block.getAttribute("data-media-name") || block.getAttribute("data-media-alt") || "Arquivo";
      openMediaViewer({ kind, src, name });
    } else if (act === "download") {
      const attId = block.getAttribute("data-att-id") || extractAttachmentIdFromUrl(block.getAttribute("data-media-src") || "");
      const name = block.getAttribute("data-media-name") || block.getAttribute("data-media-alt") || attId || "arquivo";
      if (attId) exportAttachmentById(attId, name);
    } else if (act === "remove") {
      block.remove();
      activeEditableMedia = null;
      syncMediaToolsBarUI();
      syncRichEditorToNote();
      showToast("Mídia removida da nota.");
    }
  });
}

// ============================================================================
// Web app on the phone (iPhone "Add to Home Screen")
// ============================================================================

function isPhoneWeb() {
  return !IS_NATIVE_DESKTOP && window.matchMedia("(max-width: 760px)").matches;
}

function closePhoneDrawer() {
  if (isPhoneWeb() && state.config?.sidebar_open) patchConfig({ sidebar_open: false });
}

function setupWebApp() {
  if (IS_NATIVE_DESKTOP) return;
  // Offline copy of the app itself; notes already live on the device
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  navigator.storage?.persist?.().catch(() => {});

  // iOS draws the keyboard over the page: shrink the app to what stays visible
  const viewport = window.visualViewport;
  if (viewport) {
    const fit = () => {
      const typing = isPhoneWeb() && viewport.height < window.innerHeight - 120;
      document.documentElement.classList.toggle("has-keyboard", typing);
      document.documentElement.style.setProperty("--app-height", typing ? `${viewport.height}px` : "100dvh");
      if (typing) window.scrollTo(0, 0);
    };
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    fit();
  }

  // The sidebar drawer closes on the dimmed area and after going somewhere else
  els.app?.addEventListener("click", (e) => {
    if (e.target === els.app || e.target.closest("#btn-sidebar-home")) closePhoneDrawer();
  });
}

// ============================================================================
// Bootstrap
// ============================================================================

async function bootstrap() {
  hydrateStaticIcons();
  bindEvents();
  setupWebApp();

  try {
    const data = await invoke("bootstrap");
    state.config = data.config;
    state.editorMode = data.config?.default_editor_mode || "rich";
    state.mdPreview = false;
    state.notes = data.notes || [];
    state.folders = data.folders || [];
    state.stats = data.stats;
    state.maximized = Boolean(data.maximized);
    state.vaultUnlocked = Boolean(data.vaultUnlocked);
    els.winMax.title = state.maximized ? "Restaurar" : "Maximizar";
    els.winMax.innerHTML = icon(state.maximized ? "copy" : "square", 12);
    syncAlwaysOnTopVisibility();

    // A phone starts on the note, not behind the sidebar drawer
    if (isPhoneWeb()) state.config.sidebar_open = false;
    applyConfigToDOM();
    syncInitialTabs();
    renderFoldersStrip();
    renderNotesList();

    let reloadState = null;
    try {
      const rawReload = sessionStorage.getItem("folio_reload_state");
      if (rawReload) {
        sessionStorage.removeItem("folio_reload_state");
        reloadState = JSON.parse(rawReload);
      }
    } catch {}

    const summonBehavior = state.config?.summon_behavior || "hub";
    const first = state.notes.find((n) => !n.trashed);
    const reloadNote =
      reloadState?.activeNoteId &&
      state.notes.find((n) => n.id === reloadState.activeNoteId && !n.trashed);

    if (reloadNote) {
      // F5 / WebView reload: restore the exact note the user was viewing without duplicating
      await selectNote(reloadNote.id, true, { skipHistory: true });
    } else if (reloadState && reloadState.showHomepage) {
      state.activeNote = null;
      state.showHomepage = true;
      renderActiveView();
    } else if (summonBehavior === "new_note") {
      // Avoid creating duplicate blank notes if the most recent note is already an empty untitled draft
      const existingBlank =
        first &&
        (!first.title || first.title === "Sem título") &&
        (!first.preview || !first.preview.trim()) &&
        !first.calendar_date &&
        !first.locked;
      if (existingBlank) {
        await selectNote(first.id, true, { skipHistory: true });
      } else {
        await createNoteAndFocus({ forceBlank: true });
      }
    } else if (summonBehavior === "last_note" && first) {
      await selectNote(first.id, true, { skipHistory: true });
    } else {
      state.activeNote = null;
      state.showHomepage = true;
      renderActiveView();
    }

    renderTopTabs();
    state.navHistory = [getCurrentNavSnapshot()];
    state.navCursor = 0;
    updateNavHistoryButtons();
  } catch (err) {
    showToast(`Erro ao inicializar Vinco: ${err.message}`);
  }
}

/* ============================================================================
   NATIVE WINDOWS SPELLCHECKER (Context Menu Suggestions, Selection & Full Note)
   ============================================================================ */
const SPELL_WORD_CHAR_RE = /[A-Za-zÀ-ÖØ-öø-ÿ'-]/;

function isSpellcheckEnabled() {
  try {
    return localStorage.getItem("folio_spellcheck_enabled") !== "false";
  } catch {
    return true;
  }
}

function getSpellcheckLang() {
  try {
    return localStorage.getItem("folio_spellcheck_lang") || "pt-BR";
  } catch {
    return "pt-BR";
  }
}

function applySpellcheckPreferenceToDOM() {
  const enabled = isSpellcheckEnabled();
  const lang = getSpellcheckLang();
  [els.editorTitle, els.richEditor, els.liveEditor, els.editorBody].forEach((el) => {
    if (!el) return;
    el.setAttribute("spellcheck", String(enabled));
    el.setAttribute("lang", lang);
  });
  const chk = $("cfg-spellcheck-enabled");
  if (chk) chk.checked = enabled;
  const sel = $("cfg-spellcheck-lang");
  if (sel) sel.value = lang;
}

function triggerEditorChangeFor(el) {
  if (!el) return;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function extractWordAtTarget(targetEl) {
  if (!targetEl) return null;

  if ("selectionStart" in targetEl && typeof targetEl.value === "string") {
    const val = targetEl.value;
    let s = targetEl.selectionStart ?? 0;
    let e = targetEl.selectionEnd ?? s;
    if (s !== e) {
      const selected = val.slice(s, e).trim();
      if (!selected || /\s/.test(selected) || selected.length < 2) return null;
      const lead = val.slice(s, e).indexOf(selected);
      const start = s + lead;
      const end = start + selected.length;
      return {
        word: selected,
        replace: (replacement) => {
          targetEl.focus();
          targetEl.setSelectionRange(start, end);
          targetEl.setRangeText(replacement, start, end, "end");
          triggerEditorChangeFor(targetEl);
        },
      };
    }
    let start = s;
    let end = s;
    while (start > 0 && SPELL_WORD_CHAR_RE.test(val[start - 1])) start--;
    while (end < val.length && SPELL_WORD_CHAR_RE.test(val[end])) end++;
    const word = val.slice(start, end).replace(/^['-]+|['-]+$/g, "");
    if (word.length < 2) return null;
    return {
      word,
      replace: (replacement) => {
        targetEl.focus();
        targetEl.setSelectionRange(start, end);
        targetEl.setRangeText(replacement, start, end, "end");
        triggerEditorChangeFor(targetEl);
      },
    };
  }

  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const curRange = sel.getRangeAt(0);
  if (!targetEl.contains(curRange.startContainer)) return null;

  if (!curRange.collapsed) {
    const raw = curRange.toString();
    const word = raw.trim();
    if (!word || /\s/.test(word) || word.length < 2) return null;
    const cloned = curRange.cloneRange();
    return {
      word,
      replace: (replacement) => {
        const s = window.getSelection();
        if (!s) return;
        targetEl.focus();
        s.removeAllRanges();
        s.addRange(cloned);
        document.execCommand("insertText", false, replacement);
        triggerEditorChangeFor(targetEl);
      },
    };
  }

  const node = curRange.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return null;
  const text = node.textContent || "";
  const offset = curRange.startOffset;
  let start = offset;
  let end = offset;
  while (start > 0 && SPELL_WORD_CHAR_RE.test(text[start - 1])) start--;
  while (end < text.length && SPELL_WORD_CHAR_RE.test(text[end])) end++;
  const word = text.slice(start, end).replace(/^['-]+|['-]+$/g, "");
  if (word.length < 2) return null;

  const wordRange = document.createRange();
  wordRange.setStart(node, start);
  wordRange.setEnd(node, end);
  return {
    word,
    replace: (replacement) => {
      const s = window.getSelection();
      if (!s) return;
      targetEl.focus();
      s.removeAllRanges();
      s.addRange(wordRange);
      document.execCommand("insertText", false, replacement);
      triggerEditorChangeFor(targetEl);
    },
  };
}

async function correctSelectionSpelling(targetEl) {
  if (!canEditActiveNote()) return;
  const lang = getSpellcheckLang();
  try {
    if (targetEl && "selectionStart" in targetEl && typeof targetEl.value === "string") {
      const s = targetEl.selectionStart ?? 0;
      const e = targetEl.selectionEnd ?? s;
      const selected = targetEl.value.slice(s, e);
      if (!selected.trim()) return;
      const res = await invoke("spell_correct_text", { text: selected, lang });
      if (res?.count > 0 && typeof res.corrected === "string") {
        targetEl.focus();
        targetEl.setRangeText(res.corrected, s, e, "end");
        triggerEditorChangeFor(targetEl);
        showToast(`${res.count} ${res.count === 1 ? "palavra corrigida" : "palavras corrigidas"} na seleção.`);
      } else {
        showToast("Nenhum erro ortográfico encontrado na seleção.");
      }
      return;
    }

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const selected = range.toString();
    if (!selected.trim()) return;
    const res = await invoke("spell_correct_text", { text: selected, lang });
    if (res?.count > 0 && typeof res.corrected === "string") {
      targetEl?.focus();
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand("insertText", false, res.corrected);
      triggerEditorChangeFor(targetEl || els.richEditor);
      showToast(`${res.count} ${res.count === 1 ? "palavra corrigida" : "palavras corrigidas"} na seleção.`);
    } else {
      showToast("Nenhum erro ortográfico encontrado na seleção.");
    }
  } catch (err) {
    showToast(`Corretor ortográfico: ${err.message || err}`);
  }
}

async function correctActiveNoteSpelling() {
  if (!state.activeNote || !canEditActiveNote()) {
    showToast("Abra uma nota editável para corrigir a ortografia.");
    return;
  }
  const lang = getSpellcheckLang();
  let totalFixed = 0;

  try {
    // 1. Correct Title
    const rawTitle = els.editorTitle?.value || "";
    if (rawTitle.trim()) {
      const tRes = await invoke("spell_correct_text", { text: rawTitle, lang });
      if (tRes?.count > 0 && typeof tRes.corrected === "string") {
        els.editorTitle.value = tRes.corrected;
        triggerEditorChangeFor(els.editorTitle);
        totalFixed += tRes.count;
      }
    }

    // 2. Correct Body (preserving rich formatting in Normal mode by correcting text nodes)
    if (state.editorMode === "rich" && els.richEditor) {
      const walker = document.createTreeWalker(els.richEditor, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          if (!n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
          const p = n.parentElement;
          if (p && p.closest("code, pre, script, style, .folio-media-card, .folio-audio-card")) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      const nodes = [];
      let cur = walker.nextNode();
      while (cur) {
        nodes.push(cur);
        cur = walker.nextNode();
      }
      for (const tn of nodes) {
        const orig = tn.nodeValue || "";
        const res = await invoke("spell_correct_text", { text: orig, lang });
        if (res?.count > 0 && typeof res.corrected === "string") {
          tn.nodeValue = res.corrected;
          totalFixed += res.count;
        }
      }
      if (totalFixed > 0) {
        triggerEditorChangeFor(els.richEditor);
      }
    } else if (els.editorBody) {
      const rawBody = els.editorBody.value || "";
      if (rawBody.trim()) {
        const bRes = await invoke("spell_correct_text", { text: rawBody, lang });
        if (bRes?.count > 0 && typeof bRes.corrected === "string") {
          els.editorBody.value = bRes.corrected;
          triggerEditorChangeFor(els.editorBody);
          totalFixed += bRes.count;
        }
      }
    }

    if (totalFixed > 0) {
      showToast(`Ortografia corrigida: ${totalFixed} ${totalFixed === 1 ? "ajuste aplicado" : "ajustes aplicados"} na nota.`);
    } else {
      showToast("Nenhum erro ortográfico encontrado nesta nota.");
    }
  } catch (err) {
    showToast(`Corretor ortográfico: ${err.message || err}`);
  }
}

function bindWindowsSpellcheckerUI() {
  applySpellcheckPreferenceToDOM();

  $("cfg-spellcheck-enabled")?.addEventListener("change", (e) => {
    const enabled = Boolean(e.target.checked);
    try {
      localStorage.setItem("folio_spellcheck_enabled", String(enabled));
    } catch {}
    applySpellcheckPreferenceToDOM();
    showToast(enabled ? "Corretor ortográfico do Windows ativado." : "Corretor ortográfico desativado.");
  });

  $("cfg-spellcheck-lang")?.addEventListener("change", (e) => {
    const lang = e.target.value || "pt-BR";
    try {
      localStorage.setItem("folio_spellcheck_lang", lang);
    } catch {}
    applySpellcheckPreferenceToDOM();
    showToast(`Idioma do corretor alterado para ${lang}.`);
  });

  $("btn-spellcheck-active-note")?.addEventListener("click", async () => {
    toggleSettings(false);
    await correctActiveNoteSpelling();
  });
}

/* ============================================================================
   SYNTAX-HIGHLIGHTED CODE BLOCKS (With Configurable Language Header)
   ============================================================================ */
const CODE_BLOCK_LANGS = [
  ["", "Texto / Auto"],
  ["javascript", "JavaScript"],
  ["typescript", "TypeScript"],
  ["python", "Python"],
  ["rust", "Rust"],
  ["html", "HTML"],
  ["css", "CSS"],
  ["json", "JSON"],
  ["sql", "SQL"],
  ["bash", "Bash / Shell"],
  ["powershell", "PowerShell"],
  ["c", "C / C++"],
  ["csharp", "C#"],
  ["java", "Java"],
  ["go", "Go"],
  ["yaml", "YAML"],
  ["markdown", "Markdown"],
];

function normalizeCodeLang(lang) {
  const l = String(lang || "").trim().toLowerCase();
  const map = {
    js: "javascript",
    jsx: "javascript",
    ts: "typescript",
    tsx: "typescript",
    py: "python",
    rs: "rust",
    sh: "bash",
    shell: "bash",
    zsh: "bash",
    ps1: "powershell",
    pwsh: "powershell",
    cpp: "c",
    "c++": "c",
    cs: "csharp",
    yml: "yaml",
    md: "markdown",
    xml: "html",
    scss: "css",
  };
  return map[l] || l;
}

function detectCodeLang(code) {
  const s = code || "";
  if (/^\s*[\[{][\s\S]*[\]}]\s*$/.test(s) && /"\w+"\s*:/.test(s)) return "json";
  if (/<\/?[a-z][\w-]*(\s|>)/i.test(s)) return "html";
  if (/\b(fn|let mut|impl|pub struct|match|use std::)\b/.test(s)) return "rust";
  if (/\b(def |import |from .+ import|elif |print\(|None|True|False)\b/.test(s)) return "python";
  if (/\b(SELECT|INSERT|UPDATE|DELETE|CREATE TABLE|FROM|WHERE)\b/i.test(s)) return "sql";
  if (/\b(const|let|function|async|await|=>|console\.|export |interface )\b/.test(s)) return "javascript";
  if (/^[.#]?[a-z-]+\s*\{[^}]*:[^}]*\}/m.test(s)) return "css";
  return "";
}

function highlightCodeHtml(rawCode, lang) {
  const src = String(rawCode || "");
  const effectiveLang = normalizeCodeLang(lang) || detectCodeLang(src);
  if (!src) return "";

  if (effectiveLang === "json") {
    return escapeHtml(src).replace(
      /(&quot;(?:\\.|[^&])*?&quot;)(\s*:)?|\b(true|false|null)\b|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/g,
      (m, str, colon, boolVal) => {
        if (str) return colon ? `<span class="tok-attr">${str}</span>${colon}` : `<span class="tok-str">${str}</span>`;
        if (boolVal) return `<span class="tok-kw">${boolVal}</span>`;
        return `<span class="tok-num">${m}</span>`;
      }
    );
  }

  if (effectiveLang === "html") {
    return escapeHtml(src).replace(
      /(&lt;!--[\s\S]*?--&gt;)|(&lt;\/?[a-zA-Z][\w:-]*)([\s\S]*?)(\/?&gt;)/g,
      (m, comment, tagOpen, attrs, tagClose) => {
        if (comment) return `<span class="tok-com">${comment}</span>`;
        const hiAttrs = (attrs || "").replace(
          /([a-zA-Z_:][\w:.-]*)(=)(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g,
          '<span class="tok-attr">$1</span><span class="tok-op">$2</span><span class="tok-str">$3</span>'
        );
        return `<span class="tok-tag">${tagOpen}</span>${hiAttrs}<span class="tok-tag">${tagClose}</span>`;
      }
    );
  }

  const kwSets = {
    javascript: "const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|super|import|export|from|default|async|await|try|catch|finally|throw|typeof|instanceof|in|of|this|true|false|null|undefined|void|delete",
    typescript: "const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|implements|interface|type|enum|namespace|public|private|protected|readonly|import|export|from|default|async|await|try|catch|finally|throw|typeof|keyof|as|is|in|of|this|true|false|null|undefined|void|any|string|number|boolean|unknown|never",
    python: "def|class|return|if|elif|else|for|while|break|continue|pass|import|from|as|with|try|except|finally|raise|yield|lambda|async|await|global|nonlocal|in|is|not|and|or|True|False|None|self",
    rust: "fn|let|mut|const|static|pub|struct|enum|impl|trait|type|where|for|in|while|loop|if|else|match|return|break|continue|use|mod|crate|super|self|Self|async|await|move|ref|unsafe|extern|as|true|false|Some|None|Ok|Err",
    sql: "SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|ALTER|DROP|INDEX|JOIN|LEFT|RIGHT|INNER|OUTER|ON|GROUP|BY|ORDER|ASC|DESC|LIMIT|OFFSET|HAVING|AS|AND|OR|NOT|NULL|IS|IN|LIKE|DISTINCT|UNION|PRIMARY|KEY|FOREIGN|REFERENCES",
    bash: "if|then|else|elif|fi|for|in|do|done|while|case|esac|function|return|local|export|echo|cd|ls|mkdir|rm|cp|mv|grep|sed|awk|cat|sudo|exit|true|false",
    powershell: "function|param|if|elseif|else|foreach|for|while|switch|return|try|catch|finally|throw|Write-Host|Write-Output|Get-ChildItem|Set-Location|true|false|null",
    css: "import|media|keyframes|supports|from|to|important|inherit|initial|unset|none|auto|flex|grid|block|inline|relative|absolute|fixed|sticky|solid|transparent",
    c: "int|char|float|double|void|long|short|unsigned|signed|struct|union|enum|typedef|const|static|extern|return|if|else|for|while|do|switch|case|break|continue|sizeof|include|define|class|public|private|protected|namespace|using|template|auto|nullptr|true|false",
    csharp: "using|namespace|class|struct|interface|enum|public|private|protected|internal|static|readonly|const|void|int|string|bool|var|async|await|return|if|else|for|foreach|while|switch|case|break|new|this|base|try|catch|finally|throw|true|false|null",
    java: "package|import|public|private|protected|class|interface|extends|implements|static|final|void|int|long|double|boolean|String|new|return|if|else|for|while|switch|case|break|try|catch|finally|throw|this|super|true|false|null",
    go: "package|import|func|var|const|type|struct|interface|map|chan|go|defer|return|if|else|for|range|switch|case|default|break|continue|select|nil|true|false",
  };
  const kwList = kwSets[effectiveLang] || kwSets.javascript;
  const kwFlags = effectiveLang === "sql" ? "i" : "";
  const kwRe = new RegExp(`^(?:${kwList})$`, kwFlags);

  // Single-pass tokenizer (comments, strings, numbers, identifiers/keywords/functions)
  const tokenRe =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|--[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|0x[0-9a-fA-F]+)\b|\b([A-Za-z_]\w*)(\s*\()?/g;

  let out = "";
  let lastIdx = 0;
  let m;
  while ((m = tokenRe.exec(src)) !== null) {
    if (m.index > lastIdx) {
      out += escapeHtml(src.slice(lastIdx, m.index));
    }
    const [full, comment, str, num, ident, paren] = m;
    if (comment) {
      // Only treat # as comment in python/bash/yaml/powershell, -- in sql
      const isHash = comment.startsWith("#");
      const isDash = comment.startsWith("--");
      const validComment =
        (!isHash && !isDash) ||
        (isHash && ["python", "bash", "powershell", "yaml", "c"].includes(effectiveLang)) ||
        (isDash && effectiveLang === "sql");
      if (validComment) {
        out += `<span class="tok-com">${escapeHtml(comment)}</span>`;
      } else {
        out += escapeHtml(comment);
      }
    } else if (str) {
      out += `<span class="tok-str">${escapeHtml(str)}</span>`;
    } else if (num) {
      out += `<span class="tok-num">${escapeHtml(num)}</span>`;
    } else if (ident) {
      if (kwRe.test(ident)) {
        out += `<span class="tok-kw">${escapeHtml(ident)}</span>${paren ? escapeHtml(paren) : ""}`;
      } else if (paren) {
        out += `<span class="tok-fn">${escapeHtml(ident)}</span>${escapeHtml(paren)}`;
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(ident) && ident.length > 1) {
        out += `<span class="tok-type">${escapeHtml(ident)}</span>`;
      } else {
        out += escapeHtml(full);
      }
    } else {
      out += escapeHtml(full);
    }
    lastIdx = tokenRe.lastIndex;
  }
  if (lastIdx < src.length) {
    out += escapeHtml(src.slice(lastIdx));
  }
  return out;
}

function buildCodeBlockHtml(rawCode, lang, editable = false) {
  const normLang = normalizeCodeLang(lang);
  const highlighted = highlightCodeHtml(rawCode, normLang);
  const langLabel = CODE_BLOCK_LANGS.find(([v]) => v === normLang)?.[1] || (normLang ? normLang.toUpperCase() : "Código");

  const langControl = editable
    ? `<select class="folio-code-lang-select" contenteditable="false" aria-label="Linguagem do bloco de código">${CODE_BLOCK_LANGS.map(
        ([val, lbl]) => `<option value="${escapeHtml(val)}"${val === normLang ? " selected" : ""}>${escapeHtml(lbl)}</option>`
      ).join("")}</select>`
    : `<span class="folio-code-lang-label">${escapeHtml(langLabel)}</span>`;

  return (
    `<div class="folio-code-block" data-lang="${escapeHtml(normLang)}">` +
    `<div class="folio-code-header" contenteditable="false">` +
    langControl +
    `<button type="button" class="folio-code-copy" contenteditable="false" title="Copiar código">Copiar</button>` +
    `</div>` +
    `<pre><code data-lang="${escapeHtml(normLang)}"${editable ? ' contenteditable="true" spellcheck="false"' : ""}>${highlighted}</code></pre>` +
    `</div>`
  );
}

function enhanceCodeBlocksIn(root) {
  if (!root) return;
  root.querySelectorAll(".folio-code-block").forEach((block) => {
    if (block.dataset.codeBound === "true") return;
    block.dataset.codeBound = "true";

    const codeEl = block.querySelector("code");
    const sel = block.querySelector(".folio-code-lang-select");
    const copyBtn = block.querySelector(".folio-code-copy");

    const rehighlight = () => {
      if (!codeEl) return;
      const raw = codeEl.textContent || "";
      const lang = block.getAttribute("data-lang") || "";
      codeEl.innerHTML = highlightCodeHtml(raw, lang);
    };

    sel?.addEventListener("change", () => {
      const nextLang = sel.value || "";
      block.setAttribute("data-lang", nextLang);
      if (codeEl) codeEl.setAttribute("data-lang", nextLang);
      rehighlight();
      if (root === els.richEditor) syncRichEditorToNote();
    });

    copyBtn?.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      const raw = codeEl?.textContent || "";
      try {
        await navigator.clipboard.writeText(raw);
        copyBtn.textContent = "Copiado!";
        setTimeout(() => { copyBtn.textContent = "Copiar"; }, 1400);
      } catch {
        showToast("Não foi possível copiar o código.");
      }
    });

    if (codeEl && root === els.richEditor) {
      codeEl.addEventListener("blur", () => {
        rehighlight();
        syncRichEditorToNote();
      });
      codeEl.addEventListener("keydown", (e) => {
        if (e.key === "Tab") {
          e.preventDefault();
          e.stopPropagation();
          document.execCommand("insertText", false, "  ");
        }
      });
    }
  });
}

/* ============================================================================
   AI & MCP SETTINGS CONTROLLER (Dynamic Model Discovery + Multi-Provider + ACP)
   ============================================================================ */
const AI_PROVIDER_BASE_URLS = {
  openai: "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
  openrouter: "https://openrouter.ai/api/v1",
  groq: "https://api.groq.com/openai/v1",
  deepseek: "https://api.deepseek.com/v1",
  mistral: "https://api.mistral.ai/v1",
  xai: "https://api.x.ai/v1",
  together: "https://api.together.xyz/v1",
  perplexity: "https://api.perplexity.ai",
  ollama: "http://127.0.0.1:11434/v1",
  lmstudio: "http://127.0.0.1:1234/v1",
  jan: "http://127.0.0.1:1337/v1",
  llamacpp: "http://127.0.0.1:8080/v1",
  custom: "https://api.openai.com/v1",
};

const AI_LOCAL_PROVIDERS = new Set(["ollama", "lmstudio", "jan", "llamacpp", "acp"]);
let discoveredAiModels = [];

function renderDiscoveredAiModels() {
  const wrap = $("ai-discovered-wrap");
  const list = $("ai-model-presets");
  const filterInp = $("ai-model-filter");
  if (!wrap || !list) return;

  if (!discoveredAiModels.length) {
    wrap.hidden = true;
    list.innerHTML = "";
    return;
  }

  wrap.hidden = false;
  if (filterInp) filterInp.hidden = discoveredAiModels.length <= 10;
  const q = (filterInp?.value || "").trim().toLowerCase();
  const activeModel = ($("cfg-ai-model")?.value || state.config?.ai_model || "").trim();
  const filtered = q
    ? discoveredAiModels.filter((m) => m.toLowerCase().includes(q))
    : discoveredAiModels;

  list.innerHTML = "";
  if (!filtered.length) {
    list.innerHTML = '<span class="settings-desc">Nenhum modelo corresponde ao filtro.</span>';
    return;
  }

  filtered.slice(0, 80).forEach((m) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `ai-preset-chip${m === activeModel ? " is-active" : ""}`;
    btn.textContent = m;
    btn.addEventListener("click", () => {
      const inp = $("cfg-ai-model");
      if (inp) inp.value = m;
      patchConfig({ ai_model: m });
      renderDiscoveredAiModels();
    });
    list.appendChild(btn);
  });
}

async function fetchAiModelsFromProvider(silent = false) {
  const btn = $("btn-fetch-ai-models");
  const desc = $("ai-models-desc");
  const prov = $("cfg-ai-provider")?.value || state.config?.ai_provider || "openai";
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Buscando…";
  }
  if (desc) desc.textContent = "Consultando modelos disponíveis no provedor…";
  try {
    const res = await invoke("list_ai_models", {
      provider: prov,
      api_key: ($("cfg-ai-api-key")?.value || "").trim(),
      base_url: ($("cfg-ai-base-url")?.value || "").trim(),
      acp_command: ($("cfg-ai-acp-command")?.value || "").trim(),
      acp_args: ($("cfg-ai-acp-args")?.value || "").trim(),
    });
    const list = Array.isArray(res?.models) ? res.models : [];
    discoveredAiModels = list;
    const filterInp = $("ai-model-filter");
    if (filterInp) filterInp.value = "";
    renderDiscoveredAiModels();
    if (list.length > 0) {
      if (desc) desc.textContent = `${list.length} ${list.length === 1 ? "modelo encontrado" : "modelos encontrados"} — clique em um para selecionar`;
      const modelInp = $("cfg-ai-model");
      if (modelInp && !modelInp.value.trim()) {
        modelInp.value = list[0];
        patchConfig({ ai_model: list[0] });
        renderDiscoveredAiModels();
      }
      if (!silent) showToast(`${list.length} modelos encontrados.`);
    } else {
      if (desc) {
        desc.textContent =
          prov === "acp"
            ? "Agente ACP conectado (o agente gerencia o modelo padrão ou informe um ID se desejar)"
            : "Nenhum modelo retornado por este endpoint.";
      }
      if (!silent) showToast("Nenhum modelo encontrado nesse provedor.");
    }
  } catch (err) {
    discoveredAiModels = [];
    renderDiscoveredAiModels();
    const msg = err.message || String(err);
    if (desc) desc.textContent = `Não foi possível buscar modelos: ${msg}`;
    if (!silent) showToast(`Buscar modelos: ${msg}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Buscar modelos";
    }
  }
}

async function detectLocalAndAcpProviders() {
  const btn = $("btn-detect-local-ai");
  const bar = $("ai-detected-bar");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Detectando…";
  }
  try {
    const res = await invoke("detect_local_ai");
    const locals = (res?.local || []).filter((s) => s.running);
    const acps = res?.acp || [];
    if (!bar) return;
    bar.innerHTML = "";
    if (!locals.length && !acps.length) {
      bar.hidden = false;
      bar.innerHTML =
        '<span class="settings-desc">Nenhum servidor local (Ollama/LM Studio/Jan/llama.cpp) ativo ou agente ACP encontrado no PATH.</span>';
      return;
    }
    bar.hidden = false;
    locals.forEach((srv) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "ai-detected-chip";
      chip.innerHTML = `<span class="ai-detected-dot"></span>${escapeHtml(srv.name)} (:${srv.port})`;
      chip.addEventListener("click", async () => {
        discoveredAiModels = [];
        await patchConfig({ ai_provider: srv.id, ai_base_url: "", ai_model: "" });
        fetchAiModelsFromProvider(false);
      });
      bar.appendChild(chip);
    });
    acps.forEach((ag) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "ai-detected-chip";
      chip.innerHTML = `<span class="ai-detected-dot is-acp"></span>${escapeHtml(ag.label)}`;
      chip.addEventListener("click", async () => {
        discoveredAiModels = [];
        await patchConfig({
          ai_provider: "acp",
          ai_acp_command: ag.command,
          ai_acp_args: ag.args || "",
          ai_model: "",
        });
        fetchAiModelsFromProvider(false);
      });
      bar.appendChild(chip);
    });
  } catch (err) {
    showToast(`Detecção local/ACP: ${err.message || err}`);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Detectar locais e ACP";
    }
  }
}

function updateMcpConfigSnippet() {
  const cfg = state.config || {};
  const port = Number($("cfg-mcp-port")?.value || cfg.mcp_port || 3847);
  const token = ($("cfg-mcp-auth-token")?.value ?? cfg.mcp_auth_token ?? "").trim();
  const endpoint = `http://127.0.0.1:${port}/mcp`;
  const epEl = $("mcp-endpoint-preview");
  if (epEl) epEl.textContent = endpoint;

  const snippetObj = {
    mcpServers: {
      vinco: {
        url: endpoint,
        ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
      },
    },
  };
  const pre = $("mcp-config-snippet");
  if (pre) pre.textContent = JSON.stringify(snippetObj, null, 2);
}

function renderExternalMcpServers() {
  const list = $("mcp-servers-list");
  if (!list) return;
  const servers = Array.isArray(state.config?.mcp_servers) ? state.config.mcp_servers : [];
  list.innerHTML = "";
  if (servers.length === 0) {
    list.innerHTML =
      '<div class="mcp-server-empty">Nenhum servidor MCP externo conectado ainda. Clique em "+ Adicionar servidor" para conectar ferramentas externas.</div>';
    return;
  }
  servers.forEach((srv) => {
    const card = document.createElement("div");
    card.className = "mcp-server-card";

    const info = document.createElement("div");
    info.className = "mcp-server-info";
    info.innerHTML =
      `<div class="mcp-server-name">${escapeHtml(srv.name || "Servidor MCP")} <span class="mcp-server-badge">${escapeHtml(srv.transport || "http")}</span></div>` +
      `<div class="mcp-server-meta">${escapeHtml(srv.transport === "stdio" ? `${srv.command} ${srv.args || ""}`.trim() : srv.url || "Sem URL")}</div>`;

    const actions = document.createElement("div");
    actions.className = "mcp-server-actions";

    if (srv.transport !== "stdio" && srv.url) {
      const testBtn = document.createElement("button");
      testBtn.type = "button";
      testBtn.className = "btn btn-ghost btn-sm";
      testBtn.textContent = "Testar";
      testBtn.addEventListener("click", async () => {
        testBtn.disabled = true;
        testBtn.textContent = "Testando…";
        try {
          await invoke("test_mcp_server", { url: srv.url, api_key: srv.api_key || "" });
          showToast(`Servidor MCP "${srv.name}" respondeu com sucesso!`);
        } catch (err) {
          showToast(`Falha ao testar "${srv.name}": ${err.message || err}`);
        } finally {
          testBtn.disabled = false;
          testBtn.textContent = "Testar";
        }
      });
      actions.appendChild(testBtn);
    }

    const togLabel = document.createElement("label");
    togLabel.className = "toggle";
    const togInp = document.createElement("input");
    togInp.type = "checkbox";
    togInp.checked = srv.enabled !== false;
    togInp.addEventListener("change", () => {
      const next = servers.map((s) => (s.id === srv.id ? { ...s, enabled: togInp.checked } : s));
      patchConfig({ mcp_servers: next });
    });
    const track = document.createElement("span");
    track.className = "toggle-track";
    togLabel.append(togInp, track);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "icon-btn";
    delBtn.title = "Remover servidor";
    delBtn.innerHTML = icon("trash-2", 14);
    delBtn.addEventListener("click", () => {
      const next = servers.filter((s) => s.id !== srv.id);
      patchConfig({ mcp_servers: next });
      showToast(`Servidor "${srv.name}" removido.`);
    });

    actions.append(togLabel, delBtn);
    card.append(info, actions);
    list.appendChild(card);
  });
}

function syncAiMcpSettingsUI() {
  const cfg = state.config;
  if (!cfg) return;

  const aiOn = Boolean(cfg.ai_enabled);
  const cbMaster = $("cfg-ai-enabled");
  if (cbMaster) cbMaster.checked = aiOn;
  const dot = $("ai-master-dot");
  if (dot) dot.classList.toggle("is-on", aiOn);
  const masterDesc = $("ai-master-desc");
  if (masterDesc) {
    masterDesc.textContent = aiOn
      ? "Ligado — recursos de IA e serviço MCP disponíveis"
      : "Desligado — nenhum recurso de IA ou servidor MCP local está em execução";
  }
  const wrap = $("ai-mcp-options-wrap");
  if (wrap) wrap.classList.toggle("is-disabled", !aiOn);

  const prov = cfg.ai_provider || "openai";
  const provSel = $("cfg-ai-provider");
  if (provSel) provSel.value = prov;
  const defaultUrl = AI_PROVIDER_BASE_URLS[prov] || AI_PROVIDER_BASE_URLS.openai;
  const isAcp = prov === "acp";
  const isLocal = AI_LOCAL_PROVIDERS.has(prov);

  const acpFields = $("ai-acp-fields");
  const httpFields = $("ai-http-fields");
  if (acpFields) acpFields.hidden = !isAcp;
  if (httpFields) httpFields.hidden = isAcp;

  const acpCmdInp = $("cfg-ai-acp-command");
  if (acpCmdInp && document.activeElement !== acpCmdInp) {
    acpCmdInp.value = cfg.ai_acp_command || "";
  }
  const acpArgsInp = $("cfg-ai-acp-args");
  if (acpArgsInp && document.activeElement !== acpArgsInp) {
    acpArgsInp.value = cfg.ai_acp_args || "";
  }

  const keyInp = $("cfg-ai-api-key");
  const keyDesc = $("ai-key-status-desc");
  const clearKeyBtn = $("btn-clear-ai-key");
  if (keyInp && document.activeElement !== keyInp) {
    keyInp.placeholder = cfg.ai_has_api_key
      ? `Chave salva (${cfg.ai_api_key_masked || "••••"}) — digite para substituir`
      : isLocal
        ? "Opcional para modelos locais"
        : "Cole sua API Key aqui...";
  }
  if (keyDesc) {
    keyDesc.textContent = cfg.ai_has_api_key
      ? `Chave configurada localmente (${cfg.ai_api_key_masked || "••••"})`
      : "Armazenada localmente no seu computador (opcional para modelos locais)";
  }
  if (clearKeyBtn) clearKeyBtn.hidden = !cfg.ai_has_api_key;

  const modelInp = $("cfg-ai-model");
  if (modelInp && document.activeElement !== modelInp) {
    modelInp.value = cfg.ai_model || "";
  }
  renderDiscoveredAiModels();

  const baseInp = $("cfg-ai-base-url");
  if (baseInp && document.activeElement !== baseInp) {
    baseInp.value = cfg.ai_base_url || "";
    baseInp.placeholder = defaultUrl;
  }

  const cbMcp = $("cfg-mcp-enabled");
  if (cbMcp) cbMcp.checked = Boolean(cfg.mcp_enabled);
  const portInp = $("cfg-mcp-port");
  if (portInp && document.activeElement !== portInp) portInp.value = String(cfg.mcp_port || 3847);
  const cbRo = $("cfg-mcp-read-only");
  if (cbRo) cbRo.checked = Boolean(cfg.mcp_read_only);
  const tokInp = $("cfg-mcp-auth-token");
  if (tokInp && document.activeElement !== tokInp) tokInp.value = cfg.mcp_auth_token || "";

  const mcpStatus = $("mcp-server-status");
  if (mcpStatus) {
    if (!aiOn) {
      mcpStatus.textContent = "Pausado — ligue a IA no topo desta seção para ativar o MCP";
    } else if (cfg.mcp_error) {
      mcpStatus.textContent = `Erro: ${cfg.mcp_error}`;
    } else if (cfg.mcp_running) {
      mcpStatus.textContent = `Online em http://127.0.0.1:${cfg.mcp_port || 3847}/mcp${cfg.mcp_read_only ? " (somente leitura)" : ""}`;
    } else {
      mcpStatus.textContent = "Desligado — ative para conectar Claude Desktop, Cursor ou VS Code às suas notas";
    }
  }

  updateMcpConfigSnippet();
  renderExternalMcpServers();
}

function initAiMcpSettings() {
  // Code language & VS Code / Vim keymap controls in Editor settings
  $("cfg-show-code-language")?.addEventListener("change", (e) => {
    patchConfig({ show_code_language: Boolean(e.target.checked) });
  });
  document.querySelectorAll("[data-nav-keymap]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.getAttribute("data-nav-keymap") === "vim";
      patchConfig({ vim_mode: mode });
      showToast(
        mode
          ? "Navegação alterada para modo Vim (Esc = Normal, i = Inserir)."
          : "Navegação alterada para modo VS Code (Ctrl+P, Ctrl+Shift+P, Ctrl+Tab)."
      );
    });
  });

  // Master AI ON/OFF toggle at top of IA e MCP
  $("cfg-ai-enabled")?.addEventListener("change", (e) => {
    const on = Boolean(e.target.checked);
    patchConfig({ ai_enabled: on });
    showToast(on ? "IA e serviço MCP ativados." : "IA e serviço MCP desligados.");
  });

  $("cfg-ai-provider")?.addEventListener("change", async (e) => {
    const prov = e.target.value || "openai";
    discoveredAiModels = [];
    const modelInp = $("cfg-ai-model");
    if (modelInp) modelInp.value = "";
    const baseInp = $("cfg-ai-base-url");
    if (baseInp) baseInp.placeholder = AI_PROVIDER_BASE_URLS[prov] || AI_PROVIDER_BASE_URLS.openai;
    await patchConfig({ ai_provider: prov, ai_model: "" });
    if (AI_LOCAL_PROVIDERS.has(prov) && prov !== "acp") {
      fetchAiModelsFromProvider(true);
    }
  });

  $("btn-fetch-ai-models")?.addEventListener("click", () => fetchAiModelsFromProvider(false));
  $("btn-detect-local-ai")?.addEventListener("click", () => detectLocalAndAcpProviders());
  $("ai-model-filter")?.addEventListener("input", () => renderDiscoveredAiModels());

  $("btn-toggle-ai-key")?.addEventListener("click", () => {
    const inp = $("cfg-ai-api-key");
    const btn = $("btn-toggle-ai-key");
    if (!inp || !btn) return;
    const show = inp.type === "password";
    inp.type = show ? "text" : "password";
    btn.textContent = show ? "Ocultar" : "Mostrar";
  });

  $("btn-clear-ai-key")?.addEventListener("click", () => {
    const inp = $("cfg-ai-api-key");
    if (inp) inp.value = "";
    patchConfig({ ai_api_key: "" });
    showToast("Chave de API removida.");
  });

  $("btn-save-ai-config")?.addEventListener("click", async () => {
    const patch = {
      ai_provider: $("cfg-ai-provider")?.value || "openai",
      ai_model: ($("cfg-ai-model")?.value || "").trim(),
      ai_base_url: ($("cfg-ai-base-url")?.value || "").trim(),
      ai_acp_command: ($("cfg-ai-acp-command")?.value || "").trim(),
      ai_acp_args: ($("cfg-ai-acp-args")?.value || "").trim(),
    };
    const keyVal = ($("cfg-ai-api-key")?.value || "").trim();
    if (keyVal) {
      patch.ai_api_key = keyVal;
      $("cfg-ai-api-key").value = "";
    }
    await patchConfig(patch);
    showToast("Configuração de IA salva.");
  });

  $("btn-test-ai-conn")?.addEventListener("click", async () => {
    const statusEl = $("ai-conn-status");
    const btn = $("btn-test-ai-conn");
    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = "Testando conexão com o provedor…";
    try {
      const keyVal = ($("cfg-ai-api-key")?.value || "").trim();
      const res = await invoke("test_ai_connection", {
        provider: $("cfg-ai-provider")?.value || state.config?.ai_provider || "openai",
        api_key: keyVal,
        base_url: ($("cfg-ai-base-url")?.value || "").trim(),
        model: ($("cfg-ai-model")?.value || "").trim(),
        acp_command: ($("cfg-ai-acp-command")?.value || "").trim(),
        acp_args: ($("cfg-ai-acp-args")?.value || "").trim(),
      });
      if (Array.isArray(res?.models) && res.models.length > 0) {
        discoveredAiModels = res.models;
        renderDiscoveredAiModels();
      }
      if (statusEl) statusEl.textContent = `Conectado (${res.provider}${res.model ? ` · ${res.model}` : ""})`;
      showToast("Conexão com a IA validada com sucesso!");
    } catch (err) {
      const msg = err.message || String(err);
      if (statusEl) statusEl.textContent = `Falha: ${msg}`;
      showToast(`Erro na conexão com IA: ${msg}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Local MCP Server controls
  $("cfg-mcp-enabled")?.addEventListener("change", (e) => {
    patchConfig({ mcp_enabled: Boolean(e.target.checked) });
  });
  $("cfg-mcp-port")?.addEventListener("change", (e) => {
    const p = Math.max(1024, Math.min(65535, Number(e.target.value) || 3847));
    e.target.value = String(p);
    patchConfig({ mcp_port: p });
  });
  $("cfg-mcp-read-only")?.addEventListener("change", (e) => {
    patchConfig({ mcp_read_only: Boolean(e.target.checked) });
  });
  $("cfg-mcp-auth-token")?.addEventListener("change", (e) => {
    patchConfig({ mcp_auth_token: (e.target.value || "").trim() });
  });
  $("btn-gen-mcp-token")?.addEventListener("click", () => {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    const tok = "folio_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const inp = $("cfg-mcp-auth-token");
    if (inp) inp.value = tok;
    patchConfig({ mcp_auth_token: tok });
    showToast("Novo token MCP gerado.");
  });
  $("btn-copy-mcp-snippet")?.addEventListener("click", async () => {
    const text = $("mcp-config-snippet")?.textContent || "";
    try {
      await navigator.clipboard.writeText(text);
      showToast("Configuração JSON do MCP copiada!");
    } catch {
      showToast("Não foi possível copiar o JSON.");
    }
  });

  // Add External MCP Server modal
  $("btn-add-mcp-server")?.addEventListener("click", () => {
    const body = document.createElement("div");
    body.className = "modal-form-stack";
    body.innerHTML = `
      <label class="modal-field"><span>Nome do servidor</span><input type="text" id="mcp-new-name" class="text-input" placeholder="Ex.: GitHub, Linear, Notion..."></label>
      <label class="modal-field"><span>Transporte</span>
        <select id="mcp-new-transport" class="select-input">
          <option value="http">HTTP (JSON-RPC / Streamable)</option>
          <option value="sse">SSE (Server-Sent Events)</option>
          <option value="stdio">Stdio (Comando local)</option>
        </select>
      </label>
      <label class="modal-field" id="mcp-field-url"><span>URL do endpoint</span><input type="url" id="mcp-new-url" class="text-input" placeholder="http://127.0.0.1:8080/mcp"></label>
      <label class="modal-field" id="mcp-field-cmd" hidden><span>Comando (Stdio)</span><input type="text" id="mcp-new-cmd" class="text-input" placeholder="npx -y @modelcontextprotocol/server-filesystem"></label>
      <label class="modal-field"><span>API Key / Bearer Token (opcional)</span><input type="password" id="mcp-new-key" class="text-input" placeholder="Opcional"></label>
    `;
    const trSel = body.querySelector("#mcp-new-transport");
    trSel?.addEventListener("change", () => {
      const isStdio = trSel.value === "stdio";
      body.querySelector("#mcp-field-url").hidden = isStdio;
      body.querySelector("#mcp-field-cmd").hidden = !isStdio;
    });

    openModal({
      title: "Adicionar servidor MCP",
      contentEl: body,
      confirmLabel: "Adicionar",
      onConfirm: () => {
        const name = (body.querySelector("#mcp-new-name")?.value || "").trim();
        const transport = trSel?.value || "http";
        const url = (body.querySelector("#mcp-new-url")?.value || "").trim();
        const rawCmd = (body.querySelector("#mcp-new-cmd")?.value || "").trim();
        const apiKey = (body.querySelector("#mcp-new-key")?.value || "").trim();
        if (!name) {
          showToast("Informe um nome para o servidor MCP.");
          return false;
        }
        if (transport !== "stdio" && !url) {
          showToast("Informe a URL do servidor MCP.");
          return false;
        }
        const [command = "", ...argParts] = rawCmd.split(/\s+/);
        const existing = Array.isArray(state.config?.mcp_servers) ? state.config.mcp_servers : [];
        const next = [
          ...existing,
          {
            id: `mcp_${Date.now().toString(36)}`,
            name,
            transport,
            url,
            command,
            args: argParts.join(" "),
            api_key: apiKey,
            enabled: true,
          },
        ];
        patchConfig({ mcp_servers: next });
        showToast(`Servidor MCP "${name}" adicionado.`);
      },
    });
  });
}

/* ============================================================================
   VS CODE / OBSIDIAN COMMAND PALETTE (Ctrl+P / Ctrl+Shift+P) & VIM MODE
   ============================================================================ */
let cmdPaletteOpen = false;
let cmdPaletteItems = [];
let cmdPaletteIndex = 0;

function fuzzyScore(text, query) {
  const t = normalizeSearchText(text);
  const q = normalizeSearchText(query);
  if (!q) return 1;
  if (t.includes(q)) return 100 - t.indexOf(q);
  let qi = 0;
  let score = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) {
      score += 5;
      qi++;
    }
  }
  return qi === q.length ? score : 0;
}

function getPaletteCommands() {
  const cmds = [
    { id: "new-note", title: "Nova nota", sub: "Criar nota em branco", icon: "plus", kbd: "Ctrl+N", run: () => createNoteAndFocus() },
    { id: "go-hub", title: "Ir para Início (Hub)", sub: "Voltar à tela inicial", icon: "home", kbd: "Ctrl+W", run: () => closeActiveNoteToHub() },
    { id: "next-note", title: "Próxima nota", sub: "Navegar para a próxima nota na lista", icon: "chevron-right", kbd: "Alt+↓", run: () => navigateAdjacentNote(1) },
    { id: "prev-note", title: "Nota anterior", sub: "Navegar para a nota anterior na lista", icon: "chevron-left", kbd: "Alt+↑", run: () => navigateAdjacentNote(-1) },
    { id: "nav-back", title: "Voltar no histórico", sub: "Nota ou tela anterior", icon: "chevron-left", kbd: "Alt+←", run: () => navigateHistory(-1) },
    { id: "nav-fwd", title: "Avançar no histórico", sub: "Próxima nota no histórico", icon: "chevron-right", kbd: "Alt+→", run: () => navigateHistory(1) },
    { id: "toggle-sidebar", title: "Alternar barra lateral", sub: "Mostrar ou ocultar lista de notas", icon: "panel-left-close", kbd: "Ctrl+\\", run: () => patchConfig({ sidebar_open: !state.config?.sidebar_open }) },
    { id: "toggle-outline", title: "Alternar painel de seções", sub: "Sumário e detalhes da nota", icon: "panel-right-open", kbd: "Ctrl+Shift+O", run: () => patchConfig({ show_outline_panel: !state.config?.show_outline_panel }) },
    { id: "open-settings", title: "Abrir Configurações", sub: "Preferências do Vinco", icon: "settings", kbd: "Ctrl+,", run: () => toggleSettings(true) },
    { id: "open-ai-settings", title: "Configurar IA e MCP", sub: "Abrir seção IA e MCP", icon: "sparkles", kbd: "", run: () => { toggleSettings(true); document.querySelector('[data-settings-cat="sec-ai-mcp"]')?.click(); } },
    { id: "toggle-vim", title: state.config?.vim_mode ? "Desativar modo Vim" : "Ativar modo Vim", sub: "Navegação e edição com comandos hjkl, gg, G, :w", icon: "terminal", kbd: "", run: () => patchConfig({ vim_mode: !state.config?.vim_mode }) },
    { id: "toggle-code-lang", title: state.config?.show_code_language !== false ? "Ocultar linguagem nos blocos de código" : "Mostrar linguagem nos blocos de código", sub: "Cabeçalho dos blocos de código", icon: "square-code", kbd: "", run: () => patchConfig({ show_code_language: state.config?.show_code_language === false }) },
    { id: "width-compact", title: "Largura da nota: Compactado", sub: "Altera apenas a largura desta nota para compacta", icon: "minimize-2", kbd: "", run: () => { if (canEditActiveNote()) updatePageStyle({ width: "narrow" }); } },
    { id: "width-default", title: "Largura da nota: Padrão", sub: "Altera apenas a largura desta nota para padrão", icon: "columns", kbd: "", run: () => { if (canEditActiveNote()) updatePageStyle({ width: "balanced" }); } },
    { id: "width-extended", title: "Largura da nota: Estendido", sub: "Altera apenas a largura desta nota para estendida", icon: "maximize-2", kbd: "", run: () => { if (canEditActiveNote()) updatePageStyle({ width: "full" }); } },
    { id: "toggle-theme", title: "Alternar tema Claro / Escuro", sub: "Trocar aparência imediatamente", icon: "moon", kbd: "", run: () => patchConfig({ theme: state.config?.resolved_dark ? "light" : "dark" }) },
    { id: "insert-table", title: "Inserir tabela na nota", sub: "Abrir seletor de tabela estilo planilha", icon: "table", kbd: "", run: () => { if (canEditActiveNote()) openInsertTableModal(); } },
    { id: "insert-code", title: "Inserir bloco de código", sub: "Bloco colorido com syntax highlighting", icon: "square-code", kbd: "", run: () => { if (canEditActiveNote()) applyFormat("codeblock"); } },
    { id: "find-note", title: "Localizar na nota atual", sub: "Buscar texto dentro da nota", icon: "search", kbd: "Ctrl+F", run: () => { if (canEditActiveNote()) openFindBar(); } },
    { id: "save-now", title: "Salvar nota agora", sub: "Gravar imediatamente em disco", icon: "check", kbd: "Ctrl+S", run: () => flushSave().then(() => showToast("Nota salva.")) },
  ];

  if (state.config?.ai_enabled && canEditActiveNote()) {
    const runAiAction = async (label, instruction) => {
      const content = (state.activeNote?.content || "").trim();
      if (!content) { showToast("Escreva algo na nota primeiro."); return; }
      showToast(`IA: ${label}…`);
      try {
        const res = await invoke("ai_run_prompt", {
          prompt: `${instruction}\n\n---\n${content}`,
        });
        if (res?.reply && state.activeNote) {
          state.activeNote.content = `${state.activeNote.content.trimEnd()}\n\n---\n### Resposta da IA (${label})\n\n${res.reply}\n`;
          els.editorBody.value = state.activeNote.content;
          renderRichEditorFromMarkdown(state.activeNote.content);
          renderMarkdownPreview(state.activeNote.content);
          scheduleSave();
          showToast(`IA: ${label} concluído!`);
        }
      } catch (err) {
        showToast(`IA: ${err.message || err}`);
      }
    };
    cmds.push(
      { id: "ai-summarize", title: "IA: Resumir nota atual", sub: "Gera resumo conciso em tópicos", icon: "sparkles", kbd: "", run: () => runAiAction("Resumo", "Resuma a nota abaixo em tópicos claros e objetivos:") },
      { id: "ai-improve", title: "IA: Melhorar escrita da nota", sub: "Revisa clareza, fluidez e gramática", icon: "sparkles", kbd: "", run: () => runAiAction("Revisão", "Reescreva e melhore a clareza e fluidez do texto abaixo preservando o sentido:") },
      { id: "ai-tasks", title: "IA: Extrair lista de tarefas", sub: "Cria checklist Markdown (- [ ]) a partir da nota", icon: "sparkles", kbd: "", run: () => runAiAction("Tarefas", "Extraia ações práticas do texto abaixo no formato de checklist Markdown (- [ ] tarefa):") }
    );
  }
  return cmds;
}

function navigateAdjacentNote(delta) {
  const visible = (state.notes || []).filter((n) => !n.trashed);
  if (!visible.length) return;
  const curIdx = state.activeNote ? visible.findIndex((n) => n.id === state.activeNote.id) : -1;
  const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + visible.length) % visible.length;
  selectNote(visible[nextIdx].id);
}

function closeCommandPalette() {
  cmdPaletteOpen = false;
  const bd = $("command-palette-backdrop");
  if (bd) bd.hidden = true;
}

function renderCommandPaletteList() {
  const inp = $("command-palette-input");
  const listEl = $("command-palette-list");
  if (!inp || !listEl) return;

  const raw = inp.value || "";
  const isCmdMode = raw.startsWith(">");
  const isHeadingMode = raw.startsWith("@");
  const q = (isCmdMode || isHeadingMode ? raw.slice(1) : raw).trim();

  let items = [];
  if (isCmdMode) {
    items = getPaletteCommands()
      .map((c) => ({ ...c, _score: fuzzyScore(`${c.title} ${c.sub}`, q) }))
      .filter((c) => c._score > 0)
      .sort((a, b) => b._score - a._score);
  } else if (isHeadingMode) {
    const headings = Array.from((state.activeNote?.content || "").matchAll(/^(#{1,3})\s+(.+)$/gm)).map((m, idx) => ({
      id: `h-${idx}`,
      title: m[2].trim(),
      sub: `Seção H${m[1].length}`,
      icon: "heading-1",
      kbd: "",
      run: () => {
        const target = els.richEditor?.querySelectorAll("h1, h2, h3")[idx];
        if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
      },
    }));
    items = headings
      .map((h) => ({ ...h, _score: fuzzyScore(h.title, q) }))
      .filter((h) => h._score > 0)
      .sort((a, b) => b._score - a._score);
  } else {
    const notes = (state.notes || [])
      .filter((n) => !n.trashed)
      .map((n) => ({
        id: n.id,
        title: n.title || "Sem título",
        sub: n.folder ? `Pasta: ${n.folder}` : "Notas",
        icon: n.pinned ? "pin" : "file-text",
        kbd: n.id === state.activeNote?.id ? "Aberta" : "",
        _score: fuzzyScore(`${n.title} ${n.folder || ""} ${n.excerpt || ""}`, q),
        run: () => selectNote(n.id),
      }))
      .filter((n) => n._score > 0)
      .sort((a, b) => b._score - a._score)
      .slice(0, 24);
    items = notes;
  }

  cmdPaletteItems = items;
  if (cmdPaletteIndex >= items.length) cmdPaletteIndex = 0;

  listEl.innerHTML = "";
  if (!items.length) {
    listEl.innerHTML = `<div class="cmd-palette-empty">${
      isHeadingMode ? "Nenhum cabeçalho encontrado na nota atual." : "Nenhum resultado encontrado."
    }</div>`;
    return;
  }

  items.forEach((item, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `cmd-palette-item${idx === cmdPaletteIndex ? " is-selected" : ""}`;
    btn.setAttribute("role", "option");
    btn.innerHTML =
      `<span class="cmd-palette-item-icon">${icon(item.icon || "file-text", 15)}</span>` +
      `<span class="cmd-palette-item-main">` +
      `<span class="cmd-palette-item-title">${escapeHtml(item.title)}</span>` +
      (item.sub ? `<span class="cmd-palette-item-sub">${escapeHtml(item.sub)}</span>` : "") +
      `</span>` +
      (item.kbd ? `<kbd class="cmd-palette-item-kbd">${escapeHtml(item.kbd)}</kbd>` : "");
    btn.addEventListener("mouseenter", () => {
      cmdPaletteIndex = idx;
      listEl.querySelectorAll(".cmd-palette-item").forEach((el, i) => el.classList.toggle("is-selected", i === idx));
    });
    btn.addEventListener("click", () => {
      closeCommandPalette();
      item.run();
    });
    listEl.appendChild(btn);
  });
}

function openCommandPalette(initialPrefix = "") {
  const bd = $("command-palette-backdrop");
  const inp = $("command-palette-input");
  if (!bd || !inp) return;
  cmdPaletteOpen = true;
  cmdPaletteIndex = 0;
  bd.hidden = false;
  inp.value = initialPrefix;
  renderCommandPaletteList();
  inp.focus();
  inp.setSelectionRange(inp.value.length, inp.value.length);
}

// Vim Mode State
let vimModeState = "normal"; // "normal" | "insert"
let vimKeyBuffer = "";
let vimYankedLine = "";
let vimBufferTimer = null;

function syncVimStatusUI() {
  const pill = $("vim-status-pill");
  const badge = $("vim-mode-badge");
  const buf = $("vim-cmd-buffer");
  if (!pill || !badge) return;
  const active = Boolean(state.config?.vim_mode);
  pill.hidden = !active;
  if (!active) return;
  badge.textContent = vimModeState === "insert" ? "INSERT" : "NORMAL";
  badge.setAttribute("data-mode", vimModeState);
  if (buf) buf.textContent = vimKeyBuffer;
}

function setVimMode(mode) {
  vimModeState = mode;
  vimKeyBuffer = "";
  syncVimStatusUI();
}

function initCommandPaletteAndVim() {
  const bd = $("command-palette-backdrop");
  const inp = $("command-palette-input");

  bd?.addEventListener("mousedown", (e) => {
    if (e.target === bd) closeCommandPalette();
  });

  inp?.addEventListener("input", () => {
    cmdPaletteIndex = 0;
    renderCommandPaletteList();
  });

  inp?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeCommandPalette();
      return;
    }
    if (e.key === "ArrowDown" || (e.ctrlKey && (e.key === "n" || e.key === "j"))) {
      e.preventDefault();
      if (cmdPaletteItems.length) {
        cmdPaletteIndex = (cmdPaletteIndex + 1) % cmdPaletteItems.length;
        renderCommandPaletteList();
        $("command-palette-list")?.querySelector(".cmd-palette-item.is-selected")?.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    if (e.key === "ArrowUp" || (e.ctrlKey && (e.key === "p" || e.key === "k"))) {
      e.preventDefault();
      if (cmdPaletteItems.length) {
        cmdPaletteIndex = (cmdPaletteIndex - 1 + cmdPaletteItems.length) % cmdPaletteItems.length;
        renderCommandPaletteList();
        $("command-palette-list")?.querySelector(".cmd-palette-item.is-selected")?.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const chosen = cmdPaletteItems[cmdPaletteIndex];
      if (chosen) {
        closeCommandPalette();
        chosen.run();
      }
    }
  });

  // Global VS Code / Obsidian + Vim Navigation Shortcuts
  document.addEventListener(
    "keydown",
    (e) => {
      if (cmdPaletteOpen) return;
      if (!els.modalBackdrop.hidden) return;

      const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
      const key = e.key.toLowerCase();

      // Ctrl+Shift+P or F1 -> Command Palette (VS Code)
      if ((ctrl && e.shiftKey && key === "p") || e.key === "F1") {
        e.preventDefault();
        e.stopPropagation();
        openCommandPalette(">");
        return;
      }
      // Ctrl+P or Ctrl+O -> Quick Switcher (VS Code / Obsidian)
      if (ctrl && !e.shiftKey && (key === "p" || key === "o")) {
        e.preventDefault();
        e.stopPropagation();
        openCommandPalette("");
        return;
      }
      // Ctrl+Tab / Ctrl+Shift+Tab or Ctrl+PageDown / Ctrl+PageUp -> Cycle tabs/notes like VS Code
      if (ctrl && (e.key === "Tab" || e.key === "PageDown" || e.key === "PageUp")) {
        const delta = e.key === "PageUp" || (e.key === "Tab" && e.shiftKey) ? -1 : 1;
        if (state.config?.nav_layout === "tabs" && state.openTabIds.length > 1) {
          e.preventDefault();
          e.stopPropagation();
          const curIdx = state.activeNote ? state.openTabIds.indexOf(state.activeNote.id) : -1;
          const nextIdx = curIdx < 0 ? 0 : (curIdx + delta + state.openTabIds.length) % state.openTabIds.length;
          selectNote(state.openTabIds[nextIdx]);
          return;
        }
      }
      // Ctrl+Shift+T -> Reopen last closed tab (VS Code / browser behavior)
      if (ctrl && e.shiftKey && key === "t" && state.config?.nav_layout === "tabs" && closedTabHistoryStack.length > 0) {
        const reopenId = closedTabHistoryStack.shift();
        if (reopenId && state.notes.some((n) => n.id === reopenId && !n.trashed)) {
          e.preventDefault();
          e.stopPropagation();
          ensureNoteInTabs(reopenId);
          selectNote(reopenId);
          showToast("Aba reaberta.");
          return;
        }
      }
      // Alt+ArrowDown / Alt+ArrowUp -> Next / Previous Note
      if (e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        navigateAdjacentNote(e.key === "ArrowDown" ? 1 : -1);
        return;
      }

      // Vim Mode handling
      if (!state.config?.vim_mode) return;
      if (state.view === "settings") return;

      const activeEl = document.activeElement;
      const isTextInput =
        activeEl?.tagName === "INPUT" ||
        activeEl?.tagName === "SELECT" ||
        (activeEl?.tagName === "TEXTAREA" && activeEl !== els.editorBody);
      if (isTextInput) return;

      const inEditor = activeEl === els.richEditor || els.richEditor?.contains(activeEl) || activeEl === els.editorBody;

      if (e.key === "Escape" && vimModeState === "insert") {
        e.preventDefault();
        e.stopPropagation();
        setVimMode("normal");
        return;
      }

      if (vimModeState === "insert") return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      // Vim NORMAL mode commands
      if (e.key === "i") {
        e.preventDefault();
        setVimMode("insert");
        return;
      }
      if (e.key === "a") {
        e.preventDefault();
        window.getSelection()?.modify?.("move", "forward", "character");
        setVimMode("insert");
        return;
      }
      if (e.key === "o" || e.key === "O") {
        if (inEditor) {
          e.preventDefault();
          if (activeEl === els.richEditor || els.richEditor?.contains(activeEl)) {
            window.getSelection()?.modify?.("move", e.key === "o" ? "forward" : "backward", "lineboundary");
            document.execCommand("insertParagraph");
          }
          setVimMode("insert");
        }
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        if (canEditActiveNote()) openFindBar();
        return;
      }
      if (e.key === ":") {
        e.preventDefault();
        openCommandPalette(">");
        return;
      }

      // Multi-key sequences: gg, dd, yy, gt, gT
      const seq = vimKeyBuffer + e.key;
      clearTimeout(vimBufferTimer);
      if (["g", "d", "y"].includes(seq)) {
        e.preventDefault();
        vimKeyBuffer = seq;
        syncVimStatusUI();
        vimBufferTimer = setTimeout(() => { vimKeyBuffer = ""; syncVimStatusUI(); }, 900);
        return;
      }
      vimKeyBuffer = "";
      syncVimStatusUI();

      if (seq === "gg") {
        e.preventDefault();
        const scroller = els.editorScroll || els.richEditor;
        scroller?.scrollTo({ top: 0, behavior: "smooth" });
        if (els.richEditor && inEditor) placeCaretAtStart(els.richEditor);
        return;
      }
      if (e.key === "G") {
        e.preventDefault();
        const scroller = els.editorScroll || els.richEditor;
        if (scroller) scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
        if (els.richEditor && inEditor) placeCaretAtEnd(els.richEditor);
        return;
      }
      if (seq === "gt") { e.preventDefault(); navigateAdjacentNote(1); return; }
      if (seq === "gT") { e.preventDefault(); navigateAdjacentNote(-1); return; }

      // Note list navigation when not inside editor
      if (!inEditor) {
        if (e.key === "j") { e.preventDefault(); navigateAdjacentNote(1); return; }
        if (e.key === "k") { e.preventDefault(); navigateAdjacentNote(-1); return; }
        return;
      }

      // Editor NORMAL mode motions & edits
      const sel = window.getSelection();
      if (seq === "dd") {
        e.preventDefault();
        const blk = sel?.anchorNode ? (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest("p, h1, h2, h3, li, blockquote") : null;
        if (blk && els.richEditor?.contains(blk)) {
          vimYankedLine = blk.textContent || "";
          blk.remove();
          syncRichEditorToNote();
        }
        return;
      }
      if (seq === "yy") {
        e.preventDefault();
        const blk = sel?.anchorNode ? (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest("p, h1, h2, h3, li, blockquote") : null;
        if (blk) {
          vimYankedLine = blk.textContent || "";
          showToast("Linha copiada (yy).");
        }
        return;
      }
      if (e.key === "p" && vimYankedLine) {
        e.preventDefault();
        document.execCommand("insertHTML", false, `<p>${escapeHtml(vimYankedLine)}</p>`);
        syncRichEditorToNote();
        return;
      }
      if (e.key === "u") { e.preventDefault(); applyHistoryStep(-1); return; }
      if (e.key === "x") { e.preventDefault(); document.execCommand("forwardDelete"); syncRichEditorToNote(); return; }

      const motions = {
        h: ["backward", "character"],
        l: ["forward", "character"],
        j: ["forward", "line"],
        k: ["backward", "line"],
        w: ["forward", "word"],
        b: ["backward", "word"],
        0: ["backward", "lineboundary"],
        $: ["forward", "lineboundary"],
      };
      if (motions[e.key] && sel?.modify) {
        e.preventDefault();
        sel.modify("move", motions[e.key][0], motions[e.key][1]);
      }
    },
    true
  );
}

/* ============================================================================
   SIDEBAR NOTE KEYBOARD ACTIONS (Delete, Ctrl+C, Ctrl+X, Ctrl+V on whole notes)
   ============================================================================ */
let sidebarFocusedNoteId = null;
let folioSidebarNoteClipboard = null; // { ids: string[], mode: "copy" | "cut" }

function initSidebarNoteClipboardAndDelete() {
  document.addEventListener("mousedown", (e) => {
    const noteCard = e.target.closest?.(".note-card[data-note-id]");
    if (noteCard && els.notesList?.contains(noteCard)) {
      sidebarFocusedNoteId = noteCard.dataset.noteId || null;
      return;
    }
    const inEditorArea = e.target.closest?.("#rich-editor, #editor-body, #note-title, #live-editor, .settings-surface");
    if (inEditorArea) {
      sidebarFocusedNoteId = null;
    }
  });

  document.addEventListener("keydown", async (e) => {
    if (state.view === "settings") return;
    if (!els.modalBackdrop.hidden) return;
    if (cmdPaletteOpen) return;

    const ae = document.activeElement;
    const isTypingInField =
      ae &&
      (ae.tagName === "INPUT" ||
        ae.tagName === "TEXTAREA" ||
        ae.tagName === "SELECT" ||
        ae.isContentEditable ||
        ae.closest?.("#rich-editor, #live-editor"));
    if (isTypingInField) return;

    const targetIds =
      state.selectedIds.size > 0
        ? Array.from(state.selectedIds)
        : sidebarFocusedNoteId
          ? [sidebarFocusedNoteId]
          : [];

    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    const key = e.key.toLowerCase();

    // Selected Top Tabs: Delete / Backspace / Ctrl+W closes all selected tabs (VS Code style)
    if (
      state.selectedTabIds.size > 0 &&
      (e.key === "Delete" || e.key === "Backspace" || (ctrl && !e.shiftKey && key === "w"))
    ) {
      e.preventDefault();
      const toClose = Array.from(state.selectedTabIds);
      state.selectedTabIds.clear();
      for (const tid of toClose) {
        await closeTabById(tid);
      }
      showToast(toClose.length > 1 ? `${toClose.length} abas fechadas.` : "Aba fechada.");
      return;
    }

    // Delete / Backspace -> Trash or Permanently Delete selected/clicked note(s)
    if ((e.key === "Delete" || e.key === "Backspace") && targetIds.length > 0) {
      e.preventDefault();
      if (state.collection === "trash") {
        await runBatchAction("delete", { idsOverride: targetIds });
        sidebarFocusedNoteId = null;
      } else if (targetIds.length > 1 || state.selectMode) {
        const count = targetIds.length;
        openModal({
          title: `Mover ${count} ${count === 1 ? "nota" : "notas"} para a lixeira?`,
          bodyHtml: `<p>As ${count} notas selecionadas serão movidas para a lixeira.</p>`,
          confirmLabel: "Mover para a lixeira",
          confirmClass: "btn-danger",
          onConfirm: async () => {
            await runBatchAction("trash", { idsOverride: targetIds });
            sidebarFocusedNoteId = null;
          },
        });
      } else {
        await trashNoteById(targetIds[0]);
        sidebarFocusedNoteId = null;
      }
      return;
    }

    // Ctrl+C / Ctrl+X -> Copy or Cut whole note(s)
    if (ctrl && (key === "c" || key === "x") && targetIds.length > 0) {
      e.preventDefault();
      folioSidebarNoteClipboard = { ids: targetIds, mode: key === "x" ? "cut" : "copy" };
      document.querySelectorAll(".note-card.is-cut-pending").forEach((c) => c.classList.remove("is-cut-pending"));
      if (key === "x") {
        targetIds.forEach((id) => {
          els.notesList?.querySelector(`.note-card[data-note-id="${CSS.escape(id)}"]`)?.classList.add("is-cut-pending");
        });
        showToast(targetIds.length > 1 ? `${targetIds.length} notas recortadas.` : "Nota recortada (Ctrl+V para mover).");
      } else {
        if (targetIds.length === 1) {
          try {
            const res = await invoke("get_note", { id: targetIds[0] });
            if (res?.note && !res.note.locked) {
              navigator.clipboard?.writeText(res.note.content || "").catch(() => {});
            }
          } catch {}
        }
        showToast(targetIds.length > 1 ? `${targetIds.length} notas copiadas.` : "Nota copiada (Ctrl+V para duplicar).");
      }
      return;
    }

    // Ctrl+V -> Paste (duplicate or move) copied/cut note(s) into active folder
    if (ctrl && key === "v" && folioSidebarNoteClipboard?.ids?.length) {
      e.preventDefault();
      const { ids, mode } = folioSidebarNoteClipboard;
      const destFolder =
        state.activeFolder ||
        (sidebarFocusedNoteId ? state.notes.find((n) => n.id === sidebarFocusedNoteId)?.folder || "" : "");

      if (mode === "copy") {
        for (const id of ids) {
          const created = await duplicateNoteById(id);
          if (created?.id && destFolder && (created.folder || "") !== destFolder) {
            await moveNoteToFolderDirect(created.id, destFolder);
          }
        }
        showToast(ids.length > 1 ? `${ids.length} notas coladas.` : "Nota colada.");
      } else {
        for (const id of ids) {
          await moveNoteToFolderDirect(id, destFolder);
        }
        document.querySelectorAll(".note-card.is-cut-pending").forEach((c) => c.classList.remove("is-cut-pending"));
        folioSidebarNoteClipboard = null;
        showToast(ids.length > 1 ? `${ids.length} notas movidas.` : "Nota movida.");
      }
    }
  });
}

/* ============================================================================
   WINDOWS-STYLE MARQUEE BOX SELECTION IN NOTES LIST
   ============================================================================ */
function initSidebarMarqueeSelection() {
  let marquee = null; // { startX, startY, boxEl, active, additive, initialIds, container }
  let suppressClickAfterMarquee = false;

  document.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    if (state.view === "settings" || !els.modalBackdrop.hidden) return;
    if (!els.notesList) return;

    const sidebar = els.notesList.closest(".sidebar-stack, .sidebar-card") || els.notesList;
    if (!sidebar.contains(e.target)) return;
    if (
      e.target.closest(
        ".note-card, .folder-row, .tree-folder-row, .sidebar-resizer, button, input, select, textarea, a, .batch-bar, .sidebar-search-row"
      )
    ) {
      return;
    }

    marquee = {
      startX: e.clientX,
      startY: e.clientY,
      boxEl: null,
      active: false,
      additive: Boolean(e.ctrlKey || e.metaKey),
      initialIds: new Set(state.selectedIds),
      container: els.notesList,
    };
  });

  document.addEventListener("mousemove", (e) => {
    if (!marquee) return;
    const dx = e.clientX - marquee.startX;
    const dy = e.clientY - marquee.startY;
    if (!marquee.active && Math.hypot(dx, dy) < 5) return;

    if (!marquee.active) {
      marquee.active = true;
      window.getSelection()?.removeAllRanges();
      const box = document.createElement("div");
      box.className = "folio-marquee-box";
      document.body.appendChild(box);
      marquee.boxEl = box;
    }

    const left = Math.min(marquee.startX, e.clientX);
    const top = Math.min(marquee.startY, e.clientY);
    const width = Math.abs(e.clientX - marquee.startX);
    const height = Math.abs(e.clientY - marquee.startY);
    const right = left + width;
    const bottom = top + height;

    marquee.boxEl.style.left = `${Math.round(left)}px`;
    marquee.boxEl.style.top = `${Math.round(top)}px`;
    marquee.boxEl.style.width = `${Math.round(width)}px`;
    marquee.boxEl.style.height = `${Math.round(height)}px`;

    // Auto-scroll notes list when dragging near its top/bottom edge
    const listRect = marquee.container.getBoundingClientRect();
    if (e.clientY < listRect.top + 24) marquee.container.scrollTop -= 12;
    else if (e.clientY > listRect.bottom - 24) marquee.container.scrollTop += 12;

    const nextIds = marquee.additive ? new Set(marquee.initialIds) : new Set();
    marquee.container.querySelectorAll(".note-card[data-note-id]").forEach((card) => {
      const r = card.getBoundingClientRect();
      const hit = !(r.right < left || r.left > right || r.bottom < top || r.top > bottom);
      const id = card.dataset.noteId;
      if (hit && id) nextIds.add(id);
      card.classList.toggle("is-marquee-hit", nextIds.has(id));
    });

    state.selectedIds = nextIds;
    renderBatchBar();
  });

  document.addEventListener("mouseup", () => {
    if (!marquee) return;
    const wasActive = marquee.active;
    const container = marquee.container;
    const savedScrollTop = container ? container.scrollTop : 0;
    marquee.boxEl?.remove();
    container
      ?.querySelectorAll(".note-card.is-marquee-hit")
      .forEach((c) => c.classList.remove("is-marquee-hit"));
    marquee = null;

    if (wasActive) {
      suppressClickAfterMarquee = true;
      setTimeout(() => { suppressClickAfterMarquee = false; }, 60);
      state.selectMode = state.selectedIds.size > 0;
      renderBatchBar();
      renderNotesList();
      if (container) {
        container.scrollTop = savedScrollTop;
        requestAnimationFrame(() => { container.scrollTop = savedScrollTop; });
      }
    }
  });

  document.addEventListener(
    "click",
    (e) => {
      if (suppressClickAfterMarquee) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );
}

/* ============================================================================
   COLLAPSIBLE SIDEBAR TOP SEARCH BUTTON
   ============================================================================ */
function openSidebarSearch() {
  if (state.config && !state.config.sidebar_open) {
    patchConfig({ sidebar_open: true });
  }
  const slot = $("sidebar-top-slot");
  const wrap = $("sidebar-search-wrap");
  const btn = $("btn-sidebar-search");
  if (slot) slot.classList.add("has-search-open");
  if (wrap) wrap.hidden = false;
  if (btn) {
    btn.classList.add("is-active");
    btn.setAttribute("aria-pressed", "true");
  }
  if (els.searchInput) {
    els.searchInput.focus();
    els.searchInput.select();
  }
}

function closeSidebarSearch(clearQuery = false) {
  const slot = $("sidebar-top-slot");
  const wrap = $("sidebar-search-wrap");
  const btn = $("btn-sidebar-search");
  if (clearQuery && els.searchInput && els.searchInput.value) {
    els.searchInput.value = "";
    state.search = "";
    if (els.btnClearSearch) els.btnClearSearch.hidden = true;
    renderNotesList();
  }
  if (wrap && !(els.searchInput?.value || "").trim()) {
    wrap.hidden = true;
    if (slot) slot.classList.remove("has-search-open");
    if (btn) {
      btn.classList.remove("is-active");
      btn.setAttribute("aria-pressed", "false");
    }
  }
}

function initSidebarSearchToggle() {
  const btn = $("btn-sidebar-search");
  const wrap = $("sidebar-search-wrap");
  if (!btn || !wrap) return;

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (wrap.hidden) {
      openSidebarSearch();
    } else {
      closeSidebarSearch(true);
    }
  });

  els.searchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeSidebarSearch(true);
      els.searchInput.blur();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !wrap.hidden && els.modalBackdrop.hidden) {
      e.preventDefault();
      closeSidebarSearch(true);
      els.searchInput?.blur();
    }
  });

  els.searchInput?.addEventListener("blur", () => {
    setTimeout(() => {
      if (document.activeElement !== els.searchInput && !(els.searchInput?.value || "").trim()) {
        closeSidebarSearch(false);
      }
    }, 120);
  });
}

bindWindowsSpellcheckerUI();
initAiMcpSettings();
initCommandPaletteAndVim();
initSidebarNoteClipboardAndDelete();
initSidebarMarqueeSelection();
initSidebarSearchToggle();
bootstrap();
