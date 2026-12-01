use crate::config::atomic_write_bytes;
use crate::crypto;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteMeta {
    pub id: String,
    pub title: String,
    pub folder: String,
    #[serde(default)]
    pub color: String,
    #[serde(default)]
    pub icon: String,
    pub excerpt: String,
    pub created_at: String,
    pub updated_at: String,
    pub pinned: bool,
    pub favorite: bool,
    pub locked: bool,
    pub trashed: bool,
    pub trashed_at: Option<String>,
    pub word_count: usize,
    pub char_count: usize,
    pub file_name: String,
    #[serde(default)]
    pub calendar_date: Option<String>,
    #[serde(default)]
    pub calendar_backup_of: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteFull {
    pub id: String,
    pub title: String,
    pub folder: String,
    #[serde(default)]
    pub color: String,
    #[serde(default)]
    pub icon: String,
    pub content: String,
    pub created_at: String,
    pub updated_at: String,
    pub pinned: bool,
    pub favorite: bool,
    pub locked: bool,
    pub unlocked: bool,
    pub trashed: bool,
    pub trashed_at: Option<String>,
    pub file_name: String,
    #[serde(default)]
    pub calendar_date: Option<String>,
    #[serde(default)]
    pub calendar_backup_of: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct NoteProperties {
    pub id: String,
    pub title: String,
    pub folder: String,
    pub color: String,
    pub icon: String,
    pub file_name: String,
    pub disk_path: String,
    pub file_size: u64,
    pub created_at: String,
    pub updated_at: String,
    pub pinned: bool,
    pub favorite: bool,
    pub locked: bool,
    pub unlocked: bool,
    pub trashed: bool,
    pub word_count: usize,
    pub char_count: usize,
    pub line_count: usize,
    pub paragraph_count: usize,
    pub tasks_done: usize,
    pub tasks_total: usize,
    pub calendar_date: Option<String>,
    pub calendar_backup_of: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct StorageStats {
    pub path: String,
    pub total_notes: usize,
    pub pinned_notes: usize,
    pub favorite_notes: usize,
    pub locked_notes: usize,
    pub trashed_notes: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttachmentMeta {
    pub id: String,
    pub url: String,
    pub name: String,
    pub mime: String,
    pub size: u64,
    pub kind: String, // "image" | "pdf" | "audio" | "file"
    pub deduplicated: bool,
}

/// Persistent local sync metadata stored at `<storage_dir>/.folio-sync.json`.
/// Tracks delta cursors, synced per-note versions (for 3-way conflict detection),
/// deletion tombstones, and the vault password verifier so locked notes work across PCs.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct LocalSyncManifest {
    pub last_cursor: Option<String>,
    pub synced_versions: BTreeMap<String, String>,
    pub tombstones: BTreeMap<String, String>,
    pub vault_verifier: Option<String>,
}

/// Representation of a note on disk used by the delta sync engine.
/// Note that for locked notes, `raw_body` is already the AES-256-GCM ciphertext (`v1:salt:nonce:ct`).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncNoteRecord {
    pub id: String,
    pub title: String,
    pub folder: String,
    #[serde(default)]
    pub color: String,
    #[serde(default)]
    pub icon: String,
    pub created_at: String,
    pub updated_at: String,
    pub pinned: bool,
    pub favorite: bool,
    pub locked: bool,
    pub trashed: bool,
    pub trashed_at: Option<String>,
    pub raw_body: String,
    #[serde(default)]
    pub calendar_date: Option<String>,
    #[serde(default)]
    pub calendar_backup_of: Option<String>,
}

#[derive(Debug, Clone)]
struct StoredNote {
    id: String,
    title: String,
    folder: String,
    color: String,
    icon: String,
    created_at: String,
    updated_at: String,
    pinned: bool,
    favorite: bool,
    locked: bool,
    trashed: bool,
    trashed_at: Option<String>,
    raw_body: String,
    file_name: String,
    file_size: u64,
    disk_path: PathBuf,
    calendar_date: Option<String>,
    calendar_backup_of: Option<String>,
}

#[derive(Debug, Clone)]
pub struct NoteStorage {
    dir: PathBuf,
}

pub const CALENDAR_FOLDER: &str = "Calendário";
pub const CALENDAR_BACKUP_PREFIX: &str = "calbak_";

const RESERVED_WIN_NAMES: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

const SYNC_MANIFEST_FILE: &str = ".folio-sync.json";
pub const ATTACHMENTS_DIR: &str = ".attachments";
pub const MAX_IMAGE_BYTES: u64 = 5 * 1024 * 1024; // 5 MB
pub const MAX_AUDIO_BYTES: u64 = 10 * 1024 * 1024; // 10 MB
pub const MAX_DOC_BYTES: u64 = 15 * 1024 * 1024; // 15 MB
pub const MAX_VIDEO_BYTES: u64 = 50 * 1024 * 1024; // 50 MB

impl NoteStorage {
    pub fn new(dir: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Não foi possível abrir a pasta de notas: {e}"))?;
        Ok(Self { dir })
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn attachments_dir(&self) -> PathBuf {
        self.dir.join(ATTACHMENTS_DIR)
    }

    pub fn validate_attachment_id(id: &str) -> Result<(), String> {
        if id.is_empty()
            || id.len() > 80
            || id.contains("..")
            || id.starts_with('.')
            || !id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
        {
            return Err("Identificador de anexo inválido.".to_string());
        }
        if !id.contains('.') {
            return Err("Extensão de anexo obrigatória.".to_string());
        }
        Ok(())
    }

    pub fn attachment_disk_path(&self, id: &str) -> Result<PathBuf, String> {
        Self::validate_attachment_id(id)?;
        Ok(self.attachments_dir().join(id))
    }

    pub fn save_attachment_bytes(
        &self,
        original_name: &str,
        bytes: &[u8],
    ) -> Result<AttachmentMeta, String> {
        if bytes.is_empty() {
            return Err("O arquivo está vazio.".to_string());
        }

        let clean_name = sanitize_attachment_display_name(original_name);
        let ext = Path::new(&clean_name)
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();

        let (kind, mime, max_bytes) = classify_attachment_ext(&ext)?;
        let size = bytes.len() as u64;
        if size > max_bytes {
            let max_mb = max_bytes / (1024 * 1024);
            let label = match kind {
                "image" => "Imagens",
                "audio" => "Áudios",
                "pdf" => "PDFs",
                _ => "Documentos",
            };
            return Err(format!(
                "{label} devem ter no máximo {max_mb} MB (arquivo enviado: {:.1} MB).",
                (size as f64) / (1024.0 * 1024.0)
            ));
        }

        let mut hasher = Sha256::new();
        hasher.update(bytes);
        let digest = hasher.finalize();
        let mut hex32 = String::with_capacity(32);
        for b in &digest[..16] {
            use std::fmt::Write;
            let _ = write!(&mut hex32, "{b:02x}");
        }

        let id = format!("{hex32}.{ext}");
        let dir = self.attachments_dir();
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Não foi possível criar pasta de anexos: {e}"))?;
        let dest = dir.join(&id);

        let deduplicated = if dest.exists() {
            true
        } else {
            atomic_write_bytes(&dest, bytes)?;
            false
        };

        Ok(AttachmentMeta {
            url: format!("folio://localhost/attachments/{id}"),
            id,
            name: clean_name,
            mime: mime.to_string(),
            size,
            kind: kind.to_string(),
            deduplicated,
        })
    }

    pub fn delete_attachment_if_unused(&self, id: &str) -> Result<bool, String> {
        let path = self.attachment_disk_path(id)?;
        if !path.exists() {
            return Ok(false);
        }
        let all = self.load_all_stored()?;
        let still_used = all.iter().any(|n| n.raw_body.contains(id));
        if still_used {
            return Ok(false);
        }
        fs::remove_file(&path)
            .map_err(|e| format!("Não foi possível remover anexo do disco: {e}"))?;
        Ok(true)
    }

    pub fn sync_manifest_path(&self) -> PathBuf {
        self.dir.join(SYNC_MANIFEST_FILE)
    }

    pub fn load_sync_manifest(&self) -> LocalSyncManifest {
        let path = self.sync_manifest_path();
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(m) = serde_json::from_str::<LocalSyncManifest>(&raw) {
                return m;
            }
        }
        LocalSyncManifest::default()
    }

    pub fn save_sync_manifest(&self, manifest: &LocalSyncManifest) -> Result<(), String> {
        let path = self.sync_manifest_path();
        let json = serde_json::to_string_pretty(manifest)
            .map_err(|e| format!("Erro ao serializar manifesto de sincronização: {e}"))?;
        atomic_write_bytes(&path, json.as_bytes())
    }

    pub fn mirror_vault_verifier(&self, verifier: Option<String>) {
        let mut manifest = self.load_sync_manifest();
        if manifest.vault_verifier != verifier {
            manifest.vault_verifier = verifier;
            let _ = self.save_sync_manifest(&manifest);
        }
    }

    fn record_tombstone(&self, id: &str) {
        let mut manifest = self.load_sync_manifest();
        manifest
            .tombstones
            .insert(id.to_string(), Utc::now().to_rfc3339());
        let _ = self.save_sync_manifest(&manifest);
    }

    fn clear_tombstone(&self, id: &str) {
        let mut manifest = self.load_sync_manifest();
        if manifest.tombstones.remove(id).is_some() {
            let _ = self.save_sync_manifest(&manifest);
        }
    }

    pub fn validate_id(id: &str) -> Result<(), String> {
        if id.is_empty()
            || id.len() > 64
            || !id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        {
            return Err("Identificador de nota inválido.".to_string());
        }
        Ok(())
    }

    /// Validates and normalizes a relative folder path like `"Trabalho/Projetos"`.
    /// Rejects path traversal (`..`), hidden dotfiles, invalid Windows chars, and reserved names.
    pub fn normalize_folder(raw: &str) -> Result<String, String> {
        let trimmed = raw.trim().replace('\\', "/");
        if trimmed.is_empty() || trimmed == "/" {
            return Ok(String::new());
        }

        let segments: Vec<&str> = trimmed
            .split('/')
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .collect();

        if segments.len() > 5 {
            return Err("Use no máximo 5 níveis de subpastas.".to_string());
        }

        let mut clean = Vec::with_capacity(segments.len());
        for seg in segments {
            if seg == "." || seg == ".." || seg.starts_with('.') || seg.ends_with('.') {
                return Err("Nome de pasta inválido.".to_string());
            }
            if seg.chars().count() > 48 {
                return Err("Cada nome de pasta deve ter no máximo 48 caracteres.".to_string());
            }
            if seg.chars().any(|c| matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*' | '\0')) {
                return Err("O nome da pasta contém caracteres inválidos para o Windows.".to_string());
            }
            let upper = seg.to_ascii_uppercase();
            if RESERVED_WIN_NAMES.contains(&upper.as_str()) {
                return Err("Nome de pasta reservado pelo sistema Windows.".to_string());
            }
            clean.push(seg.to_string());
        }
        Ok(clean.join("/"))
    }

    fn folder_disk_path(&self, normalized_folder: &str) -> PathBuf {
        let mut p = self.dir.clone();
        if !normalized_folder.is_empty() {
            for seg in normalized_folder.split('/') {
                p.push(seg);
            }
        }
        p
    }

    fn note_disk_path(&self, id: &str, normalized_folder: &str) -> Result<PathBuf, String> {
        Self::validate_id(id)?;
        let dir = self.folder_disk_path(normalized_folder);
        Ok(dir.join(format!("{id}.md")))
    }

    fn find_note_by_id(&self, id: &str) -> Result<StoredNote, String> {
        Self::validate_id(id)?;
        let all = self.load_all_stored()?;
        all.into_iter()
            .find(|n| n.id == id)
            .ok_or_else(|| "Nota não encontrada no armazenamento local.".to_string())
    }

    fn walk_dir(
        &self,
        current: &Path,
        rel_folder: &str,
        depth: usize,
        notes: &mut Vec<StoredNote>,
        folders: &mut BTreeSet<String>,
    ) {
        if depth > 5 {
            return;
        }
        let Ok(entries) = fs::read_dir(current) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if name.starts_with('.') {
                continue;
            }
            // Security: skip symlinks so nothing escapes the local notes root.
            if let Ok(meta) = fs::symlink_metadata(&path) {
                if meta.file_type().is_symlink() {
                    continue;
                }
                if meta.is_dir() {
                    let next_rel = if rel_folder.is_empty() {
                        name.to_string()
                    } else {
                        format!("{rel_folder}/{name}")
                    };
                    if Self::normalize_folder(&next_rel).is_ok() {
                        folders.insert(next_rel.clone());
                        self.walk_dir(&path, &next_rel, depth + 1, notes, folders);
                    }
                } else if meta.is_file() {
                    if let Some(note) = self.read_stored(&path, rel_folder) {
                        notes.push(note);
                    }
                }
            }
        }
    }

    fn read_stored(&self, path: &Path, folder: &str) -> Option<StoredNote> {
        if path.extension().and_then(|e| e.to_str()) != Some("md") {
            return None;
        }
        let file_name = path.file_name()?.to_string_lossy().into_owned();
        if file_name.starts_with('.') {
            return None;
        }
        let meta = fs::metadata(path).ok()?;
        let raw = fs::read_to_string(path).ok()?;
        let fallback_id = path.file_stem()?.to_string_lossy().into_owned();
        if Self::validate_id(&fallback_id).is_err() {
            return None;
        }

        let modified_iso = meta
            .modified()
            .ok()
            .map(|st| DateTime::<Utc>::from(st).to_rfc3339())
            .unwrap_or_else(|| Utc::now().to_rfc3339());

        let (fm, body) = split_frontmatter(&raw);

        let mut id = fallback_id;
        let mut title = String::new();
        let mut color = String::new();
        let mut icon = String::new();
        let mut created_at = modified_iso.clone();
        let mut updated_at = modified_iso;
        let mut pinned = false;
        let mut favorite = false;
        let mut locked = false;
        let mut trashed = false;
        let mut trashed_at = None;
        let mut calendar_date = None;
        let mut calendar_backup_of = None;

        if let Some(front) = fm {
            for line in front.lines() {
                if let Some((k, v)) = line.split_once(':') {
                    let key = k.trim();
                    let val = unquote_yaml(v.trim());
                    match key {
                        "id" if Self::validate_id(&val).is_ok() => id = val,
                        "title" => title = val,
                        "color" => color = sanitize_note_color(&val),
                        "icon" => icon = sanitize_note_icon(&val),
                        "created_at" if !val.is_empty() => created_at = val,
                        "updated_at" if !val.is_empty() => updated_at = val,
                        "pinned" => pinned = val == "true",
                        "favorite" => favorite = val == "true",
                        "locked" => locked = val == "true",
                        "trashed" => trashed = val == "true",
                        "trashed_at" if !val.is_empty() && val != "null" => {
                            trashed_at = Some(val)
                        }
                        "calendar_date" if !val.is_empty() && val != "null" => {
                            calendar_date = normalize_calendar_date(&val);
                        }
                        "calendar_backup_of" if !val.is_empty() && val != "null" => {
                            if Self::validate_id(&val).is_ok() {
                                calendar_backup_of = Some(val);
                            }
                        }
                        _ => {}
                    }
                }
            }
        }

        // Titles saved before tables had a marker hold the raw header row
        if (title.is_empty() || is_table_row(&title)) && !locked {
            title = derive_title(&body);
        }

        Some(StoredNote {
            id,
            title,
            folder: folder.to_string(),
            color,
            icon,
            created_at,
            updated_at,
            pinned,
            favorite,
            locked,
            trashed,
            trashed_at,
            raw_body: body,
            file_name,
            file_size: meta.len(),
            disk_path: path.to_path_buf(),
            calendar_date,
            calendar_backup_of,
        })
    }

    fn write_stored(&self, note: &StoredNote) -> Result<(), String> {
        let trashed_at_str = note
            .trashed_at
            .as_deref()
            .map(quote_yaml)
            .unwrap_or_else(|| "null".to_string());
        let mut extra_frontmatter = String::new();
        if let Some(ref cd) = note.calendar_date {
            extra_frontmatter.push_str(&format!("\ncalendar_date: {}", quote_yaml(cd)));
        }
        if let Some(ref bo) = note.calendar_backup_of {
            extra_frontmatter.push_str(&format!("\ncalendar_backup_of: {}", quote_yaml(bo)));
        }
        let serialized = format!(
            "---\nid: {}\ntitle: {}\ncolor: {}\nicon: {}\ncreated_at: {}\nupdated_at: {}\npinned: {}\nfavorite: {}\nlocked: {}\ntrashed: {}\ntrashed_at: {}{}\n---\n{}",
            note.id,
            quote_yaml(&note.title),
            quote_yaml(&note.color),
            quote_yaml(&note.icon),
            quote_yaml(&note.created_at),
            quote_yaml(&note.updated_at),
            note.pinned,
            note.favorite,
            note.locked,
            note.trashed,
            trashed_at_str,
            extra_frontmatter,
            note.raw_body
        );
        atomic_write_bytes(&note.disk_path, serialized.as_bytes())
    }

    fn sync_calendar_backup(&self, note: &StoredNote) -> Result<(), String> {
        // Only primary (non-backup) calendar notes manage a backup copy in `Calendário`.
        if note.calendar_backup_of.is_some() {
            return Ok(());
        }
        let backup_id = format!("{CALENDAR_BACKUP_PREFIX}{}", note.id);
        let backup_path = self.note_disk_path(&backup_id, CALENDAR_FOLDER)?;

        let Some(ref cal_date) = note.calendar_date else {
            // Unlinked from calendar -> remove any stale backup copy
            if backup_path.exists() {
                let _ = fs::remove_file(&backup_path);
            }
            return Ok(());
        };

        if note.trashed {
            // A deleted note leaves the calendar too; restoring it recreates the copy.
            if backup_path.exists() {
                let _ = fs::remove_file(&backup_path);
                self.record_tombstone(&backup_id);
            }
            return Ok(());
        }

        if note.folder == CALENDAR_FOLDER {
            // Primary already lives in the Calendar folder; remove redundant backup if any.
            if backup_path.exists() {
                let _ = fs::remove_file(&backup_path);
            }
            return Ok(());
        }

        let backup = StoredNote {
            id: backup_id.clone(),
            title: note.title.clone(),
            folder: CALENDAR_FOLDER.to_string(),
            color: note.color.clone(),
            icon: note.icon.clone(),
            created_at: note.created_at.clone(),
            updated_at: note.updated_at.clone(),
            pinned: false,
            favorite: false,
            locked: note.locked,
            trashed: false,
            trashed_at: None,
            raw_body: note.raw_body.clone(),
            file_name: format!("{backup_id}.md"),
            file_size: note.raw_body.len() as u64,
            disk_path: backup_path,
            calendar_date: Some(cal_date.clone()),
            calendar_backup_of: Some(note.id.clone()),
        };
        self.clear_tombstone(&backup_id);
        self.write_stored(&backup)
    }

    fn load_all_stored(&self) -> Result<Vec<StoredNote>, String> {
        fs::create_dir_all(&self.dir)
            .map_err(|e| format!("Não foi possível ler pasta de notas: {e}"))?;
        let mut raw_notes = Vec::new();
        let mut folders = BTreeSet::new();
        self.walk_dir(&self.dir, "", 0, &mut raw_notes, &mut folders);

        // Deduplicate by note ID (in case an external folder sync moved a note across folders)
        let mut by_id: BTreeMap<String, StoredNote> = BTreeMap::new();
        for note in raw_notes {
            if let Some(existing) = by_id.get(&note.id) {
                if note.updated_at > existing.updated_at {
                    if existing.disk_path != note.disk_path && existing.disk_path.exists() {
                        let _ = fs::remove_file(&existing.disk_path);
                    }
                    by_id.insert(note.id.clone(), note);
                } else if note.disk_path != existing.disk_path && note.disk_path.exists() {
                    let _ = fs::remove_file(&note.disk_path);
                }
            } else {
                by_id.insert(note.id.clone(), note);
            }
        }

        let mut notes: Vec<StoredNote> = by_id.into_values().collect();
        notes.sort_by(|a, b| {
            b.pinned
                .cmp(&a.pinned)
                .then_with(|| b.updated_at.cmp(&a.updated_at))
        });
        Ok(notes)
    }

    /// Exports all stored notes as `SyncNoteRecord` items for delta sync comparison.
    pub fn load_all_sync_records(&self) -> Result<BTreeMap<String, SyncNoteRecord>, String> {
        let stored = self.load_all_stored()?;
        let mut map = BTreeMap::new();
        for n in stored {
            map.insert(
                n.id.clone(),
                SyncNoteRecord {
                    id: n.id,
                    title: n.title,
                    folder: n.folder,
                    color: n.color,
                    icon: n.icon,
                    created_at: n.created_at,
                    updated_at: n.updated_at,
                    pinned: n.pinned,
                    favorite: n.favorite,
                    locked: n.locked,
                    trashed: n.trashed,
                    trashed_at: n.trashed_at,
                    raw_body: n.raw_body,
                    calendar_date: n.calendar_date,
                    calendar_backup_of: n.calendar_backup_of,
                },
            );
        }
        Ok(map)
    }

    /// Writes or updates a note directly from a remote `SyncNoteRecord` during delta sync.
    /// Automatically cleans up the old path if the note's folder changed remotely.
    pub fn upsert_from_sync(&self, rec: &SyncNoteRecord) -> Result<(), String> {
        Self::validate_id(&rec.id)?;
        let normalized_folder =
            Self::normalize_folder(&rec.folder).unwrap_or_else(|_| String::new());
        let new_path = self.note_disk_path(&rec.id, &normalized_folder)?;

        let mut preserved_cal_date = rec.calendar_date.clone();
        let mut preserved_backup_of = rec.calendar_backup_of.clone();
        let mut color = rec.color.clone();
        let mut icon = rec.icon.clone();
        if let Ok(existing) = self.find_note_by_id(&rec.id) {
            // The server does not store these: keep what this device has
            if color.is_empty() {
                color = existing.color.clone();
            }
            if icon.is_empty() {
                icon = existing.icon.clone();
            }
            if preserved_cal_date.is_none() {
                preserved_cal_date = existing.calendar_date;
            }
            if preserved_backup_of.is_none() {
                preserved_backup_of = existing.calendar_backup_of;
            }
            if existing.disk_path != new_path && existing.disk_path.exists() {
                let _ = fs::remove_file(&existing.disk_path);
            }
        }

        let stored = StoredNote {
            id: rec.id.clone(),
            title: rec.title.clone(),
            folder: normalized_folder,
            color: sanitize_note_color(&color),
            icon: sanitize_note_icon(&icon),
            created_at: rec.created_at.clone(),
            updated_at: rec.updated_at.clone(),
            pinned: rec.pinned,
            favorite: rec.favorite,
            locked: rec.locked,
            trashed: rec.trashed,
            trashed_at: rec.trashed_at.clone(),
            raw_body: rec.raw_body.clone(),
            file_name: format!("{}.md", rec.id),
            file_size: rec.raw_body.len() as u64,
            disk_path: new_path,
            calendar_date: preserved_cal_date,
            calendar_backup_of: preserved_backup_of,
        };
        self.write_stored(&stored)?;
        let _ = self.sync_calendar_backup(&stored);
        Ok(())
    }

    /// Creates a conflict backup note when two devices edited the same note offline.
    pub fn save_conflict_copy(&self, losing: &SyncNoteRecord) -> Result<String, String> {
        let normalized_folder =
            Self::normalize_folder(&losing.folder).unwrap_or_else(|_| String::new());
        let conflict_id = generate_note_id();
        let disk_path = self.note_disk_path(&conflict_id, &normalized_folder)?;
        let base_title = if losing.title.trim().is_empty() {
            "Nota sem título"
        } else {
            losing.title.trim()
        };
        let conflict_title = format!("{base_title} (conflito)");
        let now = Utc::now().to_rfc3339();

        let stored = StoredNote {
            id: conflict_id.clone(),
            title: conflict_title,
            folder: normalized_folder,
            color: sanitize_note_color(&losing.color),
            icon: sanitize_note_icon(&losing.icon),
            created_at: losing.created_at.clone(),
            updated_at: now,
            pinned: losing.pinned,
            favorite: losing.favorite,
            locked: losing.locked,
            trashed: false,
            trashed_at: None,
            raw_body: losing.raw_body.clone(),
            file_name: format!("{conflict_id}.md"),
            file_size: losing.raw_body.len() as u64,
            disk_path,
            calendar_date: None,
            calendar_backup_of: None,
        };
        self.write_stored(&stored)?;
        Ok(conflict_id)
    }

    /// Removes a local note file when a remote tombstone arrives (without recording a new local tombstone).
    pub fn remove_from_sync(&self, id: &str) -> Result<(), String> {
        Self::validate_id(id)?;
        if let Ok(stored) = self.find_note_by_id(id) {
            if stored.disk_path.exists() {
                let _ = fs::remove_file(&stored.disk_path);
            }
        }
        Ok(())
    }

    pub fn list_folders(&self) -> Result<Vec<String>, String> {
        fs::create_dir_all(&self.dir)
            .map_err(|e| format!("Não foi possível ler pastas locais: {e}"))?;
        let mut notes = Vec::new();
        let mut folders = BTreeSet::new();
        self.walk_dir(&self.dir, "", 0, &mut notes, &mut folders);
        Ok(folders.into_iter().collect())
    }

    pub fn create_folder(&self, raw_folder: &str) -> Result<String, String> {
        let normalized = Self::normalize_folder(raw_folder)?;
        if normalized.is_empty() {
            return Err("Digite um nome para a pasta.".to_string());
        }
        let target = self.folder_disk_path(&normalized);
        fs::create_dir_all(&target)
            .map_err(|e| format!("Não foi possível criar a pasta local: {e}"))?;
        Ok(normalized)
    }

    pub fn rename_folder(&self, old_raw: &str, new_raw: &str) -> Result<(String, String), String> {
        let old_norm = Self::normalize_folder(old_raw)?;
        let new_norm = Self::normalize_folder(new_raw)?;
        if old_norm.is_empty() || new_norm.is_empty() {
            return Err("Nome de pasta inválido.".to_string());
        }
        if old_norm == new_norm {
            return Ok((old_norm, new_norm));
        }
        let old_path = self.folder_disk_path(&old_norm);
        if !old_path.exists() {
            return Err("Pasta de origem não encontrada.".to_string());
        }
        let new_path = self.folder_disk_path(&new_norm);
        if new_path.exists() {
            return Err("Já existe uma pasta com esse nome.".to_string());
        }
        if let Some(parent) = new_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Não foi possível preparar a pasta de destino: {e}"))?;
        }
        fs::rename(&old_path, &new_path)
            .map_err(|e| format!("Não foi possível renomear a pasta: {e}"))?;
        Ok((old_norm, new_norm))
    }

    pub fn delete_folder(&self, raw_folder: &str) -> Result<String, String> {
        let normalized = Self::normalize_folder(raw_folder)?;
        if normalized.is_empty() {
            return Err("Não é possível excluir a pasta raiz.".to_string());
        }
        let target = self.folder_disk_path(&normalized);
        if !target.exists() {
            return Ok(normalized);
        }
        let stored = self.load_all_stored()?;
        let prefix = format!("{normalized}/");
        for note in stored {
            if note.folder == normalized || note.folder.starts_with(&prefix) {
                let _ = self.move_note_to_folder(&note.id, "");
            }
        }
        fs::remove_dir_all(&target)
            .map_err(|e| format!("Não foi possível remover a pasta: {e}"))?;
        Ok(normalized)
    }

    pub fn move_note_to_folder(&self, id: &str, raw_folder: &str) -> Result<NoteMeta, String> {
        let normalized = Self::normalize_folder(raw_folder)?;
        let mut stored = self.find_note_by_id(id)?;
        if stored.folder == normalized {
            return Ok(stored_to_meta(stored));
        }

        let new_path = self.note_disk_path(&stored.id, &normalized)?;
        let old_path = stored.disk_path.clone();
        stored.folder = normalized;
        stored.disk_path = new_path;
        stored.updated_at = Utc::now().to_rfc3339();
        self.write_stored(&stored)?;

        if old_path != stored.disk_path && old_path.exists() {
            let _ = fs::remove_file(old_path);
        }
        let _ = self.sync_calendar_backup(&stored);
        Ok(stored_to_meta(stored))
    }

    pub fn list_meta(&self) -> Result<Vec<NoteMeta>, String> {
        let stored = self.load_all_stored()?;
        Ok(stored.into_iter().map(stored_to_meta).collect())
    }

    pub fn ensure_welcome_note_if_empty(&self) -> Result<(), String> {
        let existing = self.load_all_stored()?;
        if !existing.is_empty() {
            return Ok(());
        }
        let now = Utc::now().to_rfc3339();
        let id = generate_note_id();
        let disk_path = self.note_disk_path(&id, "")?;
        let body = "Escreva livremente. Tudo aqui fica salvo localmente como arquivos Markdown simples no seu computador.\n\n## Captura rápida\n- Pressione o atalho global configurado para abrir o Vinco em qualquer tela e começar a digitar na hora.\n- Pressione **Esc** para ocultar e voltar ao que estava fazendo.\n- Dê **dois cliques** no espaço em branco da barra lateral para criar uma nota nova na hora.\n\n## Privacidade e personalização\n- Nenhuma conta, nenhuma nuvem obrigatória, zero telemetria.\n- Organize notas em pastas locais reais e personalize temas e cores em **Configurações (Ctrl + ,)**.\n";
        let note = StoredNote {
            id: id.clone(),
            title: "Bem-vindo ao Vinco".to_string(),
            folder: String::new(),
            color: String::new(),
            icon: "📌".to_string(),
            created_at: now.clone(),
            updated_at: now,
            pinned: true,
            favorite: false,
            locked: false,
            trashed: false,
            trashed_at: None,
            raw_body: body.to_string(),
            file_name: format!("{id}.md"),
            file_size: 0,
            disk_path,
            calendar_date: None,
            calendar_backup_of: None,
        };
        self.write_stored(&note)
    }

    pub fn get_note(&self, id: &str, vault_key: Option<&str>) -> Result<NoteFull, String> {
        let stored = self.find_note_by_id(id)?;

        if stored.locked {
            if let Some(pass) = vault_key {
                if let Ok(decrypted) = crypto::decrypt_text(pass, &stored.raw_body) {
                    return Ok(NoteFull {
                        id: stored.id,
                        title: stored.title,
                        folder: stored.folder,
                        color: stored.color,
                        icon: stored.icon,
                        content: decrypted,
                        created_at: stored.created_at,
                        updated_at: stored.updated_at,
                        pinned: stored.pinned,
                        favorite: stored.favorite,
                        locked: true,
                        unlocked: true,
                        trashed: stored.trashed,
                        trashed_at: stored.trashed_at,
                        file_name: stored.file_name,
                        calendar_date: stored.calendar_date,
                        calendar_backup_of: stored.calendar_backup_of,
                    });
                }
            }
            return Ok(NoteFull {
                id: stored.id,
                title: stored.title,
                folder: stored.folder,
                color: stored.color,
                icon: stored.icon,
                content: String::new(),
                created_at: stored.created_at,
                updated_at: stored.updated_at,
                pinned: stored.pinned,
                favorite: stored.favorite,
                locked: true,
                unlocked: false,
                trashed: stored.trashed,
                trashed_at: stored.trashed_at,
                file_name: stored.file_name,
                calendar_date: stored.calendar_date,
                calendar_backup_of: stored.calendar_backup_of,
            });
        }

        Ok(NoteFull {
            id: stored.id,
            title: stored.title,
            folder: stored.folder,
            color: stored.color,
            icon: stored.icon,
            content: stored.raw_body,
            created_at: stored.created_at,
            updated_at: stored.updated_at,
            pinned: stored.pinned,
            favorite: stored.favorite,
            locked: false,
            unlocked: true,
            trashed: stored.trashed,
            trashed_at: stored.trashed_at,
            file_name: stored.file_name,
            calendar_date: stored.calendar_date,
            calendar_backup_of: stored.calendar_backup_of,
        })
    }

    pub fn get_note_properties(
        &self,
        id: &str,
        vault_key: Option<&str>,
    ) -> Result<NoteProperties, String> {
        let stored = self.find_note_by_id(id)?;
        let (unlocked, plain_opt) = if stored.locked {
            match vault_key.and_then(|k| crypto::decrypt_text(k, &stored.raw_body).ok()) {
                Some(txt) => (true, Some(txt)),
                None => (false, None),
            }
        } else {
            (true, Some(stored.raw_body.clone()))
        };

        let (word_count, char_count, line_count, paragraph_count, tasks_done, tasks_total) =
            if let Some(txt) = plain_opt {
                let words = count_words(&txt);
                let chars = txt.chars().count();
                let lines = if txt.is_empty() { 0 } else { txt.lines().count() };
                let paragraphs = txt
                    .split("\n\n")
                    .filter(|p| !p.trim().is_empty())
                    .count();
                let mut done = 0usize;
                let mut total = 0usize;
                for l in txt.lines() {
                    let t = l.trim_start();
                    if t.starts_with("- [x] ")
                        || t.starts_with("- [X] ")
                        || t.starts_with("* [x] ")
                        || t.starts_with("* [X] ")
                    {
                        total += 1;
                        done += 1;
                    } else if t.starts_with("- [ ] ") || t.starts_with("* [ ] ") {
                        total += 1;
                    }
                }
                (words, chars, lines, paragraphs, done, total)
            } else {
                (0, 0, 0, 0, 0, 0)
            };

        Ok(NoteProperties {
            id: stored.id,
            title: if stored.title.trim().is_empty() {
                "Nota sem título".to_string()
            } else {
                stored.title
            },
            folder: stored.folder,
            color: stored.color,
            icon: stored.icon,
            file_name: stored.file_name,
            disk_path: stored.disk_path.to_string_lossy().into_owned(),
            file_size: stored.file_size,
            created_at: stored.created_at,
            updated_at: stored.updated_at,
            pinned: stored.pinned,
            favorite: stored.favorite,
            locked: stored.locked,
            unlocked,
            trashed: stored.trashed,
            word_count,
            char_count,
            line_count,
            paragraph_count,
            tasks_done,
            tasks_total,
            calendar_date: stored.calendar_date,
            calendar_backup_of: stored.calendar_backup_of,
        })
    }

    pub fn note_disk_path_by_id(&self, id: &str) -> Result<PathBuf, String> {
        let stored = self.find_note_by_id(id)?;
        Ok(stored.disk_path)
    }

    pub fn create_note(
        &self,
        initial_title: Option<String>,
        initial_content: Option<String>,
        folder: Option<String>,
    ) -> Result<NoteFull, String> {
        self.create_note_with_calendar(initial_title, initial_content, folder, None)
    }

    pub fn create_note_with_calendar(
        &self,
        initial_title: Option<String>,
        initial_content: Option<String>,
        folder: Option<String>,
        calendar_date: Option<String>,
    ) -> Result<NoteFull, String> {
        let normalized_folder = Self::normalize_folder(folder.as_deref().unwrap_or(""))?;
        let normalized_date = calendar_date
            .as_deref()
            .and_then(normalize_calendar_date);
        let now = Utc::now().to_rfc3339();
        let id = generate_note_id();
        let content = initial_content.unwrap_or_default();
        let title = initial_title
            .filter(|t| !t.trim().is_empty())
            .unwrap_or_else(|| derive_title(&content));
        let disk_path = self.note_disk_path(&id, &normalized_folder)?;

        let stored = StoredNote {
            id: id.clone(),
            title: title.clone(),
            folder: normalized_folder.clone(),
            color: String::new(),
            icon: String::new(),
            created_at: now.clone(),
            updated_at: now.clone(),
            pinned: false,
            favorite: false,
            locked: false,
            trashed: false,
            trashed_at: None,
            raw_body: content.clone(),
            file_name: format!("{id}.md"),
            file_size: 0,
            disk_path,
            calendar_date: normalized_date.clone(),
            calendar_backup_of: None,
        };
        self.write_stored(&stored)?;
        let _ = self.sync_calendar_backup(&stored);

        Ok(NoteFull {
            id,
            title,
            folder: normalized_folder,
            color: String::new(),
            icon: String::new(),
            content,
            created_at: now.clone(),
            updated_at: now,
            pinned: false,
            favorite: false,
            locked: false,
            unlocked: true,
            trashed: false,
            trashed_at: None,
            file_name: stored.file_name,
            calendar_date: normalized_date,
            calendar_backup_of: None,
        })
    }

    pub fn set_calendar_date(
        &self,
        id: &str,
        raw_date: Option<&str>,
    ) -> Result<NoteMeta, String> {
        let mut stored = self.find_note_by_id(id)?;
        stored.calendar_date = raw_date.and_then(normalize_calendar_date);
        stored.updated_at = Utc::now().to_rfc3339();
        self.write_stored(&stored)?;
        let _ = self.sync_calendar_backup(&stored);
        Ok(stored_to_meta(stored))
    }

    pub fn save_note(
        &self,
        id: &str,
        title: String,
        content: String,
        vault_key: Option<&str>,
    ) -> Result<NoteMeta, String> {
        let mut stored = self.find_note_by_id(id)?;

        let clean_title = if title.trim().is_empty() {
            derive_title(&content)
        } else {
            title.trim().chars().take(160).collect()
        };

        // Avoid unnecessary disk writes & timestamp bumps if nothing changed
        if !stored.locked && stored.title == clean_title && stored.raw_body == content {
            return Ok(stored_to_meta(stored));
        }

        let raw_body = if stored.locked {
            let pass = vault_key.ok_or_else(|| {
                "Desbloqueie a nota antes de editar o conteúdo protegido.".to_string()
            })?;
            if let Ok(existing_plain) = crypto::decrypt_text(pass, &stored.raw_body) {
                if stored.title == clean_title && existing_plain == content {
                    let mut meta = stored_to_meta(stored);
                    meta.word_count = count_words(&content);
                    meta.char_count = content.chars().count();
                    return Ok(meta);
                }
            }
            crypto::encrypt_text(pass, &content)?
        } else {
            content.clone()
        };

        stored.title = clean_title;
        stored.updated_at = Utc::now().to_rfc3339();
        stored.raw_body = raw_body;

        self.write_stored(&stored)?;
        let _ = self.sync_calendar_backup(&stored);

        let mut meta = stored_to_meta(stored);
        if meta.locked {
            meta.word_count = count_words(&content);
            meta.char_count = content.chars().count();
        }
        Ok(meta)
    }

    pub fn set_pinned(&self, id: &str, pinned: bool) -> Result<NoteMeta, String> {
        let mut stored = self.find_note_by_id(id)?;
        if pinned && !stored.pinned {
            let active_pinned = self
                .load_all_stored()
                .map(|all| {
                    all.iter()
                        .filter(|n| !n.trashed && n.pinned && n.id != id)
                        .count()
                })
                .unwrap_or(0);
            if active_pinned >= 6 {
                return Err(
                    "Limite máximo de 6 notas fixadas nos blocos de destaque atingido."
                        .to_string(),
                );
            }
        }
        stored.pinned = pinned;
        stored.updated_at = Utc::now().to_rfc3339();
        self.write_stored(&stored)?;
        Ok(stored_to_meta(stored))
    }

    pub fn set_favorite(&self, id: &str, favorite: bool) -> Result<NoteMeta, String> {
        let mut stored = self.find_note_by_id(id)?;
        stored.favorite = favorite;
        stored.updated_at = Utc::now().to_rfc3339();
        self.write_stored(&stored)?;
        Ok(stored_to_meta(stored))
    }

    pub fn set_color(&self, id: &str, raw_color: &str) -> Result<NoteMeta, String> {
        let mut stored = self.find_note_by_id(id)?;
        stored.color = sanitize_note_color(raw_color);
        stored.updated_at = Utc::now().to_rfc3339();
        self.write_stored(&stored)?;
        Ok(stored_to_meta(stored))
    }

    pub fn set_icon(&self, id: &str, raw_icon: &str) -> Result<NoteMeta, String> {
        let mut stored = self.find_note_by_id(id)?;
        stored.icon = sanitize_note_icon(raw_icon);
        stored.updated_at = Utc::now().to_rfc3339();
        self.write_stored(&stored)?;
        Ok(stored_to_meta(stored))
    }

    pub fn set_trashed(&self, id: &str, trashed: bool) -> Result<NoteMeta, String> {
        let mut stored = self.find_note_by_id(id)?;
        stored.trashed = trashed;
        let now = Utc::now().to_rfc3339();
        stored.trashed_at = if trashed { Some(now.clone()) } else { None };
        stored.updated_at = now;
        if trashed {
            stored.pinned = false;
        }
        self.write_stored(&stored)?;
        // The calendar copy follows the note into and out of the trash
        self.sync_calendar_backup(&stored)?;
        Ok(stored_to_meta(stored))
    }

    /// Removes the note, its calendar copy and the attachments nothing else uses.
    pub fn delete_permanently(&self, id: &str) -> Result<(), String> {
        Self::validate_id(id)?;
        let mut bodies = Vec::new();
        if let Ok(stored) = self.find_note_by_id(id) {
            if stored.disk_path.exists() {
                fs::remove_file(&stored.disk_path)
                    .map_err(|e| format!("Não foi possível excluir a nota permanentemente: {e}"))?;
            }
            bodies.push(stored.raw_body);
        }
        self.record_tombstone(id);

        let backup_id = format!("{CALENDAR_BACKUP_PREFIX}{id}");
        if let Ok(backup) = self.find_note_by_id(&backup_id) {
            if backup.disk_path.exists() {
                let _ = fs::remove_file(&backup.disk_path);
            }
            self.record_tombstone(&backup_id);
            bodies.push(backup.raw_body);
        }
        self.remove_orphaned_attachments(&bodies);
        Ok(())
    }

    /// An encrypted note hides which files it references, so while any remains
    /// every attachment is kept.
    fn remove_orphaned_attachments(&self, bodies: &[String]) {
        const PREFIX: &str = "folio://localhost/attachments/";
        let Ok(remaining) = self.load_all_stored() else {
            return;
        };
        if remaining.iter().any(|n| n.locked) {
            return;
        }
        for body in bodies {
            for part in body.split(PREFIX).skip(1) {
                let id: String = part
                    .chars()
                    .take_while(|c| c.is_ascii_alphanumeric() || *c == '.')
                    .collect();
                if Self::validate_attachment_id(&id).is_ok() {
                    let _ = self.delete_attachment_if_unused(&id);
                }
            }
        }
    }

    pub fn empty_trash(&self) -> Result<usize, String> {
        let mut removed = 0;
        for note in self.load_all_stored()? {
            if note.trashed && self.delete_permanently(&note.id).is_ok() {
                removed += 1;
            }
        }
        Ok(removed)
    }

    pub fn duplicate_note(&self, id: &str, vault_key: Option<&str>) -> Result<NoteFull, String> {
        let original = self.get_note(id, vault_key)?;
        if original.locked && !original.unlocked {
            return Err("Desbloqueie a nota antes de duplicar.".to_string());
        }
        let copy_title = if original.title.is_empty() {
            "Cópia de nota".to_string()
        } else {
            format!("{} (cópia)", original.title)
        };
        self.create_note(Some(copy_title), Some(original.content), Some(original.folder))
    }

    pub fn lock_note(&self, id: &str, password: &str) -> Result<NoteMeta, String> {
        let mut stored = self.find_note_by_id(id)?;
        if stored.locked {
            return Ok(stored_to_meta(stored));
        }
        let encrypted = crypto::encrypt_text(password, &stored.raw_body)?;
        stored.locked = true;
        stored.raw_body = encrypted;
        stored.updated_at = Utc::now().to_rfc3339();
        self.write_stored(&stored)?;
        Ok(stored_to_meta(stored))
    }

    pub fn unlock_permanently(&self, id: &str, password: &str) -> Result<NoteFull, String> {
        let mut stored = self.find_note_by_id(id)?;
        if !stored.locked {
            return self.get_note(id, Some(password));
        }
        let decrypted = crypto::decrypt_text(password, &stored.raw_body)?;
        stored.locked = false;
        stored.raw_body = decrypted.clone();
        stored.updated_at = Utc::now().to_rfc3339();
        self.write_stored(&stored)?;
        Ok(NoteFull {
            id: stored.id,
            title: stored.title,
            folder: stored.folder,
            color: stored.color,
            icon: stored.icon,
            content: decrypted,
            created_at: stored.created_at,
            updated_at: stored.updated_at,
            pinned: stored.pinned,
            favorite: stored.favorite,
            locked: false,
            unlocked: true,
            trashed: stored.trashed,
            trashed_at: stored.trashed_at,
            file_name: stored.file_name,
            calendar_date: stored.calendar_date,
            calendar_backup_of: stored.calendar_backup_of,
        })
    }

    pub fn reencrypt_all_locked(&self, old_pass: &str, new_pass: &str) -> Result<usize, String> {
        let stored = self.load_all_stored()?;
        let mut count = 0;
        let now = Utc::now().to_rfc3339();
        for mut note in stored {
            if note.locked {
                let plain = crypto::decrypt_text(old_pass, &note.raw_body)?;
                note.raw_body = crypto::encrypt_text(new_pass, &plain)?;
                note.updated_at = now.clone();
                self.write_stored(&note)?;
                count += 1;
            }
        }
        Ok(count)
    }

    pub fn has_any_locked_notes(&self) -> bool {
        self.load_all_stored()
            .map(|notes| notes.iter().any(|n| n.locked))
            .unwrap_or(false)
    }

    pub fn stats(&self) -> Result<StorageStats, String> {
        let stored = self.load_all_stored()?;
        let mut pinned_notes = 0;
        let mut favorite_notes = 0;
        let mut locked_notes = 0;
        let mut trashed_notes = 0;
        let mut total_bytes = 0;
        let mut active = 0;

        for n in &stored {
            total_bytes += n.file_size;
            if n.trashed {
                trashed_notes += 1;
            } else {
                active += 1;
                if n.pinned {
                    pinned_notes += 1;
                }
                if n.favorite {
                    favorite_notes += 1;
                }
                if n.locked {
                    locked_notes += 1;
                }
            }
        }

        Ok(StorageStats {
            path: self.dir.to_string_lossy().into_owned(),
            total_notes: active,
            pinned_notes,
            favorite_notes,
            locked_notes,
            trashed_notes,
            total_bytes,
        })
    }

    pub fn export_all_json(&self) -> Result<String, String> {
        let stored = self.load_all_stored()?;
        #[derive(Serialize)]
        struct ExportItem {
            id: String,
            title: String,
            folder: String,
            created_at: String,
            updated_at: String,
            pinned: bool,
            favorite: bool,
            locked: bool,
            trashed: bool,
            content: String,
        }
        let items: Vec<ExportItem> = stored
            .into_iter()
            .map(|n| ExportItem {
                id: n.id,
                title: n.title,
                folder: n.folder,
                created_at: n.created_at,
                updated_at: n.updated_at,
                pinned: n.pinned,
                favorite: n.favorite,
                locked: n.locked,
                trashed: n.trashed,
                content: n.raw_body,
            })
            .collect();
        serde_json::to_string_pretty(&items)
            .map_err(|e| format!("Erro ao gerar backup JSON: {e}"))
    }
}

