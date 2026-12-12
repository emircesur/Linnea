//! Linnea-Setup.exe: installs Linnea (Linnea Kesit in Turkish) for the current user (no admin rights), or removes it with --uninstall.
//! The program files ride inside this exe (dist/payload.zip, made by pack.py).
#![windows_subsystem = "windows"]
use rfd::{MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::process::Command;

static PAYLOAD: &[u8] = include_bytes!("../../../dist/payload.zip");
const VERSION: &str = env!("CARGO_PKG_VERSION");
const UNINSTALL_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Linnea";
/// The app was called Kesit before: its program folder, uninstall entry, commands and MCP name are cleaned up.
const OLD_UNINSTALL_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Kesit";

fn quiet(cmd: &mut Command) -> &mut Command {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    cmd
}
static SILENT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// `--update`: started by the app's own updater. Silent, and the app starts again at the end.
static UPDATE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// `--wait=<pid>`: the app that started the update; it closes itself, and the files are replaced once it has.
static WAIT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
fn log(msg: &str) {
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(std::env::temp_dir().join("linnea-setup.log")) {
        let _ = writeln!(f, "{msg}");
    }
}
// The installer speaks the language the person picks first (English, Turkish, Portuguese or German), and the
// app starts in it.
static LANG: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(0);
fn set_lang(code: &str) {
    LANG.store(
        match code {
            "tr" => 1,
            "pt" => 2,
            "de" => 3,
            _ => 0,
        },
        std::sync::atomic::Ordering::Relaxed,
    );
}
/// The text in the installer's language: English, Turkish, Portuguese or German.
fn l<'a>(en: &'a str, tr: &'a str, pt: &'a str, de: &'a str) -> &'a str {
    match LANG.load(std::sync::atomic::Ordering::Relaxed) {
        1 => tr,
        2 => pt,
        3 => de,
        _ => en,
    }
}
/// The same, for texts made with format!.
fn pick(en: String, tr: String, pt: String, de: String) -> String {
    l(&en, &tr, &pt, &de).to_string()
}
/// The product's name: Linnea, in Turkish Linnea Kesit.
fn brand() -> &'static str {
    l("Linnea", "Linnea Kesit", "Linnea", "Linnea")
}

/// A yes/no question. `key` names it: a silent install answers yes only to the install or removal itself.
fn ask(key: &str, title: &str, text: &str) -> bool {
    log(&format!("ask: {key}"));
    if SILENT.load(std::sync::atomic::Ordering::Relaxed) {
        return key == "install" || key == "uninstall";
    }
    MessageDialog::new().set_title(title).set_description(text).set_buttons(MessageButtons::YesNo).set_level(MessageLevel::Info).show() == MessageDialogResult::Yes
}
fn tell(text: &str, error: bool) {
    log(text);
    if SILENT.load(std::sync::atomic::Ordering::Relaxed) {
        return;
    }
    MessageDialog::new().set_title(brand()).set_description(text).set_buttons(MessageButtons::Ok).set_level(if error { MessageLevel::Error } else { MessageLevel::Info }).show();
}

/// The app's settings file (the same one the app reads).
fn config_path() -> PathBuf {
    if let Ok(h) = std::env::var("LINNEA_HOME").or_else(|_| std::env::var("KESIT_HOME")) {
        return PathBuf::from(h).join("config.json");
    }
    // the settings an earlier version kept in AppData\Kesit move with the app (as the app itself does)
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let (old, new) = (base.join("Kesit"), base.join("Linnea"));
    if !new.exists() && old.is_dir() && std::fs::rename(&old, &new).is_err() {
        return old.join("config.json");
    }
    new.join("config.json")
}
fn read_config() -> serde_json::Value {
    std::fs::read_to_string(config_path()).ok().and_then(|s| serde_json::from_str(s.trim_start_matches('\u{feff}')).ok()).filter(|v: &serde_json::Value| v.is_object()).unwrap_or_else(|| serde_json::json!({}))
}

