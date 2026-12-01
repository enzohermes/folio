use crate::storage::{NoteStorage, SyncNoteRecord};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncCredentials {
    pub url: String,
    pub anon_key: String,
    pub user_id: String,
    pub email: String,
    pub access_token: String,
    pub refresh_token: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncOutcome {
    pub pulled: usize,
    pub pushed: usize,
    pub conflicts: usize,
    pub deleted_local: usize,
    pub synced_at: String,
    pub refreshed_access_token: Option<String>,
    pub refreshed_refresh_token: Option<String>,
    pub remote_vault_verifier: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct RemoteNoteRow {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub folder: String,
    #[serde(default)]
    pub content: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub favorite: bool,
    #[serde(default)]
    pub locked: bool,
    #[serde(default)]
    pub trashed: bool,
    #[serde(default)]
    pub trashed_at: Option<String>,
    #[serde(default)]
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct RemoteProfileRow {
    pub user_id: String,
    #[serde(default)]
    pub vault_verifier: Option<String>,
    #[serde(default)]
    pub updated_at: Option<String>,
}

struct HttpResponse {
    status: u16,
    body: String,
}

#[derive(Debug, PartialEq, Eq)]
struct ParsedUrl {
    secure: bool,
    host: String,
    port: u16,
    path_and_query: String,
}

fn parse_url(raw: &str) -> Result<ParsedUrl, String> {
    let trimmed = raw.trim();
    let (secure, rest) = if let Some(r) = trimmed.strip_prefix("https://") {
        (true, r)
    } else if let Some(r) = trimmed.strip_prefix("http://") {
        (false, r)
    } else {
        return Err("A URL do servidor deve começar com https://".to_string());
    };

    let (authority, path_and_query) = match rest.find('/') {
        Some(idx) => (&rest[..idx], rest[idx..].to_string()),
        None => (rest, "/".to_string()),
    };

    if authority.is_empty() {
        return Err("Host inválido na URL de sincronização.".to_string());
    }

    let (host, port) = match authority.split_once(':') {
        Some((h, p)) => {
            let port_num = p
                .parse::<u16>()
                .map_err(|_| "Porta inválida na URL de sincronização.".to_string())?;
            (h.to_string(), port_num)
        }
        None => (authority.to_string(), if secure { 443 } else { 80 }),
    };

    Ok(ParsedUrl {
        secure,
        host,
        port,
        path_and_query,
    })
}

fn url_encode_component(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

// ============================================================================
// Zero-Dependency Native Windows WinHTTP Client (0 KB TLS overhead)
// ============================================================================

#[cfg(windows)]
mod winhttp {
    use super::{parse_url, HttpResponse};
    use core::ffi::c_void;
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    const WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY: u32 = 4;
    const WINHTTP_FLAG_SECURE: u32 = 0x0080_0000;
    const WINHTTP_QUERY_STATUS_CODE: u32 = 19;
    const WINHTTP_QUERY_FLAG_NUMBER: u32 = 0x2000_0000;

    #[link(name = "winhttp")]
    extern "system" {
        fn WinHttpOpen(
            pszAgentW: *const u16,
            dwAccessType: u32,
            pszProxyW: *const u16,
            pszProxyBypassW: *const u16,
            dwFlags: u32,
        ) -> *mut c_void;
        fn WinHttpConnect(
            hSession: *mut c_void,
            pswzServerName: *const u16,
            nServerPort: u16,
            dwReserved: u32,
        ) -> *mut c_void;
        fn WinHttpOpenRequest(
            hConnect: *mut c_void,
            pwszVerb: *const u16,
            pwszObjectName: *const u16,
            pwszVersion: *const u16,
            pwszReferrer: *const u16,
            ppwszAcceptTypes: *const *const u16,
            dwFlags: u32,
        ) -> *mut c_void;
        fn WinHttpSetTimeouts(
            hInternet: *mut c_void,
            nResolveTimeout: i32,
            nConnectTimeout: i32,
            nSendTimeout: i32,
            nReceiveTimeout: i32,
        ) -> i32;
        fn WinHttpSendRequest(
            hRequest: *mut c_void,
            lpszHeaders: *const u16,
            dwHeadersLength: u32,
            lpOptional: *const c_void,
            dwOptionalLength: u32,
            dwTotalLength: u32,
            dwContext: usize,
        ) -> i32;
        fn WinHttpReceiveResponse(hRequest: *mut c_void, lpReserved: *mut c_void) -> i32;
        fn WinHttpQueryHeaders(
            hRequest: *mut c_void,
            dwInfoLevel: u32,
            pwszName: *const u16,
            lpBuffer: *mut c_void,
            lpdwBufferLength: *mut u32,
            lpdwIndex: *mut u32,
        ) -> i32;
        fn WinHttpQueryDataAvailable(
            hRequest: *mut c_void,
            lpdwNumberOfBytesAvailable: *mut u32,
        ) -> i32;
        fn WinHttpReadData(
            hRequest: *mut c_void,
            lpBuffer: *mut c_void,
            dwNumberOfBytesToRead: u32,
            lpdwNumberOfBytesRead: *mut u32,
        ) -> i32;
        fn WinHttpCloseHandle(hInternet: *mut c_void) -> i32;
    }

    struct HandleGuard(*mut c_void);

    impl Drop for HandleGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    let _ = WinHttpCloseHandle(self.0);
                }
            }
        }
    }

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    pub fn request(
        method: &str,
        url: &str,
        headers: &[(&str, &str)],
        body: Option<&[u8]>,
    ) -> Result<HttpResponse, String> {
        let parsed = parse_url(url)?;
        let agent_w = to_wide("FolioSync/0.1 (Windows Native)");
        let host_w = to_wide(&parsed.host);
        let verb_w = to_wide(method);
        let path_w = to_wide(&parsed.path_and_query);

        let mut header_str = String::new();
        for (k, v) in headers {
            header_str.push_str(k);
            header_str.push_str(": ");
            header_str.push_str(v);
            header_str.push_str("\r\n");
        }
        let headers_w = to_wide(&header_str);

        unsafe {
            let h_session = HandleGuard(WinHttpOpen(
                agent_w.as_ptr(),
                WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
                ptr::null(),
                ptr::null(),
                0,
            ));
            if h_session.0.is_null() {
                return Err("Falha ao inicializar cliente HTTPS nativo do Windows.".to_string());
            }

            let _ = WinHttpSetTimeouts(h_session.0, 5000, 6000, 10000, 12000);

            let h_connect = HandleGuard(WinHttpConnect(
                h_session.0,
                host_w.as_ptr(),
                parsed.port,
                0,
            ));
            if h_connect.0.is_null() {
                return Err(format!("Não foi possível conectar ao host {}.", parsed.host));
            }

            let flags = if parsed.secure {
                WINHTTP_FLAG_SECURE
            } else {
                0
            };
            let h_request = HandleGuard(WinHttpOpenRequest(
                h_connect.0,
                verb_w.as_ptr(),
                path_w.as_ptr(),
                ptr::null(),
                ptr::null(),
                ptr::null(),
                flags,
            ));
            if h_request.0.is_null() {
                return Err("Falha ao preparar requisição HTTPS.".to_string());
            }

            let (body_ptr, body_len) = match body {
                Some(b) if !b.is_empty() => (b.as_ptr() as *const c_void, b.len() as u32),
                _ => (ptr::null(), 0),
            };

            let headers_ptr = if header_str.is_empty() {
                ptr::null()
            } else {
                headers_w.as_ptr()
            };

            let sent = WinHttpSendRequest(
                h_request.0,
                headers_ptr,
                u32::MAX,
                body_ptr,
                body_len,
                body_len,
                0,
            );
            if sent == 0 {
                return Err("Sem conexão com o servidor de sincronização. Verifique a URL ou sua internet.".to_string());
            }

            let received = WinHttpReceiveResponse(h_request.0, ptr::null_mut());
            if received == 0 {
                return Err("Tempo limite excedido ao aguardar resposta do servidor.".to_string());
            }

            let mut status_code: u32 = 0;
            let mut status_size: u32 = std::mem::size_of::<u32>() as u32;
            let queried = WinHttpQueryHeaders(
                h_request.0,
                WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                ptr::null(),
                &mut status_code as *mut u32 as *mut c_void,
                &mut status_size,
                ptr::null_mut(),
            );
            if queried == 0 {
                return Err("Falha ao ler código de status HTTP.".to_string());
            }

            let mut out_bytes = Vec::new();
            loop {
                let mut avail: u32 = 0;
                if WinHttpQueryDataAvailable(h_request.0, &mut avail) == 0 || avail == 0 {
                    break;
                }
                let mut chunk = vec![0u8; avail as usize];
                let mut read: u32 = 0;
                if WinHttpReadData(
                    h_request.0,
                    chunk.as_mut_ptr() as *mut c_void,
                    avail,
                    &mut read,
                ) == 0
                    || read == 0
                {
                    break;
                }
                out_bytes.extend_from_slice(&chunk[..read as usize]);
            }

            let resp_body = String::from_utf8_lossy(&out_bytes).into_owned();
            Ok(HttpResponse {
                status: status_code as u16,
                body: resp_body,
            })
        }
    }
}

