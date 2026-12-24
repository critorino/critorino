use std::path::PathBuf;

use bytes::Bytes;

#[cfg(feature = "embedded")]
include!(concat!(env!("OUT_DIR"), "/pages.rs"));
#[cfg(not(feature = "embedded"))]
static PAGES: &[(&str, &[u8])] = &[];

pub const HAS_PAGES: bool = cfg!(feature = "embedded");

/// The built pages: a folder on disk, or the copy carried inside the program.
#[derive(Debug)]
pub enum Files {
    Folder(PathBuf),
    Inside,
}

impl Files {
    pub fn read(&self, name: &str) -> Option<Bytes> {
        match self {
            Self::Folder(folder) => std::fs::read(folder.join(name)).ok().map(Bytes::from),
            Self::Inside => PAGES.iter().find(|(known, _)| *known == name).map(|(_, bytes)| Bytes::from_static(bytes)),
        }
    }

    pub fn has_pages(&self) -> bool {
        match self {
            Self::Folder(folder) => folder.join("index.html").exists() || folder.join("pay.html").exists(),
            Self::Inside => !PAGES.is_empty(),
        }
    }
}
