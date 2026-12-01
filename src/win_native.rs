#[cfg(windows)]
use std::ffi::OsStr;
#[cfg(windows)]
use std::os::windows::ffi::OsStrExt;
#[cfg(windows)]
use std::path::Path;

#[cfg(windows)]
use windows::core::{PCWSTR, PWSTR};
#[cfg(windows)]
use windows::Win32::Foundation::{CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HANDLE, HWND};
#[cfg(windows)]
use windows::Win32::Graphics::Dwm::{
    DwmExtendFrameIntoClientArea, DwmSetWindowAttribute, DWMWA_BORDER_COLOR,
    DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
};
#[cfg(windows)]
use windows::Win32::System::Registry::{
    RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
    HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE, REG_DWORD, REG_SZ,
};
#[cfg(windows)]
use windows::Win32::System::Threading::{AttachThreadInput, CreateMutexW, GetCurrentThreadId};
#[cfg(windows)]
use windows::Win32::UI::Controls::MARGINS;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    AllowSetForegroundWindow, BringWindowToTop, FindWindowW, GetForegroundWindow,
    GetWindowThreadProcessId, IsIconic, IsZoomed, SetForegroundWindow, ShowWindow, ASFW_ANY,
    SW_RESTORE, SW_SHOW, SW_SHOWMAXIMIZED,
};

#[cfg(windows)]
fn to_wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(Some(0)).collect()
}

/// Holds the single-instance named mutex for the lifetime of the process.
pub struct SingleInstanceGuard {
    #[cfg(windows)]
    handle: HANDLE,
}

impl Drop for SingleInstanceGuard {
    fn drop(&mut self) {
        #[cfg(windows)]
        unsafe {
            if !self.handle.is_invalid() {
                let _ = CloseHandle(self.handle);
            }
        }
    }
}

/// Ensures only one Vinco instance runs at a time.
/// Returns `None` if another instance is already active (and brings it to foreground).
pub fn acquire_single_instance(window_title: &str) -> Option<SingleInstanceGuard> {
    #[cfg(windows)]
    unsafe {
        let mutex_name = to_wide("Local\\FolioQuickNotes_SingleInstance_v1");
        let handle = CreateMutexW(None, false, PCWSTR(mutex_name.as_ptr())).ok()?;
        if GetLastError() == ERROR_ALREADY_EXISTS {
            let title_w = to_wide(window_title);
            if let Ok(existing) = FindWindowW(PCWSTR::null(), PCWSTR(title_w.as_ptr())) {
                if !existing.0.is_null() {
                    let zoomed = IsZoomed(existing).as_bool();
                    force_foreground_hwnd(existing, zoomed);
                }
            }
            let _ = CloseHandle(handle);
            return None;
        }
        Some(SingleInstanceGuard { handle })
    }
    #[cfg(not(windows))]
    {
        let _ = window_title;
        Some(SingleInstanceGuard {})
    }
}

/// Configures Windows 11 DWM rounded corners, immersive dark mode, native shadow frame,
/// and subtle neutral border matching the current Light/Dark theme.
pub fn apply_window_chrome(hwnd_raw: isize, dark: bool) {
    #[cfg(windows)]
    unsafe {
        let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);

        let dark_val: i32 = if dark { 1 } else { 0 };
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark_val as *const i32 as *const _,
            std::mem::size_of::<i32>() as u32,
        );

        let corner_pref = DWMWCP_ROUND;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner_pref as *const _ as *const _,
            std::mem::size_of_val(&corner_pref) as u32,
        );

        // COLORREF is 0x00BBGGRR: dark border #2A2A2F, light border #D4D4D9
        let border_color: u32 = if dark { 0x002F_2A2A } else { 0x00D9_D4D4 };
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &border_color as *const u32 as *const _,
            std::mem::size_of::<u32>() as u32,
        );

        // Extend 1px bottom margin so frameless windows still get Windows' crisp native shadow.
        let margins = MARGINS {
            cxLeftWidth: 0,
            cxRightWidth: 0,
            cyTopHeight: 0,
            cyBottomHeight: 1,
        };
        let _ = DwmExtendFrameIntoClientArea(hwnd, &margins);
    }
    #[cfg(not(windows))]
    {
        let _ = (hwnd_raw, dark);
    }
}

/// Reliably summons and focuses the Vinco window when triggered from a global hotkey,
/// preserving maximized/fullscreen state instead of unmaximizing it.
pub fn force_foreground(hwnd_raw: isize, maximized: bool) {
    #[cfg(windows)]
    unsafe {
        let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
        force_foreground_hwnd(hwnd, maximized);
    }
    #[cfg(not(windows))]
    {
        let _ = (hwnd_raw, maximized);
    }
}

