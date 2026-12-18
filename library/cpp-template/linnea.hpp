// linnea.hpp: write a Linnea film in C++.
//
// The film is a C++ program that draws every frame on a canvas with the same calls as an HTML canvas
// (fillRect, arc, fillText, drawImage, gradients...), and footage with drawVideo. Linnea compiles it, runs it once over the whole film
// and keeps what each frame drew (scene.json). The app then plays it live, the person clicks, drags,
// re-types, recolours and retimes every element by hand, and the same frames go to the renderer. Nothing
// here encodes video, opens windows or depends on any library: one header, the C++ standard library only.
//
//   #include "linnea.hpp"
//   using namespace linnea;
//
//   void setup(Film& film) {                      // once, before the first frame; W, H, FPS, DUR are set
//     film.scenes({{"Hook", 0, DUR * 0.5}, {"End", DUR * 0.5, DUR}});
//   }
//   void renderOut(Canvas& g, double t) {         // draws second t, as a pure function of t
//     g.bg("#121212");
//     g.el("title", {.label = "Title", .x = W / 2, .y = H / 2, .text = "Hello", .color = "#fff"}, [&](const Def& p) {
//       g.text(p.text, p.x, p.y, {.px = 96, .color = p.color, .alpha = ease::out(prog(t, 0, 0.8))});
//     });
//   }
//   LINNEA_FILM(setup, renderOut)
//
// RULE 1, never skipped: every visible thing (title, text, card, shape, drawing, character, prop) is drawn
// inside its own g.el(id, {.label, ...}, draw) with a readable English id and label. Only then is it a layer
// the person can select, move, resize, retime and re-type in Linnea. Anything drawn outside el() shows in the
// picture but not in the Layers panel (hub_live lists it under checks.not_editable). Only g.bg() may stay outside.
// RULE 2: the picture is a pure function of t: no clocks, no state carried from frame to frame, rand(seed)
// instead of rand(). Linnea draws frames in any order.
//
// Text: g.text() takes "\n" for more lines; textWidth(s, px, weight, family) and g.measureText(s) add up the glyph
// advances of a family loaded with film.font() (read from its font file): close, but an estimate, as kerning,
// ligatures and shaping are not applied, and a character the font lacks counts as its average width (the page may
// draw it with another font). For any other family, a rougher estimate. Leave a little room.
// globalAlpha inside an element is kept as a share of the element's own alpha, so the opacity the person gives it
// in Linnea multiplies it; the helpers' `alpha` multiplies the alpha in force. Each g.el() draws in a state of its
// own: what it sets (alpha, font, styles) ends with it, as on the page.
//
// Needs C++20 (designated initializers: {.label = ..., .x = ...} in this order: label, x, y, t0, t1, text, color).
#pragma once
#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <initializer_list>
#include <map>
#include <set>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