pub fn normalize_calendar_date(raw: &str) -> Option<String> {
    let s = raw.trim();
    if s.len() != 10 {
        return None;
    }
    let bytes = s.as_bytes();
    if bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    let y: u32 = s[0..4].parse().ok()?;
    let m: u32 = s[5..7].parse().ok()?;
    let d: u32 = s[8..10].parse().ok()?;
    if !(1900..=2999).contains(&y) || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    Some(format!("{y:04}-{m:02}-{d:02}"))
}

pub fn sanitize_note_color(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "default" || trimmed == "none" {
        return String::new();
    }
    if matches!(
        trimmed,
        "amber" | "emerald" | "sky" | "violet" | "rose" | "coral" | "slate"
    ) {
        return trimmed.to_string();
    }
    if crate::config::is_hex_color(trimmed) {
        return trimmed.to_uppercase();
    }
    String::new()
}

pub fn sanitize_note_icon(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "none" || trimmed == "default" {
        return String::new();
    }
    trimmed.chars().take(36).collect()
}

pub fn sanitize_attachment_display_name(raw: &str) -> String {
    let base = Path::new(raw.trim())
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("anexo");
    let cleaned: String = base
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' | '\0' | '[' | ']' | '(' | ')'))
        .take(120)
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        "anexo.bin".to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn classify_attachment_ext(ext: &str) -> Result<(&'static str, &'static str, u64), String> {
    match ext.to_ascii_lowercase().as_str() {
        "webp" => Ok(("image", "image/webp", MAX_IMAGE_BYTES)),
        "png" => Ok(("image", "image/png", MAX_IMAGE_BYTES)),
        "jpg" | "jpeg" => Ok(("image", "image/jpeg", MAX_IMAGE_BYTES)),
        "gif" => Ok(("image", "image/gif", MAX_IMAGE_BYTES)),
        "svg" => Ok(("image", "image/svg+xml", MAX_IMAGE_BYTES)),
        "bmp" => Ok(("image", "image/bmp", MAX_IMAGE_BYTES)),
        "mp4" | "m4v" => Ok(("video", "video/mp4", MAX_VIDEO_BYTES)),
        "webm" => Ok(("video", "video/webm", MAX_VIDEO_BYTES)),
        "mov" => Ok(("video", "video/quicktime", MAX_VIDEO_BYTES)),
        "mkv" => Ok(("video", "video/x-matroska", MAX_VIDEO_BYTES)),
        "avi" => Ok(("video", "video/x-msvideo", MAX_VIDEO_BYTES)),
        "ogv" => Ok(("video", "video/ogg", MAX_VIDEO_BYTES)),
        "pdf" => Ok(("pdf", "application/pdf", MAX_DOC_BYTES)),
        "mp3" => Ok(("audio", "audio/mpeg", MAX_AUDIO_BYTES)),
        "m4a" => Ok(("audio", "audio/mp4", MAX_AUDIO_BYTES)),
        "wav" => Ok(("audio", "audio/wav", MAX_AUDIO_BYTES)),
        "ogg" => Ok(("audio", "audio/ogg", MAX_AUDIO_BYTES)),
        "aac" => Ok(("audio", "audio/aac", MAX_AUDIO_BYTES)),
        "flac" => Ok(("audio", "audio/flac", MAX_AUDIO_BYTES)),
        "txt" | "log" | "ini" | "toml" => Ok(("file", "text/plain; charset=utf-8", MAX_DOC_BYTES)),
        "csv" => Ok(("file", "text/csv; charset=utf-8", MAX_DOC_BYTES)),
        "md" => Ok(("file", "text/markdown; charset=utf-8", MAX_DOC_BYTES)),
        "json" => Ok(("file", "application/json; charset=utf-8", MAX_DOC_BYTES)),
        "xml" | "html" | "htm" | "yml" | "yaml" | "js" | "ts" | "py" | "rs" | "css" | "sql" => {
            Ok(("file", "text/plain; charset=utf-8", MAX_DOC_BYTES))
        }
        "doc" => Ok(("file", "application/msword", MAX_DOC_BYTES)),
        "docx" => Ok((
            "file",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            MAX_DOC_BYTES,
        )),
        "xls" => Ok(("file", "application/vnd.ms-excel", MAX_DOC_BYTES)),
        "xlsx" => Ok((
            "file",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            MAX_DOC_BYTES,
        )),
        "ppt" => Ok(("file", "application/vnd.ms-powerpoint", MAX_DOC_BYTES)),
        "pptx" => Ok((
            "file",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            MAX_DOC_BYTES,
        )),
        "rtf" => Ok(("file", "application/rtf", MAX_DOC_BYTES)),
        "odt" => Ok(("file", "application/vnd.oasis.opendocument.text", MAX_DOC_BYTES)),
        "zip" => Ok(("file", "application/zip", MAX_DOC_BYTES)),
        _ => Err(format!(
            "Formato de arquivo não suportado (.{ext}). Use imagens (WebP/PNG/JPG/GIF/SVG), vídeos (MP4/WebM/MOV/MKV), PDF, documentos (DOCX/XLSX/PPTX/TXT/CSV/MD/JSON/ZIP) ou áudios (MP3/M4A/WAV/OGG/AAC/FLAC)."
        )),
    }
}

pub fn mime_for_attachment_id(id: &str) -> &'static str {
    let ext = Path::new(id)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");
    classify_attachment_ext(ext)
        .map(|(_, mime, _)| mime)
        .unwrap_or("application/octet-stream")
}