/// Returns `true` when this top-level window (or any of its child WebView2 windows)
/// is currently the active foreground window on Windows.
pub fn is_window_foreground(hwnd_raw: isize) -> bool {
    #[cfg(windows)]
    unsafe {
        let hwnd = HWND(hwnd_raw as *mut core::ffi::c_void);
        let fg = GetForegroundWindow();
        !fg.0.is_null() && fg == hwnd
    }
    #[cfg(not(windows))]
    {
        let _ = hwnd_raw;
        false
    }
}

#[cfg(windows)]
unsafe fn force_foreground_hwnd(hwnd: HWND, maximized: bool) {
    let fg = GetForegroundWindow();
    let cur_thread = GetCurrentThreadId();
    let fg_thread = if !fg.0.is_null() {
        GetWindowThreadProcessId(fg, None)
    } else {
        0
    };

    let attached = if fg_thread != 0 && fg_thread != cur_thread {
        AttachThreadInput(fg_thread, cur_thread, true).as_bool()
    } else {
        false
    };

    let _ = AllowSetForegroundWindow(ASFW_ANY);
    if maximized {
        let _ = ShowWindow(hwnd, SW_SHOWMAXIMIZED);
    } else if IsIconic(hwnd).as_bool() {
        let _ = ShowWindow(hwnd, SW_RESTORE);
    } else {
        let _ = ShowWindow(hwnd, SW_SHOW);
    }
    let _ = BringWindowToTop(hwnd);
    let _ = SetForegroundWindow(hwnd);

    if attached {
        let _ = AttachThreadInput(fg_thread, cur_thread, false);
    }
}

/// Reads the user's current Windows light/dark app theme preference from the Registry.
pub fn is_windows_dark_mode() -> bool {
    #[cfg(windows)]
    unsafe {
        let subkey = to_wide("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize");
        let value = to_wide("AppsUseLightTheme");
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            Some(0),
            KEY_READ,
            &mut hkey,
        )
        .is_err()
        {
            return false;
        }
        let mut data: u32 = 1;
        let mut data_len: u32 = std::mem::size_of::<u32>() as u32;
        let mut reg_type = REG_DWORD;
        let res = RegQueryValueExW(
            hkey,
            PCWSTR(value.as_ptr()),
            None,
            Some(&mut reg_type),
            Some(&mut data as *mut u32 as *mut u8),
            Some(&mut data_len),
        );
        let _ = RegCloseKey(hkey);
        res.is_ok() && data == 0
    }
    #[cfg(not(windows))]
    {
        false
    }
}

/// Registers or removes Vinco from Windows user startup (`HKCU\...\Run`).
pub fn set_launch_at_startup(enabled: bool, start_minimized: bool) -> Result<(), String> {
    #[cfg(windows)]
    unsafe {
        let subkey = to_wide("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
        let name = to_wide("Vinco");
        let mut hkey = HKEY::default();
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            Some(0),
            KEY_SET_VALUE,
            &mut hkey,
        )
        .ok()
        .map_err(|e| format!("Não foi possível abrir registro de inicialização do Windows: {e}"))?;

        let result = if enabled {
            let exe = std::env::current_exe()
                .map_err(|e| format!("Não foi possível localizar o executável do Vinco: {e}"))?;
            let cmd = if start_minimized {
                format!("\"{}\" --minimized", exe.display())
            } else {
                format!("\"{}\"", exe.display())
            };
            let wide = to_wide(&cmd);
            let bytes = std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
            RegSetValueExW(hkey, PCWSTR(name.as_ptr()), Some(0), REG_SZ, Some(bytes))
                .ok()
                .map_err(|e| format!("Erro ao ativar inicialização automática: {e}"))
        } else {
            let _ = RegDeleteValueW(hkey, PCWSTR(name.as_ptr()));
            Ok(())
        };
        // Entry written under the app's previous name
        let legacy = to_wide("Folio");
        let _ = RegDeleteValueW(hkey, PCWSTR(legacy.as_ptr()));

        let _ = RegCloseKey(hkey);
        result
    }
    #[cfg(not(windows))]
    {
        let _ = (enabled, start_minimized);
        Ok(())
    }
}

/// Opens a local directory in Windows Explorer.
pub fn reveal_folder(path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Não foi possível abrir o Explorador de Arquivos: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        Err("Disponível apenas no Windows.".to_string())
    }
}

