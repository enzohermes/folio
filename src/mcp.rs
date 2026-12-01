use crate::storage::NoteStorage;
use crate::sync::http_request;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

pub struct McpServerHandle {
    stop_flag: Arc<AtomicBool>,
    join_handle: Option<JoinHandle<()>>,
    pub port: u16,
    pub read_only: bool,
}

impl McpServerHandle {
    pub fn start(
        port: u16,
        storage_dir: Arc<Mutex<PathBuf>>,
        read_only: bool,
        auth_token: String,
    ) -> Result<Self, String> {
        let listener = TcpListener::bind(("127.0.0.1", port))
            .map_err(|e| format!("Não foi possível iniciar servidor MCP na porta {port}: {e}"))?;
        listener
            .set_nonblocking(true)
            .map_err(|e| format!("Falha ao configurar socket MCP: {e}"))?;

        let stop_flag = Arc::new(AtomicBool::new(false));
        let flag_clone = Arc::clone(&stop_flag);
        let token_clone = auth_token.trim().to_string();

        let join_handle = thread::spawn(move || {
            while !flag_clone.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((stream, _addr)) => {
                        let _ = stream.set_nonblocking(false);
                        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                        let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
                        let dir_ref = Arc::clone(&storage_dir);
                        let tok = token_clone.clone();
                        thread::spawn(move || {
                            handle_client(stream, dir_ref, read_only, &tok);
                        });
                    }
                    Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(80));
                    }
                    Err(_) => {
                        thread::sleep(Duration::from_millis(150));
                    }
                }
            }
        });

        Ok(Self {
            stop_flag,
            join_handle: Some(join_handle),
            port,
            read_only,
        })
    }

    pub fn stop(&mut self) {
        self.stop_flag.store(true, Ordering::Relaxed);
        if let Some(handle) = self.join_handle.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for McpServerHandle {
    fn drop(&mut self) {
        self.stop();
    }
}

fn handle_client(
    mut stream: TcpStream,
    storage_dir: Arc<Mutex<PathBuf>>,
    read_only: bool,
    auth_token: &str,
) {
    let mut buf = Vec::with_capacity(4096);
    let mut tmp = [0u8; 4096];
    let mut header_end: Option<usize> = None;
    let mut content_length: usize = 0;

    loop {
        match stream.read(&mut tmp) {
            Ok(0) => break,
            Ok(n) => {
                buf.extend_from_slice(&tmp[..n]);
                if buf.len() > 2 * 1024 * 1024 {
                    write_http_response(&mut stream, 413, "{\"error\":\"Payload too large\"}");
                    return;
                }
                if header_end.is_none() {
                    if let Some(pos) = find_subslice(&buf, b"\r\n\r\n") {
                        header_end = Some(pos + 4);
                        let header_str = String::from_utf8_lossy(&buf[..pos]);
                        for line in header_str.lines() {
                            if let Some((k, v)) = line.split_once(':') {
                                if k.trim().eq_ignore_ascii_case("content-length") {
                                    content_length = v.trim().parse::<usize>().unwrap_or(0);
                                }
                            }
                        }
                    }
                }
                if let Some(end) = header_end {
                    if buf.len() >= end + content_length {
                        break;
                    }
                }
            }
            Err(_) => break,
        }
    }

    let Some(end) = header_end else {
        return;
    };

    let header_str = String::from_utf8_lossy(&buf[..end]);
    let mut lines = header_str.lines();
    let request_line = lines.next().unwrap_or("");
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("GET");
    let path = parts.next().unwrap_or("/");

    let mut auth_header = String::new();
    let mut origin: Option<String> = None;
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            if k.trim().eq_ignore_ascii_case("authorization") {
                auth_header = v.trim().to_string();
            } else if k.trim().eq_ignore_ascii_case("origin") {
                origin = Some(v.trim().to_string());
            }
        }
    }

    // Browsers always send Origin on cross-site calls; MCP clients do not.
    // Without this check any open web page could read and write the notes.
    if origin.as_deref().is_some_and(|o| !is_local_origin(o)) {
        write_http_response(
            &mut stream,
            403,
            &json!({"error": "Origin not allowed"}).to_string(),
        );
        return;
    }

    if method.eq_ignore_ascii_case("OPTIONS") {
        write_http_response(&mut stream, 204, "");
        return;
    }

    if !auth_token.is_empty() {
        let expected = format!("Bearer {auth_token}");
        if auth_header != expected && auth_header != auth_token {
            write_http_response(
                &mut stream,
                401,
                &json!({"error": "Unauthorized"}).to_string(),
            );
            return;
        }
    }

    if method.eq_ignore_ascii_case("GET") && (path == "/health" || path == "/") {
        let body = json!({
            "status": "ok",
            "service": "vinco-mcp",
            "version": env!("CARGO_PKG_VERSION"),
            "protocol": "2024-11-05",
            "read_only": read_only
        })
        .to_string();
        write_http_response(&mut stream, 200, &body);
        return;
    }

    if !method.eq_ignore_ascii_case("POST") {
        write_http_response(
            &mut stream,
            405,
            &json!({"error": "Method not allowed"}).to_string(),
        );
        return;
    }

    let body_bytes = &buf[end..buf.len().min(end + content_length)];
    let req_json: Value = match serde_json::from_slice(body_bytes) {
        Ok(v) => v,
        Err(e) => {
            let err = json!({
                "jsonrpc": "2.0",
                "id": null,
                "error": { "code": -32700, "message": format!("Invalid JSON: {e}") }
            });
            write_http_response(&mut stream, 200, &err.to_string());
            return;
        }
    };

    let resp = handle_jsonrpc(req_json, &storage_dir, read_only);
    write_http_response(&mut stream, 200, &resp.to_string());
}