pub fn generate_note_id() -> String {
    let date = Utc::now().format("%Y%m%d");
    let short = &uuid::Uuid::new_v4().simple().to_string()[..8];
    format!("{date}_{short}")
}

fn strip_folio_ink(content: &str) -> (&str, bool) {
    if let Some(pos) = content.rfind("<!-- folio-ink:v1:") {
        let has_strokes = content[pos..].contains("\"pts\":");
        return (content[..pos].trim_end(), has_strokes);
    }
    (content, false)
}

fn strip_inline_html_tags(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut in_tag = false;
    for ch in line.chars() {
        if ch == '<' {
            in_tag = true;
            continue;
        }
        if ch == '>' && in_tag {
            in_tag = false;
            continue;
        }
        if !in_tag {
            out.push(ch);
        }
    }
    out
}

fn stored_to_meta(n: StoredNote) -> NoteMeta {
    let (excerpt, word_count, char_count) = if n.locked {
        ("Conteúdo criptografado localmente".to_string(), 0, 0)
    } else {
        let (clean_body, _) = strip_folio_ink(&n.raw_body);
        (
            build_excerpt(&n.raw_body, &n.title),
            count_words(clean_body),
            clean_body.chars().count(),
        )
    };

    NoteMeta {
        id: n.id,
        title: if n.title.trim().is_empty() {
            "Nota sem título".to_string()
        } else {
            n.title
        },
        folder: n.folder,
        color: n.color,
        icon: n.icon,
        excerpt,
        created_at: n.created_at,
        updated_at: n.updated_at,
        pinned: n.pinned,
        favorite: n.favorite,
        locked: n.locked,
        trashed: n.trashed,
        trashed_at: n.trashed_at,
        word_count,
        char_count,
        file_name: n.file_name,
        calendar_date: n.calendar_date,
        calendar_backup_of: n.calendar_backup_of,
    }
}

