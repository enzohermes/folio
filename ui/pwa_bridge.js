// ============================================================================
// Vinco Mobile / iPhone PWA Local-First + Cloud Delta Sync Bridge
// Activated automatically only when running in a web browser / iOS Home Screen
// (when native Windows WebView2 `window.ipc` is not present).
// Byte-for-byte compatible with `src/crypto.rs`, `src/storage.rs` & `src/sync.rs`.
// ============================================================================

const LS_CONFIG = "folio_pwa_config_v1";
const LS_NOTES = "folio_pwa_notes_v1";
const LS_FOLDERS = "folio_pwa_folders_v1";
const LS_SYNC = "folio_pwa_sync_v1";
const CALENDAR_FOLDER = "Calendário";
const CALENDAR_BACKUP_PREFIX = "calbak_";

function normalizeCalendarDate(raw) {
  const s = String(raw || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [, y, m, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const yi = Number(y), mi = Number(m), di = Number(d);
  if (yi < 1900 || yi > 2999 || mi < 1 || mi > 12 || di < 1 || di > 31) return null;
  return s;
}

function syncCalendarBackupInList(raw, note) {
  if (!note || note.calendar_backup_of) return;
  const backupId = `${CALENDAR_BACKUP_PREFIX}${note.id}`;
  const idx = raw.findIndex((x) => x.id === backupId);

  if (!note.calendar_date) {
    if (idx >= 0) raw.splice(idx, 1);
    return;
  }
  if (note.trashed) {
    // A deleted note leaves the calendar too; restoring it recreates the copy
    if (idx >= 0) raw.splice(idx, 1);
    return;
  }
  if ((note.folder || "") === CALENDAR_FOLDER) {
    if (idx >= 0) raw.splice(idx, 1);
    return;
  }
  const backupObj = {
    id: backupId,
    title: note.title,
    folder: CALENDAR_FOLDER,
    color: note.color || "",
    icon: note.icon || "",
    created_at: note.created_at,
    updated_at: note.updated_at,
    pinned: false,
    favorite: false,
    locked: Boolean(note.locked),
    trashed: false,
    trashed_at: null,
    raw_body: note.raw_body || "",
    calendar_date: note.calendar_date,
    calendar_backup_of: note.id,
  };
  if (idx >= 0) raw[idx] = backupObj;
  else raw.push(backupObj);
}

/** Removes notes with their calendar copies and the settings that pointed at them. */
function deleteNotesForGood(ids) {
  const gone = new Set(ids.flatMap((id) => [id, `${CALENDAR_BACKUP_PREFIX}${id}`]));
  const all = loadRawNotes();
  const manifest = loadSyncManifest();
  const now = new Date().toISOString();
  all.filter((n) => gone.has(n.id)).forEach((n) => (manifest.tombstones[n.id] = now));
  saveRawNotes(all.filter((n) => !gone.has(n.id)));
  saveSyncManifest(manifest);
  const cfg = loadConfig();
  if (gone.has(cfg.general_note_id)) cfg.general_note_id = null;
  cfg.quick_links = (cfg.quick_links || []).filter((l) => !(l.kind === "note" && gone.has(l.target)));
  cfg.custom_hotkeys = (cfg.custom_hotkeys || []).filter((r) => !(r.action === "note" && gone.has(r.target)));
  saveConfig(cfg);
  return loadConfig();
}

const PBKDF2_ITERATIONS = 210000;
const VERIFIER_MAGIC = "folio-vault-v1";

let sessionVaultKey = null;
let autoSyncTimer = null;

function b64Encode(bytes) {
  let bin = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin);
}

function b64Decode(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(password, saltBytes) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function encryptText(password, plaintext) {
  if (!password) throw new Error("A senha do cofre não pode estar vazia.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    key,
    new TextEncoder().encode(plaintext)
  );
  return `v1:${b64Encode(salt)}:${b64Encode(nonce)}:${b64Encode(ct)}`;
}

async function decryptText(password, payload) {
  const parts = String(payload || "").trim().split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Formato de nota criptografada inválido.");
  }
  const salt = b64Decode(parts[1]);
  const nonce = b64Decode(parts[2]);
  const ct = b64Decode(parts[3]);
  const key = await deriveAesKey(password, salt);
  try {
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, ct);
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error("Senha incorreta. Tente novamente.");
  }
}

async function verifyPassword(password, verifier) {
  try {
    const plain = await decryptText(password, verifier);
    return plain === VERIFIER_MAGIC;
  } catch {
    return false;
  }
}

function loadConfig() {
  const sysDark = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? true;
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(LS_CONFIG) || "{}");
  } catch {}
  const cfg = {
    hotkey: "Ctrl+Alt+N",
    new_note_hotkey: "Alt+Shift+N",
    theme: "system",
    active_theme_id: "neutral",
    custom_themes: [],
    theme_overrides_light: null,
    theme_overrides_dark: null,
    storage_dir: "Armazenamento local do dispositivo (PWA)",
    editor_font: "sans",
    font_size: 16,
    ui_scale: 14,
    line_height: 1.7,
    line_width_ch: 98,
    editor_width_mode: "wide",
    default_editor_mode: "rich",
    note_list_style: "cards",
    pinned_layout: "grid",
    sidebar_width: 256,
    show_sidebar_excerpts: true,
    open_homepage_on_new: false,
    summon_behavior: "hub",
    quick_links: [],
    custom_hotkeys: [],
    show_outline_panel: false,
    autosave_ms: 300,
    create_note_on_hotkey: false,
    hide_on_escape: false,
    hide_on_blur: false,
    always_on_top: false,
    minimize_to_tray_on_close: false,
    start_minimized: false,
    launch_at_startup: false,
    reduce_motion: false,
    show_format_bar: true,
    toolbar_layout: "figma",
    toolbar_docked: false,
    nav_layout: "sidebar",
    sidebar_open: true,
    general_note_id: null,
    show_calendar_sidebar: true,
    calendar_save_folder: CALENDAR_FOLDER,
    hidden_sidebar_icons: [],
    system_texture: "none",
    system_texture_intensity: 28,
    system_transparency: 50,
    default_paper_color: "",
    default_paper_texture: "none",
    default_backdrop_color: "",
    default_backdrop_texture: "none",
    auto_lock_on_hide: true,
    show_code_language: true,
    vim_mode: false,
    ai_enabled: false,
    ai_provider: "openai",
    ai_has_api_key: false,
    ai_api_key_masked: "",
    ai_base_url: "",
    ai_model: "",
    ai_acp_command: "",
    ai_acp_args: "",
    mcp_enabled: false,
    mcp_port: 3847,
    mcp_read_only: false,
    mcp_auth_token: "",
    mcp_servers: [],
    mcp_running: false,
    mcp_error: null,
    vault_verifier: null,
    sync_url: "",
    sync_anon_key: "",
    sync_email: null,
    sync_display_name: null,
    sync_user_id: null,
    sync_access_token: null,
    sync_refresh_token: null,
    sync_auto: true,
    sync_excluded_folders: [],
    last_sync_at: null,
    ...stored,
  };
  cfg.resolved_dark =
    cfg.theme === "dark" ? true : cfg.theme === "light" ? false : sysDark;
  cfg.has_vault_password = Boolean(cfg.vault_verifier);
  cfg.sync_logged_in = Boolean(
    cfg.sync_url && cfg.sync_anon_key && cfg.sync_access_token && cfg.sync_user_id
  );
  cfg.hotkey_active = true;
  cfg.new_note_hotkey_active = true;
  return cfg;
}

