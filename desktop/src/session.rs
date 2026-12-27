//! Keeps the sign-in session on disk, encrypted with a key from the system keychain.
//!
//! The session itself does not go in the keychain because Windows limits an
//! entry to 2,560 bytes, and a session can be larger.

use std::{
    fs, io,
    path::{Path, PathBuf},
};

use base64::{Engine, engine::general_purpose::STANDARD};
use chacha20poly1305::{
    Key, KeyInit, XChaCha20Poly1305, XNonce,
    aead::{Aead, AeadCore, OsRng},
};

const NONCE_LEN: usize = 24;

pub trait KeyStore: Send + Sync {
    fn read(&self) -> Result<Option<Vec<u8>>, String>;
    fn write(&self, key: &[u8]) -> Result<(), String>;
}

pub struct Keychain {
    pub service: String,
}

impl Keychain {
    fn entry(&self) -> Result<keyring::Entry, String> {
        keyring::Entry::new(&self.service, "session-key").map_err(|e| e.to_string())
    }
}

impl KeyStore for Keychain {
    fn read(&self) -> Result<Option<Vec<u8>>, String> {
        match self.entry()?.get_password() {
            Ok(text) => Ok(STANDARD.decode(text).ok()),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    fn write(&self, key: &[u8]) -> Result<(), String> {
        self.entry()?.set_password(&STANDARD.encode(key)).map_err(|e| e.to_string())
    }
}

pub struct SessionFile<K> {
    path: PathBuf,
    keys: K,
}

impl<K: KeyStore> SessionFile<K> {
    pub fn new(dir: &Path, keys: K) -> Self {
        Self { path: dir.join("session"), keys }
    }

    /// `Ok(None)` when there is no session, or one that can no longer be decrypted.
    /// Either way the user simply signs in again.
    pub fn get(&self) -> Result<Option<String>, String> {
        let bytes = match fs::read(&self.path) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e.to_string()),
        };
        let Some(cipher) = self.keys.read()?.and_then(|key| cipher(&key)) else {
            return Ok(None);
        };
        let Some((nonce, sealed)) = bytes.split_at_checked(NONCE_LEN) else {
            return Ok(None);
        };
        Ok(cipher
            .decrypt(XNonce::from_slice(nonce), sealed)
            .ok()
            .and_then(|plain| String::from_utf8(plain).ok()))
    }

    pub fn set(&self, session: &str) -> Result<(), String> {
        let cipher = match self.keys.read()?.and_then(|key| cipher(&key)) {
            Some(cipher) => cipher,
            None => {
                let key = XChaCha20Poly1305::generate_key(&mut OsRng);
                self.keys.write(&key)?;
                XChaCha20Poly1305::new(&key)
            }
        };
        let nonce = XChaCha20Poly1305::generate_nonce(&mut OsRng);
        let sealed = cipher.encrypt(&nonce, session.as_bytes()).map_err(|e| e.to_string())?;

        // Write beside the old file, then swap, so a crash never leaves half a session.
        let dir = self.path.parent().ok_or("no folder for the session")?;
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let temporary = self.path.with_extension("new");
        fs::write(&temporary, [nonce.as_slice(), &sealed].concat()).map_err(|e| e.to_string())?;
        fs::rename(&temporary, &self.path).map_err(|e| e.to_string())
    }

    pub fn remove(&self) -> Result<(), String> {
        match fs::remove_file(&self.path) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        }
    }
}

fn cipher(key: &[u8]) -> Option<XChaCha20Poly1305> {
    (key.len() == 32).then(|| XChaCha20Poly1305::new(Key::from_slice(key)))
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;

    #[derive(Default)]
    struct Memory(Mutex<Option<Vec<u8>>>);

    impl KeyStore for Memory {
        fn read(&self) -> Result<Option<Vec<u8>>, String> {
            Ok(self.0.lock().unwrap().clone())
        }
        fn write(&self, key: &[u8]) -> Result<(), String> {
            *self.0.lock().unwrap() = Some(key.to_vec());
            Ok(())
        }
    }

    struct Broken;

    impl KeyStore for Broken {
        fn read(&self) -> Result<Option<Vec<u8>>, String> {
            Err("no keychain".into())
        }
        fn write(&self, _: &[u8]) -> Result<(), String> {
            Err("no keychain".into())
        }
    }

    #[test]
    fn round_trips_a_large_session_and_removes_it() {
        let dir = tempfile::tempdir().unwrap();
        let file = SessionFile::new(&dir.path().join("new-folder"), Memory::default());
        assert_eq!(file.get().unwrap(), None);
        let session = "é".repeat(5_000);
        file.set("first").unwrap();
        file.set(&session).unwrap();
        assert_eq!(file.get().unwrap(), Some(session));
        file.remove().unwrap();
        file.remove().unwrap();
        assert_eq!(file.get().unwrap(), None);
    }

    #[test]
    fn never_writes_the_session_in_the_clear() {
        let dir = tempfile::tempdir().unwrap();
        SessionFile::new(dir.path(), Memory::default()).set("refresh-token").unwrap();
        let bytes = fs::read(dir.path().join("session")).unwrap();
        assert!(!bytes.windows(7).any(|part| part == b"refresh"));

        assert!(SessionFile::new(&dir.path().join("b"), Broken).set("refresh-token").is_err());
        assert!(!dir.path().join("b").exists());
    }

    #[test]
    fn treats_a_damaged_file_or_a_lost_key_as_signed_out() {
        let dir = tempfile::tempdir().unwrap();
        let file = SessionFile::new(dir.path(), Memory::default());
        file.set("session").unwrap();
        assert_eq!(SessionFile::new(dir.path(), Memory::default()).get().unwrap(), None);

        let path = dir.path().join("session");
        let mut bytes = fs::read(&path).unwrap();
        *bytes.last_mut().unwrap() ^= 1;
        fs::write(&path, bytes).unwrap();
        assert_eq!(file.get().unwrap(), None);
        fs::write(&path, b"short").unwrap();
        assert_eq!(file.get().unwrap(), None);
    }
}
