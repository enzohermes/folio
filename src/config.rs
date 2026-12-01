use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ThemeMode {
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ThemePalette {
    pub stage: String,
    pub card: String,
    pub subcard: String,
    pub text: String,
    pub accent: String,
    #[serde(default)]
    pub border: String,
}

impl ThemePalette {
    pub fn sanitize(&mut self, fallback: &ThemePalette) {
        if !is_hex_color(&self.stage) {
            self.stage = fallback.stage.clone();
        }
        if !is_hex_color(&self.card) {
            self.card = fallback.card.clone();
        }
        if !is_hex_color(&self.subcard) {
            self.subcard = fallback.subcard.clone();
        }
        if !is_hex_color(&self.text) {
            self.text = fallback.text.clone();
        }
        if !is_hex_color(&self.accent) {
            self.accent = fallback.accent.clone();
        }
        if !is_hex_color(&self.border) {
            self.border = fallback.border.clone();
        }
    }
}

pub fn default_light_palette() -> ThemePalette {
    ThemePalette {
        stage: "#F4F4F5".to_string(),
        card: "#FFFFFF".to_string(),
        subcard: "#F4F4F5".to_string(),
        text: "#171717".to_string(),
        accent: "#171717".to_string(),
        border: "#E2E2E4".to_string(),
    }
}

pub fn default_dark_palette() -> ThemePalette {
    ThemePalette {
        stage: "#0F0F10".to_string(),
        card: "#141415".to_string(),
        subcard: "#1C1C1F".to_string(),
        text: "#EDEDED".to_string(),
        accent: "#EDEDED".to_string(),
        border: "#262629".to_string(),
    }
}

pub fn is_hex_color(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 7 && b[0] == b'#' && b[1..].iter().all(|c| c.is_ascii_hexdigit())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomTheme {
    pub id: String,
    pub name: String,
    pub light: ThemePalette,
    pub dark: ThemePalette,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuickLink {
    pub id: String,
    pub title: String,
    pub target: String,
    pub kind: String, // "note" | "url"
    #[serde(default)]
    pub icon: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomHotkeyRule {
    pub id: String,
    pub label: String,
    pub hotkey: String,
    pub action: String, // "hub" | "new_note" | "last_note" | "pinned_slot" | "note" | "folder" | "settings" | "search"
    #[serde(default)]
    pub target: String, // slot "1".."6", note id/title, folder path, or settings section id
    #[serde(default)]
    pub global: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct FolderStyle {
    pub icon: Option<String>,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct McpExternalServer {
    pub id: String,
    pub name: String,
    pub transport: String, // "http" | "sse" | "stdio"
    pub url: String,
    pub command: String,
    pub args: String,
    pub api_key: String,
    pub enabled: bool,
}

fn mask_secret(secret: &str) -> String {
    let s = secret.trim();
    if s.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = s.chars().collect();
    if chars.len() <= 8 {
        return "••••••••".to_string();
    }
    let head: String = chars[..4].iter().collect();
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("{head}••••{tail}")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    pub hotkey: String,
    pub new_note_hotkey: String,
    pub theme: ThemeMode,
    pub active_theme_id: String,
    pub custom_themes: Vec<CustomTheme>,
    pub theme_overrides_light: Option<ThemePalette>,
    pub theme_overrides_dark: Option<ThemePalette>,
    pub storage_dir: String,
    pub editor_font: String,
    pub font_size: u8,
    pub ui_scale: u8,
    pub line_height: f32,
    pub line_width_ch: u8,
    pub editor_width_mode: String,
    pub default_editor_mode: String,
    pub note_list_style: String,
    pub note_sort_mode: String,       // "recent" | "date"
    pub sidebar_display_mode: String, // "card" | "compact"
    pub sidebar_hierarchy: bool,
    pub folder_styles: std::collections::HashMap<String, FolderStyle>,
    pub note_custom_order: std::collections::HashMap<String, Vec<String>>,
    pub pinned_layout: String,
    pub sidebar_width: u16,
    pub show_sidebar_excerpts: bool,
    pub open_homepage_on_new: bool,
    pub summon_behavior: String, // "last_note" | "hub" | "new_note"
    pub quick_links: Vec<QuickLink>,
    pub custom_hotkeys: Vec<CustomHotkeyRule>,
    pub show_outline_panel: bool,
    pub autosave_ms: u32,
    pub create_note_on_hotkey: bool,
    pub hide_on_escape: bool,
    pub hide_on_blur: bool,
    pub always_on_top: bool,
    pub minimize_to_tray_on_close: bool,
    pub start_minimized: bool,
    pub launch_at_startup: bool,
    pub reduce_motion: bool,
    pub show_format_bar: bool,
    pub toolbar_layout: String,
    pub toolbar_docked: bool,
    pub nav_layout: String,
    pub sidebar_open: bool,
    pub general_note_id: Option<String>,
    pub show_calendar_sidebar: bool,
    pub calendar_save_folder: String,
    pub hidden_sidebar_icons: Vec<String>,
    pub system_texture: String,
    pub system_texture_intensity: u8,
    pub system_transparency: u8,
    pub default_paper_color: String,
    pub default_paper_texture: String,
    pub default_backdrop_color: String,
    pub default_backdrop_texture: String,
    pub auto_lock_on_hide: bool,
    pub show_code_language: bool,
    pub vim_mode: bool,
    pub ai_enabled: bool,
    pub ai_provider: String,
    pub ai_api_key: String,
    pub ai_base_url: String,
    pub ai_model: String,
    pub ai_acp_command: String,
    pub ai_acp_args: String,
    pub mcp_enabled: bool,
    pub mcp_port: u16,
    pub mcp_read_only: bool,
    pub mcp_auth_token: String,
    pub mcp_servers: Vec<McpExternalServer>,
    pub vault_verifier: Option<String>,
    pub sync_url: String,
    pub sync_anon_key: String,
    pub sync_email: Option<String>,
    pub sync_display_name: Option<String>,
    pub sync_user_id: Option<String>,
    pub sync_access_token: Option<String>,
    pub sync_refresh_token: Option<String>,
    pub sync_auto: bool,
    /// Folders the person chose to keep out of the sync ("" is the root).
    pub sync_excluded_folders: Vec<String>,
    pub last_sync_at: Option<String>,
    pub window_width: u32,
    pub window_height: u32,
    pub window_maximized: bool,
    pub window_x: Option<i32>,
    pub window_y: Option<i32>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            hotkey: "Ctrl+Alt+N".to_string(),
            new_note_hotkey: "Alt+Shift+N".to_string(),
            theme: ThemeMode::System,
            active_theme_id: "neutral".to_string(),
            custom_themes: Vec::new(),
            theme_overrides_light: None,
            theme_overrides_dark: None,
            storage_dir: default_storage_dir().to_string_lossy().into_owned(),
            editor_font: "sans".to_string(),
            font_size: 15,
            ui_scale: 14,
            line_height: 1.7,
            line_width_ch: 98,
            editor_width_mode: "wide".to_string(),
            default_editor_mode: "rich".to_string(),
            note_list_style: "cards".to_string(),
            note_sort_mode: "recent".to_string(),
            sidebar_display_mode: "card".to_string(),
            sidebar_hierarchy: true,
            folder_styles: std::collections::HashMap::new(),
            note_custom_order: std::collections::HashMap::new(),
            pinned_layout: "grid".to_string(),
            sidebar_width: 256,
            show_sidebar_excerpts: true,
            open_homepage_on_new: false,
            summon_behavior: "hub".to_string(),
            quick_links: Vec::new(),
            custom_hotkeys: Vec::new(),
            show_outline_panel: true,
            autosave_ms: 300,
            create_note_on_hotkey: false,
            hide_on_escape: true,
            hide_on_blur: false,
            always_on_top: false,
            minimize_to_tray_on_close: true,
            start_minimized: false,
            launch_at_startup: false,
            reduce_motion: false,
            show_format_bar: false,
            toolbar_layout: "figma".to_string(),
            toolbar_docked: false,
            nav_layout: "sidebar".to_string(),
            sidebar_open: true,
            general_note_id: None,
            show_calendar_sidebar: true,
            calendar_save_folder: "Calendário".to_string(),
            hidden_sidebar_icons: Vec::new(),
            system_texture: "none".to_string(),
            system_texture_intensity: 28,
            system_transparency: 50,
            default_paper_color: String::new(),
            default_paper_texture: "none".to_string(),
            default_backdrop_color: String::new(),
            default_backdrop_texture: "none".to_string(),
            auto_lock_on_hide: true,
            show_code_language: true,
            vim_mode: false,
            ai_enabled: false,
            ai_provider: "openai".to_string(),
            ai_api_key: String::new(),
            ai_base_url: String::new(),
            ai_model: String::new(),
            ai_acp_command: String::new(),
            ai_acp_args: String::new(),
            mcp_enabled: false,
            mcp_port: 3847,
            mcp_read_only: false,
            mcp_auth_token: String::new(),
            mcp_servers: Vec::new(),
            vault_verifier: None,
            sync_url: String::new(),
            sync_anon_key: String::new(),
            sync_email: None,
            sync_display_name: None,
            sync_user_id: None,
            sync_access_token: None,
            sync_refresh_token: None,
            sync_auto: true,
            sync_excluded_folders: Vec::new(),
            last_sync_at: None,
            window_width: 1020,
            window_height: 700,
            window_maximized: false,
            window_x: None,
            window_y: None,
        }
    }
}

/// The app's previous name, still found on computers that used it.
const LEGACY_NAME: &str = "Folio";

fn config_base() -> PathBuf {
    dirs::config_dir().unwrap_or_else(|| PathBuf::from("."))
}

pub fn config_dir() -> PathBuf {
    config_base().join("Vinco")
}

/// Copies the settings saved under the previous name, once. Nothing is removed.
fn adopt_settings(old: &std::path::Path, new: &std::path::Path) {
    if new.exists() || !old.is_file() {
        return;
    }
    if let Some(parent) = new.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let _ = fs::copy(old, new);
}

pub fn config_file_path() -> PathBuf {
    config_dir().join("config.json")
}

pub fn default_storage_dir() -> PathBuf {
    let documents = dirs::document_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    preferred_notes_dir(&documents)
}

/// Keeps using the previous notes folder when it is the only one there.
fn preferred_notes_dir(documents: &std::path::Path) -> PathBuf {
    let current = documents.join("Vinco");
    let legacy = documents.join(LEGACY_NAME);
    if !current.exists() && legacy.is_dir() {
        legacy
    } else {
        current
    }
}

impl AppConfig {
    pub fn load() -> Self {
        let path = config_file_path();
        adopt_settings(&config_base().join(LEGACY_NAME).join("config.json"), &path);
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(mut cfg) = serde_json::from_str::<AppConfig>(&raw) {
                cfg.clamp_values();
                return cfg;
            }
        }
        let cfg = AppConfig::default();
        let _ = cfg.save();
        cfg
    }

    pub fn clamp_values(&mut self) {
        self.font_size = self.font_size.clamp(12, 24);
        self.ui_scale = self.ui_scale.clamp(13, 15);
        self.line_height = self.line_height.clamp(1.4, 2.1);
        self.line_width_ch = self.line_width_ch.clamp(56, 128);
        if !matches!(
            self.editor_width_mode.as_str(),
            "focused" | "wide" | "full"
        ) {
            self.editor_width_mode = "wide".to_string();
        }
        if !matches!(
            self.default_editor_mode.as_str(),
            "rich" | "live" | "markdown"
        ) {
            self.default_editor_mode = "rich".to_string();
        }
        if !matches!(self.note_list_style.as_str(), "cards" | "dividers") {
            self.note_list_style = "cards".to_string();
        }
        if !matches!(self.note_sort_mode.as_str(), "recent" | "date") {
            self.note_sort_mode = "recent".to_string();
        }
        if !matches!(self.sidebar_display_mode.as_str(), "card" | "compact") {
            self.sidebar_display_mode = "card".to_string();
        }
        if !matches!(self.pinned_layout.as_str(), "grid" | "list") {
            self.pinned_layout = "grid".to_string();
        }
        if !matches!(
            self.summon_behavior.as_str(),
            "last_note" | "hub" | "new_note"
        ) {
            self.summon_behavior = if self.create_note_on_hotkey {
                "new_note".to_string()
            } else {
                "hub".to_string()
            };
        }
        self.sidebar_width = self.sidebar_width.clamp(200, 380);
        self.autosave_ms = self.autosave_ms.clamp(150, 3000);
        self.window_width = self.window_width.clamp(540, 3840);
        self.window_height = self.window_height.clamp(400, 2160);
        if !matches!(
            self.editor_font.as_str(),
            "sans" | "serif" | "mono" | "humanist"
        ) {
            self.editor_font = "sans".to_string();
        }
        if !matches!(
            self.toolbar_layout.as_str(),
            "figma" | "photoshop" | "word"
        ) {
            self.toolbar_layout = "figma".to_string();
        }
        if !matches!(self.nav_layout.as_str(), "sidebar" | "tabs") {
            self.nav_layout = "sidebar".to_string();
        }
        if let Some(ref gid) = self.general_note_id {
            if gid.trim().is_empty() {
                self.general_note_id = None;
            }
        }
        match crate::storage::NoteStorage::normalize_folder(&self.calendar_save_folder) {
            Ok(norm) => self.calendar_save_folder = norm,
            Err(_) => self.calendar_save_folder = "Calendário".to_string(),
        }
        self.system_texture = match self.system_texture.as_str() {
            "grain-soft" | "grain" => "grain-soft",
            "grain-heavy" | "paper" => "grain-heavy",
            "frosted" => "frosted",
            _ => "none",
        }
        .to_string();
        self.system_texture_intensity = self.system_texture_intensity.clamp(0, 100);
        self.system_transparency = self.system_transparency.min(90);
        if !matches!(
            self.default_paper_texture.as_str(),
            "none" | "paper" | "grain" | "dots" | "grid"
        ) {
            self.default_paper_texture = "none".to_string();
        }
        if !matches!(
            self.default_backdrop_texture.as_str(),
            "none" | "paper" | "grain" | "dots" | "grid" | "linen"
        ) {
            self.default_backdrop_texture = "none".to_string();
        }
        if !matches!(
            self.ai_provider.as_str(),
            "openai"
                | "anthropic"
                | "gemini"
                | "openrouter"
                | "groq"
                | "deepseek"
                | "mistral"
                | "xai"
                | "together"
                | "perplexity"
                | "ollama"
                | "lmstudio"
                | "jan"
                | "llamacpp"
                | "acp"
                | "custom"
        ) {
            self.ai_provider = "openai".to_string();
        }
        self.ai_api_key = self.ai_api_key.trim().to_string();
        self.ai_base_url = self.ai_base_url.trim().trim_end_matches('/').to_string();
        self.ai_model = self.ai_model.trim().to_string();
        self.ai_acp_command = self.ai_acp_command.trim().to_string();
        self.ai_acp_args = self.ai_acp_args.trim().to_string();
        self.mcp_port = self.mcp_port.clamp(1024, 65535);
        self.mcp_auth_token = self.mcp_auth_token.trim().to_string();
        if self.active_theme_id.trim().is_empty() {
            self.active_theme_id = "neutral".to_string();
        }
        if self.storage_dir.trim().is_empty() {
            self.storage_dir = default_storage_dir().to_string_lossy().into_owned();
        }
        if self.hotkey.trim().is_empty() {
            self.hotkey = "Ctrl+Alt+N".to_string();
        }
        if self.new_note_hotkey.trim().is_empty() {
            self.new_note_hotkey = "Alt+Shift+N".to_string();
        }
        self.sync_url = self.sync_url.trim().trim_end_matches('/').to_string();
        self.sync_anon_key = self.sync_anon_key.trim().to_string();
        let def_l = default_light_palette();
        let def_d = default_dark_palette();
        if let Some(ref mut p) = self.theme_overrides_light {
            p.sanitize(&def_l);
        }
        if let Some(ref mut p) = self.theme_overrides_dark {
            p.sanitize(&def_d);
        }
        for ct in &mut self.custom_themes {
            ct.light.sanitize(&def_l);
            ct.dark.sanitize(&def_d);
        }
    }

    pub fn save(&self) -> Result<(), String> {
        let dir = config_dir();
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Não foi possível criar diretório de configuração: {e}"))?;
        let path = config_file_path();
        let json = serde_json::to_string_pretty(self)
            .map_err(|e| format!("Erro ao serializar configuração: {e}"))?;
        atomic_write_bytes(&path, json.as_bytes())
    }

    pub fn storage_path(&self) -> PathBuf {
        PathBuf::from(&self.storage_dir)
    }

    pub fn has_vault_password(&self) -> bool {
        self.vault_verifier
            .as_ref()
            .is_some_and(|v| !v.trim().is_empty())
    }

    pub fn is_sync_logged_in(&self) -> bool {
        !self.sync_url.is_empty()
            && !self.sync_anon_key.is_empty()
            && self
                .sync_access_token
                .as_ref()
                .is_some_and(|t| !t.trim().is_empty())
            && self
                .sync_user_id
                .as_ref()
                .is_some_and(|u| !u.trim().is_empty())
    }
}

/// Public view of config sent to UI (omits raw cryptographic verifier & auth bearer tokens).
#[derive(Debug, Clone, Serialize)]
pub struct PublicConfig {
    pub hotkey: String,
    pub new_note_hotkey: String,
    pub theme: ThemeMode,
    pub active_theme_id: String,
    pub custom_themes: Vec<CustomTheme>,
    pub theme_overrides_light: Option<ThemePalette>,
    pub theme_overrides_dark: Option<ThemePalette>,
    pub storage_dir: String,
    pub editor_font: String,
    pub font_size: u8,
    pub ui_scale: u8,
    pub line_height: f32,
    pub line_width_ch: u8,
    pub editor_width_mode: String,
    pub default_editor_mode: String,
    pub note_list_style: String,
    pub note_sort_mode: String,       // "recent" | "date"
    pub sidebar_display_mode: String, // "card" | "compact"
    pub sidebar_hierarchy: bool,
    pub folder_styles: std::collections::HashMap<String, FolderStyle>,
    pub note_custom_order: std::collections::HashMap<String, Vec<String>>,
    pub pinned_layout: String,
    pub sidebar_width: u16,
    pub show_sidebar_excerpts: bool,
    pub open_homepage_on_new: bool,
    pub summon_behavior: String, // "last_note" | "hub" | "new_note"
    pub quick_links: Vec<QuickLink>,
    pub custom_hotkeys: Vec<CustomHotkeyRule>,
    pub show_outline_panel: bool,
    pub autosave_ms: u32,
    pub create_note_on_hotkey: bool,
    pub hide_on_escape: bool,
    pub hide_on_blur: bool,
    pub always_on_top: bool,
    pub minimize_to_tray_on_close: bool,
    pub start_minimized: bool,
    pub launch_at_startup: bool,
    pub reduce_motion: bool,
    pub show_format_bar: bool,
    pub toolbar_layout: String,
    pub toolbar_docked: bool,
    pub nav_layout: String,
    pub sidebar_open: bool,
    pub general_note_id: Option<String>,
    pub show_calendar_sidebar: bool,
    pub calendar_save_folder: String,
    pub hidden_sidebar_icons: Vec<String>,
    pub system_texture: String,
    pub system_texture_intensity: u8,
    pub system_transparency: u8,
    pub default_paper_color: String,
    pub default_paper_texture: String,
    pub default_backdrop_color: String,
    pub default_backdrop_texture: String,
    pub auto_lock_on_hide: bool,
    pub show_code_language: bool,
    pub vim_mode: bool,
    pub ai_enabled: bool,
    pub ai_provider: String,
    pub ai_has_api_key: bool,
    pub ai_api_key_masked: String,
    pub ai_base_url: String,
    pub ai_model: String,
    pub ai_acp_command: String,
    pub ai_acp_args: String,
    pub mcp_enabled: bool,
    pub mcp_port: u16,
    pub mcp_read_only: bool,
    pub mcp_auth_token: String,
    pub mcp_servers: Vec<McpExternalServer>,
    pub mcp_running: bool,
    pub mcp_error: Option<String>,
    pub has_vault_password: bool,
    pub sync_logged_in: bool,
    pub sync_url: String,
    pub sync_anon_key: String,
    pub sync_email: Option<String>,
    pub sync_display_name: Option<String>,
    pub sync_auto: bool,
    pub sync_excluded_folders: Vec<String>,
    pub last_sync_at: Option<String>,
    pub resolved_dark: bool,
    pub hotkey_active: bool,
    pub hotkey_error: Option<String>,
    pub new_note_hotkey_active: bool,
    pub new_note_hotkey_error: Option<String>,
}

impl PublicConfig {
    pub fn from_config(
        cfg: &AppConfig,
        system_dark: bool,
        hotkey_active: bool,
        hotkey_error: Option<String>,
        new_note_hotkey_active: bool,
        new_note_hotkey_error: Option<String>,
    ) -> Self {
        let resolved_dark = match cfg.theme {
            ThemeMode::Dark => true,
            ThemeMode::Light => false,
            ThemeMode::System => system_dark,
        };
        Self {
            hotkey: cfg.hotkey.clone(),
            new_note_hotkey: cfg.new_note_hotkey.clone(),
            theme: cfg.theme.clone(),
            active_theme_id: cfg.active_theme_id.clone(),
            custom_themes: cfg.custom_themes.clone(),
            theme_overrides_light: cfg.theme_overrides_light.clone(),
            theme_overrides_dark: cfg.theme_overrides_dark.clone(),
            storage_dir: cfg.storage_dir.clone(),
            editor_font: cfg.editor_font.clone(),
            font_size: cfg.font_size,
            ui_scale: cfg.ui_scale,
            line_height: cfg.line_height,
            line_width_ch: cfg.line_width_ch,
            editor_width_mode: cfg.editor_width_mode.clone(),
            default_editor_mode: cfg.default_editor_mode.clone(),
            note_list_style: cfg.note_list_style.clone(),
            note_sort_mode: cfg.note_sort_mode.clone(),
            sidebar_display_mode: cfg.sidebar_display_mode.clone(),
            sidebar_hierarchy: cfg.sidebar_hierarchy,
            folder_styles: cfg.folder_styles.clone(),
            note_custom_order: cfg.note_custom_order.clone(),
            pinned_layout: cfg.pinned_layout.clone(),
            sidebar_width: cfg.sidebar_width,
            show_sidebar_excerpts: cfg.show_sidebar_excerpts,
            open_homepage_on_new: cfg.open_homepage_on_new,
            summon_behavior: cfg.summon_behavior.clone(),
            quick_links: cfg.quick_links.clone(),
            custom_hotkeys: cfg.custom_hotkeys.clone(),
            show_outline_panel: cfg.show_outline_panel,
            autosave_ms: cfg.autosave_ms,
            create_note_on_hotkey: cfg.create_note_on_hotkey,
            hide_on_escape: cfg.hide_on_escape,
            hide_on_blur: cfg.hide_on_blur,
            always_on_top: cfg.always_on_top,
            minimize_to_tray_on_close: cfg.minimize_to_tray_on_close,
            start_minimized: cfg.start_minimized,
            launch_at_startup: cfg.launch_at_startup,
            reduce_motion: cfg.reduce_motion,
            show_format_bar: cfg.show_format_bar,
            toolbar_layout: cfg.toolbar_layout.clone(),
            toolbar_docked: cfg.toolbar_docked,
            nav_layout: cfg.nav_layout.clone(),
            sidebar_open: cfg.sidebar_open,
            general_note_id: cfg.general_note_id.clone(),
            show_calendar_sidebar: cfg.show_calendar_sidebar,
            calendar_save_folder: cfg.calendar_save_folder.clone(),
            hidden_sidebar_icons: cfg.hidden_sidebar_icons.clone(),
            system_texture: cfg.system_texture.clone(),
            system_texture_intensity: cfg.system_texture_intensity,
            system_transparency: cfg.system_transparency,
            default_paper_color: cfg.default_paper_color.clone(),
            default_paper_texture: cfg.default_paper_texture.clone(),
            default_backdrop_color: cfg.default_backdrop_color.clone(),
            default_backdrop_texture: cfg.default_backdrop_texture.clone(),
            auto_lock_on_hide: cfg.auto_lock_on_hide,
            show_code_language: cfg.show_code_language,
            vim_mode: cfg.vim_mode,
            ai_enabled: cfg.ai_enabled,
            ai_provider: cfg.ai_provider.clone(),
            ai_has_api_key: !cfg.ai_api_key.trim().is_empty(),
            ai_api_key_masked: mask_secret(&cfg.ai_api_key),
            ai_base_url: cfg.ai_base_url.clone(),
            ai_model: cfg.ai_model.clone(),
            ai_acp_command: cfg.ai_acp_command.clone(),
            ai_acp_args: cfg.ai_acp_args.clone(),
            mcp_enabled: cfg.mcp_enabled,
            mcp_port: cfg.mcp_port,
            mcp_read_only: cfg.mcp_read_only,
            mcp_auth_token: cfg.mcp_auth_token.clone(),
            mcp_servers: cfg.mcp_servers.clone(),
            mcp_running: false,
            mcp_error: None,
            has_vault_password: cfg.has_vault_password(),
            sync_logged_in: cfg.is_sync_logged_in(),
            sync_url: cfg.sync_url.clone(),
            sync_anon_key: cfg.sync_anon_key.clone(),
            sync_email: cfg.sync_email.clone(),
            sync_display_name: cfg.sync_display_name.clone(),
            sync_auto: cfg.sync_auto,
            sync_excluded_folders: cfg.sync_excluded_folders.clone(),
            last_sync_at: cfg.last_sync_at.clone(),
            resolved_dark,
            hotkey_active,
            hotkey_error,
            new_note_hotkey_active,
            new_note_hotkey_error,
        }
    }
}

/// Atomic file write: writes to a temporary file in the same directory, flushes to disk,
/// and replaces the target path so crashes never leave half-written data.
pub fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .ok_or_else(|| "Caminho de destino inválido.".to_string())?;
    fs::create_dir_all(parent)
        .map_err(|e| format!("Não foi possível criar diretório destino: {e}"))?;

    let tmp_name = format!(
        ".{}.{}.tmp",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("vinco"),
        uuid::Uuid::new_v4().simple()
    );
    let tmp_path = parent.join(tmp_name);

    {
        let mut file = fs::File::create(&tmp_path)
            .map_err(|e| format!("Erro ao criar arquivo temporário: {e}"))?;
        file.write_all(bytes)
            .map_err(|e| format!("Erro ao gravar dados: {e}"))?;
        file.sync_all()
            .map_err(|e| format!("Erro ao sincronizar arquivo em disco: {e}"))?;
    }

    if target.exists() {
        #[cfg(windows)]
        {
            if fs::rename(&tmp_path, target).is_err() {
                fs::remove_file(target)
                    .map_err(|e| format!("Erro ao atualizar arquivo existente: {e}"))?;
                fs::rename(&tmp_path, target)
                    .map_err(|e| format!("Erro ao mover arquivo temporário: {e}"))?;
            }
        }
        #[cfg(not(windows))]
        {
            fs::rename(&tmp_path, target)
                .map_err(|e| format!("Erro ao mover arquivo temporário: {e}"))?;
        }
    } else {
        fs::rename(&tmp_path, target)
            .map_err(|e| format!("Erro ao mover arquivo temporário: {e}"))?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn previous_name_data_is_kept() {
        let root = std::env::temp_dir().join(format!("vinco-test-{}", uuid::Uuid::new_v4()));
        let documents = root.join("documents");
        assert_eq!(super::preferred_notes_dir(&documents), documents.join("Vinco"));
        std::fs::create_dir_all(documents.join("Folio")).unwrap();
        assert_eq!(super::preferred_notes_dir(&documents), documents.join("Folio"));

        let old = root.join("Folio").join("config.json");
        let new = root.join("Vinco").join("config.json");
        std::fs::create_dir_all(old.parent().unwrap()).unwrap();
        std::fs::write(&old, "old").unwrap();
        super::adopt_settings(&old, &new);
        assert_eq!(std::fs::read_to_string(&new).unwrap(), "old");
        std::fs::write(&old, "changed").unwrap();
        super::adopt_settings(&old, &new);
        assert_eq!(std::fs::read_to_string(&new).unwrap(), "old");
        assert!(old.exists());
        let _ = std::fs::remove_dir_all(root);
    }
}