/// Pick the language: `--lang=en|tr|pt|de` or the settings for a silent run, a question otherwise. Saved as ui.lang.
/// The dialog has room for three buttons: the third asks a second question, Português or Deutsch.
const MORE: &str = "Português / Deutsch";
fn choose_language() {
    let mut cfg = read_config();
    let saved = cfg["ui"]["lang"].as_str().map(|s| s.to_string());
    let arg = std::env::args().find_map(|a| a.strip_prefix("--lang=").map(|s| s.to_string()));
    let lang = if let Some(a) = arg {
        a
    } else if SILENT.load(std::sync::atomic::Ordering::Relaxed) {
        saved.unwrap_or_else(|| "en".into())
    } else {
        let r = MessageDialog::new()
            .set_title("Linnea")
            .set_description("Choose the language of Linnea.\nLinnea Kesit'in dilini seçin.\nEscolha o idioma do Linnea.\nWähle die Sprache von Linnea.\n\nYou can change it later in Settings. / Daha sonra Ayarlar'dan değiştirebilirsiniz. / Você pode mudar depois nas Configurações. / Du kannst sie später in den Einstellungen ändern.")
            .set_buttons(MessageButtons::YesNoCancelCustom("English".into(), "Türkçe".into(), MORE.into()))
            .set_level(MessageLevel::Info)
            .show();
        match r {
            MessageDialogResult::Custom(s) if s == "Türkçe" => "tr".into(),
            MessageDialogResult::Custom(s) if s == MORE => {
                let r = MessageDialog::new()
                    .set_title("Linnea")
                    .set_description("Escolha o idioma do Linnea.\nWähle die Sprache von Linnea.")
                    .set_buttons(MessageButtons::OkCancelCustom("Português".into(), "Deutsch".into()))
                    .set_level(MessageLevel::Info)
                    .show();
                match r {
                    MessageDialogResult::Custom(s) if s == "Deutsch" => "de".into(),
                    MessageDialogResult::Custom(_) => "pt".into(),
                    _ => saved.unwrap_or_else(|| "en".into()),
                }
            }
            MessageDialogResult::Custom(_) => "en".into(),
            // the window was closed: keep the language from before
            _ => saved.unwrap_or_else(|| "en".into()),
        }
    };
    let lang = match lang.as_str() {
        "tr" => "tr",
        "pt" => "pt",
        "de" => "de",
        _ => "en",
    };
    set_lang(lang);
    if !cfg["ui"].is_object() {
        cfg["ui"] = serde_json::json!({});
    }
    cfg["ui"]["lang"] = serde_json::json!(lang);
    if let Some(d) = config_path().parent() {
        let _ = std::fs::create_dir_all(d);
    }
    let _ = std::fs::write(config_path(), serde_json::to_string_pretty(&cfg).unwrap_or_default());
}
fn ps(script: &str) -> bool {
    quiet(Command::new("powershell.exe").args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script])).status().map(|s| s.success()).unwrap_or(false)
}
fn psq(s: &Path) -> String {
    s.to_string_lossy().replace('\'', "''")
}

fn install_dir() -> PathBuf {
    dirs::data_local_dir().unwrap_or_else(|| PathBuf::from(".")).join("Programs").join("Linnea")
}
fn old_install_dir() -> PathBuf {
    dirs::data_local_dir().unwrap_or_else(|| PathBuf::from(".")).join("Programs").join("Kesit")
}
/// Take a bin folder off the user PATH.
fn path_remove(bin: &Path) {
    ps(&format!("$p=[Environment]::GetEnvironmentVariable('Path','User'); if ($p) {{ [Environment]::SetEnvironmentVariable('Path', (($p -split ';') | Where-Object {{ $_ -and $_ -ne '{}' }}) -join ';', 'User') }}", psq(bin)));
}
/// What an install under the old name left: its program files (never the user's work), PATH entry and uninstall entry.
fn remove_old_install() {
    let old = old_install_dir();
    if old.is_dir() {
        let _ = std::fs::remove_dir_all(&old);
        path_remove(&old.join("bin"));
    }
    let _ = quiet(Command::new("reg").args(["delete", OLD_UNINSTALL_KEY, "/f"])).output();
}
fn start_menu_dir() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("Microsoft").join("Windows").join("Start Menu").join("Programs"))
}
/// The shortcuts for the chosen language: Start menu and desktop.
fn shortcuts() -> Vec<PathBuf> {
    let name = format!("{}.lnk", brand());
    [start_menu_dir(), dirs::desktop_dir()].into_iter().flatten().map(|d| d.join(&name)).collect()
}
/// Every name a shortcut ever had (the app was called Linnea before), so none is left behind.
fn shortcuts_all() -> Vec<PathBuf> {
    let mut v = vec![];
    for d in [start_menu_dir(), dirs::desktop_dir()].into_iter().flatten() {
        for n in ["Kesit.lnk", "Linnea.lnk", "Linnea Kesit.lnk"] {
            v.push(d.join(n));
        }
    }
    v
}

