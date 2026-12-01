#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod config;
mod crypto;
mod hotkey;
mod mcp;
mod storage;
mod sync;
mod sync_plan;
mod tray;
mod win_native;

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use config::{AppConfig, CustomTheme, PublicConfig, ThemeMode, ThemePalette};
use global_hotkey::{GlobalHotKeyEvent, GlobalHotKeyManager, HotKeyState};
use serde::Deserialize;
use serde_json::{json, Value};
use std::borrow::Cow;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use storage::NoteStorage;
use sync::{SyncCredentials, SyncOutcome, SyncPreview};
use sync_plan::SyncOptions;
use tao::dpi::{LogicalPosition, LogicalSize};
use tao::event::{Event, StartCause, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::window::{Theme, Window, WindowBuilder};
use tray_icon::menu::MenuEvent;
use tray_icon::{MouseButton, MouseButtonState, TrayIcon, TrayIconEvent};
use wry::http::{header, Response, StatusCode};
use wry::WebViewBuilder;

#[cfg(windows)]
use tao::platform::windows::WindowExtWindows;

const WINDOW_TITLE: &str = "Vinco";

const INDEX_HTML: &str = include_str!("../ui/index.html");
const STYLES_CSS: &str = include_str!("../ui/styles.css");
const APP_JS: &str = include_str!("../ui/app.js");
const ICONS_JS: &str = include_str!("../ui/icons.js");
const PWA_BRIDGE_JS: &str = include_str!("../ui/pwa_bridge.js");
const MANIFEST_JSON: &str = include_str!("../ui/manifest.json");
const TEX_PAPER_JPG: &[u8] = include_bytes!("../ui/textures/paper.jpg");
const TEX_CRUMPLED_JPG: &[u8] = include_bytes!("../ui/textures/crumpled.jpg");
const TEX_LINEN_JPG: &[u8] = include_bytes!("../ui/textures/linen.jpg");

#[derive(Debug)]
enum UserEvent {
    Ipc(String),
    GlobalHotkeyPressed(u32),
    TrayToggle,
    TrayMenu(String),
    SyncTriggerDebounced(u64),
    SyncCompleted {
        manual_ipc_id: Option<u64>,
        result: Result<SyncOutcome, String>,
    },
    SyncPreviewed {
        ipc_id: u64,
        result: Result<SyncPreview, String>,
    },
    AsyncIpcResult {
        id: u64,
        result: Result<Value, String>,
    },
}

#[derive(Debug, Deserialize)]
struct IpcRequest {
    id: u64,
    cmd: String,
    #[serde(default)]
    payload: Value,
}

struct AppState {
    config: AppConfig,
    storage: NoteStorage,
    storage_dir_shared: Arc<Mutex<PathBuf>>,
    hotkey_manager: Option<GlobalHotKeyManager>,
    active_hotkey: Option<global_hotkey::hotkey::HotKey>,
    hotkey_error: Option<String>,
    active_new_note_hotkey: Option<global_hotkey::hotkey::HotKey>,
    new_note_hotkey_error: Option<String>,
    active_custom_hotkeys: Vec<(String, global_hotkey::hotkey::HotKey)>,
    tray: Option<TrayIcon>,
    vault_session_key: Option<String>,
    system_dark: bool,
    was_maximized: bool,
    quick_note_open: bool,
    quick_note_from_background: bool,
    modal_dialog_open: bool,
    suppress_blur_until: std::time::Instant,
    proxy: EventLoopProxy<UserEvent>,
    sync_in_flight: Arc<AtomicBool>,
    sync_generation: Arc<AtomicU64>,
    sync_dirty: bool,
    last_sync_attempt: Option<std::time::Instant>,
    mcp_server: Option<mcp::McpServerHandle>,
    mcp_error: Option<String>,
}

impl AppState {
    fn resolved_dark(&self) -> bool {
        match self.config.theme {
            ThemeMode::Dark => true,
            ThemeMode::Light => false,
            ThemeMode::System => self.system_dark,
        }
    }

    fn public_config(&self) -> PublicConfig {
        let mut pc = PublicConfig::from_config(
            &self.config,
            self.system_dark,
            self.active_hotkey.is_some(),
            self.hotkey_error.clone(),
            self.active_new_note_hotkey.is_some(),
            self.new_note_hotkey_error.clone(),
        );
        pc.mcp_running = self.mcp_server.is_some();
        pc.mcp_error = self.mcp_error.clone();
        pc
    }

    fn sync_mcp_server(&mut self) {
        let should_run = self.config.ai_enabled && self.config.mcp_enabled;
        if !should_run {
            if let Some(mut srv) = self.mcp_server.take() {
                srv.stop();
            }
            self.mcp_error = None;
            return;
        }
        if let Some(ref srv) = self.mcp_server {
            if srv.port == self.config.mcp_port && srv.read_only == self.config.mcp_read_only {
                return;
            }
        }
        if let Some(mut srv) = self.mcp_server.take() {
            srv.stop();
        }
        match mcp::McpServerHandle::start(
            self.config.mcp_port,
            Arc::clone(&self.storage_dir_shared),
            self.config.mcp_read_only,
            self.config.mcp_auth_token.clone(),
        ) {
            Ok(handle) => {
                self.mcp_server = Some(handle);
                self.mcp_error = None;
            }
            Err(err) => {
                self.mcp_server = None;
                self.mcp_error = Some(err);
            }
        }
    }

    fn reconcile_vault_verifier_with_storage(&mut self) {
        let manifest = self.storage.load_sync_manifest();
        if self.config.vault_verifier.is_none() && manifest.vault_verifier.is_some() {
            self.config.vault_verifier = manifest.vault_verifier;
            let _ = self.config.save();
        } else if self.config.vault_verifier.is_some() {
            self.storage
                .mirror_vault_verifier(self.config.vault_verifier.clone());
        }
    }

    /// Drops the settings that point at notes which no longer exist.
    fn forget_deleted_notes(&mut self, ids: &[String]) -> Result<(), String> {
        let gone = |id: &str| ids.iter().any(|x| x == id);
        if self.config.general_note_id.as_deref().is_some_and(gone) {
            self.config.general_note_id = None;
        }
        self.config
            .quick_links
            .retain(|link| !(link.kind == "note" && gone(&link.target)));
        self.config
            .custom_hotkeys
            .retain(|rule| !(rule.action == "note" && gone(&rule.target)));
        self.sync_custom_global_hotkeys();
        self.config.save()
    }

    fn sync_credentials(&self) -> Option<SyncCredentials> {
        if !self.config.is_sync_logged_in() {
            return None;
        }
        Some(SyncCredentials {
            url: self.config.sync_url.clone(),
            anon_key: self.config.sync_anon_key.clone(),
            user_id: self.config.sync_user_id.clone()?,
            email: self.config.sync_email.clone().unwrap_or_default(),
            access_token: self.config.sync_access_token.clone()?,
            refresh_token: self.config.sync_refresh_token.clone().unwrap_or_default(),
        })
    }

    /// Schedules a single debounced delta sync after `delay_ms` of inactivity.
    /// Zero-cost when not logged in or when auto-sync is disabled.
    fn schedule_debounced_sync(&mut self, delay_ms: u64) {
        self.sync_dirty = true;
        if !self.config.sync_auto || !self.config.is_sync_logged_in() {
            return;
        }
        let gen = self.sync_generation.fetch_add(1, Ordering::SeqCst) + 1;
        let gen_ref = self.sync_generation.clone();
        let proxy = self.proxy.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(delay_ms));
            if gen_ref.load(Ordering::SeqCst) == gen {
                let _ = proxy.send_event(UserEvent::SyncTriggerDebounced(gen));
            }
        });
    }

    /// Spawns a non-blocking background thread to execute delta sync via native WinHTTP.
    /// Returns `false` if not logged in or if a sync is already in flight.
    /// The folder choice saved by the "Sincronizar" dialog, both directions.
    fn saved_sync_options(&self) -> SyncOptions {
        SyncOptions {
            excluded_folders: self.config.sync_excluded_folders.iter().cloned().collect(),
            ..SyncOptions::default()
        }
    }

    /// Reads what a sync would move, in a background thread.
    fn spawn_sync_preview(&mut self, ipc_id: u64) -> bool {
        let Some(creds) = self.sync_credentials() else {
            return false;
        };
        if self
            .sync_in_flight
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return false;
        }
        let storage_dir = self.storage.dir().to_path_buf();
        let proxy = self.proxy.clone();
        let in_flight = self.sync_in_flight.clone();
        std::thread::spawn(move || {
            let result = sync::preview_sync(storage_dir, creds);
            in_flight.store(false, Ordering::SeqCst);
            let _ = proxy.send_event(UserEvent::SyncPreviewed { ipc_id, result });
        });
        true
    }

    fn spawn_sync_now(
        &mut self,
        manual_ipc_id: Option<u64>,
        webview: Option<&wry::WebView>,
        options: SyncOptions,
    ) -> bool {
        let Some(creds) = self.sync_credentials() else {
            return false;
        };
        if self
            .sync_in_flight
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return false;
        }

        self.sync_dirty = false;
        self.last_sync_attempt = Some(std::time::Instant::now());
        if let Some(wv) = webview {
            emit_event(wv, "sync-state", json!({ "status": "syncing" }));
        }

        let storage_dir = self.storage.dir().to_path_buf();
        let local_verifier = self.config.vault_verifier.clone();
        let proxy = self.proxy.clone();
        let in_flight = self.sync_in_flight.clone();

        std::thread::spawn(move || {
            let result = sync::run_delta_sync(storage_dir, creds, local_verifier, options);
            in_flight.store(false, Ordering::SeqCst);
            let _ = proxy.send_event(UserEvent::SyncCompleted {
                manual_ipc_id,
                result,
            });
        });
        true
    }

    fn register_hotkey_string(&mut self, raw: &str) -> Result<String, String> {
        let parsed = hotkey::parse_hotkey(raw)?;
        if let Some(other) = self.active_new_note_hotkey {
            if other.id() == parsed.hotkey.id() {
                return Err("Esse atalho já está atribuído a Nova nota direta. Escolha outra combinação.".to_string());
            }
        }
        let manager = self
            .hotkey_manager
            .as_ref()
            .ok_or_else(|| "Gerenciador de atalhos globais indisponível no sistema.".to_string())?;

        if let Some(current) = self.active_hotkey {
            if current.id() == parsed.hotkey.id() {
                self.hotkey_error = None;
                return Ok(parsed.canonical);
            }
        }

        let previous = self.active_hotkey;
        if let Some(prev) = previous {
            let _ = manager.unregister(prev);
            self.active_hotkey = None;
        }

        match manager.register(parsed.hotkey) {
            Ok(()) => {
                self.active_hotkey = Some(parsed.hotkey);
                self.hotkey_error = None;
                Ok(parsed.canonical)
            }
            Err(_) => {
                if let Some(prev) = previous {
                    if manager.register(prev).is_ok() {
                        self.active_hotkey = Some(prev);
                    }
                }
                let msg = format!(
                    "O atalho “{}” já está em uso por outro aplicativo do Windows. Escolha outra combinação.",
                    parsed.canonical
                );
                self.hotkey_error = Some(msg.clone());
                Err(msg)
            }
        }
    }

    fn register_new_note_hotkey_string(&mut self, raw: &str) -> Result<String, String> {
        let parsed = hotkey::parse_hotkey(raw)?;
        if let Some(other) = self.active_hotkey {
            if other.id() == parsed.hotkey.id() {
                return Err("Esse atalho já está atribuído à abertura do Vinco. Escolha outra combinação.".to_string());
            }
        }
        let manager = self
            .hotkey_manager
            .as_ref()
            .ok_or_else(|| "Gerenciador de atalhos globais indisponível no sistema.".to_string())?;

        if let Some(current) = self.active_new_note_hotkey {
            if current.id() == parsed.hotkey.id() {
                self.new_note_hotkey_error = None;
                return Ok(parsed.canonical);
            }
        }

        let previous = self.active_new_note_hotkey;
        if let Some(prev) = previous {
            let _ = manager.unregister(prev);
            self.active_new_note_hotkey = None;
        }

        match manager.register(parsed.hotkey) {
            Ok(()) => {
                self.active_new_note_hotkey = Some(parsed.hotkey);
                self.new_note_hotkey_error = None;
                Ok(parsed.canonical)
            }
            Err(_) => {
                if let Some(prev) = previous {
                    if manager.register(prev).is_ok() {
                        self.active_new_note_hotkey = Some(prev);
                    }
                }
                let msg = format!(
                    "O atalho “{}” já está em uso por outro aplicativo do Windows. Escolha outra combinação.",
                    parsed.canonical
                );
                self.new_note_hotkey_error = Some(msg.clone());
                Err(msg)
            }
        }
    }

    fn rebuild_tray(&mut self) {
        self.tray = tray::build_tray(&self.config.hotkey).ok();
    }

    fn sync_custom_global_hotkeys(&mut self) {
        let Some(ref manager) = self.hotkey_manager else {
            return;
        };
        for (_, hk) in self.active_custom_hotkeys.drain(..) {
            let _ = manager.unregister(hk);
        }
        let main_id = self.active_hotkey.map(|h| h.id());
        let new_id = self.active_new_note_hotkey.map(|h| h.id());

        for rule in &mut self.config.custom_hotkeys {
            if !rule.global || rule.hotkey.trim().is_empty() {
                continue;
            }
            if let Ok(parsed) = hotkey::parse_hotkey(&rule.hotkey) {
                if Some(parsed.hotkey.id()) == main_id || Some(parsed.hotkey.id()) == new_id {
                    continue;
                }
                if manager.register(parsed.hotkey).is_ok() {
                    rule.hotkey = parsed.canonical;
                    self.active_custom_hotkeys.push((rule.id.clone(), parsed.hotkey));
                }
            }
        }
    }
}

