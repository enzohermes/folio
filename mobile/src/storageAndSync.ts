import AsyncStorage from "@react-native-async-storage/async-storage";
import { decryptText, encryptText } from "./crypto";
import {
  BackdropColorId,
  BackdropTextureId,
  EditorFontId,
  LineSpacingId,
  PaletteId,
  PaperColorId,
  PaperTextureId,
  PaperWidthId,
  SystemTextureId,
} from "./theme";

export const CALENDAR_FOLDER = "Calendário";
export const CALENDAR_BACKUP_PREFIX = "calbak_";

const PT_MONTHS_SHORT = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const PT_MONTHS_LONG = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

export function getTodayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatCalendarDateParts(dateStr: string): {
  year: string;
  monthShort: string;
  monthLong: string;
  day: string;
} {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ""));
  if (!m) return { year: "", monthShort: "", monthLong: "", day: "" };
  const idx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return {
    year: m[1],
    monthShort: PT_MONTHS_SHORT[idx],
    monthLong: PT_MONTHS_LONG[idx],
    day: String(Number(m[3])),
  };
}

export function formatCalendarDateLong(dateStr: string): string {
  const p = formatCalendarDateParts(dateStr);
  if (!p.day) return dateStr;
  return `${p.day} de ${p.monthLong.toLowerCase()} de ${p.year}`;
}


const KEY_NOTES = "folio_ios_notes_v1";
const KEY_FOLDERS = "folio_ios_folders_v1";
const KEY_CONFIG = "folio_ios_config_v1";
const KEY_SYNC = "folio_ios_sync_v1";

export interface StoredNoteRecord {
  id: string;
  title: string;
  folder: string;
  color?: string;
  calendar_date?: string | null;
  calendar_backup_of?: string | null;
  paperColor?: PaperColorId;
  paperTexture?: PaperTextureId;
  paperWidth?: PaperWidthId;
  backdropColor?: BackdropColorId;
  backdropTexture?: BackdropTextureId;
  textColor?: string;
  created_at: string;
  updated_at: string;
  pinned: boolean;
  favorite: boolean;
  locked: boolean;
  trashed: boolean;
  trashed_at: string | null;
  raw_body: string;
}

export interface MobileConfig {
  theme: "system" | "dark" | "light";
  paletteId: PaletteId;
  editorFont?: EditorFontId;
  lineSpacing?: LineSpacingId;
  systemTexture?: SystemTextureId;
  systemTextureIntensity?: number;
  defaultPaperColor?: PaperColorId;
  defaultPaperTexture?: PaperTextureId;
  defaultPaperWidth?: PaperWidthId;
  defaultBackdropColor?: BackdropColorId;
  defaultBackdropTexture?: BackdropTextureId;
  recentSearches?: string[];
  vault_verifier: string | null;
  sync_url: string;
  sync_anon_key: string;
  sync_email: string | null;
  sync_user_id: string | null;
  sync_access_token: string | null;
  sync_refresh_token: string | null;
  sync_auto: boolean;
  last_sync_at: string | null;
}

interface SyncManifest {
  last_cursor: string | null;
  synced_versions: Record<string, string>;
  tombstones: Record<string, string>;
}

export interface SyncOutcome {
  pulled: number;
  pushed: number;
  conflicts: number;
  deletedLocal: number;
  syncedAt: string;
}

export function generateNoteId(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const chars = "0123456789abcdef";
  let short = "";
  for (let i = 0; i < 8; i++) {
    short += chars[Math.floor(Math.random() * 16)];
  }
  return `${date}_${short}`;
}

export function getTodayNoteTitle(now = new Date()): string {
  const day = now.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  return `Hoje · ${day.replace(/\./g, "")}`;
}

