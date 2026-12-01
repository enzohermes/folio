use global_hotkey::hotkey::{Code, HotKey, Modifiers};

#[derive(Debug, Clone)]
pub struct ParsedHotkey {
    pub hotkey: HotKey,
    pub canonical: String,
}

/// Parses a human-readable shortcut string such as `Ctrl+Alt+N`, `Alt+Space`,
/// or `Ctrl+Shift+F9` into a validated `global_hotkey::HotKey`.
pub fn parse_hotkey(input: &str) -> Result<ParsedHotkey, String> {
    let tokens: Vec<String> = input
        .split('+')
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .collect();

    if tokens.len() < 2 {
        return Err("Inclua ao menos um modificador (Ctrl, Alt, Shift ou Win) e uma tecla.".to_string());
    }

    let mut modifiers = Modifiers::empty();
    let mut mod_labels: Vec<&'static str> = Vec::new();
    let mut key_code: Option<(Code, String)> = None;

    for token in tokens {
        let lower = token.to_ascii_lowercase();
        match lower.as_str() {
            "ctrl" | "control" => {
                if !modifiers.contains(Modifiers::CONTROL) {
                    modifiers |= Modifiers::CONTROL;
                    mod_labels.push("Ctrl");
                }
            }
            "alt" | "option" => {
                if !modifiers.contains(Modifiers::ALT) {
                    modifiers |= Modifiers::ALT;
                    mod_labels.push("Alt");
                }
            }
            "shift" => {
                if !modifiers.contains(Modifiers::SHIFT) {
                    modifiers |= Modifiers::SHIFT;
                    mod_labels.push("Shift");
                }
            }
            "win" | "super" | "meta" | "cmd" | "command" => {
                if !modifiers.contains(Modifiers::SUPER) {
                    modifiers |= Modifiers::SUPER;
                    mod_labels.push("Win");
                }
            }
            _ => {
                if key_code.is_some() {
                    return Err("Use apenas uma tecla principal por atalho.".to_string());
                }
                let parsed = parse_code(&lower)
                    .ok_or_else(|| format!("Tecla não suportada para atalho global: “{token}”."))?;
                key_code = Some(parsed);
            }
        }
    }

    if modifiers.is_empty() {
        return Err("Inclua ao menos um modificador (Ctrl, Alt, Shift ou Win).".to_string());
    }

    let (code, label) =
        key_code.ok_or_else(|| "Escolha uma tecla principal além dos modificadores.".to_string())?;

    // Standardize modifier ordering: Ctrl -> Alt -> Shift -> Win
    let mut ordered = Vec::new();
    if modifiers.contains(Modifiers::CONTROL) {
        ordered.push("Ctrl".to_string());
    }
    if modifiers.contains(Modifiers::ALT) {
        ordered.push("Alt".to_string());
    }
    if modifiers.contains(Modifiers::SHIFT) {
        ordered.push("Shift".to_string());
    }
    if modifiers.contains(Modifiers::SUPER) {
        ordered.push("Win".to_string());
    }
    ordered.push(label);

    let hotkey = HotKey::new(Some(modifiers), code);
    Ok(ParsedHotkey {
        hotkey,
        canonical: ordered.join("+"),
    })
}