function saveConfig(cfg) {
  localStorage.setItem(LS_CONFIG, JSON.stringify(cfg));
}

function loadRawNotes() {
  try {
    const arr = JSON.parse(localStorage.getItem(LS_NOTES) || "null");
    if (Array.isArray(arr)) return arr;
  } catch {}
  const now = new Date().toISOString();
  const welcome = [
    {
      id: genId(),
      title: "Bem-vindo ao Vinco Mobile",
      folder: "",
      created_at: now,
      updated_at: now,
      pinned: true,
      favorite: false,
      locked: false,
      trashed: false,
      trashed_at: null,
      raw_body:
        "Use o Vinco no iPhone ou no computador.\n\n- **Sem conta**: suas notas ficam salvas localmente neste aparelho com zero uso de rede.\n- **Com conta**: entre na sua conta em **Configurações › Conta** para sincronizar notas e cofre AES-256-GCM entre seus PCs e o iPhone.",
    },
  ];
  saveRawNotes(welcome);
  return welcome;
}

function saveRawNotes(notes) {
  localStorage.setItem(LS_NOTES, JSON.stringify(notes));
}

function loadSyncManifest() {
  try {
    return (
      JSON.parse(localStorage.getItem(LS_SYNC) || "null") || {
        last_cursor: null,
        synced_versions: {},
        tombstones: {},
      }
    );
  } catch {
    return { last_cursor: null, synced_versions: {}, tombstones: {} };
  }
}

function saveSyncManifest(m) {
  localStorage.setItem(LS_SYNC, JSON.stringify(m));
}

