use crate::storage::{NoteStorage, SyncNoteRecord};
use crate::sync_plan::{plan_sync, ChangeKind, Op, PlanItem, RemoteChange, SyncOptions};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};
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
        let agent_w = to_wide("VincoSync/0.1 (Windows Native)");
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
// Delta Sync Engine (the decisions live in `sync_plan`)
// ============================================================================

const PAGE_SIZE: usize = 1000;

/// An authenticated connection that renews the access token once on 401.
struct Session {
    base_url: String,
    creds: SyncCredentials,
    refreshed_access: Option<String>,
    refreshed_refresh: Option<String>,
}

impl Session {
    fn new(creds: SyncCredentials) -> Self {
        Self {
            base_url: creds.url.trim().trim_end_matches('/').to_string(),
            creds,
            refreshed_access: None,
            refreshed_refresh: None,
        }
    }

    fn send(
        &self,
        method: &str,
        url: &str,
        extra_headers: &[(&str, &str)],
        body: Option<&[u8]>,
    ) -> Result<HttpResponse, String> {
        let bearer = format!("Bearer {}", self.creds.access_token);
        let mut headers = vec![
            ("apikey", self.creds.anon_key.as_str()),
            ("Authorization", bearer.as_str()),
        ];
        headers.extend_from_slice(extra_headers);
        winhttp::request(method, url, &headers, body)
    }

    fn request(
        &mut self,
        method: &str,
        path: &str,
        extra_headers: &[(&str, &str)],
        body: Option<&[u8]>,
    ) -> Result<HttpResponse, String> {
        let url = format!("{}{path}", self.base_url);
        let first = self.send(method, &url, extra_headers, body)?;
        if first.status != 401 || self.creds.refresh_token.is_empty() {
            return Ok(first);
        }
        let (access, refresh) = auth_refresh(&self.creds)?;
        self.creds.access_token = access.clone();
        self.creds.refresh_token = refresh.clone();
        self.refreshed_access = Some(access);
        self.refreshed_refresh = Some(refresh);
        self.send(method, &url, extra_headers, body)
    }

    /// Every server row changed after the cursor, oldest first.
    fn pull(&mut self, cursor: Option<&str>) -> Result<Vec<RemoteChange>, String> {
        let mut query = format!(
            "/rest/v1/folio_notes?user_id=eq.{}&select=id,title,folder,content,created_at,updated_at,pinned,favorite,locked,trashed,trashed_at,deleted_at&order=updated_at.asc,id.asc",
            url_encode_component(&self.creds.user_id)
        );
        if let Some(cursor) = cursor {
            query.push_str("&updated_at=gt.");
            query.push_str(&url_encode_component(cursor));
        }

        let mut changes = Vec::new();
        loop {
            let page = format!("{query}&limit={PAGE_SIZE}&offset={}", changes.len());
            let response = self.request("GET", &page, &[], None)?;
            if !(200..300).contains(&response.status) {
                return Err(extract_supabase_error(&response.body, response.status));
            }
            let rows: Vec<RemoteNoteRow> = serde_json::from_str(&response.body)
                .map_err(|e| format!("Falha ao interpretar notas da nuvem: {e}"))?;
            let count = rows.len();
            changes.extend(rows.into_iter().map(remote_change));
            if count < PAGE_SIZE {
                break;
            }
        }
        changes.retain(|c| NoteStorage::validate_id(&c.record.id).is_ok());
        Ok(changes)
    }

    /// Syncs the vault password verifier (optional table, skipped if missing).
    fn sync_vault_verifier(&mut self, local: &mut Option<String>) {
        let path = format!(
            "/rest/v1/folio_profiles?user_id=eq.{}&select=user_id,vault_verifier,updated_at",
            url_encode_component(&self.creds.user_id)
        );
        let Ok(response) = self.request("GET", &path, &[], None) else {
            return;
        };
        if !(200..300).contains(&response.status) {
            return;
        }
        let Ok(rows) = serde_json::from_str::<Vec<RemoteProfileRow>>(&response.body) else {
            return;
        };
        let remote = rows
            .into_iter()
            .next()
            .and_then(|row| row.vault_verifier)
            .filter(|s| !s.trim().is_empty());
        if local.is_none() {
            *local = remote.clone();
        }
        if local.is_some() && remote != *local {
            let body = serde_json::to_vec(&json!({
                "user_id": self.creds.user_id,
                "vault_verifier": local,
                "updated_at": Utc::now().to_rfc3339(),
            }))
            .unwrap_or_default();
            let _ = self.request(
                "POST",
                "/rest/v1/folio_profiles?on_conflict=user_id",
                &[
                    ("Content-Type", "application/json"),
                    ("Prefer", "resolution=merge-duplicates,return=minimal"),
                ],
                Some(&body),
            );
        }
    }
}