#[cfg(not(windows))]
mod winhttp {
    use super::HttpResponse;
    pub fn request(
        _method: &str,
        _url: &str,
        _headers: &[(&str, &str)],
        _body: Option<&[u8]>,
    ) -> Result<HttpResponse, String> {
        Err("Cliente WinHTTP disponível apenas no Windows.".to_string())
    }
}

fn extract_supabase_error(raw_body: &str, status: u16) -> String {
    if let Ok(v) = serde_json::from_str::<Value>(raw_body) {
        for key in ["msg", "error_description", "message", "error"] {
            if let Some(s) = v.get(key).and_then(|x| x.as_str()) {
                if !s.trim().is_empty() {
                    return s.to_string();
                }
            }
        }
    }
    format!("Erro do servidor (HTTP {status}).")
}

// ============================================================================
// Authentication (Login, Sign Up, Token Refresh)
// ============================================================================

pub fn http_request(
    method: &str,
    url: &str,
    headers: &[(&str, &str)],
    body: Option<&[u8]>,
) -> Result<(u16, String), String> {
    let resp = winhttp::request(method, url, headers, body)?;
    Ok((resp.status, resp.body))
}

pub fn auth_login(
    base_url: &str,
    anon_key: &str,
    email: &str,
    password: &str,
) -> Result<SyncCredentials, String> {
    let clean_url = base_url.trim().trim_end_matches('/');
    let clean_key = anon_key.trim();
    if clean_url.is_empty() || clean_key.is_empty() {
        return Err("Informe a URL do projeto Supabase e a Anon Key.".to_string());
    }
    let endpoint = format!("{clean_url}/auth/v1/token?grant_type=password");
    let body = serde_json::to_vec(&json!({
        "email": email.trim(),
        "password": password,
    }))
    .map_err(|e| e.to_string())?;

    let resp = winhttp::request(
        "POST",
        &endpoint,
        &[
            ("apikey", clean_key),
            ("Content-Type", "application/json"),
        ],
        Some(&body),
    )?;

    if !(200..300).contains(&resp.status) {
        return Err(extract_supabase_error(&resp.body, resp.status));
    }

    parse_auth_session(clean_url, clean_key, email.trim(), &resp.body)
}