function genId() {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${d}_${rand}`;
}

const TABLE_MARK = "▦ Tabela";
const isTableRow = (line) => /^\s*\|.*\|\s*$/.test(line || "");
const isTableDivider = (line) => isTableRow(line) && line.includes("---") && /^[|\-:\s]+$/.test(line.trim());

// Each Markdown table becomes one line naming its columns, for titles and excerpts
function collapseTables(text) {
  const lines = String(text || "").split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!isTableRow(lines[i]) || !isTableDivider(lines[i + 1])) {
      out.push(lines[i]);
      continue;
    }
    const names = lines[i].trim().slice(1, -1).split("|").map((c) => stripInlineTags(c).trim()).filter(Boolean);
    out.push(names.length ? `${TABLE_MARK} · ${names.join(", ")}` : TABLE_MARK);
    while (isTableRow(lines[i + 1])) i++;
  }
  return out;
}

function deriveTitle(content) {
  for (const line of collapseTables(content)) {
    if (/^\s*<!--[\s\S]*-->\s*$/.test(line)) continue; // table / ink metadata
    if (line.startsWith(TABLE_MARK)) return "Tabela";
    const t = line.trim().replace(/^[#\-*]+\s*/, "").trim();
    if (t) return t.slice(0, 80);
  }
  return "Nota sem título";
}

function stripFolioInk(content) {
  const s = String(content || "");
  const idx = s.lastIndexOf("<!-- folio-ink:v1:");
  if (idx >= 0) {
    return {
      text: s.slice(0, idx).trimEnd(),
      hasInk: s.slice(idx).includes('"pts":'),
    };
  }
  return { text: s, hasInk: false };
}

function stripInlineTags(s) {
  return String(s || "").replace(/<\/?(?:span|mark)[^>]*>/gi, "");
}

function countWords(text) {
  const t = stripInlineTags(stripFolioInk(text).text).trim();
  return t ? t.split(/\s+/).length : 0;
}

function buildExcerpt(content, title) {
  const { text: cleanBody, hasInk } = stripFolioInk(content);
  const collected = [];
  const tNorm = String(title || "").trim().toLowerCase();
  for (const line of collapseTables(cleanBody)) {
    if (/^\s*<!--[\s\S]*-->\s*$/.test(line)) continue; // table / ink metadata
    const clean = stripInlineTags(line)
      .trim()
      .replace(/^(\-\s*\[[ xX]\]|[#\-*>])+/, "")
      .trim();
    if (!clean) continue;
    if (collected.length === 0 && clean.toLowerCase() === tNorm) continue;
    collected.push(clean);
    if (collected.length >= 2) break;
  }
  return collected.length
    ? collected.join(" ").slice(0, 120)
    : hasInk
      ? "Desenho na nota"
      : "Sem texto adicional";
}

function toMeta(n) {
  const locked = Boolean(n.locked);
  const cleanBody = locked ? "" : stripFolioInk(n.raw_body).text;
  // Titles saved before tables had a marker hold the raw header row
  const storedTitle = isTableRow(n.title) && !locked ? deriveTitle(n.raw_body) : n.title;
  return {
    id: n.id,
    title: (storedTitle || "").trim() || "Nota sem título",
    folder: n.folder || "",
    color: n.color || "",
    icon: n.icon || "",
    excerpt: locked ? "Conteúdo criptografado localmente" : buildExcerpt(n.raw_body, n.title),
    created_at: n.created_at,
    updated_at: n.updated_at,
    pinned: Boolean(n.pinned),
    favorite: Boolean(n.favorite),
    locked,
    trashed: Boolean(n.trashed),
    trashed_at: n.trashed_at || null,
    word_count: locked ? 0 : countWords(cleanBody),
    char_count: locked ? 0 : cleanBody.length,
    file_name: `${n.id}.md`,
    calendar_date: n.calendar_date || null,
    calendar_backup_of: n.calendar_backup_of || null,
  };
}

function listMetaAndStats() {
  const raw = loadRawNotes();
  raw.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return String(b.updated_at).localeCompare(String(a.updated_at));
  });
  const notes = raw.map(toMeta);
  const folderSet = new Set();
  try {
    (JSON.parse(localStorage.getItem(LS_FOLDERS) || "[]") || []).forEach((f) => {
      if (f) folderSet.add(f);
    });
  } catch {}
  let total_notes = 0,
    pinned_notes = 0,
    favorite_notes = 0,
    locked_notes = 0,
    trashed_notes = 0,
    total_bytes = 0;

  for (const n of raw) {
    if (n.folder) folderSet.add(n.folder);
    total_bytes += String(n.raw_body || "").length;
    if (n.trashed) {
      trashed_notes++;
    } else {
      total_notes++;
      if (n.pinned) pinned_notes++;
      if (n.favorite) favorite_notes++;
      if (n.locked) locked_notes++;
    }
  }
  const folders = Array.from(folderSet).sort();
  return {
    notes,
    folders,
    stats: {
      path: "Armazenamento local (PWA)",
      total_notes,
      pinned_notes,
      favorite_notes,
      locked_notes,
      trashed_notes,
      total_bytes,
    },
  };
}

function schedulePwaAutoSync() {
  const cfg = loadConfig();
  if (!cfg.sync_logged_in || !cfg.sync_auto) return;
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    runPwaDeltaSync().catch(() => {});
  }, 2400);
}

// ============================================================================
// Delta sync. planSync mirrors src/sync_plan.rs: change both together.
// ============================================================================

const SYNC_PAGE_SIZE = 1000;

/** Microseconds since the epoch; the server rounds and rewrites offsets. */
function instant(ts) {
  const m = /^(.*T\d\d:\d\d:\d\d)(?:\.(\d+))?(.*)$/.exec(ts || "");
  if (!m) return null;
  const whole = Date.parse(m[1] + (m[3] || "Z"));
  return Number.isNaN(whole) ? null : whole * 1000 + Math.round(Number(`0.${m[2] || 0}`) * 1e6);
}

function sameInstant(a, b) {
  const x = instant(a);
  const y = instant(b);
  return x === null || y === null ? a === b : Math.abs(x - y) <= 1;
}

function newer(a, b) {
  if (sameInstant(a, b)) return false;
  const x = instant(a);
  const y = instant(b);
  return x === null || y === null ? a > b : x > y;
}

function recordsEquivalent(a, b) {
  return (
    a.title === b.title &&
    (a.folder || "") === b.folder &&
    (a.raw_body || "") === b.raw_body &&
    ["pinned", "favorite", "locked", "trashed"].every((k) => Boolean(a[k]) === b[k])
  );
}

/** Decides what a sync has to do. "rows" must be ordered by updated_at. */
export function planSync(local, rows, manifest, options) {
  const excluded = new Set(options.excluded || []);
  const includes = (folder) => !excluded.has(folder || "");
  const plan = {
    incoming: [],
    outgoing: [],
    acknowledged: new Map(),
    droppedTombstones: new Set(),
    cursor: manifest.last_cursor,
  };
  const held = new Set(); // server change left unapplied: sending would overwrite it
  const replaced = new Set();

  for (const row of rows) {
    const { deleted_at: deletedAt, ...r } = row;
    const { id, updated_at: version } = r;
    const base = manifest.synced_versions[id];
    const remoteChanged = base === undefined || !sameInstant(base, version);
    const mine = local.get(id);
    let applied = true;

    if (deletedAt) {
      if (mine && !newer(mine.updated_at, deletedAt)) {
        if (options.receive && includes(mine.folder)) {
          plan.incoming.push({ kind: "deleted", op: "deleteLocal", id, version });
          replaced.add(id);
        } else applied = false;
      } else {
        plan.acknowledged.set(id, version);
        plan.droppedTombstones.add(id);
      }
    } else if (manifest.tombstones[id] && newer(manifest.tombstones[id], version)) {
      // Deleted here after this version: the deletion is sent below
    } else if (mine) {
      const localChanged = base === undefined || !sameInstant(base, mine.updated_at);
      if (recordsEquivalent(mine, r)) {
        plan.acknowledged.set(id, version);
      } else if (remoteChanged) {
        const allowed = options.receive && includes(r.folder) && includes(mine.folder);
        const textDiffers = (mine.raw_body || "") !== r.raw_body;
        if (!allowed) applied = false;
        else if (!localChanged || !newer(mine.updated_at, version)) {
          const conflict = localChanged && textDiffers;
          plan.incoming.push({
            kind: conflict ? "conflict" : "changed",
            op: "download",
            id,
            remote: r,
            keepLocal: conflict ? mine : null,
          });
          replaced.add(id);
        } else {
          if (textDiffers) plan.incoming.push({ kind: "conflict", op: "saveRemoteCopy", id, remote: r });
          plan.acknowledged.set(id, version);
        }
      }
    } else if (options.receive && includes(r.folder)) {
      plan.incoming.push({ kind: "new", op: "download", id, remote: r, keepLocal: null });
      plan.droppedTombstones.add(id);
      replaced.add(id);
    } else applied = false;

    if (!applied) held.add(id);
    // The cursor never passes a change that was not applied, so it comes back later
    if (!held.size && (!plan.cursor || newer(version, plan.cursor))) plan.cursor = version;
  }

  if (!options.send) return plan;

  for (const [id, note] of local) {
    // Calendar copies stay local, otherwise every device would duplicate them
    if (note.calendar_backup_of || held.has(id) || replaced.has(id)) continue;
    const base = plan.acknowledged.get(id) ?? manifest.synced_versions[id];
    if ((base !== undefined && sameInstant(base, note.updated_at)) || !includes(note.folder)) continue;
    plan.outgoing.push({ kind: base === undefined ? "new" : "changed", op: "upload", id, local: note });
  }
  for (const [id, deletedAt] of Object.entries(manifest.tombstones)) {
    if (local.has(id) || held.has(id) || plan.droppedTombstones.has(id)) continue;
    plan.outgoing.push({ kind: "deleted", op: "uploadDeletion", id, deletedAt });
  }
  return plan;
}

function openSyncSession() {
  const cfg = loadConfig();
  if (!cfg.sync_logged_in) {
    throw new Error("Faça login em uma conta primeiro para sincronizar.");
  }
  const baseUrl = cfg.sync_url.replace(/\/+$/, "");

  const request = async (path, opts = {}) => {
    const send = () =>
      fetch(`${baseUrl}${path}`, {
        ...opts,
        headers: {
          apikey: cfg.sync_anon_key,
          Authorization: `Bearer ${cfg.sync_access_token}`,
          ...(opts.headers || {}),
        },
      });
    let res = await send();
    if (res.status === 401 && cfg.sync_refresh_token) {
      const renewed = await fetch(`${baseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        headers: { apikey: cfg.sync_anon_key, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: cfg.sync_refresh_token }),
      });
      if (!renewed.ok) throw new Error("Sessão expirada. Entre novamente na sua conta.");
      const session = await renewed.json();
      // Re-read so settings changed during the request are not overwritten
      const latest = loadConfig();
      cfg.sync_access_token = latest.sync_access_token = session.access_token;
      cfg.sync_refresh_token = latest.sync_refresh_token = session.refresh_token || cfg.sync_refresh_token;
      saveConfig(latest);
      res = await send();
    }
    return res;
  };

  const pull = async (cursor) => {
    let query = `/rest/v1/folio_notes?user_id=eq.${encodeURIComponent(cfg.sync_user_id)}&select=id,title,folder,content,created_at,updated_at,pinned,favorite,locked,trashed,trashed_at,deleted_at&order=updated_at.asc,id.asc`;
    if (cursor) query += `&updated_at=gt.${encodeURIComponent(cursor)}`;
    const rows = [];
    for (;;) {
      const res = await request(`${query}&limit=${SYNC_PAGE_SIZE}&offset=${rows.length}`);
      if (!res.ok) throw new Error(`Erro ao buscar notas da nuvem (HTTP ${res.status}).`);
      const page = await res.json();
      rows.push(...page);
      if (page.length < SYNC_PAGE_SIZE) break;
    }
    return rows.map((r) => ({
      id: r.id,
      title: r.title || "",
      folder: r.folder || "",
      created_at: r.created_at,
      updated_at: r.updated_at,
      pinned: Boolean(r.pinned),
      favorite: Boolean(r.favorite),
      locked: Boolean(r.locked),
      trashed: Boolean(r.trashed),
      trashed_at: r.trashed_at || null,
      raw_body: r.content || "",
      deleted_at: r.deleted_at || null,
    }));
  };

  return { cfg, baseUrl, request, pull };
}