fn remote_change(r: RemoteNoteRow) -> RemoteChange {
    RemoteChange {
        record: SyncNoteRecord {
            id: r.id,
            title: r.title,
            folder: r.folder,
            color: String::new(),
            icon: String::new(),
            created_at: r.created_at,
            updated_at: r.updated_at,
            pinned: r.pinned,
            favorite: r.favorite,
            locked: r.locked,
            trashed: r.trashed,
            trashed_at: r.trashed_at,
            raw_body: r.content,
            calendar_date: None,
            calendar_backup_of: None,
        },
        deleted_at: r.deleted_at,
    }
}

// ----------------------------------------------------------------------------
// Preview: what a sync would move, for the "Sincronizar" dialog
// ----------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
pub struct PreviewItem {
    pub id: String,
    pub title: String,
    /// Absent for deletions sent to the server, which belong to no folder.
    pub folder: Option<String>,
    pub up: bool,
    pub kind: ChangeKind,
    pub bytes: u64,
    /// Attachment id and size, only for notes being sent.
    pub attachments: Vec<(String, u64)>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PreviewFolder {
    pub folder: String,
    pub notes: usize,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct SyncPreview {
    pub local_path: String,
    pub server: String,
    pub items: Vec<PreviewItem>,
    pub folders: Vec<PreviewFolder>,
    #[serde(skip)]
    pub refreshed_access_token: Option<String>,
    #[serde(skip)]
    pub refreshed_refresh_token: Option<String>,
}

fn preview_item(
    item: &PlanItem,
    local: &BTreeMap<String, SyncNoteRecord>,
    storage: &NoteStorage,
) -> PreviewItem {
    let (id, title, folder, bytes, up) = match &item.op {
        Op::Download { remote, .. } | Op::SaveRemoteCopy { remote } => (
            remote.id.clone(),
            remote.title.clone(),
            Some(remote.folder.clone()),
            remote.raw_body.len() as u64,
            false,
        ),
        Op::DeleteLocal { id, .. } => {
            let note = local.get(id);
            (
                id.clone(),
                note.map(|n| n.title.clone()).unwrap_or_default(),
                note.map(|n| n.folder.clone()),
                0,
                false,
            )
        }
        Op::Upload { local } => (
            local.id.clone(),
            local.title.clone(),
            Some(local.folder.clone()),
            local.raw_body.len() as u64,
            true,
        ),
        Op::UploadDeletion { id, .. } => (id.clone(), String::new(), None, 0, true),
    };
    let attachments = match &item.op {
        Op::Upload { local } => extract_attachment_ids(&local.raw_body)
            .into_iter()
            .collect::<BTreeSet<_>>()
            .into_iter()
            .filter_map(|att| {
                let path = storage.attachment_disk_path(&att).ok()?;
                let size = std::fs::metadata(path).ok()?.len();
                Some((att, size))
            })
            .collect(),
        _ => Vec::new(),
    };
    PreviewItem {
        id,
        title,
        folder,
        up,
        kind: item.kind,
        bytes,
        attachments,
    }
}

/// Reads both sides and reports the pending changes without applying any.
pub fn preview_sync(storage_dir: PathBuf, creds: SyncCredentials) -> Result<SyncPreview, String> {
    let storage = NoteStorage::new(storage_dir)?;
    let manifest = storage.load_sync_manifest();
    let mut session = Session::new(creds);
    let remote = session.pull(manifest.last_cursor.as_deref())?;
    let local = storage.load_all_sync_records()?;
    let plan = plan_sync(&local, &remote, &manifest, &SyncOptions::default());

    let items = plan
        .incoming
        .iter()
        .chain(plan.outgoing.iter())
        .map(|item| preview_item(item, &local, &storage))
        .collect();

    let mut folders: BTreeMap<String, (usize, u64)> = BTreeMap::new();
    for folder in storage.list_folders()? {
        folders.entry(folder).or_default();
    }
    for note in local.values().filter(|n| n.calendar_backup_of.is_none()) {
        let entry = folders.entry(note.folder.clone()).or_default();
        entry.0 += 1;
        entry.1 += note.raw_body.len() as u64;
    }

    Ok(SyncPreview {
        local_path: storage.dir().to_string_lossy().into_owned(),
        server: session.base_url.clone(),
        items,
        folders: folders
            .into_iter()
            .map(|(folder, (notes, bytes))| PreviewFolder {
                folder,
                notes,
                bytes,
            })
            .collect(),
        refreshed_access_token: session.refreshed_access,
        refreshed_refresh_token: session.refreshed_refresh,
    })
}

// ----------------------------------------------------------------------------
// Execution
// ----------------------------------------------------------------------------

pub fn run_delta_sync(
    storage_dir: PathBuf,
    creds: SyncCredentials,
    local_vault_verifier: Option<String>,
    options: SyncOptions,
) -> Result<SyncOutcome, String> {
    let storage = NoteStorage::new(storage_dir)?;
    let mut manifest = storage.load_sync_manifest();
    if local_vault_verifier.is_some() {
        manifest.vault_verifier = local_vault_verifier;
    }

    let mut session = Session::new(creds);
    session.sync_vault_verifier(&mut manifest.vault_verifier);

    let remote = session.pull(manifest.last_cursor.as_deref())?;
    let local = storage.load_all_sync_records()?;
    let plan = plan_sync(&local, &remote, &manifest, &options);

    // 1. Apply what comes from the server
    let mut pulled = 0usize;
    let mut conflicts = 0usize;
    let mut deleted_local = 0usize;
    for item in &plan.incoming {
        match &item.op {
            Op::Download { remote, keep_local } => {
                if let Some(mine) = keep_local {
                    storage.save_conflict_copy(mine)?;
                    conflicts += 1;
                }
                storage.upsert_from_sync(remote)?;
                manifest
                    .synced_versions
                    .insert(remote.id.clone(), remote.updated_at.clone());
                pulled += 1;
            }
            Op::SaveRemoteCopy { remote } => {
                storage.save_conflict_copy(remote)?;
                conflicts += 1;
            }
            Op::DeleteLocal { id, version } => {
                storage.remove_from_sync(id)?;
                manifest.tombstones.remove(id);
                manifest
                    .synced_versions
                    .insert(id.clone(), version.clone());
                deleted_local += 1;
            }
            Op::Upload { .. } | Op::UploadDeletion { .. } => {}
        }
    }
    for (id, version) in &plan.acknowledged {
        manifest
            .synced_versions
            .insert(id.clone(), version.clone());
    }
    for id in &plan.dropped_tombstones {
        manifest.tombstones.remove(id);
    }
    manifest.last_cursor = plan.cursor.clone();
    // Saved before sending, so a failed upload never repeats downloads or copies
    storage.save_sync_manifest(&manifest)?;

    // 2. Send the local changes
    let user_id = session.creds.user_id.clone();
    let mut payload: Vec<Value> = Vec::new();
    let mut sent_versions: Vec<(String, String)> = Vec::new();
    let mut sent_deletions: Vec<String> = Vec::new();
    let mut attachments: BTreeSet<String> = BTreeSet::new();
    for item in &plan.outgoing {
        match &item.op {
            Op::Upload { local } => {
                payload.push(json!({
                    "user_id": user_id,
                    "id": local.id,
                    "title": local.title,
                    "folder": local.folder,
                    "content": local.raw_body,
                    "created_at": local.created_at,
                    "updated_at": local.updated_at,
                    "pinned": local.pinned,
                    "favorite": local.favorite,
                    "locked": local.locked,
                    "trashed": local.trashed,
                    "trashed_at": local.trashed_at,
                    "deleted_at": Value::Null,
                }));
                attachments.extend(extract_attachment_ids(&local.raw_body));
                sent_versions.push((local.id.clone(), local.updated_at.clone()));
            }
            Op::UploadDeletion { id, deleted_at } => {
                payload.push(json!({
                    "user_id": user_id,
                    "id": id,
                    "title": "",
                    "folder": "",
                    "content": "",
                    "created_at": deleted_at,
                    "updated_at": deleted_at,
                    "pinned": false,
                    "favorite": false,
                    "locked": false,
                    "trashed": true,
                    "trashed_at": deleted_at,
                    "deleted_at": deleted_at,
                }));
                sent_versions.push((id.clone(), deleted_at.clone()));
                sent_deletions.push(id.clone());
            }
            _ => {}
        }
    }

    let pushed = payload.len();
    if pushed > 0 {
        // Best effort: a missing bucket never blocks the notes themselves
        for att_id in &attachments {
            let Ok(path) = storage.attachment_disk_path(att_id) else {
                continue;
            };
            let Ok(bytes) = std::fs::read(&path) else {
                continue;
            };
            let object = format!(
                "/storage/v1/object/folio-attachments/{}/{}",
                url_encode_component(&user_id),
                url_encode_component(att_id)
            );
            let _ = session.request(
                "POST",
                &object,
                &[
                    ("Content-Type", crate::storage::mime_for_attachment_id(att_id)),
                    ("x-upsert", "true"),
                ],
                Some(&bytes),
            );
        }

        let body = serde_json::to_vec(&payload)
            .map_err(|e| format!("Erro ao serializar lote de envio: {e}"))?;
        let response = session.request(
            "POST",
            "/rest/v1/folio_notes?on_conflict=user_id,id",
            &[
                ("Content-Type", "application/json"),
                ("Prefer", "resolution=merge-duplicates,return=minimal"),
            ],
            Some(&body),
        )?;
        if !(200..300).contains(&response.status) {
            return Err(extract_supabase_error(&response.body, response.status));
        }
        manifest.synced_versions.extend(sent_versions);
        for id in sent_deletions {
            manifest.tombstones.remove(&id);
        }
        storage.save_sync_manifest(&manifest)?;
    }

    Ok(SyncOutcome {
        pulled,
        pushed,
        conflicts,
        deleted_local,
        synced_at: Utc::now().to_rfc3339(),
        refreshed_access_token: session.refreshed_access,
        refreshed_refresh_token: session.refreshed_refresh,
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