namespace linnea {

// The film's size, frame rate and length. Linnea passes them in (from the film's project), so they are
// right in setup() and renderOut(), never before.
inline double W = 1080, H = 1920, FPS = 30, DUR = 10;
inline constexpr double PI = 3.14159265358979323846;

// ---- helpers, the same as the JavaScript template's ---------------------------------------------------
inline double clamp(double x, double a = 0, double b = 1) { return x < a ? a : x > b ? b : x; }
inline double lerp(double a, double b, double k) { return a + (b - a) * k; }
// 0..1 between seconds a and b
inline double prog(double t, double a, double b) { return clamp((t - a) / (b - a)); }
namespace ease {
inline double out(double x) { x = clamp(x); return 1 - std::pow(1 - x, 3); }
inline double in(double x) { x = clamp(x); return x * x * x; }
inline double inOut(double x) { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - std::pow(-2 * x + 2, 3) / 2; }
inline double back(double x) { x = clamp(x); const double c = 1.7; return 1 + (c + 1) * std::pow(x - 1, 3) + c * std::pow(x - 1, 2); }
inline double sine(double x) { x = clamp(x); return -(std::cos(PI * x) - 1) / 2; }
}  // namespace ease
// seeded, 0..1: the same seed gives the same number in every frame
inline double rand(double s) { s = std::sin(s * 127.1 + 311.7) * 43758.5453; return s - std::floor(s); }
// The family text is written in unless a style names another: Inter when the film loads it (film.font), else the
// system's sans serif, as in a film written in JavaScript.
inline const std::string SANS = "Inter, \"Segoe UI\", system-ui, sans-serif";
// "800 96px Inter": a canvas font string
inline std::string font(double px, int weight = 700, const std::string& family = SANS) {
  char b[48];
  std::snprintf(b, sizeof b, "%d %ldpx ", weight, std::lround(px));
  return b + family;
}
// "rgba(r, g, b, a)" from 0..255 and 0..1
inline std::string rgba(double r, double g, double b, double a = 1) {
  char s[64];
  std::snprintf(s, sizeof s, "rgba(%ld, %ld, %ld, %g)", std::lround(clamp(r, 0, 255)), std::lround(clamp(g, 0, 255)), std::lround(clamp(b, 0, 255)), clamp(a));
  return s;
}

// ---- an element: what the person can click and edit in Linnea ----------------------------------------
// x, y: its pivot (it turns and grows about it). t0, t1: the seconds it is on screen (left out: Linnea
// takes the seconds it is drawn). text, color: what the person can re-type and recolour; draw with p.text
// and p.color so their edits show.
struct Def {
  std::string label;
  double x = NAN, y = NAN, t0 = NAN, t1 = NAN;
  std::string text;
  std::string color;
};

// ---- a library puppet (puppet_list, puppet_link): x, y its centre, states in the puppet's own seconds ----
struct Puppet {
  std::string use;
  double x = 0, y = 0, scale = 1, t0 = NAN, t1 = NAN;
  std::map<std::string, std::string> params;          // {"body", "#f2c14e"}
  std::vector<std::pair<std::string, double>> states;  // {{"write", 1.5}}
  std::string label;
};

struct Scene {
  std::string name;
  double t0, t1;
};

struct Stop {
  double at;
  std::string color;
};

// How g.drawVideo() puts footage in its box: cover (fills it, cut to fit), contain (all of it, bars left
// empty) or fill (stretched); loop: a time past the file's end starts it again.
struct VideoFit {
  std::string fit = "cover";
  bool loop = false;
};

// How g.text() writes: the same options as the JavaScript template's text().
struct TextStyle {
  double px = 96;
  int weight = 800;
  std::string color = "#fff";
  std::string align = "center";
  double alpha = 1;
  double rise = 0;
  std::string family = SANS;
  double lineHeight = 1.15;   // lines of a text with \n in it, in px sizes
};

namespace detail {
// Seconds and rates as they are (num rounds to 0.01, for coordinates): a bound of 0.066 s or 23.976 fps must
// select the same frames in the page as in the program.
inline std::string exact(double v) {
  if (!std::isfinite(v)) return "0";
  char b[40];
  std::snprintf(b, sizeof b, "%.17g", v);   // the same double back: 2 / 30. stays frame 2
  return b;
}
inline std::string num(double v) {
  if (!std::isfinite(v)) return "0";
  double r = std::round(v * 100) / 100;
  if (r == 0) return "0";
  char b[40];
  if (r == std::floor(r) && std::fabs(r) < 1e15) {
    std::snprintf(b, sizeof b, "%.0f", r);
  } else {
    std::snprintf(b, sizeof b, "%.2f", r);
    size_t n = std::strlen(b);
    while (n > 0 && b[n - 1] == '0') b[--n] = 0;
  }
  return b;
}
inline std::string str(const std::string& s) {
  std::string o = "\"";
  for (unsigned char c : s) {
    switch (c) {
      case '"': o += "\\\""; break;
      case '\\': o += "\\\\"; break;
      case '\n': o += "\\n"; break;
      case '\r': o += "\\r"; break;
      case '\t': o += "\\t"; break;
      default:
        if (c < 0x20) {
          char b[8];
          std::snprintf(b, sizeof b, "\\u%04x", c);
          o += b;
        } else {
          o += static_cast<char>(c);
        }
    }
  }
  return o + "\"";
}
// ---- text widths: Linnea reads the advance widths out of the film's font files (fonts/) for the program ----
struct FontMetrics {
  double upem = 1000, dflt = 500;
  std::unordered_map<uint32_t, double> adv;
};
struct Declared {
  std::string family, file;
  int weight;
  bool italic;
};
inline std::unordered_map<std::string, FontMetrics>& metrics() {
  static std::unordered_map<std::string, FontMetrics> m;
  return m;
}
inline std::vector<Declared>& declared() {
  static std::vector<Declared> d;
  return d;
}
inline std::string lower(std::string s) {
  for (auto& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  return s;
}
inline std::string trim(const std::string& s) {
  size_t a = s.find_first_not_of(" \t\"'"), b = s.find_last_not_of(" \t\"'");
  return a == std::string::npos ? "" : s.substr(a, b - a + 1);
}
// the file Linnea writes: "F <file>\t<units per em>\t<default advance>" then "A <code>:<advance> ..."
inline void loadMetrics(const std::string& path) {
  std::FILE* fp = std::fopen(path.c_str(), "rb");
  if (!fp) return;
  std::string all;
  char buf[65536];
  size_t n;
  while ((n = std::fread(buf, 1, sizeof buf, fp)) > 0) all.append(buf, n);
  std::fclose(fp);
  FontMetrics* cur = nullptr;
  size_t at = 0;
  while (at < all.size()) {
    size_t e = all.find('\n', at);
    if (e == std::string::npos) e = all.size();
    std::string line = all.substr(at, e - at);
    at = e + 1;
    if (line.size() > 2 && line[0] == 'F' && line[1] == ' ') {
      size_t t1 = line.find('\t', 2), t2 = t1 == std::string::npos ? t1 : line.find('\t', t1 + 1);
      if (t2 == std::string::npos) continue;
      cur = &metrics()[line.substr(2, t1 - 2)];
      cur->upem = std::atof(line.substr(t1 + 1, t2 - t1 - 1).c_str());
      cur->dflt = std::atof(line.substr(t2 + 1).c_str());
      if (!(cur->upem > 0)) cur->upem = 1000;
    } else if (cur && line.size() > 2 && line[0] == 'A' && line[1] == ' ') {
      const char* p = line.c_str() + 2;
      while (*p) {
        char* q = nullptr;
        unsigned long cp = std::strtoul(p, &q, 10);
        if (!q || *q != ':') break;
        double a = std::strtod(q + 1, &q);
        cur->adv[static_cast<uint32_t>(cp)] = a;
        p = q;
        while (*p == ' ') p++;
      }
    }
  }
}
inline std::vector<uint32_t> codepoints(const std::string& s) {
  std::vector<uint32_t> out;
  for (size_t i = 0; i < s.size();) {
    unsigned char c = static_cast<unsigned char>(s[i]);
    int len = c < 0x80 ? 1 : (c >> 5) == 6 ? 2 : (c >> 4) == 14 ? 3 : (c >> 3) == 30 ? 4 : 1;
    uint32_t cp = len == 1 ? c : len == 2 ? (c & 0x1F) : len == 3 ? (c & 0x0F) : (c & 0x07);
    for (int k = 1; k < len && i + k < s.size(); k++) cp = (cp << 6) | (static_cast<unsigned char>(s[i + k]) & 0x3F);
    out.push_back(cp);
    i += len;
  }
  return out;
}
// Width in px of one line of `s` in a canvas font string ("italic 800 96px Inter, sans-serif"): the sum of the glyph
// advances for a family the film loads with film.font() (no kerning or shaping; a missing character counts as the
// average width), a rougher estimate for any other.
inline double measure(const std::string& s, const std::string& fontString) {
  double px = 16;
  int weight = 400;
  bool italic = false;
  std::string families;
  size_t i = 0;
  while (i < fontString.size()) {
    while (i < fontString.size() && fontString[i] == ' ') i++;
    size_t e = fontString.find(' ', i);
    std::string tok = fontString.substr(i, e == std::string::npos ? std::string::npos : e - i);
    if (tok.size() > 2 && tok.compare(tok.size() - 2, 2, "px") == 0 && (std::isdigit(static_cast<unsigned char>(tok[0])) || tok[0] == '.')) {
      px = std::atof(tok.c_str());
      families = e == std::string::npos ? "" : fontString.substr(e + 1);
      break;
    }
    if (tok == "italic" || tok == "oblique") italic = true;
    else if (tok == "bold") weight = 700;
    else if (!tok.empty() && std::isdigit(static_cast<unsigned char>(tok[0]))) weight = std::atoi(tok.c_str());
    if (e == std::string::npos) break;
    i = e + 1;
  }
  const auto cps = codepoints(s);
  size_t from = 0;
  while (from <= families.size()) {
    size_t comma = families.find(',', from);
    std::string fam = lower(trim(families.substr(from, comma == std::string::npos ? std::string::npos : comma - from)));
    const Declared* best = nullptr;
    int bestScore = 1 << 30;
    for (const auto& d : declared()) {
      if (lower(d.family) != fam || !metrics().count(d.file)) continue;
      int score = std::abs(d.weight - weight) + (d.italic != italic ? 1000 : 0);
      if (score < bestScore) { bestScore = score; best = &d; }
    }
    if (best) {
      const FontMetrics& m = metrics()[best->file];
      double w = 0;
      for (uint32_t cp : cps) {
        auto it = m.adv.find(cp);
        w += it == m.adv.end() ? m.dflt : it->second;
      }
      return w * px / m.upem;
    }
    if (comma == std::string::npos) break;
    from = comma + 1;
  }
  return cps.size() * px * (weight >= 700 ? 0.58 : 0.53);   // a family Linnea cannot see: about 0.55 em a letter
}

inline std::string stops(const std::vector<Stop>& s) {
  std::string o = "[";
  for (size_t i = 0; i < s.size(); i++) o += (i ? ",[" : "[") + num(s[i].at) + "," + str(s[i].color) + "]";
  return o + "]";
}
inline std::string def(const Def& d) {
  std::string o = "{";
  auto add = [&](const char* k, const std::string& v) { o += (o.size() > 1 ? ",\"" : "\"") + std::string(k) + "\":" + v; };
  if (!d.label.empty()) add("label", str(d.label));
  if (std::isfinite(d.x)) add("x", num(d.x));
  if (std::isfinite(d.y)) add("y", num(d.y));
  if (std::isfinite(d.t0)) add("t0", exact(d.t0));
  if (std::isfinite(d.t1)) add("t1", exact(d.t1));
  if (!d.text.empty()) add("text", str(d.text));
  if (!d.color.empty()) add("color", str(d.color));
  return o + "}";
}

// Everything the film drew, frame by frame. A block is one list of canvas calls; the same block drawn in
// many frames (an element that does not move) is kept once.
struct Bake {
  std::vector<std::string> blocks, defs;
  std::unordered_map<std::string, int> blockIx, defIx;
  std::vector<int> frames;   // per frame: the block drawn outside every element
  struct El {
    std::string id;
    std::vector<std::vector<int>> runs;   // [first frame, frames, block, def]
    int first = -1, last = -1;
    bool explicitSpan = false;
  };
  std::vector<El> els;
  std::unordered_map<std::string, size_t> elIx;
  std::vector<Scene> scenes;
  std::set<std::string> images;
  std::set<std::string> videos;
  std::vector<std::vector<std::string>> fonts;   // family, file, weight, style
  int frame = 0;

  static int intern(std::vector<std::string>& list, std::unordered_map<std::string, int>& ix, const std::string& s) {
    auto it = ix.find(s);
    if (it != ix.end()) return it->second;
    int n = static_cast<int>(list.size());
    list.push_back(s);
    ix.emplace(s, n);
    return n;
  }
  El& el(const std::string& id) {
    auto it = elIx.find(id);
    if (it != elIx.end()) return els[it->second];
    elIx.emplace(id, els.size());
    El e;
    e.id = id;
    els.push_back(std::move(e));
    return els.back();
  }
  void drawn(const std::string& id, int block, int def, bool span) {
    El& e = el(id);
    if (span) e.explicitSpan = true;
    if (!e.runs.empty()) {
      auto& r = e.runs.back();
      if (r[0] + r[1] == frame && r[2] == block && r[3] == def) {
        r[1]++;
        e.last = frame;
        return;
      }
      if (r[0] + r[1] > frame) return;   // drawn twice in one frame: the first one counts
    }
    e.runs.push_back({frame, 1, block, def});
    if (e.first < 0) e.first = frame;
    e.last = frame;
  }
};
inline Bake& bake() {
  static Bake b;
  return b;
}
}  // namespace detail

// The width in px of one line of text: the sum of the glyph advances for a family the film loads with film.font()
// (Linnea reads its font file; no kerning or shaping, so an estimate), about 0.55 em a letter for any other.
inline double textWidth(const std::string& s, double px, int weight = 800, const std::string& family = SANS) {
  return detail::measure(s, font(px, weight, family));
}

// ---- the canvas: every call is kept for Linnea, which draws it on the page's real canvas ----------------
class Canvas {
 public:
  // state
  void save() {
    op("\"save\"");
    fonts_.push_back(fonts_.back());
    alphas_.push_back(alphas_.back());
  }
  void restore() {
    op("\"restore\"");
    if (fonts_.size() > 1) fonts_.pop_back();
    if (alphas_.size() > 1) alphas_.pop_back();
  }
  // transforms (angles in radians, as on a canvas)
  void translate(double x, double y) { op("\"translate\"," + n(x) + "," + n(y)); }
  void rotate(double a) { op("\"rotate\"," + n(a, 4)); }
  void scale(double x, double y) { op("\"scale\"," + n(x, 4) + "," + n(y, 4)); }
  void scale(double s) { scale(s, s); }
  void transform(double a, double b, double c, double d, double e, double f) { op("\"transform\"," + n(a, 4) + "," + n(b, 4) + "," + n(c, 4) + "," + n(d, 4) + "," + n(e) + "," + n(f)); }
  void setTransform(double a, double b, double c, double d, double e, double f) { op("\"setTransform\"," + n(a, 4) + "," + n(b, 4) + "," + n(c, 4) + "," + n(d, 4) + "," + n(e) + "," + n(f)); }
  void resetTransform() { op("\"resetTransform\""); }
  // styles
  void fillStyle(const std::string& c) { set("fillStyle", detail::str(c)); }
  void strokeStyle(const std::string& c) { set("strokeStyle", detail::str(c)); }
  void fillLinear(double x0, double y0, double x1, double y1, const std::vector<Stop>& s) { set("fillStyle", lin(x0, y0, x1, y1, s)); }
  void strokeLinear(double x0, double y0, double x1, double y1, const std::vector<Stop>& s) { set("strokeStyle", lin(x0, y0, x1, y1, s)); }
  void fillRadial(double x0, double y0, double r0, double x1, double y1, double r1, const std::vector<Stop>& s) { set("fillStyle", rad(x0, y0, r0, x1, y1, r1, s)); }
  void strokeRadial(double x0, double y0, double r0, double x1, double y1, double r1, const std::vector<Stop>& s) { set("strokeStyle", rad(x0, y0, r0, x1, y1, r1, s)); }
  void lineWidth(double w) { set("lineWidth", n(w)); }
  void lineCap(const std::string& v) { set("lineCap", detail::str(v)); }
  void lineJoin(const std::string& v) { set("lineJoin", detail::str(v)); }
  void miterLimit(double v) { set("miterLimit", n(v)); }
  // Kept as a share of the alpha the element started with, so the opacity the person gives an element in Linnea
  // multiplies whatever the code sets inside it (as `globalAlpha *= ...` would).
  void globalAlpha(double a) {
    a = clamp(a);
    alphas_.back() = a;
    if (base_ > 1e-6) op("\"ga\"," + n(a / base_, 4));
    else set("globalAlpha", n(a, 3));
  }
  double globalAlpha() const { return alphas_.back(); }
  void globalCompositeOperation(const std::string& v) { set("globalCompositeOperation", detail::str(v)); }
  void font(const std::string& f) {
    set("font", detail::str(f));
    fonts_.back() = f;
  }
  // The width of one line of text in the current font, like a canvas's measureText(s).width
  double measureText(const std::string& s) const { return detail::measure(s, fonts_.back()); }
  void textAlign(const std::string& v) { set("textAlign", detail::str(v)); }
  void textBaseline(const std::string& v) { set("textBaseline", detail::str(v)); }
  void letterSpacing(const std::string& v) { set("letterSpacing", detail::str(v)); }
  void shadowColor(const std::string& c) { set("shadowColor", detail::str(c)); }
  void shadowBlur(double v) { set("shadowBlur", n(v)); }
  void shadowOffsetX(double v) { set("shadowOffsetX", n(v)); }
  void shadowOffsetY(double v) { set("shadowOffsetY", n(v)); }
  void filter(const std::string& v) { set("filter", detail::str(v)); }
  void imageSmoothingEnabled(bool v) { set("imageSmoothingEnabled", v ? "true" : "false"); }
  void setLineDash(const std::vector<double>& d) {
    std::string a = "[";
    for (size_t i = 0; i < d.size(); i++) a += (i ? "," : "") + n(d[i]);
    op("\"setLineDash\"," + a + "]");
  }
  void lineDashOffset(double v) { set("lineDashOffset", n(v)); }
  // paths
  void beginPath() { op("\"beginPath\""); }
  void closePath() { op("\"closePath\""); }
  void moveTo(double x, double y) { op("\"moveTo\"," + n(x) + "," + n(y)); }
  void lineTo(double x, double y) { op("\"lineTo\"," + n(x) + "," + n(y)); }
  void quadraticCurveTo(double cx, double cy, double x, double y) { op("\"quadraticCurveTo\"," + n(cx) + "," + n(cy) + "," + n(x) + "," + n(y)); }
  void bezierCurveTo(double c1x, double c1y, double c2x, double c2y, double x, double y) { op("\"bezierCurveTo\"," + n(c1x) + "," + n(c1y) + "," + n(c2x) + "," + n(c2y) + "," + n(x) + "," + n(y)); }
  void arc(double x, double y, double r, double a0, double a1, bool ccw = false) { op("\"arc\"," + n(x) + "," + n(y) + "," + n(std::fabs(r)) + "," + n(a0, 4) + "," + n(a1, 4) + (ccw ? ",true" : "")); }
  void arcTo(double x1, double y1, double x2, double y2, double r) { op("\"arcTo\"," + n(x1) + "," + n(y1) + "," + n(x2) + "," + n(y2) + "," + n(std::fabs(r))); }
  void ellipse(double x, double y, double rx, double ry, double rot, double a0, double a1, bool ccw = false) { op("\"ellipse\"," + n(x) + "," + n(y) + "," + n(std::fabs(rx)) + "," + n(std::fabs(ry)) + "," + n(rot, 4) + "," + n(a0, 4) + "," + n(a1, 4) + (ccw ? ",true" : "")); }
  void rect(double x, double y, double w, double h) { op("\"rect\"," + n(x) + "," + n(y) + "," + n(w) + "," + n(h)); }
  void roundRect(double x, double y, double w, double h, double r) { op("\"roundRect\"," + n(x) + "," + n(y) + "," + n(w) + "," + n(h) + "," + n(std::max(0.0, r))); }
  void fill(const std::string& rule = "") { op(rule.empty() ? "\"fill\"" : "\"fill\"," + detail::str(rule)); }
  void stroke() { op("\"stroke\""); }
  void clip(const std::string& rule = "") { op(rule.empty() ? "\"clip\"" : "\"clip\"," + detail::str(rule)); }
  // drawing
  void fillRect(double x, double y, double w, double h) { op("\"fillRect\"," + n(x) + "," + n(y) + "," + n(w) + "," + n(h)); }
  void strokeRect(double x, double y, double w, double h) { op("\"strokeRect\"," + n(x) + "," + n(y) + "," + n(w) + "," + n(h)); }
  void clearRect(double x, double y, double w, double h) { op("\"clearRect\"," + n(x) + "," + n(y) + "," + n(w) + "," + n(h)); }
  void fillText(const std::string& s, double x, double y) { op("\"fillText\"," + detail::str(s) + "," + n(x) + "," + n(y)); }
  void fillText(const std::string& s, double x, double y, double maxWidth) { op("\"fillText\"," + detail::str(s) + "," + n(x) + "," + n(y) + "," + n(maxWidth)); }
  void strokeText(const std::string& s, double x, double y) { op("\"strokeText\"," + detail::str(s) + "," + n(x) + "," + n(y)); }
  // A picture from the film folder (pictures/cat.png), drawn at x, y in its own size, at w x h, or a part of it
  void drawImage(const std::string& src, double x, double y) { img(src, n(x) + "," + n(y)); }
  void drawImage(const std::string& src, double x, double y, double w, double h) { img(src, n(x) + "," + n(y) + "," + n(w) + "," + n(h)); }
  void drawImage(const std::string& src, double sx, double sy, double sw, double sh, double dx, double dy, double dw, double dh) {
    img(src, n(sx) + "," + n(sy) + "," + n(sw) + "," + n(sh) + "," + n(dx) + "," + n(dy) + "," + n(dw) + "," + n(dh));
  }
  // Footage from the film folder (footage/talk.mp4): the picture at second `at` of the file, in the box x, y,
  // w x h. `at` is yours to work out from t, so the film stays a function of t: t - 2.0 starts the file at the
  // film's second 2, (t - 2.0) * 0.5 + 10 plays it at half speed from its 10th second. Before 0 it shows the
  // first picture, past the end the last one (or loops). The page seeks the file to exactly that picture in
  // every frame of a render; its sound is not used (put the sound in the film's mix).
  void drawVideo(const std::string& src, double at, double x, double y, double w, double h, const VideoFit& o = {}) {
    detail::bake().videos.insert(src);
    op("\"vid\"," + detail::str(src) + "," + n(at, 6) + "," + n(x) + "," + n(y) + "," + n(w) + "," + n(h) + "," + detail::str(o.fit) + "," + (o.loop ? "true" : "false"));
  }