const EXES: [&str; 4] = ["linnea-app.exe", "linnea.exe", "kesit-app.exe", "kesit.exe"];
fn tasklist(filter: &str) -> String {
    quiet(Command::new("tasklist").args(["/FI", filter, "/NH", "/FO", "CSV"])).output().map(|o| String::from_utf8_lossy(&o.stdout).to_lowercase()).unwrap_or_default()
}
fn pid_alive(pid: u32) -> bool {
    pid > 0 && tasklist(&format!("PID eq {pid}")).contains(&format!("\"{pid}\""))
}
fn any_running() -> bool {
    EXES.iter().any(|e| tasklist(&format!("IMAGENAME eq {e}")).contains(e))
}
fn sleep_ms(ms: u64) {
    std::thread::sleep(std::time::Duration::from_millis(ms));
}
/// Linnea's data folder, where the app and the installer keep their locks (the same place the app computes in
/// linnea_core::config::data_dir and linnea_core::instance).
fn data_dir() -> PathBuf {
    if let Ok(h) = std::env::var("LINNEA_HOME").or_else(|_| std::env::var("KESIT_HOME")) {
        return PathBuf::from(h);
    }
    // the folder an earlier version kept as Kesit moves to its Linnea name first, as the app does
    // (linnea_core::config::renamed): creating an empty Linnea folder here would leave its tools behind
    let base = dirs::data_local_dir().unwrap_or_else(|| PathBuf::from("."));
    let (old, new) = (base.join("Kesit"), base.join("Linnea"));
    if !new.exists() && old.is_dir() && std::fs::rename(&old, &new).is_err() {
        return old;
    }
    new
}
fn open_lock(name: &str) -> Option<std::fs::File> {
    let p = data_dir().join(name);
    let _ = std::fs::create_dir_all(data_dir());
    std::fs::OpenOptions::new().read(true).write(true).create(true).truncate(false).open(p).ok()
}
/// Whether a Linnea window runs: it holds the lock on app.lock for as long as it does (the system lets go of it
/// when the process ends, however it ends). Versions before 0.4.1 take no lock; for them the pid and the process
/// list still tell.
fn app_window_running() -> bool {
    if !data_dir().join("app.lock").exists() {
        return false;
    }
    let Some(f) = open_lock("app.lock") else { return false };
    match f.try_lock() {
        Ok(()) => {
            let _ = f.unlock();
            false
        }
        Err(std::fs::TryLockError::WouldBlock) => true,
        Err(_) => false,
    }
}
/// The update's own lock: while it is taken, a Linnea started by hand says the update is under way instead of
/// opening a window this installer would have to close. Let go of it (drop the file) before starting Linnea.
/// A start of Linnea looks at the lock for an instant, so a taken lock is tried again for a few seconds; still
/// taken then, another installer is at work and this one stops before it touches a file. A folder that takes no
/// lock at all (Ok(None)) installs as before.
fn take_update_lock() -> Result<Option<std::fs::File>, String> {
    let Some(f) = open_lock("update.lock") else { return Ok(None) };
    for _ in 0..50 {
        match f.try_lock() {
            Ok(()) => return Ok(Some(f)),
            Err(std::fs::TryLockError::WouldBlock) => sleep_ms(100),
            Err(e) => {
                log(&format!("update.lock: {e:?}"));
                return Ok(None);
            }
        }
    }
    Err(l(
        "another Linnea installer is already running; let it finish, then try again",
        "başka bir Linnea kurulumu zaten çalışıyor; bitmesini bekleyip yeniden deneyin",
        "outro instalador do Linnea já está rodando; espere ele terminar e tente de novo",
        "ein anderes Linnea-Installationsprogramm läuft bereits; lass es fertig werden und versuche es dann erneut",
    ).into())
}
/// The app that started an update closes its window: wait for it, and for any other Linnea window, (up to 20 s)
/// before anything is replaced. What still runs after that is stopped.
fn wait_for_app() {
    let pid = WAIT.load(std::sync::atomic::Ordering::Relaxed);
    if pid == 0 && !UPDATE.load(std::sync::atomic::Ordering::Relaxed) {
        // an installer the person started: a Linnea still open is stopped, as always
        return;
    }
    for _ in 0..80 {
        if (pid == 0 || !pid_alive(pid)) && !app_window_running() {
            log(&format!("app {pid} has closed"));
            return;
        }
        sleep_ms(250);
    }
    log(&format!("app {pid} is still running after 20 s"));
}
/// While Linnea is updated silently, a note on the screen says so, so nobody starts it again by hand in between
/// (the note goes away by itself when the installer ends).
fn show_updating_note() {
    std::thread::spawn(|| {
        let b = brand();
        let text = pick(
            format!("{b} is being updated to {VERSION}.\n\nThis takes a few seconds; {b} opens by itself when it is done."),
            format!("{b} güncelleniyor ({VERSION}).\n\nBu birkaç saniye sürer; bitince {b} kendiliğinden açılır."),
            format!("{b} está sendo atualizado para {VERSION}.\n\nIsso leva alguns segundos; o {b} abre sozinho quando terminar."),
            format!("{b} wird auf {VERSION} aktualisiert.\n\nDas dauert ein paar Sekunden; {b} öffnet sich danach von selbst."),
        );
        MessageDialog::new().set_title(brand()).set_description(text).set_buttons(MessageButtons::Ok).set_level(MessageLevel::Info).show();
    });
}
/// Stop every Linnea program, and the web view processes of its window, and wait until they are really gone:
/// a program that was just killed can hold its files for a moment, and replacing them then fails.
fn stop_running() {
    for exe in EXES {
        let _ = quiet(Command::new("taskkill").args(["/F", "/IM", exe])).output();
    }
    ps("Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Where-Object { $_.CommandLine -match 'linnea' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }");
    for _ in 0..40 {
        if !any_running() {
            break;
        }
        sleep_ms(250);
    }
    sleep_ms(500);
}
/// A file that cannot be deleted (still open somewhere) can still be renamed: move it out of the way.
fn set_aside(p: &Path) {
    let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    for n in 0..50 {
        let q = p.with_file_name(format!("{name}.old{n}"));
        if !q.exists() {
            if let Err(e) = std::fs::rename(p, &q) {
                log(&format!("could not move {} aside: {e}", p.display()));
            }
            return;
        }
    }
}
/// Empty a program folder, keeping the window's browser profile (`*.WebView2`: what the app remembers).
fn clear_program_dir(d: &Path) {
    let Ok(rd) = std::fs::read_dir(d) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if e.file_name().to_string_lossy().to_lowercase().ends_with(".webview2") {
            continue;
        }
        if p.is_dir() {
            if std::fs::remove_dir_all(&p).is_err() {
                clear_program_dir(&p);
            }
        } else if std::fs::remove_file(&p).is_err() {
            set_aside(&p);
        }
    }
}
/// The program files, written one by one: a file that is still held is moved aside and written anew.
fn unpack(dir: &Path) -> Result<(), String> {
    let mut zip = zip::ZipArchive::new(Cursor::new(PAYLOAD)).map_err(|e| format!("{}: {e}", l("the package could not be read", "paket okunamadı", "o pacote não pôde ser lido", "das Paket konnte nicht gelesen werden")))?;
    for i in 0..zip.len() {
        let mut f = zip.by_index(i).map_err(|e| e.to_string())?;
        let Some(rel) = f.enclosed_name() else { continue };
        let out = dir.join(rel);
        if f.is_dir() {
            std::fs::create_dir_all(&out).map_err(|e| format!("{}: {e}", out.display()))?;
            continue;
        }
        if let Some(p) = out.parent() {
            std::fs::create_dir_all(p).map_err(|e| format!("{}: {e}", p.display()))?;
        }
        if out.exists() && std::fs::remove_file(&out).is_err() {
            set_aside(&out);
        }
        let mut w = std::fs::File::create(&out).map_err(|e| format!("{}: {e}", out.display()))?;
        std::io::copy(&mut f, &mut w).map_err(|e| format!("{}: {e}", out.display()))?;
    }
    Ok(())
}
/// Leftovers moved aside by an earlier install, once nothing holds them any more.
fn sweep_old(d: &Path) {
    let Ok(rd) = std::fs::read_dir(d) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            if !e.file_name().to_string_lossy().to_lowercase().ends_with(".webview2") {
                sweep_old(&p);
            }
        } else if e.file_name().to_string_lossy().contains(".old") && e.file_name().to_string_lossy().rsplit(".old").next().map(|n| n.chars().all(|c| c.is_ascii_digit())).unwrap_or(false) {
            let _ = std::fs::remove_file(&p);
        }
    }
}