/// Highlights a specific file inside Windows Explorer.
pub fn reveal_file(path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(format!("/select,{}", path.display()))
            .spawn()
            .map_err(|e| format!("Não foi possível localizar o arquivo no Explorer: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        Err("Disponível apenas no Windows.".to_string())
    }
}

/// Opens an external HTTP/HTTPS URL in the default Windows browser.
pub fn open_external_url(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("URL inválida. Use http:// ou https://".to_string());
    }
    #[cfg(windows)]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", trimmed])
            .spawn()
            .map_err(|e| format!("Não foi possível abrir o link no navegador: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        Err("Disponível apenas no Windows.".to_string())
    }
}

/// Opens a local file with its default Windows application.
pub fn open_local_file(path: &Path) -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Não foi possível abrir o arquivo: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = path;
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[allow(dead_code)]
fn _keep_pwstr_unused(_: PWSTR) {}

#[derive(serde::Serialize, Debug, Clone)]
pub struct SpellWordResult {
    pub misspelled: bool,
    pub suggestions: Vec<String>,
    pub lang: String,
}

#[derive(serde::Serialize, Debug, Clone)]
pub struct SpellChangeItem {
    pub from: String,
    pub to: String,
}

#[derive(serde::Serialize, Debug, Clone)]
pub struct SpellCorrectResult {
    pub corrected: String,
    pub count: usize,
    pub changes: Vec<SpellChangeItem>,
    pub lang: String,
}

#[cfg(windows)]
fn create_windows_spell_checker(
    preferred_lang: &str,
) -> Result<(windows::Win32::Globalization::ISpellChecker, String), String> {
    use windows::core::PCWSTR;
    use windows::Win32::Globalization::{ISpellCheckerFactory, SpellCheckerFactory};
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };

    unsafe {
        // Ignore RPC_E_CHANGED_MODE if COM was already initialized by WebView2/tao on this thread
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);

        let factory: ISpellCheckerFactory =
            CoCreateInstance(&SpellCheckerFactory, None, CLSCTX_INPROC_SERVER)
                .map_err(|e| format!("Corretor nativo do Windows indisponível: {e}"))?;

        let mut candidates: Vec<String> = Vec::new();
        let trimmed = preferred_lang.trim();
        if !trimmed.is_empty() {
            candidates.push(trimmed.to_string());
        }
        for fallback in ["pt-BR", "pt-PT", "pt", "en-US", "en-GB", "en"] {
            if !candidates.iter().any(|c| c.eq_ignore_ascii_case(fallback)) {
                candidates.push(fallback.to_string());
            }
        }

        for lang in candidates {
            let wide: Vec<u16> = lang.encode_utf16().chain(std::iter::once(0)).collect();
            let supported = factory
                .IsSupported(PCWSTR(wide.as_ptr()))
                .map(|b| b.as_bool())
                .unwrap_or(false);
            if supported {
                if let Ok(checker) = factory.CreateSpellChecker(PCWSTR(wide.as_ptr())) {
                    return Ok((checker, lang));
                }
            }
        }

        Err("Nenhum dicionário do corretor ortográfico do Windows foi encontrado (ex: pt-BR ou en-US).".to_string())
    }
}

#[cfg(windows)]
unsafe fn collect_suggestions(
    checker: &windows::Win32::Globalization::ISpellChecker,
    word: &str,
    limit: usize,
) -> Vec<String> {
    use std::ffi::c_void;
    use windows::core::{PCWSTR, PWSTR};
    use windows::Win32::System::Com::CoTaskMemFree;

    let wide: Vec<u16> = word.encode_utf16().chain(std::iter::once(0)).collect();
    let Ok(enum_str) = checker.Suggest(PCWSTR(wide.as_ptr())) else {
        return Vec::new();
    };

    let mut out = Vec::new();
    let mut buf = [PWSTR::null(); 1];
    let mut fetched: u32 = 0;
    while out.len() < limit {
        let hr = enum_str.Next(&mut buf, Some(&mut fetched));
        if hr.is_err() || fetched == 0 || buf[0].is_null() {
            break;
        }
        if let Ok(s) = buf[0].to_string() {
            let s = s.trim().to_string();
            if !s.is_empty() && !out.iter().any(|x: &String| x == &s) {
                out.push(s);
            }
        }
        CoTaskMemFree(Some(buf[0].0 as *const c_void));
        buf[0] = PWSTR::null();
    }
    out
}

/// Checks a single word with the native Windows Spell Checking API and returns up to 6 suggestions.
pub fn spell_suggest_word(word: &str, preferred_lang: &str) -> Result<SpellWordResult, String> {
    let clean = word.trim();
    if clean.is_empty() || clean.chars().count() < 2 {
        return Ok(SpellWordResult {
            misspelled: false,
            suggestions: Vec::new(),
            lang: preferred_lang.to_string(),
        });
    }

    #[cfg(windows)]
    {
        use windows::core::PCWSTR;
        let (checker, lang) = create_windows_spell_checker(preferred_lang)?;
        unsafe {
            let wide: Vec<u16> = clean.encode_utf16().chain(std::iter::once(0)).collect();
            let errors = checker
                .Check(PCWSTR(wide.as_ptr()))
                .map_err(|e| format!("Falha ao verificar palavra: {e}"))?;
            let mut first_err: Option<windows::Win32::Globalization::ISpellingError> = None;
            let hr = errors.Next(&mut first_err);
            let misspelled = hr.is_ok() && first_err.is_some();
            let suggestions = if misspelled {
                collect_suggestions(&checker, clean, 6)
            } else {
                Vec::new()
            };
            Ok(SpellWordResult {
                misspelled,
                suggestions,
                lang,
            })
        }
    }

    #[cfg(not(windows))]
    {
        let _ = (clean, preferred_lang);
        Ok(SpellWordResult {
            misspelled: false,
            suggestions: Vec::new(),
            lang: String::new(),
        })
    }
}

