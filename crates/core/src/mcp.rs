//! MCP server over stdio (JSON-RPC 2.0, one message per line). stdout belongs to the protocol.
use crate::config::Config;
use crate::proc::Rep;
use crate::{modes, tools};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::io::{BufRead, Write};

const INSTRUCTIONS: &str = "Linnea is a local video and picture studio with three kinds of work. FILMS written as code (Linnea's film contract): hub_new_film makes a folder with index.html + film.js where window.renderOut(t) draws second t of the film on a fixed-size canvas, synchronously or by returning a promise, as a pure function of t (no Date.now, no carried state, no unseeded random); window.READY = true once assets load; window.VH_SCENES = [{name, t0, t1}] labels the timeline; sound goes in audio/mix.wav. RULE, never skipped: draw EVERY visible thing (titles, texts, cards, shapes, drawings, characters, animals, props) inside its own el(id, t, {label, x, y, t0, t1, ...}, draw) / KE.text / KE.puppet with a stable English id and label (see the template). Raw canvas drawing outside el() shows in the preview but NOT in the app's Layers panel or timeline, so the user cannot select, move or retime it; hub_live lists such drawings under checks.not_editable (and HTML / SVG over the canvas under checks.not_editable_html) and the film is not done until those lists are empty. To change what is on the frame without rewriting code, do what a drag in the app does: hub_elements lists every element and layer with its id, box and seconds; hub_edit film=… id=… moves (dx, dy or by: [x, y]), scales, turns, fades, hides, retimes (t0, t1), re-types, copies (copy=true) or deletes one, and the open app shows it at once. The user's edits sit in tweaks.json `edits` and must survive your rewrites (same ids). Reusable things (objects, characters, icons, animated props) belong in the puppet library: puppet_list first, puppet_save new ones (.ppet, or .rppet with animation states), puppet_link into the film and draw them with KE.puppet. Loop: write the code -> hub_live (it checks the page headless and shows it in the app) -> hub_frame to look at your own frames -> STOP and let the user review -> hub_notes (read images.crop first) -> fix -> hub_note_update status=fixed -> the preview reloads by itself. Sound: add every effect and music piece as its own clip with hub_sound_clip (sound=<library id> or file=, at=, gain=, apply=true), never mixed into audio/mix.wav, so the user can turn each up, down or off. Puppets a film keeps only for itself go to the library on hub_live. Languages: hub_lang_scan action=texts lists the film's texts by element id, hub_lang action=set lang=de texts={id: text} translates them, hub_lang_scan action=check lang=de finds texts that no longer fit. Never render: the user renders in the app when they are happy, and a partial render redoes only the chunks your fixed notes touch. C++ FILMS: whenever a video would be made in C++ (your own renderer or frame loop, raw frames piped to ffmpeg, OpenCV, Cairo, SFML…), do not write that program: hub_new_film code=cpp makes film.cpp with Linnea's one-header kit linnea.hpp, where renderOut(g, t) draws second t with the canvas calls (g.fillRect, g.arc, g.fillText, g.drawImage, g.fillLinear…; footage with g.drawVideo(\"footage/x.mp4\", t - start, x, y, w, h)) and every element goes through g.el(id, {.label, .x, .y, .t0, .t1, .text, .color}, [&](const Def& p) {...}) reading p.text and p.color. Library puppets go in with g.puppet(id, {.use = ...}) (puppet_link's KE.puppet line is the JavaScript form). Linnea compiles it (C++20), runs it over every frame, plays it live, lets the person edit every element by hand and renders it, so there is no main(), frame loop, encoder or ffmpeg call to write, and a small change is a hub_edit call instead of a rewrite. hub_live builds it first and returns compiler errors under checks.cpp (hub_cpp_build builds on its own); every other film tool works the same. LOOKS are the main presets for films and designs: `looks` lists 109 visual languages in fifteen families (hand-drawn, paper-craft, print, toon-vector, screen-science, dimensional, cinema, info, quiet-minimal, abstract, art-ancient, art-masters, art-modern, animation, video-grammar); `look name=…` gives one in full (palette, type, frame rate, technique, motion, signature, elements, avoid, check), the rules every look shares and the drawing kit window.LK (lookkit.js: line boil, draw-on strokes, hatching, halftone, paper, film damage, pixel buffers, flat-shaded 3D, painterly brush fields, mosaics, springs, typed text and counters, all pure of t); hub_new_film / design_new look=… or look_apply film=… look=… copies the kit and the look's fonts in (JavaScript films and designs; for a C++ film read `look name=…` and follow it by hand). When the person names a look or a style that is not a reel style, or asks for a film without one, pick the closest look and say which. DESIGNS are still pictures written as code the same way (posts, covers, thumbnails, banners, posters, carousels): design_sizes lists the sizes of the popular networks (instagram-post 1080x1080, instagram-portrait 1080x1350, instagram-story 1080x1920, youtube-thumbnail 1280x720, x-post, linkedin-post, pinterest-pin, open-graph…), design_new size=… pages=… makes index.html + design.js where window.renderOut(t) draws page floor(t) (page i is shown at t = i + 0.5) and every element goes through el(id, {label, ...}, draw) with ids unique across pages, so the person can move, resize, retype and recolour each one by hand. Every film tool works on a design (hub_live, hub_frame gives one picture per page, hub_elements, hub_edit, hub_2d, hub_notes, puppets, languages). design_post sets the caption, hashtags and alt text, design_pages the number of pages, design_resize makes the same design at another size (a post into a story). Loop: design_new -> write design.js -> hub_live -> hub_frame, look at it -> design_post -> STOP; the person finishes it and exports it (design_export, only when asked). FOOTAGE reels from a recording or a link: import -> transcribe -> clips_find / autocut / retakes -> style_apply -> beat_add -> snapshot. Every time in a footage reel is an ORIGINAL-recording second from `words`. Long tools return a job id: call hub_job (or job) with wait=true.";