fn main() {
    let _single_instance = match win_native::acquire_single_instance(WINDOW_TITLE) {
        Some(guard) => guard,
        None => return,
    };

    let launch_minimized_arg = std::env::args().any(|a| a == "--minimized");

    let mut cfg = AppConfig::load();
    let system_dark = win_native::is_windows_dark_mode();
    let storage = NoteStorage::new(cfg.storage_path()).unwrap_or_else(|_| {
        let fallback = config::default_storage_dir();
        cfg.storage_dir = fallback.to_string_lossy().into_owned();
        let _ = cfg.save();
        NoteStorage::new(fallback).expect("Falha ao inicializar diretório padrão de notas")
    });
    if !cfg.is_sync_logged_in() {
        let _ = storage.ensure_welcome_note_if_empty();
    }

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy: EventLoopProxy<UserEvent> = event_loop.create_proxy();

    // Zero-polling global hotkey handler (distinguishes Summon vs Direct New Note hotkey)
    {
        let p = proxy.clone();
        GlobalHotKeyEvent::set_event_handler(Some(move |ev: GlobalHotKeyEvent| {
            if ev.state == HotKeyState::Pressed {
                let _ = p.send_event(UserEvent::GlobalHotkeyPressed(ev.id));
            }
        }));
    }

    // Zero-polling tray icon handlers
    {
        let p = proxy.clone();
        TrayIconEvent::set_event_handler(Some(move |ev: TrayIconEvent| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = ev
            {
                let _ = p.send_event(UserEvent::TrayToggle);
            }
        }));
    }
    {
        let p = proxy.clone();
        MenuEvent::set_event_handler(Some(move |ev: MenuEvent| {
            let _ = p.send_event(UserEvent::TrayMenu(ev.id.0));
        }));
    }

    let hotkey_manager = GlobalHotKeyManager::new().ok();
    let initial_maximized = cfg.window_maximized;
    let storage_dir_shared = Arc::new(Mutex::new(storage.dir().to_path_buf()));
    let mut state = AppState {
        config: cfg,
        storage,
        storage_dir_shared: storage_dir_shared.clone(),
        hotkey_manager,
        active_hotkey: None,
        hotkey_error: None,
        active_new_note_hotkey: None,
        new_note_hotkey_error: None,
        active_custom_hotkeys: Vec::new(),
        tray: None,
        vault_session_key: None,
        system_dark,
        was_maximized: initial_maximized,
        quick_note_open: false,
        quick_note_from_background: false,
        modal_dialog_open: false,
        suppress_blur_until: std::time::Instant::now(),
        proxy: proxy.clone(),
        sync_in_flight: Arc::new(AtomicBool::new(false)),
        sync_generation: Arc::new(AtomicU64::new(0)),
        sync_dirty: false,
        last_sync_attempt: None,
        mcp_server: None,
        mcp_error: None,
    };

    state.reconcile_vault_verifier_with_storage();
    state.sync_mcp_server();

    let initial_hotkey = state.config.hotkey.clone();
    if let Ok(canonical) = state.register_hotkey_string(&initial_hotkey) {
        if canonical != state.config.hotkey {
            state.config.hotkey = canonical;
            let _ = state.config.save();
        }
    }
    let initial_new_note_hk = state.config.new_note_hotkey.clone();
    if let Ok(canonical) = state.register_new_note_hotkey_string(&initial_new_note_hk) {
        if canonical != state.config.new_note_hotkey {
            state.config.new_note_hotkey = canonical;
            let _ = state.config.save();
        }
    }
    state.sync_custom_global_hotkeys();
    state.rebuild_tray();
    // Points the Windows startup entry at this executable, even after a rename
    if state.config.launch_at_startup {
        let _ = win_native::set_launch_at_startup(true, state.config.start_minimized);
    }

    let start_hidden = launch_minimized_arg || state.config.start_minimized;
    let initial_dark = state.resolved_dark();

    let mut wb = WindowBuilder::new()
        .with_title(WINDOW_TITLE)
        .with_decorations(false)
        .with_resizable(true)
        .with_inner_size(LogicalSize::new(
            state.config.window_width as f64,
            state.config.window_height as f64,
        ))
        .with_min_inner_size(LogicalSize::new(560.0, 420.0))
        .with_always_on_top(state.config.always_on_top)
        // Per-pixel alpha for the frosted texture; the WebView stays opaque otherwise
        .with_transparent(true)
        .with_maximized(!start_hidden && state.was_maximized)
        .with_visible(!start_hidden);

    if let Some(icon) = tray::create_window_icon() {
        wb = wb.with_window_icon(Some(icon));
    }
    #[cfg(windows)]
    {
        use tao::platform::windows::WindowBuilderExtWindows;
        wb = wb.with_taskbar_icon(tray::create_taskbar_icon());
    }
    if let (Some(x), Some(y)) = (state.config.window_x, state.config.window_y) {
        if x > -4000 && y > -4000 && x < 8000 && y < 4000 {
            wb = wb.with_position(LogicalPosition::new(x as f64, y as f64));
        }
    }

    let window = wb.build(&event_loop).expect("Falha ao criar janela nativa do Windows");
    apply_native_chrome(&window, initial_dark);

    let ipc_proxy = proxy.clone();
    let bg_color = if initial_dark {
        (14, 14, 16, 255)
    } else {
        (239, 239, 241, 255)
    };

    let protocol_storage_dir = storage_dir_shared.clone();
    let webview = WebViewBuilder::new()
        .with_background_color(bg_color)
        .with_devtools(cfg!(debug_assertions))
        .with_custom_protocol("folio".into(), move |_webview_id, request| {
            let dir = protocol_storage_dir
                .lock()
                .map(|g| g.clone())
                .unwrap_or_else(|_| config::default_storage_dir());
            serve_folio_request(&request, &dir)
        })
        .with_ipc_handler(move |req| {
            let _ = ipc_proxy.send_event(UserEvent::Ipc(req.body().to_string()));
        })
        .with_navigation_handler(|url| {
            // Security: strictly restrict WebView navigation to local embedded assets only.
            url.starts_with("http://folio.localhost/")
                || url.starts_with("https://folio.localhost/")
                || url.starts_with("folio://")
        })
        .with_url("folio://localhost/index.html")
        .build(&window)
        .expect("Falha ao inicializar WebView2 nativo do Windows");
    apply_window_effect(&window, &webview, &state);

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::NewEvents(StartCause::Init) => {
                if !start_hidden {
                    summon_window(&window, &webview, &mut state);
                } else if state.config.sync_auto && state.config.is_sync_logged_in() {
                    let options = state.saved_sync_options();
                    let _ = state.spawn_sync_now(None, None, options);
                }
            }
            Event::UserEvent(user_event) => match user_event {
                UserEvent::GlobalHotkeyPressed(hk_id) => {
                    if let Some((rule_id, _)) = state
                        .active_custom_hotkeys
                        .iter()
                        .find(|(_, h)| h.id() == hk_id)
                        .cloned()
                    {
                        if let Some(rule) = state
                            .config
                            .custom_hotkeys
                            .iter()
                            .find(|r| r.id == rule_id)
                            .cloned()
                        {
                            summon_window(&window, &webview, &mut state);
                            emit_event(
                                &webview,
                                "custom-hotkey",
                                json!({
                                    "id": rule.id,
                                    "action": rule.action,
                                    "target": rule.target,
                                    "hotkey": rule.hotkey,
                                }),
                            );
                        }
                        return;
                    }

                    let is_direct_new = state
                        .active_new_note_hotkey
                        .is_some_and(|h| h.id() == hk_id);
                    let is_fg = is_window_active_foreground(&window);

                    if is_direct_new {
                        if is_fg && state.quick_note_open {
                            if state.quick_note_from_background {
                                hide_window(&window, &webview, &mut state);
                            } else {
                                state.quick_note_open = false;
                                emit_event(&webview, "close-quick-note", json!({}));
                            }
                        } else {
                            state.quick_note_from_background = !is_fg;
                            state.quick_note_open = true;
                            if !is_fg {
                                summon_window(&window, &webview, &mut state);
                            }
                            emit_event(
                                &webview,
                                "quick-summon",
                                json!({
                                    "createNew": true,
                                    "behavior": "new_note",
                                    "hotkey": state.config.new_note_hotkey
                                }),
                            );
                        }
                    } else if is_fg {
                        hide_window(&window, &webview, &mut state);
                    } else {
                        state.quick_note_open = false;
                        state.quick_note_from_background = false;
                        summon_window(&window, &webview, &mut state);
                        emit_event(
                            &webview,
                            "quick-summon",
                            json!({
                                "createNew": state.config.summon_behavior == "new_note" || state.config.create_note_on_hotkey,
                                "behavior": state.config.summon_behavior,
                                "hotkey": state.config.hotkey
                            }),
                        );
                    }
                }
                UserEvent::TrayToggle => {
                    if is_window_active_foreground(&window) {
                        hide_window(&window, &webview, &mut state);
                    } else {
                        state.quick_note_open = false;
                        state.quick_note_from_background = false;
                        summon_window(&window, &webview, &mut state);
                        emit_event(
                            &webview,
                            "quick-summon",
                            json!({
                                "createNew": state.config.summon_behavior == "new_note",
                                "behavior": state.config.summon_behavior,
                            }),
                        );
                    }
                }
                UserEvent::TrayMenu(id) => match id.as_str() {
                    tray::MENU_SHOW => {
                        summon_window(&window, &webview, &mut state);
                        emit_event(
                            &webview,
                            "quick-summon",
                            json!({
                                "createNew": state.config.summon_behavior == "new_note",
                                "behavior": state.config.summon_behavior,
                            }),
                        );
                    }
                    tray::MENU_NEW_NOTE => {
                        summon_window(&window, &webview, &mut state);
                        emit_event(
                            &webview,
                            "quick-summon",
                            json!({
                                "createNew": true,
                                "behavior": "new_note",
                            }),
                        );
                    }
                    tray::MENU_SETTINGS => {
                        summon_window(&window, &webview, &mut state);
                        emit_event(&webview, "open-settings", json!({}));
                    }
                    tray::MENU_QUIT => {
                        persist_window_geometry(&window, &mut state);
                        *control_flow = ControlFlow::Exit;
                    }
                    _ => {}
                },
                UserEvent::SyncTriggerDebounced(gen) => {
                    if state.sync_generation.load(Ordering::SeqCst) == gen
                        && state.config.sync_auto
                        && state.config.is_sync_logged_in()
                    {
                        let options = state.saved_sync_options();
                        let _ = state.spawn_sync_now(None, Some(&webview), options);
                    }
                }
                UserEvent::AsyncIpcResult { id, result } => {
                    send_ipc_response(&webview, id, result);
                }
                UserEvent::SyncPreviewed { ipc_id, result } => {
                    let response = result.and_then(|preview| {
                        // A renewed session must be kept even if nothing is synced
                        if let Some(access) = preview.refreshed_access_token.clone() {
                            state.config.sync_access_token = Some(access);
                            if let Some(refresh) = preview.refreshed_refresh_token.clone() {
                                state.config.sync_refresh_token = Some(refresh);
                            }
                            let _ = state.config.save();
                        }
                        let mut value = serde_json::to_value(&preview).map_err(|e| e.to_string())?;
                        value["excluded_folders"] = json!(state.config.sync_excluded_folders);
                        Ok(value)
                    });
                    send_ipc_response(&webview, ipc_id, response);
                }
                UserEvent::SyncCompleted {
                    manual_ipc_id,
                    result,
                } => match result {
                    Ok(outcome) => {
                        let mut cfg_dirty = false;
                        if let Some(acc) = outcome.refreshed_access_token.clone() {
                            state.config.sync_access_token = Some(acc);
                            cfg_dirty = true;
                        }
                        if let Some(rf) = outcome.refreshed_refresh_token.clone() {
                            state.config.sync_refresh_token = Some(rf);
                            cfg_dirty = true;
                        }
                        if state.config.vault_verifier.is_none()
                            && outcome.remote_vault_verifier.is_some()
                        {
                            state.config.vault_verifier = outcome.remote_vault_verifier.clone();
                            cfg_dirty = true;
                        }
                        state.config.last_sync_at = Some(outcome.synced_at.clone());
                        let _ = state.config.save();

                        let notes = state.storage.list_meta().unwrap_or_default();
                        let folders = state.storage.list_folders().unwrap_or_default();
                        let stats = state.storage.stats().ok();
                        let changed_on_disk =
                            outcome.pulled > 0 || outcome.deleted_local > 0 || outcome.conflicts > 0 || cfg_dirty;

                        let payload = json!({
                            "status": "ok",
                            "pulled": outcome.pulled,
                            "pushed": outcome.pushed,
                            "conflicts": outcome.conflicts,
                            "deletedLocal": outcome.deleted_local,
                            "syncedAt": outcome.synced_at,
                            "changedOnDisk": changed_on_disk,
                            "config": state.public_config(),
                            "notes": notes,
                            "folders": folders,
                            "stats": stats,
                        });

                        emit_event(&webview, "sync-state", payload.clone());
                        if let Some(ipc_id) = manual_ipc_id {
                            send_ipc_response(&webview, ipc_id, Ok(payload));
                        }
                    }
                    Err(err) => {
                        emit_event(
                            &webview,
                            "sync-state",
                            json!({
                                "status": "error",
                                "error": err,
                            }),
                        );
                        if let Some(ipc_id) = manual_ipc_id {
                            send_ipc_response(&webview, ipc_id, Err(err));
                        }
                    }
                },
                UserEvent::Ipc(raw_msg) => {
                    if let Ok(req) = serde_json::from_str::<IpcRequest>(&raw_msg) {
                        let should_quit = handle_ipc(req, &window, &webview, &mut state);
                        if should_quit {
                            persist_window_geometry(&window, &mut state);
                            *control_flow = ControlFlow::Exit;
                        }
                    }
                }
            },
            Event::WindowEvent { event, .. } => match event {
                WindowEvent::CloseRequested => {
                    if state.config.minimize_to_tray_on_close {
                        hide_window(&window, &webview, &mut state);
                    } else {
                        persist_window_geometry(&window, &mut state);
                        *control_flow = ControlFlow::Exit;
                    }
                }
                WindowEvent::Focused(false) => {
                    if state.config.hide_on_blur
                        && !state.modal_dialog_open
                        && window.is_visible()
                        && std::time::Instant::now() >= state.suppress_blur_until
                    {
                        hide_window(&window, &webview, &mut state);
                    }
                }
                WindowEvent::ThemeChanged(theme) => {
                    state.system_dark = matches!(theme, Theme::Dark);
                    if state.config.theme == ThemeMode::System {
                        let dark = state.resolved_dark();
                        apply_native_chrome(&window, dark);
                        emit_event(&webview, "theme-changed", json!({ "resolvedDark": dark }));
                    }
                }
                WindowEvent::Resized(_) => {
                    if window.is_visible() && !window.is_minimized() {
                        state.was_maximized = window.is_maximized();
                    }
                    emit_event(
                        &webview,
                        "window-state",
                        json!({ "maximized": window.is_maximized() }),
                    );
                }
                _ => {}
            },
            _ => {}
        }
    });
}