/// Automatically corrects spelling errors across a text block using the native Windows Spell Checker.
pub fn spell_correct_text(text: &str, preferred_lang: &str) -> Result<SpellCorrectResult, String> {
    if text.trim().is_empty() {
        return Ok(SpellCorrectResult {
            corrected: text.to_string(),
            count: 0,
            changes: Vec::new(),
            lang: preferred_lang.to_string(),
        });
    }

    #[cfg(windows)]
    {
        use std::ffi::c_void;
        use windows::core::PCWSTR;
        use windows::Win32::Globalization::{
            CORRECTIVE_ACTION_GET_SUGGESTIONS, CORRECTIVE_ACTION_REPLACE,
        };
        use windows::Win32::System::Com::CoTaskMemFree;

        let (checker, lang) = create_windows_spell_checker(preferred_lang)?;
        let utf16: Vec<u16> = text.encode_utf16().collect();
        let mut wide_nul = utf16.clone();
        wide_nul.push(0);

        let mut edits: Vec<(usize, usize, String, String)> = Vec::new();
        unsafe {
            let errors = checker
                .Check(PCWSTR(wide_nul.as_ptr()))
                .map_err(|e| format!("Falha ao verificar texto: {e}"))?;

            loop {
                let mut slot: Option<windows::Win32::Globalization::ISpellingError> = None;
                let hr = errors.Next(&mut slot);
                let Some(err) = (if hr.is_ok() { slot } else { None }) else {
                    break;
                };
                let start = err.StartIndex().unwrap_or(0) as usize;
                let len = err.Length().unwrap_or(0) as usize;
                if len == 0 || start + len > utf16.len() {
                    continue;
                }
                let bad_word = String::from_utf16_lossy(&utf16[start..start + len]);
                // Skip URLs, emails, numbers, and Markdown code/symbols
                if bad_word.contains("://")
                    || bad_word.contains('@')
                    || bad_word.chars().any(|c| c.is_ascii_digit())
                    || bad_word.starts_with('#')
                {
                    continue;
                }

                let action = err.CorrectiveAction().unwrap_or(CORRECTIVE_ACTION_GET_SUGGESTIONS);
                let mut replacement: Option<String> = None;

                if action == CORRECTIVE_ACTION_REPLACE {
                    if let Ok(pw) = err.Replacement() {
                        if !pw.is_null() {
                            if let Ok(s) = pw.to_string() {
                                if !s.trim().is_empty() {
                                    replacement = Some(s.trim().to_string());
                                }
                            }
                            CoTaskMemFree(Some(pw.0 as *const c_void));
                        }
                    }
                }

                if replacement.is_none()
                    && (action == CORRECTIVE_ACTION_GET_SUGGESTIONS
                        || action == CORRECTIVE_ACTION_REPLACE)
                {
                    let suggs = collect_suggestions(&checker, &bad_word, 1);
                    if let Some(first) = suggs.into_iter().next() {
                        replacement = Some(first);
                    }
                }

                if let Some(rep) = replacement {
                    if rep != bad_word {
                        edits.push((start, len, bad_word, rep));
                    }
                }
            }
        }

        if edits.is_empty() {
            return Ok(SpellCorrectResult {
                corrected: text.to_string(),
                count: 0,
                changes: Vec::new(),
                lang,
            });
        }

        // Apply from end to start so UTF-16 offsets stay valid
        edits.sort_by(|a, b| b.0.cmp(&a.0));
        let mut out_u16 = utf16;
        let mut changes = Vec::new();
        for (start, len, from, to) in edits {
            if start + len <= out_u16.len() {
                let rep_u16: Vec<u16> = to.encode_utf16().collect();
                out_u16.splice(start..start + len, rep_u16);
                changes.push(SpellChangeItem { from, to });
            }
        }
        changes.reverse();
        let count = changes.len();
        let corrected = String::from_utf16_lossy(&out_u16);

        Ok(SpellCorrectResult {
            corrected,
            count,
            changes,
            lang,
        })
    }

    #[cfg(not(windows))]
    {
        let _ = preferred_lang;
        Ok(SpellCorrectResult {
            corrected: text.to_string(),
            count: 0,
            changes: Vec::new(),
            lang: String::new(),
        })
    }
}