fn is_local_origin(origin: &str) -> bool {
    let Some(rest) = origin
        .strip_prefix("http://")
        .or_else(|| origin.strip_prefix("https://"))
    else {
        return false;
    };
    ["localhost", "127.0.0.1", "[::1]"].iter().any(|host| {
        rest.strip_prefix(host)
            .is_some_and(|tail| tail.is_empty() || tail.starts_with(':'))
    })
}

fn find_subslice(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack.windows(needle.len()).position(|w| w == needle)
}

fn write_http_response(stream: &mut TcpStream, status: u16, body: &str) {
    let reason = match status {
        200 => "OK",
        204 => "No Content",
        401 => "Unauthorized",
        403 => "Forbidden",
        405 => "Method Not Allowed",
        413 => "Payload Too Large",
        _ => "Error",
    };
    let resp = format!(
        "HTTP/1.1 {status} {reason}\r\n\
         Content-Type: application/json; charset=utf-8\r\n\
         Content-Length: {}\r\n\
         Connection: close\r\n\r\n{}",
        body.len(),
        body
    );
    let _ = stream.write_all(resp.as_bytes());
    let _ = stream.flush();
}

fn handle_jsonrpc(req: Value, storage_dir: &Arc<Mutex<PathBuf>>, read_only: bool) -> Value {
    let id = req.get("id").cloned().unwrap_or(Value::Null);
    let method = req.get("method").and_then(|v| v.as_str()).unwrap_or("");
    let params = req.get("params").cloned().unwrap_or_else(|| json!({}));

    let dir = match storage_dir.lock() {
        Ok(g) => g.clone(),
        Err(_) => {
            return json!({
                "jsonrpc": "2.0",
                "id": id,
                "error": { "code": -32603, "message": "Storage lock error" }
            });
        }
    };

    match method {
        "initialize" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {
                "protocolVersion": "2024-11-05",
                "serverInfo": {
                    "name": "vinco",
                    "version": env!("CARGO_PKG_VERSION")
                },
                "capabilities": {
                    "tools": {},
                    "resources": {}
                }
            }
        }),
        "notifications/initialized" | "ping" => json!({
            "jsonrpc": "2.0",
            "id": id,
            "result": {}
        }),
        "tools/list" => {
            let mut tools = vec![
                json!({
                    "name": "list_notes",
                    "description": "Lista as notas do Vinco (título, pasta, data de atualização e prévia).",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "folder": { "type": "string", "description": "Filtrar por pasta (opcional)" },
                            "limit": { "type": "integer", "description": "Limite de notas (padrão 50)" }
                        }
                    }
                }),
                json!({
                    "name": "read_note",
                    "description": "Lê o conteúdo completo em Markdown de uma nota pelo ID.",
                    "inputSchema": {
                        "type": "object",
                        "required": ["id"],
                        "properties": {
                            "id": { "type": "string", "description": "ID da nota" }
                        }
                    }
                }),
                json!({
                    "name": "search_notes",
                    "description": "Busca notas no Vinco por texto no título ou conteúdo.",
                    "inputSchema": {
                        "type": "object",
                        "required": ["query"],
                        "properties": {
                            "query": { "type": "string", "description": "Termo de busca" }
                        }
                    }
                }),
                json!({
                    "name": "list_folders",
                    "description": "Lista todas as pastas existentes no Vinco.",
                    "inputSchema": { "type": "object", "properties": {} }
                }),
            ];
            if !read_only {
                tools.push(json!({
                    "name": "create_note",
                    "description": "Cria uma nova nota no Vinco.",
                    "inputSchema": {
                        "type": "object",
                        "required": ["title", "content"],
                        "properties": {
                            "title": { "type": "string" },
                            "content": { "type": "string" },
                            "folder": { "type": "string" }
                        }
                    }
                }));
                tools.push(json!({
                    "name": "update_note",
                    "description": "Atualiza o título ou conteúdo de uma nota existente.",
                    "inputSchema": {
                        "type": "object",
                        "required": ["id", "content"],
                        "properties": {
                            "id": { "type": "string" },
                            "title": { "type": "string" },
                            "content": { "type": "string" }
                        }
                    }
                }));
            }
            json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": { "tools": tools }
            })
        }
        "tools/call" => {
            let name = params.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let args = params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));
            match execute_mcp_tool(name, &args, &dir, read_only) {
                Ok(text) => json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": {
                        "content": [{ "type": "text", "text": text }]
                    }
                }),
                Err(err) => json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": {
                        "isError": true,
                        "content": [{ "type": "text", "text": err }]
                    }
                }),
            }
        }
        "resources/list" => {
            let storage = match NoteStorage::new(dir) {
                Ok(s) => s,
                Err(e) => {
                    return json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "error": { "code": -32603, "message": e }
                    });
                }
            };
            let notes = storage.list_meta().unwrap_or_default();
            let resources: Vec<Value> = notes
                .into_iter()
                .filter(|n| !n.trashed && !n.locked)
                .take(100)
                .map(|n| {
                    json!({
                        "uri": format!("folio://note/{}", n.id),
                        "name": n.title,
                        "mimeType": "text/markdown"
                    })
                })
                .collect();
            json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": { "resources": resources }
            })
        }
        "resources/read" => {
            let uri = params.get("uri").and_then(|v| v.as_str()).unwrap_or("");
            let note_id = uri.strip_prefix("folio://note/").unwrap_or(uri);
            let storage = match NoteStorage::new(dir) {
                Ok(s) => s,
                Err(e) => {
                    return json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "error": { "code": -32603, "message": e }
                    });
                }
            };
            match storage.get_note(note_id, None) {
                Ok(n) if !n.locked => json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": {
                        "contents": [{
                            "uri": uri,
                            "mimeType": "text/markdown",
                            "text": n.content
                        }]
                    }
                }),
                Ok(_) => json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "error": { "code": -32001, "message": "Nota protegida pelo cofre." }
                }),
                Err(e) => json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "error": { "code": -32002, "message": e }
                }),
            }
        }
        _ => json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": -32601, "message": format!("Method not found: {method}") }
        }),
    }
}

