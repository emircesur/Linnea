//! a long run of frames (more than one browser's share) comes back complete, and no browser profile
//! is left on disk afterwards. Needs Edge or Chrome on the computer; skipped when there is none.
use linnea_core::config::{data_dir, Config};
use linnea_core::film::{self, Film};

const PAGE: &str = r##"<!doctype html><html><body style="margin:0">
<canvas id="c" width="96" height="96"></canvas>
<script>
const g = document.getElementById("c").getContext("2d");
window.renderOut = t => {
  g.fillStyle = `hsl(${(t * 36) % 360}, 80%, 50%)`;
  g.fillRect(0, 0, 96, 96);
  g.fillStyle = "#fff";
  g.font = "20px sans-serif";
  g.fillText(t.toFixed(2), 8, 52);
};
window.renderOut(0);
window.READY = true;
</script></body></html>"##;

#[test]
fn many_frames_in_a_row_and_no_profiles_left() {
    let home = std::env::temp_dir().join(format!("linnea-test-frames-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    std::env::set_var("LINNEA_HOME", &home);
    let cfg = Config::load();
    if linnea_core::cdp::find_browser(&cfg).is_none() {
        eprintln!("no Edge or Chrome here: skipped");
        return;
    }
    let dir = home.join("film");
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("index.html"), PAGE).unwrap();
    let f = Film { id: "ws-test".into(), dir: dir.clone() };

    // 300 frames in three calls: more than one browser's share, so the browser is replaced on the way
    let mut sizes = vec![];
    for call in 0..3 {
        let times: Vec<f64> = (0..100).map(|k| (call * 100 + k) as f64 / 30.0).collect();
        let files = film::frames(&cfg, &f, &times, 1.0).expect("frames");
        assert_eq!(files.len(), times.len());
        for p in &files {
            sizes.push(std::fs::metadata(p).expect("frame file").len());
        }
    }
    assert_eq!(sizes.len(), 300);
    assert!(sizes.iter().all(|&s| s > 500), "an empty frame came back: {:?}", sizes.iter().min());
    let a = std::fs::read(dir.join(".videohub/snaps/t0000.000.jpg")).unwrap();
    let b = std::fs::read(dir.join(".videohub/snaps/t0005.000.jpg")).unwrap();
    assert_ne!(a, b, "different seconds must draw different frames");

    film::close_pages();
    let left: Vec<_> = std::fs::read_dir(data_dir().join("browser")).map(|r| r.flatten().map(|e| e.file_name()).collect()).unwrap_or_default();
    assert!(left.is_empty(), "browser profiles left on disk: {left:?}");
    let _ = std::fs::remove_dir_all(&home);
}