/// Claude Code's command, if it is on this computer.
fn find_claude() -> Option<PathBuf> {
    if let Some(path) = std::env::var_os("PATH") {
        for d in std::env::split_paths(&path) {
            for n in ["claude.exe", "claude.cmd"] {
                if d.join(n).is_file() {
                    return Some(d.join(n));
                }
            }
        }
    }
    // The Claude desktop app keeps its own copy: <LOCALAPPDATA>\Claude-Data\*\claude-code\<version>\<id>\claude.exe
    let mut found: Vec<PathBuf> = vec![];
    let base = dirs::data_local_dir()?.join("Claude-Data");
    for a in std::fs::read_dir(base).ok()?.flatten() {
        let cc = a.path().join("claude-code");
        for v in std::fs::read_dir(cc).into_iter().flatten().flatten() {
            for i in std::fs::read_dir(v.path()).into_iter().flatten().flatten() {
                let p = i.path().join("claude.exe");
                if p.is_file() {
                    found.push(p);
                }
            }
        }
    }
    found.sort_by_key(|p| p.metadata().and_then(|m| m.modified()).ok());
    found.pop()
}

fn install() -> Result<(), String> {
    let dir = install_dir();
    let mb = PAYLOAD.len() / 1_000_000;
    let b = brand();
    let (d, size) = (dir.display(), mb * 2);
    let text = pick(
        format!("{b} {VERSION} will be installed for this user.\n\nLocation: {d}\nSize: about {size} MB\n\nNo administrator rights are needed. Continue?"),
        format!("{b} {VERSION} bu kullanıcı için kurulacak.\n\nKonum: {d}\nBoyut: yaklaşık {size} MB\n\nYönetici izni gerekmez. Devam edilsin mi?"),
        format!("O {b} {VERSION} será instalado para este usuário.\n\nLocal: {d}\nTamanho: cerca de {size} MB\n\nNão é preciso ser administrador. Continuar?"),
        format!("{b} {VERSION} wird für diesen Benutzer installiert.\n\nOrt: {d}\nGröße: etwa {size} MB\n\nAdministratorrechte sind nicht nötig. Fortfahren?"),
    );
    if !ask("install", &pick(format!("{b} setup"), format!("{b} kurulumu"), format!("Instalação do {b}"), format!("{b}-Installation")), &text) {
        return Ok(());
    }
    let mut lock = take_update_lock()?;
    if UPDATE.load(std::sync::atomic::Ordering::Relaxed) {
        show_updating_note();
    }
    wait_for_app();
    stop_running();
    remove_old_install();
    std::fs::create_dir_all(&dir).map_err(|e| format!("{} {}: {e}", dir.display(), l("could not be created", "oluşturulamadı", "não pôde ser criado", "konnte nicht erstellt werden")))?;
    // Replace the program files (the user's work lives in Videos\Linnea and AppData, and the window's browser
    // profile is kept). A file something still holds is moved aside; a failed round stops Linnea again and
    // tries once more, five times in all.
    let mut last = String::new();
    let mut done = false;
    for round in 0..5 {
        for sub in ["bin", "library", "ui", "skill"] {
            clear_program_dir(&dir.join(sub));
        }
        match unpack(&dir) {
            Ok(()) => {
                done = true;
                break;
            }
            Err(e) => {
                log(&format!("unpacking, round {round}: {e}"));
                last = e;
                stop_running();
                sleep_ms(1000);
            }
        }
    }
    if !done {
        return Err(format!("{}: {last}", l("the files could not be unpacked", "dosyalar açılamadı", "os arquivos não puderam ser extraídos", "die Dateien konnten nicht entpackt werden")));
    }
    for sub in ["bin", "library", "ui", "skill"] {
        sweep_old(&dir.join(sub));
    }
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    let setup = dir.join("Linnea-Setup.exe");
    if me != setup {
        let _ = std::fs::copy(&me, &setup);
    }
    let app = dir.join("bin").join("linnea-app.exe");
    let icon = dir.join("linnea.ico");
    for old in shortcuts_all() {
        let _ = std::fs::remove_file(old);
    }
    for lnk in shortcuts() {
        ps(&format!(
            "$s=(New-Object -ComObject WScript.Shell).CreateShortcut('{}'); $s.TargetPath='{}'; $s.WorkingDirectory='{}'; $s.IconLocation='{},0'; $s.Description='{}'; $s.Save()",
            psq(&lnk), psq(&app), psq(&dir), psq(&icon), b
        ));
    }
    let size_kb: u64 = walk_size(&dir) / 1024;
    let reg = |name: &str, kind: &str, val: &str| {
        let _ = quiet(Command::new("reg").args(["add", UNINSTALL_KEY, "/v", name, "/t", kind, "/d", val, "/f"])).output();
    };
    reg("DisplayName", "REG_SZ", b);
    reg("DisplayVersion", "REG_SZ", VERSION);
    reg("Publisher", "REG_SZ", "Linnea (open source)");
    reg("InstallLocation", "REG_SZ", &dir.to_string_lossy());
    reg("DisplayIcon", "REG_SZ", &icon.to_string_lossy());
    reg("UninstallString", "REG_SZ", &format!("\"{}\" --uninstall", setup.display()));
    reg("NoModify", "REG_DWORD", "1");
    reg("NoRepair", "REG_DWORD", "1");
    reg("EstimatedSize", "REG_DWORD", &size_kb.to_string());

    let bin = dir.join("bin");
    let q = pick(
        format!("Add the {b} bin folder to your user PATH so the `linnea` command works in a terminal?"),
        format!("Terminalden `linnea` komutunu kullanabilmek için {b} bin klasörü kullanıcı PATH'ine eklensin mi?"),
        format!("Adicionar a pasta bin do {b} ao PATH do usuário, para o comando `linnea` funcionar no terminal?"),
        format!("Den bin-Ordner von {b} zum Benutzer-PATH hinzufügen, damit der Befehl `linnea` im Terminal funktioniert?"),
    );
    if ask("path", l("Terminal command", "Terminal komutu", "Comando de terminal", "Terminal-Befehl"), &q) {
        ps(&format!(
            "$p=[Environment]::GetEnvironmentVariable('Path','User'); $b='{}'; if (-not (($p -split ';') -contains $b)) {{ [Environment]::SetEnvironmentVariable('Path', ($(if ($p) {{ $p.TrimEnd(';') + ';' }} else {{ '' }}) + $b), 'User') }}",
            psq(&bin)
        ));
    }
    let mut mcp = String::new();
    if let Some(claude) = find_claude() {
        let q = pick(
            format!("Claude Code is on this computer. Connect {b} to Claude Code as an MCP server and install its skill?\n\nClaude then makes films and reels with the {b} tools."),
            format!("Claude Code bu bilgisayarda bulundu. {b}, Claude Code'a MCP sunucusu olarak bağlansın ve skill'i kurulsun mu?\n\nBöylece Claude filmleri ve reels'leri {b} araçlarıyla yapar."),
            format!("O Claude Code está neste computador. Conectar o {b} ao Claude Code como servidor MCP e instalar a skill dele?\n\nAssim o Claude faz filmes e reels com as ferramentas do {b}."),
            format!("Claude Code ist auf diesem Computer. {b} als MCP-Server mit Claude Code verbinden und den Skill installieren?\n\nDann macht Claude Filme und Reels mit den Werkzeugen von {b}."),
        );
        if ask("claude", "Claude Code", &q) {
            let linnea = bin.join("linnea.exe");
            for name in ["linnea", "kesit"] {
                let _ = quiet(Command::new(&claude).args(["mcp", "remove", name, "-s", "user"])).output();
            }
            let ok = quiet(Command::new(&claude).args(["mcp", "add", "--scope", "user", "linnea", "--"]).arg(&linnea).arg("mcp")).output().map(|o| o.status.success()).unwrap_or(false);
            if let Some(home) = dirs::home_dir() {
                let _ = std::fs::remove_dir_all(home.join(".claude").join("skills").join("kesit"));
                let sk = home.join(".claude").join("skills").join("linnea");
                let _ = std::fs::create_dir_all(&sk);
                let _ = std::fs::copy(dir.join("skill").join("linnea").join("SKILL.md"), sk.join("SKILL.md"));
            }
            mcp = if ok {
                l(
                    "\nConnected to Claude Code (it shows in a new Claude Code session).",
                    "\nClaude Code'a bağlandı (yeni bir Claude Code oturumunda görünür).",
                    "\nConectado ao Claude Code (aparece numa nova sessão do Claude Code).",
                    "\nMit Claude Code verbunden (sichtbar in einer neuen Claude-Code-Sitzung).",
                )
                .into()
            } else {
                l(
                    "\nThe Claude Code connection could not be made; use the command in Settings.",
                    "\nClaude Code bağlantısı kurulamadı; Ayarlar ekranındaki komutu kullanın.",
                    "\nNão foi possível conectar ao Claude Code; use o comando nas Configurações.",
                    "\nDie Verbindung zu Claude Code kam nicht zustande; nutze den Befehl in den Einstellungen.",
                )
                .into()
            };
        }
    }
    let b = brand();
    if UPDATE.load(std::sync::atomic::Ordering::Relaxed) {
        // an update from inside the app: the skill Claude Code reads follows the new version, and the app
        // that started this comes back by itself
        if let Some(sk) = dirs::home_dir().map(|h| h.join(".claude").join("skills").join("linnea")).filter(|d| d.is_dir()) {
            let _ = std::fs::copy(dir.join("skill").join("linnea").join("SKILL.md"), sk.join("SKILL.md"));
        }
        // the new Linnea must not find the update still under way
        lock.take();
        start_app(&app, &dir);
        return Ok(());
    }
    lock.take();
    if ask(
        "done",
        &pick(format!("{b} is installed"), format!("{b} kuruldu"), format!("{b} instalado"), format!("{b} ist installiert")),
        &pick(
            format!("{b} {VERSION} is installed.{mcp}\n\nOn first start, Settings > Tools > \"Download missing\" fetches ffmpeg, yt-dlp, whisper and the models (about 2.5 GB).\n\nOpen {b} now?"),
            format!("{b} {VERSION} kuruldu.{mcp}\n\nİlk açılışta Ayarlar > Araçlar > \"Eksikleri indir\" ile ffmpeg, yt-dlp, whisper ve modelleri indirebilirsiniz (yaklaşık 2,5 GB).\n\n{b} şimdi açılsın mı?"),
            format!("O {b} {VERSION} foi instalado.{mcp}\n\nNa primeira vez, Configurações > Ferramentas > \"Baixar o que falta\" baixa o ffmpeg, o yt-dlp, o whisper e os modelos (cerca de 2,5 GB).\n\nAbrir o {b} agora?"),
            format!("{b} {VERSION} ist installiert.{mcp}\n\nBeim ersten Start lädt Einstellungen > Werkzeuge > \"Fehlendes herunterladen\" ffmpeg, yt-dlp, whisper und die Modelle (etwa 2,5 GB).\n\n{b} jetzt öffnen?"),
        ),
    ) {
        start_app(&app, &dir);
    }
    Ok(())
}