fn execute_mcp_tool(
    name: &str,
    args: &Value,
    dir: &PathBuf,
    read_only: bool,
) -> Result<String, String> {
    let storage = NoteStorage::new(dir.clone())?;
    match name {
        "list_notes" => {
            let folder_filter = args.get("folder").and_then(|v| v.as_str()).unwrap_or("");
            let limit = args.get("limit").and_then(|v| v.as_u64()).unwrap_or(50) as usize;
            let notes: Vec<Value> = storage
                .list_meta()?
                .into_iter()
                .filter(|n| !n.trashed && !n.locked)
                .filter(|n| folder_filter.is_empty() || n.folder == folder_filter)
                .take(limit)
                .map(|n| {
                    json!({
                        "id": n.id,
                        "title": n.title,
                        "folder": n.folder,
                        "updated_at": n.updated_at,
                        "excerpt": n.excerpt
                    })
                })
                .collect();
            serde_json::to_string_pretty(&notes).map_err(|e| e.to_string())
        }
        "read_note" => {
            let id = args
                .get("id")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "Parâmetro 'id' obrigatório.".to_string())?;
            let note = storage.get_note(id, None)?;
            if note.locked {
                return Err("Esta nota está protegida pelo cofre e não é exposta via MCP.".to_string());
            }
            Ok(format!("# {}\n\n{}", note.title, note.content))
        }
        "search_notes" => {
            let q = args
                .get("query")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_lowercase();
            if q.is_empty() {
                return Err("Informe 'query' para buscar.".to_string());
            }
            let mut results = Vec::new();
            for meta in storage.list_meta()? {
                if meta.trashed || meta.locked {
                    continue;
                }
                let title_hit = meta.title.to_lowercase().contains(&q);
                let body_hit = if title_hit {
                    true
                } else {
                    storage
                        .get_note(&meta.id, None)
                        .map(|n| n.content.to_lowercase().contains(&q))
                        .unwrap_or(false)
                };
                if title_hit || body_hit {
                    results.push(json!({
                        "id": meta.id,
                        "title": meta.title,
                        "folder": meta.folder,
                        "excerpt": meta.excerpt
                    }));
                }
                if results.len() >= 25 {
                    break;
                }
            }
            serde_json::to_string_pretty(&results).map_err(|e| e.to_string())
        }
        "list_folders" => {
            let folders = storage.list_folders()?;
            serde_json::to_string_pretty(&folders).map_err(|e| e.to_string())
        }
        "create_note" => {
            if read_only {
                return Err("Servidor MCP está em modo somente leitura.".to_string());
            }
            let title = args
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("Nova nota")
                .to_string();
            let content = args
                .get("content")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let folder = args
                .get("folder")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let created = storage.create_note(Some(title), Some(content), folder)?;
            Ok(json!({ "id": created.id, "title": created.title, "folder": created.folder }).to_string())
        }
        "update_note" => {
            if read_only {
                return Err("Servidor MCP está em modo somente leitura.".to_string());
            }
            let id = args
                .get("id")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "Parâmetro 'id' obrigatório.".to_string())?;
            let existing = storage.get_note(id, None)?;
            if existing.locked {
                return Err("Não é possível editar uma nota trancada via MCP.".to_string());
            }
            let title = args
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or(&existing.title);
            let content = args
                .get("content")
                .and_then(|v| v.as_str())
                .unwrap_or(&existing.content);
            let updated =
                storage.save_note(id, title.to_string(), content.to_string(), None)?;
            Ok(json!({ "id": updated.id, "title": updated.title, "updated_at": updated.updated_at }).to_string())
        }
        _ => Err(format!("Ferramenta MCP desconhecida: {name}")),
    }
}

