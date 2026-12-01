use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use pbkdf2::pbkdf2_hmac;
use rand::RngCore;
use sha2::Sha256;

const PBKDF2_ITERATIONS: u32 = 210_000;
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 12;
const KEY_LEN: usize = 32;
const VERIFIER_MAGIC: &str = "folio-vault-v1";

fn derive_key(password: &str, salt: &[u8]) -> [u8; KEY_LEN] {
    let mut key = [0u8; KEY_LEN];
    pbkdf2_hmac::<Sha256>(password.as_bytes(), salt, PBKDF2_ITERATIONS, &mut key);
    key
}

/// Encrypts UTF-8 plaintext with AES-256-GCM using a key derived via PBKDF2-HMAC-SHA256.
/// Format: `v1:<b64_salt>:<b64_nonce>:<b64_ciphertext>`
pub fn encrypt_text(password: &str, plaintext: &str) -> Result<String, String> {
    if password.is_empty() {
        return Err("A senha do cofre não pode estar vazia.".to_string());
    }
    let mut salt = [0u8; SALT_LEN];
    let mut nonce_bytes = [0u8; NONCE_LEN];
    rand::thread_rng().fill_bytes(&mut salt);
    rand::thread_rng().fill_bytes(&mut nonce_bytes);

    let key = derive_key(password, &salt);
    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|_| "Falha ao inicializar cifra AES-256-GCM.".to_string())?;
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, plaintext.as_bytes())
        .map_err(|_| "Falha ao criptografar o conteúdo da nota.".to_string())?;

    Ok(format!(
        "v1:{}:{}:{}",
        B64.encode(salt),
        B64.encode(nonce_bytes),
        B64.encode(ciphertext)
    ))
}

/// Decrypts text produced by `encrypt_text`.
pub fn decrypt_text(password: &str, payload: &str) -> Result<String, String> {
    let parts: Vec<&str> = payload.trim().split(':').collect();
    if parts.len() != 4 || parts[0] != "v1" {
        return Err("Formato de nota criptografada inválido ou corrompido.".to_string());
    }

    let salt = B64
        .decode(parts[1])
        .map_err(|_| "Salt inválido na nota criptografada.".to_string())?;
    let nonce_bytes = B64
        .decode(parts[2])
        .map_err(|_| "Nonce inválido na nota criptografada.".to_string())?;
    let ciphertext = B64
        .decode(parts[3])
        .map_err(|_| "Bloco criptografado inválido.".to_string())?;

    if salt.len() != SALT_LEN || nonce_bytes.len() != NONCE_LEN {
        return Err("Parâmetros criptográficos inválidos.".to_string());
    }

    let key = derive_key(password, &salt);
    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|_| "Falha ao inicializar cifra AES-256-GCM.".to_string())?;
    let nonce = Nonce::from_slice(&nonce_bytes);

    let plaintext = cipher
        .decrypt(nonce, ciphertext.as_ref())
        .map_err(|_| "Senha incorreta. Tente novamente.".to_string())?;

    String::from_utf8(plaintext)
        .map_err(|_| "Conteúdo descriptografado não é UTF-8 válido.".to_string())
}

/// Creates a verifiable AEAD token so the vault password is never stored in plaintext.
pub fn create_verifier(password: &str) -> Result<String, String> {
    if password.len() < 4 {
        return Err("Use pelo menos 4 caracteres na senha do cofre.".to_string());
    }
    encrypt_text(password, VERIFIER_MAGIC)
}

/// Verifies a candidate password against the stored verifier token.
pub fn verify_password(password: &str, verifier: &str) -> bool {
    decrypt_text(password, verifier)
        .map(|plain| plain == VERIFIER_MAGIC)
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_encryption_and_wrong_password() {
        let secret = "Nota confidencial com acentuação: ação, coração, café.";
        let encrypted = encrypt_text("minha-senha-segura", secret).expect("encrypt");
        assert!(encrypted.starts_with("v1:"));
        assert!(!encrypted.contains("confidencial"));

        let decrypted = decrypt_text("minha-senha-segura", &encrypted).expect("decrypt");
        assert_eq!(decrypted, secret);
        assert!(decrypt_text("senha-errada", &encrypted).is_err());
    }

    #[test]
    fn verifier_roundtrip() {
        assert!(create_verifier("123").is_err());
        let v = create_verifier("1234").expect("verifier");
        assert!(verify_password("1234", &v));
        assert!(!verify_password("9999", &v));
    }
}

