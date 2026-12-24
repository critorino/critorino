use std::fmt::Write;
use std::path::{Path, PathBuf};
use std::{env, fs};

fn walk(folder: &Path, root: &Path, found: &mut Vec<(String, PathBuf)>) {
    let mut entries: Vec<PathBuf> = fs::read_dir(folder).expect("readable folder").map(|entry| entry.expect("readable entry").path()).collect();
    entries.sort();
    for path in entries {
        if path.is_dir() {
            walk(&path, root, found);
        } else {
            let name = path.strip_prefix(root).expect("inside the folder").to_string_lossy().replace('\\', "/");
            found.push((name, path));
        }
    }
}

fn embed_pages() {
    let dist = Path::new(env!("CARGO_MANIFEST_DIR")).join("../web/dist").canonicalize().expect("apps/web/dist is missing: run npm run build:web first");
    println!("cargo:rerun-if-changed={}", dist.display());
    let mut found = Vec::new();
    walk(&dist, &dist, &mut found);
    assert!(found.iter().any(|(name, _)| name == "index.html"), "apps/web/dist has no index.html: run npm run build:web first");
    let mut code = String::from("static PAGES: &[(&str, &[u8])] = &[\n");
    for (name, path) in found {
        writeln!(code, "    ({name:?}, include_bytes!({:?})),", path.display().to_string()).expect("written to a string");
    }
    code.push_str("];\n");
    fs::write(Path::new(&env::var("OUT_DIR").expect("set by cargo")).join("pages.rs"), code).expect("writable output folder");
}

#[cfg(windows)]
fn add_icon() {
    if env::var("CARGO_CFG_WINDOWS").is_ok() {
        winresource::WindowsResource::new()
            .set_icon("icon.ico")
            .set("ProductName", "Critorino")
            .set("FileDescription", "Critorino")
            .set("LegalCopyright", "MIT licence")
            .compile()
            .expect("icon added to the program");
    }
}

#[cfg(not(windows))]
fn add_icon() {}

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    if env::var("CARGO_FEATURE_EMBEDDED").is_ok() {
        embed_pages();
        add_icon();
    }
}