fn apply_native_chrome(window: &Window, dark: bool) {
    #[cfg(windows)]
    {
        let hwnd = window.hwnd();
        win_native::apply_window_chrome(hwnd, dark);
    }
    #[cfg(not(windows))]
    {
        let _ = (window, dark);
    }
}

/// Frosted texture: Windows Acrylic blurs whatever is behind and the WebView lets it through.
fn apply_window_effect(window: &Window, webview: &wry::WebView, state: &AppState) {
    let dark = state.resolved_dark();
    let opaque = if dark {
        (14, 14, 16, 255)
    } else {
        (239, 239, 241, 255)
    };
    #[cfg(windows)]
    {
        let frosted = state.config.system_texture == "frosted";
        let blurred = if frosted {
            let _ = window_vibrancy::clear_blur(window);
            let tint = if dark {
                (16, 16, 20, 125)
            } else {
                (244, 244, 247, 135)
            };
            window_vibrancy::apply_acrylic(window, Some(tint))
                .or_else(|_| window_vibrancy::apply_mica(window, Some(dark)))
                .is_ok()
        } else {
            let _ = window_vibrancy::clear_acrylic(window);
            let _ = window_vibrancy::clear_mica(window);
            let _ = window_vibrancy::clear_blur(window);
            false
        };
        let _ = webview.set_background_color(if blurred { (0, 0, 0, 0) } else { opaque });
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        let _ = webview.set_background_color(opaque);
    }
}

fn summon_window(window: &Window, webview: &wry::WebView, state: &mut AppState) {
    state.suppress_blur_until = std::time::Instant::now() + std::time::Duration::from_millis(320);
    let restore_max = state.was_maximized;
    window.set_minimized(false);
    window.set_visible(true);
    if restore_max {
        window.set_maximized(true);
    }
    #[cfg(windows)]
    {
        win_native::force_foreground(window.hwnd(), restore_max);
    }
    window.set_focus();
    emit_event(
        webview,
        "window-state",
        json!({ "maximized": restore_max || window.is_maximized() }),
    );

    // Hot-reload local disk changes (e.g., if files were synced while in tray)
    state.reconcile_vault_verifier_with_storage();
    if let (Ok(notes), Ok(folders), Ok(stats)) = (
        state.storage.list_meta(),
        state.storage.list_folders(),
        state.storage.stats(),
    ) {
        emit_event(
            webview,
            "disk-refresh",
            json!({
                "config": state.public_config(),
                "notes": notes,
                "folders": folders,
                "stats": stats,
            }),
        );
    }

    // Event-driven delta pull on window summon (at most once every 20s)
    if state.config.sync_auto && state.config.is_sync_logged_in() {
        let should_pull = state
            .last_sync_attempt
            .is_none_or(|t| t.elapsed() >= std::time::Duration::from_secs(20));
        if should_pull || state.sync_dirty {
            let options = state.saved_sync_options();
            let _ = state.spawn_sync_now(None, Some(webview), options);
        }
    }
}

fn is_window_active_foreground(window: &Window) -> bool {
    if !window.is_visible() || window.is_minimized() {
        return false;
    }
    if window.is_focused() {
        return true;
    }
    #[cfg(windows)]
    {
        win_native::is_window_foreground(window.hwnd())
    }
    #[cfg(not(windows))]
    {
        false
    }
}

fn hide_window(window: &Window, webview: &wry::WebView, state: &mut AppState) {
    state.quick_note_open = false;
    state.quick_note_from_background = false;
    if window.is_visible() && !window.is_minimized() {
        state.was_maximized = window.is_maximized();
        state.config.window_maximized = state.was_maximized;
    }
    persist_window_geometry(window, state);
    if state.config.auto_lock_on_hide && state.vault_session_key.is_some() {
        state.vault_session_key = None;
        emit_event(webview, "vault-locked", json!({}));
    }
    emit_event(webview, "flush-before-hide", json!({}));
    window.set_visible(false);

    // If any note was edited while the window was open, flush delta sync on hide
    if state.sync_dirty && state.config.sync_auto && state.config.is_sync_logged_in() {
        state.schedule_debounced_sync(450);
    }
}

fn persist_window_geometry(window: &Window, state: &mut AppState) {
    if window.is_visible() && !window.is_minimized() {
        state.config.window_maximized = window.is_maximized();
    }
    if window.is_maximized() || window.is_minimized() {
        let _ = state.config.save();
        return;
    }
    let scale = window.scale_factor();
    let size = window.inner_size().to_logical::<u32>(scale);
    if size.width >= 540 && size.height >= 400 {
        state.config.window_width = size.width;
        state.config.window_height = size.height;
    }
    if let Ok(pos) = window.outer_position() {
        let lp = pos.to_logical::<i32>(scale);
        if lp.x > -4000 && lp.y > -4000 {
            state.config.window_x = Some(lp.x);
            state.config.window_y = Some(lp.y);
        }
    }
    let _ = state.config.save();
}

fn serve_folio_request(
    request: &wry::http::Request<Vec<u8>>,
    storage_dir: &std::path::Path,
) -> Response<Cow<'static, [u8]>> {
    let clean = request.uri().path().trim_start_matches('/');
    if let Some(att_id) = clean.strip_prefix("attachments/") {
        return serve_local_attachment(att_id, request, storage_dir);
    }
    serve_embedded_asset(clean)
}

