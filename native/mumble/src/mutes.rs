//! Local mutes: whose voice the bridge does not play. Nothing is sent to the
//! server, so other Mumble users still hear a muted person.

use anyhow::{Context, Result};
use mumble_client_protocol::User;
use std::{
    collections::{BTreeMap, HashSet},
    path::{Path, PathBuf},
};

pub struct Mutes {
    path: PathBuf,
    // Certificate hash -> last known name. The name only makes the file readable.
    certificates: BTreeMap<String, String>,
    // Users without a certificate have no lasting identity.
    sessions: HashSet<u32>,
}

impl Mutes {
    pub fn load(path: PathBuf) -> Result<Self> {
        let certificates = match std::fs::read(&path) {
            Ok(data) => serde_json::from_slice(&data)
                .context("Muted user list is invalid; fix or remove muted-users.json")?,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => BTreeMap::new(),
            Err(error) => return Err(error).context("Cannot read the muted user list"),
        };
        Ok(Self {
            path,
            certificates,
            sessions: HashSet::new(),
        })
    }

    pub fn contains(&self, user: &User) -> bool {
        match &user.cert_hash {
            Some(hash) => self.certificates.contains_key(hash),
            None => self.sessions.contains(&user.session),
        }
    }

    /// Applies immediately. Returns the data to save if the lasting list changed.
    pub fn set(&mut self, user: &User, muted: bool) -> Option<Save> {
        let Some(hash) = &user.cert_hash else {
            if muted {
                self.sessions.insert(user.session);
            } else {
                self.sessions.remove(&user.session);
            }
            return None;
        };
        if muted {
            self.certificates.insert(hash.clone(), user.name.clone());
        } else {
            self.certificates.remove(hash)?;
        }
        Some(Save {
            path: self.path.clone(),
            certificates: self.certificates.clone(),
        })
    }

    /// The server may give a departed user's session ID to someone else.
    pub fn forget_session(&mut self, session: u32) {
        self.sessions.remove(&session);
    }

    pub fn forget_sessions(&mut self) {
        self.sessions.clear();
    }
}

pub struct Save {
    path: PathBuf,
    certificates: BTreeMap<String, String>,
}

impl Save {
    pub fn write(&self) -> Result<()> {
        crate::identity::write_private(&self.path, &serde_json::to_vec_pretty(&self.certificates)?)
    }
}

pub fn path(directory: &Path) -> PathBuf {
    directory.join("muted-users.json")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user(session: u32, hash: Option<&str>) -> User {
        User {
            session,
            name: format!("User {session}"),
            cert_hash: hash.map(Into::into),
            ..User::default()
        }
    }

    #[test]
    fn certificate_mutes_persist_and_session_mutes_do_not() {
        let directory = std::env::temp_dir().join(format!("mumble-mutes-{}", std::process::id()));
        let file = path(&directory);
        let mut mutes = Mutes::load(file.clone()).unwrap();
        mutes
            .set(&user(1, Some("abc")), true)
            .unwrap()
            .write()
            .unwrap();
        assert!(mutes.set(&user(2, None), true).is_none());
        assert!(mutes.contains(&user(9, Some("abc"))));
        assert!(mutes.contains(&user(2, None)));
        // A certificate user who receives a muted guest's old ID is not muted.
        assert!(!mutes.contains(&user(2, Some("def"))));
        mutes.forget_session(2);
        assert!(!mutes.contains(&user(2, None)));

        let mut mutes = Mutes::load(file.clone()).unwrap();
        assert!(mutes.contains(&user(5, Some("abc"))));
        mutes
            .set(&user(5, Some("abc")), false)
            .unwrap()
            .write()
            .unwrap();
        assert!(mutes.set(&user(5, Some("abc")), false).is_none());
        assert!(
            !Mutes::load(file.clone())
                .unwrap()
                .contains(&user(5, Some("abc")))
        );

        std::fs::write(&file, "broken").unwrap();
        assert!(Mutes::load(file).is_err(), "never overwrite a damaged list");
        std::fs::remove_dir_all(directory).unwrap();
    }
}