pub fn default_base_url_for_provider(provider: &str) -> &'static str {
    match provider {
        "anthropic" => "https://api.anthropic.com/v1",
        "gemini" => "https://generativelanguage.googleapis.com/v1beta",
        "openrouter" => "https://openrouter.ai/api/v1",
        "groq" => "https://api.groq.com/openai/v1",
        "deepseek" => "https://api.deepseek.com/v1",
        "mistral" => "https://api.mistral.ai/v1",
        "xai" => "https://api.x.ai/v1",
        "together" => "https://api.together.xyz/v1",
        "perplexity" => "https://api.perplexity.ai",
        "ollama" => "http://127.0.0.1:11434/v1",
        "lmstudio" => "http://127.0.0.1:1234/v1",
        "jan" => "http://127.0.0.1:1337/v1",
        "llamacpp" => "http://127.0.0.1:8080/v1",
        _ => "https://api.openai.com/v1",
    }
}

fn is_local_provider(provider: &str) -> bool {
    matches!(provider, "ollama" | "lmstudio" | "jan" | "llamacpp" | "acp")
}

fn effective_base_url(provider: &str, base_url: &str) -> String {
    if base_url.trim().is_empty() {
        default_base_url_for_provider(provider).to_string()
    } else {
        base_url.trim().trim_end_matches('/').to_string()
    }
}

pub fn detect_local_ai_services() -> Value {
    use std::net::{SocketAddr, TcpStream};

    let probes: [(&str, &str, u16, &str); 4] = [
        ("ollama", "Ollama", 11434, "http://127.0.0.1:11434/v1"),
        ("lmstudio", "LM Studio", 1234, "http://127.0.0.1:1234/v1"),
        ("jan", "Jan", 1337, "http://127.0.0.1:1337/v1"),
        ("llamacpp", "llama.cpp / vLLM", 8080, "http://127.0.0.1:8080/v1"),
    ];

    let mut local_services = Vec::new();
    for (id, name, port, url) in probes {
        let addr: SocketAddr = ([127, 0, 0, 1], port).into();
        let running = TcpStream::connect_timeout(&addr, Duration::from_millis(140)).is_ok();
        local_services.push(json!({
            "id": id,
            "name": name,
            "port": port,
            "url": url,
            "running": running
        }));
    }

    let acp_candidates: [(&str, &str, &str); 6] = [
        ("claude-code-acp", "Claude Code (ACP)", ""),
        ("codex-acp", "Codex (ACP)", ""),
        ("gemini", "Gemini CLI (ACP)", "--experimental-acp"),
        ("opencode", "OpenCode (ACP)", "acp"),
        ("goose", "Goose (ACP)", "acp"),
        ("kiro-cli", "Kiro CLI (ACP)", "acp"),
    ];
    let mut acp_agents = Vec::new();
    for (bin, label, default_args) in acp_candidates {
        if find_in_path(bin) {
            acp_agents.push(json!({
                "command": bin,
                "args": default_args,
                "label": label
            }));
        }
    }

    json!({
        "local": local_services,
        "acp": acp_agents
    })
}

fn find_in_path(bin: &str) -> bool {
    let mut cmd = std::process::Command::new("where");
    cmd.arg(bin);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    cmd.output().map(|o| o.status.success()).unwrap_or(false)
}

fn split_args(raw: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    let mut quote_char = '"';
    for ch in raw.chars() {
        if in_quotes {
            if ch == quote_char {
                in_quotes = false;
            } else {
                cur.push(ch);
            }
        } else if ch == '"' || ch == '\'' {
            in_quotes = true;
            quote_char = ch;
        } else if ch.is_whitespace() {
            if !cur.is_empty() {
                out.push(std::mem::take(&mut cur));
            }
        } else {
            cur.push(ch);
        }
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

fn spawn_acp_process(command: &str, args: &str) -> Result<std::process::Child, String> {
    let cmd_str = command.trim();
    if cmd_str.is_empty() {
        return Err("Informe o comando do agente ACP (ex.: claude-code-acp, codex-acp, gemini).".to_string());
    }
    let parsed_args = split_args(args);
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let mut c = std::process::Command::new("cmd");
        c.arg("/C").arg(cmd_str);
        for a in &parsed_args {
            c.arg(a);
        }
        c.creation_flags(0x08000000); // CREATE_NO_WINDOW
        c
    };
    #[cfg(not(windows))]
    let mut cmd = {
        let mut c = std::process::Command::new(cmd_str);
        c.args(&parsed_args);
        c
    };
    cmd.stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| format!("Não foi possível iniciar agente ACP '{cmd_str}': {e}"))
}

fn kill_process_tree(child: &mut std::process::Child) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let pid = child.id().to_string();
        let mut tk = std::process::Command::new("taskkill");
        tk.args(["/F", "/T", "/PID", &pid])
            .creation_flags(0x08000000)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
        let _ = tk.status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