fn serve_local_attachment(
    att_id: &str,
    request: &wry::http::Request<Vec<u8>>,
    storage_dir: &std::path::Path,
) -> Response<Cow<'static, [u8]>> {
    if NoteStorage::validate_attachment_id(att_id).is_err() {
        return Response::builder()
            .status(StatusCode::BAD_REQUEST)
            .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
            .body(Cow::Borrowed(b"Invalid attachment id".as_slice()))
            .unwrap();
    }

    let path = storage_dir.join(storage::ATTACHMENTS_DIR).join(att_id);
    let Ok(bytes) = std::fs::read(&path) else {
        return Response::builder()
            .status(StatusCode::NOT_FOUND)
            .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
            .body(Cow::Borrowed(b"Attachment not found".as_slice()))
            .unwrap();
    };

    let total = bytes.len();
    let mime = storage::mime_for_attachment_id(att_id);

    if let Some(range_hdr) = request
        .headers()
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
    {
        if let Some(spec) = range_hdr.strip_prefix("bytes=") {
            if let Some((start_s, end_s)) = spec.split_once('-') {
                let start: usize = start_s.trim().parse().unwrap_or(0);
                let end: usize = if end_s.trim().is_empty() {
                    total.saturating_sub(1)
                } else {
                    end_s
                        .trim()
                        .parse()
                        .unwrap_or(total.saturating_sub(1))
                        .min(total.saturating_sub(1))
                };
                if start < total && start <= end {
                    let slice = bytes[start..=end].to_vec();
                    let len = slice.len();
                    return Response::builder()
                        .status(StatusCode::PARTIAL_CONTENT)
                        .header(header::CONTENT_TYPE, mime)
                        .header(header::ACCEPT_RANGES, "bytes")
                        .header(header::CONTENT_LENGTH, len.to_string())
                        .header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{total}"))
                        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                        .header(header::CACHE_CONTROL, "public, max-age=31536000, immutable")
                        .body(Cow::Owned(slice))
                        .unwrap();
                }
            }
        }
    }

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, total.to_string())
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::CACHE_CONTROL, "public, max-age=31536000, immutable")
        .body(Cow::Owned(bytes))
        .unwrap()
}

fn serve_embedded_asset(path: &str) -> Response<Cow<'static, [u8]>> {
    let clean = path.trim_start_matches('/');
    let (body, mime) = match clean {
        "" | "index.html" => (INDEX_HTML.as_bytes(), "text/html; charset=utf-8"),
        "styles.css" => (STYLES_CSS.as_bytes(), "text/css; charset=utf-8"),
        "app.js" => (APP_JS.as_bytes(), "application/javascript; charset=utf-8"),
        "icons.js" => (ICONS_JS.as_bytes(), "application/javascript; charset=utf-8"),
        "pwa_bridge.js" => (PWA_BRIDGE_JS.as_bytes(), "application/javascript; charset=utf-8"),
        "manifest.json" => (MANIFEST_JSON.as_bytes(), "application/manifest+json; charset=utf-8"),
        "textures/paper.jpg" => (TEX_PAPER_JPG, "image/jpeg"),
        "textures/crumpled.jpg" => (TEX_CRUMPLED_JPG, "image/jpeg"),
        "textures/linen.jpg" => (TEX_LINEN_JPG, "image/jpeg"),
        _ => {
            return Response::builder()
                .status(StatusCode::NOT_FOUND)
                .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
                .body(Cow::Borrowed(b"Not Found".as_slice()))
                .unwrap();
        }
    };

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header("X-Content-Type-Options", "nosniff")
        .header(
            "Content-Security-Policy",
            "default-src 'self' http://folio.localhost https://folio.localhost folio:; \
             script-src 'self' http://folio.localhost https://folio.localhost folio:; \
             style-src 'self' 'unsafe-inline' http://folio.localhost https://folio.localhost folio:; \
             img-src 'self' http://folio.localhost https://folio.localhost folio: data: blob:; \
             media-src 'self' http://folio.localhost https://folio.localhost folio: blob:; \
             frame-src 'self' http://folio.localhost https://folio.localhost folio: blob:; \
             object-src 'self' http://folio.localhost https://folio.localhost folio: blob:; \
             connect-src 'self' http://folio.localhost https://folio.localhost folio:; \
             base-uri 'self'; \
             frame-ancestors 'none';",
        )
        .body(Cow::Borrowed(body))
        .unwrap()
}

fn safe_js_json(val: &Value) -> String {
    serde_json::to_string(val)
        .unwrap_or_else(|_| "null".to_string())
        .replace('\u{2028}', "\\u2028")
        .replace('\u{2029}', "\\u2029")
}

fn send_ipc_response(webview: &wry::WebView, id: u64, res: Result<Value, String>) {
    let payload = match res {
        Ok(data) => json!({ "id": id, "ok": true, "data": data }),
        Err(err) => json!({ "id": id, "ok": false, "error": err }),
    };
    let script = format!("window.__folioResolve({});", safe_js_json(&payload));
    let _ = webview.evaluate_script(&script);
}

fn emit_event(webview: &wry::WebView, name: &str, data: Value) {
    let payload = json!({ "event": name, "data": data });
    let script = format!(
        "window.__folioEvent && window.__folioEvent({});",
        safe_js_json(&payload)
    );
    let _ = webview.evaluate_script(&script);
}

/// Processes a single IPC request from the UI. Returns `true` if the app should exit.
fn handle_ipc(
    req: IpcRequest,
    window: &Window,
    webview: &wry::WebView,
    state: &mut AppState,
) -> bool {
    let id = req.id;
    let payload = req.payload;

    if req.cmd == "window_action" {
        let action = payload.get("action").and_then(|v| v.as_str()).unwrap_or("");
        match action {
            "drag" => {
                let _ = window.drag_window();
            }
            "minimize" => {
                window.set_minimized(true);
            }
            "maximize" => {
                let next = !window.is_maximized();
                window.set_maximized(next);
                emit_event(webview, "window-state", json!({ "maximized": next }));
            }
            "hide" => {
                hide_window(window, webview, state);
            }
            "close" => {
                if state.config.minimize_to_tray_on_close {
                    hide_window(window, webview, state);
                } else {
                    send_ipc_response(webview, id, Ok(json!({ "closing": true })));
                    return true;
                }
            }
            "quit" => {
                send_ipc_response(webview, id, Ok(json!({ "closing": true })));
                return true;
            }
            _ => {}
        }
        send_ipc_response(webview, id, Ok(json!({ "ok": true })));
        return false;
    }

    // Async non-blocking AI / MCP / ACP commands (never freeze the main UI thread!)
    match req.cmd.as_str() {
        "detect_local_ai" => {
            let proxy = state.proxy.clone();
            std::thread::spawn(move || {
                let res = Ok(mcp::detect_local_ai_services());
                let _ = proxy.send_event(UserEvent::AsyncIpcResult { id, result: res });
            });
            return false;
        }
        "list_ai_models" => {
            if !state.config.ai_enabled {
                send_ipc_response(webview, id, Err("Ative a IA primeiro no topo da seção IA e MCP.".to_string()));
                return false;
            }
            let provider = payload.get("provider").and_then(|v| v.as_str()).unwrap_or(&state.config.ai_provider).to_string();
            let api_key = payload.get("api_key").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()).unwrap_or(&state.config.ai_api_key).to_string();
            let base_url = payload.get("base_url").and_then(|v| v.as_str()).unwrap_or(&state.config.ai_base_url).to_string();
            let acp_cmd = payload.get("acp_command").and_then(|v| v.as_str()).unwrap_or(&state.config.ai_acp_command).to_string();
            let acp_args = payload.get("acp_args").and_then(|v| v.as_str()).unwrap_or(&state.config.ai_acp_args).to_string();
            let proxy = state.proxy.clone();
            std::thread::spawn(move || {
                let res = mcp::list_ai_models(&provider, &api_key, &base_url, &acp_cmd, &acp_args)
                    .map(|models| json!({ "models": models }));
                let _ = proxy.send_event(UserEvent::AsyncIpcResult { id, result: res });
            });
            return false;
        }
        "test_ai_connection" => {
            if !state.config.ai_enabled {
                send_ipc_response(webview, id, Err("Ative a IA primeiro no topo da seção IA e MCP.".to_string()));
                return false;
            }
            let provider = payload.get("provider").and_then(|v| v.as_str()).unwrap_or(&state.config.ai_provider).to_string();
            let api_key = payload.get("api_key").and_then(|v| v.as_str()).filter(|s| !s.trim().is_empty()).unwrap_or(&state.config.ai_api_key).to_string();
            let base_url = payload.get("base_url").and_then(|v| v.as_str()).unwrap_or(&state.config.ai_base_url).to_string();
            let model = payload.get("model").and_then(|v| v.as_str()).unwrap_or(&state.config.ai_model).to_string();
            let acp_cmd = payload.get("acp_command").and_then(|v| v.as_str()).unwrap_or(&state.config.ai_acp_command).to_string();
            let acp_args = payload.get("acp_args").and_then(|v| v.as_str()).unwrap_or(&state.config.ai_acp_args).to_string();
            let proxy = state.proxy.clone();
            std::thread::spawn(move || {
                let res = mcp::test_ai_connection(&provider, &api_key, &base_url, &model, &acp_cmd, &acp_args);
                let _ = proxy.send_event(UserEvent::AsyncIpcResult { id, result: res });
            });
            return false;
        }
        "ai_run_prompt" => {
            if !state.config.ai_enabled {
                send_ipc_response(webview, id, Err("Os recursos de IA estão desligados nas configurações.".to_string()));
                return false;
            }
            let prompt = match str_field(&payload, "prompt") {
                Ok(p) => p.to_string(),
                Err(e) => {
                    send_ipc_response(webview, id, Err(e));
                    return false;
                }
            };
            let system = payload
                .get("system")
                .and_then(|v| v.as_str())
                .unwrap_or("Você é um assistente de escrita integrado ao Vinco. Responda em português de forma clara, direta e em Markdown limpo.")
                .to_string();
            let provider = state.config.ai_provider.clone();
            let api_key = state.config.ai_api_key.clone();
            let base_url = state.config.ai_base_url.clone();
            let model = state.config.ai_model.clone();
            let acp_cmd = state.config.ai_acp_command.clone();
            let acp_args = state.config.ai_acp_args.clone();
            let proxy = state.proxy.clone();
            std::thread::spawn(move || {
                let res = mcp::run_ai_prompt(&provider, &api_key, &base_url, &model, &acp_cmd, &acp_args, &system, &prompt)
                    .map(|reply| json!({ "reply": reply }));
                let _ = proxy.send_event(UserEvent::AsyncIpcResult { id, result: res });
            });
            return false;
        }
        "test_mcp_server" => {
            let url = match str_field(&payload, "url") {
                Ok(u) => u.to_string(),
                Err(e) => {
                    send_ipc_response(webview, id, Err(e));
                    return false;
                }
            };
            let api_key = payload.get("api_key").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let proxy = state.proxy.clone();
            std::thread::spawn(move || {
                let res = mcp::test_mcp_server(&url, &api_key);
                let _ = proxy.send_event(UserEvent::AsyncIpcResult { id, result: res });
            });
            return false;
        }
        _ => {}
    }

    // What a sync would move, read before the person confirms it
    if req.cmd == "sync_preview" {
        if !state.config.is_sync_logged_in() {
            send_ipc_response(
                webview,
                id,
                Err("Faça login em uma conta primeiro para sincronizar na nuvem.".to_string()),
            );
        } else if !state.spawn_sync_preview(id) {
            send_ipc_response(
                webview,
                id,
                Err("Uma sincronização já está em andamento.".to_string()),
            );
        }
        return false;
    }

    // Async non-blocking manual sync command
    if req.cmd == "sync_now" {
        if !state.config.is_sync_logged_in() {
            send_ipc_response(
                webview,
                id,
                Err("Faça login em uma conta primeiro para sincronizar na nuvem.".to_string()),
            );
            return false;
        }
        if let Some(list) = payload.get("excluded_folders").and_then(|v| v.as_array()) {
            state.config.sync_excluded_folders = list
                .iter()
                .filter_map(|v| v.as_str().map(str::to_string))
                .collect();
            let _ = state.config.save();
        }
        let mut options = state.saved_sync_options();
        options.send = payload.get("send").and_then(|v| v.as_bool()).unwrap_or(true);
        options.receive = payload.get("receive").and_then(|v| v.as_bool()).unwrap_or(true);
        if !state.spawn_sync_now(Some(id), Some(webview), options) {
            send_ipc_response(
                webview,
                id,
                Err("Uma sincronização já está em andamento.".to_string()),
            );
        }
        return false;
    }

    let result = dispatch_ipc(req.cmd.as_str(), payload, window, webview, state);
    send_ipc_response(webview, id, result);
    false
}