/// What the agent is told at the start, for the mode it starts in: the full text, or (with compact or minimal results)
/// the same rules in fewer words, and a line naming the mode.
fn instructions(cfg: &Config) -> String {
    let mode = modes::profile(cfg);
    let mut s = if mode.detail() == "full" { INSTRUCTIONS.to_string() } else { SHORT_INSTRUCTIONS.to_string() };
    if mode.preset != modes::DEFAULT || !mode.changed.is_empty() {
        s.push_str(&format!(
            " MODE: {} ({}), set by the person in Linnea's Settings > Modes{}. `mode` shows what it changes; `mode preset=…` changes it for this connection, only when the person asks.",
            mode.name(),
            mode.preset,
            if mode.changed.is_empty() { String::new() } else { format!(", with {} changed by hand", mode.changed.join(", ")) }
        ));
    }
    if mode.short_replies() {
        s.push_str(" The person chose short replies: answer them in one or two sentences, and say what you did, not how.");
    }
    s
}

const SHORT_INSTRUCTIONS: &str = "Linnea is a local video and picture studio. FILMS are code: hub_new_film makes index.html + film.js where window.renderOut(t) draws second t as a pure function of t (no Date.now, no carried state, no unseeded random); window.READY = true once assets load; window.VH_SCENES labels the timeline. RULE: draw every visible thing inside its own el(id, t, {label, x, y, t0, t1}, draw) / KE.text / KE.puppet with a stable English id; hub_live checks the page and lists drawings outside el() (checks.not_editable) and leftovers, and the film is not done until they are gone. Small changes are edits, not code: hub_elements, then hub_edit. Keep the user's edits (tweaks.json, same ids). Reuse the puppet library (puppet_list, puppet_link, puppet_save). Loop: write -> hub_live -> hub_frame (look at the sheet) -> STOP for the user's notes -> hub_notes -> fix -> hub_note_update status=fixed. Sounds: one hub_sound_clip each, never mixed in. Never render: the user renders in the app. C++ FILMS: making a video in C++? hub_new_film code=cpp (film.cpp + linnea.hpp: renderOut(g, t) with canvas calls, every element in g.el(id, {.label, ...}, draw), puppets with g.puppet); Linnea compiles, plays, lets the person edit and renders it, so write no main(), frame loop or ffmpeg pipe. hub_live returns compiler errors under checks.cpp. LOOKS (looks, look name=…) are the presets for films and designs (a C++ film follows one by hand). DESIGNS are still pictures as code: design_sizes, design_new, design.js with el() per element, hub_live, hub_frame, design_post, STOP. FOOTAGE reels: import -> transcribe -> clips_find / autocut / retakes -> style_apply -> beat_add -> snapshot; times are original-recording seconds from `words`. Long tools return a job id: hub_job (or job) wait=true.";