async function syncVaultVerifier({ cfg, request }) {
  try {
    const res = await request(
      `/rest/v1/folio_profiles?user_id=eq.${encodeURIComponent(cfg.sync_user_id)}&select=user_id,vault_verifier`
    );
    if (!res.ok) return;
    const remote = (await res.json())?.[0]?.vault_verifier;
    const latest = loadConfig();
    if (remote && !latest.vault_verifier) {
      latest.vault_verifier = remote;
      saveConfig(latest);
    } else if (latest.vault_verifier && latest.vault_verifier !== remote) {
      await request("/rest/v1/folio_profiles?on_conflict=user_id", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          user_id: cfg.sync_user_id,
          vault_verifier: latest.vault_verifier,
          updated_at: new Date().toISOString(),
        }),
      });
    }
  } catch {}
}

const utf8Bytes = (text) => new TextEncoder().encode(text || "").length;

async function runPwaSyncPreview() {
  const session = openSyncSession();
  const manifest = loadSyncManifest();
  const rows = await session.pull(manifest.last_cursor);
  const local = new Map(loadRawNotes().map((n) => [n.id, n]));
  const plan = planSync(local, rows, loadSyncManifest(), { send: true, receive: true });
  const items = [...plan.incoming, ...plan.outgoing].map((it) => {
    const note = it.remote || it.local || local.get(it.id);
    return {
      id: it.id,
      title: note?.title || "",
      folder: it.op === "uploadDeletion" ? null : note?.folder || "",
      up: it.op === "upload" || it.op === "uploadDeletion",
      kind: it.kind,
      bytes: it.kind === "deleted" ? 0 : utf8Bytes(note?.raw_body),
      attachments: [], // the web app does not upload attachments
    };
  });
  const folders = new Map(listMetaAndStats().folders.map((f) => [f, { folder: f, notes: 0, bytes: 0 }]));
  for (const n of local.values()) {
    if (n.calendar_backup_of) continue;
    const name = n.folder || "";
    const entry = folders.get(name) || { folder: name, notes: 0, bytes: 0 };
    entry.notes += 1;
    entry.bytes += utf8Bytes(n.raw_body);
    folders.set(name, entry);
  }
  return {
    local_path: "Armazenamento deste aparelho",
    server: session.baseUrl,
    items,
    folders: [...folders.values()].sort((a, b) => a.folder.localeCompare(b.folder, "pt-BR")),
    excluded_folders: loadConfig().sync_excluded_folders || [],
  };
}

let syncRunning = null;