fn parse_code(lower: &str) -> Option<(Code, String)> {
    let pair = match lower {
        "a" | "keya" => (Code::KeyA, "A"),
        "b" | "keyb" => (Code::KeyB, "B"),
        "c" | "keyc" => (Code::KeyC, "C"),
        "d" | "keyd" => (Code::KeyD, "D"),
        "e" | "keye" => (Code::KeyE, "E"),
        "f" | "keyf" => (Code::KeyF, "F"),
        "g" | "keyg" => (Code::KeyG, "G"),
        "h" | "keyh" => (Code::KeyH, "H"),
        "i" | "keyi" => (Code::KeyI, "I"),
        "j" | "keyj" => (Code::KeyJ, "J"),
        "k" | "keyk" => (Code::KeyK, "K"),
        "l" | "keyl" => (Code::KeyL, "L"),
        "m" | "keym" => (Code::KeyM, "M"),
        "n" | "keyn" => (Code::KeyN, "N"),
        "o" | "keyo" => (Code::KeyO, "O"),
        "p" | "keyp" => (Code::KeyP, "P"),
        "q" | "keyq" => (Code::KeyQ, "Q"),
        "r" | "keyr" => (Code::KeyR, "R"),
        "s" | "keys" => (Code::KeyS, "S"),
        "t" | "keyt" => (Code::KeyT, "T"),
        "u" | "keyu" => (Code::KeyU, "U"),
        "v" | "keyv" => (Code::KeyV, "V"),
        "w" | "keyw" => (Code::KeyW, "W"),
        "x" | "keyx" => (Code::KeyX, "X"),
        "y" | "keyy" => (Code::KeyY, "Y"),
        "z" | "keyz" => (Code::KeyZ, "Z"),
        "0" | "digit0" => (Code::Digit0, "0"),
        "1" | "digit1" => (Code::Digit1, "1"),
        "2" | "digit2" => (Code::Digit2, "2"),
        "3" | "digit3" => (Code::Digit3, "3"),
        "4" | "digit4" => (Code::Digit4, "4"),
        "5" | "digit5" => (Code::Digit5, "5"),
        "6" | "digit6" => (Code::Digit6, "6"),
        "7" | "digit7" => (Code::Digit7, "7"),
        "8" | "digit8" => (Code::Digit8, "8"),
        "9" | "digit9" => (Code::Digit9, "9"),
        "space" | " " => (Code::Space, "Space"),
        "enter" | "return" => (Code::Enter, "Enter"),
        "tab" => (Code::Tab, "Tab"),
        "backspace" => (Code::Backspace, "Backspace"),
        "insert" => (Code::Insert, "Insert"),
        "delete" => (Code::Delete, "Delete"),
        "home" => (Code::Home, "Home"),
        "end" => (Code::End, "End"),
        "pageup" => (Code::PageUp, "PageUp"),
        "pagedown" => (Code::PageDown, "PageDown"),
        "arrowup" | "up" => (Code::ArrowUp, "Up"),
        "arrowdown" | "down" => (Code::ArrowDown, "Down"),
        "arrowleft" | "left" => (Code::ArrowLeft, "Left"),
        "arrowright" | "right" => (Code::ArrowRight, "Right"),
        "f1" => (Code::F1, "F1"),
        "f2" => (Code::F2, "F2"),
        "f3" => (Code::F3, "F3"),
        "f4" => (Code::F4, "F4"),
        "f5" => (Code::F5, "F5"),
        "f6" => (Code::F6, "F6"),
        "f7" => (Code::F7, "F7"),
        "f8" => (Code::F8, "F8"),
        "f9" => (Code::F9, "F9"),
        "f10" => (Code::F10, "F10"),
        "f11" => (Code::F11, "F11"),
        "f12" => (Code::F12, "F12"),
        "minus" | "-" => (Code::Minus, "-"),
        "equal" | "=" => (Code::Equal, "="),
        "bracketleft" | "[" => (Code::BracketLeft, "["),
        "bracketright" | "]" => (Code::BracketRight, "]"),
        "semicolon" | ";" => (Code::Semicolon, ";"),
        "quote" | "'" => (Code::Quote, "'"),
        "backquote" | "`" => (Code::Backquote, "`"),
        "comma" | "," => (Code::Comma, ","),
        "period" | "." => (Code::Period, "."),
        "slash" | "/" => (Code::Slash, "/"),
        "backslash" | "\\" => (Code::Backslash, "\\"),
        _ => return None,
    };
    Some((pair.0, pair.1.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_combinations_and_normalizes_order() {
        let p1 = parse_hotkey("alt+ctrl+n").expect("ctrl+alt+n");
        assert_eq!(p1.canonical, "Ctrl+Alt+N");

        let p2 = parse_hotkey("Shift + Alt + Space").expect("alt+shift+space");
        assert_eq!(p2.canonical, "Alt+Shift+Space");

        let p3 = parse_hotkey("Win+F9").expect("win+f9");
        assert_eq!(p3.canonical, "Win+F9");
    }

    #[test]
    fn rejects_invalid_hotkeys() {
        assert!(parse_hotkey("N").is_err());
        assert!(parse_hotkey("Ctrl+Alt").is_err());
        assert!(parse_hotkey("Ctrl+A+B").is_err());
    }
}