pub fn auth_signup(
    base_url: &str,
    anon_key: &str,
    email: &str,
    password: &str,
) -> Result<SyncCredentials, String> {
    let clean_url = base_url.trim().trim_end_matches('/');
    let clean_key = anon_key.trim();
    if clean_url.is_empty() || clean_key.is_empty() {
        return Err("Informe a URL do projeto Supabase e a Anon Key.".to_string());
    }
    if password.len() < 6 {
        return Err("A senha da conta deve ter pelo menos 6 caracteres.".to_string());
    }
    let endpoint = format!("{clean_url}/auth/v1/signup");
    let body = serde_json::to_vec(&json!({
        "email": email.trim(),
        "password": password,
    }))
    .map_err(|e| e.to_string())?;

    let resp = winhttp::request(
        "POST",
        &endpoint,
        &[
            ("apikey", clean_key),
            ("Content-Type", "application/json"),
        ],
        Some(&body),
    )?;

    if !(200..300).contains(&resp.status) {
        return Err(extract_supabase_error(&resp.body, resp.status));
    }

    // If email confirmation is disabled on Supabase, session tokens are returned immediately.
    // Otherwise try logging in right away or notify the user to confirm email.
    if let Ok(creds) = parse_auth_session(clean_url, clean_key, email.trim(), &resp.body) {
        return Ok(creds);
    }
    auth_login(clean_url, clean_key, email, password).map_err(|_| {
        "Conta criada! Confirme seu e-mail (ou desative 'Confirm email' no Supabase Auth) e clique em Entrar."
            .to_string()
    })
}