/** One sync at a time; a second request waits for nothing and is refused. */
function runPwaDeltaSync(choice = {}) {
  if (syncRunning) return Promise.reject(new Error("Uma sincronização já está em andamento."));
  syncRunning = performPwaSync(choice).finally(() => (syncRunning = null));
  return syncRunning;
}

async function performPwaSync(choice) {
  if (Array.isArray(choice.excluded_folders)) {
    const cfg = loadConfig();
    cfg.sync_excluded_folders = choice.excluded_folders;
    saveConfig(cfg);
  }
  const session = openSyncSession();
  const options = {
    send: choice.send !== false,
    receive: choice.receive !== false,
    excluded: loadConfig().sync_excluded_folders || [],
  };
  window.__folioEvent?.({ event: "sync-state", data: { status: "syncing" } });

  try {
    await syncVaultVerifier(session);
    const rows = await session.pull(loadSyncManifest().last_cursor);

    // 1. Apply what comes from the server. No await until it is saved, so
    //    nothing typed during the download can be overwritten.
    const manifest = loadSyncManifest();
    const byId = new Map(loadRawNotes().map((n) => [n.id, n]));
    const plan = planSync(byId, rows, manifest, options);
    let pulled = 0;
    let conflicts = 0;
    let deletedLocal = 0;
    const keepCopy = (note) => {
      const id = genId();
      byId.set(id, {
        ...note,
        id,
        title: `${(note.title || "").trim() || "Nota sem título"} (conflito)`,
        updated_at: new Date().toISOString(),
        trashed: false,
        trashed_at: null,
        calendar_date: null,
        calendar_backup_of: null,
      });
      conflicts++;
    };
    for (const it of plan.incoming) {
      if (it.op === "download") {
        if (it.keepLocal) keepCopy(it.keepLocal);
        // Fields the server does not store (icon, colour, date) survive
        byId.set(it.id, { ...byId.get(it.id), ...it.remote });
        manifest.synced_versions[it.id] = it.remote.updated_at;
        pulled++;
      } else if (it.op === "saveRemoteCopy") {
        keepCopy(it.remote);
      } else if (it.op === "deleteLocal") {
        byId.delete(it.id);
        delete manifest.tombstones[it.id];
        manifest.synced_versions[it.id] = it.version;
        deletedLocal++;
      }
    }
    for (const [id, version] of plan.acknowledged) manifest.synced_versions[id] = version;
    for (const id of plan.droppedTombstones) delete manifest.tombstones[id];
    manifest.last_cursor = plan.cursor;
    saveRawNotes([...byId.values()]);
    saveSyncManifest(manifest);

    // 2. Send the local changes
    const batch = plan.outgoing.map((it) => {
      const n = it.local;
      const at = it.deletedAt;
      return {
        user_id: session.cfg.sync_user_id,
        id: it.id,
        title: n?.title || "",
        folder: n?.folder || "",
        content: n?.raw_body || "",
        created_at: n ? n.created_at : at,
        updated_at: n ? n.updated_at : at,
        pinned: Boolean(n?.pinned),
        favorite: Boolean(n?.favorite),
        locked: Boolean(n?.locked),
        trashed: n ? Boolean(n.trashed) : true,
        trashed_at: n ? n.trashed_at || null : at,
        deleted_at: n ? null : at,
      };
    });
    if (batch.length) {
      const res = await session.request("/rest/v1/folio_notes?on_conflict=user_id,id", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(batch),
      });
      if (!res.ok) throw new Error(`Erro ao enviar alterações (HTTP ${res.status}).`);
      const latest = loadSyncManifest();
      for (const item of batch) {
        latest.synced_versions[item.id] = item.updated_at;
        if (item.deleted_at) delete latest.tombstones[item.id];
      }
      saveSyncManifest(latest);
    }

    const syncedAt = new Date().toISOString();
    const cfg = loadConfig();
    cfg.last_sync_at = syncedAt;
    saveConfig(cfg);

    const { notes, folders, stats } = listMetaAndStats();
    const payload = {
      status: "ok",
      pulled,
      pushed: batch.length,
      conflicts,
      deletedLocal,
      syncedAt,
      changedOnDisk: pulled > 0 || deletedLocal > 0 || conflicts > 0,
      config: loadConfig(),
      notes,
      folders,
      stats,
    };
    window.__folioEvent?.({ event: "sync-state", data: payload });
    return payload;
  } catch (err) {
    window.__folioEvent?.({ event: "sync-state", data: { status: "error", error: err.message } });
    throw err;
  }
}