fn extract_acp_models_from_session(result: &Value, out: &mut Vec<String>) {
    // 1. ACP spec configOptions (used by OpenCode, Gemini CLI, etc.)
    if let Some(cfg_opts) = result.get("configOptions").and_then(|c| c.as_array()) {
        for opt in cfg_opts {
            let is_model = opt.get("category").and_then(|s| s.as_str()) == Some("model")
                || opt.get("id").and_then(|s| s.as_str()) == Some("model");
            if is_model {
                if let Some(options) = opt.get("options").and_then(|o| o.as_array()) {
                    for item in options {
                        if let Some(val) = item
                            .get("value")
                            .or_else(|| item.get("id"))
                            .and_then(|s| s.as_str())
                        {
                            if !val.trim().is_empty() {
                                out.push(val.trim().to_string());
                            }
                        }
                    }
                }
            }
        }
    }
    // 2. Legacy / alternate ACP result.models.availableModels
    if let Some(models_arr) = result
        .get("models")
        .and_then(|m| m.get("availableModels"))
        .or_else(|| result.get("availableModels"))
        .and_then(|a| a.as_array())
    {
        for m in models_arr {
            if let Some(mid) = m
                .as_str()
                .or_else(|| m.get("modelId").and_then(|s| s.as_str()))
                .or_else(|| m.get("id").and_then(|s| s.as_str()))
            {
                if !mid.trim().is_empty() {
                    out.push(mid.trim().to_string());
                }
            }
        }
    }
}

fn acp_initialize_and_discover(command: &str, args: &str) -> Result<(String, Vec<String>), String> {
    use std::io::{BufRead, BufReader};

    let mut child = spawn_acp_process(command, args)?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Falha ao abrir stdin do agente ACP.".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Falha ao abrir stdout do agente ACP.".to_string())?;

    let init_req = json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": 1,
            "clientCapabilities": {},
            "clientInfo": { "name": "vinco", "version": env!("CARGO_PKG_VERSION") }
        }
    });
    let _ = writeln!(stdin, "{}", init_req);
    let _ = stdin.flush();

    let (tx, rx) = std::sync::mpsc::channel::<String>();
    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
        }
    });

    let mut agent_name = command.trim().to_string();
    let mut discovered_models: Vec<String> = Vec::new();
    let mut session_error: Option<String> = None;
    let deadline = std::time::Instant::now() + Duration::from_secs(12);
    let mut initialized = false;

    while std::time::Instant::now() < deadline {
        let rem = deadline.saturating_duration_since(std::time::Instant::now());
        match rx.recv_timeout(rem.min(Duration::from_millis(400))) {
            Ok(line) => {
                if let Ok(v) = serde_json::from_str::<Value>(&line) {
                    if v.get("id") == Some(&json!(1)) {
                        if let Some(err) = v.get("error") {
                            kill_process_tree(&mut child);
                            return Err(format!(
                                "Erro ACP initialize: {}",
                                err.get("message").and_then(|m| m.as_str()).unwrap_or("desconhecido")
                            ));
                        }
                        if let Some(name) = v
                            .get("result")
                            .and_then(|r| r.get("agentInfo"))
                            .and_then(|a| a.get("name"))
                            .and_then(|n| n.as_str())
                        {
                            agent_name = name.to_string();
                        }
                        initialized = true;
                        let cwd = std::env::current_dir()
                            .map(|p| p.to_string_lossy().into_owned())
                            .unwrap_or_else(|_| ".".to_string());
                        let sess_req = json!({
                            "jsonrpc": "2.0",
                            "id": 2,
                            "method": "session/new",
                            "params": { "cwd": cwd, "mcpServers": [] }
                        });
                        let _ = writeln!(stdin, "{}", sess_req);
                        let _ = stdin.flush();
                    } else if v.get("id") == Some(&json!(2)) {
                        if let Some(err) = v.get("error") {
                            session_error = Some(
                                err.get("message")
                                    .and_then(|m| m.as_str())
                                    .unwrap_or("Erro ao criar sessão ACP.")
                                    .to_string(),
                            );
                        } else if let Some(res) = v.get("result") {
                            extract_acp_models_from_session(res, &mut discovered_models);
                        }
                        break;
                    }
                }
            }
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
        }
    }

    drop(stdin);
    kill_process_tree(&mut child);
    if !initialized {
        return Err("Tempo esgotado aguardando handshake ACP (initialize). Verifique se o binário suporta ACP.".to_string());
    }
    if let Some(err_msg) = session_error {
        if discovered_models.is_empty() {
            return Err(format!("{agent_name}: {err_msg}"));
        }
    }
    discovered_models.sort();
    discovered_models.dedup();
    Ok((agent_name, discovered_models))
}