fn auth_refresh(creds: &SyncCredentials) -> Result<(String, String), String> {
    let clean_url = creds.url.trim().trim_end_matches('/');
    let endpoint = format!("{clean_url}/auth/v1/token?grant_type=refresh_token");
    let body = serde_json::to_vec(&json!({
        "refresh_token": creds.refresh_token,
    }))
    .map_err(|e| e.to_string())?;

    let resp = winhttp::request(
        "POST",
        &endpoint,
        &[
            ("apikey", &creds.anon_key),
            ("Content-Type", "application/json"),
        ],
        Some(&body),
    )?;

    if !(200..300).contains(&resp.status) {
        return Err("Sessão expirada. Faça login novamente.".to_string());
    }

    let v: Value = serde_json::from_str(&resp.body)
        .map_err(|_| "Resposta de autenticação inválida.".to_string())?;
    let access = v
        .get("access_token")
        .and_then(|x| x.as_str())
        .ok_or_else(|| "Token de acesso ausente.".to_string())?
        .to_string();
    let refresh = v
        .get("refresh_token")
        .and_then(|x| x.as_str())
        .unwrap_or(&creds.refresh_token)
        .to_string();
    Ok((access, refresh))
}

/// What the account endpoint reports after a read or a change.
pub struct AccountInfo {
    pub email: Option<String>,
    /// Set while a new address is waiting to be confirmed.
    pub pending_email: Option<String>,
    pub display_name: Option<String>,
    pub refreshed_tokens: Option<(String, String)>,
}