const TABLE_MARK: &str = "▦ Tabela";

fn is_table_row(line: &str) -> bool {
    let t = line.trim();
    t.len() > 1 && t.starts_with('|') && t.ends_with('|')
}

fn is_table_divider(line: &str) -> bool {
    is_table_row(line)
        && line.contains("---")
        && line.trim().chars().all(|c| matches!(c, '|' | '-' | ':' | ' ' | '\t'))
}

/// Each Markdown table becomes one line naming its columns, for titles and excerpts.
fn collapse_tables(body: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut lines = body.lines().peekable();
    while let Some(line) = lines.next() {
        if !is_table_row(line) || !lines.peek().is_some_and(|next| is_table_divider(next)) {
            out.push(line.to_string());
            continue;
        }
        let row = line.trim();
        let names: Vec<String> = row[1..row.len() - 1]
            .split('|')
            .map(|cell| strip_inline_html_tags(cell).trim().to_string())
            .filter(|cell| !cell.is_empty())
            .collect();
        out.push(if names.is_empty() {
            TABLE_MARK.to_string()
        } else {
            format!("{TABLE_MARK} · {}", names.join(", "))
        });
        while lines.peek().is_some_and(|next| is_table_row(next)) {
            lines.next();
        }
    }
    out
}

fn derive_title(content: &str) -> String {
    let (clean_body, has_ink) = strip_folio_ink(content);
    for line in collapse_tables(clean_body) {
        let plain = strip_inline_html_tags(&line);
        if plain.starts_with(TABLE_MARK) {
            return "Tabela".to_string();
        }
        let trimmed = plain
            .trim()
            .trim_start_matches('#')
            .trim_start_matches('-')
            .trim_start_matches('*')
            .trim();
        if !trimmed.is_empty() {
            return trimmed.chars().take(80).collect();
        }
    }
    if has_ink {
        "Desenho livre".to_string()
    } else {
        "Nota sem título".to_string()
    }
}