fn run_acp_prompt(
    command: &str,
    args: &str,
    model: &str,
    system: &str,
    prompt: &str,
) -> Result<String, String> {
    use std::io::{BufRead, BufReader};

    let mut child = spawn_acp_process(command, args)?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Falha ao abrir stdin do agente ACP.".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Falha ao abrir stdout do agente ACP.".to_string())?;

    let init_req = json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": 1,
            "clientCapabilities": {},
            "clientInfo": { "name": "vinco", "version": env!("CARGO_PKG_VERSION") }
        }
    });
    let _ = writeln!(stdin, "{}", init_req);
    let _ = stdin.flush();

    let (tx, rx) = std::sync::mpsc::channel::<String>();
    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line in reader.lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
        }
    });

    let mut session_id: Option<String> = None;
    let mut chunks = String::new();
    let mut done = false;
    let deadline = std::time::Instant::now() + Duration::from_secs(60);

    while std::time::Instant::now() < deadline && !done {
        let rem = deadline.saturating_duration_since(std::time::Instant::now());
        match rx.recv_timeout(rem.min(Duration::from_millis(500))) {
            Ok(line) => {
                if let Ok(v) = serde_json::from_str::<Value>(&line) {
                    if v.get("id") == Some(&json!(1)) {
                        let cwd = std::env::current_dir()
                            .map(|p| p.to_string_lossy().into_owned())
                            .unwrap_or_else(|_| ".".to_string());
                        let sess_req = json!({
                            "jsonrpc": "2.0",
                            "id": 2,
                            "method": "session/new",
                            "params": { "cwd": cwd, "mcpServers": [] }
                        });
                        let _ = writeln!(stdin, "{}", sess_req);
                        let _ = stdin.flush();
                    } else if v.get("id") == Some(&json!(2)) {
                        let sid = v
                            .get("result")
                            .and_then(|r| r.get("sessionId"))
                            .and_then(|s| s.as_str())
                            .unwrap_or("")
                            .to_string();
                        if sid.is_empty() {
                            let _ = child.kill();
                            return Err("Agente ACP não retornou sessionId.".to_string());
                        }
                        if !model.trim().is_empty() {
                            let set_cfg = json!({
                                "jsonrpc": "2.0",
                                "id": 3,
                                "method": "session/set_config_option",
                                "params": { "sessionId": sid, "configId": "model", "value": model.trim() }
                            });
                            let _ = writeln!(stdin, "{}", set_cfg);
                            let set_mdl = json!({
                                "jsonrpc": "2.0",
                                "id": 31,
                                "method": "session/set_model",
                                "params": { "sessionId": sid, "modelId": model.trim() }
                            });
                            let _ = writeln!(stdin, "{}", set_mdl);
                        }
                        let full_text = if system.trim().is_empty() {
                            prompt.to_string()
                        } else {
                            format!("{system}\n\n{prompt}")
                        };
                        let prompt_req = json!({
                            "jsonrpc": "2.0",
                            "id": 4,
                            "method": "session/prompt",
                            "params": {
                                "sessionId": sid,
                                "prompt": [{ "type": "text", "text": full_text }]
                            }
                        });
                        session_id = Some(sid);
                        let _ = writeln!(stdin, "{}", prompt_req);
                        let _ = stdin.flush();
                    } else if v.get("id") == Some(&json!(4)) {
                        if let Some(err) = v.get("error") {
                            let _ = child.kill();
                            return Err(format!(
                                "Erro ACP prompt: {}",
                                err.get("message").and_then(|m| m.as_str()).unwrap_or("desconhecido")
                            ));
                        }
                        done = true;
                    } else if v.get("method").and_then(|m| m.as_str()) == Some("session/update") {
                        let upd = v.get("params").and_then(|p| p.get("update"));
                        if let Some(u) = upd {
                            let kind = u.get("sessionUpdate").and_then(|k| k.as_str()).unwrap_or("");
                            if kind == "agent_message_chunk" {
                                if let Some(t) = u
                                    .get("content")
                                    .and_then(|c| c.get("text"))
                                    .and_then(|s| s.as_str())
                                {
                                    chunks.push_str(t);
                                }
                            }
                        }
                    }
                }
            }
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
        }
    }

    drop(stdin);
    kill_process_tree(&mut child);
    if session_id.is_none() {
        return Err("Não foi possível iniciar sessão com o agente ACP.".to_string());
    }
    Ok(chunks.trim().to_string())
}