/// Start the app once, on its own (not a child that goes when this installer ends).
fn start_app(app: &Path, dir: &Path) {
    let mut c = Command::new(app);
    c.current_dir(dir);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0000_0008 | 0x0000_0200);
    }
    match c.spawn() {
        Ok(_) => log("app started"),
        Err(e) => log(&format!("the app could not be started: {e}")),
    }
}

fn walk_size(p: &Path) -> u64 {
    std::fs::read_dir(p).map(|rd| rd.flatten().map(|e| if e.path().is_dir() { walk_size(&e.path()) } else { e.metadata().map(|m| m.len()).unwrap_or(0) }).sum()).unwrap_or(0)
}

fn uninstall() -> Result<(), String> {
    let dir = install_dir();
    set_lang(read_config()["ui"]["lang"].as_str().unwrap_or("en"));
    let b = brand();
    let d = dir.display();
    let text = pick(
        format!("Remove {b} from this computer?\n\nThe program files are deleted: {d}\nYour films, projects and settings (Videos\\Linnea, AppData\\Linnea) stay where they are."),
        format!("{b} bu bilgisayardan kaldırılsın mı?\n\nProgram dosyaları silinir: {d}\nFilmleriniz, projeleriniz ve ayarlarınız (Videolar\\Linnea, AppData\\Linnea) yerinde kalır."),
        format!("Remover o {b} deste computador?\n\nOs arquivos do programa são apagados: {d}\nSeus filmes, projetos e configurações (Vídeos\\Linnea, AppData\\Linnea) ficam onde estão."),
        format!("{b} von diesem Computer entfernen?\n\nDie Programmdateien werden gelöscht: {d}\nDeine Filme, Projekte und Einstellungen (Videos\\Linnea, AppData\\Linnea) bleiben, wo sie sind."),
    );
    if !ask("uninstall", &pick(format!("Remove {b}"), format!("Kaldır: {b}"), format!("Remover o {b}"), format!("{b} entfernen")), &text) {
        return Ok(());
    }
    stop_running();
    for lnk in shortcuts_all() {
        let _ = std::fs::remove_file(lnk);
    }
    let _ = quiet(Command::new("reg").args(["delete", UNINSTALL_KEY, "/f"])).output();
    let bin = dir.join("bin");
    path_remove(&bin);
    if let Some(claude) = find_claude() {
        for name in ["linnea", "kesit"] {
            let _ = quiet(Command::new(&claude).args(["mcp", "remove", name, "-s", "user"])).output();
        }
    }
    // This exe lives in the folder it removes: let a short-lived shell finish the job after we exit.
    let _ = quiet(Command::new("cmd").args(["/C", &format!("ping 127.0.0.1 -n 3 > nul & rmdir /S /Q \"{}\"", dir.display())])).spawn();
    tell(&pick(format!("{b} was removed."), format!("{b} kaldırıldı."), format!("O {b} foi removido."), format!("{b} wurde entfernt.")), false);
    Ok(())
}