fn build_excerpt(content: &str, title: &str) -> String {
    let (clean_body, has_ink) = strip_folio_ink(content);
    let mut collected = Vec::new();
    let title_norm = title.trim().to_lowercase();
    for line in collapse_tables(clean_body) {
        let plain = strip_inline_html_tags(&line);
        let clean = plain
            .trim()
            .trim_start_matches('#')
            .trim_start_matches("- [ ]")
            .trim_start_matches("- [x]")
            .trim_start_matches("- [X]")
            .trim_start_matches('-')
            .trim_start_matches('*')
            .trim_start_matches('>')
            .trim();
        if clean.is_empty() {
            continue;
        }
        if collected.is_empty() && clean.to_lowercase() == title_norm {
            continue;
        }
        collected.push(clean.to_string());
        if collected.len() >= 2 {
            break;
        }
    }
    let joined = collected.join(" ");
    if joined.is_empty() {
        if has_ink {
            "Desenho na nota".to_string()
        } else {
            "Sem texto adicional".to_string()
        }
    } else {
        joined.chars().take(120).collect()
    }
}

fn count_words(content: &str) -> usize {
    content.split_whitespace().count()
}

fn split_frontmatter(raw: &str) -> (Option<&str>, String) {
    let normalized = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    if let Some(rest) = normalized
        .strip_prefix("---\r\n")
        .or_else(|| normalized.strip_prefix("---\n"))
    {
        if let Some(pos) = rest.find("\n---\r\n") {
            return (Some(&rest[..pos]), rest[pos + 6..].to_string());
        }
        if let Some(pos) = rest.find("\n---\n") {
            return (Some(&rest[..pos]), rest[pos + 5..].to_string());
        }
        if let Some(pos) = rest.find("\r\n---\r\n") {
            return (Some(&rest[..pos]), rest[pos + 7..].to_string());
        }
        if let Some(pos) = rest.find("\r\n---\n") {
            return (Some(&rest[..pos]), rest[pos + 6..].to_string());
        }
    }
    (None, normalized.to_string())
}