pub fn list_ai_models(
    provider: &str,
    api_key: &str,
    base_url: &str,
    acp_cmd: &str,
    acp_args: &str,
) -> Result<Vec<String>, String> {
    if provider == "acp" {
        let (_agent, models) = acp_initialize_and_discover(acp_cmd, acp_args)?;
        return Ok(models);
    }

    let base = effective_base_url(provider, base_url);
    let key = api_key.trim();

    if !is_local_provider(provider) && provider != "custom" && key.is_empty() {
        return Err("Informe a chave de API (API Key) para buscar os modelos disponíveis.".to_string());
    }

    let mut models: Vec<String> = Vec::new();

    match provider {
        "ollama" => {
            // Try Ollama native /api/tags first
            let root = base.trim_end_matches("/v1").trim_end_matches('/');
            let tags_url = format!("{root}/api/tags");
            if let Ok((status, body)) = http_request("GET", &tags_url, &[], None) {
                if status < 400 {
                    if let Ok(v) = serde_json::from_str::<Value>(&body) {
                        if let Some(arr) = v.get("models").and_then(|m| m.as_array()) {
                            for item in arr {
                                if let Some(name) = item.get("name").and_then(|s| s.as_str()) {
                                    models.push(name.to_string());
                                }
                            }
                        }
                    }
                }
            }
            if models.is_empty() {
                let url = format!("{base}/models");
                let (status, body) = http_request("GET", &url, &[], None)?;
                if status >= 400 {
                    return Err(format!("Ollama não respondeu ({status}): {}", extract_err_msg(&body)));
                }
                extract_openai_models(&body, &mut models);
            }
        }
        "gemini" => {
            let url = format!("{base}/models?key={key}");
            let (status, body) = http_request("GET", &url, &[], None)?;
            if status >= 400 {
                return Err(format!("Erro Gemini ({status}): {}", extract_err_msg(&body)));
            }
            if let Ok(v) = serde_json::from_str::<Value>(&body) {
                if let Some(arr) = v.get("models").and_then(|m| m.as_array()) {
                    for item in arr {
                        let supports_gen = item
                            .get("supportedGenerationMethods")
                            .and_then(|m| m.as_array())
                            .map(|methods| methods.iter().any(|x| x.as_str() == Some("generateContent")))
                            .unwrap_or(true);
                        if supports_gen {
                            if let Some(name) = item.get("name").and_then(|s| s.as_str()) {
                                models.push(name.strip_prefix("models/").unwrap_or(name).to_string());
                            }
                        }
                    }
                }
            }
        }
        "anthropic" => {
            let url = format!("{base}/models");
            let headers = [
                ("x-api-key", key),
                ("anthropic-version", "2023-06-01"),
            ];
            let (status, body) = http_request("GET", &url, &headers, None)?;
            if status >= 400 {
                return Err(format!("Erro Anthropic ({status}): {}", extract_err_msg(&body)));
            }
            extract_openai_models(&body, &mut models);
        }
        _ => {
            // OpenAI, OpenRouter, Groq, DeepSeek, Mistral, xAI, Together, Perplexity, LM Studio, Jan, llama.cpp, Custom
            let url = format!("{base}/models");
            let auth_val = format!("Bearer {key}");
            let mut headers_vec: Vec<(&str, &str)> = Vec::new();
            if !key.is_empty() {
                headers_vec.push(("Authorization", &auth_val));
            }
            let (status, body) = http_request("GET", &url, &headers_vec, None)?;
            if status >= 400 {
                return Err(format!("Erro ao listar modelos ({status}): {}", extract_err_msg(&body)));
            }
            extract_openai_models(&body, &mut models);
        }
    }

    models.sort();
    models.dedup();
    Ok(models)
}

fn extract_openai_models(body: &str, out: &mut Vec<String>) {
    if let Ok(v) = serde_json::from_str::<Value>(body) {
        let arr = v
            .get("data")
            .and_then(|d| d.as_array())
            .or_else(|| v.get("models").and_then(|m| m.as_array()))
            .or_else(|| v.as_array());
        if let Some(items) = arr {
            for item in items {
                if let Some(id) = item
                    .get("id")
                    .or_else(|| item.get("name"))
                    .and_then(|s| s.as_str())
                {
                    if !id.trim().is_empty() {
                        out.push(id.trim().to_string());
                    }
                }
            }
        }
    }
}

pub fn test_ai_connection(
    provider: &str,
    api_key: &str,
    base_url: &str,
    model: &str,
    acp_cmd: &str,
    acp_args: &str,
) -> Result<Value, String> {
    if provider == "acp" {
        let (agent_name, models) = acp_initialize_and_discover(acp_cmd, acp_args)?;
        return Ok(json!({
            "ok": true,
            "provider": "acp",
            "model": agent_name,
            "models": models
        }));
    }
    let mdl = if model.trim().is_empty() {
        let found = list_ai_models(provider, api_key, base_url, acp_cmd, acp_args)?;
        found.into_iter().next().ok_or_else(|| {
            "Nenhum modelo encontrado nesse provedor. Busque ou informe o nome do modelo.".to_string()
        })?
    } else {
        model.trim().to_string()
    };
    let reply = run_ai_prompt(
        provider,
        api_key,
        base_url,
        &mdl,
        acp_cmd,
        acp_args,
        "Responda apenas com OK.",
        "Teste de conexão.",
    )?;
    Ok(json!({
        "ok": true,
        "provider": provider,
        "model": mdl,
        "reply": reply.chars().take(120).collect::<String>()
    }))
}