  // ---- the template's helpers ----
  // a scene's background that fills the frame: left out when Linnea renders with transparency
  void bg(const std::string& color) { op("\"bg\"," + detail::str(color)); }
  void text(const std::string& s, double x, double y, const TextStyle& st = {}) {
    save();
    globalAlpha(alphas_.back() * st.alpha);
    fillStyle(st.color);
    font(linnea::font(st.px, st.weight, st.family));
    textAlign(st.align);
    textBaseline("middle");
    // a text with line breaks: its lines centred on y, lineHeight apart
    std::vector<std::string> lines;
    size_t from = 0;
    for (;;) {
      size_t nl = s.find('\n', from);
      lines.push_back(s.substr(from, nl == std::string::npos ? std::string::npos : nl - from));
      if (nl == std::string::npos) break;
      from = nl + 1;
    }
    const double lh = st.px * st.lineHeight;
    if (lines.size() == 1) fillText(s, x, y + st.rise);
    else
      for (size_t i = 0; i < lines.size(); i++) fillText(lines[i], x, y + st.rise + (i - (lines.size() - 1) / 2.0) * lh);
    restore();
  }
  void rect(double x, double y, double w, double h, double r, const std::string& color, double alpha = 1) {
    save();
    globalAlpha(alphas_.back() * alpha);
    fillStyle(color);
    beginPath();
    roundRect(x, y, w, h, r);
    fill();
    restore();
  }
  void circle(double x, double y, double r, const std::string& color, double alpha = 1) {
    save();
    globalAlpha(alphas_.back() * alpha);
    fillStyle(color);
    beginPath();
    arc(x, y, r, 0, 2 * PI);
    fill();
    restore();
  }
  void line(double x0, double y0, double x1, double y1, const std::string& color, double width = 4) {
    save();
    strokeStyle(color);
    lineWidth(width);
    lineCap("round");
    beginPath();
    moveTo(x0, y0);
    lineTo(x1, y1);
    stroke();
    restore();
  }

