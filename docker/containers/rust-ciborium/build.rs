use std::{fs,process::Command};
fn main() {
    let lock=fs::read_to_string("Cargo.lock").expect("Cargo.lock is required");
    let package=lock.split("[[package]]").find(|p|p.contains("name = \"ciborium\"")).expect("ciborium lock entry");
    let version=package.lines().find_map(|line|line.strip_prefix("version = \"")).expect("locked version").trim_end_matches('"');
    println!("cargo:rustc-env=CIBORIUM_VERSION={}",version);
    let compiler=Command::new("rustc").arg("--version").output().expect("rustc version");
    println!("cargo:rustc-env=RUST_RUNTIME={}",String::from_utf8_lossy(&compiler.stdout).trim());
    println!("cargo:rerun-if-changed=Cargo.lock");
}