export function deriveTitle(content: string): string {
  for (const line of (content || "").split(/\r?\n/)) {
    const clean = line.trim().replace(/^[#\-*>]+\s*(\[[ xX]\]\s*)?/, "").trim();
    if (clean) return clean.slice(0, 80);
  }
  return "Nota sem título";
}

export function buildExcerpt(content: string, title: string): string {
  const lines: string[] = [];
  const tNorm = (title || "").trim().toLowerCase();
  for (const raw of (content || "").split(/\r?\n/)) {
    const clean = raw
      .trim()
      .replace(/^(\-\s*\[[ xX]\]|[#\-*>])+/, "")
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/\*(.*?)\*/g, "$1")
      .replace(/`(.*?)`/g, "$1")
      .trim();
    if (!clean) continue;
    if (lines.length === 0 && clean.toLowerCase() === tNorm) continue;
    lines.push(clean);
    if (lines.length >= 2) break;
  }
  return lines.length > 0 ? lines.join(" ").slice(0, 130) : "Sem texto adicional";
}

export function buildPreviewLines(content: string, title: string, maxLines = 4): string[] {
  const out: string[] = [];
  const tNorm = (title || "").trim().toLowerCase();
  for (const raw of (content || "").split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const stripped = trimmed.replace(/^[#]+\s*/, "").trim();
    if (out.length === 0 && stripped.toLowerCase() === tNorm) continue;
    out.push(trimmed);
    if (out.length >= maxLines) break;
  }
  return out;
}

export function countNoteStats(content: string): {
  words: number;
  tasksTotal: number;
  tasksOpen: number;
  readMinutes: number;
} {
  const text = (content || "").trim();
  const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
  let tasksTotal = 0;
  let tasksOpen = 0;
  for (const line of (content || "").split(/\r?\n/)) {
    const m = line.match(/^\s*[-*]\s+\[([ xX])\]\s+/);
    if (m) {
      tasksTotal++;
      if (m[1] === " ") tasksOpen++;
    }
  }
  const readMinutes = Math.max(1, Math.ceil(words / 200));
  return { words, tasksTotal, tasksOpen, readMinutes };
}

export async function loadMobileConfig(): Promise<MobileConfig> {
  const defaults: MobileConfig = {
    theme: "system",
    paletteId: "neutral",
    editorFont: "sans",
    lineSpacing: "comfortable",
    recentSearches: [],
    vault_verifier: null,
    sync_url: "",
    sync_anon_key: "",
    sync_email: null,
    sync_user_id: null,
    sync_access_token: null,
    sync_refresh_token: null,
    sync_auto: true,
    last_sync_at: null,
  };
  try {
    const raw = await AsyncStorage.getItem(KEY_CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...defaults,
        ...parsed,
        sync_url: parsed.sync_url || "",
        sync_anon_key: parsed.sync_anon_key || "",
      };
    }
  } catch {}
  return defaults;
}

export async function saveMobileConfig(cfg: MobileConfig): Promise<void> {
  await AsyncStorage.setItem(KEY_CONFIG, JSON.stringify(cfg));
}

export function isLoggedIn(cfg: MobileConfig): boolean {
  return Boolean(
    cfg.sync_url &&
      cfg.sync_anon_key &&
      cfg.sync_access_token &&
      cfg.sync_user_id
  );
}

export async function loadStoredNotes(): Promise<StoredNoteRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_NOTES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return sortNotes(parsed);
    }
  } catch {}

  const now = new Date().toISOString();
  const welcome: StoredNoteRecord[] = [
    {
      id: generateNoteId(),
      title: "Primeiros passos no Folio",
      folder: "Pessoal",
      color: "blue",
      created_at: now,
      updated_at: now,
      pinned: true,
      favorite: false,
      locked: false,
      trashed: false,
      trashed_at: null,
      raw_body:
        "Suas notas ficam gravadas localmente neste iPhone e abrem sem espera.\n\n## Captura e organização\n- [x] Toque no botão de criação no canto inferior direito para abrir uma nota pronta para digitar\n- [ ] Segure o botão de criação para iniciar uma lista de tarefas ou nota de reunião\n- [ ] Use a aba Hoje para registrar ideias rápidas ao longo do dia\n- [ ] Entre na sua conta nas configurações para sincronizar com o Folio no Windows",
    },
  ];
  await saveStoredNotes(welcome);
  return welcome;
}

export async function saveStoredNotes(notes: StoredNoteRecord[]): Promise<void> {
  await AsyncStorage.setItem(KEY_NOTES, JSON.stringify(sortNotes(notes)));
}

export function sortNotes(notes: StoredNoteRecord[]): StoredNoteRecord[] {
  return [...notes].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return String(b.updated_at).localeCompare(String(a.updated_at));
  });
}

export async function loadFolders(notes: StoredNoteRecord[]): Promise<string[]> {
  const set = new Set<string>();
  try {
    const raw = await AsyncStorage.getItem(KEY_FOLDERS);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) arr.forEach((f) => f && set.add(String(f)));
    }
  } catch {}
  notes.forEach((n) => {
    if (n.folder && !n.trashed) set.add(n.folder);
  });
  return Array.from(set).sort();
}

