use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    println!("cargo:rerun-if-changed=win7_compat.c");

    // For 32-bit Windows GNU builds, statically link Windows 7 SP1 compatibility thunks
    // so the resulting binary runs on Windows 7 SP1 as well as Windows 8/10/11 without
    // requiring api-ms-win-core-synch-l1-2-0.dll, combase.dll, or bcryptprimitives!ProcessPrng.
    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    let target_arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    let target_env = env::var("CARGO_CFG_TARGET_ENV").unwrap_or_default();
    if target_os == "windows" && target_arch == "x86" && target_env == "gnu" {
        let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR not set"));
        let obj = out_dir.join("win7_compat.o");
        let lib = out_dir.join("libwin7_compat.a");

        let cc = env::var("CC_i686_pc_windows_gnu")
            .unwrap_or_else(|_| "i686-w64-mingw32-gcc".to_string());
        let ar = env::var("AR_i686_pc_windows_gnu")
            .unwrap_or_else(|_| "ar".to_string());

        let status = Command::new(&cc)
            .args(["-O2", "-c", "win7_compat.c", "-o"])
            .arg(&obj)
            .status()
            .unwrap_or_else(|e| panic!("failed to run {cc}: {e}"));
        assert!(status.success(), "{cc} failed compiling win7_compat.c");

        let _ = std::fs::remove_file(&lib);
        let status = Command::new(&ar)
            .args(["rcs"])
            .arg(&lib)
            .arg(&obj)
            .status()
            .unwrap_or_else(|e| panic!("failed to run {ar}: {e}"));
        assert!(status.success(), "{ar} failed archiving libwin7_compat.a");

        println!("cargo:rustc-link-search=native={}", out_dir.display());
        println!("cargo:rustc-link-lib=static:+whole-archive=win7_compat");
    }

    tauri_build::build()
}