/// The settings in force for this connection: the saved ones, with the mode the agent switched to (if it did).
fn config_now(session: &Value) -> Config {
    let mut cfg = Config::load();
    if session.is_object() {
        cfg.0["mode"] = session.clone();
    }
    cfg
}

fn send(out: &mut std::io::Stdout, v: &Value) {
    let _ = writeln!(out, "{v}");
    let _ = out.flush();
}

pub fn serve() {
    let stdin = std::io::stdin();
    let mut out = std::io::stdout();
    // the mode this connection switched to with `mode` (null: the saved one), and the fix texts already sent
    let mut session = Value::Null;
    let mut seen: HashSet<String> = HashSet::new();
    for line in stdin.lock().lines().map_while(|l| l.ok()) {
        let Ok(msg) = serde_json::from_str::<Value>(line.trim()) else { continue };
        let id = msg.get("id").cloned();
        let method = msg["method"].as_str().unwrap_or("");
        let mut list_changed = false;
        let result: Result<Value, (i64, String)> = match method {
            "initialize" => Ok(json!({
                "protocolVersion": msg["params"]["protocolVersion"].as_str().unwrap_or("2025-06-18"),
                "capabilities": {"tools": {"listChanged": true}},
                "serverInfo": {"name": "linnea", "version": crate::VERSION},
                "instructions": instructions(&config_now(&session)),
            })),
            "ping" => Ok(json!({})),
            "tools/list" => {
                let mode = modes::profile(&config_now(&session));
                Ok(json!({"tools": tools::all().iter().filter(|t| !t.app_only && modes::tool_shown(&mode, t)).map(|t| {
                    let mut schema = t.schema();
                    // compact and minimal lists say less about each tool and each parameter
                    if mode.detail() != "full" {
                        if let Some(props) = schema["properties"].as_object_mut() {
                            for p in props.values_mut() {
                                if let Some(d) = p["description"].as_str() {
                                    p["description"] = json!(modes::short_desc(d, "minimal"));
                                }
                            }
                        }
                    }
                    json!({"name": t.name, "description": modes::short_desc(t.desc, mode.detail()), "inputSchema": schema})
                }).collect::<Vec<_>>()}))
            }
            "tools/call" => {
                let name = msg["params"]["name"].as_str().unwrap_or("");
                let args = msg["params"].get("arguments").cloned().unwrap_or(json!({}));
                let cfg = config_now(&session);
                let mode = modes::profile(&cfg);
                let res: anyhow::Result<Value> = if name == "mode" && args.as_object().map(|o| !o.is_empty()).unwrap_or(false) {
                    // the agent changes the mode for this connection; the saved mode stays the person's
                    // `reset` alone drops this connection's changes: back to the saved mode
                    let only_reset = args.as_object().map(|o| o.len() == 1).unwrap_or(false) && args["reset"].as_bool() == Some(true);
                    let next = if only_reset { Ok(Value::Null) } else { modes::apply(cfg.get("mode").unwrap_or(&Value::Null), &args) };
                    next.map(|m| {
                        let before = mode.tool_set().to_string();
                        session = m;
                        let now = config_now(&session);
                        list_changed = modes::profile(&now).tool_set() != before;
                        modes::describe(&now, session.is_object())
                    })
                } else if name == "mode" {
                    Ok(modes::describe(&cfg, session.is_object()))
                } else if tools::all().iter().any(|t| t.name == name && !t.app_only && !modes::tool_shown(&mode, t)) {
                    Err(anyhow::anyhow!("{name} is not in this mode's tool set ({}). Call `mode tools=all` to list every tool again.", mode.tool_set()))
                } else {
                    tools::call_with(&cfg, "agent", name, &args, true, Rep::none())
                };
                Ok(match res {
                    Ok(mut v) => {
                        modes::trim(name, &mut v, mode.detail(), &mut seen);
                        // Linnea's full answers stay as they always were; compact and minimal ones lose the spaces too
                        let text = if mode.detail() == "full" { serde_json::to_string_pretty(&v) } else { serde_json::to_string(&v) };
                        json!({"content": [{"type": "text", "text": text.unwrap_or_default()}], "isError": false})
                    }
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
        send(&mut out, &reply);
        // a new tool set: clients that follow the list ask for it again
        if list_changed {
            send(&mut out, &json!({"jsonrpc": "2.0", "method": "notifications/tools/list_changed"}));
        }
    }
}
