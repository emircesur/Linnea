//! A film written in C++: a new one builds (film.cpp + linnea.hpp into scene.json), its elements and scenes come
//! out of the build, a compiler error is reported in the film's own words and keeps the last good scene, and a
//! film folder that was not made on this computer is not built until the person allows it. Needs a C++
//! compiler; skipped when there is none.
use linnea_core::config::Config;
use linnea_core::cppfilm;
use linnea_core::film;
use serde_json::{json, Value};

fn read(p: &std::path::Path) -> Value {
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

#[test]
fn a_cpp_film_builds_reports_errors_and_waits_for_trust() {
    let home = std::env::temp_dir().join(format!("linnea-test-cpp-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    std::env::set_var("LINNEA_HOME", &home);
    std::env::set_var("LINNEA_LIBRARY", std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../library"));
    // the films go into the test's own folder, never into a real workspace
    std::fs::create_dir_all(&home).unwrap();
    std::fs::write(home.join("config.json"), json!({"workspace": home.join("work").to_string_lossy()}).to_string()).unwrap();
    let cfg = Config::load();
    assert!(cfg.workspace().starts_with(&home));
    if cppfilm::compiler(&cfg).is_none() {
        eprintln!("no C++ compiler here: skipped");
        return;
    }

    // a new film: the starter builds, with its three scenes and seven elements
    let r = film::new_film(&cfg, &json!({"title": "C++ \"test\"", "code": "cpp", "dur": 3, "width": 640, "height": 360})).expect("new film");
    assert_eq!(r["build"]["ok"], json!(true), "{r:#}");
    let id = r["film"].as_str().unwrap().to_string();
    let f = film::open(&cfg, &id).unwrap();
    assert!(cppfilm::is_cpp(&f));
    let scene = read(&f.dir.join("scene.json"));
    assert_eq!(scene["frames"].as_array().unwrap().len(), 90);
    assert_eq!(scene["scenes"].as_array().unwrap().len(), 3);
    for el in ["hook-title", "card-0", "card-2", "end-title"] {
        assert!(scene["els"][el].is_object(), "no element {el}");
    }
    // the end title carries the film's title, escaped for C++
    assert!(std::fs::read_to_string(f.dir.join("film.cpp")).unwrap().contains(r#""C++ \"test\"""#));
    // nothing changed: no new build
    let again = cppfilm::ensure(&cfg, &f, false).unwrap();
    assert_eq!(again["fresh"], json!(true));
    // the starter's fonts came from Linnea's own, and their widths went to the program
    assert!(f.dir.join("fonts").join("Inter-ExtraBold.ttf").is_file());
    let metrics = std::fs::read_to_string(f.dir.join(".videohub/cpp/metrics.txt")).unwrap();
    assert!(metrics.contains("F fonts/Inter-ExtraBold.ttf\t"), "{metrics}");

    // an edit that keeps the file's time is still an edit
    let cpp = f.dir.join("film.cpp");
    let when = std::fs::metadata(&cpp).unwrap().modified().unwrap();
    let src0 = std::fs::read_to_string(&cpp).unwrap();
    std::fs::write(&cpp, src0.replace("\"Start here\"", "\"Start there\"")).unwrap();
    std::fs::File::options().write(true).open(&cpp).unwrap().set_modified(when).unwrap();
    assert!(cppfilm::stale(&cfg, &f), "same time, other contents");
    assert_eq!(cppfilm::ensure(&cfg, &f, false).unwrap()["ok"], json!(true));
    assert!(std::fs::read_to_string(f.dir.join("scene.json")).unwrap().contains("Start there"));
    // footage: the file is loaded before the first frame, and every frame names the second of it it shows
    let with_clip = src0.replacen(
        "g.bg(\"#121212\");",
        "g.bg(\"#121212\"); g.el(\"clip\", {.label = \"Clip\"}, [&] { g.drawVideo(\"footage/a.mp4\", t - 1.0 / 3, 0, 0, 160, 90, {.fit = \"contain\", .loop = true}); });",
        1,
    );
    std::fs::write(&cpp, with_clip.replace("\"Start here\"", "\"Start there\"")).unwrap();
    assert_eq!(cppfilm::ensure(&cfg, &f, false).unwrap()["ok"], json!(true));
    let scene = read(&f.dir.join("scene.json"));
    assert_eq!(scene["videos"], json!(["footage/a.mp4"]));
    let ops = scene["blocks"].to_string();
    assert!(ops.contains(r#"["vid","footage/a.mp4",0.666667,0,0,160,90,"contain",true]"#), "frame 30 shows second 2/3: {}", &ops[..ops.len().min(2000)]);
    // a header deep in include/ counts too
    std::fs::create_dir_all(f.dir.join("include/parts")).unwrap();
    std::fs::write(f.dir.join("include/parts/colours.hpp"), "#pragma once\n").unwrap();
    assert!(cppfilm::stale(&cfg, &f));
    assert_eq!(cppfilm::ensure(&cfg, &f, false).unwrap()["ok"], json!(true));
    std::fs::write(f.dir.join("include/parts/colours.hpp"), "#pragma once\n// changed\n").unwrap();
    assert!(cppfilm::stale(&cfg, &f));
    assert_eq!(cppfilm::ensure(&cfg, &f, false).unwrap()["ok"], json!(true));
    // a render's scene: the one of the build it checked, kept apart until the render ends
    {
        let (b, pin) = cppfilm::ensure_pinned(&cfg, &f, &linnea_core::proc::Rep::none()).unwrap();
        assert_eq!(b["ok"], json!(true));
        let pin = pin.expect("an ok build pins its scene");
        let kept = pin.path().to_path_buf();
        assert_eq!(std::fs::read(&kept).unwrap(), std::fs::read(f.dir.join("scene.json")).unwrap());
        assert!(pin.url("http://x/f/index.html").ends_with(&format!("?scene=.videohub/cpp/{}", kept.file_name().unwrap().to_string_lossy())));
        // a new build replaces scene.json, not the kept one
        let before = std::fs::read(&kept).unwrap();
        std::fs::write(&cpp, std::fs::read_to_string(&cpp).unwrap().replace("\"Start there\"", "\"Start again\"")).unwrap();
        assert_eq!(cppfilm::ensure(&cfg, &f, false).unwrap()["ok"], json!(true));
        assert_eq!(std::fs::read(&kept).unwrap(), before);
        assert!(std::fs::read_to_string(f.dir.join("scene.json")).unwrap().contains("Start again"));
        drop(pin);
        assert!(!kept.exists(), "the kept scene goes with the render");
    }
    // a hidden folder in include/ is not watched, and the build says so
    std::fs::create_dir_all(f.dir.join("include/.gen")).unwrap();
    std::fs::write(f.dir.join("include/.gen/table.hpp"), "#pragma once\n").unwrap();
    let said = cppfilm::ensure(&cfg, &f, true).unwrap();
    assert!(said["unwatched"].as_str().is_some_and(|s| s.contains("include/.gen")), "{said:#}");
    std::fs::remove_dir_all(f.dir.join("include/.gen")).unwrap();
    // the build lock a link to a file elsewhere: nothing is made or locked there
    #[cfg(unix)]
    {
        let lock = f.dir.join(".videohub/cpp/build.lock");
        let away = home.join("lock-away");
        std::fs::remove_file(&lock).unwrap();
        std::os::unix::fs::symlink(&away, &lock).unwrap();
        assert!(cppfilm::ensure(&cfg, &f, true).is_err());
        assert!(!away.exists(), "the lock was made through the link");
        std::fs::remove_file(&lock).unwrap();
    }

    // a new size: the program is run at it and the page's canvas follows
    let pj = f.dir.join(".videohub").join("project.json");
    let mut m = std::fs::read_to_string(&pj).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok()).unwrap_or(json!({}));
    m["live"]["width"] = json!(480);
    m["live"]["height"] = json!(270);
    std::fs::write(&pj, m.to_string()).unwrap();
    assert!(cppfilm::stale(&cfg, &f));
    assert_eq!(cppfilm::ensure(&cfg, &f, false).unwrap()["ok"], json!(true));
    assert_eq!(read(&f.dir.join("scene.json"))["w"], json!(480));
    assert!(std::fs::read_to_string(f.dir.join("index.html")).unwrap().contains("<canvas id=\"c\" width=\"480\" height=\"270\">"));

    // a compiler error: reported from the film folder, the last good scene stays
    let src = std::fs::read_to_string(f.dir.join("film.cpp")).unwrap();
    std::fs::write(f.dir.join("film.cpp"), src.replace("g.bg(\"#121212\");", "g.bg(\"#121212\"); not_a_thing();")).unwrap();
    std::thread::sleep(std::time::Duration::from_millis(20));
    assert!(cppfilm::stale(&cfg, &f));
    let bad = cppfilm::ensure(&cfg, &f, false).unwrap();
    assert_eq!(bad["ok"], json!(false));
    assert_eq!(bad["stage"], json!("compile"));
    // g++ / clang / zig say film.cpp:12:5, MSVC film.cpp(12)
    let said = bad["error"].as_str().unwrap();
    assert!(said.contains("film.cpp:") || said.contains("film.cpp("), "{bad:#}");
    assert!(!bad["error"].as_str().unwrap().contains(&f.dir.display().to_string()));
    assert!(f.dir.join("scene.json").is_file());
    assert_eq!(read(&f.dir.join("cpp-build.json"))["ok"], json!(false));
    // the same broken code is not built again on every look
    assert!(!cppfilm::stale(&cfg, &f));

    // a copy of the folder was not made here: it waits for the person's yes
    let copy = f.dir.with_file_name("copied-in");
    std::fs::create_dir_all(&copy).unwrap();
    for name in ["film.cpp", "index.html", "linnea-cpp.js", "linnea.hpp", "tweaks.json"] {
        std::fs::copy(f.dir.join(name), copy.join(name)).unwrap();
    }
    std::fs::write(copy.join("film.cpp"), &src).unwrap();
    let g = film::Film { id: "copied-in".into(), dir: copy.clone() };
    assert!(cppfilm::is_cpp(&g));
    let no = cppfilm::ensure(&cfg, &g, false).unwrap();
    assert_eq!(no["untrusted"], json!(true));
    assert!(!copy.join("scene.json").exists(), "{no:#} {:?}", std::fs::read_dir(&copy).unwrap().flatten().map(|e| e.file_name()).collect::<Vec<_>>());
    cppfilm::trust(&copy).unwrap();
    assert!(cppfilm::stale(&cfg, &g), "a film just allowed is built at the next look");
    let yes = cppfilm::ensure(&cfg, &g, false).unwrap();
    assert_eq!(yes["ok"], json!(true), "{yes:#}");
    assert!(copy.join("scene.json").is_file());

    // a copy of the allowed folder, its mark included, with other code, put in the allowed one's place: another
    // folder, so it waits for the person's yes too
    let twin = f.dir.with_file_name("copied-in-twin");
    copy_tree(&copy, &twin);
    std::fs::write(twin.join("film.cpp"), "// other code\n").unwrap();
    assert!(cppfilm::trusted(&copy));
    std::fs::remove_dir_all(&copy).unwrap();
    std::fs::rename(&twin, &copy).unwrap();
    assert!(copy.join(".videohub/cpp/trust-mark").is_file());
    assert!(!cppfilm::trusted(&copy), "a copy carrying the mark is not the folder that was allowed");
    assert_eq!(cppfilm::ensure(&cfg, &g, false).unwrap()["untrusted"], json!(true));

    // the folder taken away and another one put in its place: the approval was for the one before
    std::fs::remove_dir_all(&copy).unwrap();
    std::fs::create_dir_all(&copy).unwrap();
    for name in ["film.cpp", "index.html", "linnea-cpp.js", "linnea.hpp"] {
        std::fs::copy(f.dir.join(name), copy.join(name)).unwrap();
    }
    assert!(!cppfilm::trusted(&copy));
    // a kit file that is a link to a file elsewhere: the refresh replaces the link, the file elsewhere stays
    #[cfg(unix)]
    {
        let outside = home.join("outside.txt");
        std::fs::write(&outside, "keep me").unwrap();
        std::fs::remove_file(copy.join("linnea-cpp.js")).unwrap();
        std::os::unix::fs::symlink(&outside, copy.join("linnea-cpp.js")).unwrap();
        cppfilm::refresh_kit(&copy).unwrap();
        assert_eq!(std::fs::read_to_string(&outside).unwrap(), "keep me");
        assert!(!std::fs::symlink_metadata(copy.join("linnea-cpp.js")).unwrap().file_type().is_symlink());
        // its .videohub a link to a folder elsewhere: before the person's yes nothing is written there
        let away = home.join("away");
        std::fs::create_dir_all(&away).unwrap();
        let _ = std::fs::remove_dir_all(copy.join(".videohub"));
        std::os::unix::fs::symlink(&away, copy.join(".videohub")).unwrap();
        assert_eq!(cppfilm::ensure(&cfg, &g, false).unwrap()["untrusted"], json!(true));
        assert_eq!(std::fs::read_dir(&away).unwrap().count(), 0, "nothing written through the link: {:?}", std::fs::read_dir(&away).unwrap().flatten().map(|e| e.path()).collect::<Vec<_>>());
        // and approving it does not write through it either
        assert!(cppfilm::trust(&copy).is_err());
        assert_eq!(std::fs::read_dir(&away).unwrap().count(), 0);
    }
    let again = cppfilm::ensure(&cfg, &g, false).unwrap();
    assert_eq!(again["untrusted"], json!(true));

    // a render that is stopped stops the film's program too, and leaves no result behind
    // (the film says when it is drawing, so it is the program that is stopped, not the compiler)
    let started = f.dir.join("drawing.txt");
    let _ = std::fs::remove_file(&started);
    // on Unix it also starts a helper program of its own first, which is stopped with it
    let helper = f.dir.join("helper.pid");
    let _ = std::fs::remove_file(&helper);
    let start_helper = if cfg!(unix) { "std::system(\"sleep 600 & echo $! > helper.pid\"); " } else { "" };
    let stuck = src.replace("g.bg(\"#121212\");", &format!("g.bg(\"#121212\"); {start_helper}if (std::FILE* s = std::fopen(\"drawing.txt\", \"w\")) std::fclose(s); for (volatile long i = 0;; i = i + 1) {{}}"));
    std::fs::write(f.dir.join("film.cpp"), stuck).unwrap();
    let cancel = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let rep = linnea_core::proc::Rep::new(std::sync::Arc::new(|_, _| {}), cancel.clone());
    let seen = started.clone();
    let stopper = std::thread::spawn(move || {
        let t = std::time::Instant::now();
        while !seen.is_file() && t.elapsed() < std::time::Duration::from_secs(120) {
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        cancel.store(true, std::sync::atomic::Ordering::Relaxed);
        seen.is_file()
    });
    let t = std::time::Instant::now();
    let r = cppfilm::ensure_for(&cfg, &f, &rep);
    assert!(stopper.join().unwrap(), "the film's program never started drawing");
    assert!(r.is_err(), "{r:?}");
    assert!(t.elapsed() < std::time::Duration::from_secs(150), "stopped in {:?}", t.elapsed());
    assert!(cppfilm::stale(&cfg, &f), "a stopped build is not kept as the film's result");
    // the helper it started is gone too (or only waits to be reaped)
    #[cfg(unix)]
    {
        let pid = std::fs::read_to_string(&helper).expect("the film's helper did not start").trim().to_string();
        let alive = || {
            let o = std::process::Command::new("ps").args(["-o", "stat=", "-p", &pid]).output().unwrap();
            let st = String::from_utf8_lossy(&o.stdout).trim().to_string();
            !st.is_empty() && !st.starts_with('Z')
        };
        let t = std::time::Instant::now();
        while alive() && t.elapsed() < std::time::Duration::from_secs(5) {
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        assert!(!alive(), "the helper {pid} the film started still runs");
    }
    // the film's build lock is free again
    let lock = std::fs::OpenOptions::new().write(true).open(f.dir.join(".videohub/cpp/build.lock")).unwrap();
    lock.try_lock().expect("the build lock is still held");

    let _ = std::fs::remove_dir_all(&home);
}

fn copy_tree(from: &std::path::Path, to: &std::path::Path) {
    std::fs::create_dir_all(to).unwrap();
    for e in std::fs::read_dir(from).unwrap().flatten() {
        let t = to.join(e.file_name());
        if e.file_type().unwrap().is_dir() {
            copy_tree(&e.path(), &t);
        } else {
            std::fs::copy(e.path(), &t).unwrap();
        }
    }
}