export async function addCustomFolder(folder: string): Promise<void> {
  const clean = folder.trim().replace(/^\/+|\/+$/g, "");
  if (!clean) return;
  const current = await loadFolders([]);
  if (!current.includes(clean)) {
    current.push(clean);
    await AsyncStorage.setItem(KEY_FOLDERS, JSON.stringify(current.sort()));
  }
}

export async function removeCustomFolder(folder: string): Promise<void> {
  const clean = folder.trim().replace(/^\/+|\/+$/g, "");
  if (!clean) return;
  const current = await loadFolders([]);
  const next = current.filter((f) => f !== clean && !f.startsWith(`${clean}/`));
  await AsyncStorage.setItem(KEY_FOLDERS, JSON.stringify(next.sort()));
}

export async function renameCustomFolder(oldFolder: string, newFolder: string): Promise<void> {
  const oldClean = oldFolder.trim().replace(/^\/+|\/+$/g, "");
  const newClean = newFolder.trim().replace(/^\/+|\/+$/g, "");
  if (!oldClean || !newClean || oldClean === newClean) return;
  const current = await loadFolders([]);
  const next = current.map((f) => {
    if (f === oldClean) return newClean;
    if (f.startsWith(`${oldClean}/`)) return `${newClean}${f.slice(oldClean.length)}`;
    return f;
  });
  await AsyncStorage.setItem(KEY_FOLDERS, JSON.stringify(Array.from(new Set(next)).sort()));
}

async function loadSyncManifest(): Promise<SyncManifest> {
  try {
    const raw = await AsyncStorage.getItem(KEY_SYNC);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        last_cursor: parsed.last_cursor || null,
        synced_versions: parsed.synced_versions || {},
        tombstones: parsed.tombstones || {},
      };
    }
  } catch {}
  return { last_cursor: null, synced_versions: {}, tombstones: {} };
}

async function saveSyncManifest(m: SyncManifest): Promise<void> {
  await AsyncStorage.setItem(KEY_SYNC, JSON.stringify(m));
}

export async function recordLocalTombstone(noteId: string): Promise<void> {
  const m = await loadSyncManifest();
  m.tombstones[noteId] = new Date().toISOString();
  await saveSyncManifest(m);
}

export function decodeNoteContent(
  note: StoredNoteRecord,
  vaultKey: string | null
): { content: string; unlocked: boolean } {
  if (!note.locked) {
    return { content: note.raw_body, unlocked: true };
  }
  if (!vaultKey) {
    return { content: "", unlocked: false };
  }
  try {
    const plain = decryptText(vaultKey, note.raw_body);
    return { content: plain, unlocked: true };
  } catch {
    return { content: "", unlocked: false };
  }
}

export function encodeNoteContent(
  plain: string,
  locked: boolean,
  vaultKey: string | null
): string {
  if (!locked) return plain;
  if (!vaultKey) {
    throw new Error("Desbloqueie o cofre antes de editar uma nota protegida.");
  }
  return encryptText(vaultKey, plain);
}

// ============================================================================
// Supabase Authentication & 3-Way Delta Sync Engine
// ============================================================================

export async function supabaseAuth(
  mode: "login" | "signup",
  email: string,
  password: string,
  customUrl?: string,
  customAnonKey?: string
): Promise<MobileConfig> {
  const cfg = await loadMobileConfig();
  const baseUrl = (customUrl || cfg.sync_url).trim().replace(/\/+$/, "");
  const anonKey = (customAnonKey || cfg.sync_anon_key).trim();

  if (!baseUrl || !anonKey) {
    throw new Error("Informe a URL do seu projeto Supabase e a Anon Key.");
  }

  if (!email.trim() || !password) {
    throw new Error("Digite seu e-mail e senha.");
  }

  const endpoint =
    mode === "signup"
      ? `${baseUrl}/auth/v1/signup`
      : `${baseUrl}/auth/v1/token?grant_type=password`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data.msg ||
        data.error_description ||
        data.message ||
        `Erro de autenticação (${res.status})`
    );
  }

  if (!data.access_token) {
    throw new Error("Conta criada. Confirme seu e-mail e toque em Entrar.");
  }

  const next: MobileConfig = {
    ...cfg,
    sync_url: baseUrl,
    sync_anon_key: anonKey,
    sync_access_token: data.access_token,
    sync_refresh_token: data.refresh_token || "",
    sync_user_id: data.user?.id || data.id,
    sync_email: data.user?.email || email.trim(),
  };
  await saveMobileConfig(next);
  return next;
}