fn dispatch_ipc(
    cmd: &str,
    payload: Value,
    window: &Window,
    webview: &wry::WebView,
    state: &mut AppState,
) -> Result<Value, String> {
    match cmd {
        "bootstrap" => {
            let notes = state.storage.list_meta()?;
            let folders = state.storage.list_folders()?;
            let stats = state.storage.stats()?;
            Ok(json!({
                "config": state.public_config(),
                "notes": notes,
                "folders": folders,
                "stats": stats,
                "maximized": window.is_maximized(),
                "vaultUnlocked": state.vault_session_key.is_some(),
            }))
        }
        "list_notes" => {
            let notes = state.storage.list_meta()?;
            let folders = state.storage.list_folders()?;
            let stats = state.storage.stats()?;
            Ok(json!({ "notes": notes, "folders": folders, "stats": stats }))
        }
        "list_folders" => {
            let folders = state.storage.list_folders()?;
            Ok(json!({ "folders": folders }))
        }
        "spell_suggest" => {
            let word = payload.get("word").and_then(|v| v.as_str()).unwrap_or("");
            let lang = payload.get("lang").and_then(|v| v.as_str()).unwrap_or("pt-BR");
            let res = win_native::spell_suggest_word(word, lang)?;
            Ok(json!(res))
        }
        "spell_correct_text" => {
            let text = payload.get("text").and_then(|v| v.as_str()).unwrap_or("");
            let lang = payload.get("lang").and_then(|v| v.as_str()).unwrap_or("pt-BR");
            let res = win_native::spell_correct_text(text, lang)?;
            Ok(json!(res))
        }
        "create_folder" => {
            let raw = str_field(&payload, "folder")?;
            let folder = state.storage.create_folder(raw)?;
            let folders = state.storage.list_folders()?;
            Ok(json!({ "folder": folder, "folders": folders }))
        }
        "rename_folder" => {
            let old_raw = str_field(&payload, "old_folder")?;
            let new_raw = str_field(&payload, "new_folder")?;
            let (old_norm, new_norm) = state.storage.rename_folder(old_raw, new_raw)?;
            let notes = state.storage.list_meta()?;
            let folders = state.storage.list_folders()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({
                "old_folder": old_norm,
                "new_folder": new_norm,
                "notes": notes,
                "folders": folders,
                "stats": stats
            }))
        }
        "delete_folder" => {
            let raw = str_field(&payload, "folder")?;
            let folder = state.storage.delete_folder(raw)?;
            let notes = state.storage.list_meta()?;
            let folders = state.storage.list_folders()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({
                "folder": folder,
                "notes": notes,
                "folders": folders,
                "stats": stats
            }))
        }
        "move_note" => {
            let note_id = str_field(&payload, "id")?;
            let folder = payload
                .get("folder")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let meta = state.storage.move_note_to_folder(note_id, folder)?;
            let notes = state.storage.list_meta()?;
            let folders = state.storage.list_folders()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "meta": meta, "notes": notes, "folders": folders, "stats": stats }))
        }
        "clear_quick_note" => {
            state.quick_note_open = false;
            state.quick_note_from_background = false;
            Ok(json!({ "ok": true }))
        }
        "get_note" => {
            state.quick_note_open = false;
            state.quick_note_from_background = false;
            let note_id = str_field(&payload, "id")?;
            let note = state
                .storage
                .get_note(note_id, state.vault_session_key.as_deref())?;
            Ok(json!({ "note": note }))
        }
        "create_note" => {
            let title = payload
                .get("title")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let content = payload
                .get("content")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let folder = payload
                .get("folder")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let calendar_date = payload
                .get("calendar_date")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let note = state
                .storage
                .create_note_with_calendar(title, content, folder, calendar_date)?;
            let notes = state.storage.list_meta()?;
            let folders = state.storage.list_folders()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(2500);
            Ok(json!({ "note": note, "notes": notes, "folders": folders, "stats": stats }))
        }
        "set_calendar_date" => {
            let note_id = str_field(&payload, "id")?;
            let calendar_date = payload.get("calendar_date").and_then(|v| v.as_str());
            let meta = state.storage.set_calendar_date(note_id, calendar_date)?;
            let notes = state.storage.list_meta()?;
            let folders = state.storage.list_folders()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "meta": meta, "notes": notes, "folders": folders, "stats": stats }))
        }
        "save_note" => {
            let note_id = str_field(&payload, "id")?;
            let title = payload
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let content = payload
                .get("content")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let meta = state.storage.save_note(
                note_id,
                title,
                content,
                state.vault_session_key.as_deref(),
            )?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(3200);
            Ok(json!({ "meta": meta, "stats": stats }))
        }
        "toggle_pin" => {
            let note_id = str_field(&payload, "id")?;
            let pinned = payload
                .get("pinned")
                .and_then(|v| v.as_bool())
                .ok_or_else(|| "Campo pinned obrigatório.".to_string())?;
            let meta = state.storage.set_pinned(note_id, pinned)?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "meta": meta, "notes": notes, "stats": stats }))
        }
        "toggle_favorite" => {
            let note_id = str_field(&payload, "id")?;
            let favorite = payload
                .get("favorite")
                .and_then(|v| v.as_bool())
                .ok_or_else(|| "Campo favorite obrigatório.".to_string())?;
            let meta = state.storage.set_favorite(note_id, favorite)?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "meta": meta, "notes": notes, "stats": stats }))
        }
        "set_note_color" => {
            let note_id = str_field(&payload, "id")?;
            let color = payload
                .get("color")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let meta = state.storage.set_color(note_id, color)?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "meta": meta, "notes": notes, "stats": stats }))
        }
        "set_note_icon" => {
            let note_id = str_field(&payload, "id")?;
            let icon = payload
                .get("icon")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let meta = state.storage.set_icon(note_id, icon)?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "meta": meta, "notes": notes, "stats": stats }))
        }
        "open_external_url" => {
            let url = str_field(&payload, "url")?;
            win_native::open_external_url(url)?;
            Ok(json!({ "ok": true }))
        }
        "get_note_properties" => {
            let note_id = str_field(&payload, "id")?;
            let props = state
                .storage
                .get_note_properties(note_id, state.vault_session_key.as_deref())?;
            Ok(json!({ "properties": props }))
        }
        "reveal_note_file" => {
            let note_id = str_field(&payload, "id")?;
            let path = state.storage.note_disk_path_by_id(note_id)?;
            win_native::reveal_file(&path)?;
            Ok(json!({ "ok": true }))
        }
        "save_attachment" => {
            let name = str_field(&payload, "name")?;
            let data_b64 = str_field(&payload, "data_base64")?;
            let bytes = B64
                .decode(data_b64.trim())
                .map_err(|_| "Dados do anexo inválidos (base64).".to_string())?;
            let meta = state.storage.save_attachment_bytes(name, &bytes)?;
            Ok(json!({ "attachment": meta }))
        }
        "pick_attachment_file" => {
            let kind = payload
                .get("kind")
                .and_then(|v| v.as_str())
                .unwrap_or("any");
            state.modal_dialog_open = true;
            let mut dialog = rfd::FileDialog::new().set_title("Anexar mídia ou documento à nota");
            dialog = match kind {
                "image" => dialog.add_filter(
                    "Imagens (WebP, PNG, JPG, GIF, SVG)",
                    &["webp", "png", "jpg", "jpeg", "gif", "svg", "bmp"],
                ),
                "video" => dialog.add_filter(
                    "Vídeos (MP4, WebM, MOV, MKV, AVI)",
                    &["mp4", "webm", "mov", "m4v", "mkv", "avi", "ogv"],
                ),
                "pdf" => dialog.add_filter(
                    "PDF e Documentos",
                    &[
                        "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "md",
                        "json", "xml", "html", "yml", "yaml", "rtf", "odt", "zip",
                    ],
                ),
                "audio" => dialog.add_filter(
                    "Áudio (MP3, M4A, WAV, OGG, AAC, FLAC)",
                    &["mp3", "m4a", "wav", "ogg", "aac", "flac"],
                ),
                _ => dialog
                    .add_filter(
                        "Todos suportados",
                        &[
                            "webp", "png", "jpg", "jpeg", "gif", "svg", "bmp",
                            "mp4", "webm", "mov", "m4v", "mkv", "avi", "ogv",
                            "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "md",
                            "json", "xml", "html", "yml", "yaml", "rtf", "odt", "zip",
                            "mp3", "m4a", "wav", "ogg", "aac", "flac",
                        ],
                    )
                    .add_filter("Imagens", &["webp", "png", "jpg", "jpeg", "gif", "svg", "bmp"])
                    .add_filter("Vídeos", &["mp4", "webm", "mov", "m4v", "mkv", "avi", "ogv"])
                    .add_filter(
                        "PDF e Documentos",
                        &["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "md", "json"],
                    )
                    .add_filter("Áudio", &["mp3", "m4a", "wav", "ogg", "aac", "flac"]),
            };
            let chosen = dialog.pick_file();
            state.modal_dialog_open = false;
            state.suppress_blur_until =
                std::time::Instant::now() + std::time::Duration::from_millis(350);

            let Some(path) = chosen else {
                return Ok(json!({ "picked": false }));
            };

            let file_name = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("anexo")
                .to_string();
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();

            let (classified_kind, mime, max_bytes) = storage::classify_attachment_ext(&ext)?;
            let meta_fs = std::fs::metadata(&path)
                .map_err(|e| format!("Não foi possível ler o arquivo selecionado: {e}"))?;
            let raw_size = meta_fs.len();

            if classified_kind == "image" && ext != "gif" && ext != "svg" {
                // Allow up to 35 MB raw source image so client Canvas can compress to <= 5 MB WebP
                if raw_size > 35 * 1024 * 1024 {
                    return Err("Imagem original muito grande (máx. 35 MB antes da compressão).".to_string());
                }
                let bytes = std::fs::read(&path)
                    .map_err(|e| format!("Erro ao ler imagem: {e}"))?;
                let b64 = B64.encode(&bytes);
                Ok(json!({
                    "picked": true,
                    "needsCompression": true,
                    "name": file_name,
                    "mime": mime,
                    "size": raw_size,
                    "data_base64": b64,
                }))
            } else {
                if raw_size > max_bytes {
                    let max_mb = max_bytes / (1024 * 1024);
                    return Err(format!(
                        "Arquivo excede o limite de {max_mb} MB (tamanho: {:.1} MB).",
                        (raw_size as f64) / (1024.0 * 1024.0)
                    ));
                }
                let bytes = std::fs::read(&path)
                    .map_err(|e| format!("Erro ao ler arquivo: {e}"))?;
                let att = state.storage.save_attachment_bytes(&file_name, &bytes)?;
                Ok(json!({
                    "picked": true,
                    "needsCompression": false,
                    "attachment": att,
                }))
            }
        }
        "delete_attachment" => {
            let att_id = str_field(&payload, "id")?;
            let removed = state.storage.delete_attachment_if_unused(att_id)?;
            Ok(json!({ "removed": removed }))
        }
        "reveal_attachment" => {
            let att_id = str_field(&payload, "id")?;
            let path = state.storage.attachment_disk_path(att_id)?;
            if !path.exists() {
                return Err("Anexo não encontrado no disco local.".to_string());
            }
            win_native::reveal_file(&path)?;
            Ok(json!({ "ok": true }))
        }
        "open_attachment" => {
            let att_id = str_field(&payload, "id")?;
            let path = state.storage.attachment_disk_path(att_id)?;
            if !path.exists() {
                return Err("Anexo não encontrado no disco local.".to_string());
            }
            win_native::open_local_file(&path)?;
            Ok(json!({ "ok": true }))
        }
        "export_attachment" => {
            let att_id = str_field(&payload, "id")?;
            let suggested = payload
                .get("name")
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(att_id);
            let src_path = state.storage.attachment_disk_path(att_id)?;
            if !src_path.exists() {
                return Err("Anexo não encontrado no disco local.".to_string());
            }
            state.modal_dialog_open = true;
            let dest = rfd::FileDialog::new()
                .set_title("Salvar cópia do anexo")
                .set_file_name(suggested)
                .save_file();
            state.modal_dialog_open = false;
            state.suppress_blur_until =
                std::time::Instant::now() + std::time::Duration::from_millis(350);
            if let Some(dest_path) = dest {
                std::fs::copy(&src_path, &dest_path)
                    .map_err(|e| format!("Não foi possível salvar cópia do anexo: {e}"))?;
                Ok(json!({ "exported": true, "path": dest_path.to_string_lossy() }))
            } else {
                Ok(json!({ "exported": false }))
            }
        }
        "batch_action" => {
            let action = str_field(&payload, "action")?;
            let ids: Vec<String> = payload
                .get("ids")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| v.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();
            if ids.is_empty() {
                return Err("Nenhuma nota selecionada.".to_string());
            }

            let folder_arg = payload
                .get("folder")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let color_arg = payload
                .get("color")
                .and_then(|v| v.as_str())
                .unwrap_or("");

            let pass_opt: Option<String> = if matches!(action, "lock" | "unlock") {
                let verifier = state
                    .config
                    .vault_verifier
                    .clone()
                    .ok_or_else(|| "VAULT_NOT_CONFIGURED".to_string())?;
                if let Some(p) = payload.get("password").and_then(|v| v.as_str()) {
                    if !crypto::verify_password(p, &verifier) {
                        return Err("Senha do cofre incorreta.".to_string());
                    }
                    state.vault_session_key = Some(p.to_string());
                    Some(p.to_string())
                } else if let Some(session) = state.vault_session_key.clone() {
                    Some(session)
                } else {
                    return Err("VAULT_LOCKED".to_string());
                }
            } else {
                None
            };

            let mut affected = 0usize;
            let mut deleted: Vec<String> = Vec::new();
            for id in &ids {
                let ok = match action {
                    "pin" => state.storage.set_pinned(id, true).is_ok(),
                    "unpin" => state.storage.set_pinned(id, false).is_ok(),
                    "favorite" => state.storage.set_favorite(id, true).is_ok(),
                    "unfavorite" => state.storage.set_favorite(id, false).is_ok(),
                    "trash" => state.storage.set_trashed(id, true).is_ok(),
                    "restore" => state.storage.set_trashed(id, false).is_ok(),
                    "delete" => {
                        let ok = state.storage.delete_permanently(id).is_ok();
                        if ok {
                            deleted.push(id.clone());
                        }
                        ok
                    }
                    "move" => state.storage.move_note_to_folder(id, folder_arg).is_ok(),
                    "color" => state.storage.set_color(id, color_arg).is_ok(),
                    "lock" => {
                        if let Some(ref pass) = pass_opt {
                            state.storage.lock_note(id, pass).is_ok()
                        } else {
                            false
                        }
                    }
                    "unlock" => {
                        if let Some(ref pass) = pass_opt {
                            state.storage.unlock_permanently(id, pass).is_ok()
                        } else {
                            false
                        }
                    }
                    _ => return Err(format!("Ação em lote inválida: {action}")),
                };
                if ok {
                    affected += 1;
                }
            }

            let notes = state.storage.list_meta()?;
            let folders = state.storage.list_folders()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            if !deleted.is_empty() {
                state.forget_deleted_notes(&deleted)?;
            }
            Ok(json!({
                "affected": affected,
                "config": state.public_config(),
                "notes": notes,
                "folders": folders,
                "stats": stats,
                "vaultUnlocked": state.vault_session_key.is_some()
            }))
        }
        "trash_note" => {
            let note_id = str_field(&payload, "id")?;
            let _ = state.storage.set_trashed(note_id, true)?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "notes": notes, "stats": stats }))
        }
        "restore_note" => {
            let note_id = str_field(&payload, "id")?;
            let _ = state.storage.set_trashed(note_id, false)?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "notes": notes, "stats": stats }))
        }
        "delete_permanent" => {
            let note_id = str_field(&payload, "id")?;
            state.storage.delete_permanently(note_id)?;
            state.forget_deleted_notes(&[note_id.to_string()])?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "notes": notes, "stats": stats, "config": state.public_config() }))
        }
        "empty_trash" => {
            let trashed: Vec<String> = state
                .storage
                .list_meta()?
                .into_iter()
                .filter(|n| n.trashed)
                .map(|n| n.id)
                .collect();
            let removed = state.storage.empty_trash()?;
            state.forget_deleted_notes(&trashed)?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "removed": removed, "notes": notes, "stats": stats, "config": state.public_config() }))
        }
        "duplicate_note" => {
            let note_id = str_field(&payload, "id")?;
            let note = state
                .storage
                .duplicate_note(note_id, state.vault_session_key.as_deref())?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1500);
            Ok(json!({ "note": note, "notes": notes, "stats": stats }))
        }
        "update_config" => {
            let result = apply_config_patch(&payload, window, state);
            if payload.get("system_texture").is_some() || payload.get("theme").is_some() {
                apply_window_effect(window, webview, state);
            }
            result
        }
        "test_ai_connection" => {
            if !state.config.ai_enabled {
                return Err("Ative a IA primeiro no topo da seção IA e MCP.".to_string());
            }
            let provider = payload
                .get("provider")
                .and_then(|v| v.as_str())
                .unwrap_or(&state.config.ai_provider);
            let api_key = payload
                .get("api_key")
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(&state.config.ai_api_key);
            let base_url = payload
                .get("base_url")
                .and_then(|v| v.as_str())
                .unwrap_or(&state.config.ai_base_url);
            let model = payload
                .get("model")
                .and_then(|v| v.as_str())
                .unwrap_or(&state.config.ai_model);
            let acp_cmd = payload
                .get("acp_command")
                .and_then(|v| v.as_str())
                .unwrap_or(&state.config.ai_acp_command);
            let acp_args = payload
                .get("acp_args")
                .and_then(|v| v.as_str())
                .unwrap_or(&state.config.ai_acp_args);
            mcp::test_ai_connection(provider, api_key, base_url, model, acp_cmd, acp_args)
        }
        "list_ai_models" => {
            if !state.config.ai_enabled {
                return Err("Ative a IA primeiro no topo da seção IA e MCP.".to_string());
            }
            let provider = payload
                .get("provider")
                .and_then(|v| v.as_str())
                .unwrap_or(&state.config.ai_provider);
            let api_key = payload
                .get("api_key")
                .and_then(|v| v.as_str())
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(&state.config.ai_api_key);
            let base_url = payload
                .get("base_url")
                .and_then(|v| v.as_str())
                .unwrap_or(&state.config.ai_base_url);
            let acp_cmd = payload
                .get("acp_command")
                .and_then(|v| v.as_str())
                .unwrap_or(&state.config.ai_acp_command);
            let acp_args = payload
                .get("acp_args")
                .and_then(|v| v.as_str())
                .unwrap_or(&state.config.ai_acp_args);
            let models = mcp::list_ai_models(provider, api_key, base_url, acp_cmd, acp_args)?;
            Ok(json!({ "models": models }))
        }
        "detect_local_ai" => Ok(mcp::detect_local_ai_services()),
        "ai_run_prompt" => {
            if !state.config.ai_enabled {
                return Err("Os recursos de IA estão desligados nas configurações.".to_string());
            }
            let system = payload
                .get("system")
                .and_then(|v| v.as_str())
                .unwrap_or("Você é um assistente de escrita integrado ao Vinco. Responda em português de forma clara, direta e em Markdown limpo.");
            let prompt = str_field(&payload, "prompt")?;
            let reply = mcp::run_ai_prompt(
                &state.config.ai_provider,
                &state.config.ai_api_key,
                &state.config.ai_base_url,
                &state.config.ai_model,
                &state.config.ai_acp_command,
                &state.config.ai_acp_args,
                system,
                prompt,
            )?;
            Ok(json!({ "reply": reply }))
        }
        "test_mcp_server" => {
            let url = str_field(&payload, "url")?;
            let api_key = payload.get("api_key").and_then(|v| v.as_str()).unwrap_or("");
            mcp::test_mcp_server(url, api_key)
        }
        "save_custom_theme" => {
            let mut theme: CustomTheme = serde_json::from_value(
                payload
                    .get("theme")
                    .cloned()
                    .ok_or_else(|| "Objeto theme obrigatório.".to_string())?,
            )
            .map_err(|e| format!("Tema personalizado inválido: {e}"))?;
            theme.name = theme.name.trim().chars().take(40).collect();
            if theme.name.is_empty() {
                return Err("Digite um nome para o tema.".to_string());
            }
            if theme.id.trim().is_empty() {
                theme.id = format!("custom_{}", &uuid::Uuid::new_v4().simple().to_string()[..8]);
            }
            if let Some(existing) = state
                .config
                .custom_themes
                .iter_mut()
                .find(|t| t.id == theme.id)
            {
                *existing = theme.clone();
            } else {
                state.config.custom_themes.push(theme.clone());
            }
            if payload
                .get("activate")
                .and_then(|v| v.as_bool())
                .unwrap_or(true)
            {
                state.config.active_theme_id = theme.id.clone();
                state.config.theme_overrides_light = None;
                state.config.theme_overrides_dark = None;
            }
            state.config.clamp_values();
            state.config.save()?;
            Ok(json!({ "config": state.public_config(), "theme": theme }))
        }
        "delete_custom_theme" => {
            let theme_id = str_field(&payload, "id")?;
            state.config.custom_themes.retain(|t| t.id != theme_id);
            if state.config.active_theme_id == theme_id {
                state.config.active_theme_id = "neutral".to_string();
                state.config.theme_overrides_light = None;
                state.config.theme_overrides_dark = None;
            }
            state.config.save()?;
            Ok(json!({ "config": state.public_config() }))
        }
        "set_hotkey" => {
            let raw = str_field(&payload, "hotkey")?;
            let canonical = state.register_hotkey_string(raw)?;
            state.config.hotkey = canonical;
            state.config.save()?;
            state.rebuild_tray();
            Ok(json!({ "config": state.public_config() }))
        }
        "set_new_note_hotkey" => {
            let raw = str_field(&payload, "hotkey")?;
            let canonical = state.register_new_note_hotkey_string(raw)?;
            state.config.new_note_hotkey = canonical;
            state.config.save()?;
            Ok(json!({ "config": state.public_config() }))
        }
        "pick_storage_dir" => {
            state.modal_dialog_open = true;
            let chosen = rfd::FileDialog::new()
                .set_title("Escolher pasta local para notas do Vinco")
                .set_directory(state.storage.dir())
                .pick_folder();
            state.modal_dialog_open = false;
            state.suppress_blur_until =
                std::time::Instant::now() + std::time::Duration::from_millis(350);

            if let Some(dir) = chosen {
                let new_storage = NoteStorage::new(dir.clone())?;
                state.storage = new_storage;
                if let Ok(mut guard) = state.storage_dir_shared.lock() {
                    *guard = dir.clone();
                }
                state.config.storage_dir = dir.to_string_lossy().into_owned();
                state.reconcile_vault_verifier_with_storage();
                state.config.save()?;
                let notes = state.storage.list_meta()?;
                let folders = state.storage.list_folders()?;
                let stats = state.storage.stats()?;
                Ok(json!({
                    "changed": true,
                    "config": state.public_config(),
                    "notes": notes,
                    "folders": folders,
                    "stats": stats
                }))
            } else {
                Ok(json!({ "changed": false }))
            }
        }
        "reveal_storage_dir" => {
            win_native::reveal_folder(state.storage.dir())?;
            Ok(json!({ "ok": true }))
        }
        "export_note" => {
            let note_id = str_field(&payload, "id")?;
            let note = state
                .storage
                .get_note(note_id, state.vault_session_key.as_deref())?;
            if note.locked && !note.unlocked {
                Err("Desbloqueie a nota antes de exportá-la.".to_string())
            } else {
                let suggested = format!("{}.md", sanitize_export_name(&note.title));
                state.modal_dialog_open = true;
                let dest = rfd::FileDialog::new()
                    .set_title("Exportar nota em Markdown")
                    .set_file_name(&suggested)
                    .add_filter("Markdown", &["md"])
                    .add_filter("Texto", &["txt"])
                    .save_file();
                state.modal_dialog_open = false;
                state.suppress_blur_until =
                    std::time::Instant::now() + std::time::Duration::from_millis(350);
                if let Some(path) = dest {
                    config::atomic_write_bytes(&path, note.content.as_bytes())?;
                    Ok(json!({ "exported": true, "path": path.to_string_lossy() }))
                } else {
                    Ok(json!({ "exported": false }))
                }
            }
        }
        "export_backup" => {
            let backup_json = state.storage.export_all_json()?;
            let today = chrono::Local::now().format("%Y-%m-%d");
            state.modal_dialog_open = true;
            let dest = rfd::FileDialog::new()
                .set_title("Exportar backup local do Vinco")
                .set_file_name(format!("folio-backup-{today}.json"))
                .add_filter("JSON", &["json"])
                .save_file();
            state.modal_dialog_open = false;
            state.suppress_blur_until =
                std::time::Instant::now() + std::time::Duration::from_millis(350);
            if let Some(path) = dest {
                config::atomic_write_bytes(&path, backup_json.as_bytes())?;
                Ok(json!({ "exported": true, "path": path.to_string_lossy() }))
            } else {
                Ok(json!({ "exported": false }))
            }
        }
        "set_vault_password" => {
            let new_pass = str_field(&payload, "new_password")?;
            let current_pass = payload
                .get("current_password")
                .and_then(|v| v.as_str())
                .unwrap_or("");

            if let Some(existing_verifier) = state.config.vault_verifier.as_deref() {
                if !crypto::verify_password(current_pass, existing_verifier) {
                    return Err("A senha atual do cofre está incorreta.".to_string());
                }
                let _ = state.storage.reencrypt_all_locked(current_pass, new_pass)?;
            }

            let verifier = crypto::create_verifier(new_pass)?;
            state.config.vault_verifier = Some(verifier.clone());
            state.storage.mirror_vault_verifier(Some(verifier));
            state.config.save()?;
            state.vault_session_key = Some(new_pass.to_string());
            state.schedule_debounced_sync(1200);
            Ok(json!({
                "config": state.public_config(),
                "vaultUnlocked": true
            }))
        }
        "remove_vault_password" => {
            let current_pass = str_field(&payload, "current_password")?;
            let verifier = state
                .config
                .vault_verifier
                .as_deref()
                .ok_or_else(|| "Nenhuma senha de cofre está configurada.".to_string())?;
            if !crypto::verify_password(current_pass, verifier) {
                return Err("A senha atual do cofre está incorreta.".to_string());
            }
            if state.storage.has_any_locked_notes() {
                return Err(
                    "Remova a proteção individual das notas bloqueadas antes de desativar a senha do cofre."
                        .to_string(),
                );
            }
            state.config.vault_verifier = None;
            state.storage.mirror_vault_verifier(None);
            state.config.save()?;
            state.vault_session_key = None;
            Ok(json!({
                "config": state.public_config(),
                "vaultUnlocked": false
            }))
        }
        "unlock_session" => {
            let password = str_field(&payload, "password")?;
            let verifier = state
                .config
                .vault_verifier
                .as_deref()
                .ok_or_else(|| "Configure uma senha de cofre primeiro.".to_string())?;
            if !crypto::verify_password(password, verifier) {
                return Err("Senha incorreta. Tente novamente.".to_string());
            }
            state.vault_session_key = Some(password.to_string());
            Ok(json!({ "vaultUnlocked": true }))
        }
        "lock_session" => {
            state.vault_session_key = None;
            Ok(json!({ "vaultUnlocked": false }))
        }
        "lock_note" => {
            let note_id = str_field(&payload, "id")?;
            let verifier = state
                .config
                .vault_verifier
                .clone()
                .ok_or_else(|| "VAULT_NOT_CONFIGURED".to_string())?;
            let pass = if let Some(p) = payload.get("password").and_then(|v| v.as_str()) {
                if !crypto::verify_password(p, &verifier) {
                    return Err("Senha do cofre incorreta.".to_string());
                }
                state.vault_session_key = Some(p.to_string());
                p.to_string()
            } else if let Some(session) = state.vault_session_key.clone() {
                session
            } else {
                return Err("VAULT_LOCKED".to_string());
            };

            let meta = state.storage.lock_note(note_id, &pass)?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "meta": meta, "notes": notes, "stats": stats }))
        }
        "unlock_note_permanent" => {
            let note_id = str_field(&payload, "id")?;
            let pass = if let Some(p) = payload.get("password").and_then(|v| v.as_str()) {
                p.to_string()
            } else if let Some(session) = state.vault_session_key.clone() {
                session
            } else {
                return Err("VAULT_LOCKED".to_string());
            };
            let note = state.storage.unlock_permanently(note_id, &pass)?;
            let notes = state.storage.list_meta()?;
            let stats = state.storage.stats()?;
            state.schedule_debounced_sync(1200);
            Ok(json!({ "note": note, "notes": notes, "stats": stats }))
        }
        "sync_login" => {
            let url = payload
                .get("url")
                .and_then(|v| v.as_str())
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .unwrap_or(&state.config.sync_url)
                .to_string();
            let anon_key = payload
                .get("anon_key")
                .and_then(|v| v.as_str())
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .unwrap_or(&state.config.sync_anon_key)
                .to_string();
            let email = str_field(&payload, "email")?;
            let password = str_field(&payload, "password")?;

            let creds = sync::auth_login(&url, &anon_key, email, password)?;
            state.config.sync_url = creds.url;
            state.config.sync_anon_key = creds.anon_key;
            state.config.sync_user_id = Some(creds.user_id);
            state.config.sync_email = Some(creds.email);
            state.config.sync_access_token = Some(creds.access_token);
            state.config.sync_refresh_token = Some(creds.refresh_token);
            state.config.sync_display_name = state
                .sync_credentials()
                .and_then(|c| sync::auth_account(c, None).ok())
                .and_then(|info| info.display_name);
            state.config.clamp_values();
            state.config.save()?;

            let options = state.saved_sync_options();
            let _ = state.spawn_sync_now(None, Some(webview), options);
            Ok(json!({ "config": state.public_config() }))
        }
        "sync_signup" => {
            let url = payload
                .get("url")
                .and_then(|v| v.as_str())
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .unwrap_or(&state.config.sync_url)
                .to_string();
            let anon_key = payload
                .get("anon_key")
                .and_then(|v| v.as_str())
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .unwrap_or(&state.config.sync_anon_key)
                .to_string();
            let email = str_field(&payload, "email")?;
            let password = str_field(&payload, "password")?;

            let creds = sync::auth_signup(&url, &anon_key, email, password)?;
            state.config.sync_url = creds.url;
            state.config.sync_anon_key = creds.anon_key;
            state.config.sync_user_id = Some(creds.user_id);
            state.config.sync_email = Some(creds.email);
            state.config.sync_access_token = Some(creds.access_token);
            state.config.sync_refresh_token = Some(creds.refresh_token);
            state.config.sync_display_name = state
                .sync_credentials()
                .and_then(|c| sync::auth_account(c, None).ok())
                .and_then(|info| info.display_name);
            state.config.clamp_values();
            state.config.save()?;

            let options = state.saved_sync_options();
            let _ = state.spawn_sync_now(None, Some(webview), options);
            Ok(json!({ "config": state.public_config() }))
        }
        "sync_logout" => {
            state.config.sync_user_id = None;
            state.config.sync_email = None;
            state.config.sync_display_name = None;
            state.config.sync_access_token = None;
            state.config.sync_refresh_token = None;
            state.config.save()?;
            Ok(json!({ "config": state.public_config() }))
        }
        "sync_recover" => {
            let url = str_field(&payload, "url")?;
            let anon_key = str_field(&payload, "anon_key")?;
            let email = str_field(&payload, "email")?;
            sync::auth_recover(url, anon_key, email)?;
            Ok(json!({ "ok": true }))
        }
        "sync_update_account" => {
            let creds = state
                .sync_credentials()
                .ok_or_else(|| "Entre na conta primeiro.".to_string())?;
            let mut changes = serde_json::Map::new();
            if let Some(name) = payload.get("display_name").and_then(|v| v.as_str()) {
                changes.insert("data".to_string(), json!({ "display_name": name.trim() }));
            }
            if let Some(email) = payload.get("email").and_then(|v| v.as_str()) {
                changes.insert("email".to_string(), json!(email.trim()));
            }
            if let Some(password) = payload.get("password").and_then(|v| v.as_str()) {
                if password.len() < 6 {
                    return Err("A senha da conta deve ter pelo menos 6 caracteres.".to_string());
                }
                changes.insert("password".to_string(), json!(password));
            }
            if changes.is_empty() {
                return Err("Nada para alterar.".to_string());
            }
            let info = sync::auth_account(creds, Some(Value::Object(changes)))?;
            if let Some((access, refresh)) = info.refreshed_tokens {
                state.config.sync_access_token = Some(access);
                state.config.sync_refresh_token = Some(refresh);
            }
            if let Some(email) = info.email {
                state.config.sync_email = Some(email);
            }
            state.config.sync_display_name = info.display_name;
            state.config.save()?;
            Ok(json!({ "config": state.public_config(), "pending_email": info.pending_email }))
        }
        other => Err(format!("Comando IPC desconhecido: {other}")),
    }
}

