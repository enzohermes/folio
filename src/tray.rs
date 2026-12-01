use tao::window::Icon as WindowIcon;
use tray_icon::menu::{Menu, MenuItem, PredefinedMenuItem};
use tray_icon::{Icon as TrayIconData, TrayIcon, TrayIconBuilder};

pub const MENU_SHOW: &str = "folio_show";
pub const MENU_NEW_NOTE: &str = "folio_new_note";
pub const MENU_SETTINGS: &str = "folio_settings";
pub const MENU_QUIT: &str = "folio_quit";

// Pixels generated from assets/folio.ico by scripts/make-icons.mjs
const ICON_32: &[u8] = include_bytes!("../assets/icon-32.rgba");
const ICON_256: &[u8] = include_bytes!("../assets/icon-256.rgba");

/// Small icon, shown by the window itself and Alt+Tab
pub fn create_window_icon() -> Option<WindowIcon> {
    WindowIcon::from_rgba(ICON_32.to_vec(), 32, 32).ok()
}

/// Large icon, shown on the Windows taskbar
pub fn create_taskbar_icon() -> Option<WindowIcon> {
    WindowIcon::from_rgba(ICON_256.to_vec(), 256, 256).ok()
}

pub fn build_tray(hotkey_label: &str) -> Result<TrayIcon, String> {
    let menu = Menu::new();
    let item_show = MenuItem::with_id(
        MENU_SHOW,
        format!("Abrir Folio ({hotkey_label})"),
        true,
        None,
    );
    let item_new = MenuItem::with_id(MENU_NEW_NOTE, "Nova Nota Rápida", true, None);
    let item_settings = MenuItem::with_id(MENU_SETTINGS, "Configurações…", true, None);
    let item_quit = MenuItem::with_id(MENU_QUIT, "Sair do Folio", true, None);

    let _ = menu.append(&item_show);
    let _ = menu.append(&item_new);
    let _ = menu.append(&PredefinedMenuItem::separator());
    let _ = menu.append(&item_settings);
    let _ = menu.append(&PredefinedMenuItem::separator());
    let _ = menu.append(&item_quit);

    let icon = TrayIconData::from_rgba(ICON_32.to_vec(), 32, 32)
        .map_err(|e| format!("Falha ao gerar ícone da bandeja: {e}"))?;

    TrayIconBuilder::new()
        .with_menu(Box::new(menu))
        .with_tooltip(format!("Folio — {hotkey_label}"))
        .with_icon(icon)
        .build()
        .map_err(|e| format!("Falha ao registrar ícone na bandeja do Windows: {e}"))
}
