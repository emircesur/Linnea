//! MCP server over stdio (JSON-RPC 2.0, one message per line). stdout belongs to the protocol.
use crate::tools;
use serde_json::{json, Value};
use std::io::{BufRead, Write};

const INSTRUCTIONS: &str = "Linnea is a local video and picture studio with three kinds of work. FILMS written as code (Linnea's film contract): hub_new_film makes a folder with index.html + film.js where window.renderOut(t) draws second t of the film on a fixed-size canvas, synchronously or by returning a promise, as a pure function of t (no Date.now, no carried state, no unseeded random); window.READY = true once assets load; window.VH_SCENES = [{name, t0, t1}] labels the timeline; sound goes in audio/mix.wav. RULE, never skipped: draw EVERY visible thing (titles, texts, cards, shapes, drawings, characters, animals, props) inside its own el(id, t, {label, x, y, t0, t1, ...}, draw) / KE.text / KE.puppet with a stable English id and label (see the template). Raw canvas drawing outside el() shows in the preview but NOT in the app's Layers panel or timeline, so the user cannot select, move or retime it; hub_live lists such drawings under checks.not_editable (and HTML / SVG over the canvas under checks.not_editable_html) and the film is not done until those lists are empty. To change what is on the frame without rewriting code, do what a drag in the app does: hub_elements lists every element and layer with its id, box and seconds; hub_edit film=… id=… moves (dx, dy or by: [x, y]), scales, turns, fades, hides, retimes (t0, t1), re-types, copies (copy=true) or deletes one, and the open app shows it at once. The user's edits sit in tweaks.json `edits` and must survive your rewrites (same ids). Reusable things (objects, characters, icons, animated props) belong in the puppet library: puppet_list first, puppet_save new ones (.ppet, or .rppet with animation states), puppet_link into the film and draw them with KE.puppet. Loop: write the code -> hub_live (it checks the page headless and shows it in the app) -> hub_frame to look at your own frames -> STOP and let the user review -> hub_notes (read images.crop first) -> fix -> hub_note_update status=fixed -> the preview reloads by itself. Sound: add every effect and music piece as its own clip with hub_sound_clip (sound=<library id> or file=, at=, gain=, apply=true), never mixed into audio/mix.wav, so the user can turn each up, down or off. Puppets a film keeps only for itself go to the library on hub_live. Languages: hub_lang_scan action=texts lists the film's texts by element id, hub_lang action=set lang=de texts={id: text} translates them, hub_lang_scan action=check lang=de finds texts that no longer fit. Never render: the user renders in the app when they are happy, and a partial render redoes only the chunks your fixed notes touch. LOOKS are the main presets for films and designs: `looks` lists 109 visual languages in fifteen families (hand-drawn, paper-craft, print, toon-vector, screen-science, dimensional, cinema, info, quiet-minimal, abstract, art-ancient, art-masters, art-modern, animation, video-grammar); `look name=…` gives one in full (palette, type, frame rate, technique, motion, signature, elements, avoid, check), the rules every look shares and the drawing kit window.LK (lookkit.js: line boil, draw-on strokes, hatching, halftone, paper, film damage, pixel buffers, flat-shaded 3D, painterly brush fields, mosaics, springs, typed text and counters, all pure of t); hub_new_film / design_new look=… or look_apply film=… look=… copies the kit and the look's fonts in. When the person names a look or a style that is not a reel style, or asks for a film without one, pick the closest look and say which. DESIGNS are still pictures written as code the same way (posts, covers, thumbnails, banners, posters, carousels): design_sizes lists the sizes of the popular networks (instagram-post 1080x1080, instagram-portrait 1080x1350, instagram-story 1080x1920, youtube-thumbnail 1280x720, x-post, linkedin-post, pinterest-pin, open-graph…), design_new size=… pages=… makes index.html + design.js where window.renderOut(t) draws page floor(t) (page i is shown at t = i + 0.5) and every element goes through el(id, {label, ...}, draw) with ids unique across pages, so the person can move, resize, retype and recolour each one by hand. Every film tool works on a design (hub_live, hub_frame gives one picture per page, hub_elements, hub_edit, hub_2d, hub_notes, puppets, languages). design_post sets the caption, hashtags and alt text, design_pages the number of pages, design_resize makes the same design at another size (a post into a story). Loop: design_new -> write design.js -> hub_live -> hub_frame, look at it -> design_post -> STOP; the person finishes it and exports it (design_export, only when asked). FOOTAGE reels from a recording or a link: import -> transcribe -> clips_find / autocut / retakes -> style_apply -> beat_add -> snapshot. Every time in a footage reel is an ORIGINAL-recording second from `words`. Long tools return a job id: call hub_job (or job) with wait=true.";

pub fn serve() {
    let stdin = std::io::stdin();
    let mut out = std::io::stdout();
    for line in stdin.lock().lines().map_while(|l| l.ok()) {
        let Ok(msg) = serde_json::from_str::<Value>(line.trim()) else { continue };
        let id = msg.get("id").cloned();
        let method = msg["method"].as_str().unwrap_or("");
        let result: Result<Value, (i64, String)> = match method {
            "initialize" => Ok(json!({
                "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"),
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "linnea", "version": crate::VERSION},
                "instructions": INSTRUCTIONS,
            })),
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({"tools": tools::all().iter().filter(|t| !t.app_only).map(|t| json!({"name": t.name, "description": t.desc, "inputSchema": t.schema()})).collect::<Vec<_>>()})),
            "tools/call" => {
                let name = msg["params"]["name"].as_str().unwrap_or("");
                let args = msg["params"].get("arguments").cloned().unwrap_or(json!({}));
                Ok(match tools::call("agent", name, &args, true) {
                    Ok(v) => json!({"content": [{"type": "text", "text": serde_json::to_string_pretty(&v).unwrap_or_default()}], "isError": false}),
                    Err(e) => json!({"content": [{"type": "text", "text": format!("Error: {e}")}], "isError": true}),
                })
            }
            m if m.starts_with("notifications/") => continue,
            "resources/list" => Ok(json!({"resources": []})),
            "prompts/list" => Ok(json!({"prompts": []})),
            other => Err((-32601, format!("method not found: {other}"))),
        };
        let Some(id) = id else { continue };
        let reply = match result {
            Ok(r) => json!({"jsonrpc": "2.0", "id": id, "result": r}),
            Err((code, message)) => json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}}),
        };
        let _ = writeln!(out, "{reply}");
        let _ = out.flush();
    }
}