fn quote_yaml(val: &str) -> String {
    let escaped = val
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\n', " ")
        .replace('\r', "");
    format!("\"{escaped}\"")
}

fn unquote_yaml(val: &str) -> String {
    if val.len() >= 2 && val.starts_with('"') && val.ends_with('"') {
        val[1..val.len() - 1]
            .replace("\\\"", "\"")
            .replace("\\\\", "\\")
    } else {
        val.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_storage() -> (NoteStorage, PathBuf) {
        let dir =
            std::env::temp_dir().join(format!("folio_test_{}", uuid::Uuid::new_v4().simple()));
        let storage = NoteStorage::new(dir.clone()).expect("storage");
        (storage, dir)
    }

    #[test]
    fn tables_are_summarised_in_titles_and_excerpts() {
        let body = "<!-- folio-table:{\"kind\":\"tasks\"} -->\n|  | Tarefa | Prazo |\n| --- | --- | --- |\n| [ ] | a | b |\n\nfim";
        assert_eq!(derive_title(body), "Tabela");
        assert_eq!(build_excerpt(body, "Tabela"), "▦ Tabela · Tarefa, Prazo fim");
    }

    #[test]
    fn crud_trash_and_encryption_lifecycle() {
        let (storage, dir) = temp_storage();

        let created = storage
            .create_note(
                Some("Reunião".to_string()),
                Some("Pauta inicial".to_string()),
                None,
            )
            .expect("create");
        assert_eq!(created.title, "Reunião");
        assert_eq!(created.folder, "");

        let meta = storage
            .save_note(
                &created.id,
                "Reunião Q4".to_string(),
                "Item 1\nItem 2".to_string(),
                None,
            )
            .expect("save");
        assert_eq!(meta.word_count, 4);

        let locked_meta = storage.lock_note(&created.id, "cofre2026").expect("lock");
        assert!(locked_meta.locked);
        assert_eq!(locked_meta.excerpt, "Conteúdo criptografado localmente");

        let disk = fs::read_to_string(dir.join(format!("{}.md", created.id))).expect("read disk");
        assert!(!disk.contains("Item 1"));

        let masked = storage.get_note(&created.id, None).expect("masked");
        assert!(masked.locked && !masked.unlocked && masked.content.is_empty());

        let opened = storage
            .get_note(&created.id, Some("cofre2026"))
            .expect("opened");
        assert!(opened.unlocked && opened.content == "Item 1\nItem 2");

        assert!(storage.get_note("../config", None).is_err());
        assert!(storage.delete_permanently("..\\windows").is_err());

        storage.set_trashed(&created.id, true).expect("trash");
        assert_eq!(storage.stats().expect("stats").trashed_notes, 1);
        storage.set_trashed(&created.id, false).expect("restore");
        assert_eq!(storage.stats().expect("stats").total_notes, 1);

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn nested_folders_and_path_validation() {
        let (storage, dir) = temp_storage();

        assert!(NoteStorage::normalize_folder("../fora").is_err());
        assert!(NoteStorage::normalize_folder("CON").is_err());

        let f = storage.create_folder("Trabalho/Produto").expect("folder");
        assert_eq!(f, "Trabalho/Produto");

        let note = storage
            .create_note(
                Some("Roadmap".to_string()),
                Some("Etapa 1".to_string()),
                Some("Trabalho/Produto".to_string()),
            )
            .expect("create in folder");
        assert_eq!(note.folder, "Trabalho/Produto");
        assert!(dir
            .join("Trabalho")
            .join("Produto")
            .join(format!("{}.md", note.id))
            .exists());

        let moved = storage
            .move_note_to_folder(&note.id, "Pessoal")
            .expect("move");
        assert_eq!(moved.folder, "Pessoal");
        assert!(dir.join("Pessoal").join(format!("{}.md", note.id)).exists());

        let folders = storage.list_folders().expect("list folders");
        assert!(folders.contains(&"Trabalho/Produto".to_string()));
        assert!(folders.contains(&"Pessoal".to_string()));

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn permanent_delete_removes_related_files() {
        let (storage, dir) = temp_storage();
        let only_here = storage
            .save_attachment_bytes("a.png", b"first image")
            .expect("attachment");
        let shared = storage
            .save_attachment_bytes("b.png", b"second image")
            .expect("attachment");
        let doomed = storage
            .create_note_with_calendar(
                Some("Dia".to_string()),
                Some(format!("![a]({}) ![b]({})", only_here.url, shared.url)),
                Some("Trabalho".to_string()),
                Some("2026-11-26".to_string()),
            )
            .expect("note");
        storage
            .create_note(Some("Outra".to_string()), Some(format!("![b]({})", shared.url)), None)
            .expect("other note");

        storage.delete_permanently(&doomed.id).expect("delete");

        let backup_id = format!("{CALENDAR_BACKUP_PREFIX}{}", doomed.id);
        assert!(storage.get_note(&backup_id, None).is_err());
        assert!(!storage.attachment_disk_path(&only_here.id).expect("path").exists());
        assert!(storage.attachment_disk_path(&shared.id).expect("path").exists());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn calendar_notes_backup_and_fallback() {
        let (storage, dir) = temp_storage();

        // 1. Calendar note in default Calendário folder -> no separate backup created
        let in_cal = storage
            .create_note_with_calendar(
                Some("Dia 25".to_string()),
                Some("Anotação no calendário".to_string()),
                Some(CALENDAR_FOLDER.to_string()),
                Some("2026-11-25".to_string()),
            )
            .expect("create in calendar folder");
        assert_eq!(in_cal.calendar_date.as_deref(), Some("2026-11-25"));
        assert!(in_cal.calendar_backup_of.is_none());
        assert_eq!(storage.list_meta().expect("list").len(), 1);

        // 2. Calendar note saved in another folder -> automatic backup created in Calendário
        let in_work = storage
            .create_note_with_calendar(
                Some("Reunião 26/11".to_string()),
                Some("Pauta inicial".to_string()),
                Some("Trabalho".to_string()),
                Some("2026-11-26".to_string()),
            )
            .expect("create in work folder");
        assert_eq!(in_work.folder, "Trabalho");
        assert_eq!(in_work.calendar_date.as_deref(), Some("2026-11-26"));

        let backup_id = format!("{CALENDAR_BACKUP_PREFIX}{}", in_work.id);
        let backup = storage.get_note(&backup_id, None).expect("backup exists");
        assert_eq!(backup.folder, CALENDAR_FOLDER);
        assert_eq!(backup.calendar_date.as_deref(), Some("2026-11-26"));
        assert_eq!(backup.calendar_backup_of.as_deref(), Some(in_work.id.as_str()));
        assert_eq!(backup.content, "Pauta inicial");

        // 3. Editing primary updates backup automatically
        storage
            .save_note(
                &in_work.id,
                "Reunião 26/11 (atualizada)".to_string(),
                "Pauta atualizada".to_string(),
                None,
            )
            .expect("save primary");
        let backup_updated = storage.get_note(&backup_id, None).expect("backup updated");
        assert_eq!(backup_updated.title, "Reunião 26/11 (atualizada)");
        assert_eq!(backup_updated.content, "Pauta atualizada");

        // 4. Trashing the primary removes the calendar copy with it
        storage.set_trashed(&in_work.id, true).expect("trash primary");
        assert!(storage.get_note(&backup_id, None).is_err());
        assert!(storage.load_sync_manifest().tombstones.contains_key(&backup_id));

        // 5. Restoring brings the copy back; moving to Calendário makes it redundant
        storage.set_trashed(&in_work.id, false).expect("restore primary");
        assert!(storage.get_note(&backup_id, None).is_ok());
        assert!(!storage.load_sync_manifest().tombstones.contains_key(&backup_id));
        storage
            .move_note_to_folder(&in_work.id, CALENDAR_FOLDER)
            .expect("move to calendar");
        assert!(storage.get_note(&backup_id, None).is_err());

        let _ = fs::remove_dir_all(dir);
    }
}