  // ---- elements ----
  // An editable element: everything draw(p) paints moves, scales, turns, fades and retimes together in
  // Linnea. Call it every frame from the scene that shows it; outside def.t0..def.t1 it draws nothing.
  void el(const std::string& id, const Def& def, const std::function<void(const Def&)>& draw) {
    if (id.empty()) throw std::runtime_error("el(): the id is empty; give every element a readable English id");
    op("\"el\"," + detail::str(id));
    if (std::isfinite(def.t0) && t_ < def.t0) return;
    if (std::isfinite(def.t1) && t_ >= def.t1) return;
    std::vector<std::string> mine;
    auto* outer = cur_;
    // drawn in a state of its own (Linnea draws it inside save / restore): what it sets ends with it
    const double base0 = base_;
    const size_t level = alphas_.size();
    const double alpha0 = alphas_.back();
    const std::string font0 = fonts_.back();
    auto back = [&] {
      cur_ = outer;
      base_ = base0;
      alphas_.resize(level);
      alphas_.back() = alpha0;
      fonts_.resize(level);
      fonts_.back() = font0;
    };
    cur_ = &mine;
    base_ = alpha0;
    try {
      draw(def);
    } catch (...) {
      back();
      throw;
    }
    back();
    auto& b = detail::bake();
    int block = detail::Bake::intern(b.blocks, b.blockIx, join(mine));
    int d = detail::Bake::intern(b.defs, b.defIx, detail::def(def));
    b.drawn(id, block, d, std::isfinite(def.t0) || std::isfinite(def.t1));
  }
  void el(const std::string& id, const Def& def, const std::function<void()>& draw) {
    el(id, def, [&](const Def&) { draw(); });
  }
  // A library puppet, editable like any element plus its params and states (puppet_link copies it in first).
  void puppet(const std::string& id, const Puppet& p) {
    std::string o = "{\"use\":" + detail::str(p.use) + ",\"x\":" + n(p.x) + ",\"y\":" + n(p.y) + ",\"scale\":" + n(p.scale, 4);
    if (std::isfinite(p.t0)) o += ",\"t0\":" + detail::exact(p.t0);
    if (std::isfinite(p.t1)) o += ",\"t1\":" + detail::exact(p.t1);
    if (!p.label.empty()) o += ",\"label\":" + detail::str(p.label);
    if (!p.params.empty()) {
      o += ",\"params\":{";
      bool first = true;
      for (auto& [k, v] : p.params) {
        o += (first ? "" : ",") + detail::str(k) + ":" + param(v);
        first = false;
      }
      o += "}";
    }
    if (!p.states.empty()) {
      o += ",\"states\":[";
      for (size_t i = 0; i < p.states.size(); i++) o += (i ? "," : "") + std::string("{\"state\":") + detail::str(p.states[i].first) + ",\"t0\":" + n(p.states[i].second) + "}";
      o += "]";
    }
    op("\"puppet\"," + detail::str(id) + "," + o + "}");
  }