pub fn run_ai_prompt(
    provider: &str,
    api_key: &str,
    base_url: &str,
    model: &str,
    acp_cmd: &str,
    acp_args: &str,
    system: &str,
    prompt: &str,
) -> Result<String, String> {
    if provider == "acp" {
        return run_acp_prompt(acp_cmd, acp_args, model, system, prompt);
    }

    let base = effective_base_url(provider, base_url);
    let key = api_key.trim();
    let mdl = model.trim();

    if !is_local_provider(provider) && provider != "custom" && key.is_empty() {
        return Err("Informe a chave de API (API Key) antes de conectar.".to_string());
    }
    if mdl.is_empty() {
        return Err("Selecione ou busque um modelo antes de executar a IA.".to_string());
    }

    match provider {
        "anthropic" => {
            let url = format!("{base}/messages");
            let payload = json!({
                "model": mdl,
                "max_tokens": 1024,
                "system": system,
                "messages": [{ "role": "user", "content": prompt }]
            })
            .to_string();
            let headers = [
                ("Content-Type", "application/json"),
                ("x-api-key", key),
                ("anthropic-version", "2023-06-01"),
            ];
            let (status, body) = http_request("POST", &url, &headers, Some(payload.as_bytes()))?;
            if status >= 400 {
                return Err(format!("Erro Anthropic ({status}): {}", extract_err_msg(&body)));
            }
            let parsed: Value = serde_json::from_str(&body)
                .map_err(|_| "Resposta inválida da Anthropic.".to_string())?;
            let text = parsed
                .get("content")
                .and_then(|c| c.as_array())
                .and_then(|arr| arr.first())
                .and_then(|item| item.get("text"))
                .and_then(|t| t.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            Ok(text)
        }
        "gemini" => {
            let url = format!("{base}/models/{mdl}:generateContent?key={key}");
            let payload = json!({
                "system_instruction": { "parts": [{ "text": system }] },
                "contents": [{ "role": "user", "parts": [{ "text": prompt }] }]
            })
            .to_string();
            let headers = [("Content-Type", "application/json")];
            let (status, body) = http_request("POST", &url, &headers, Some(payload.as_bytes()))?;
            if status >= 400 {
                return Err(format!("Erro Gemini ({status}): {}", extract_err_msg(&body)));
            }
            let parsed: Value = serde_json::from_str(&body)
                .map_err(|_| "Resposta inválida do Gemini.".to_string())?;
            let text = parsed
                .get("candidates")
                .and_then(|c| c.as_array())
                .and_then(|arr| arr.first())
                .and_then(|item| item.get("content"))
                .and_then(|c| c.get("parts"))
                .and_then(|p| p.as_array())
                .and_then(|arr| arr.first())
                .and_then(|part| part.get("text"))
                .and_then(|t| t.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            Ok(text)
        }
        _ => {
            // OpenAI / OpenRouter / Groq / DeepSeek / Mistral / xAI / Together / Perplexity / Ollama / LM Studio / Jan / llama.cpp / Custom
            let url = if base.ends_with("/chat/completions") {
                base
            } else {
                format!("{base}/chat/completions")
            };
            let payload = json!({
                "model": mdl,
                "messages": [
                    { "role": "system", "content": system },
                    { "role": "user", "content": prompt }
                ]
            })
            .to_string();
            let auth_val = format!("Bearer {key}");
            let mut headers_vec: Vec<(&str, &str)> = vec![("Content-Type", "application/json")];
            if !key.is_empty() {
                headers_vec.push(("Authorization", &auth_val));
            }
            let (status, body) =
                http_request("POST", &url, &headers_vec, Some(payload.as_bytes()))?;
            if status >= 400 {
                return Err(format!("Erro IA ({status}): {}", extract_err_msg(&body)));
            }
            let parsed: Value = serde_json::from_str(&body)
                .map_err(|_| "Resposta inválida do provedor de IA.".to_string())?;
            let text = parsed
                .get("choices")
                .and_then(|c| c.as_array())
                .and_then(|arr| arr.first())
                .and_then(|item| item.get("message"))
                .and_then(|m| m.get("content"))
                .and_then(|t| t.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            Ok(text)
        }
    }
}

pub fn test_mcp_server(url: &str, api_key: &str) -> Result<Value, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("Informe a URL do servidor MCP.".to_string());
    }
    let payload = json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": { "name": "vinco", "version": env!("CARGO_PKG_VERSION") }
        }
    })
    .to_string();
    let auth_val = format!("Bearer {}", api_key.trim());
    let mut headers: Vec<(&str, &str)> = vec![("Content-Type", "application/json")];
    if !api_key.trim().is_empty() {
        headers.push(("Authorization", &auth_val));
    }
    let (status, body) = http_request("POST", trimmed, &headers, Some(payload.as_bytes()))?;
    if status >= 400 {
        return Err(format!("Servidor MCP retornou HTTP {status}: {}", extract_err_msg(&body)));
    }
    let parsed: Value = serde_json::from_str(&body).unwrap_or_else(|_| json!({ "raw": body }));
    Ok(json!({
        "ok": true,
        "status": status,
        "serverInfo": parsed.get("result").and_then(|r| r.get("serverInfo")).cloned().unwrap_or(Value::Null)
    }))
}

fn extract_err_msg(body: &str) -> String {
    if let Ok(v) = serde_json::from_str::<Value>(body) {
        if let Some(m) = v
            .get("error")
            .and_then(|e| e.get("message"))
            .and_then(|m| m.as_str())
        {
            return m.chars().take(180).collect();
        }
        if let Some(m) = v.get("message").and_then(|m| m.as_str()) {
            return m.chars().take(180).collect();
        }
    }
    body.trim().chars().take(180).collect()
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_local_origins_may_call_the_server() {
        assert!(super::is_local_origin("http://localhost:5173"));
        assert!(super::is_local_origin("http://127.0.0.1"));
        assert!(!super::is_local_origin("https://example.com"));
        assert!(!super::is_local_origin("http://localhost.example.com"));
        assert!(!super::is_local_origin("null"));
    }
}