fn apply_config_patch(
    patch: &Value,
    window: &Window,
    state: &mut AppState,
) -> Result<Value, String> {
    let mut startup_dirty = false;

    if let Some(theme_str) = patch.get("theme").and_then(|v| v.as_str()) {
        state.config.theme = match theme_str {
            "light" => ThemeMode::Light,
            "dark" => ThemeMode::Dark,
            _ => ThemeMode::System,
        };
        apply_native_chrome(window, state.resolved_dark());
    }
    if let Some(id_str) = patch.get("active_theme_id").and_then(|v| v.as_str()) {
        state.config.active_theme_id = id_str.to_string();
    }
    if let Some(val) = patch.get("theme_overrides_light") {
        if val.is_null() {
            state.config.theme_overrides_light = None;
        } else if let Ok(p) = serde_json::from_value::<ThemePalette>(val.clone()) {
            state.config.theme_overrides_light = Some(p);
        }
    }
    if let Some(val) = patch.get("theme_overrides_dark") {
        if val.is_null() {
            state.config.theme_overrides_dark = None;
        } else if let Ok(p) = serde_json::from_value::<ThemePalette>(val.clone()) {
            state.config.theme_overrides_dark = Some(p);
        }
    }
    if let Some(font_str) = patch.get("editor_font").and_then(|v| v.as_str()) {
        state.config.editor_font = font_str.to_string();
    }
    if let Some(v) = patch.get("font_size").and_then(|v| v.as_u64()) {
        state.config.font_size = v as u8;
    }
    if let Some(v) = patch.get("ui_scale").and_then(|v| v.as_u64()) {
        state.config.ui_scale = v as u8;
    }
    if let Some(v) = patch.get("line_height").and_then(|v| v.as_f64()) {
        state.config.line_height = v as f32;
    }
    if let Some(v) = patch.get("line_width_ch").and_then(|v| v.as_u64()) {
        state.config.line_width_ch = v as u8;
    }
    if let Some(mode_str) = patch.get("editor_width_mode").and_then(|v| v.as_str()) {
        state.config.editor_width_mode = mode_str.to_string();
    }
    if let Some(ed_mode) = patch.get("default_editor_mode").and_then(|v| v.as_str()) {
        state.config.default_editor_mode = ed_mode.to_string();
    }
    if let Some(v) = patch.get("show_outline_panel").and_then(|v| v.as_bool()) {
        state.config.show_outline_panel = v;
    }
    if let Some(v) = patch.get("autosave_ms").and_then(|v| v.as_u64()) {
        state.config.autosave_ms = v as u32;
    }
    if let Some(v) = patch.get("create_note_on_hotkey").and_then(|v| v.as_bool()) {
        state.config.create_note_on_hotkey = v;
    }
    if let Some(v) = patch.get("hide_on_escape").and_then(|v| v.as_bool()) {
        state.config.hide_on_escape = v;
    }
    if let Some(v) = patch.get("hide_on_blur").and_then(|v| v.as_bool()) {
        state.config.hide_on_blur = v;
    }
    if let Some(v) = patch.get("always_on_top").and_then(|v| v.as_bool()) {
        state.config.always_on_top = v;
        window.set_always_on_top(v);
    }
    if let Some(v) = patch
        .get("minimize_to_tray_on_close")
        .and_then(|v| v.as_bool())
    {
        state.config.minimize_to_tray_on_close = v;
    }
    if let Some(v) = patch.get("start_minimized").and_then(|v| v.as_bool()) {
        state.config.start_minimized = v;
        if state.config.launch_at_startup {
            startup_dirty = true;
        }
    }
    if let Some(v) = patch.get("launch_at_startup").and_then(|v| v.as_bool()) {
        state.config.launch_at_startup = v;
        startup_dirty = true;
    }
    if let Some(v) = patch.get("reduce_motion").and_then(|v| v.as_bool()) {
        state.config.reduce_motion = v;
    }
    if let Some(v) = patch.get("show_format_bar").and_then(|v| v.as_bool()) {
        state.config.show_format_bar = v;
    }
    if let Some(layout_str) = patch.get("toolbar_layout").and_then(|v| v.as_str()) {
        state.config.toolbar_layout = layout_str.to_string();
    }
    if let Some(v) = patch.get("toolbar_docked").and_then(|v| v.as_bool()) {
        state.config.toolbar_docked = v;
    }
    if let Some(nav_str) = patch.get("nav_layout").and_then(|v| v.as_str()) {
        state.config.nav_layout = nav_str.to_string();
    }
    if let Some(style_str) = patch.get("note_list_style").and_then(|v| v.as_str()) {
        state.config.note_list_style = style_str.to_string();
    }
    if let Some(sort_str) = patch.get("note_sort_mode").and_then(|v| v.as_str()) {
        state.config.note_sort_mode = sort_str.to_string();
    }
    if let Some(disp_str) = patch.get("sidebar_display_mode").and_then(|v| v.as_str()) {
        state.config.sidebar_display_mode = disp_str.to_string();
    }
    if let Some(v) = patch.get("sidebar_hierarchy").and_then(|v| v.as_bool()) {
        state.config.sidebar_hierarchy = v;
    }
    if let Some(fs_val) = patch.get("folder_styles") {
        if let Ok(styles) = serde_json::from_value::<std::collections::HashMap<String, config::FolderStyle>>(fs_val.clone()) {
            state.config.folder_styles = styles;
        }
    }
    if let Some(ord_val) = patch.get("note_custom_order") {
        if let Ok(order) = serde_json::from_value::<std::collections::HashMap<String, Vec<String>>>(ord_val.clone()) {
            state.config.note_custom_order = order;
        }
    }
    if let Some(pin_str) = patch.get("pinned_layout").and_then(|v| v.as_str()) {
        state.config.pinned_layout = pin_str.to_string();
    }
    if let Some(w) = patch.get("sidebar_width").and_then(|v| v.as_u64()) {
        state.config.sidebar_width = w as u16;
    }
    if let Some(v) = patch.get("show_sidebar_excerpts").and_then(|v| v.as_bool()) {
        state.config.show_sidebar_excerpts = v;
    }
    if let Some(v) = patch.get("open_homepage_on_new").and_then(|v| v.as_bool()) {
        state.config.open_homepage_on_new = v;
    }
    if let Some(sb) = patch.get("summon_behavior").and_then(|v| v.as_str()) {
        state.config.summon_behavior = sb.to_string();
        state.config.create_note_on_hotkey = sb == "new_note";
    }
    if let Some(links_val) = patch.get("quick_links") {
        if let Ok(links) = serde_json::from_value::<Vec<config::QuickLink>>(links_val.clone()) {
            state.config.quick_links = links;
        }
    }
    if let Some(hk_val) = patch.get("custom_hotkeys") {
        if let Ok(rules) = serde_json::from_value::<Vec<config::CustomHotkeyRule>>(hk_val.clone()) {
            state.config.custom_hotkeys = rules;
            state.sync_custom_global_hotkeys();
        }
    }
    if let Some(v) = patch.get("sidebar_open").and_then(|v| v.as_bool()) {
        state.config.sidebar_open = v;
    }
    if let Some(val) = patch.get("general_note_id") {
        if val.is_null() {
            state.config.general_note_id = None;
        } else if let Some(s) = val.as_str() {
            let trimmed = s.trim();
            state.config.general_note_id = if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            };
        }
    }
    if let Some(v) = patch.get("show_calendar_sidebar").and_then(|v| v.as_bool()) {
        state.config.show_calendar_sidebar = v;
    }
    if let Some(folder_str) = patch.get("calendar_save_folder").and_then(|v| v.as_str()) {
        state.config.calendar_save_folder = folder_str.to_string();
    }
    if let Some(list) = patch
        .get("hidden_sidebar_icons")
        .and_then(|v| serde_json::from_value::<Vec<String>>(v.clone()).ok())
    {
        state.config.hidden_sidebar_icons = list;
    }
    if let Some(s) = patch.get("system_texture").and_then(|v| v.as_str()) {
        state.config.system_texture = s.to_string();
    }
    if let Some(v) = patch.get("system_transparency").and_then(|v| v.as_u64()) {
        state.config.system_transparency = v.min(90) as u8;
    }
    if let Some(v) = patch.get("system_texture_intensity").and_then(|v| v.as_u64()) {
        state.config.system_texture_intensity = v as u8;
    }
    if let Some(s) = patch.get("default_paper_color").and_then(|v| v.as_str()) {
        state.config.default_paper_color = s.trim().to_string();
    }
    if let Some(s) = patch.get("default_paper_texture").and_then(|v| v.as_str()) {
        state.config.default_paper_texture = s.to_string();
    }
    if let Some(s) = patch.get("default_backdrop_color").and_then(|v| v.as_str()) {
        state.config.default_backdrop_color = s.trim().to_string();
    }
    if let Some(s) = patch.get("default_backdrop_texture").and_then(|v| v.as_str()) {
        state.config.default_backdrop_texture = s.to_string();
    }
    if let Some(v) = patch.get("auto_lock_on_hide").and_then(|v| v.as_bool()) {
        state.config.auto_lock_on_hide = v;
    }
    if let Some(v) = patch.get("show_code_language").and_then(|v| v.as_bool()) {
        state.config.show_code_language = v;
    }
    if let Some(v) = patch.get("vim_mode").and_then(|v| v.as_bool()) {
        state.config.vim_mode = v;
    }
    let mut mcp_dirty = false;
    if let Some(v) = patch.get("ai_enabled").and_then(|v| v.as_bool()) {
        state.config.ai_enabled = v;
        mcp_dirty = true;
    }
    if let Some(s) = patch.get("ai_provider").and_then(|v| v.as_str()) {
        state.config.ai_provider = s.trim().to_string();
    }
    if let Some(s) = patch.get("ai_api_key").and_then(|v| v.as_str()) {
        state.config.ai_api_key = s.trim().to_string();
    }
    if let Some(s) = patch.get("ai_base_url").and_then(|v| v.as_str()) {
        state.config.ai_base_url = s.trim().trim_end_matches('/').to_string();
    }
    if let Some(s) = patch.get("ai_model").and_then(|v| v.as_str()) {
        state.config.ai_model = s.trim().to_string();
    }
    if let Some(s) = patch.get("ai_acp_command").and_then(|v| v.as_str()) {
        state.config.ai_acp_command = s.trim().to_string();
    }
    if let Some(s) = patch.get("ai_acp_args").and_then(|v| v.as_str()) {
        state.config.ai_acp_args = s.trim().to_string();
    }
    if let Some(v) = patch.get("mcp_enabled").and_then(|v| v.as_bool()) {
        state.config.mcp_enabled = v;
        mcp_dirty = true;
    }
    if let Some(v) = patch.get("mcp_port").and_then(|v| v.as_u64()) {
        state.config.mcp_port = v.clamp(1024, 65535) as u16;
        mcp_dirty = true;
    }
    if let Some(v) = patch.get("mcp_read_only").and_then(|v| v.as_bool()) {
        state.config.mcp_read_only = v;
        mcp_dirty = true;
    }
    if let Some(s) = patch.get("mcp_auth_token").and_then(|v| v.as_str()) {
        state.config.mcp_auth_token = s.trim().to_string();
        mcp_dirty = true;
    }
    if let Some(srvs_val) = patch.get("mcp_servers") {
        if let Ok(srvs) = serde_json::from_value::<Vec<config::McpExternalServer>>(srvs_val.clone())
        {
            state.config.mcp_servers = srvs;
        }
    }
    if let Some(v) = patch.get("sync_auto").and_then(|v| v.as_bool()) {
        state.config.sync_auto = v;
    }
    if let Some(url_str) = patch.get("sync_url").and_then(|v| v.as_str()) {
        state.config.sync_url = url_str.trim().trim_end_matches('/').to_string();
    }
    if let Some(key_str) = patch.get("sync_anon_key").and_then(|v| v.as_str()) {
        state.config.sync_anon_key = key_str.trim().to_string();
    }
    if let Some(dir_str) = patch.get("storage_dir").and_then(|v| v.as_str()) {
        let trimmed = dir_str.trim();
        if !trimmed.is_empty() && trimmed != state.config.storage_dir {
            let new_storage = NoteStorage::new(PathBuf::from(trimmed))?;
            state.storage = new_storage;
            state.config.storage_dir = trimmed.to_string();
            state.reconcile_vault_verifier_with_storage();
        }
    }

    state.config.clamp_values();

    if mcp_dirty {
        state.sync_mcp_server();
    }

    if startup_dirty {
        win_native::set_launch_at_startup(
            state.config.launch_at_startup,
            state.config.start_minimized,
        )?;
    }

    state.config.save()?;
    let stats = state.storage.stats()?;
    Ok(json!({
        "config": state.public_config(),
        "stats": stats
    }))
}

fn str_field<'a>(payload: &'a Value, key: &str) -> Result<&'a str, String> {
    payload
        .get(key)
        .and_then(|v| v.as_str())
        .ok_or_else(|| format!("Campo obrigatório ausente: {key}"))
}

fn sanitize_export_name(title: &str) -> String {
    let cleaned: String = title
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == ' ' || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('-');
    if trimmed.is_empty() {
        "nota-folio".to_string()
    } else {
        trimmed.chars().take(64).collect()
    }
}