  // used by LINNEA_FILM
  void begin(double t) {
    t_ = t;
    top_.clear();
    cur_ = &top_;
    fonts_.assign(1, "10px sans-serif");
    alphas_.assign(1, 1.0);
    base_ = 1;
  }
  std::string end() { return join(top_); }
  double time() const { return t_; }

 private:
  std::vector<std::string> top_;
  std::vector<std::string>* cur_ = &top_;
  std::vector<std::string> fonts_{"10px sans-serif"};   // the font in force, per save() level (for measureText)
  std::vector<double> alphas_{1.0};   // globalAlpha per save() level
  double base_ = 1;                   // the alpha the element being recorded started with
  double t_ = 0;

  static std::string n(double v, int places = 2) {
    if (places <= 2) return detail::num(v);
    const double k = std::pow(10.0, places);
    double r = std::round(v * k) / k;
    if (!std::isfinite(r) || r == 0) return "0";
    char b[48];
    std::snprintf(b, sizeof b, "%.*f", places, r);
    size_t len = std::strlen(b);
    while (len > 0 && b[len - 1] == '0') b[--len] = 0;
    if (len > 0 && b[len - 1] == '.') b[--len] = 0;
    return b;
  }
  static std::string join(const std::vector<std::string>& v) {
    std::string o = "[";
    for (size_t i = 0; i < v.size(); i++) o += (i ? ",[" : "[") + v[i] + "]";
    return o + "]";
  }
  // a puppet's param: a JSON number as written ("3", "-0.5", "1e3"), true / false, anything else a text
  static std::string param(const std::string& v) {
    if (v == "true" || v == "false") return v;
    size_t i = 0;
    auto digits = [&] {
      size_t a = i;
      while (i < v.size() && std::isdigit(static_cast<unsigned char>(v[i]))) i++;
      return i - a;
    };
    if (i < v.size() && v[i] == '-') i++;
    size_t lead = i, k = digits();
    bool ok = k > 0 && !(k > 1 && v[lead] == '0');
    if (ok && i < v.size() && v[i] == '.') {
      i++;
      ok = digits() > 0;
    }
    if (ok && i < v.size() && (v[i] == 'e' || v[i] == 'E')) {
      i++;
      if (i < v.size() && (v[i] == '+' || v[i] == '-')) i++;
      ok = digits() > 0;
    }
    return ok && i == v.size() ? v : detail::str(v);
  }
  void op(const std::string& s) { cur_->push_back(s); }
  void set(const char* k, const std::string& v) { op("\"=\",\"" + std::string(k) + "\"," + v); }
  void img(const std::string& src, const std::string& rest) {
    detail::bake().images.insert(src);
    op("\"img\"," + detail::str(src) + "," + rest);
  }
  static std::string lin(double x0, double y0, double x1, double y1, const std::vector<Stop>& s) {
    return "{\"lin\":[" + n(x0) + "," + n(y0) + "," + n(x1) + "," + n(y1) + "],\"stops\":" + detail::stops(s) + "}";
  }
  static std::string rad(double x0, double y0, double r0, double x1, double y1, double r1, const std::vector<Stop>& s) {
    return "{\"rad\":[" + n(x0) + "," + n(y0) + "," + n(r0) + "," + n(x1) + "," + n(y1) + "," + n(r1) + "],\"stops\":" + detail::stops(s) + "}";
  }
};

// ---- the film as a whole (setup) ----
class Film {
 public:
  // the timeline's scenes, shown in Linnea and in every note
  void scenes(const std::vector<Scene>& s) { detail::bake().scenes = s; }
  // a font file in the film folder, loaded before the first frame: font("Inter", "fonts/Inter-ExtraBold.ttf", "800")
  void font(const std::string& family, const std::string& file, const std::string& weight = "400", const std::string& style = "normal") {
    detail::bake().fonts.push_back({family, file, weight, style});
    detail::declared().push_back({family, file, weight == "bold" ? 700 : weight == "normal" ? 400 : std::atoi(weight.c_str()), style == "italic" || style == "oblique"});
  }
  // a picture loaded before the first frame (drawImage loads the ones it draws by itself)
  void image(const std::string& src) { detail::bake().images.insert(src); }
  // footage loaded before the first frame (drawVideo loads the files it draws by itself)
  void video(const std::string& src) { detail::bake().videos.insert(src); }
};

namespace detail {
inline std::string arg(int argc, char** argv, const char* key, const char* def) {
  for (int i = 1; i + 1 < argc; i++)
    if (std::strcmp(argv[i], key) == 0) return argv[i + 1];
  return def;
}
inline int run(int argc, char** argv, void (*setup)(Film&), void (*render)(Canvas&, double)) {
  W = std::atof(arg(argc, argv, "--w", "1080").c_str());
  H = std::atof(arg(argc, argv, "--h", "1920").c_str());
  FPS = std::atof(arg(argc, argv, "--fps", "30").c_str());
  DUR = std::atof(arg(argc, argv, "--dur", "10").c_str());
  const std::string out = arg(argc, argv, "--out", "scene.json");
  loadMetrics(arg(argc, argv, "--metrics", ""));
  if (!(W > 0 && H > 0 && FPS > 0 && DUR > 0)) {
    std::fprintf(stderr, "linnea: --w, --h, --fps and --dur must be positive\n");
    return 2;
  }
  Bake& b = bake();
  Film film;
  Canvas g;
  try {
    if (setup) setup(film);
    const int frames = static_cast<int>(std::ceil(DUR * FPS - 1e-9));
    for (int f = 0; f < frames; f++) {
      b.frame = f;
      g.begin(f / FPS);
      render(g, f / FPS);
      b.frames.push_back(Bake::intern(b.blocks, b.blockIx, g.end()));
    }
  } catch (const std::exception& e) {
    std::fprintf(stderr, "linnea: the film stopped at frame %d (%.3f s): %s\n", b.frame, b.frame / FPS, e.what());
    return 3;
  }
  std::string o;
  o.reserve(1 << 20);
  o += "{\"linnea\":\"cpp-scene/1\",\"w\":" + num(W) + ",\"h\":" + num(H) + ",\"fps\":" + exact(FPS) + ",\"dur\":" + exact(DUR);
  o += ",\"scenes\":[";
  for (size_t i = 0; i < b.scenes.size(); i++) o += (i ? "," : "") + std::string("{\"name\":") + str(b.scenes[i].name) + ",\"t0\":" + exact(b.scenes[i].t0) + ",\"t1\":" + exact(b.scenes[i].t1) + "}";
  o += "],\"images\":[";
  bool first = true;
  for (auto& s : b.images) {
    o += (first ? "" : ",") + str(s);
    first = false;
  }
  o += "],\"videos\":[";
  first = true;
  for (auto& s : b.videos) {
    o += (first ? "" : ",") + str(s);
    first = false;
  }
  o += "],\"fonts\":[";
  for (size_t i = 0; i < b.fonts.size(); i++) o += (i ? "," : "") + std::string("{\"family\":") + str(b.fonts[i][0]) + ",\"src\":" + str(b.fonts[i][1]) + ",\"weight\":" + str(b.fonts[i][2]) + ",\"style\":" + str(b.fonts[i][3]) + "}";
  o += "],\"defs\":[";
  for (size_t i = 0; i < b.defs.size(); i++) o += (i ? "," : "") + b.defs[i];
  o += "],\"blocks\":[";
  for (size_t i = 0; i < b.blocks.size(); i++) o += (i ? ",\n" : "\n") + b.blocks[i];
  o += "],\n\"frames\":[";
  for (size_t i = 0; i < b.frames.size(); i++) o += (i ? "," : "") + std::to_string(b.frames[i]);
  o += "],\n\"els\":{";
  for (size_t i = 0; i < b.els.size(); i++) {
    const auto& e = b.els[i];
    o += (i ? ",\n" : "\n") + str(e.id) + ":{\"first\":" + std::to_string(e.first) + ",\"last\":" + std::to_string(e.last) + ",\"span\":" + (e.explicitSpan ? "true" : "false") + ",\"runs\":[";
    for (size_t j = 0; j < e.runs.size(); j++) {
      const auto& r = e.runs[j];
      o += (j ? ",[" : "[") + std::to_string(r[0]) + "," + std::to_string(r[1]) + "," + std::to_string(r[2]) + "," + std::to_string(r[3]) + "]";
    }
    o += "]}";
  }
  o += "}}\n";
  std::FILE* fp = std::fopen(out.c_str(), "wb");
  if (!fp) {
    std::fprintf(stderr, "linnea: cannot write %s\n", out.c_str());
    return 4;
  }
  const size_t wrote = std::fwrite(o.data(), 1, o.size(), fp);
  if (std::fclose(fp) != 0 || wrote != o.size()) {
    std::fprintf(stderr, "linnea: cannot write %s (disk full?)\n", out.c_str());
    return 4;
  }
  std::fprintf(stderr, "linnea: %zu frames, %zu elements, %zu blocks -> %s\n", b.frames.size(), b.els.size(), b.blocks.size(), out.c_str());
  return 0;
}
}  // namespace detail

}  // namespace linnea

// The film's main(): LINNEA_FILM(setup, renderOut), or LINNEA_FILM(nullptr, renderOut) without a setup.
#define LINNEA_FILM(setup, render) \
  int main(int argc, char** argv) { return ::linnea::detail::run(argc, argv, setup, render); }