export async function supabaseLogout(): Promise<MobileConfig> {
  const cfg = await loadMobileConfig();
  const next: MobileConfig = {
    ...cfg,
    sync_access_token: null,
    sync_refresh_token: null,
    sync_user_id: null,
    sync_email: null,
  };
  await saveMobileConfig(next);
  return next;
}

export async function runDeltaSync(): Promise<{
  outcome: SyncOutcome;
  config: MobileConfig;
  notes: StoredNoteRecord[];
}> {
  const cfg = await loadMobileConfig();
  if (!isLoggedIn(cfg) || !cfg.sync_user_id || !cfg.sync_access_token) {
    throw new Error("Entre em uma conta para sincronizar na nuvem.");
  }

  const baseUrl = cfg.sync_url.replace(/\/+$/, "");
  const manifest = await loadSyncManifest();

  const authedFetch = async (path: string, init: RequestInit = {}) => {
    const doReq = (token: string) =>
      fetch(`${baseUrl}${path}`, {
        ...init,
        headers: {
          apikey: cfg.sync_anon_key,
          Authorization: `Bearer ${token}`,
          ...(init.headers || {}),
        },
      });
    let res = await doReq(cfg.sync_access_token!);
    if (res.status === 401 && cfg.sync_refresh_token) {
      const refRes = await fetch(
        `${baseUrl}/auth/v1/token?grant_type=refresh_token`,
        {
          method: "POST",
          headers: {
            apikey: cfg.sync_anon_key,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ refresh_token: cfg.sync_refresh_token }),
        }
      );
      if (!refRes.ok) {
        throw new Error("Sessão expirada. Entre novamente na sua conta.");
      }
      const refData = await refRes.json();
      cfg.sync_access_token = refData.access_token;
      if (refData.refresh_token) cfg.sync_refresh_token = refData.refresh_token;
      await saveMobileConfig(cfg);
      res = await doReq(cfg.sync_access_token!);
    }
    return res;
  };

  // 1. Sync Vault Verifier (`folio_profiles`)
  try {
    const profRes = await authedFetch(
      `/rest/v1/folio_profiles?user_id=eq.${encodeURIComponent(
        cfg.sync_user_id
      )}&select=user_id,vault_verifier`
    );
    if (profRes.ok) {
      const rows = await profRes.json();
      const remoteVerifier = rows?.[0]?.vault_verifier;
      if (remoteVerifier && !cfg.vault_verifier) {
        cfg.vault_verifier = remoteVerifier;
      } else if (cfg.vault_verifier && cfg.vault_verifier !== remoteVerifier) {
        await authedFetch(`/rest/v1/folio_profiles?on_conflict=user_id`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Prefer: "resolution=merge-duplicates,return=minimal",
          },
          body: JSON.stringify({
            user_id: cfg.sync_user_id,
            vault_verifier: cfg.vault_verifier,
            updated_at: new Date().toISOString(),
          }),
        });
      }
    }
  } catch {}

  // 2. Pull remote delta (`updated_at > last_cursor`)
  let query = `/rest/v1/folio_notes?user_id=eq.${encodeURIComponent(
    cfg.sync_user_id
  )}&select=*&order=updated_at.asc`;
  if (manifest.last_cursor) {
    query += `&updated_at=gt.${encodeURIComponent(manifest.last_cursor)}`;
  }

  const pullRes = await authedFetch(query);
  if (!pullRes.ok) {
    throw new Error(`Falha ao buscar notas da nuvem (HTTP ${pullRes.status}).`);
  }
  const remoteRows: any[] = await pullRes.json();

  const localNotes = await loadStoredNotes();
  const byId = new Map<string, StoredNoteRecord>(
    localNotes.map((n) => [n.id, n])
  );

  let pulled = 0;
  let conflicts = 0;
  let deletedLocal = 0;
  let maxCursor = manifest.last_cursor;

  for (const r of remoteRows) {
    if (!maxCursor || r.updated_at > maxCursor) {
      maxCursor = r.updated_at;
    }

    if (r.deleted_at) {
      const loc = byId.get(r.id);
      if (loc && loc.updated_at <= r.deleted_at) {
        byId.delete(r.id);
        deletedLocal++;
      }
      delete manifest.tombstones[r.id];
      manifest.synced_versions[r.id] = r.updated_at;
      continue;
    }

    if (
      manifest.tombstones[r.id] &&
      manifest.tombstones[r.id] > r.updated_at
    ) {
      continue;
    }
    delete manifest.tombstones[r.id];

    const locExisting = byId.get(r.id);
    const remoteRec: StoredNoteRecord = {
      id: r.id,
      title: r.title || "",
      folder: r.folder || "",
      color: locExisting?.color || "",
      created_at: r.created_at,
      updated_at: r.updated_at,
      pinned: Boolean(r.pinned),
      favorite: Boolean(r.favorite),
      locked: Boolean(r.locked),
      trashed: Boolean(r.trashed),
      trashed_at: r.trashed_at || null,
      raw_body: r.content || "",
    };

    if (!locExisting) {
      byId.set(r.id, remoteRec);
      manifest.synced_versions[r.id] = r.updated_at;
      pulled++;
    } else {
      const baseVer = manifest.synced_versions[r.id];
      const locChanged = baseVer !== locExisting.updated_at;
      const remChanged = baseVer !== remoteRec.updated_at;

      if (!locChanged && remChanged) {
        byId.set(r.id, remoteRec);
        manifest.synced_versions[r.id] = remoteRec.updated_at;
        pulled++;
      } else if (
        locChanged &&
        remChanged &&
        locExisting.raw_body !== remoteRec.raw_body
      ) {
        const conflictId = generateNoteId();
        const winning =
          remoteRec.updated_at >= locExisting.updated_at ? remoteRec : locExisting;
        const losing =
          remoteRec.updated_at >= locExisting.updated_at ? locExisting : remoteRec;
        byId.set(r.id, winning);
        byId.set(conflictId, {
          ...losing,
          id: conflictId,
          title: `${losing.title || "Nota"} (conflito)`,
          updated_at: new Date().toISOString(),
        });
        manifest.synced_versions[r.id] = winning.updated_at;
        conflicts++;
        pulled++;
      }
    }
  }

  const mergedNotes = sortNotes(Array.from(byId.values()));
  await saveStoredNotes(mergedNotes);

  // 3. Push local delta
  const pushBatch: any[] = [];
  for (const n of mergedNotes) {
    if (n.calendar_backup_of) continue;
    if (manifest.synced_versions[n.id] !== n.updated_at) {
      pushBatch.push({
        user_id: cfg.sync_user_id,
        id: n.id,
        title: n.title,
        folder: n.folder || "",
        content: n.raw_body || "",
        created_at: n.created_at,
        updated_at: n.updated_at,
        pinned: Boolean(n.pinned),
        favorite: Boolean(n.favorite),
        locked: Boolean(n.locked),
        trashed: Boolean(n.trashed),
        trashed_at: n.trashed_at || null,
        deleted_at: null,
      });
    }
  }

  for (const [delId, delAt] of Object.entries(manifest.tombstones)) {
    if (!byId.has(delId)) {
      pushBatch.push({
        user_id: cfg.sync_user_id,
        id: delId,
        title: "",
        folder: "",
        content: "",
        created_at: delAt,
        updated_at: delAt,
        pinned: false,
        favorite: false,
        locked: false,
        trashed: true,
        trashed_at: delAt,
        deleted_at: delAt,
      });
    }
  }

  if (pushBatch.length > 0) {
    const pushRes = await authedFetch(
      `/rest/v1/folio_notes?on_conflict=user_id,id`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify(pushBatch),
      }
    );
    if (!pushRes.ok) {
      throw new Error(`Falha ao enviar notas (HTTP ${pushRes.status}).`);
    }
    for (const item of pushBatch) {
      manifest.synced_versions[item.id] = item.updated_at;
      delete manifest.tombstones[item.id];
      if (!maxCursor || item.updated_at > maxCursor) {
        maxCursor = item.updated_at;
      }
    }
  }

  manifest.last_cursor = maxCursor;
  await saveSyncManifest(manifest);

  const syncedAt = new Date().toISOString();
  cfg.last_sync_at = syncedAt;
  await saveMobileConfig(cfg);

  return {
    outcome: {
      pulled,
      pushed: pushBatch.length,
      conflicts,
      deletedLocal,
      syncedAt,
    },
    config: cfg,
    notes: mergedNotes,
  };
}