fn main() {
    std::panic::set_hook(Box::new(|i| log(&format!("panic: {i}"))));
    let update = std::env::args().any(|a| a == "--update");
    UPDATE.store(update, std::sync::atomic::Ordering::Relaxed);
    if let Some(pid) = std::env::args().find_map(|a| a.strip_prefix("--wait=").and_then(|p| p.parse::<u32>().ok())) {
        WAIT.store(pid, std::sync::atomic::Ordering::Relaxed);
    }
    log(&format!("Linnea-Setup {VERSION} {:?}", std::env::args().skip(1).collect::<Vec<_>>()));
    SILENT.store(update || std::env::args().any(|a| a == "--silent" || a == "/S"), std::sync::atomic::Ordering::Relaxed);
    let un = std::env::args().any(|a| a == "--uninstall" || a == "/uninstall");
    let r = if un {
        uninstall()
    } else {
        choose_language();
        install()
    };
    if let Err(e) = r {
        if update {
            // an update the person started from the app: say what went wrong (it is not silent any more), and
            // bring Linnea back as it is
            SILENT.store(false, std::sync::atomic::Ordering::Relaxed);
            let log_file = std::env::temp_dir().join("linnea-setup.log");
            tell(&format!("{}\n{e}\n\n{}\n{}", l("The update could not finish:", "Güncelleme tamamlanamadı:", "A atualização não pôde terminar:", "Die Aktualisierung konnte nicht abgeschlossen werden:"), l("Details:", "Ayrıntılar:", "Detalhes:", "Details:"), log_file.display()), true);
            let dir = install_dir();
            let app = dir.join("bin").join("linnea-app.exe");
            if app.is_file() {
                start_app(&app, &dir);
            }
        } else {
            tell(&format!("{}\n{e}", l("The installation could not finish:", "Kurulum tamamlanamadı:", "A instalação não pôde terminar:", "Die Installation konnte nicht abgeschlossen werden:")), true);
        }
        std::process::exit(1);
    }
}