/// Reads the signed-in user, or applies `changes` to it when given.
/// Retries once with a refreshed token when the session has expired.
pub fn auth_account(
    mut creds: SyncCredentials,
    changes: Option<Value>,
) -> Result<AccountInfo, String> {
    let clean_url = creds.url.trim().trim_end_matches('/').to_string();
    let endpoint = format!("{clean_url}/auth/v1/user");
    let body = match &changes {
        Some(v) => Some(serde_json::to_vec(v).map_err(|e| e.to_string())?),
        None => None,
    };
    let method = if body.is_some() { "PUT" } else { "GET" };
    let send = |creds: &SyncCredentials| {
        let bearer = format!("Bearer {}", creds.access_token);
        winhttp::request(
            method,
            &endpoint,
            &[
                ("apikey", creds.anon_key.as_str()),
                ("Authorization", bearer.as_str()),
                ("Content-Type", "application/json"),
            ],
            body.as_deref(),
        )
    };

    let mut resp = send(&creds)?;
    let mut refreshed_tokens = None;
    if resp.status == 401 && !creds.refresh_token.is_empty() {
        let (access, refresh) = auth_refresh(&creds)?;
        creds.access_token = access.clone();
        creds.refresh_token = refresh.clone();
        refreshed_tokens = Some((access, refresh));
        resp = send(&creds)?;
    }
    if !(200..300).contains(&resp.status) {
        return Err(extract_supabase_error(&resp.body, resp.status));
    }

    let v: Value = serde_json::from_str(&resp.body)
        .map_err(|_| "Resposta JSON inválida do servidor de autenticação.".to_string())?;
    let text = |value: Option<&Value>| {
        value
            .and_then(|x| x.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    };
    Ok(AccountInfo {
        email: text(v.get("email")),
        pending_email: text(v.get("new_email")),
        display_name: text(v.get("user_metadata").and_then(|m| m.get("display_name"))),
        refreshed_tokens,
    })
}

/// Asks the server to e-mail a password reset link.
pub fn auth_recover(base_url: &str, anon_key: &str, email: &str) -> Result<(), String> {
    let clean_url = base_url.trim().trim_end_matches('/');
    let clean_key = anon_key.trim();
    if clean_url.is_empty() || clean_key.is_empty() {
        return Err("Informe a URL do projeto Supabase e a Anon Key.".to_string());
    }
    let endpoint = format!("{clean_url}/auth/v1/recover");
    let body = serde_json::to_vec(&json!({ "email": email.trim() })).map_err(|e| e.to_string())?;
    let resp = winhttp::request(
        "POST",
        &endpoint,
        &[("apikey", clean_key), ("Content-Type", "application/json")],
        Some(&body),
    )?;
    if !(200..300).contains(&resp.status) {
        return Err(extract_supabase_error(&resp.body, resp.status));
    }
    Ok(())
}

fn parse_auth_session(
    url: &str,
    anon_key: &str,
    fallback_email: &str,
    raw_body: &str,
) -> Result<SyncCredentials, String> {
    let v: Value = serde_json::from_str(raw_body)
        .map_err(|_| "Resposta JSON inválida do servidor de autenticação.".to_string())?;

    let access_token = v
        .get("access_token")
        .and_then(|x| x.as_str())
        .ok_or_else(|| "Token de sessão não retornado.".to_string())?
        .to_string();
    let refresh_token = v
        .get("refresh_token")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string();
    let user_obj = v.get("user").unwrap_or(&v);
    let user_id = user_obj
        .get("id")
        .and_then(|x| x.as_str())
        .ok_or_else(|| "ID do usuário ausente na resposta.".to_string())?
        .to_string();
    let email = user_obj
        .get("email")
        .and_then(|x| x.as_str())
        .unwrap_or(fallback_email)
        .to_string();

    Ok(SyncCredentials {
        url: url.to_string(),
        anon_key: anon_key.to_string(),
        user_id,
        email,
        access_token,
        refresh_token,
    })
}

// ============================================================================
// Delta Sync Engine (O(changed notes), 3-Way Conflict Resolution, Tombstones)
// ============================================================================

pub fn run_delta_sync(
    storage_dir: PathBuf,
    mut creds: SyncCredentials,
    local_vault_verifier: Option<String>,
) -> Result<SyncOutcome, String> {
    let storage = NoteStorage::new(storage_dir)?;
    let mut manifest = storage.load_sync_manifest();
    if local_vault_verifier.is_some() && manifest.vault_verifier != local_vault_verifier {
        manifest.vault_verifier = local_vault_verifier.clone();
    }

    let mut refreshed_access: Option<String> = None;
    let mut refreshed_refresh: Option<String> = None;

    let clean_url = creds.url.trim().trim_end_matches('/').to_string();

    // Helper closure that retries once with token refresh on 401
    let authed_request = |method: &str,
                          path: &str,
                          extra_headers: &[(&str, &str)],
                          body: Option<&[u8]>,
                          creds: &mut SyncCredentials,
                          ref_acc: &mut Option<String>,
                          ref_ref: &mut Option<String>|
     -> Result<HttpResponse, String> {
        let full_url = format!("{clean_url}{path}");
        let bearer = format!("Bearer {}", creds.access_token);
        let mut hdrs = vec![
            ("apikey", creds.anon_key.as_str()),
            ("Authorization", bearer.as_str()),
        ];
        hdrs.extend_from_slice(extra_headers);
        let first = winhttp::request(method, &full_url, &hdrs, body)?;
        if first.status == 401 && !creds.refresh_token.is_empty() {
            let (new_acc, new_ref) = auth_refresh(creds)?;
            creds.access_token = new_acc.clone();
            creds.refresh_token = new_ref.clone();
            *ref_acc = Some(new_acc);
            *ref_ref = Some(new_ref);

            let new_bearer = format!("Bearer {}", creds.access_token);
            let mut retry_hdrs = vec![
                ("apikey", creds.anon_key.as_str()),
                ("Authorization", new_bearer.as_str()),
            ];
            retry_hdrs.extend_from_slice(extra_headers);
            return winhttp::request(method, &full_url, &retry_hdrs, body);
        }
        Ok(first)
    };

    // 1. Sync Vault Verifier via `folio_profiles` (optional table; gracefully skipped if not created yet)
    let mut remote_vault_verifier: Option<String> = None;
    let profile_path = format!(
        "/rest/v1/folio_profiles?user_id=eq.{}&select=user_id,vault_verifier,updated_at",
        url_encode_component(&creds.user_id)
    );
    if let Ok(prof_resp) = authed_request(
        "GET",
        &profile_path,
        &[],
        None,
        &mut creds,
        &mut refreshed_access,
        &mut refreshed_refresh,
    ) {
        if (200..300).contains(&prof_resp.status) {
            if let Ok(rows) = serde_json::from_str::<Vec<RemoteProfileRow>>(&prof_resp.body) {
                if let Some(row) = rows.into_iter().next() {
                    if let Some(rv) = row.vault_verifier.filter(|s| !s.trim().is_empty()) {
                        remote_vault_verifier = Some(rv.clone());
                        if manifest.vault_verifier.is_none() {
                            manifest.vault_verifier = Some(rv);
                        }
                    }
                }
            }
            if let Some(ref lv) = manifest.vault_verifier {
                if remote_vault_verifier.as_ref() != Some(lv) {
                    let upsert_body = serde_json::to_vec(&json!({
                        "user_id": creds.user_id,
                        "vault_verifier": lv,
                        "updated_at": Utc::now().to_rfc3339(),
                    }))
                    .unwrap_or_default();
                    let _ = authed_request(
                        "POST",
                        "/rest/v1/folio_profiles?on_conflict=user_id",
                        &[
                            ("Content-Type", "application/json"),
                            ("Prefer", "resolution=merge-duplicates,return=minimal"),
                        ],
                        Some(&upsert_body),
                        &mut creds,
                        &mut refreshed_access,
                        &mut refreshed_refresh,
                    );
                }
            }
        }
    }

    // 2. Pull remote notes delta (`updated_at > last_cursor`)
    let mut notes_query = format!(
        "/rest/v1/folio_notes?user_id=eq.{}&select=id,title,folder,content,created_at,updated_at,pinned,favorite,locked,trashed,trashed_at,deleted_at&order=updated_at.asc",
        url_encode_component(&creds.user_id)
    );
    if let Some(ref cursor) = manifest.last_cursor {
        notes_query.push_str("&updated_at=gt.");
        notes_query.push_str(&url_encode_component(cursor));
    }

    let pull_resp = authed_request(
        "GET",
        &notes_query,
        &[],
        None,
        &mut creds,
        &mut refreshed_access,
        &mut refreshed_refresh,
    )?;

    if !(200..300).contains(&pull_resp.status) {
        return Err(extract_supabase_error(&pull_resp.body, pull_resp.status));
    }

    let remote_rows: Vec<RemoteNoteRow> = serde_json::from_str(&pull_resp.body)
        .map_err(|e| format!("Falha ao interpretar notas da nuvem: {e}"))?;

    let mut local_map = storage.load_all_sync_records()?;
    let mut pulled = 0usize;
    let mut conflicts = 0usize;
    let mut deleted_local = 0usize;
    let mut max_remote_cursor = manifest.last_cursor.clone();

    for r in remote_rows {
        if NoteStorage::validate_id(&r.id).is_err() {
            continue;
        }
        if max_remote_cursor
            .as_ref()
            .is_none_or(|c| r.updated_at > *c)
        {
            max_remote_cursor = Some(r.updated_at.clone());
        }

        // Case A: Remote note was permanently deleted (tombstone)
        if let Some(ref del_at) = r.deleted_at {
            if let Some(local) = local_map.get(&r.id) {
                if &local.updated_at <= del_at {
                    let _ = storage.remove_from_sync(&r.id);
                    local_map.remove(&r.id);
                    deleted_local += 1;
                }
            }
            manifest.tombstones.remove(&r.id);
            manifest
                .synced_versions
                .insert(r.id.clone(), r.updated_at.clone());
            continue;
        }

        // If deleted locally more recently than remote update, keep local tombstone to push
        if let Some(local_del_at) = manifest.tombstones.get(&r.id) {
            if local_del_at > &r.updated_at {
                continue;
            } else {
                manifest.tombstones.remove(&r.id);
            }
        }

        let remote_rec = SyncNoteRecord {
            id: r.id.clone(),
            title: r.title,
            folder: r.folder,
            color: String::new(),
            icon: String::new(),
            created_at: r.created_at,
            updated_at: r.updated_at.clone(),
            pinned: r.pinned,
            favorite: r.favorite,
            locked: r.locked,
            trashed: r.trashed,
            trashed_at: r.trashed_at,
            raw_body: r.content,
            calendar_date: None,
            calendar_backup_of: None,
        };

        if let Some(local) = local_map.get(&r.id).cloned() {
            if records_equivalent(&local, &remote_rec) {
                manifest
                    .synced_versions
                    .insert(r.id.clone(), remote_rec.updated_at.clone());
                continue;
            }

            let base_ver = manifest.synced_versions.get(&r.id).cloned();
            let local_changed = base_ver.as_ref() != Some(&local.updated_at);
            let remote_changed = base_ver.as_ref() != Some(&remote_rec.updated_at);

            match (local_changed, remote_changed) {
                (false, true) => {
                    // Clean fast-forward from cloud
                    storage.upsert_from_sync(&remote_rec)?;
                    manifest
                        .synced_versions
                        .insert(r.id.clone(), remote_rec.updated_at.clone());
                    local_map.insert(r.id.clone(), remote_rec);
                    pulled += 1;
                }
                (true, false) => {
                    // Only local changed; will be pushed in step 3
                }
                (true, true) => {
                    // Both devices edited this note offline -> 3-way conflict resolution (zero data loss)
                    if remote_rec.updated_at >= local.updated_at {
                        if local.raw_body != remote_rec.raw_body {
                            let _ = storage.save_conflict_copy(&local);
                            conflicts += 1;
                        }
                        storage.upsert_from_sync(&remote_rec)?;
                        manifest
                            .synced_versions
                            .insert(r.id.clone(), remote_rec.updated_at.clone());
                        local_map.insert(r.id.clone(), remote_rec);
                        pulled += 1;
                    } else if local.raw_body != remote_rec.raw_body {
                        let _ = storage.save_conflict_copy(&remote_rec);
                        conflicts += 1;
                    }
                }
                (false, false) => {}
            }
        } else {
            // New note from cloud
            storage.upsert_from_sync(&remote_rec)?;
            manifest
                .synced_versions
                .insert(r.id.clone(), remote_rec.updated_at.clone());
            local_map.insert(r.id.clone(), remote_rec);
            pulled += 1;
        }
    }

    // Refresh local_map if conflict copies were created
    if conflicts > 0 {
        local_map = storage.load_all_sync_records()?;
    }

    // 3. Collect local delta to push (only modified/new notes + local tombstones)
    let mut push_payload: Vec<Value> = Vec::new();
    let mut pushed_versions: Vec<(String, String)> = Vec::new();

    for (id, rec) in &local_map {
        // Never push local Calendar backup copies to the cloud to prevent duplicates across devices.
        if rec.calendar_backup_of.is_some() {
            continue;
        }
        let needs_push = manifest
            .synced_versions
            .get(id)
            .is_none_or(|synced_ts| synced_ts != &rec.updated_at);
        if needs_push {
            push_payload.push(json!({
                "user_id": creds.user_id,
                "id": rec.id,
                "title": rec.title,
                "folder": rec.folder,
                "content": rec.raw_body,
                "created_at": rec.created_at,
                "updated_at": rec.updated_at,
                "pinned": rec.pinned,
                "favorite": rec.favorite,
                "locked": rec.locked,
                "trashed": rec.trashed,
                "trashed_at": rec.trashed_at,
                "deleted_at": Value::Null,
            }));
            pushed_versions.push((rec.id.clone(), rec.updated_at.clone()));
        }
    }

    let tombstones_snapshot: Vec<(String, String)> = manifest
        .tombstones
        .iter()
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();

    for (del_id, del_at) in &tombstones_snapshot {
        if !local_map.contains_key(del_id) {
            push_payload.push(json!({
                "user_id": creds.user_id,
                "id": del_id,
                "title": "",
                "folder": "",
                "content": "",
                "created_at": del_at,
                "updated_at": del_at,
                "pinned": false,
                "favorite": false,
                "locked": false,
                "trashed": true,
                "trashed_at": del_at,
                "deleted_at": del_at,
            }));
        }
    }

    let mut pushed = 0usize;
    if !push_payload.is_empty() {
        // Best-effort upload of referenced lightweight local attachments to Supabase Storage
        // (bucket `folio-attachments`, scoped per user_id; never blocks note sync if bucket is not provisioned).
        let mut uploaded_att = std::collections::BTreeSet::new();
        for (id, _) in &pushed_versions {
            if let Some(rec) = local_map.get(id) {
                for att_id in extract_attachment_ids(&rec.raw_body) {
                    if !uploaded_att.insert(att_id.clone()) {
                        continue;
                    }
                    if let Ok(path) = storage.attachment_disk_path(&att_id) {
                        if let Ok(bytes) = std::fs::read(&path) {
                            let mime = crate::storage::mime_for_attachment_id(&att_id);
                            let obj_path = format!(
                                "/storage/v1/object/folio-attachments/{}/{}",
                                url_encode_component(&creds.user_id),
                                url_encode_component(&att_id)
                            );
                            let _ = authed_request(
                                "POST",
                                &obj_path,
                                &[("Content-Type", mime), ("x-upsert", "true")],
                                Some(&bytes),
                                &mut creds,
                                &mut refreshed_access,
                                &mut refreshed_refresh,
                            );
                        }
                    }
                }
            }
        }

        let body_bytes = serde_json::to_vec(&push_payload)
            .map_err(|e| format!("Erro ao serializar lote de envio: {e}"))?;

        let push_resp = authed_request(
            "POST",
            "/rest/v1/folio_notes?on_conflict=user_id,id",
            &[
                ("Content-Type", "application/json"),
                ("Prefer", "resolution=merge-duplicates,return=minimal"),
            ],
            Some(&body_bytes),
            &mut creds,
            &mut refreshed_access,
            &mut refreshed_refresh,
        )?;

        if !(200..300).contains(&push_resp.status) {
            return Err(extract_supabase_error(&push_resp.body, push_resp.status));
        }

        pushed = push_payload.len();
        for (id, ver) in pushed_versions {
            if max_remote_cursor.as_ref().is_none_or(|c| &ver > c) {
                max_remote_cursor = Some(ver.clone());
            }
            manifest.synced_versions.insert(id, ver);
        }
        for (del_id, del_at) in tombstones_snapshot {
            manifest.tombstones.remove(&del_id);
            manifest.synced_versions.insert(del_id, del_at);
        }
    }

    manifest.last_cursor = max_remote_cursor;
    storage.save_sync_manifest(&manifest)?;

    let synced_at = Utc::now().to_rfc3339();
    Ok(SyncOutcome {
        pulled,
        pushed,
        conflicts,
        deleted_local,
        synced_at,
        refreshed_access_token: refreshed_access,
        refreshed_refresh_token: refreshed_refresh,
        remote_vault_verifier: manifest.vault_verifier,
    })
}

fn extract_attachment_ids(body: &str) -> Vec<String> {
    const PREFIX: &str = "folio://localhost/attachments/";
    let mut ids = Vec::new();
    let mut rest = body;
    while let Some(pos) = rest.find(PREFIX) {
        let after = &rest[pos + PREFIX.len()..];
        let end = after
            .find(|c: char| !c.is_ascii_alphanumeric() && c != '.' && c != '-' && c != '_')
            .unwrap_or(after.len());
        let candidate = &after[..end];
        if NoteStorage::validate_attachment_id(candidate).is_ok() {
            ids.push(candidate.to_string());
        }
        rest = &after[end..];
    }
    ids
}

fn records_equivalent(a: &SyncNoteRecord, b: &SyncNoteRecord) -> bool {
    a.title == b.title
        && a.folder == b.folder
        && a.raw_body == b.raw_body
        && a.pinned == b.pinned
        && a.favorite == b.favorite
        && a.locked == b.locked
        && a.trashed == b.trashed
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_https_url_correctly() {
        let p = parse_url("https://xyzcompany.supabase.co/rest/v1/folio_notes?select=*")
            .expect("parse");
        assert!(p.secure);
        assert_eq!(p.host, "xyzcompany.supabase.co");
        assert_eq!(p.port, 443);
        assert_eq!(p.path_and_query, "/rest/v1/folio_notes?select=*");
    }
}