export async function browserInvoke(cmd, payload = {}) {
  switch (cmd) {
    case "bootstrap": {
      const config = loadConfig();
      const { notes, folders, stats } = listMetaAndStats();
      if (config.sync_logged_in && config.sync_auto) {
        setTimeout(() => runPwaDeltaSync().catch(() => {}), 300);
      }
      return {
        config,
        notes,
        folders,
        stats,
        maximized: false,
        vaultUnlocked: Boolean(sessionVaultKey),
      };
    }
    case "list_notes":
      return listMetaAndStats();
    case "create_folder": {
      const folder = String(payload.folder || "").trim().replace(/^\/+|\/+$/g, "");
      if (!folder) throw new Error("Digite um nome para a pasta.");
      const list = listMetaAndStats().folders;
      if (!list.includes(folder)) list.push(folder);
      localStorage.setItem(LS_FOLDERS, JSON.stringify(list.sort()));
      return { folder, folders: list.sort() };
    }
    case "clear_quick_note":
      return { ok: true };
    case "get_note": {
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      if (n.locked) {
        if (sessionVaultKey) {
          try {
            const plain = await decryptText(sessionVaultKey, n.raw_body);
            return {
              note: {
                ...n,
                content: plain,
                unlocked: true,
                file_name: `${n.id}.md`,
              },
            };
          } catch {}
        }
        return {
          note: {
            ...n,
            content: "",
            unlocked: false,
            file_name: `${n.id}.md`,
          },
        };
      }
      return {
        note: {
          ...n,
          content: n.raw_body || "",
          unlocked: true,
          file_name: `${n.id}.md`,
        },
      };
    }
    case "create_note": {
      const raw = loadRawNotes();
      const now = new Date().toISOString();
      const id = genId();
      const content = payload.content || "";
      const title = (payload.title || "").trim() || deriveTitle(content);
      const folder = payload.folder || "";
      const calendar_date = normalizeCalendarDate(payload.calendar_date);
      const created = {
        id,
        title,
        folder,
        created_at: now,
        updated_at: now,
        pinned: false,
        favorite: false,
        locked: false,
        trashed: false,
        trashed_at: null,
        raw_body: content,
        calendar_date,
        calendar_backup_of: null,
      };
      raw.unshift(created);
      syncCalendarBackupInList(raw, created);
      saveRawNotes(raw);
      schedulePwaAutoSync();
      const { notes, folders, stats } = listMetaAndStats();
      return {
        note: { ...created, content, unlocked: true, file_name: `${id}.md` },
        notes,
        folders,
        stats,
      };
    }
    case "set_calendar_date": {
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      n.calendar_date = normalizeCalendarDate(payload.calendar_date);
      n.updated_at = new Date().toISOString();
      syncCalendarBackupInList(raw, n);
      saveRawNotes(raw);
      schedulePwaAutoSync();
      return { meta: toMeta(n), ...listMetaAndStats() };
    }
    case "save_note": {
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      const cleanTitle = (payload.title || "").trim() || deriveTitle(payload.content || "");
      const content = payload.content || "";
      if (n.locked) {
        if (!sessionVaultKey) throw new Error("Desbloqueie a nota antes de salvar.");
        n.raw_body = await encryptText(sessionVaultKey, content);
      } else {
        if (n.title === cleanTitle && n.raw_body === content) {
          return { meta: toMeta(n), stats: listMetaAndStats().stats };
        }
        n.raw_body = content;
      }
      n.title = cleanTitle;
      n.updated_at = new Date().toISOString();
      syncCalendarBackupInList(raw, n);
      saveRawNotes(raw);
      schedulePwaAutoSync();
      const meta = toMeta(n);
      if (n.locked) {
        meta.word_count = countWords(content);
        meta.char_count = content.length;
      }
      return { meta, stats: listMetaAndStats().stats };
    }
    case "move_note": {
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      n.folder = String(payload.folder || "").trim();
      n.updated_at = new Date().toISOString();
      syncCalendarBackupInList(raw, n);
      saveRawNotes(raw);
      schedulePwaAutoSync();
      return { meta: toMeta(n), ...listMetaAndStats() };
    }
    case "toggle_pin": {
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      const nextPin = Boolean(payload.pinned);
      if (nextPin && !n.pinned) {
        const activePinned = raw.filter((x) => !x.trashed && x.pinned && x.id !== payload.id).length;
        if (activePinned >= 6) {
          throw new Error("Limite máximo de 6 notas fixadas em blocos atingido. Desafixe uma antes.");
        }
      }
      n.pinned = nextPin;
      n.updated_at = new Date().toISOString();
      saveRawNotes(raw);
      schedulePwaAutoSync();
      return { meta: toMeta(n), ...listMetaAndStats() };
    }
    case "toggle_favorite": {
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      n.favorite = Boolean(payload.favorite);
      n.updated_at = new Date().toISOString();
      saveRawNotes(raw);
      schedulePwaAutoSync();
      return { meta: toMeta(n), ...listMetaAndStats() };
    }
    case "set_note_color": {
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      n.color = String(payload.color || "").trim();
      n.updated_at = new Date().toISOString();
      saveRawNotes(raw);
      schedulePwaAutoSync();
      return { meta: toMeta(n), ...listMetaAndStats() };
    }
    case "set_note_icon": {
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      n.icon = String(payload.icon || "").trim();
      n.updated_at = new Date().toISOString();
      saveRawNotes(raw);
      schedulePwaAutoSync();
      return { meta: toMeta(n), ...listMetaAndStats() };
    }
    case "open_external_url": {
      if (payload.url) window.open(payload.url, "_blank", "noopener,noreferrer");
      return { ok: true };
    }
    case "trash_note":
    case "restore_note": {
      const trashed = cmd === "trash_note";
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      n.trashed = trashed;
      n.trashed_at = trashed ? new Date().toISOString() : null;
      if (trashed) n.pinned = false;
      n.updated_at = new Date().toISOString();
      syncCalendarBackupInList(raw, n);
      const manifest = loadSyncManifest();
      const copyId = `${CALENDAR_BACKUP_PREFIX}${n.id}`;
      if (trashed && n.calendar_date) manifest.tombstones[copyId] = n.updated_at;
      else delete manifest.tombstones[copyId];
      saveSyncManifest(manifest);
      saveRawNotes(raw);
      schedulePwaAutoSync();
      return listMetaAndStats();
    }
    case "delete_permanent": {
      const config = deleteNotesForGood([payload.id]);
      schedulePwaAutoSync();
      return { ...listMetaAndStats(), config };
    }
    case "empty_trash": {
      const ids = loadRawNotes().filter((n) => n.trashed).map((n) => n.id);
      const config = deleteNotesForGood(ids);
      schedulePwaAutoSync();
      return { removed: ids.length, ...listMetaAndStats(), config };
    }
    case "duplicate_note": {
      const { note } = await browserInvoke("get_note", { id: payload.id });
      if (note.locked && !note.unlocked) throw new Error("Desbloqueie a nota antes de duplicar.");
      return browserInvoke("create_note", {
        title: `${note.title || "Nota"} (cópia)`,
        content: note.content,
        folder: note.folder,
      });
    }
    case "get_note_properties": {
      const { note } = await browserInvoke("get_note", { id: payload.id });
      const txt = note.content || "";
      return {
        properties: {
          id: note.id,
          title: note.title || "Nota sem título",
          folder: note.folder || "",
          file_name: `${note.id}.md`,
          disk_path: `localStorage://folio/${note.id}.md`,
          file_size: txt.length,
          created_at: note.created_at,
          updated_at: note.updated_at,
          pinned: Boolean(note.pinned),
          favorite: Boolean(note.favorite),
          locked: Boolean(note.locked),
          unlocked: Boolean(note.unlocked),
          trashed: Boolean(note.trashed),
          word_count: countWords(txt),
          char_count: txt.length,
          line_count: txt ? txt.split(/\r?\n/).length : 0,
          paragraph_count: txt ? txt.split(/\n\s*\n/).filter(Boolean).length : 0,
          tasks_done: (txt.match(/^\s*[-*]\s+\[[xX]\]/gm) || []).length,
          tasks_total: (txt.match(/^\s*[-*]\s+\[[ xX]\]/gm) || []).length,
        },
      };
    }
    case "update_config": {
      const cfg = loadConfig();
      Object.assign(cfg, payload);
      saveConfig(cfg);
      return { config: loadConfig(), stats: listMetaAndStats().stats };
    }
    case "set_vault_password": {
      const cfg = loadConfig();
      if (cfg.vault_verifier) {
        const ok = await verifyPassword(payload.current_password || "", cfg.vault_verifier);
        if (!ok) throw new Error("A senha atual do cofre está incorreta.");
        const raw = loadRawNotes();
        for (const n of raw) {
          if (n.locked) {
            const plain = await decryptText(payload.current_password, n.raw_body);
            n.raw_body = await encryptText(payload.new_password, plain);
            n.updated_at = new Date().toISOString();
          }
        }
        saveRawNotes(raw);
      }
      cfg.vault_verifier = await encryptText(payload.new_password, VERIFIER_MAGIC);
      saveConfig(cfg);
      sessionVaultKey = payload.new_password;
      schedulePwaAutoSync();
      return { config: loadConfig(), vaultUnlocked: true };
    }
    case "remove_vault_password": {
      const cfg = loadConfig();
      if (!cfg.vault_verifier) throw new Error("Nenhuma senha configurada.");
      const ok = await verifyPassword(payload.current_password || "", cfg.vault_verifier);
      if (!ok) throw new Error("A senha atual do cofre está incorreta.");
      if (loadRawNotes().some((n) => n.locked)) {
        throw new Error("Remova a proteção das notas trancadas antes de remover a senha do cofre.");
      }
      cfg.vault_verifier = null;
      saveConfig(cfg);
      sessionVaultKey = null;
      return { config: loadConfig(), vaultUnlocked: false };
    }
    case "unlock_session": {
      const cfg = loadConfig();
      if (!cfg.vault_verifier) throw new Error("Configure uma senha de cofre primeiro.");
      const ok = await verifyPassword(payload.password || "", cfg.vault_verifier);
      if (!ok) throw new Error("Senha incorreta. Tente novamente.");
      sessionVaultKey = payload.password;
      return { vaultUnlocked: true };
    }
    case "lock_session":
      sessionVaultKey = null;
      return { vaultUnlocked: false };
    case "lock_note": {
      const cfg = loadConfig();
      if (!cfg.vault_verifier) throw new Error("VAULT_NOT_CONFIGURED");
      const pwd = payload.password || sessionVaultKey;
      if (!pwd) throw new Error("VAULT_LOCKED");
      if (!(await verifyPassword(pwd, cfg.vault_verifier))) {
        throw new Error("Senha do cofre incorreta.");
      }
      sessionVaultKey = pwd;
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      if (!n.locked) {
        n.raw_body = await encryptText(pwd, n.raw_body || "");
        n.locked = true;
        n.updated_at = new Date().toISOString();
        saveRawNotes(raw);
        schedulePwaAutoSync();
      }
      return { meta: toMeta(n), ...listMetaAndStats() };
    }
    case "unlock_note_permanent": {
      const pwd = payload.password || sessionVaultKey;
      if (!pwd) throw new Error("VAULT_LOCKED");
      const raw = loadRawNotes();
      const n = raw.find((x) => x.id === payload.id);
      if (!n) throw new Error("Nota não encontrada.");
      const plain = n.locked ? await decryptText(pwd, n.raw_body) : n.raw_body;
      n.locked = false;
      n.raw_body = plain;
      n.updated_at = new Date().toISOString();
      saveRawNotes(raw);
      schedulePwaAutoSync();
      return {
        note: { ...n, content: plain, unlocked: true, file_name: `${n.id}.md` },
        ...listMetaAndStats(),
      };
    }
    case "sync_login":
    case "sync_signup": {
      const cfg = loadConfig();
      const baseUrl = String(payload.url || cfg.sync_url || "").trim().replace(/\/+$/, "");
      const anonKey = String(payload.anon_key || cfg.sync_anon_key || "").trim();
      const email = String(payload.email || "").trim();
      const password = String(payload.password || "");
      if (!baseUrl || !anonKey) {
        throw new Error("Informe a URL do projeto Supabase e a Anon Key.");
      }
      const endpoint =
        cmd === "sync_signup"
          ? `${baseUrl}/auth/v1/signup`
          : `${baseUrl}/auth/v1/token?grant_type=password`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { apikey: anonKey, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.msg || data.error_description || data.message || `Falha na autenticação (${res.status})`
        );
      }
      if (!data.access_token) {
        throw new Error("Conta criada! Confirme seu e-mail e toque em Entrar.");
      }
      cfg.sync_url = baseUrl;
      cfg.sync_anon_key = anonKey;
      cfg.sync_access_token = data.access_token;
      cfg.sync_refresh_token = data.refresh_token || "";
      cfg.sync_user_id = data.user?.id || data.id;
      cfg.sync_email = data.user?.email || email;
      cfg.sync_display_name = data.user?.user_metadata?.display_name || null;
      saveConfig(cfg);
      setTimeout(() => runPwaDeltaSync().catch(() => {}), 80);
      return { config: loadConfig() };
    }
    case "sync_logout": {
      const cfg = loadConfig();
      cfg.sync_access_token = null;
      cfg.sync_refresh_token = null;
      cfg.sync_user_id = null;
      cfg.sync_email = null;
      cfg.sync_display_name = null;
      saveConfig(cfg);
      return { config: loadConfig() };
    }
    case "sync_recover": {
      const baseUrl = String(payload.url || "").trim().replace(/\/+$/, "");
      const res = await fetch(`${baseUrl}/auth/v1/recover`, {
        method: "POST",
        headers: { apikey: String(payload.anon_key || "").trim(), "Content-Type": "application/json" },
        body: JSON.stringify({ email: String(payload.email || "").trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.msg || data.message || `Falha ao enviar o e-mail (${res.status})`);
      return { ok: true };
    }
    case "sync_update_account": {
      const cfg = loadConfig();
      if (!cfg.sync_access_token) throw new Error("Entre na conta primeiro.");
      const changes = {};
      if (typeof payload.display_name === "string") changes.data = { display_name: payload.display_name.trim() };
      if (payload.email) changes.email = String(payload.email).trim();
      if (payload.password) changes.password = String(payload.password);
      const send = () =>
        fetch(`${cfg.sync_url}/auth/v1/user`, {
          method: "PUT",
          headers: {
            apikey: cfg.sync_anon_key,
            Authorization: `Bearer ${cfg.sync_access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(changes),
        });
      let res = await send();
      if (res.status === 401 && cfg.sync_refresh_token) {
        const renewed = await fetch(`${cfg.sync_url}/auth/v1/token?grant_type=refresh_token`, {
          method: "POST",
          headers: { apikey: cfg.sync_anon_key, "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: cfg.sync_refresh_token }),
        });
        const session = await renewed.json().catch(() => ({}));
        if (!renewed.ok || !session.access_token) throw new Error("Sessão expirada. Faça login novamente.");
        cfg.sync_access_token = session.access_token;
        cfg.sync_refresh_token = session.refresh_token || cfg.sync_refresh_token;
        saveConfig(cfg);
        res = await send();
      }
      const user = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(user.msg || user.message || `Falha ao atualizar a conta (${res.status})`);
      cfg.sync_email = user.email || cfg.sync_email;
      cfg.sync_display_name = user.user_metadata?.display_name || null;
      saveConfig(cfg);
      return { config: loadConfig(), pending_email: user.new_email || null };
    }
    case "sync_preview":
      return runPwaSyncPreview();
    case "sync_now":
      return runPwaDeltaSync(payload);
    case "save_attachment": {
      const name = String(payload.name || "anexo.bin").trim();
      const bytes = b64Decode(String(payload.data_base64 || ""));
      const ext = (name.split(".").pop() || "bin").toLowerCase();
      const kind = ["webp", "png", "jpg", "jpeg", "gif"].includes(ext)
        ? "image"
        : ext === "pdf"
          ? "pdf"
          : ["mp3", "m4a", "wav", "ogg", "webm", "aac", "flac"].includes(ext)
            ? "audio"
            : "file";
      const maxBytes = kind === "image" ? 5 * 1024 * 1024 : kind === "audio" ? 10 * 1024 * 1024 : 15 * 1024 * 1024;
      if (bytes.length > maxBytes) {
        throw new Error(`Arquivo excede o limite de ${Math.round(maxBytes / (1024 * 1024))} MB.`);
      }
      const hashBuf = await crypto.subtle.digest("SHA-256", bytes);
      const hex32 = Array.from(new Uint8Array(hashBuf).slice(0, 16))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      const id = `${hex32}.${ext}`;
      const mime = payload.mime || "application/octet-stream";
      await pwaSaveAttachmentBlob(id, new Blob([bytes], { type: mime }), name, mime);
      return {
        attachment: {
          id,
          url: `folio://localhost/attachments/${id}`,
          name,
          mime,
          size: bytes.length,
          kind,
          deduplicated: false,
        },
      };
    }
    case "delete_attachment": {
      const raw = loadRawNotes();
      const stillUsed = raw.some((n) => String(n.raw_body || "").includes(payload.id));
      if (!stillUsed && payload.id) {
        await pwaDeleteAttachmentBlob(payload.id).catch(() => {});
        return { removed: true };
      }
      return { removed: false };
    }
    case "export_attachment":
    case "open_attachment": {
      const url = await resolvePwaAttachmentUrl(payload.id);
      if (!url) throw new Error("Anexo não encontrado neste dispositivo.");
      const a = document.createElement("a");
      a.href = url;
      if (cmd === "export_attachment") a.download = payload.name || payload.id;
      else a.target = "_blank";
      a.click();
      return { exported: true, ok: true };
    }
    case "reveal_attachment":
      throw new Error("Explorer disponível apenas no Windows desktop.");
    case "window_action":
      return { ok: true };
    default:
      throw new Error(`Comando não suportado no modo Web/PWA: ${cmd}`);
  }
}

const PWA_ATT_DB = "folio_pwa_attachments_v1";
const pwaBlobUrlCache = new Map();

function openPwaAttDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(PWA_ATT_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("files")) {
        db.createObjectStore("files", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function pwaSaveAttachmentBlob(id, blob, name, mime) {
  const db = await openPwaAttDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", "readwrite");
    tx.objectStore("files").put({ id, blob, name, mime });
    tx.oncomplete = () => {
      if (!pwaBlobUrlCache.has(id)) {
        pwaBlobUrlCache.set(id, URL.createObjectURL(blob));
      }
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

async function pwaDeleteAttachmentBlob(id) {
  const db = await openPwaAttDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("files", "readwrite");
    tx.objectStore("files").delete(id);
    tx.oncomplete = () => {
      const old = pwaBlobUrlCache.get(id);
      if (old) {
        URL.revokeObjectURL(old);
        pwaBlobUrlCache.delete(id);
      }
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function resolvePwaAttachmentUrl(id) {
  if (!id) return null;
  if (pwaBlobUrlCache.has(id)) return pwaBlobUrlCache.get(id);
  try {
    const db = await openPwaAttDb();
    return await new Promise((resolve) => {
      const tx = db.transaction("files", "readonly");
      const req = tx.objectStore("files").get(id);
      req.onsuccess = () => {
        const rec = req.result;
        if (!rec?.blob) { resolve(null); return; }
        const u = URL.createObjectURL(rec.blob);
        pwaBlobUrlCache.set(id, u);
        resolve(u);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}
