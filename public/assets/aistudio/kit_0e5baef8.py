import colorsys
import math
import os
import random
import numpy as np
import skia
import soundfile as sf
from scipy.signal import butter, filtfilt

# ---------------------------------------------------------------------------
# Video constants & palette
# ---------------------------------------------------------------------------
W, H, FPS = 1080, 1920, 30
MOUTH_HZ = 100

INK = (24, 22, 27)
LW = 6.0

GOLD = "#F2C14E"
RED = "#D62828"
LIME = "#B8F04A"
CREAM = "#FFF6DC"
CYAN = "#55D6FF"
PURPLE = "#8A4FFF"
EMERALD = "#2FE082"
YELLOW = "#FFE45E"
SUN_RIM = "#FFF3D1"

_DAYLIGHT_RIM_ALIASES = frozenset({"#FFF4D6", "#FFF3D1", "#FFF5D6", "#FFF6DC"})

RHUBARB_CODES = frozenset({"A", "B", "C", "D", "E", "F", "G", "H", "X"})
_CLOSED_MOUTH_CODES = frozenset({"A", "X"})

FONT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fonts")


def _load_font(filename, fallback_family="Arial", bold=True):
    paths = [
        os.path.join(FONT_DIR, filename),
        os.path.expanduser(os.path.join("~/vid/fonts", filename)),
    ]
    for path in paths:
        if os.path.isfile(path):
            tf = skia.Typeface.MakeFromFile(path)
            if tf is not None:
                return tf
    style = skia.FontStyle.Bold() if bold else skia.FontStyle.Normal()
    return skia.Typeface.MakeFromName(fallback_family, style)


FONT_HAND = _load_font("CaveatBrush-Regular.ttf", "Comic Sans MS", True)
KALAM = _load_font("Kalam-Bold.ttf", "Segoe UI", True)
MARKER = _load_font("PermanentMarker-Regular.ttf", "Impact", True)


# ---------------------------------------------------------------------------
# Math, easing, deterministic micro-acting, 2.5D spring & 3D matrix helpers
# ---------------------------------------------------------------------------
def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def C(rgb, a=255):
    return skia.Color(
        int(clamp(rgb[0], 0, 255)),
        int(clamp(rgb[1], 0, 255)),
        int(clamp(rgb[2], 0, 255)),
        int(clamp(a, 0, 255)),
    )


def hx(h, a=255):
    h = h.lstrip("#")
    return C(
        (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)),
        a,
    )


def col(v, a=255):
    if isinstance(v, int):
        if a == 255:
            return v
        return (v & 0x00FFFFFF) | (int(clamp(a, 0, 255)) << 24)
    if isinstance(v, str):
        return hx(v, a)
    return C(v, a)


def line_weights(scale):
    """3-tier colored line-weight hierarchy calibrated to logical 1080p canvas units:
    - Outer silhouettes : ~3.8 px (3.6-4.0 px)
    - Inner shapes      : ~2.1 px (2.0-2.2 px)
    - Fine details      : ~1.25 px (1.1-1.4 px)
    Returned in character-local units (pre-divided by `scale`)."""
    inv_s = 1.0 / clamp(float(scale), 0.54, 2.30)
    lw_outer = clamp(3.8 * inv_s, 1.65, 6.8)
    lw_mid = clamp(2.1 * inv_s, 0.92, 3.8)
    lw_thin = clamp(1.25 * inv_s, 0.56, 2.2)
    return lw_outer, lw_mid, lw_thin


def _rim_stripe_width(scale, max_local=8.5):
    """Target crisp 5-7 px graphic rim-light stripe at 1080p logical scale, returned in local units."""
    return clamp(6.0 / clamp(float(scale), 0.55, 2.25), 2.7, float(max_local))


def _resolve_rim_color(fill_col, rim, a_day=212, a_aura=235):
    """Scene-aware bold graphic rim-light stripe color:
    - Classroom daylight (`rim is None` or warm default): warm sunlit golden afternoon tint
      (bright #FFF3D1 subtly harmonized with the outfit/skin, NEVER neon cyan!).
    - Active aura/power-up states (EMERALD, GOLD, violet, white, etc.): crisp high-contrast aura rim."""
    if rim is not None and not (isinstance(rim, str) and rim.upper() in _DAYLIGHT_RIM_ALIASES):
        return col(rim, a_aura)

    sun = col(SUN_RIM, 255)
    sr, sg, sb = (sun >> 16) & 0xFF, (sun >> 8) & 0xFF, sun & 0xFF
    if fill_col is None or isinstance(fill_col, skia.Paint):
        return C((sr, sg, sb), a_day)
    fc = col(fill_col, 255)
    fr, fg, fb = (fc >> 16) & 0xFF, (fc >> 8) & 0xFF, fc & 0xFF
    lum = (0.2126 * fr + 0.7152 * fg + 0.0722 * fb) / 255.0
    if lum > 0.78:
        return C((255, 252, 238), min(a_day + 18, 240))
    mix = 0.80 if lum < 0.35 else 0.72
    rr = int(round(sr * mix + min(fr + 48, 255) * (1.0 - mix)))
    gg = int(round(sg * mix + min(fg + 42, 255) * (1.0 - mix)))
    bb = int(round(sb * mix + min(fb + 24, 255) * (1.0 - mix)))
    return C((rr, gg, bb), a_day)


# ---------------------------------------------------------------------------
# Irotore Colored Line Art (KEPT — Line Boil COMPLETELY REMOVED)
# ---------------------------------------------------------------------------
_AUTO_INK_CACHE = {}


def auto_ink(fill_color):
    """Irotore colored line-art helper matching kit.py's packed 0xAARRGGBB color format."""
    if fill_color is None or isinstance(fill_color, skia.Paint):
        return col("#222838")

    c_int = col(fill_color)
    cached_col = _AUTO_INK_CACHE.get(c_int)
    if cached_col is not None:
        return cached_col

    a = (c_int >> 24) & 0xFF
    r = ((c_int >> 16) & 0xFF) / 255.0
    g = ((c_int >> 8) & 0xFF) / 255.0
    b = (c_int & 0xFF) / 255.0

    h, s, v = colorsys.rgb_to_hsv(r, g, b)

    if v < 0.24:
        out = C((20, 24, 40), a)
    elif s < 0.175:
        if v >= 0.70:
            out = C((34, 40, 56), a)
        else:
            nv = clamp(v * 0.40, 0.17, 0.25)
            nr, ng, nb = colorsys.hsv_to_rgb(0.625, 0.52, nv)
            out = C((int(round(nr * 255)), int(round(ng * 255)), int(round(nb * 255))), a)
    else:
        if 0.03 <= h <= 0.17:
            h_ink = max(0.032, h - 0.030)
        elif 0.17 < h < 0.50:
            h_ink = min(0.54, h + 0.025)
        elif 0.50 <= h <= 0.72:
            h_ink = min(0.70, h + 0.020)
        else:
            h_ink = h

        s_ink = clamp(s * 1.35 + 0.18, 0.45, 0.76)
        v_ink = clamp(v * 0.34, 0.18, 0.33)
        rr, gg, bb = colorsys.hsv_to_rgb(h_ink, s_ink, v_ink)
        out = C((int(round(rr * 255)), int(round(gg * 255)), int(round(bb * 255))), a)

    if len(_AUTO_INK_CACHE) < 1024:
        _AUTO_INK_CACHE[c_int] = out
    return out


def make_line_boil(frame_idx=0):
    """Line boil disabled — returns None so every vector outline is 100% smooth and rock-solid."""
    return None


def smooth_rhubarb_shape(sample_fn, t, dt_frame=1.0 / FPS):
    """Stateless 1-2 frame micro-flicker smoother for fluid anime lip-sync."""
    now = sample_fn(t)
    if now not in _CLOSED_MOUTH_CODES:
        return now

    p1 = sample_fn(t - dt_frame)
    n1 = sample_fn(t + dt_frame)

    if (p1 not in _CLOSED_MOUTH_CODES) and (n1 not in _CLOSED_MOUTH_CODES):
        return p1

    if p1 not in _CLOSED_MOUTH_CODES:
        n2 = sample_fn(t + 2.0 * dt_frame)
        if n2 not in _CLOSED_MOUTH_CODES:
            return p1

    if n1 not in _CLOSED_MOUTH_CODES:
        p2 = sample_fn(t - 2.0 * dt_frame)
        if p2 not in _CLOSED_MOUTH_CODES:
            return p2

    return now


def ease(u):
    u = clamp(u, 0.0, 1.0)
    return 0.5 - 0.5 * math.cos(math.pi * u)


def ease_out(u):
    u = clamp(u, 0.0, 1.0)
    return 1.0 - (1.0 - u) ** 3


def ease_out_cubic(u):
    u = clamp(u, 0.0, 1.0)
    return 1.0 - (1.0 - u) ** 3


def damped_spring(dt, decay=8.0, freq=45.0):
    if dt <= 0.0:
        return 0.0
    return math.exp(-float(decay) * float(dt)) * math.sin(float(freq) * float(dt))


def spring_follow(t, freq=14.0, lag_frames=3.0, amp=1.0):
    dt_lag = float(lag_frames) / float(FPS)
    t_del = max(0.0, float(t) - dt_lag)
    return amp * (math.sin(t_del * freq) + 0.35 * math.cos(t_del * freq * 1.7))


def pop(u):
    if u <= 0.0:
        return 0.0
    if u >= 1.0:
        return 1.0
    if u < 0.6:
        return 1.15 * ease_out(u / 0.6)
    return 1.15 - 0.15 * ease((u - 0.6) / 0.4)


def back(u, k=1.9):
    u = clamp(u, 0.0, 1.0) - 1.0
    return 1.0 + (k + 1.0) * (u ** 3) + k * (u ** 2)


def lerp(a, b, k):
    return a + (b - a) * k


def K(t, t0, d):
    if d <= 0.0:
        return 1.0 if t >= t0 else 0.0
    return clamp((t - t0) / d, 0.0, 1.0)


def blink(t, period=3.4, phase=0.0):
    """Crisp 2-frame deterministic blink."""
    return ((float(t) + float(phase)) % float(period)) < (2.0 / float(FPS))


def char_blink(t, cid="", phase_offset=0.0):
    """Deterministic 2-frame natural anime blink every ~3.0-4.2s, staggered cleanly by character ID."""
    h = sum((i + 1) * ord(ch) for i, ch in enumerate(str(cid)))
    period = 3.0 + ((h % 13) / 12.0) * 1.2
    phase = ((h * 0.41) % period) + float(phase_offset)
    return ((float(t) + phase) % period) < (2.0 / float(FPS))


def eyes_lead_pupil(t, t_turn_start, turn_dir=1.0, lead_sec=0.14, settle_sec=0.22):
    """Subtle 'eyes lead the head' pupil dart right before and during a head turn."""
    dt = float(t) - float(t_turn_start)
    if dt < -lead_sec or dt > settle_sec:
        return 0.0
    if dt < 0.0:
        u = ease_out(1.0 + dt / max(lead_sec, 1e-3))
        return float(turn_dir) * 0.72 * u
    u = 1.0 - ease(dt / max(settle_sec, 1e-3))
    return float(turn_dir) * 0.72 * u


def make_poly_to_poly_matrix(src_quad, dst_quad):
    m = skia.Matrix()
    try:
        s_pts = [skia.Point(float(x), float(y)) for x, y in src_quad]
        d_pts = [skia.Point(float(x), float(y)) for x, y in dst_quad]
        if m.setPolyToPoly(s_pts, d_pts):
            return m
    except Exception:
        pass

    A = []
    B = []
    for (x, y), (u, v) in zip(src_quad, dst_quad):
        A.append([x, y, 1.0, 0.0, 0.0, 0.0, -u * x, -u * y])
        A.append([0.0, 0.0, 0.0, x, y, 1.0, -v * x, -v * y])
        B.append(u)
        B.append(v)
    try:
        h = np.linalg.solve(np.asarray(A, dtype=np.float64), np.asarray(B, dtype=np.float64))
        return skia.Matrix.MakeAll(
            float(h[0]), float(h[1]), float(h[2]),
            float(h[3]), float(h[4]), float(h[5]),
            float(h[6]), float(h[7]), 1.0,
        )
    except Exception:
        return m


def project_3d_quad(cx, cy, w, h, rx_deg, ry_deg, rz_deg, focal=520.0):
    rx = math.radians(rx_deg)
    ry = math.radians(ry_deg)
    rz = math.radians(rz_deg)
    cx_r, sx_r = math.cos(rx), math.sin(rx)
    cy_r, sy_r = math.cos(ry), math.sin(ry)
    cz_r, sz_r = math.cos(rz), math.sin(rz)

    corners = [(-w * 0.5, -h * 0.5), (w * 0.5, -h * 0.5), (w * 0.5, h * 0.5), (-w * 0.5, h * 0.5)]
    dst = []
    for x0, y0 in corners:
        y1, z1 = y0 * cx_r, y0 * sx_r
        x1 = x0
        x2 = x1 * cy_r + z1 * sy_r
        z2 = -x1 * sy_r + z1 * cy_r
        y2 = y1
        x3 = x2 * cz_r - y2 * sz_r
        y3 = x2 * sz_r + y2 * cz_r
        z3 = clamp(z2, -focal * 0.7, focal * 0.7)
        sc = focal / (focal - z3)
        dst.append((cx + x3 * sc, cy + y3 * sc))
    return corners, dst


def draw_3d_tumbled_card(c, cx, cy, w, h, rx_deg, ry_deg, rz_deg, draw_local_fn, focal=520.0):
    src_q, dst_q = project_3d_quad(cx, cy, w, h, rx_deg, ry_deg, rz_deg, focal=focal)
    mat = make_poly_to_poly_matrix(src_q, dst_q)
    c.save()
    c.concat(mat)
    draw_local_fn(c)
    c.restore()


# ---------------------------------------------------------------------------
# Paint, shader & primitive helpers
# ---------------------------------------------------------------------------
def radial(cx, cy, r, colors, pos=None):
    return skia.GradientShader.MakeRadial(
        center=(float(cx), float(cy)),
        radius=max(float(r), 1e-3),
        colors=colors,
        positions=pos,
    )


def linear(x0, y0, x1, y1, colors, pos=None):
    return skia.GradientShader.MakeLinear(
        points=[(float(x0), float(y0)), (float(x1), float(y1))],
        colors=colors,
        positions=pos,
    )


def fp(v, a=255, blur=0.0, blend=None):
    p = skia.Paint(AntiAlias=True, Color=col(v, a))
    if blur > 0.0:
        p.setMaskFilter(skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, float(blur)))
    if blend is not None:
        p.setBlendMode(blend)
    return p


def sp(shader, blend=None, blur=0.0, alpha=1.0):
    p = skia.Paint(AntiAlias=True)
    p.setShader(shader)
    if alpha < 1.0:
        p.setAlphaf(clamp(alpha, 0.0, 1.0))
    if blend is not None:
        p.setBlendMode(blend)
    if blur > 0.0:
        p.setMaskFilter(skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, float(blur)))
    return p


def ink(w=LW, v=INK, a=255, boil=None):
    p = skia.Paint(AntiAlias=True, Color=col(v, a))
    p.setStyle(skia.Paint.kStroke_Style)
    p.setStrokeWidth(float(w))
    p.setStrokeCap(skia.Paint.kRound_Cap)
    p.setStrokeJoin(skia.Paint.kRound_Join)
    return p


def save_alpha(c, alpha):
    p = skia.Paint()
    p.setAlphaf(clamp(float(alpha), 0.0, 1.0))
    c.saveLayer(None, p)


def path_poly(pts, close=True):
    p = skia.Path()
    if not pts:
        return p
    p.moveTo(float(pts[0][0]), float(pts[0][1]))
    for q in pts[1:]:
        p.lineTo(float(q[0]), float(q[1]))
    if close:
        p.close()
    return p


def shape(c, path, fill, w=LW, v=INK, boil=None):
    if fill is not None:
        c.drawPath(path, fill if isinstance(fill, skia.Paint) else fp(fill))
    if w:
        c.drawPath(path, ink(w, v))


def rect(c, x0, y0, x1, y1, fill, w=LW, r=0.0, v=INK, boil=None):
    p = skia.Path()
    rc = skia.Rect(float(x0), float(y0), float(x1), float(y1))
    if r > 0.0:
        p.addRRect(skia.RRect.MakeRectXY(rc, float(r), float(r)))
    else:
        p.addRect(rc)
    shape(c, p, fill, w, v)
    return p


def circ(c, x, y, r, fill, w=LW, v=INK, boil=None):
    p = skia.Path()
    p.addCircle(float(x), float(y), float(r))
    shape(c, p, fill, w, v)
    return p


def oval(c, x0, y0, x1, y1, fill, w=LW, v=INK, boil=None):
    p = skia.Path()
    p.addOval(skia.Rect(float(x0), float(y0), float(x1), float(y1)))
    shape(c, p, fill, w, v)
    return p


def line(c, x0, y0, x1, y1, w=LW, v=INK, a=255, boil=None):
    c.drawLine(float(x0), float(y0), float(x1), float(y1), ink(w, v, a))


def poly(c, pts, fill, w=LW, v=INK, close=True, boil=None):
    p = path_poly(pts, close=close)
    shape(c, p, fill, w, v)
    return p


def text_w(s, size, font=None):
    return skia.Font(font or KALAM, float(size)).measureText(s)


def label(
    c,
    s,
    x,
    y,
    size,
    color,
    font=None,
    align="left",
    stroke=0.0,
    stroke_col=INK,
    skew=-0.12,
    alpha=1.0,
    rot=0.0,
):
    f = skia.Font(font or KALAM, float(size))
    w = f.measureText(s)
    if align == "center":
        ox = -w / 2.0
    elif align == "right":
        ox = -w
    else:
        ox = 0.0
    c.save()
    c.translate(float(x), float(y))
    if rot:
        c.rotate(float(rot))
    if skew:
        c.skew(float(skew), 0.0)
    if stroke:
        c.drawString(s, ox, 0.0, f, ink(stroke, stroke_col, 255 * alpha))
    c.drawString(s, ox, 0.0, f, fp(color, 255 * alpha))
    c.restore()
    return w


# ---------------------------------------------------------------------------
# Anime Comedy Shorthand Overlay Helpers (Reusable in kit.py & scenes.py)
# ---------------------------------------------------------------------------
def draw_sweatdrop(c, x, y, size=1.0, progress=0.0, lw=2.2):
    """Crisp translucent cel-shaded anime sweatdrop with glossy white highlight."""
    sc = float(size)
    slide = 34.0 * (float(progress) % 1.0)
    sx0 = float(x)
    sy0 = float(y) + slide * sc

    d = skia.Path()
    d.moveTo(sx0, sy0 - 20.0 * sc)
    d.cubicTo(sx0 + 12.0 * sc, sy0 - 2.0 * sc, sx0 + 11.5 * sc, sy0 + 12.0 * sc, sx0, sy0 + 12.0 * sc)
    d.cubicTo(sx0 - 11.5 * sc, sy0 + 12.0 * sc, sx0 - 12.0 * sc, sy0 - 2.0 * sc, sx0, sy0 - 20.0 * sc)
    d.close()

    c.drawPath(d, fp("#7EC6F2", 225))
    c.save()
    c.clipPath(d, doAntiAlias=True)
    c.drawOval(
        skia.Rect(sx0 - 7.0 * sc, sy0 - 10.0 * sc, sx0 + 1.5 * sc, sy0 + 4.0 * sc),
        fp("#E6F7FF", 235),
    )
    c.drawOval(
        skia.Rect(sx0 - 6.0 * sc, sy0 + 4.0 * sc, sx0 + 10.0 * sc, sy0 + 14.0 * sc),
        fp("#4B94CA", 175),
    )
    c.restore()
    c.drawPath(d, ink(lw, auto_ink("#4B94CA")))


def draw_anger_vein(c, x, y, size=1.0, pulse_t=0.0, lw=2.2):
    """Classic 4-corner pulsing red anime anger cross-vein with clean white halo edge."""
    sc = float(size) * (1.0 + 0.14 * math.sin(float(pulse_t) * 14.0))
    c.save()
    c.translate(float(x), float(y))
    c.scale(sc, sc)
    for rx, ry in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        vp = skia.Path()
        vp.moveTo(rx * 14.5, ry * 3.2)
        vp.quadTo(rx * 3.2, ry * 3.2, rx * 3.2, ry * 14.5)
        c.drawPath(vp, ink(lw * 1.9, "#FFF6EC", 215))
        c.drawPath(vp, ink(lw * 1.15, "#C8222B"))
    c.restore()


def draw_dread_lines(c, x0, y0, x1, y1, intensity=1.0, seed=7, count=14):
    """Classic anime vertical gloom / dread lines fading downward cleanly."""
    inten = clamp(float(intensity), 0.0, 1.0)
    if inten <= 0.02:
        return
    rng = random.Random(seed)
    span_x = float(x1) - float(x0)
    span_y = float(y1) - float(y0)
    for i in range(int(count)):
        u = (i + 0.35 + rng.uniform(-0.22, 0.22)) / float(max(count, 1))
        lx = float(x0) + span_x * clamp(u, 0.02, 0.98)
        ly0 = float(y0) + rng.uniform(0.0, span_y * 0.14)
        ly1 = ly0 + span_y * rng.uniform(0.55, 0.94)
        w = rng.uniform(1.6, 3.8)
        sh = linear(
            lx, ly0, lx, ly1,
            [C((18, 16, 40), int(205 * inten)), C((24, 22, 54), int(120 * inten)), C((24, 22, 54), 0)],
            [0.0, 0.55, 1.0],
        )
        p = skia.Paint(AntiAlias=True)
        p.setStyle(skia.Paint.kStroke_Style)
        p.setStrokeWidth(w)
        p.setStrokeCap(skia.Paint.kRound_Cap)
        p.setShader(sh)
        c.drawLine(lx, ly0, lx, ly1, p)


def draw_eye_shadow_band(c, head_path, R, intensity=0.85, pitch_px=0.0):
    """Classic anime dramatic upper-brow / eye shadow band + vertical gloom hatching clipped inside head."""
    inten = clamp(float(intensity), 0.0, 1.0)
    if inten <= 0.02:
        return
    c.save()
    c.clipPath(head_path, doAntiAlias=True)
    band_bot = 14.0 + float(pitch_px) * 0.85
    c.drawRect(
        skia.Rect(-R - 8.0, -R - 8.0, R + 8.0, band_bot - 10.0),
        fp((18, 16, 44), int(138 * inten)),
    )
    c.drawRect(
        skia.Rect(-R - 8.0, band_bot - 10.0, R + 8.0, band_bot + 4.0),
        fp((22, 20, 52), int(78 * inten)),
    )
    draw_dread_lines(
        c,
        -R + 10.0,
        -R + 8.0,
        R - 10.0,
        band_bot + 16.0,
        intensity=inten * 0.88,
        seed=41,
        count=13,
    )
    c.restore()


# ---------------------------------------------------------------------------
# Offscreen image cache
# ---------------------------------------------------------------------------
_IMAGE_CACHE = {}


def cached(name, draw_fn, w=W, h=H, pad_x=0, pad_y=0):
    if name not in _IMAGE_CACHE:
        surf = skia.Surface(int(w + pad_x * 2), int(h + pad_y * 2))
        cc = surf.getCanvas()
        cc.clear(C((0, 0, 0), 0))
        if pad_x or pad_y:
            cc.translate(float(pad_x), float(pad_y))
        draw_fn(cc)
        _IMAGE_CACHE[name] = surf.makeImageSnapshot()
    return _IMAGE_CACHE[name]


def clear_cache():
    _IMAGE_CACHE.clear()


# ---------------------------------------------------------------------------
# Lighting, grading, 9:16-safe vignette & anime impact VFX
# ---------------------------------------------------------------------------
def night(c, lights, ambient="#4C5CA0"):
    p = skia.Paint()
    p.setBlendMode(skia.BlendMode.kMultiply)
    c.saveLayer(None, p)
    c.drawPaint(fp(ambient))
    for item in lights:
        kind = item[0]
        if kind == "pool":
            _, x, y, r, a = item
            sh = radial(
                x,
                y,
                r,
                [C((0, 0, 0), 255 * a), C((0, 0, 0), 255 * a * 0.72), C((0, 0, 0), 0)],
                [0.0, 0.5, 1.0],
            )
            c.drawCircle(float(x), float(y), float(r), sp(sh, blend=skia.BlendMode.kDstOut))
        elif kind == "oval":
            _, x, y, rx, ry, a = item
            c.save()
            c.translate(float(x), float(y))
            c.scale(1.0, float(ry) / max(float(rx), 1e-3))
            sh = radial(
                0.0,
                0.0,
                rx,
                [C((0, 0, 0), 255 * a), C((0, 0, 0), 255 * a * 0.7), C((0, 0, 0), 0)],
                [0.0, 0.55, 1.0],
            )
            c.drawCircle(0.0, 0.0, float(rx), sp(sh, blend=skia.BlendMode.kDstOut))
            c.restore()
        elif kind == "path":
            _, path, a, blur = item
            c.drawPath(path, fp((0, 0, 0), 255 * a, blur=blur, blend=skia.BlendMode.kDstOut))
    c.restore()


def add_light(c, x, y, r, v, a):
    sh = radial(
        x,
        y,
        r,
        [col(v, a), col(v, a * 0.38), col(v, 0)],
        [0.0, 0.5, 1.0],
    )
    c.drawCircle(float(x), float(y), float(r), sp(sh, blend=skia.BlendMode.kPlus))


def cone_path(x, y, top_w, bot_w, length, lean=0.0):
    return path_poly(
        [
            (x - top_w / 2.0, y),
            (x + top_w / 2.0, y),
            (x + lean + bot_w / 2.0, y + length),
            (x + lean - bot_w / 2.0, y + length),
        ],
        close=True,
    )


def blur_begin(c, sigma):
    p = skia.Paint()
    p.setImageFilter(skia.ImageFilters.Blur(float(sigma), float(sigma)))
    c.saveLayer(None, p)


def vignette(c, strength=0.22, inner=0.56):
    if strength <= 0.0:
        return
    c.save()
    c.translate(W / 2.0, H / 2.0)
    c.scale(1.0, float(H) / float(W))
    rad = W * 0.80
    sh = radial(
        0.0,
        0.0,
        rad,
        [C((0, 0, 0), 0), C((0, 0, 0), 0), C((4, 6, 18), 255 * strength)],
        [0.0, inner, 1.0],
    )
    c.drawRect(skia.Rect(-W, -W, W, W), sp(sh))
    c.restore()


def _sat_matrix(s, contrast, lift):
    lr, lg, lb = 0.2126, 0.7152, 0.0722
    m = [
        lr * (1 - s) + s, lg * (1 - s), lb * (1 - s),
        lr * (1 - s), lg * (1 - s) + s, lb * (1 - s),
        lr * (1 - s), lg * (1 - s), lb * (1 - s) + s,
    ]
    out = []
    for r in range(3):
        out += [m[r * 3 + i] * contrast for i in range(3)] + [0.0, lift]
    return out + [0.0, 0.0, 0.0, 1.0, 0.0]


GRADE_CF = skia.ColorFilters.Matrix(_sat_matrix(0.98, 1.01, 0.01))
THRESH_CF = skia.ColorFilters.Matrix(
    [
        1.65, 0.0, 0.0, 0.0, -0.76,
        0.0, 1.65, 0.0, 0.0, -0.76,
        0.0, 0.0, 1.65, 0.0, -0.76,
        0.0, 0.0, 0.0, 1.0, 0.0,
    ]
)


def finish(surf, bloom=0.20, sigma=20.0):
    c = surf.getCanvas()
    img = surf.makeImageSnapshot()
    c.clear(C((0, 0, 0)))
    p = skia.Paint()
    p.setColorFilter(GRADE_CF)
    c.drawImage(img, 0, 0, skia.SamplingOptions(), p)
    if bloom > 0.0:
        b = skia.Paint()
        b.setImageFilter(
            skia.ImageFilters.Blur(
                float(sigma),
                float(sigma),
                skia.TileMode.kClamp,
                skia.ImageFilters.ColorFilter(THRESH_CF),
            )
        )
        b.setBlendMode(skia.BlendMode.kScreen)
        b.setAlphaf(float(bloom))
        c.drawImage(img, 0, 0, skia.SamplingOptions(), b)


def speed_lines(c, cx=W / 2.0, cy=H / 2.0, seed=1, count=95, line_col=(18, 16, 24), bg=None, inner_r=260.0):
    if bg is not None:
        c.drawRect(skia.Rect(0, 0, W, H), fp(bg))
    rng = random.Random(seed)
    for _ in range(count):
        ang = rng.uniform(0.0, math.tau)
        r0 = rng.uniform(inner_r, inner_r + 220.0)
        r1 = 1600.0
        w = rng.uniform(3.0, 14.0)
        x0 = cx + r0 * math.cos(ang)
        y0 = cy + r0 * 1.18 * math.sin(ang)
        x1 = cx + r1 * math.cos(ang)
        y1 = cy + r1 * 1.18 * math.sin(ang)
        c.drawLine(x0, y0, x1, y1, ink(w, line_col))


def draw_embers(c, t, color=EMERALD, count=34, seed=7, speed=180.0, y_min=0, y_max=H):
    rng = random.Random(seed)
    span = float(y_max - y_min)
    for _ in range(count):
        x0 = rng.uniform(30, W - 30)
        y0 = rng.uniform(0, span)
        r = rng.uniform(3.0, 9.5)
        spd = speed * rng.uniform(0.6, 1.55)
        ph = rng.uniform(0.0, math.tau)
        yy = y_max - ((y0 + t * spd) % span)
        xx = x0 + math.sin(t * 2.8 + ph) * 26.0
        alpha = 140 + 90 * math.sin(t * 6.0 + ph)
        c.drawCircle(xx, yy, r * 2.4, fp(color, alpha * 0.35, blur=6.0, blend=skia.BlendMode.kPlus))
        c.drawCircle(xx, yy, r, fp("#FFFFFF", alpha * 0.85, blend=skia.BlendMode.kPlus))


# ---------------------------------------------------------------------------
# Upgraded Lip-Sync (-50ms Lookahead + 3-Frame Hold Hysteresis + Strict 'O' Filter)
# ---------------------------------------------------------------------------
def _smooth_box(arr, win):
    if win <= 1 or len(arr) == 0:
        return arr.copy()
    kernel = np.ones(win, dtype=np.float32) / float(win)
    return np.convolve(arr, kernel, mode="same")


def mouth_track_vocal(wav_path, hz=MOUTH_HZ):
    """Band-passed 110-3600 Hz lip-sync with -50ms lookahead and 3-frame hold hysteresis."""
    s, sr = sf.read(wav_path)
    if s.ndim > 1:
        s = s.mean(axis=1)
    s = np.asarray(s, dtype=np.float32)
    if len(s) == 0 or float(np.max(np.abs(s))) < 1e-7:
        return ["closed"]

    nyq = 0.5 * float(sr)
    low = min(110.0 / nyq, 0.90)
    high = min(3600.0 / nyq, 0.98)
    if len(s) > 32 and low < high:
        b_sp, a_sp = butter(3, [low, high], btype="band")
        speech = filtfilt(b_sp, a_sp, s).astype(np.float32)
        b_lo, a_lo = butter(2, [min(120.0 / nyq, 0.88), min(720.0 / nyq, 0.94)], btype="band")
        low_v = filtfilt(b_lo, a_lo, s).astype(np.float32)
        b_hi, a_hi = butter(2, [min(1250.0 / nyq, 0.90), min(3600.0 / nyq, 0.98)], btype="band")
        hi_v = filtfilt(b_hi, a_hi, s).astype(np.float32)
    else:
        speech = s
        low_v = s
        hi_v = np.zeros_like(s)

    hop = max(int(round(sr / float(hz))), 1)
    n_frames = max(int(math.ceil(len(speech) / float(hop))), 1)
    rms = np.zeros(n_frames, dtype=np.float32)
    low_rms = np.zeros(n_frames, dtype=np.float32)
    hi_rms = np.zeros(n_frames, dtype=np.float32)

    for i in range(n_frames):
        seg = speech[i * hop : (i + 1) * hop]
        if len(seg) > 0:
            rms[i] = float(np.sqrt(np.mean(seg * seg) + 1e-12))
        lseg = low_v[i * hop : (i + 1) * hop]
        if len(lseg) > 0:
            low_rms[i] = float(np.sqrt(np.mean(lseg * lseg) + 1e-12))
        hseg = hi_v[i * hop : (i + 1) * hop]
        if len(hseg) > 0:
            hi_rms[i] = float(np.sqrt(np.mean(hseg * hseg) + 1e-12))

    lead_bins = max(int(round(0.050 * hz)), 1)
    if n_frames > lead_bins:
        rms = np.concatenate([rms[lead_bins:], np.zeros(lead_bins, dtype=np.float32)])
        low_rms = np.concatenate([low_rms[lead_bins:], np.zeros(lead_bins, dtype=np.float32)])
        hi_rms = np.concatenate([hi_rms[lead_bins:], np.zeros(lead_bins, dtype=np.float32)])

    rms_s = _smooth_box(rms, max(int(round(0.045 * hz)), 2))
    low_s = _smooth_box(low_rms, max(int(round(0.045 * hz)), 2))
    hi_s = _smooth_box(hi_rms, max(int(round(0.045 * hz)), 2))
    local_env = _smooth_box(rms_s, max(int(round(0.32 * hz)), 4))

    p92 = float(np.percentile(rms_s, 92)) if len(rms_s) > 4 else float(rms_s.max())
    open_floor = max(p92 * 0.085, 1e-5)
    close_floor = max(p92 * 0.052, 1e-5)

    out = []
    cur = "closed"
    hold_min = max(int(round(0.095 * hz)), 3)
    held = hold_min

    for i in range(n_frames):
        v = float(rms_s[i])
        thr = close_floor if cur != "closed" else open_floor
        if v < thr:
            tgt = "closed"
        else:
            ref = max(float(local_env[i]) * 1.12, p92 * 0.18, 1e-5)
            norm = v / ref
            round_ratio = float(low_s[i]) / (v + 1e-6)
            bright_ratio = float(hi_s[i]) / (v + 1e-6)
            is_true_o = (round_ratio > 0.94) and (bright_ratio < 0.15)
            if norm > 0.54:
                tgt = "o" if is_true_o else "open"
            elif norm > 0.20:
                tgt = "o" if (is_true_o and norm > 0.34) else "mid"
            else:
                tgt = "mid" if cur == "open" else "closed"

        if tgt != cur and held >= hold_min:
            cur = tgt
            held = 0
        held += 1
        out.append(cur)

    if out:
        out[-1] = "closed"
    return out


def sample_mouth(track, dt, hz=MOUTH_HZ):
    if not track or dt < 0.0:
        return None
    idx = int(round(dt * hz))
    if 0 <= idx < len(track):
        return track[idx]
    return None


# ---------------------------------------------------------------------------
# 15-Character Cast Specs (Canon-Verified Jawlines, Builds & Clean Hair Specs)
# ---------------------------------------------------------------------------
CAST = {
    "reigen": dict(
        name="ARATAKA REIGEN",
        tier="LEAD",
        jaw="soft",
        jaw_style="natural_soft",
        body_build="tailored_regular",
        back_hair="none",
        skin="#F2CFA8",
        skin_d="#CE9E70",
        suit="#7E8290",
        suit_d="#575B68",
        shirt="#F6F3EA",
        tie="#E57EB5",
        hair="reigen",
        hair_col="#D8A348",
        hair_d="#AC7A28",
        hair_hi="#F8DC96",
        eye_col="#2A2D36",
        leg_col="#727684",
        shoe_col="#23222A",
        boot_style="dress",
    ),
    "goku": dict(
        name="GOKU",
        tier="SPEAKING",
        jaw="soft",
        jaw_style="natural_soft",
        jaw_firm=True,
        body_build="sleek_v",
        back_hair="spiky_goku",
        skin="#F0C79E",
        skin_d="#CC986A",
        suit="#F27A1A",
        suit_d="#C2560C",
        shirt="#1C4E9C",
        tie="#1C4E9C",
        outfit="gi",
        sash="#1C4E9C",
        hair="goku",
        hair_col="#1B1B22",
        hair_d="#101016",
        hair_hi="#494E66",
        eye_col="#181820",
        leg_col="#F27A1A",
        shoe_col="#1C3F7A",
        boot_trim="#D8282C",
        boot_style="gi_boot",
    ),
    "sasuke": dict(
        name="SASUKE",
        tier="SPEAKING",
        jaw="sharp",
        jaw_style="sharp_v",
        body_build="sleek_v",
        back_hair="spiky_sasuke",
        skin="#F2D7BC",
        skin_d="#CFA886",
        suit="#A7AAB4",
        suit_d="#7C808E",
        shirt="#2C2F3E",
        tie="#684A8C",
        outfit="sasuke",
        hair="sasuke",
        hair_col="#1A1D2B",
        hair_d="#10121C",
        hair_hi="#465078",
        leg_col="#242736",
        shoe_col="#4E5042",
        boot_style="shinobi",
        always_sharingan=True,
    ),
    "rimuru": dict(
        name="RIMURU",
        tier="SPEAKING",
        jaw="soft",
        jaw_style="natural_soft",
        jaw_delicate=True,
        body_build="slim_youth",
        back_hair="long",
        skin="#F7DEC4",
        skin_d="#D6B290",
        suit="#2B2E3C",
        suit_d="#181A26",
        shirt="#3B4258",
        tie="#D8B34C",
        outfit="rimuru",
        hair="rimuru",
        hair_col="#8BD2F2",
        hair_d="#5BA8CE",
        hair_hi="#E0F7FF",
        eye_col="#D9A424",
        leg_col="#585D6E",
        shoe_col="#25242E",
        boot_style="tall_boot",
    ),
    "jinwoo": dict(
        name="SUNG JIN-WOO",
        tier="SPEAKING",
        jaw="sharp",
        jaw_style="sharp_v",
        body_build="sleek_v",
        back_hair="none",
        skin="#EFE0D2",
        skin_d="#C8B29E",
        suit="#262938",
        suit_d="#151824",
        shirt="#1A1C24",
        tie="#3F5A96",
        outfit="jacket",
        hair="jinwoo",
        hair_col="#1B1C24",
        hair_d="#101118",
        hair_hi="#4A526E",
        eye_col="#355892",
        leg_col="#212432",
        shoe_col="#1B1B22",
        boot_style="dress",
    ),
    "sukuna": dict(
        name="SUKUNA",
        tier="SPEAKING",
        jaw="sharp",
        jaw_style="sharp_v",
        body_build="sleek_v",
        back_hair="none",
        skin="#F2D0B4",
        skin_d="#CCA07E",
        suit="#ECE7DC",
        suit_d="#C8BFA8",
        shirt="#1E1D26",
        tie="#B02430",
        outfit="sukuna",
        hair="sukuna",
        hair_col="#EA8A98",
        hair_d="#C26474",
        hair_hi="#FFC4CE",
        eye_col="#D6242C",
        markings="sukuna",
        leg_col="#252430",
        shoe_col="#2E2A26",
        boot_style="sandal",
    ),
    "aizen": dict(
        name="AIZEN",
        tier="SPEAKING",
        jaw="soft",
        jaw_style="natural_soft",
        body_build="tailored_regular",
        back_hair="none",
        skin="#F1D3B6",
        skin_d="#CAA27E",
        suit="#EDEBE4",
        suit_d="#C6C0B2",
        shirt="#1B1C22",
        tie="#EDEBE4",
        outfit="haori",
        hair="aizen",
        hair_col="#6E4B36",
        hair_d="#4E3322",
        hair_hi="#A67A5E",
        eye_col="#4E3424",
        glasses="rect",
        leg_col="#1D1E26",
        shoe_col="#F2F0E8",
        boot_style="hakama",
    ),
    "meruem": dict(
        name="MERUEM",
        tier="SPEAKING",
        jaw="sharp",
        jaw_style="sharp_v",
        body_build="sleek_v",
        back_hair="none",
        skin="#C6D6B0",
        skin_d="#94AC7A",
        suit="#243038",
        suit_d="#141C22",
        shirt="#C6D6B0",
        tie="#5B3F82",
        outfit="meruem",
        hair="meruem",
        hair_col="#3C6B5C",
        hair_d="#24473C",
        hair_hi="#6FB09A",
        eye_col="#4E1F26",
        crest_col="#5A3E82",
        leg_col="#2B3644",
        shoe_col="#2C303A",
        boot_style="meruem",
    ),
    "vegeta": dict(
        name="VEGETA",
        tier="SPEAKING",
        jaw="sharp",
        jaw_style="sharp_v",
        body_build="sleek_v",
        back_hair="spiky_vegeta",
        skin="#EFC69E",
        skin_d="#CA986C",
        suit="#2457B8",
        suit_d="#183B82",
        shirt="#F2F1EC",
        tie="#E2B94A",
        outfit="armor",
        hair="vegeta",
        hair_col="#191920",
        hair_d="#0F0F15",
        hair_hi="#444860",
        eye_col="#16161E",
        glove_col="#F2F1EC",
        leg_col="#2457B8",
        shoe_col="#F2F1EC",
        boot_trim="#E2B94A",
        boot_style="saiyan",
    ),
    "saitama": dict(
        name="SAITAMA",
        tier="SPEAKING",
        jaw="oval",
        jaw_style="smooth_oval",
        body_build="sleek_v",
        back_hair="none",
        skin="#F3D1B0",
        skin_d="#CFA47C",
        suit="#F0C938",
        suit_d="#C49B1C",
        shirt="#F4F4F0",
        tie="#D63232",
        outfit="hero",
        hair="saitama",
        glove_col="#D63232",
        leg_col="#F0C938",
        shoe_col="#D63232",
        boot_style="tall_boot",
    ),
    "dio": dict(
        name="DIO BRANDO",
        tier="GAG",
        jaw="strong_square",
        jaw_style="strong_square",
        body_build="broad_heavy",
        back_hair="nape_tufts",
        skin="#F2D2AE",
        skin_d="#CCA276",
        suit="#E6BE36",
        suit_d="#B8901A",
        shirt="#1D1D24",
        tie="#34B864",
        outfit="dio",
        hair="dio",
        hair_col="#F2CA44",
        hair_d="#C49A1C",
        hair_hi="#FFEC94",
        eye_col="#C68420",
        leg_col="#E6BE36",
        shoe_col="#D4A624",
        boot_trim="#34B864",
        boot_style="tall_boot",
        jojo_face=True,
    ),
    "frieren": dict(
        name="FRIEREN",
        tier="FILLER",
        jaw="soft",
        jaw_style="natural_soft",
        jaw_delicate=True,
        body_build="slim_youth",
        back_hair="twintails",
        skin="#F7E5D8",
        skin_d="#D6BCA8",
        suit="#F2F0E8",
        suit_d="#CFCBC0",
        shirt="#4A74B8",
        tie="#E0B84C",
        outfit="mage",
        hair="frieren",
        hair_col="#DCE3EE",
        hair_d="#B4C0D2",
        hair_hi="#FFFFFF",
        eye_col="#4F8C7A",
        elf_ears=True,
        leg_col="#2B2A32",
        shoe_col="#6E4A30",
        boot_style="tall_boot",
    ),
    "shanks": dict(
        name="SHANKS",
        tier="FILLER",
        jaw="soft",
        jaw_style="natural_soft",
        jaw_firm=True,
        body_build="tailored_regular",
        back_hair="nape_tufts",
        skin="#EAC19A",
        skin_d="#C29268",
        suit="#24232E",
        suit_d="#14131C",
        shirt="#F4EFE4",
        tie="#8C2832",
        outfit="cloak",
        hair="shanks",
        hair_col="#B82A30",
        hair_d="#861B20",
        hair_hi="#EC6268",
        eye_col="#242026",
        scars="shanks",
        leg_col="#5D4838",
        shoe_col="#5A3E2A",
        boot_style="sandal",
    ),
    "gilgamesh": dict(
        name="GILGAMESH",
        tier="FILLER",
        jaw="sharp",
        jaw_style="sharp_v",
        body_build="sleek_v",
        back_hair="spiky_up",
        skin="#F2D3B2",
        skin_d="#CCA47C",
        suit="#E2B944",
        suit_d="#B4881E",
        shirt="#243058",
        tie="#B8242C",
        outfit="gold_armor",
        hair="gilgamesh",
        hair_col="#F0C946",
        hair_d="#C29A20",
        hair_hi="#FFEC96",
        eye_col="#C82830",
        leg_col="#D8AE38",
        shoe_col="#BA8E22",
        boot_style="tall_boot",
    ),
    "anos": dict(
        name="ANOS",
        tier="FILLER",
        jaw="sharp",
        jaw_style="sharp_v",
        body_build="sleek_v",
        back_hair="none",
        skin="#F3DDD0",
        skin_d="#CCB09E",
        suit="#222430",
        suit_d="#141620",
        shirt="#F6F5F0",
        tie="#B82632",
        outfit="academy",
        hair="anos",
        hair_col="#1A1B24",
        hair_d="#0F1016",
        hair_hi="#464B66",
        eye_col="#C82836",
        leg_col="#1E202C",
        shoe_col="#181820",
        boot_style="dress",
    ),
}

CAST_ORDER = [
    "reigen", "goku", "sasuke", "rimuru", "aizen",
    "meruem", "vegeta", "jinwoo", "sukuna", "saitama",
    "dio", "frieren", "shanks", "gilgamesh", "anos",
]


def draw_chair_back(c, x, feet_y, s=1.0, boil=None):
    lw = clamp(3.6 * min(s, 1.15), 2.2, 4.2)
    cw = 98.0 * s
    seat_y = feet_y - 122.0 * s
    back_top = feet_y - 315.0 * s
    back_bot = feet_y - 210.0 * s
    wood_ink = auto_ink("#B88452")

    for sx in (-1, 1):
        px = x + sx * (cw - 14.0 * s)
        line(c, px, back_top + 14.0 * s, px, feet_y + 2.0 * s, lw * 1.1, "#4E5462")

    rect(c, x - cw, seat_y, x + cw, seat_y + 22.0 * s, "#9E6D40", lw * 0.85, r=6.0 * s, v=wood_ink)
    rect(c, x - cw - 6.0 * s, back_top, x + cw + 6.0 * s, back_bot, "#B88452", lw, r=12.0 * s, v=wood_ink)
    rect(c, x - cw + 4.0 * s, back_bot - 22.0 * s, x + cw - 4.0 * s, back_bot - 4.0 * s, "#96663A", 0, r=4.0 * s)
    line(c, x - cw + 14.0 * s, back_top + 22.0 * s, x + cw - 14.0 * s, back_top + 22.0 * s, lw * 0.42, "#D29F6C")


# ---------------------------------------------------------------------------
# Sleek Anime Rig Proportions, Body Builds & Locked World-Anchor Kinematics
# ---------------------------------------------------------------------------
BODY_TOP = -336.0
BODY_BOT = -136.0
WAIST_Y = -188.0
HEAD_R = 85.0
HEAD_CY = -427.0
SHOULDER_Y = BODY_TOP + 34.0
ARM_FOCAL = 340.0

# 4 Gojo-inspired anime body builds (broad angled shoulders -> crisp tapered waist)
_BODY_BUILDS = {
    "broad_heavy": dict(shoulder_w=100.0, waist_w=58.0, hem_w=64.0, arm_w=24.0, leg_w=27.0, neck_w=23.0),
    "sleek_v": dict(shoulder_w=93.0, waist_w=55.0, hem_w=62.0, arm_w=21.5, leg_w=24.5, neck_w=20.0),
    "tailored_regular": dict(shoulder_w=89.0, waist_w=58.0, hem_w=67.0, arm_w=21.0, leg_w=24.0, neck_w=19.5),
    "slim_youth": dict(shoulder_w=78.0, waist_w=50.0, hem_w=62.0, arm_w=18.2, leg_w=21.0, neck_w=17.0),
}


def _build_metrics(spec, yaw_v=0.0, side_profile=False):
    b = _BODY_BUILDS.get(spec.get("body_build", "tailored_regular"), _BODY_BUILDS["tailored_regular"])
    if side_profile:
        return dict(
            shoulder_w=52.0,
            waist_w=42.0,
            hem_w=48.0,
            arm_w=b["arm_w"],
            leg_w=b["leg_w"],
            neck_w=b["neck_w"] * 0.92,
        )
    turn_squeeze = 1.0 - 0.16 * abs(yaw_v)
    return dict(
        shoulder_w=b["shoulder_w"] * turn_squeeze,
        waist_w=b["waist_w"] * (1.0 - 0.12 * abs(yaw_v)),
        hem_w=b["hem_w"] * (1.0 - 0.12 * abs(yaw_v)),
        arm_w=b["arm_w"],
        leg_w=b["leg_w"],
        neck_w=b["neck_w"],
    )


# LOCKED wrist/elbow end-target coordinates (zero prop, podium, or desk drift in scenes.py!)
ARM = {
    "down": ((-94, -234), (-96, -162), True),
    "pocket": ((-102, -232), (-68, -174), False),
    "hip": ((-134, -236), (-82, -188), True),
    "present": ((-132, -296), (-204, -334), True),
    "gesture": ((-136, -264), (-162, -348), True),
    "point_up": ((-126, -302), (-134, -448), True),
    "point_fwd": ((-128, -274), (-212, -302), True),
    "point_short": ((-118, -264), (-166, -286), True),
    "point_down": ((-128, -252), (-176, -158), True),
    "thumb_back": ((-136, -310), (-198, -366), True),
    "point_back_high": ((-146, -364), (-238, -456), True),
    "walk_swing": ((-128, -238), (-124, -156), True),
    "dip_pocket": ((-126, -242), (-88, -182), True),
    "desk_rest": ((-108, -238), (-78, -196), True),
    "desk_slam": ((-128, -242), (-96, -184), True),
    "dio_drape": ((-124, -296), (-154, -236), True),
    "dio_desk": ((-128, -262), (-188, -184), True),
    "salt_windup": ((-146, -326), (-188, -424), True),
    "hold_briefcase": ((-98, -230), (-102, -156), True),
    "hold_coffee": ((-114, -248), (-136, -290), True),
    "chin": ((-124, -274), (-38, -334), True),
    "glasses": ((-126, -332), (-22, -422), True),
    "pinch": ((-136, -368), (-38, -468), True),
    "whisper": ((-114, -296), (-42, -372), True),
    "cross_x": ((-106, -284), (56, -348), True),
    "clap": ((-98, -272), (-14, -304), True),
    "hold_salt": ((-156, -330), (-158, -416), True),
    "salt_throw": ((-122, -312), (-208, -392), True),
    "coat_reach": ((-114, -274), (18, -284), False),
    "card_fan": ((-114, -280), (-136, -336), True),
    "shield_eyes": ((-126, -342), (-32, -422), True),
    "fist_excited": ((-122, -264), (-52, -312), True),
    "neck_scratch": ((-144, -366), (-74, -376), True),
    "write_notes": ((-104, -242), (-36, -196), True),
}

ARM_Z = {
    "point_fwd": (34.0, 108.0),
    "point_short": (30.0, 92.0),
    "point_down": (28.0, 86.0),
    "point_up": (26.0, 84.0),
    "point_back_high": (24.0, 76.0),
    "present": (30.0, 84.0),
    "gesture": (22.0, 64.0),
    "desk_slam": (32.0, 98.0),
    "salt_windup": (-20.0, -44.0),
    "salt_throw": (42.0, 126.0),
    "hold_salt": (28.0, 82.0),
    "card_fan": (38.0, 114.0),
    "clap": (24.0, 74.0),
    "cross_x": (24.0, 72.0),
    "fist_excited": (26.0, 78.0),
    "hold_briefcase": (12.0, 36.0),
    "hold_coffee": (18.0, 50.0),
}

FRONT_ARM_POSES = {
    "chin", "glasses", "pinch", "whisper", "cross_x", "clap",
    "hold_salt", "salt_throw", "coat_reach", "card_fan", "shield_eyes",
    "fist_excited", "neck_scratch", "write_notes",
    "point_fwd", "point_short", "point_down", "desk_slam", "present",
}

POINT_POSES = {
    "point_up", "point_fwd", "point_short", "point_down", "point_back_high",
}


def _arm_eval(spec):
    if isinstance(spec, str):
        e, h, show = ARM[spec]
        ze, zh = ARM_Z.get(spec, (0.0, 0.0))
        return e, h, show, (spec in FRONT_ARM_POSES), (spec in POINT_POSES), ze, zh, spec
    a, b, u = spec
    k = back(u, 1.5)
    ea, ha, sa = ARM[a]
    eb, hb, sb = ARM[b]
    za_e, za_h = ARM_Z.get(a, (0.0, 0.0))
    zb_e, zb_h = ARM_Z.get(b, (0.0, 0.0))
    e = (lerp(ea[0], eb[0], k), lerp(ea[1], eb[1], k))
    h = (lerp(ha[0], hb[0], k), lerp(ha[1], hb[1], k))
    ze = lerp(za_e, zb_e, k)
    zh = lerp(za_h, zb_h, k)
    show = sb if u > 0.5 else sa
    is_front = (b in FRONT_ARM_POSES) if u > 0.35 else (a in FRONT_ARM_POSES)
    is_point = (b in POINT_POSES) if u > 0.45 else (a in POINT_POSES)
    pose_name = b if u > 0.45 else a
    return e, h, show, is_front, is_point, ze, zh, pose_name


def _solve_arm_joints(side, arm_spec, shoulder_x):
    """Connect updated wider shoulder socket smoothly to the EXACT locked wrist end-target."""
    e, h, show, is_front, is_point, ze, zh, pose_name = _arm_eval(arm_spec)
    m = 1.0 if side < 0 else -1.0
    sx = shoulder_x * (-1.0 if side < 0 else 1.0)
    sy = SHOULDER_Y

    sc_el = clamp(ARM_FOCAL / max(ARM_FOCAL - ze, 110.0), 0.85, 1.30)
    sc_h = clamp(ARM_FOCAL / max(ARM_FOCAL - zh, 110.0), 0.85, 1.58)

    ex_base = e[0] * m
    ey_base = e[1]
    ex = sx + (ex_base - sx) * (0.92 + 0.08 * sc_el)
    ey = sy + (ey_base - sy) * (0.92 + 0.08 * sc_el)

    # Strictly anchored wrist end-target (independent of shoulder_x so props/desks/smears never drift!)
    hx_ = h[0] * m + (h[0] * m - ex_base) * (0.10 * (sc_h - 1.0))
    hy_ = h[1] + (h[1] - ey_base) * (0.10 * (sc_h - 1.0))
    return (sx, sy), (ex, ey), (hx_, hy_), m, show, is_front, is_point, sc_el, sc_h, pose_name


def get_hand_world_pos(
    x,
    y,
    s,
    side,
    arm_spec,
    face=0.0,
    side_profile=False,
    bob=0.0,
    crouch=0.0,
    body_tilt=0.0,
    squash=0.0,
):
    """Stateless exact world-space hand coordinate matching draw_char / _draw_arm."""
    yaw_v = clamp(float(face), -0.85, 0.85)
    sh_x = 18.0 if side_profile else (82.0 * (1.0 - 0.16 * abs(yaw_v)))
    _, _, (lx, ly), _, _, _, _, _, _, _ = _solve_arm_joints(side, arm_spec, sh_x)

    if body_tilt:
        rad = math.radians(float(body_tilt))
        cr, sr_ = math.cos(rad), math.sin(rad)
        rx = lx
        ry = ly - BODY_BOT
        lx = rx * cr - ry * sr_
        ly = rx * sr_ + ry * cr + BODY_BOT

    lx = lx * (1.0 + float(squash) * 0.52)
    ly = ly * (1.0 - float(squash)) - float(bob) * 0.65 + float(crouch) * 34.0
    return (float(x) + lx * float(s), float(y) + ly * float(s))


def draw_smear_arc(
    c,
    pos_curr,
    pos_prev,
    color="#FFFFFF",
    accent_col=None,
    threshold_px=45.0,
    max_width=34.0,
    curve_sign=1.0,
    alpha=0.40,
):
    """Subtle, semi-transparent stateless curved motion arc."""
    if pos_curr is None or pos_prev is None or alpha <= 0.01:
        return False
    x0, y0 = float(pos_prev[0]), float(pos_prev[1])
    x1, y1 = float(pos_curr[0]), float(pos_curr[1])
    dx, dy = x1 - x0, y1 - y0
    dist = math.hypot(dx, dy)
    if dist <= float(threshold_px):
        return False

    tx, ty = dx / dist, dy / dist
    cs = 1.0 if float(curve_sign) >= 0.0 else -1.0
    nx, ny = -ty * cs, tx * cs

    mx, my = (x0 + x1) * 0.5, (y0 + y1) * 0.5
    bow = clamp(dist * 0.24, 14.0, 64.0)
    thick = clamp((dist - float(threshold_px)) * 0.22 + 12.0, 12.0, float(max_width))

    ox = mx + nx * (bow + thick * 0.55)
    oy = my + ny * (bow + thick * 0.55)
    ix = mx + nx * (bow - thick * 0.45)
    iy = my + ny * (bow - thick * 0.45)

    crescent = skia.Path()
    crescent.moveTo(x0, y0)
    crescent.quadTo(ox, oy, x1, y1)
    crescent.quadTo(ix, iy, x0, y0)
    crescent.close()

    a_byte = int(clamp(float(alpha) * 255.0, 0.0, 130.0))

    if accent_col is not None:
        outer_sh = linear(
            x0, y0, x1, y1,
            [col(accent_col, 0), col(accent_col, int(a_byte * 0.45)), col(accent_col, int(a_byte * 0.65))],
            [0.0, 0.55, 1.0],
        )
        c.drawPath(crescent, sp(outer_sh, blur=4.0))

    core_sh = linear(
        x0, y0, x1, y1,
        [col(color, 0), col(color, int(a_byte * 0.60)), col(color, a_byte)],
        [0.0, 0.52, 1.0],
    )
    c.drawPath(crescent, sp(core_sh, blur=2.0))

    arc = skia.Path()
    arc.moveTo(lerp(x0, x1, 0.18), lerp(y0, y1, 0.18))
    arc.quadTo(mx + nx * (bow + thick * 0.14), my + ny * (bow + thick * 0.14), x1, y1)
    c.drawPath(arc, ink(2.4, "#FFFFFF", int(a_byte * 0.72)))
    return True


def draw_hand_smear_arc(
    c,
    local_char_t,
    hand_pos_fn,
    color="#FFFFFF",
    accent_col=None,
    threshold_px=45.0,
    max_width=34.0,
    curve_sign=1.0,
    alpha=0.38,
    dt_step=None,
):
    t_curr = max(0.0, float(local_char_t))
    step = (2.0 / float(FPS)) if dt_step is None else float(dt_step)
    t_prev = max(0.0, t_curr - step)
    if t_curr <= t_prev + 1e-6:
        return False
    p_curr = hand_pos_fn(t_curr)
    p_prev = hand_pos_fn(t_prev)
    return draw_smear_arc(
        c, p_curr, p_prev,
        color=color, accent_col=accent_col,
        threshold_px=threshold_px, max_width=max_width,
        curve_sign=curve_sign, alpha=alpha,
    )


def walk_legs(phase, stride=42.0, lift=18.0):
    a = math.sin(phase)
    l1 = max(0.0, math.cos(phase)) * lift
    l2 = max(0.0, -math.cos(phase)) * lift
    return (
        (-24.0, a * stride, l1, 14.0 if l1 > 2.0 else 4.0),
        (24.0, -a * stride, l2, 14.0 if l2 > 2.0 else 4.0),
    )


# ---------------------------------------------------------------------------
# Unified 2-Pass Seamless Limbs, Tapered Trousers & Bold Graphic Rim Stripes
# ---------------------------------------------------------------------------
def _make_continuous_limb_path(p0, p1, p2):
    p = skia.Path()
    x0, y0 = float(p0[0]), float(p0[1])
    x1, y1 = float(p1[0]), float(p1[1])
    x2, y2 = float(p2[0]), float(p2[1])
    e_in_x, e_in_y = lerp(x1, x0, 0.22), lerp(y1, y0, 0.22)
    e_out_x, e_out_y = lerp(x1, x2, 0.22), lerp(y1, y2, 0.22)
    p.moveTo(x0, y0)
    p.lineTo(e_in_x, e_in_y)
    p.quadTo(x1, y1, e_out_x, e_out_y)
    p.lineTo(x2, y2)
    return p


def _make_tapered_limb_path(p0, p1, p2, r0, r1, r2):
    """Build ONE smooth continuous closed tapered leg silhouette (fuller thigh -> tapered cuff)
    with ZERO knee seam lines. Returns None if segment is degenerate or acutely folded."""
    x0, y0 = float(p0[0]), float(p0[1])
    x1, y1 = float(p1[0]), float(p1[1])
    x2, y2 = float(p2[0]), float(p2[1])
    vx0, vy0 = x1 - x0, y1 - y0
    vx1, vy1 = x2 - x1, y2 - y1
    d0 = math.hypot(vx0, vy0)
    d1 = math.hypot(vx1, vy1)
    if d0 < 4.0 or d1 < 4.0:
        return None
    t0x, t0y = vx0 / d0, vy0 / d0
    t1x, t1y = vx1 / d1, vy1 / d1
    if (t0x * t1x + t0y * t1y) < -0.20:
        return None

    n0x, n0y = -t0y, t0x
    n1x, n1y = -t1y, t1x
    bx, by = n0x + n1x, n0y + n1y
    bl = math.hypot(bx, by)
    if bl > 1e-4:
        knx, kny = bx / bl, by / bl
    else:
        knx, kny = n0x, n0y
    miter = clamp(1.0 / max(knx * n0x + kny * n0y, 0.65), 1.0, 1.24)
    rk = r1 * miter

    l0 = (x0 + n0x * r0, y0 + n0y * r0)
    l1 = (x1 + knx * rk, y1 + kny * rk)
    l2 = (x2 + n1x * r2, y2 + n1y * r2)
    l_in = (lerp(l1[0], l0[0], 0.20), lerp(l1[1], l0[1], 0.20))
    l_out = (lerp(l1[0], l2[0], 0.20), lerp(l1[1], l2[1], 0.20))

    rr0 = (x0 - n0x * r0, y0 - n0y * r0)
    rr1 = (x1 - knx * rk, y1 - kny * rk)
    rr2 = (x2 - n1x * r2, y2 - n1y * r2)
    r_in = (lerp(rr1[0], rr0[0], 0.20), lerp(rr1[1], rr0[1], 0.20))
    r_out = (lerp(rr1[0], rr2[0], 0.20), lerp(rr1[1], rr2[1], 0.20))

    top_cap = (x0 - t0x * (r0 * 0.72), y0 - t0y * (r0 * 0.72))
    bot_cap = (x2 + t1x * (r2 * 0.42), y2 + t1y * (r2 * 0.42))

    path = skia.Path()
    path.moveTo(l0[0], l0[1])
    path.lineTo(l_in[0], l_in[1])
    path.quadTo(l1[0], l1[1], l_out[0], l_out[1])
    path.lineTo(l2[0], l2[1])
    path.quadTo(bot_cap[0], bot_cap[1], rr2[0], rr2[1])
    path.lineTo(r_out[0], r_out[1])
    path.quadTo(rr1[0], rr1[1], r_in[0], r_in[1])
    path.lineTo(rr0[0], rr0[1])
    path.quadTo(top_cap[0], top_cap[1], l0[0], l0[1])
    path.close()
    return path


def _stroke_seamless_2seg(
    c,
    p0,
    p1,
    p2,
    width,
    fill_col,
    shade_col,
    lw_outer,
    light_dir=-1.0,
    stroke_col=None,
    overlay_segments=None,
    rim_col=None,
    rim_w=5.0,
    blend_shoulder=False,
    side_sign=0.0,
    boil=None,
):
    """Unified 2-pass continuous limb renderer with seamless blended shoulders & bold graphic rim stripe:
      Pass 1 (Outer Ink): When `blend_shoulder=True`, clips ONLY the medial chest-side of the upper
                          shoulder cap so arms melt seamlessly into the torso/jacket silhouette
                          (ZERO detached rounded noodle balls pinned onto the chest!), while leaving
                          the elbow and forearm 100% unmasked.
      Pass 2 (Fill + Clipped Cel-Shading + Bold 5-7px Graphic Rim): ONE continuous unbroken stroke
                          inside a tight-bounded `saveLayer`, clipped strictly via `kSrcATop`."""
    p = _make_continuous_limb_path(p0, p1, p2)
    outline_col = stroke_col if stroke_col is not None else auto_ink(fill_col)

    # Pass 1: Continuous outer ink silhouette (blended smoothly at shoulder socket when requested)
    if lw_outer > 0.0:
        if blend_shoulder and abs(side_sign) > 0.1:
            e_in = (lerp(p1[0], p0[0], 0.24), lerp(p1[1], p0[1], 0.24))
            e_out = (lerp(p1[0], p2[0], 0.24), lerp(p1[1], p2[1], 0.24))
            upper_p = skia.Path()
            upper_p.moveTo(float(p0[0]), float(p0[1]))
            upper_p.lineTo(float(e_in[0]), float(e_in[1]))

            lower_p = skia.Path()
            lower_p.moveTo(float(e_in[0]), float(e_in[1]))
            lower_p.quadTo(float(p1[0]), float(p1[1]), float(e_out[0]), float(e_out[1]))
            lower_p.lineTo(float(p2[0]), float(p2[1]))

            mask_cx = float(p0[0]) - float(side_sign) * (width * 0.56)
            mask_cy = float(p0[1]) + 5.0
            mask_r = width * 0.74 + lw_outer
            sh_mask = skia.Path()
            sh_mask.addCircle(mask_cx, mask_cy, mask_r)

            c.save()
            c.clipPath(sh_mask, skia.ClipOp.kDifference, True)
            c.drawPath(upper_p, ink(width + 2.0 * lw_outer, outline_col))
            c.restore()
            c.drawPath(lower_p, ink(width + 2.0 * lw_outer, outline_col))
        else:
            c.drawPath(p, ink(width + 2.0 * lw_outer, outline_col))

    # Tight padded layer bounds for exact kSrcATop clipping inside limb silhouette
    pad_b = width * 1.15 + lw_outer * 3.0 + 14.0
    bx0 = min(p0[0], p1[0], p2[0]) - pad_b
    by0 = min(p0[1], p1[1], p2[1]) - pad_b
    bx1 = max(p0[0], p1[0], p2[0]) + pad_b
    by1 = max(p0[1], p1[1], p2[1]) + pad_b

    c.saveLayer(skia.Rect(bx0, by0, bx1, by1), skia.Paint())

    # Pass 2a: Base continuous fill
    c.drawPath(p, ink(width, fill_col))

    # Pass 2b: Optional sleeve / forearm / boot color zones clipped cleanly INSIDE the limb
    if overlay_segments:
        for seg_a, seg_b, seg_col in overlay_segments:
            sp_ = skia.Path()
            sp_.moveTo(float(seg_a[0]), float(seg_a[1]))
            sp_.lineTo(float(seg_b[0]), float(seg_b[1]))
            paint_ov = ink(width * 1.08, seg_col)
            paint_ov.setBlendMode(skia.BlendMode.kSrcATop)
            c.drawPath(sp_, paint_ov)

    # Pass 2c: Hard 2-tone cel shadow clipped strictly inside the continuous limb silhouette
    if shade_col and shade_col != fill_col:
        sh_p = skia.Path(p)
        sh_p.offset(-float(light_dir) * (width * 0.36), width * 0.18)
        p_sh = ink(width * 0.86, shade_col)
        p_sh.setBlendMode(skia.BlendMode.kSrcATop)
        c.drawPath(sh_p, p_sh)

    # Pass 2d: Crisp, high-contrast 5-7px graphic rim-light stripe clipped strictly on the light-facing edge
    eff_rim_w = min(float(rim_w), width * 0.30)
    if eff_rim_w > 0.6:
        stripe_col = _resolve_rim_color(fill_col, rim_col, a_day=214, a_aura=235)
        rim_p = skia.Path(p)
        rim_p.offset(float(light_dir) * (width * 0.50), -eff_rim_w * 0.25)
        p_rim = ink(eff_rim_w * 2.0, stripe_col)
        p_rim.setBlendMode(skia.BlendMode.kSrcATop)
        c.drawPath(rim_p, p_rim)

    c.restore()


def _draw_shoe(c, fx, fy, mode, spec, lw_outer, lw_mid, lw_thin=1.2, tilt_deg=0.0, boil=None):
    """Crisp flat-bottomed anime shoes with clean cel shadow and glossy toe highlight tick."""
    style = spec.get("boot_style", "dress")
    shoe_col = spec.get("shoe_col", "#23222A")
    trim_col = spec.get("boot_trim", GOLD)
    toe_col = trim_col if style == "saiyan" else ("#2A2830" if style == "hakama" else shoe_col)
    shoe_ink = auto_ink(shoe_col)

    c.save()
    c.translate(float(fx), float(fy))
    if tilt_deg:
        c.rotate(float(tilt_deg))

    if mode in ("front_l", "front_r"):
        bias = -3.2 if mode == "front_l" else 3.2
        shoe_p = skia.Path()
        shoe_p.moveTo(-12.5 + bias * 0.35, -14.5)
        shoe_p.lineTo(12.5 + bias * 0.35, -14.5)
        shoe_p.lineTo(16.0 + bias, -4.5)
        shoe_p.quadTo(16.5 + bias, 0.0, 13.0 + bias, 0.0)
        shoe_p.lineTo(-13.0 + bias, 0.0)
        shoe_p.quadTo(-16.5 + bias, 0.0, -16.0 + bias, -4.5)
        shoe_p.close()

        fill_use = shoe_col if style in ("hakama", "saiyan", "gi_boot") else toe_col
        ink_use = shoe_ink if style in ("hakama", "saiyan", "gi_boot") else auto_ink(toe_col)
        c.drawPath(shoe_p, fp(fill_use))
        c.save()
        c.clipPath(shoe_p, doAntiAlias=True)
        # Crisp flat rubber/leather sole strip at bottom
        c.drawRect(skia.Rect(-22.0, -3.5, 22.0, 2.0), fp("#14151D", 175))
        if style == "saiyan":
            toe_p = path_poly([(-13.0 + bias, -6.5), (13.0 + bias, -6.5), (15.5 + bias, 0.0), (-15.5 + bias, 0.0)])
            c.drawPath(toe_p, fp(trim_col))
            c.drawPath(toe_p, ink(lw_mid * 0.85, auto_ink(trim_col)))
        elif style == "gi_boot":
            line(c, bias, -13.5, bias, -3.5, lw_mid, trim_col)
        c.restore()
        c.drawPath(shoe_p, ink(lw_outer * 0.90, ink_use))
        if style == "hakama":
            line(c, -14.5 + bias, -1.2, 14.5 + bias, -1.2, lw_outer * 0.92, "#28262E")
        # Small glossy anime highlight tick on shoe toe
        line(c, -5.5 + bias * 0.8, -8.5, 3.0 + bias * 0.8, -8.5, lw_thin * 1.15, "#FFFFFF", 185)
    else:
        d = 1.0 if mode == "side_r" else -1.0
        shoe_p = skia.Path()
        shoe_p.moveTo(-12.0 * d, -14.5)
        shoe_p.lineTo(10.0 * d, -14.5)
        shoe_p.lineTo(24.5 * d, -6.0)
        shoe_p.quadTo(26.5 * d, 0.0, 21.5 * d, 0.0)
        shoe_p.lineTo(-12.5 * d, 0.0)
        shoe_p.close()

        fill_use = shoe_col if style in ("hakama", "saiyan", "gi_boot") else toe_col
        ink_use = shoe_ink if style in ("hakama", "saiyan", "gi_boot") else auto_ink(toe_col)
        c.drawPath(shoe_p, fp(fill_use))
        c.save()
        c.clipPath(shoe_p, doAntiAlias=True)
        c.drawRect(skia.Rect(-30.0, -3.5, 30.0, 2.0), fp("#14151D", 175))
        if style == "saiyan":
            toe_p = path_poly([(6.5 * d, -11.5), (25.0 * d, -5.0), (25.0 * d, 0.0), (6.5 * d, 0.0)])
            c.drawPath(toe_p, fp(trim_col))
            c.drawPath(toe_p, ink(lw_mid * 0.85, auto_ink(trim_col)))
        elif style == "gi_boot":
            line(c, 4.5 * d, -13.5, 11.5 * d, -3.0, lw_mid, trim_col)
        c.restore()
        c.drawPath(shoe_p, ink(lw_outer * 0.90, ink_use))
        if style == "hakama":
            line(c, -12.5 * d, -1.2, 23.5 * d, -1.2, lw_outer * 0.92, "#28262E")
        # Crisp glossy highlight tick along upper toe slope
        line(c, 9.0 * d, -10.5, 17.5 * d, -6.8, lw_thin * 1.15, "#FFFFFF", 185)
    c.restore()


def _draw_articulated_leg(
    c,
    hip,
    knee,
    ankle,
    spec,
    lw_outer,
    lw_mid,
    lw_thin,
    shoe_mode="front_r",
    foot_tilt=0.0,
    light_dir=-1.0,
    rim_col=None,
    rim_w=5.0,
    boil=None,
):
    """Sleek tapered trousers (fuller thigh -> tapered cuff) with clipped cel shading
    and bold 5-7px graphic rim-light stripe."""
    style = spec.get("boot_style", "dress")
    leg_col = spec.get("leg_col", spec["suit"])
    shade_col = spec.get("suit_d", "#181822")
    shoe_col = spec.get("shoe_col", "#23222A")
    trim_col = spec.get("boot_trim", GOLD)
    b = _BODY_BUILDS.get(spec.get("body_build", "tailored_regular"), _BODY_BUILDS["tailored_regular"])
    base_w = 30.0 if style in ("hakama", "gi_boot") else b["leg_w"]

    r_hip = base_w * 0.62
    r_knee = base_w * (0.56 if style in ("hakama", "gi_boot") else 0.50)
    r_ankle = base_w * (0.52 if style == "hakama" else (0.44 if style == "gi_boot" else 0.40))

    overlays = []
    boot_trim_pt = None
    if style == "meruem":
        overlays.append((knee, ankle, "#C6D6B0"))
    elif style in ("tall_boot", "saiyan", "gi_boot"):
        boot_top = (lerp(knee[0], ankle[0], 0.14), lerp(knee[1], ankle[1], 0.14))
        overlays.append((boot_top, ankle, shoe_col))
        if style in ("saiyan", "gi_boot") or spec.get("boot_trim"):
            boot_trim_pt = (boot_top, GOLD if style == "gi_boot" else trim_col)
    elif style == "shinobi":
        bx = lerp(knee[0], ankle[0], 0.48)
        by = lerp(knee[1], ankle[1], 0.48)
        overlays.append(((bx, by), ankle, shoe_col))

    leg_path = _make_tapered_limb_path(hip, knee, ankle, r_hip, r_knee, r_ankle)
    if leg_path is not None:
        leg_ink = auto_ink(leg_col)
        c.drawPath(leg_path, fp(leg_col))
        c.save()
        c.clipPath(leg_path, doAntiAlias=True)

        # Clipped boot / shin guard zones inside tapered leg silhouette
        for seg_a, seg_b, seg_col in overlays:
            sp_ = skia.Path()
            sp_.moveTo(float(seg_a[0]), float(seg_a[1]))
            sp_.lineTo(float(seg_b[0]), float(seg_b[1]))
            c.drawPath(sp_, ink(base_w * 1.45, seg_col))

        # Hard 2-tone cel shadow clipped inside tapered trouser
        if shade_col and shade_col != leg_col:
            sh = skia.Path(leg_path)
            sh.offset(float(light_dir) * (r_knee * 0.92), -3.5)
            diff = skia.Op(leg_path, sh, skia.PathOp.kDifference_PathOp)
            if diff is not None:
                c.drawPath(diff, fp(shade_col))

        # Bold graphic 5-7px sunlit/aura rim-light stripe along light-facing leg edge
        eff_rim_w = min(float(rim_w), r_knee * 0.56)
        if eff_rim_w > 0.6:
            stripe_col = _resolve_rim_color(leg_col, rim_col, a_day=210, a_aura=235)
            rm = skia.Path(leg_path)
            rm.offset(-float(light_dir) * eff_rim_w, 1.5)
            rdiff = skia.Op(leg_path, rm, skia.PathOp.kDifference_PathOp)
            if rdiff is not None:
                c.drawPath(rdiff, fp(stripe_col))

        # Subtle anime trouser crease line on inner knee/shin
        line(
            c,
            lerp(hip[0], knee[0], 0.65),
            lerp(hip[1], knee[1], 0.65),
            lerp(knee[0], ankle[0], 0.25),
            lerp(knee[1], ankle[1], 0.25),
            lw_thin * 0.9,
            leg_ink,
            95,
        )
        c.restore()
        c.drawPath(leg_path, ink(lw_outer, leg_ink))
    else:
        _stroke_seamless_2seg(
            c, hip, knee, ankle, base_w, leg_col, shade_col, lw_outer,
            light_dir=light_dir, stroke_col=auto_ink(leg_col),
            overlay_segments=overlays, rim_col=rim_col, rim_w=rim_w,
        )

    if style == "meruem":
        mx = lerp(knee[0], ankle[0], 0.45)
        my = lerp(knee[1], ankle[1], 0.45)
        circ(c, mx, my, base_w * 0.30, "#5A3E82", lw_mid, v=auto_ink("#5A3E82"))
    elif boot_trim_pt is not None:
        bt, tc = boot_trim_pt
        ang_l = math.atan2(ankle[1] - knee[1], ankle[0] - knee[0])
        nx = -math.sin(ang_l) * r_knee * 0.92
        ny = math.cos(ang_l) * r_knee * 0.92
        line(c, bt[0] - nx, bt[1] - ny, bt[0] + nx, bt[1] + ny, lw_mid * 1.1, tc)

    _draw_shoe(c, ankle[0], ankle[1] + 10.0, shoe_mode, spec, lw_outer, lw_mid, lw_thin=lw_thin, tilt_deg=foot_tilt)


def _draw_legs(
    c,
    spec,
    lw_outer,
    lw_mid,
    lw_thin,
    face=0.0,
    legs=None,
    seated=False,
    side_profile=False,
    crouch=0.0,
    hide_legs=False,
    light_dir=-1.0,
    rim_col=None,
    rim_w=5.0,
    boil=None,
):
    if hide_legs or (legs is not None and len(legs) == 0):
        return

    is_side = side_profile or (abs(face) >= 0.58)
    side_mode = "side_r" if face >= 0.0 else "side_l"

    if legs is not None and isinstance(legs[0][0], tuple):
        for item in legs:
            hip, knee, ankle, ftilt = item[0], item[1], item[2], item[3]
            sm = item[4] if len(item) >= 5 else side_mode
            _draw_articulated_leg(
                c, hip, knee, ankle, spec, lw_outer, lw_mid, lw_thin,
                shoe_mode=sm, foot_tilt=ftilt, light_dir=light_dir,
                rim_col=rim_col, rim_w=rim_w,
            )
        return

    # Raised standing hip socket makes legs read noticeably longer while keeping floor y=0 locked!
    hip_y = BODY_BOT - 26.0 + crouch * 34.0

    if seated and legs is None:
        if is_side:
            fdir = 1.0 if face >= 0.0 else -1.0
            for off_x in (-10.0, 8.0):
                hip = (off_x, BODY_BOT - 8.0)
                knee = (off_x + fdir * 66.0, BODY_BOT + 2.0)
                ankle = (knee[0] + fdir * 4.0, -10.0)
                _draw_articulated_leg(
                    c, hip, knee, ankle, spec, lw_outer, lw_mid, lw_thin,
                    shoe_mode=side_mode, light_dir=light_dir,
                    rim_col=rim_col, rim_w=rim_w,
                )
        else:
            for idx_l, sx in enumerate((-1.0, 1.0)):
                hip = (sx * 24.0, BODY_BOT - 6.0)
                knee = (sx * 31.0 + face * 8.0, BODY_BOT + 24.0)
                ankle = (sx * 29.0 + face * 8.0, -10.0)
                sm = "front_l" if idx_l == 0 else "front_r"
                _draw_articulated_leg(
                    c, hip, knee, ankle, spec, lw_outer, lw_mid, lw_thin,
                    shoe_mode=sm, light_dir=light_dir,
                    rim_col=rim_col, rim_w=rim_w,
                )
        return

    leg_specs = legs or ((-24.0, 0.0, 0.0, 0.0), (24.0, 0.0, 0.0, 0.0))
    fdir = 1.0 if face >= 0.0 else -1.0
    for idx_l, item in enumerate(leg_specs):
        if len(item) == 4:
            hx0, fx, lift, kb = item
        else:
            hx0, fx, lift = item
            kb = 6.0 if lift > 2.0 else 0.0
        hip = (hx0, hip_y)
        ankle = (hx0 + fx, -10.0 - lift)
        sx_sign = -1.0 if idx_l == 0 else 1.0
        knee_x = lerp(hip[0], ankle[0], 0.5) + (fdir * kb if is_side else sx_sign * (crouch * 14.0))
        knee_y = lerp(hip[1], ankle[1], 0.5) - lift * 0.25 + crouch * 10.0
        sm = side_mode if is_side else ("front_l" if idx_l == 0 else "front_r")
        _draw_articulated_leg(
            c, hip, (knee_x, knee_y), ankle, spec, lw_outer, lw_mid, lw_thin,
            shoe_mode=sm, foot_tilt=-fdir * lift * 0.40, light_dir=light_dir,
            rim_col=rim_col, rim_w=rim_w,
        )


# ---------------------------------------------------------------------------
# Forearm-Aligned Cuffs & Stylized Anime Hands (Rotated cleanly to `theta`)
# ---------------------------------------------------------------------------
def _draw_aligned_cuff(c, hx_, hy_, theta, arm_w, fill_col, shade_col, lw_outer, lw_mid, length=12.0, extend=3.0):
    hw = arm_w * 0.53
    c_ink = auto_ink(fill_col)
    c.save()
    c.translate(float(hx_), float(hy_))
    c.rotate(math.degrees(theta))
    rc = skia.Rect(-float(length), -hw, float(extend), hw)
    rr = skia.RRect.MakeRectXY(rc, 2.8, 2.8)
    c.drawRRect(rr, fp(fill_col))
    if shade_col and shade_col != fill_col:
        c.save()
        cp = skia.Path()
        cp.addRRect(rr)
        c.clipPath(cp, doAntiAlias=True)
        c.drawRect(skia.Rect(-float(length) - 2.0, hw * 0.08, float(extend) + 2.0, hw + 2.0), fp(shade_col))
        c.restore()
    c.drawRRect(rr, ink(lw_mid, c_ink))
    c.restore()


def draw_hand_point(c, hx_, hy_, theta, side_m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin, sc_h=1.0):
    inner_y = 1.0 if side_m > 0 else -1.0
    outer_y = -inner_y
    h_ink = auto_ink(hand_col)

    c.save()
    c.translate(float(hx_), float(hy_))
    c.rotate(math.degrees(theta))
    c.scale(float(sc_h), float(sc_h))

    palm = skia.Path()
    palm.moveTo(-10.5, -8.5)
    palm.lineTo(5.5, -10.8)
    palm.quadTo(11.5, -9.0, 10.5, 0.0)
    palm.quadTo(11.5, 9.5, 5.0, 11.2)
    palm.lineTo(-10.5, 8.8)
    palm.close()
    c.drawPath(palm, fp(hand_col))
    c.save()
    c.clipPath(palm, doAntiAlias=True)
    c.drawRect(skia.Rect(-12.0, outer_y * 2.0 - 9.0 if outer_y < 0 else 2.5, 13.0, outer_y * 12.0), fp(hand_shade, 170))
    c.restore()
    c.drawPath(palm, ink(lw_outer * 0.85, h_ink))

    for idx_k, ky in enumerate((outer_y * 1.4, outer_y * 6.0, outer_y * 10.2)):
        kw = 11.5 - idx_k * 1.2
        krc = skia.Rect(1.5, ky - 2.4, 1.5 + kw, ky + 2.4)
        rr = skia.RRect.MakeRectXY(krc, 2.4, 2.4)
        c.drawRRect(rr, fp(hand_shade if idx_k == 2 else hand_col))
        c.drawRRect(rr, ink(lw_mid * 0.90, h_ink))

    iy = inner_y * 7.2
    idx_p = skia.Path()
    idx_p.moveTo(-1.0, iy - 3.8)
    idx_p.lineTo(27.5, iy - 2.6)
    idx_p.quadTo(31.8, iy, 27.5, iy + 2.7)
    idx_p.lineTo(-1.0, iy + 3.8)
    idx_p.close()
    shape(c, idx_p, hand_col, lw_mid * 1.05, v=h_ink)
    line(c, 12.0, iy - 1.5, 12.0, iy + 1.5, lw_thin, h_ink, 170)

    th_p = skia.Path()
    th_p.moveTo(-2.5, inner_y * 10.2)
    th_p.quadTo(5.5, inner_y * 14.0, 12.0, inner_y * 4.8)
    th_p.quadTo(12.2, inner_y * 0.8, 6.2, inner_y * 1.4)
    th_p.quadTo(2.5, inner_y * 4.5, -2.5, inner_y * 10.2)
    th_p.close()
    shape(c, th_p, hand_col, lw_mid * 0.95, v=h_ink)

    c.restore()


def draw_hand_forehead_rub(c, hx_, hy_, theta, side_m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin, sc_h=1.0):
    inward = 1.0 if side_m > 0 else -1.0
    h_ink = auto_ink(hand_col)

    c.save()
    c.translate(float(hx_), float(hy_))
    c.scale(float(sc_h), float(sc_h))

    c.save()
    c.rotate(math.degrees(theta))
    wr = skia.RRect.MakeRectXY(skia.Rect(-11.0, -7.5, 6.5, 7.5), 5.0, 5.0)
    c.drawRRect(wr, fp(hand_col))
    c.drawRRect(wr, ink(lw_outer * 0.82, h_ink))
    c.restore()

    c.drawOval(skia.Rect(-20.0, -7.0, 18.0, 11.0), fp(hand_shade, 105))

    palm = skia.Path()
    palm.moveTo(-inward * 12.0, 9.5)
    palm.quadTo(-inward * 15.0, -7.0, -inward * 3.0, -12.5)
    palm.lineTo(inward * 9.5, -10.5)
    palm.quadTo(inward * 11.5, 2.0, inward * 3.5, 9.5)
    palm.close()
    c.drawPath(palm, fp(hand_col))
    c.save()
    c.clipPath(palm, doAntiAlias=True)
    c.drawRect(skia.Rect(-20.0, 2.5, 20.0, 14.0), fp(hand_shade, 155))
    c.restore()
    c.drawPath(palm, ink(lw_outer * 0.82, h_ink))

    for idx_f, (fy, flen) in enumerate(((-8.5, 24.5), (-2.8, 27.5), (3.0, 22.5))):
        fp_ = skia.Path()
        fp_.moveTo(inward * 3.5, fy - 2.6)
        fp_.lineTo(inward * flen, fy - 2.0)
        fp_.quadTo(inward * (flen + 3.8), fy, inward * flen, fy + 2.4)
        fp_.lineTo(inward * 3.5, fy + 2.6)
        fp_.close()
        shape(c, fp_, hand_shade if idx_f == 2 else hand_col, lw_mid * 0.95, v=h_ink)

    th = skia.Path()
    th.moveTo(-inward * 8.0, 7.5)
    th.quadTo(-inward * 3.5, 15.0, inward * 5.0, 13.8)
    th.quadTo(inward * 7.8, 10.0, inward * 3.0, 7.0)
    th.close()
    shape(c, th, hand_shade, lw_mid * 0.92, v=h_ink)
    line(c, inward * 12.0, -5.5, inward * 12.0, 0.0, lw_thin, h_ink, 150)

    c.restore()


def draw_hand_pinch(c, hx_, hy_, theta, side_m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin, sc_h=1.0, show_salt=False):
    d = 1.0 if side_m > 0 else -1.0
    h_ink = auto_ink(hand_col)

    c.save()
    c.translate(float(hx_), float(hy_))
    c.rotate(math.degrees(theta) + 90.0)
    c.scale(float(sc_h), float(sc_h))

    palm = skia.Path()
    palm.moveTo(-8.5, 11.0)
    palm.quadTo(-11.0, 0.0, -8.0, -7.5)
    palm.lineTo(8.5, -7.5)
    palm.quadTo(11.5, 1.0, 8.5, 11.0)
    palm.close()
    c.drawPath(palm, fp(hand_col))
    c.save()
    c.clipPath(palm, doAntiAlias=True)
    c.drawRect(skia.Rect(2.0 * d if d > 0 else -12.0, -9.0, 12.0 if d > 0 else -2.0, 12.0), fp(hand_shade, 165))
    c.restore()
    c.drawPath(palm, ink(lw_outer * 0.85, h_ink))

    for ky in (2.5, 7.2):
        rect(c, -7.8 * d, ky - 2.2, 7.2 * d, ky + 2.2, hand_shade, lw_mid * 0.85, r=2.2, v=h_ink)

    idx_f = skia.Path()
    idx_f.moveTo(3.8 * d, -5.5)
    idx_f.quadTo(11.5 * d, -17.0, 1.5 * d, -22.8)
    idx_f.quadTo(-2.8 * d, -22.2, -1.0 * d, -17.5)
    idx_f.quadTo(4.8 * d, -14.0, -1.8 * d, -5.5)
    idx_f.close()
    shape(c, idx_f, hand_col, lw_mid * 0.98, v=h_ink)

    th_f = skia.Path()
    th_f.moveTo(-5.8 * d, -3.5)
    th_f.quadTo(-13.2 * d, -14.5, -3.0 * d, -21.8)
    th_f.quadTo(1.0 * d, -20.8, -1.0 * d, -16.8)
    th_f.quadTo(-6.2 * d, -12.0, -1.4 * d, -3.5)
    th_f.close()
    shape(c, th_f, hand_col, lw_mid * 0.98, v=h_ink)

    if show_salt:
        sx_, sy_ = -0.5 * d, -25.0
        c.drawCircle(sx_, sy_, 17.0, fp("#FFF8D2", 185, blur=6.0, blend=skia.BlendMode.kPlus))
        c.drawCircle(sx_, sy_, 4.2, fp("#FFFFFF"))
        line(c, sx_ - 15, sy_, sx_ + 15, sy_, lw_thin * 1.4, "#FFFFFF", 245)
        line(c, sx_, sy_ - 15, sx_, sy_ + 15, lw_thin * 1.4, "#FFFFFF", 245)
        line(c, sx_ - 8, sy_ - 8, sx_ + 8, sy_ + 8, lw_thin, GOLD, 220)
        line(c, sx_ - 8, sy_ + 8, sx_ + 8, sy_ - 8, lw_thin, GOLD, 220)

    c.restore()


def draw_hand_glasses(c, hx_, hy_, theta, side_m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin, sc_h=1.0):
    inner_y = 1.0 if side_m > 0 else -1.0
    h_ink = auto_ink(hand_col)

    c.save()
    c.translate(float(hx_), float(hy_))
    c.rotate(math.degrees(theta))
    c.scale(float(sc_h), float(sc_h))

    palm = skia.Path()
    palm.moveTo(-10.0, -7.8)
    palm.lineTo(6.0, -9.2)
    palm.quadTo(10.5, 0.0, 5.5, 9.2)
    palm.lineTo(-10.0, 7.8)
    palm.close()
    shape(c, palm, hand_col, lw_outer * 0.84, v=h_ink)

    for fy_ in (-3.2 * inner_y, 2.2 * inner_y):
        f_p = skia.Path()
        f_p.moveTo(2.0, fy_ - 2.4)
        f_p.lineTo(22.5, fy_ - 1.9)
        f_p.quadTo(25.5, fy_, 22.5, fy_ + 1.9)
        f_p.lineTo(2.0, fy_ + 2.4)
        f_p.close()
        shape(c, f_p, hand_col, lw_mid * 0.92, v=h_ink)

    oval(c, -3.5, -inner_y * 9.5 - 3.5, 8.0, -inner_y * 9.5 + 3.5, hand_shade, lw_mid * 0.86, v=h_ink)
    line(c, 11.0, -3.2 * inner_y, 11.0, 2.2 * inner_y, lw_thin, h_ink, 160)
    c.restore()


def draw_hand_relaxed(c, hx_, hy_, theta, side_m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin, sc_h=1.0, fingers=False):
    inner_y = 1.0 if side_m > 0 else -1.0
    outer_y = -inner_y
    h_ink = auto_ink(hand_col)

    c.save()
    c.translate(float(hx_), float(hy_))
    c.rotate(math.degrees(theta))
    c.scale(float(sc_h), float(sc_h))

    hand_p = skia.Path()
    hand_p.moveTo(-10.5, -7.8)
    hand_p.lineTo(4.0, -10.5)
    hand_p.quadTo(15.5, -8.5, 15.5, 0.0)
    hand_p.quadTo(15.5, 8.8, 4.0, 10.5)
    hand_p.lineTo(-10.5, 7.8)
    hand_p.close()
    c.drawPath(hand_p, fp(hand_col))
    c.save()
    c.clipPath(hand_p, doAntiAlias=True)
    if outer_y > 0:
        c.drawRect(skia.Rect(-12.0, 1.8, 17.0, 12.0), fp(hand_shade, 175))
    else:
        c.drawRect(skia.Rect(-12.0, -12.0, 17.0, -1.8), fp(hand_shade, 175))
    c.restore()
    c.drawPath(hand_p, ink(lw_outer * 0.86, h_ink))

    th = skia.Path()
    th.moveTo(-3.0, inner_y * 7.8)
    th.quadTo(4.5, inner_y * 14.2, 11.2, inner_y * 9.5)
    th.quadTo(12.2, inner_y * 5.2, 5.5, inner_y * 4.5)
    th.close()
    shape(c, th, hand_col, lw_mid * 0.92, v=h_ink)

    line(c, 6.5, -4.0, 14.2, -3.5, lw_thin, h_ink, 170)
    line(c, 6.5, 3.8, 14.2, 3.2, lw_thin, h_ink, 170)

    if fingers:
        for fy_ in (-6.8, -2.2, 2.4, 6.8):
            f_p = skia.Path()
            f_p.moveTo(8.0, fy_ - 2.1)
            f_p.lineTo(22.5, fy_ - 1.6)
            f_p.quadTo(25.2, fy_, 22.5, fy_ + 1.6)
            f_p.lineTo(8.0, fy_ + 2.1)
            f_p.close()
            shape(c, f_p, hand_col, lw_mid * 0.85, v=h_ink)

    c.restore()


def _draw_hand_pen_grip(c, hx_, hy_, theta, side_m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin, sc_h=1.0):
    """Clean natural writing pen grip (wrapped index/middle fingers + thumb cleanly opposing barrel,
    no overhanging finger hook) for Saitama taking notes."""
    inner_y = 1.0 if side_m > 0 else -1.0
    h_ink = auto_ink(hand_col)

    c.save()
    c.translate(float(hx_), float(hy_))
    c.rotate(math.degrees(theta))
    c.scale(float(sc_h), float(sc_h))

    # Back palm behind pen
    palm = skia.Path()
    palm.moveTo(-10.0, -8.0)
    palm.lineTo(6.0, -9.5)
    palm.quadTo(12.5, 0.0, 6.0, 9.5)
    palm.lineTo(-10.0, 8.0)
    palm.close()
    shape(c, palm, hand_col, lw_outer * 0.84, v=h_ink)

    # Blue click pen angled cleanly between thumb and wrapped fingers
    c.save()
    c.rotate(38.0 if side_m > 0 else -38.0)
    rect(c, -3.8, -36.0, 3.8, 18.0, "#2E5496", lw_mid * 0.90, r=2.0, v=auto_ink("#2E5496"))
    rect(c, -2.6, -42.0, 2.6, -35.0, "#E0E4EE", lw_thin * 1.1, r=1.5, v=auto_ink("#E0E4EE"))
    poly(c, [(-3.6, 18.0), (3.6, 18.0), (0.0, 27.0)], "#E4E6EE", lw_mid * 0.75, v=auto_ink("#2E5496"))
    c.restore()

    # Clean horizontal wrapped fingers around pen barrel (below upper collar)
    for idx_f, fy_ in enumerate((-2.8 * inner_y, 2.4 * inner_y)):
        fr = skia.RRect.MakeRectXY(skia.Rect(1.5, fy_ - 2.6, 15.0, fy_ + 2.6), 2.5, 2.5)
        c.drawRRect(fr, fp(hand_shade if idx_f == 1 else hand_col))
        c.drawRRect(fr, ink(lw_mid * 0.85, h_ink))

    # Opposing thumb resting naturally against the side of the barrel
    th = skia.Path()
    th.moveTo(-2.0, inner_y * 7.5)
    th.quadTo(5.0, inner_y * 12.0, 12.0, inner_y * 5.0)
    th.quadTo(11.5, inner_y * 1.5, 5.0, inner_y * 2.5)
    th.close()
    shape(c, th, hand_col, lw_mid * 0.90, v=h_ink)

    c.restore()


def _draw_hand_prop(c, prop, hx_, hy_, theta, side_m, lw_outer, lw_mid, spec, sc_h=1.0, boil=None):
    if not prop or prop in ("salt_grain", "pen"):
        return
    c.save()
    c.translate(float(hx_), float(hy_))
    c.scale(float(sc_h), float(sc_h))
    if prop == "briefcase":
        b_ink = auto_ink("#4A3224")
        c.translate(0.0, 46.0)
        rect(c, -54, -36, 54, 36, "#4A3224", lw_outer * 0.9, r=8, v=b_ink)
        rect(c, -54, 4, 54, 36, "#382418", 0, r=6)
        rect(c, -22, -52, 22, -36, "#322218", lw_mid * 1.1, r=4, v=b_ink)
        line(c, -54, -10, 54, -10, lw_mid, b_ink)
        rect(c, -10, -16, 10, -2, GOLD, lw_mid * 0.85, r=2, v=auto_ink(GOLD))
    elif prop == "coffee":
        c_ink = auto_ink("#C8A068")
        c.translate(0.0, -6.0)
        rect(c, -14, -24, 14, 24, "#C8A068", lw_mid * 1.15, r=4, v=c_ink)
        rect(c, -14, -10, 14, 8, "#3B2820", 0)
        line(c, -14, -10, 14, -10, lw_mid * 0.75, c_ink)
        line(c, -14, 8, 14, 8, lw_mid * 0.75, c_ink)
    elif prop == "chalk":
        c.rotate(math.degrees(theta))
        rect(c, 4, -4.5, 38, 4.5, "#FAF8F2", lw_mid * 0.95, r=2, v=auto_ink("#FAF8F2"))
    elif prop == "cards":
        c.translate(0.0, -14.0)
        card_ink = auto_ink("#FBF9F0")
        for ang in (-32, -16, 0, 16, 32):
            c.save()
            c.rotate(ang)
            rect(c, -26, -42, 26, 4, "#FBF9F0", lw_mid, r=3, v=card_ink)
            line(c, -18, -28, 18, -28, lw_mid * 0.65, "#2F487A")
            line(c, -16, -16, 12, -16, lw_mid * 0.6, RED)
            c.restore()
    c.restore()


def _draw_arm(
    c,
    side,
    arm_spec,
    shoulder_x,
    spec,
    lw_outer,
    lw_mid,
    lw_thin,
    prop=None,
    fingers=False,
    light_dir=-1.0,
    rim_col=None,
    rim_w=5.0,
    is_front_pass=False,
    side_profile=False,
    boil=None,
):
    (sx, sy), (ex, ey), (hx_, hy_), m, show, _, is_point, sc_el, sc_h, pose_name = _solve_arm_joints(
        side, arm_spec, shoulder_x
    )

    dx_f = hx_ - ex
    dy_f = hy_ - ey
    theta = math.atan2(dy_f, dx_f) if (dx_f * dx_f + dy_f * dy_f) > 1e-4 else (math.pi * 0.5)

    outfit = spec.get("outfit", "suit")
    b = _BODY_BUILDS.get(spec.get("body_build", "tailored_regular"), _BODY_BUILDS["tailored_regular"])
    upper_col = spec["suit"]
    upper_shade = spec["suit_d"]
    overlays = []

    if outfit == "gi":
        upper_col = spec["skin"]
        upper_shade = spec["skin_d"]
        sh_cap = (lerp(sx, ex, 0.34), lerp(sy, ey, 0.34))
        overlays.append(((sx, sy), sh_cap, spec["suit"]))
    elif outfit == "armor":
        upper_col = "#2457B8"
        upper_shade = "#183B82"
        if spec.get("glove_col"):
            cuff_a = (lerp(ex, hx_, 0.58), lerp(ey, hy_, 0.58))
            overlays.append((cuff_a, (hx_, hy_), spec["glove_col"]))
    elif outfit == "hero":
        if spec.get("glove_col"):
            cuff_a = (lerp(ex, hx_, 0.58), lerp(ey, hy_, 0.58))
            overlays.append((cuff_a, (hx_, hy_), spec["glove_col"]))
    elif outfit == "meruem":
        upper_col = "#243038"
        upper_shade = "#141C22"
        overlays.append(((ex, ey), (hx_, hy_), spec["skin"]))
    elif outfit == "dio":
        # Canon Part 3 DIO: yellow cropped jacket with long yellow sleeves + gold cuff wristbands!
        upper_col = spec["suit"]
        upper_shade = spec["suit_d"]

    arm_w = b["arm_w"] * (0.92 + 0.08 * sc_el)

    # Blend shoulder cleanly into torso on front-drawn sleeves matching torso color (ZERO pinned noodle balls!)
    blend_sh = bool(
        is_front_pass
        and not side_profile
        and outfit != "armor"
    )
    side_sign = -1.0 if side < 0 else 1.0

    _stroke_seamless_2seg(
        c,
        (sx, sy),
        (ex, ey),
        (hx_, hy_),
        arm_w,
        upper_col,
        upper_shade,
        lw_outer,
        light_dir=light_dir,
        stroke_col=auto_ink(upper_col),
        overlay_segments=overlays,
        rim_col=rim_col,
        rim_w=rim_w,
        blend_shoulder=blend_sh,
        side_sign=side_sign,
    )

    # Subtle anime tailored armpit crease tick when shoulder is seamlessly blended
    if blend_sh:
        armpit_x = sx - side_sign * (arm_w * 0.42)
        line(c, armpit_x, sy + arm_w * 0.36, armpit_x + side_sign * 4.0, sy + arm_w * 0.72, lw_thin, auto_ink(upper_col), 165)

    # Forearm-angle-aligned cuffs / wristbands rotated strictly to `theta`
    if outfit in ("suit", "academy"):
        _draw_aligned_cuff(c, hx_, hy_, theta, arm_w * 0.94, "#FAF8F2", "#DCD6C6", lw_outer, lw_mid, length=11.0, extend=3.5)
    elif outfit == "gi":
        _draw_aligned_cuff(c, hx_, hy_, theta, arm_w * 1.02, "#1C4E9C", "#13366E", lw_outer, lw_mid, length=18.0, extend=2.5)
    elif outfit == "dio":
        _draw_aligned_cuff(c, hx_, hy_, theta, arm_w * 1.04, GOLD, "#B88C1C", lw_outer, lw_mid, length=14.0, extend=2.5)
    elif outfit in ("armor", "hero") and spec.get("glove_col"):
        gc = spec["glove_col"]
        gsh = "#B02424" if gc == "#D63232" else "#D2D0C8"
        _draw_aligned_cuff(c, hx_, hy_, theta, arm_w * 1.04, gc, gsh, lw_outer, lw_mid, length=14.0, extend=2.0)

    if prop and prop not in ("pen", "chalk"):
        _draw_hand_prop(c, prop, hx_, hy_, theta, m, lw_outer, lw_mid, spec, sc_h=sc_h)

    if show:
        hand_col = spec.get("glove_col", spec["skin"])
        hand_shade = (
            spec.get("skin_d", "#C89B70")
            if hand_col == spec["skin"]
            else ("#AA2020" if hand_col == "#D63232" else "#CFCBC0")
        )

        if prop == "pen":
            _draw_hand_pen_grip(c, hx_, hy_, theta, m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin, sc_h=sc_h)
        elif pose_name == "glasses":
            draw_hand_glasses(c, hx_, hy_, theta, m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin, sc_h=sc_h)
        elif pose_name == "pinch":
            draw_hand_forehead_rub(c, hx_, hy_, theta, m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin, sc_h=sc_h)
        elif pose_name == "hold_salt":
            draw_hand_pinch(
                c, hx_, hy_, theta, m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin,
                sc_h=sc_h, show_salt=(prop == "salt_grain"),
            )
        elif is_point and not fingers:
            draw_hand_point(c, hx_, hy_, theta, m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin, sc_h=sc_h)
        else:
            draw_hand_relaxed(
                c, hx_, hy_, theta, m, hand_col, hand_shade, lw_outer, lw_mid, lw_thin,
                sc_h=sc_h, fingers=fingers,
            )

    if prop == "chalk":
        _draw_hand_prop(c, prop, hx_, hy_, theta, m, lw_outer, lw_mid, spec, sc_h=sc_h)


# ---------------------------------------------------------------------------
# Gojo-Inspired Inverted-Trapezoid Torsos & Sharp Tailored Clothing Landmarks
# ---------------------------------------------------------------------------
_JACKET_SPLIT_OUTFITS = frozenset({"suit", "jacket", "haori", "rimuru", "academy", "mage", "cloak"})
_TUCKED_WAIST_OUTFITS = frozenset({"gi", "armor", "hero", "meruem", "dio"})


def _make_torso_path(metrics, spec, back_view=False):
    """Crisp straight-edged inverted-trapezoid upper torso (broad angled shoulders narrowing to
    a raised waist at `WAIST_Y`), with either a sleek tailored flared jacket hem + front split
    OR a high waist-to-pelvis cut so legs read noticeably longer and more athletic!"""
    sw = metrics["shoulder_w"]
    ww = metrics["waist_w"]
    hw = metrics["hem_w"]
    nw = metrics["neck_w"]
    outfit = spec.get("outfit", "suit")

    top = BODY_TOP
    sh_y = top + 20.0
    waist_y = WAIST_Y
    bot = BODY_BOT

    p = skia.Path()
    # Neck base -> crisp trapezius slope -> broad angled shoulders
    p.moveTo(-nw * 1.15, top)
    p.lineTo(nw * 1.15, top)
    p.lineTo(sw * 0.94, sh_y - 4.0)
    p.quadTo(sw + 2.0, sh_y + 2.0, sw, sh_y + 18.0)

    if outfit in _JACKET_SPLIT_OUTFITS:
        # Sharp inverted-trapezoid taper into raised waist, then slight tailored jacket flare
        hem_y = bot - 6.0
        p.lineTo(ww, waist_y)
        p.lineTo(hw, hem_y)
        if not back_view:
            # Crisp tailored jacket front hem with clean inverted-V center split revealing trousers!
            split_top = waist_y + 24.0
            p.lineTo(14.0, hem_y + 2.0)
            p.lineTo(0.0, split_top)
            p.lineTo(-14.0, hem_y + 2.0)
        p.lineTo(-hw, hem_y)
        p.lineTo(-ww, waist_y)
    elif outfit == "dio":
        # Canon Part 3 DIO cropped high-waisted yellow jacket ending right above green heart belt!
        crop_y = waist_y + 12.0
        p.lineTo(ww + 3.0, crop_y)
        p.lineTo(-ww - 3.0, crop_y)
    elif outfit in ("sasuke", "sukuna"):
        # Athletic inverted trapezoid into high obi/rope waist, then crisp martial hip cloth/skirt
        hem_y = bot - 2.0
        p.lineTo(ww, waist_y)
        p.lineTo(hw + 2.0, hem_y)
        p.lineTo(-hw - 2.0, hem_y)
        p.lineTo(-ww, waist_y)
    else:
        # Tucked/bodysuit/gi/armor/meruem: sharp inverted trapezoid right down to waist/hip line
        hem_y = waist_y + 18.0 if outfit in ("armor", "hero", "meruem") else (waist_y + 28.0)
        p.lineTo(ww, waist_y)
        p.lineTo(ww + 5.0, hem_y)
        p.lineTo(-ww - 5.0, hem_y)
        p.lineTo(-ww, waist_y)

    p.lineTo(-sw, sh_y + 18.0)
    p.quadTo(-sw - 2.0, sh_y + 2.0, -sw * 0.94, sh_y - 4.0)
    p.close()
    return p


def _draw_pelvis_trouser_block(c, metrics, spec, lw_outer, lw_thin, light, rim_col, rim_w, hide_legs=False):
    """Draw sleek pelvis/trouser hip block between raised `WAIST_Y` and `BODY_BOT` so legs read
    longer right up to the belt AND connect seamlessly with standing, seated, and DIO's custom legs."""
    if hide_legs:
        return
    ww = metrics["waist_w"]
    hip_w = max(ww + 4.0, 52.0)
    leg_col = spec.get("leg_col", spec["suit"])
    shade_col = spec.get("suit_d", "#181822")
    leg_ink = auto_ink(leg_col)

    pelvis = path_poly([
        (-ww + 2.0, WAIST_Y - 4.0),
        (ww - 2.0, WAIST_Y - 4.0),
        (hip_w, BODY_BOT - 8.0),
        (hip_w * 0.72, BODY_BOT + 4.0),
        (-hip_w * 0.72, BODY_BOT + 4.0),
        (-hip_w, BODY_BOT - 8.0),
    ])
    c.drawPath(pelvis, fp(leg_col))
    c.save()
    c.clipPath(pelvis, doAntiAlias=True)
    if shade_col and shade_col != leg_col:
        sh = skia.Path(pelvis)
        sh.offset(light * 18.0, -6.0)
        diff = skia.Op(pelvis, sh, skia.PathOp.kDifference_PathOp)
        if diff is not None:
            c.drawPath(diff, fp(shade_col))
    # Crisp 5-7px graphic rim-light stripe along lit hip/trouser edge
    rm = skia.Path(pelvis)
    rm.offset(-light * min(rim_w, 7.5), 1.5)
    rdiff = skia.Op(pelvis, rm, skia.PathOp.kDifference_PathOp)
    if rdiff is not None:
        c.drawPath(rdiff, fp(_resolve_rim_color(leg_col, rim_col, a_day=210, a_aura=235)))
    # Crisp vertical fly/trouser crease line
    line(c, 0.0, WAIST_Y + 8.0, 0.0, BODY_BOT - 4.0, lw_thin, leg_ink, 145)
    c.restore()
    c.drawPath(pelvis, ink(lw_outer * 0.92, leg_ink))


def _draw_goku_kanji(c, cx, cy, r, lw_mid, lw_thin):
    circ(c, cx, cy, r, "#FAF8F2", lw_mid, v=auto_ink("#FAF8F2"))
    sw = max(1.3, lw_thin * 1.15)
    line(c, cx - r * 0.42, cy - r * 0.42, cx - r * 0.42, cy + r * 0.45, sw, INK)
    line(c, cx - r * 0.10, cy - r * 0.44, cx + r * 0.48, cy - r * 0.44, sw, INK)
    line(c, cx + r * 0.18, cy - r * 0.44, cx + r * 0.10, cy + r * 0.05, sw, INK)
    line(c, cx - r * 0.16, cy + r * 0.02, cx + r * 0.50, cy + r * 0.02, sw, INK)
    rect(c, cx - r * 0.06, cy + r * 0.14, cx + r * 0.44, cy + r * 0.44, None, sw, v=INK)


def _draw_outfit(
    c,
    body,
    metrics,
    spec,
    lw_outer,
    lw_mid,
    lw_thin,
    light,
    face=0.0,
    wind=0.0,
    coat_open=False,
    back_view=False,
    bounce_y=0.0,
    spring_lag=0.0,
    rim_col=None,
    rim_w=5.5,
    boil=None,
):
    sw = metrics["shoulder_w"]
    ww = metrics["waist_w"]
    outfit = spec.get("outfit", "suit")
    suit_ink = auto_ink(spec["suit"])
    shirt_ink = auto_ink(spec.get("shirt", "#F6F3EA"))
    tie_ink = auto_ink(spec.get("tie", "#E57EB5"))

    c.drawPath(body, fp(spec["suit"]))
    c.save()
    c.clipPath(body, doAntiAlias=True)

    # Hard 2-tone cel shadow clipped strictly inside inverted-trapezoid torso
    sh = skia.Path(body)
    sh.offset(light * 26.0 + face * 6.0, -9.0)
    diff = skia.Op(body, sh, skia.PathOp.kDifference_PathOp)
    if diff is not None:
        c.drawPath(diff, fp(spec["suit_d"]))

    # Crisp, high-contrast 5-7px graphic rim-light stripe clipped along sunlit shoulder & torso edge
    eff_rim_w = min(float(rim_w), 8.2)
    rm = skia.Path(body)
    rm.offset(-light * eff_rim_w, 2.2)
    rm_diff = skia.Op(body, rm, skia.PathOp.kDifference_PathOp)
    if rm_diff is not None:
        c.drawPath(rm_diff, fp(_resolve_rim_color(spec["suit"], rim_col, a_day=215, a_aura=235)))

    if back_view:
        if outfit == "hero":
            rect(c, -sw - 6, BODY_TOP - 4, sw + 6, BODY_BOT + 6, "#F4F4F0", 0)
            line(c, -28, BODY_TOP + 22, -34, BODY_BOT, lw_thin, "#CFCFC4")
            line(c, 28, BODY_TOP + 22, 34, BODY_BOT, lw_thin, "#CFCFC4")
        elif outfit == "gi":
            sash_c = spec.get("sash", "#1C4E9C")
            rect(c, -sw - 8, WAIST_Y - 12, sw + 8, WAIST_Y + 14, sash_c, lw_mid, v=auto_ink(sash_c))
            _draw_goku_kanji(c, 0.0, BODY_TOP + 72.0, 24.0, lw_mid, lw_thin)
        elif outfit == "rimuru":
            rect(c, -sw - 8, BODY_TOP - 6, sw + 8, BODY_TOP + 28, "#1C1C24", lw_mid, v=suit_ink)
            rect(c, -sw - 8, WAIST_Y - 8, sw + 8, WAIST_Y + 12, "#1E202B", lw_mid, v=suit_ink)
        elif outfit == "mage":
            rect(c, -sw - 8, BODY_TOP - 4, sw + 8, BODY_TOP + 38, "#DCE6F6", lw_mid, v=auto_ink("#DCE6F6"))
            for sx in (-38, -13, 13, 38):
                line(c, sx, BODY_TOP - 4, sx, BODY_TOP + 38, lw_mid, "#4E78BE")
        elif outfit == "armor":
            rect(c, -sw + 8, BODY_TOP + 16, sw - 8, WAIST_Y + 14, "#F2F1EC", lw_mid, r=12, v=auto_ink("#F2F1EC"))
            rect(c, -44, BODY_TOP - 4, -22, BODY_TOP + 34, "#E2B94A", lw_mid, v=auto_ink("#E2B94A"))
            rect(c, 22, BODY_TOP - 4, 44, BODY_TOP + 34, "#E2B94A", lw_mid, v=auto_ink("#E2B94A"))
        c.restore()
        c.drawPath(body, ink(lw_outer, suit_ink))
        return

    if outfit == "suit":
        lapel_shift = clamp(face * 8.0 + spring_lag * 2.5, -11.0, 11.0)
        # Crisp white dress shirt V-opening
        v = path_poly([
            (-30 + lapel_shift * 0.4, BODY_TOP - 6),
            (lapel_shift, BODY_TOP + 92),
            (30 + lapel_shift * 0.4, BODY_TOP - 6),
        ])
        c.drawPath(v, fp(spec["shirt"]))
        # Crisp cast shadow tucked beneath shirt collar points
        poly(
            c,
            [
                (-26 + lapel_shift * 0.3, BODY_TOP + 4),
                (lapel_shift * 0.5, BODY_TOP + 30),
                (26 + lapel_shift * 0.3, BODY_TOP + 4),
            ],
            "#C6BFAE",
            0,
        )
        # Structured angled dress shirt collar wings
        for sx in (-1, 1):
            col_wing = path_poly([
                (sx * 24 + lapel_shift * 0.35, BODY_TOP - 6),
                (sx * 5 + lapel_shift * 0.4, BODY_TOP + 15),
                (sx * 26 + lapel_shift * 0.35, BODY_TOP + 22),
            ])
            shape(c, col_wing, "#FAF8F2", lw_thin * 1.15, v=shirt_ink)

        # Sharp Reigen pink necktie with knot + subtle diagonal highlight
        tw = wind * 64.0 + bounce_y * 0.8 + spring_lag * 15.0 + face * 6.5
        tb_y = -abs(wind) * 32.0 - bounce_y * 1.1 - abs(spring_lag) * 7.5
        tie_knot = path_poly([
            (-7.5 + lapel_shift * 0.4, BODY_TOP + 14),
            (7.5 + lapel_shift * 0.4, BODY_TOP + 14),
            (5.5 + lapel_shift * 0.4, BODY_TOP + 26),
            (-5.5 + lapel_shift * 0.4, BODY_TOP + 26),
        ])
        tie_blade = path_poly([
            (-6.0 + lapel_shift * 0.4, BODY_TOP + 25),
            (6.0 + lapel_shift * 0.4, BODY_TOP + 25),
            (11.5 + tw, BODY_TOP + 80 + tb_y * 0.75),
            (tw * 1.12, BODY_TOP + 96 + tb_y),
            (-11.5 + tw, BODY_TOP + 80 + tb_y * 0.75),
        ])
        shape(c, tie_blade, spec["tie"], lw_mid, v=tie_ink)
        shape(c, tie_knot, spec["tie"], lw_mid * 0.9, v=tie_ink)

        # Crisp notched suit lapels, jacket front seam, waist button & pocket flaps
        for sx in (-1, 1):
            lx_off = lapel_shift * 0.45
            lp = skia.Path()
            lp.moveTo(sx * 31 + lx_off, BODY_TOP - 4)
            lp.lineTo(sx * 45 + lx_off, BODY_TOP + 34)
            lp.lineTo(sx * 29 + lx_off, BODY_TOP + 42)
            lp.lineTo(sx * 39 + lx_off, BODY_TOP + 52)
            lp.lineTo(sx * 2 + lx_off, BODY_TOP + 96)
            c.drawPath(lp, ink(lw_mid, suit_ink))
            # Subtle chest dart & waist pocket welt
            line(c, sx * 22, WAIST_Y - 10, sx * 44, WAIST_Y - 6, lw_thin * 1.1, suit_ink)
            line(c, sx * 24, WAIST_Y + 14, sx * 50, WAIST_Y + 16, lw_mid * 0.85, suit_ink)
        # Center jacket closure + crisp buttons at waist
        line(c, lapel_shift * 0.35, BODY_TOP + 96, 0.0, WAIST_Y + 24, lw_mid, suit_ink)
        circ(c, lapel_shift * 0.25 + 6.0, BODY_TOP + 114, 3.6, "#343742", lw_thin, v=suit_ink)
        circ(c, lapel_shift * 0.15 + 5.5, WAIST_Y - 12, 3.6, "#343742", lw_thin, v=suit_ink)
        # Subtle breast pocket welt on left chest
        line(c, 26 + lapel_shift * 0.3, BODY_TOP + 62, 50 + lapel_shift * 0.3, BODY_TOP + 64, lw_mid * 0.85, suit_ink)
        if coat_open:
            poly(c, [(0, BODY_TOP + 76), (-26, BODY_TOP + 86), (-22, WAIST_Y + 10), (0, WAIST_Y + 4)], "#4A4D5C", lw_mid, v=suit_ink)

    elif outfit == "gi":
        v = path_poly([(-34, BODY_TOP - 6), (0, BODY_TOP + 70), (34, BODY_TOP - 6)])
        shape(c, v, spec["shirt"], lw_mid, v=shirt_ink)
        # Sharp gi wrap lapels + athletic chest folds
        line(c, -36, BODY_TOP - 2, 16, WAIST_Y - 10, lw_mid * 1.1, suit_ink)
        line(c, 36, BODY_TOP - 2, -14, WAIST_Y - 10, lw_mid * 1.1, suit_ink)
        line(c, -22, BODY_TOP + 46, -46, BODY_TOP + 86, lw_thin, spec["suit_d"])
        line(c, 22, BODY_TOP + 46, 46, BODY_TOP + 86, lw_thin, spec["suit_d"])
        _draw_goku_kanji(c, 30.0 + face * 10.0, BODY_TOP + 68.0, 16.5, lw_mid, lw_thin)
        # Raised blue martial-arts obi sash right at WAIST_Y
        sash_c = spec.get("sash", "#1C4E9C")
        sash_ink = auto_ink(sash_c)
        rect(c, -sw - 8, WAIST_Y - 14, sw + 8, WAIST_Y + 12, sash_c, lw_mid, v=sash_ink)
        line(c, -ww, WAIST_Y - 2, ww, WAIST_Y - 2, lw_thin, "#103268")
        # Crisp obi knot + sash tail
        rect(c, -11, WAIST_Y - 14, 11, WAIST_Y + 12, "#245BB5", lw_mid * 0.9, r=4, v=sash_ink)
        poly(c, [(-6, WAIST_Y + 10), (4, WAIST_Y + 10), (14, WAIST_Y + 34), (2, WAIST_Y + 32)], sash_c, lw_mid * 0.85, v=sash_ink)

    elif outfit == "sasuke":
        v = path_poly([(-26, BODY_TOP - 6), (0, BODY_TOP + 58), (26, BODY_TOP - 6)])
        shape(c, v, spec["shirt"], lw_mid, v=shirt_ink)
        # High crisp Uchiha collar wings
        for sx in (-1, 1):
            poly(c, [(sx * 22, BODY_TOP - 6), (sx * 46, BODY_TOP + 16), (sx * 20, BODY_TOP + 34)], spec["suit"], lw_mid, v=suit_ink)
        line(c, -18, BODY_TOP + 54, -24, WAIST_Y - 14, lw_thin, spec["suit_d"])
        line(c, 18, BODY_TOP + 54, 24, WAIST_Y - 14, lw_thin, spec["suit_d"])
        # Dark indigo waist apron cloth + raised thick braided purple shimenawa rope belt
        rect(c, -sw - 8, WAIST_Y + 4, sw + 8, BODY_BOT + 4, "#3A4462", lw_mid, v=auto_ink("#3A4462"))
        rope_ink = auto_ink("#75589E")
        rect(c, -sw - 8, WAIST_Y - 16, sw + 8, WAIST_Y + 10, "#75589E", lw_mid, v=rope_ink)
        for rx in range(-44, 48, 16):
            line(c, rx, WAIST_Y - 15, rx + 10, WAIST_Y + 9, lw_thin * 1.1, rope_ink)

    elif outfit == "rimuru":
        sc_sway = spring_lag * 12.0 + wind * 24.0
        # Structured Tempest dark collar + crisp gold V-lapel & front zip
        rect(c, -sw - 8, BODY_TOP - 6, sw + 8, BODY_TOP + 26, "#1C1C24", lw_mid, v=suit_ink)
        poly(
            c,
            [
                (-26, BODY_TOP + 20),
                (-10, BODY_TOP + 24),
                (-16 + sc_sway, BODY_TOP + 72 - bounce_y * 0.6),
                (-34 + sc_sway, BODY_TOP + 64 - bounce_y * 0.6),
            ],
            "#D8DEE8",
            lw_mid,
            v=auto_ink("#D8DEE8"),
        )
        line(c, -32, BODY_TOP + 24, 0, BODY_TOP + 82, lw_mid * 1.25, GOLD)
        line(c, 32, BODY_TOP + 24, 0, BODY_TOP + 82, lw_mid * 1.25, GOLD)
        line(c, 0, BODY_TOP + 82, 0, WAIST_Y + 24, lw_mid * 1.1, GOLD)
        # Raised waist belt + crisp silver buckle
        rect(c, -sw - 8, WAIST_Y - 10, sw + 8, WAIST_Y + 10, "#181A24", lw_mid, v=suit_ink)
        rect(c, -13, WAIST_Y - 12, 13, WAIST_Y + 12, "#D2D8E2", lw_mid * 0.9, r=2, v=auto_ink("#D2D8E2"))

    elif outfit == "jacket":
        # Gojo/Jin-Woo sleek high-collared dark Hunter jacket!
        v = path_poly([(-24, BODY_TOP - 6), (0, BODY_TOP + 66), (24, BODY_TOP - 6)])
        shape(c, v, "#161820", lw_mid, v=suit_ink)
        # Sharp structured upturned jacket lapels & metallic zip/seam details
        for sx in (-1, 1):
            poly(c, [(sx * 20, BODY_TOP - 6), (sx * 44, BODY_TOP + 20), (sx * 16, BODY_TOP + 48)], "#30364A", lw_mid, v=suit_ink)
            line(c, sx * 36, BODY_TOP + 34, sx * 22, WAIST_Y - 6, lw_thin * 1.1, "#444E6B")
            line(c, sx * 22, WAIST_Y - 4, sx * 44, WAIST_Y + 4, lw_mid * 0.85, "#4A5472")
        line(c, 0, BODY_TOP + 66, 0, WAIST_Y + 24, lw_mid, "#5A6688")
        # Raised waist buckle accent
        rect(c, -ww - 6, WAIST_Y - 6, ww + 6, WAIST_Y + 8, "#181B26", lw_thin * 1.1, v=suit_ink)
        rect(c, -9, WAIST_Y - 7, 9, WAIST_Y + 9, "#6E7894", lw_thin, r=2, v=suit_ink)

    elif outfit == "sukuna":
        # Dramatic open cream Jujutsu kimono with broad black lapels & crimson cord obi!
        v = path_poly([(-36, BODY_TOP - 6), (0, BODY_TOP + 90), (36, BODY_TOP - 6)])
        shape(c, v, spec["skin"], lw_mid, v=auto_ink(spec["skin"]))
        poly(c, [(-22, BODY_TOP - 4), (0, BODY_TOP + 38), (22, BODY_TOP - 4)], spec["skin_d"], 0)
        # Subtle clavicle / collarbone ticks
        line(c, -18, BODY_TOP + 22, -5, BODY_TOP + 28, lw_thin, auto_ink(spec["skin"]))
        line(c, 18, BODY_TOP + 22, 5, BODY_TOP + 28, lw_thin, auto_ink(spec["skin"]))
        # Bold overlapping black kimono borders
        poly(c, [(-46, BODY_TOP - 4), (-28, BODY_TOP - 4), (24, WAIST_Y - 8), (4, WAIST_Y - 8)], "#1E1D26", lw_mid, v=suit_ink)
        poly(c, [(46, BODY_TOP - 4), (28, BODY_TOP - 4), (-22, WAIST_Y - 8), (-4, WAIST_Y - 8)], "#1E1D26", lw_mid, v=suit_ink)
        # Raised broad black obi sash + crimson braided cord
        rect(c, -sw - 8, WAIST_Y - 14, sw + 8, WAIST_Y + 14, "#1E1D26", lw_mid, v=suit_ink)
        line(c, -sw - 8, WAIST_Y, sw + 8, WAIST_Y, lw_mid * 1.05, "#C22432")

    elif outfit == "haori":
        # Crisp white Shinigami Captain's Haori over jet-black shihakusho
        rect(c, -26, BODY_TOP - 4, 26, BODY_BOT + 4, "#1B1C22", lw_mid * 1.05, v=suit_ink)
        v = path_poly([(-18, BODY_TOP - 6), (0, BODY_TOP + 38), (18, BODY_TOP - 6)])
        shape(c, v, "#EAE6DC", lw_mid, v=auto_ink("#EAE6DC"))
        # Vertical haori lapel fold lines + raised white waist sash
        line(c, -36, BODY_TOP + 22, -32, BODY_BOT - 12, lw_thin, spec["suit_d"])
        line(c, 36, BODY_TOP + 22, 32, BODY_BOT - 12, lw_thin, spec["suit_d"])
        rect(c, -26, WAIST_Y - 10, 26, WAIST_Y + 10, "#EAE6DC", lw_mid, v=auto_ink("#EAE6DC"))
        line(c, -26, WAIST_Y, 26, WAIST_Y, lw_thin, "#BDB6A4")

    elif outfit == "meruem":
        m_skin_ink = auto_ink(spec["skin"])
        # Muscular dark carapace vest framing segmented pale-sage abdomen
        poly(c, [(-28, BODY_TOP - 4), (28, BODY_TOP - 4), (20, WAIST_Y + 18), (-20, WAIST_Y + 18)], spec["skin"], lw_mid, v=m_skin_ink)
        for ry in (BODY_TOP + 62, BODY_TOP + 92, BODY_TOP + 122):
            line(c, -16, ry, 16, ry, lw_thin, "#6E855C")
        # High contoured abdominal carapace belt
        rect(c, -sw - 8, WAIST_Y - 8, sw + 8, WAIST_Y + 18, "#C6D6B0", lw_mid, v=m_skin_ink)
        line(c, -ww, WAIST_Y + 4, ww, WAIST_Y + 4, lw_thin, "#6E855C")

    elif outfit == "armor":
        # Sleek V-tapered Saiyan battle armor chestplate + gold straps + ribbed midsection
        a_ink = auto_ink("#F2F1EC")
        g_ink = auto_ink("#E2B94A")
        plate = path_poly([
            (-sw + 6, BODY_TOP + 14),
            (sw - 6, BODY_TOP + 14),
            (ww + 2, WAIST_Y + 14),
            (-ww - 2, WAIST_Y + 14),
        ])
        shape(c, plate, "#F2F1EC", lw_mid * 1.1, v=a_ink)
        # Hard 2-tone shadow inside white armor plate
        c.save()
        c.clipPath(plate, doAntiAlias=True)
        sh_a = skia.Path(plate)
        sh_a.offset(light * 22.0, -6.0)
        adiff = skia.Op(plate, sh_a, skia.PathOp.kDifference_PathOp)
        if adiff is not None:
            c.drawPath(adiff, fp("#D2CFC4"))
        c.restore()
        c.drawPath(plate, ink(lw_mid * 1.1, a_ink))
        # Ribbed tan-gold abdominal armor section
        rib_p = path_poly([(-36, BODY_TOP + 82), (36, BODY_TOP + 82), (30, WAIST_Y + 12), (-30, WAIST_Y + 12)])
        shape(c, rib_p, "#E2B94A", lw_mid, v=g_ink)
        for ry in (BODY_TOP + 100, BODY_TOP + 118, BODY_TOP + 136):
            line(c, -32, ry, 32, ry, lw_thin, g_ink)
        # Bold golden Saiyan shoulder straps
        rect(c, -48, BODY_TOP - 4, -22, BODY_TOP + 34, "#E2B94A", lw_mid, v=g_ink)
        rect(c, 22, BODY_TOP - 4, 48, BODY_TOP + 34, "#E2B94A", lw_mid, v=g_ink)
        line(c, 0, BODY_TOP + 18, 0, BODY_TOP + 82, lw_thin * 1.2, a_ink)

    elif outfit == "hero":
        cape_ink = auto_ink("#F4F4F0")
        poly(c, [(-sw - 4, BODY_TOP - 4), (sw + 4, BODY_TOP - 4), (48, BODY_TOP + 34), (-48, BODY_TOP + 34)], "#F4F4F0", lw_mid, v=cape_ink)
        circ(c, -24, BODY_TOP + 20, 7.5, "#22222A", lw_thin, v=cape_ink)
        circ(c, 24, BODY_TOP + 20, 7.5, "#22222A", lw_thin, v=cape_ink)
        line(c, 0, BODY_TOP + 34, 0, WAIST_Y - 8, lw_mid, suit_ink)
        # Raised high black utility belt + gold rectangular buckle
        rect(c, -sw - 8, WAIST_Y - 10, sw + 8, WAIST_Y + 12, "#24242C", lw_mid, v=auto_ink("#24242C"))
        rect(c, -15, WAIST_Y - 12, 15, WAIST_Y + 14, GOLD, lw_mid * 0.9, r=2, v=auto_ink(GOLD))

    elif outfit == "dio":
        # Iconic Part 3 DIO cropped yellow jacket over sleek black turtleneck!
        rect(c, -24, BODY_TOP - 4, 24, WAIST_Y + 16, "#1C1C24", lw_mid, v=suit_ink)
        for sx in (-1, 1):
            poly(c, [(sx * 24, BODY_TOP - 4), (sx * 52, BODY_TOP + 24), (sx * 24, BODY_TOP + 54)], spec["suit"], lw_mid, v=suit_ink)
            line(c, sx * 38, BODY_TOP + 54, sx * 30, WAIST_Y + 8, lw_thin, spec["suit_d"])
        # Bold black & green heart belt sitting right at DIO's raised waist!
        rect(c, -sw - 8, WAIST_Y - 4, sw + 8, WAIST_Y + 16, "#24242C", lw_mid, v=suit_ink)
        heart_b = path_poly([
            (0, WAIST_Y + 16), (-14, WAIST_Y + 4), (-9, WAIST_Y - 6),
            (0, WAIST_Y + 1), (9, WAIST_Y - 6), (14, WAIST_Y + 4),
        ])
        shape(c, heart_b, "#34B864", lw_mid, v=auto_ink("#34B864"))

    elif outfit == "mage":
        rect(c, -sw - 8, BODY_TOP - 4, sw + 8, BODY_TOP + 36, "#DCE6F6", lw_mid, v=auto_ink("#DCE6F6"))
        for sx in (-38, -13, 13, 38):
            line(c, sx, BODY_TOP - 4, sx, BODY_TOP + 36, lw_mid, "#4E78BE")
        line(c, 0, BODY_TOP + 36, 0, WAIST_Y + 24, lw_mid * 1.1, GOLD)
        rect(c, -sw - 8, WAIST_Y - 8, sw + 8, WAIST_Y + 8, "#3B3530", lw_mid * 0.85, v=auto_ink("#3B3530"))
        rect(c, -9, WAIST_Y - 9, 9, WAIST_Y + 9, GOLD, lw_thin, r=2, v=auto_ink(GOLD))

    elif outfit == "cloak":
        v = path_poly([(-30, BODY_TOP - 6), (0, BODY_TOP + 102), (30, BODY_TOP - 6)])
        shape(c, v, spec["shirt"], lw_mid, v=shirt_ink)
        for sx in (-1, 1):
            poly(c, [(sx * 26, BODY_TOP - 6), (sx * 46, BODY_TOP + 18), (sx * 24, BODY_TOP + 34)], spec["shirt"], lw_thin, v=shirt_ink)
        rect(c, -sw - 8, WAIST_Y - 12, sw + 8, WAIST_Y + 10, "#8C2832", lw_mid, v=auto_ink("#8C2832"))

    elif outfit == "gold_armor":
        v = path_poly([(-26, BODY_TOP - 6), (0, BODY_TOP + 52), (26, BODY_TOP - 6)])
        shape(c, v, "#222E58", lw_mid, v=auto_ink("#222E58"))
        line(c, -sw + 10, BODY_TOP + 58, sw - 10, BODY_TOP + 58, lw_mid, suit_ink)
        line(c, -ww + 8, BODY_TOP + 98, ww - 8, BODY_TOP + 98, lw_thin, suit_ink)
        rect(c, -sw - 8, WAIST_Y - 12, sw + 8, WAIST_Y + 14, "#B8242C", lw_mid, v=auto_ink("#B8242C"))

    elif outfit == "academy":
        v = path_poly([(-26, BODY_TOP - 6), (0, BODY_TOP + 74), (26, BODY_TOP - 6)])
        shape(c, v, spec["shirt"], lw_mid, v=shirt_ink)
        for sx in (-1, 1):
            col_w = path_poly([(sx * 22, BODY_TOP - 6), (sx * 4, BODY_TOP + 14), (sx * 24, BODY_TOP + 20)])
            shape(c, col_w, "#FAF8F2", lw_thin, v=shirt_ink)
            # Crisp gold shoulder epaulettes & double-breasted buttons
            line(c, sx * (sw - 8), BODY_TOP + 16, sx * 26, BODY_TOP + 16, lw_mid * 1.2, GOLD)
            circ(c, sx * 16, BODY_TOP + 96, 3.5, GOLD, lw_thin, v=suit_ink)
            circ(c, sx * 14, WAIST_Y - 14, 3.5, GOLD, lw_thin, v=suit_ink)
        poly(c, [(-7, BODY_TOP + 18), (7, BODY_TOP + 18), (10, BODY_TOP + 72), (0, BODY_TOP + 86), (-10, BODY_TOP + 72)], "#B82632", lw_mid, v=tie_ink)

    c.restore()
    c.drawPath(body, ink(lw_outer, suit_ink))


# ---------------------------------------------------------------------------
# Canon-Verified Anime Head Silhouettes, Ears & Clean Layered Hair System
# ---------------------------------------------------------------------------
def _head_rx(spec):
    js = spec.get("jaw_style", spec.get("jaw", "natural_soft"))
    if js in ("smooth_oval", "oval"):
        return 71.0
    if js == "strong_square":
        return 75.5
    if js in ("sharp_v", "sharp"):
        return 72.5
    if spec.get("jaw_delicate"):
        return 71.5
    if spec.get("jaw_firm"):
        return 75.0
    return 73.5


def _make_head_path(R, spec, yaw_v=0.0):
    """Build sleek, canon-differentiated anime head silhouette (slimmed ~14% vs old 98px balloon
    for natural adult/hero proportions and a clean visible neck above the collar!)."""
    js = spec.get("jaw_style", spec.get("jaw", "natural_soft"))
    rx = _head_rx(spec)
    ry_top = R
    chin_x = clamp(float(yaw_v) * 12.0, -12.0, 12.0)
    p = skia.Path()

    if js in ("smooth_oval", "oval"):
        # Iconic Saitama smooth clean bald oval
        p.moveTo(0.0, -ry_top - 2.0)
        p.cubicTo(rx * 0.74, -ry_top - 2.0, rx * 1.02, -ry_top * 0.54, rx * 0.96, 4.0)
        p.cubicTo(rx * 0.90, ry_top * 0.58, rx * 0.52 + chin_x * 0.45, ry_top * 0.96, chin_x * 0.55, ry_top * 0.96)
        p.cubicTo(-rx * 0.52 + chin_x * 0.45, ry_top * 0.96, -rx * 0.90, ry_top * 0.58, -rx * 0.96, 4.0)
        p.cubicTo(-rx * 1.02, -ry_top * 0.54, -rx * 0.74, -ry_top - 2.0, 0.0, -ry_top - 2.0)
        p.close()
        return p

    if js == "strong_square":
        # Sculpted JoJo DIO cheekbones + defined masculine firm square chin
        p.moveTo(0.0, -ry_top)
        p.cubicTo(rx * 0.76, -ry_top, rx * 1.02, -ry_top * 0.50, rx * 0.98, 6.0)
        p.lineTo(rx * 0.94, 30.0)
        p.lineTo(rx * 0.74 + chin_x * 0.25, 58.0)
        p.lineTo(chin_x + 17.5, ry_top * 0.99)
        p.lineTo(chin_x - 17.5, ry_top * 0.99)
        p.lineTo(-rx * 0.74 + chin_x * 0.25, 58.0)
        p.lineTo(-rx * 0.94, 30.0)
        p.lineTo(-rx * 0.98, 6.0)
        p.cubicTo(-rx * 1.02, -ry_top * 0.50, -rx * 0.76, -ry_top, 0.0, -ry_top)
        p.close()
        return p

    if js in ("sharp_v", "sharp"):
        # Sleek modern Gojo / Jin-Woo / Sukuna / Sasuke / Vegeta / Meruem sharp V-jaw
        p.moveTo(0.0, -ry_top)
        p.cubicTo(rx * 0.75, -ry_top, rx * 1.01, -ry_top * 0.50, rx * 0.97, 6.0)
        p.cubicTo(rx * 0.94, 28.0, rx * 0.80 + chin_x * 0.20, 48.0, rx * 0.64 + chin_x * 0.38, 60.0)
        p.lineTo(chin_x + 8.5, ry_top * 0.99)
        p.quadTo(chin_x, ry_top * 1.02, chin_x - 8.5, ry_top * 0.99)
        p.lineTo(-rx * 0.64 + chin_x * 0.38, 60.0)
        p.cubicTo(-rx * 0.80 + chin_x * 0.20, 48.0, -rx * 0.94, 28.0, -rx * 0.97, 6.0)
        p.cubicTo(-rx * 1.01, -ry_top * 0.50, -rx * 0.75, -ry_top, 0.0, -ry_top)
        p.close()
        return p

    # "natural_soft": Lean realistic cheeks + gently rounded natural chin (Reigen, Aizen, Rimuru, Frieren, Goku, Shanks)
    firm = 1.0 if spec.get("jaw_firm") else 0.0
    chin_half = 13.5 if firm else (9.0 if spec.get("jaw_delicate") else 11.5)
    cheek_y = 56.0 if firm else 62.0
    p.moveTo(0.0, -ry_top)
    p.cubicTo(rx * 0.75, -ry_top, rx * 1.01, -ry_top * 0.50, rx * 0.97, 8.0)
    p.cubicTo(rx * 0.95, 32.0, rx * 0.84 + chin_x * 0.20, cheek_y - 8.0, rx * 0.68 + chin_x * 0.35, cheek_y)
    p.quadTo(rx * 0.38 + chin_x * 0.58, ry_top * 0.95, chin_x + chin_half * 0.55, ry_top * 0.97)
    p.quadTo(chin_x, ry_top * 0.99, chin_x - chin_half * 0.55, ry_top * 0.97)
    p.quadTo(-rx * 0.38 + chin_x * 0.58, ry_top * 0.95, -rx * 0.68 + chin_x * 0.35, cheek_y)
    p.cubicTo(-rx * 0.84 + chin_x * 0.20, cheek_y - 8.0, -rx * 0.95, 32.0, -rx * 0.97, 8.0)
    p.cubicTo(-rx * 1.01, -ry_top * 0.50, -rx * 0.75, -ry_top, 0.0, -ry_top)
    p.close()
    return p


def _draw_hair_cel_highlight(c, clip_path, rx, R, spec, light_dir=-1.0, y_off=0.0):
    hair = spec.get("hair")
    if hair in ("saitama", None):
        return
    hi_col = spec.get("hair_hi", "#FFFFFF")
    c.save()
    c.clipPath(clip_path, doAntiAlias=True)
    if hair == "meruem":
        band = path_poly([
            (-rx * 0.68, -R * 0.86 + y_off),
            (-rx * 0.14, -R * 0.98 + y_off),
            (-rx * 0.08, -R * 0.82 + y_off),
            (-rx * 0.60, -R * 0.70 + y_off),
        ])
        c.drawPath(band, fp(hi_col, 175))
        c.restore()
        return

    shift_x = -light_dir * 7.0
    by = -R * 0.62 + y_off
    ribbon = path_poly([
        (-rx * 0.76 + shift_x, by + 9.0),
        (-rx * 0.46 + shift_x, by - 4.0),
        (-rx * 0.34 + shift_x, by + 5.5),
        (-rx * 0.08 + shift_x, by - 7.5),
        (rx * 0.12 + shift_x, by + 3.5),
        (rx * 0.44 + shift_x, by - 4.5),
        (rx * 0.70 + shift_x, by + 8.5),
        (rx * 0.65 + shift_x, by + 18.0),
        (rx * 0.38 + shift_x, by + 7.5),
        (rx * 0.12 + shift_x, by + 14.5),
        (-rx * 0.10 + shift_x, by + 5.5),
        (-rx * 0.34 + shift_x, by + 16.0),
        (-rx * 0.50 + shift_x, by + 8.0),
        (-rx * 0.73 + shift_x, by + 18.0),
    ])
    c.drawPath(ribbon, fp(hi_col, 165))
    c.restore()


def _fill_cel_hair_path(c, path, spec, lw_outer, light_dir=-1.0, rim_col=None, rim_w=5.0, draw_hi=True, y_off=0.0):
    hc = spec.get("hair_col", "#1C1B22")
    hd = spec.get("hair_d", hc)
    h_ink = auto_ink(hc)
    rx = _head_rx(spec)

    c.drawPath(path, fp(hc))
    c.save()
    c.clipPath(path, doAntiAlias=True)
    if hd and hd != hc:
        sh = skia.Path(path)
        sh.offset(light_dir * 14.0, -12.0)
        diff = skia.Op(path, sh, skia.PathOp.kDifference_PathOp)
        if diff is not None:
            c.drawPath(diff, fp(hd, 225))
    rm = skia.Path(path)
    rm.offset(-light_dir * min(float(rim_w) * 0.82, 6.2), 4.0)
    rm_diff = skia.Op(path, rm, skia.PathOp.kDifference_PathOp)
    if rm_diff is not None:
        c.drawPath(rm_diff, fp(_resolve_rim_color(hc, rim_col, a_day=185, a_aura=225)))
    c.restore()

    if draw_hi:
        _draw_hair_cel_highlight(c, path, rx, HEAD_R, spec, light_dir=light_dir, y_off=y_off)

    c.drawPath(path, ink(lw_outer, h_ink))


def _draw_25d_ears(c, spec, R, lw_outer, lw_thin, yaw, pitch_px, light_dir=-1.0, boil=None):
    """Clean stylized anime ears positioned neatly at temple/cheek level."""
    if spec.get("hair") == "meruem":
        return
    rx = _head_rx(spec)
    skin_ink = auto_ink(spec["skin"])
    ox = -yaw * 6.0
    oy = -pitch_px * 0.35
    c.save()
    c.translate(ox, oy)
    for sx in (-1.0, 1.0):
        is_near = (yaw >= 0 and sx < 0) or (yaw < 0 and sx > 0)
        sc_w = (1.0 + 0.16 * abs(yaw)) if is_near else max(0.36, 1.0 - 0.46 * abs(yaw))
        ex = sx * (rx - 3.5)
        ey = 5.0
        if spec.get("elf_ears"):
            ear = path_poly([
                (ex, ey - 8.5),
                (ex + sx * 35.0 * sc_w, ey - 20.0),
                (ex + sx * 22.0 * sc_w, ey + 2.5),
                (ex + sx * 3.0 * sc_w, ey + 15.0),
            ])
            c.drawPath(ear, fp(spec["skin"]))
            c.save()
            c.clipPath(ear, doAntiAlias=True)
            c.drawRect(skia.Rect(ex - 42, ey + 1.5, ex + 42, ey + 20.0), fp(spec["skin_d"], 180))
            c.restore()
            c.drawPath(ear, ink(lw_outer * 0.85, skin_ink))
            line(c, ex + sx * 6.0 * sc_w, ey - 1.5, ex + sx * 20.0 * sc_w, ey - 10.0, lw_thin, skin_ink)
        else:
            ear = skia.Path()
            ear.moveTo(ex, ey - 13.0)
            ear.cubicTo(
                ex + sx * 13.5 * sc_w, ey - 13.0,
                ex + sx * 12.5 * sc_w, ey + 8.0,
                ex + sx * 2.5 * sc_w, ey + 14.5,
            )
            ear.lineTo(ex - sx * 2.0, ey + 9.0)
            ear.close()
            c.drawPath(ear, fp(spec["skin"]))
            c.save()
            c.clipPath(ear, doAntiAlias=True)
            c.drawCircle(ex + sx * 4.0 * sc_w, ey + 3.0, 6.8 * sc_w, fp(spec["skin_d"], 195))
            c.restore()
            c.drawPath(ear, ink(lw_outer * 0.84, skin_ink))
            h_arc = skia.Path()
            h_arc.moveTo(ex + sx * 2.8 * sc_w, ey - 5.5)
            h_arc.quadTo(ex + sx * 7.6 * sc_w, ey - 1.0, ex + sx * 3.5 * sc_w, ey + 6.0)
            c.drawPath(h_arc, ink(lw_thin, skin_ink))
    c.restore()


def _draw_hair_back(c, spec, R, lw_outer, lw_thin, face, wind, spring_lag=0.0, light_dir=-1.0, rim_col=None, rim_w=5.0, boil=None):
    """Canon-accurate back hair layer — COMPLETELY eliminates bulbous helmet/wig domes!
    Every character explicitly declares `back_hair` (no catch-all round nape blob!)."""
    bh = spec.get("back_hair", "none")
    if bh == "none" or spec.get("hair") in ("saitama", "meruem", None):
        return

    rx = _head_rx(spec)
    w_off = wind * 24.0 + spring_lag * 10.0
    sp_y = spring_lag * 5.5

    if bh == "long":
        # Rimuru: loose tapered flowing silver-blue strands cascading behind neck & shoulders
        # (clean open gap beside cheeks & jawline — ZERO chin-enclosing blue hood!)
        for sx in (-1.0, 1.0):
            # Outer flowing tapered lock behind shoulder
            outer_s = skia.Path()
            outer_s.moveTo(sx * (rx - 14.0), 16.0)
            outer_s.cubicTo(
                sx * (rx + 10.0) + w_off * 0.35, 58.0,
                sx * (rx + 18.0) + w_off * 0.8, 108.0,
                sx * (rx + 2.0) + w_off, 152.0 + sp_y,
            )
            outer_s.quadTo(
                sx * (rx - 10.0) + w_off * 0.75, 118.0,
                sx * (rx - 18.0) + w_off * 0.45, 140.0 + sp_y * 0.8,
            )
            outer_s.cubicTo(
                sx * (rx - 22.0) + w_off * 0.3, 98.0,
                sx * (rx - 28.0), 58.0,
                sx * (rx - 30.0), 22.0,
            )
            outer_s.close()
            _fill_cel_hair_path(c, outer_s, spec, lw_outer * 0.94, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=False)

        # Central back-hair veil visible softly below/behind neck between shoulders
        center_s = skia.Path()
        center_s.moveTo(-rx * 0.56, 46.0)
        center_s.lineTo(-rx * 0.62 + w_off * 0.5, 134.0 + sp_y)
        center_s.lineTo(-rx * 0.24 + w_off * 0.65, 116.0 + sp_y * 0.7)
        center_s.lineTo(0.0 + w_off * 0.75, 144.0 + sp_y)
        center_s.lineTo(rx * 0.24 + w_off * 0.65, 116.0 + sp_y * 0.7)
        center_s.lineTo(rx * 0.62 + w_off * 0.5, 134.0 + sp_y)
        center_s.lineTo(rx * 0.56, 46.0)
        center_s.close()
        _fill_cel_hair_path(c, center_s, spec, lw_outer * 0.90, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=False)
        return

    if bh == "twintails":
        # Frieren: two sleek long tapered silver twin-tails flowing from behind her elf ears
        for sx in (-1.0, 1.0):
            tail = skia.Path()
            tail.moveTo(sx * (rx - 10.0), -18.0)
            tail.cubicTo(
                sx * (rx + 28.0) + w_off * 0.3, 4.0,
                sx * (rx + 36.0) + w_off * 0.75, 62.0,
                sx * (rx + 20.0) + w_off, 132.0 + sp_y,
            )
            tail.quadTo(
                sx * (rx + 4.0) + w_off * 0.7, 94.0,
                sx * (rx - 2.0) + w_off * 0.5, 118.0 + sp_y * 0.7,
            )
            tail.cubicTo(
                sx * (rx + 2.0) + w_off * 0.25, 66.0,
                sx * (rx - 2.0), 22.0,
                sx * (rx - 14.0), -2.0,
            )
            tail.close()
            _fill_cel_hair_path(c, tail, spec, lw_outer * 0.94, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=False)
        return

    if bh == "nape_tufts":
        if spec.get("hair") == "dio":
            # Part 3 DIO: dramatic wild golden crown flares + crisp shaggy blonde nape tips ONLY behind neck!
            crown_flares = path_poly([
                (-rx + 2, -24), (-rx - 34, -56), (-rx - 4, -64),
                (-rx - 26, -108), (-46, -90), (-30, -138),
                (0, -102), (32, -138), (48, -90),
                (rx + 26, -108), (rx + 4, -64), (rx + 34, -56), (rx - 2, -24),
            ])
            _fill_cel_hair_path(c, crown_flares, spec, lw_outer, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=False)
            # Clean tapered Part 3 nape tufts peeking ONLY behind neck/collar (jawline & cheeks 100% open!)
            for sx in (-1.0, 1.0):
                tuft = path_poly([
                    (sx * 24.0, 46.0),
                    (sx * 54.0 + w_off * 0.3, 74.0),
                    (sx * 46.0 + w_off * 0.45, 96.0 + sp_y * 0.5),
                    (sx * 32.0 + w_off * 0.3, 82.0),
                    (sx * 28.0 + w_off * 0.35, 102.0 + sp_y * 0.5),
                    (sx * 14.0, 74.0),
                ])
                _fill_cel_hair_path(c, tuft, spec, lw_outer * 0.88, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=False)
        else:
            # Shanks: loose tousled crimson nape strands peeking cleanly behind his neck ONLY!
            for sx in (-1.0, 1.0):
                tuft = path_poly([
                    (sx * 22.0, 42.0),
                    (sx * 50.0 + w_off * 0.35, 76.0 + sp_y * 0.4),
                    (sx * 36.0 + w_off * 0.45, 94.0 + sp_y * 0.6),
                    (sx * 24.0 + w_off * 0.3, 78.0),
                    (sx * 14.0, 92.0 + sp_y * 0.5),
                    (sx * 8.0, 62.0),
                ])
                _fill_cel_hair_path(c, tuft, spec, lw_outer * 0.88, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=False)
        return

    if bh == "spiky_goku":
        # Canon Goku: asymmetrical outward spikes (3 large left, 2 large right, tall crown, 2 lower-rear spikes)
        # Strictly open spiky silhouette — ZERO cheek-hugging dome!
        pts = [
            (-rx + 10, -40), (-rx - 68 + w_off * 0.35, -72 + sp_y), (-rx - 14, -22),
            (-rx - 78 + w_off * 0.45, -8 + sp_y), (-rx - 12, 12), (-rx - 46 + w_off * 0.3, 36 + sp_y), (-rx + 14, 24),
            (-52, -68), (-102 + w_off * 0.35, -132 + sp_y), (-30, -84),
            (-12 + w_off * 0.3, -152 + sp_y), (18, -86), (92 + w_off * 0.35, -136 + sp_y), (54, -66),
            (rx + 60 + w_off * 0.45, -74 + sp_y), (rx + 12, -26), (rx + 64 + w_off * 0.35, 10 + sp_y),
            (rx + 6, 22), (rx + 36 + w_off * 0.25, 38 + sp_y), (rx - 14, 28),
        ]
        _fill_cel_hair_path(c, path_poly(pts), spec, lw_outer, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=False)
        return

    if bh == "spiky_sasuke":
        # Canon Shippuden Sasuke: iconic spiky duckbutt rear flare behind the crown
        d = -1 if face >= 0 else 1
        pts = [
            (d * 34, -76), (d * 124 + w_off * 0.35, -118 + sp_y), (d * 68, -46),
            (d * 134 + w_off * 0.4, -26 + sp_y), (d * 68, 6), (d * 108 + w_off * 0.3, 36 + sp_y), (d * 46, 32),
            (-d * 48, -60), (-d * 86, -94 + sp_y * 0.4), (-d * 32, -80), (0, -104),
        ]
        _fill_cel_hair_path(c, path_poly(pts), spec, lw_outer, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=False)
        return

    if bh == "spiky_vegeta":
        # Canon Vegeta: tall iconic upward-swept black flame spikes strictly ABOVE ears!
        pts = [
            (-rx + 4, -22), (-rx - 18, -94), (-58, -84),
            (-68 + w_off * 0.2, -142 + sp_y * 0.45), (-28, -118), (0 + w_off * 0.28, -176 + sp_y),
            (30, -118), (68 + w_off * 0.2, -142 + sp_y * 0.45), (58, -84),
            (rx + 18, -94), (rx - 4, -22),
        ]
        _fill_cel_hair_path(c, path_poly(pts), spec, lw_outer, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=False)
        return

    if bh == "spiky_up":
        # Canon Archer Gilgamesh: sleek regal golden-blonde crown swept strictly upward above ears!
        pts = [
            (-rx + 4, -22), (-rx - 16, -90), (-54, -82), (-52 + w_off * 0.2, -146 + sp_y * 0.4),
            (-14, -108), (8 + w_off * 0.25, -158 + sp_y * 0.5), (38, -108), (70 + w_off * 0.2, -138 + sp_y * 0.4),
            (60, -80), (rx + 18, -84), (rx - 4, -22),
        ]
        _fill_cel_hair_path(c, path_poly(pts), spec, lw_outer, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=False)
        return


def _build_hair_front_path(spec, R, face, wind, bounce_y=0.0, spring_lag=0.0):
    """Build sleek, crisp canon front hair (used for BOTH hair fill AND +6px bang cast shadow).
    Strictly returns None for Saitama (bald) and Meruem (carapace helmet — ZERO human bangs)."""
    hair = spec.get("hair")
    if hair in ("saitama", "meruem", None):
        return None
    rx = _head_rx(spec)
    fs = face * 12.0
    w_off = wind * 26.0 + spring_lag * 8.5
    by = -bounce_y * 0.42 + spring_lag * 4.5

    p = skia.Path()

    if hair == "reigen":
        # Neat short parted salaryman blonde hair — clean tapered sideburns ending at upper-ear,
        # ZERO bulky cheek/ear lump!
        p.moveTo(-rx - 2, -14)
        p.arcTo(skia.Rect(-rx - 3, -R - 9, rx + 3, R + 2), 186, 168, False)
        p.lineTo(rx + 2, -14)
        p.lineTo(rx - 4, 10)
        p.lineTo(rx - 13, -24)
        p.lineTo(44 + fs + w_off, -18 + by)
        p.lineTo(28 + fs + w_off * 0.7, -48 + by * 0.4)
        p.lineTo(6 + fs + w_off, -14 + by)
        p.lineTo(-14 + fs + w_off * 0.65, -50 + by * 0.4)
        p.lineTo(-36 + fs + w_off, -16 + by)
        p.lineTo(-54 + fs + w_off * 0.45, -42 + by * 0.4)
        p.lineTo(-rx + 13, -24)
        p.lineTo(-rx + 4, 10)
        p.close()
        return p

    if hair == "jinwoo":
        # Sleek sharp layered K-anime black bangs + clean short undercut sideburns exposing ears & V-jaw!
        p.moveTo(-rx - 2, -14)
        p.arcTo(skia.Rect(-rx - 3, -R - 10, rx + 3, R + 2), 185, 170, False)
        p.lineTo(rx + 2, -14)
        p.lineTo(rx - 3, 14)
        p.lineTo(rx - 14, -28)
        p.lineTo(42 + fs + w_off * 0.4, -12 + by)
        p.lineTo(24 + fs, -48)
        p.lineTo(2 + fs + w_off * 0.45, -8 + by)
        p.lineTo(-20 + fs, -48)
        p.lineTo(-42 + fs + w_off * 0.4, -12 + by)
        p.lineTo(-56 + fs, -40)
        p.lineTo(-rx + 14, -28)
        p.lineTo(-rx + 3, 14)
        p.close()
        return p

    if hair == "aizen":
        # Neat Soul Society Captain parted brown crown + short tapered sideburns (NO wide bob dome!)
        p.moveTo(-rx - 2, -12)
        p.arcTo(skia.Rect(-rx - 3, -R - 8, rx + 3, R + 2), 185, 170, False)
        p.lineTo(rx + 2, -12)
        p.lineTo(rx - 4, 16)
        p.lineTo(rx - 14, -30)
        p.cubicTo(38 + fs, -56, -38 + fs, -56, -rx + 14, -30)
        p.lineTo(-rx + 4, 16)
        p.close()
        return p

    if hair == "goku":
        p.moveTo(-rx + 1, -24)
        p.arcTo(skia.Rect(-rx - 2, -R - 6, rx + 2, R + 2), 192, 156, False)
        p.lineTo(rx - 1, -24)
        p.lineTo(rx - 9, 10)
        p.lineTo(rx - 17, -26)
        p.lineTo(46 + fs + w_off * 0.35, -24 + by)
        p.lineTo(26 + fs, -48)
        p.lineTo(10 + fs + w_off * 0.4, -12 + by)
        p.lineTo(-8 + fs, -48)
        p.lineTo(-30 + fs + w_off * 0.35, -14 + by)
        p.lineTo(-46 + fs, -44)
        p.lineTo(-rx + 17, -26)
        p.lineTo(-rx + 9, 10)
        p.close()
        return p

    if hair == "sasuke":
        # Sleek open center bangs + slender tapered cheek-framing Shippuden side locks
        p.moveTo(-rx + 1, -14)
        p.arcTo(skia.Rect(-rx - 3, -R - 7, rx + 3, R + 2), 188, 164, False)
        p.lineTo(rx - 1, -14)
        p.quadTo(rx + 3, 20, rx - 14 + w_off * 0.3, 56 + by * 0.45)
        p.quadTo(rx - 12, 14, rx - 19, -32)
        p.lineTo(28 + fs + w_off * 0.25, -12 + by)
        p.lineTo(10 + fs, -48)
        p.lineTo(-4 + fs + w_off * 0.25, -8 + by)
        p.lineTo(-22 + fs, -46)
        p.lineTo(-rx + 19, -32)
        p.quadTo(-rx + 12, 14, -rx + 14 + w_off * 0.3, 56 + by * 0.45)
        p.quadTo(-rx - 3, 20, -rx + 1, -14)
        p.close()
        return p

    if hair == "rimuru":
        # Delicate wispy bangs + slender tapered framing strands (NO puffy hood!)
        p.moveTo(-rx + 1, -18)
        p.arcTo(skia.Rect(-rx - 2, -R - 5, rx + 2, R + 2), 188, 164, False)
        p.lineTo(rx - 1, -18)
        p.quadTo(rx + 2, 18, rx - 13 + w_off * 0.35, 52 + by * 0.5)
        p.quadTo(rx - 12, 12, rx - 17, -34)
        p.lineTo(36 + fs + w_off * 0.3, -18 + by)
        p.lineTo(20 + fs, -50)
        p.lineTo(4 + fs + w_off * 0.3, -16 + by)
        p.lineTo(-10 + fs, -52)
        p.lineTo(-28 + fs + w_off * 0.3, -18 + by)
        p.lineTo(-44 + fs, -46)
        p.lineTo(-rx + 17, -34)
        p.quadTo(-rx + 12, 12, -rx + 13 + w_off * 0.35, 52 + by * 0.5)
        p.quadTo(-rx - 2, 18, -rx + 1, -18)
        p.close()
        return p

    if hair == "sukuna":
        # Swept-up spiky pink crown off forehead (clean undercut temples & exposed V-jaw!)
        p.moveTo(-rx + 4, -30)
        p.lineTo(-rx - 20, -72)
        p.lineTo(-rx + 2, -78)
        p.lineTo(-rx * 0.86 + w_off * 0.2, -118 + by * 0.4)
        p.lineTo(-34, -96)
        p.lineTo(-10 + w_off * 0.25, -130 + by * 0.5)
        p.lineTo(22, -98)
        p.lineTo(62 + w_off * 0.2, -120 + by * 0.4)
        p.lineTo(rx - 2, -78)
        p.lineTo(rx + 20, -72)
        p.lineTo(rx - 4, -30)
        p.cubicTo(42 + fs, -64, -42 + fs, -64, -rx + 4, -30)
        p.close()
        return p

    if hair == "vegeta":
        # Iconic steep M-shaped widow's peak hairline
        p.moveTo(-rx - 1, -24)
        p.arcTo(skia.Rect(-rx - 2, -R - 5, rx + 2, R + 2), 192, 156, False)
        p.lineTo(rx + 1, -24)
        p.lineTo(rx - 9, 8)
        p.lineTo(rx - 16, -28)
        p.lineTo(42 + fs, -64)
        p.lineTo(18 + fs, -48)
        p.lineTo(0 + fs, -18)
        p.lineTo(-18 + fs, -48)
        p.lineTo(-42 + fs, -64)
        p.lineTo(-rx + 16, -28)
        p.lineTo(-rx + 9, 8)
        p.close()
        return p

    if hair == "dio":
        # Part 3 DIO wild layered golden front bangs + sleek tapered cheek sideburns
        p.moveTo(-rx - 1, -18)
        p.arcTo(skia.Rect(-rx - 2, -R - 6, rx + 2, R + 2), 188, 164, False)
        p.lineTo(rx + 1, -18)
        p.quadTo(rx - 1, 18, rx - 14, 38)
        p.quadTo(rx - 14, 2, rx - 18, -26)
        p.lineTo(42 + fs, -22 + by)
        p.lineTo(22 + fs, -48)
        p.lineTo(0 + fs, -18 + by)
        p.lineTo(-22 + fs, -48)
        p.lineTo(-42 + fs, -22 + by)
        p.lineTo(-rx + 18, -26)
        p.quadTo(-rx + 14, 2, -rx + 14, 38)
        p.quadTo(-rx + 1, 18, -rx - 1, -18)
        p.close()
        return p

    if hair == "frieren":
        # Center-parted pale silver bangs + delicate tapered side locks in front of elf ears
        p.moveTo(-rx - 1, -6)
        p.arcTo(skia.Rect(-rx - 2, -R - 5, rx + 2, R + 2), 182, 176, False)
        p.lineTo(rx + 1, -6)
        p.quadTo(rx - 2, 24, rx - 13, 46)
        p.quadTo(rx - 13, 10, rx - 15, -30)
        p.lineTo(20 + fs, -22 + by)
        p.lineTo(0 + fs, -48)
        p.lineTo(-20 + fs, -22 + by)
        p.lineTo(-rx + 15, -30)
        p.quadTo(-rx + 13, 10, -rx + 13, 46)
        p.quadTo(-rx + 2, 24, -rx - 1, -6)
        p.close()
        return p

    if hair == "shanks":
        # Tousled parted crimson hair + clean tapered side locks exposing strong adult jaw
        p.moveTo(-rx - 2, -8)
        p.arcTo(skia.Rect(-rx - 3, -R - 7, rx + 3, R + 2), 182, 176, False)
        p.lineTo(rx + 2, -8)
        p.quadTo(rx - 3, 20, rx - 13, 36)
        p.quadTo(rx - 13, 6, rx - 15, -30)
        p.lineTo(30 + fs, -16 + by)
        p.lineTo(6 + fs, -48)
        p.lineTo(-16 + fs, -14 + by)
        p.lineTo(-44 + fs, -42)
        p.lineTo(-rx + 15, -30)
        p.quadTo(-rx + 13, 6, -rx + 13, 36)
        p.quadTo(-rx + 3, 20, -rx - 2, -8)
        p.close()
        return p

    if hair == "gilgamesh":
        p.moveTo(-rx - 1, -24)
        p.arcTo(skia.Rect(-rx - 2, -R - 5, rx + 2, R + 2), 192, 156, False)
        p.cubicTo(34 + fs, -58, -34 + fs, -58, -rx - 1, -24)
        p.close()
        return p

    if hair == "anos":
        # Sharp layered jet-black bangs + crisp short tapered sideburns exposing ears & V-jaw
        p.moveTo(-rx - 2, -12)
        p.arcTo(skia.Rect(-rx - 3, -R - 7, rx + 3, R + 2), 184, 172, False)
        p.lineTo(rx + 2, -12)
        p.lineTo(rx - 3, 16)
        p.lineTo(rx - 14, -28)
        p.lineTo(36 + fs, -12 + by)
        p.lineTo(16 + fs, -48)
        p.lineTo(0 + fs, -10 + by)
        p.lineTo(-18 + fs, -48)
        p.lineTo(-38 + fs, -14 + by)
        p.lineTo(-rx + 14, -28)
        p.lineTo(-rx + 3, 16)
        p.close()
        return p

    return None


def _draw_hair_front(
    c,
    spec,
    R,
    lw_outer,
    lw_mid,
    lw_thin,
    face,
    wind,
    bounce_y=0.0,
    spring_lag=0.0,
    light_dir=-1.0,
    rim_col=None,
    rim_w=5.0,
    front_path=None,
    boil=None,
):
    hair = spec.get("hair")
    hc = spec.get("hair_col", "#1C1B22")
    hd = spec.get("hair_d", hc)
    h_ink = auto_ink(hc)
    rx = _head_rx(spec)
    fs = face * 12.0
    w_off = wind * 26.0 + spring_lag * 8.5
    by = -bounce_y * 0.42 + spring_lag * 4.5

    # Saitama: strictly bald! Clean white specular shine arc ONLY!
    if hair == "saitama":
        gl = skia.Path()
        gl.addArc(skia.Rect(-rx + 18, -R + 14, rx - 22, R - 22), 205, 42)
        c.drawPath(gl, ink(lw_outer * 1.12, (255, 255, 255), 190))
        return

    # Meruem: dark-emerald carapace helmet + purple temple plates + vertical ear plates ONLY!
    if hair == "meruem":
        crest_col = spec.get("crest_col", "#5A3E82")
        for sx in (-1, 1):
            rect(c, sx * (rx - 11) - 8, -20, sx * (rx - 11) + 8, 38, "#9EB386", lw_mid, r=5, v=auto_ink("#9EB386"))
        cap = skia.Path()
        cap.moveTo(-rx - 20, -28)
        cap.cubicTo(-rx - 8, -R - 50, rx + 8, -R - 50, rx + 20, -28)
        cap.cubicTo(rx + 4, -14, -rx - 4, -14, -rx - 20, -28)
        cap.close()
        _fill_cel_hair_path(c, cap, spec, lw_outer, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=True, y_off=-14.0)
        poly(c, [(-18, -R - 26), (18, -R - 26), (24, -28), (-24, -28)], "#2C3D42", lw_mid, v=h_ink)
        for sx in (-1, 1):
            oval(c, sx * 44 - 19, -R - 6, sx * 44 + 19, -42, crest_col, lw_mid, v=auto_ink(crest_col))
        return

    # Sukuna clean shaved dark undercut temples
    if hair == "sukuna":
        for sx in (-1, 1):
            uc = path_poly([(sx * (rx - 1), -24), (sx * (rx - 12), -36), (sx * (rx - 10), 4), (sx * (rx - 1), -2)])
            shape(c, uc, "#26242C", lw_mid, v=auto_ink("#26242C"))

    p = front_path if front_path is not None else _build_hair_front_path(spec, R, face, wind, bounce_y, spring_lag)
    if p is not None:
        y_hi_off = -18.0 if hair in ("vegeta", "gilgamesh", "sukuna") else 0.0
        _fill_cel_hair_path(c, p, spec, lw_outer, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=True, y_off=y_hi_off)

    # Extra canon strand details & accessories
    if hair == "reigen":
        # Subtle anime part flow ticks
        line(c, -14 + fs, -50, -20 + fs, -74, lw_thin, hd)
        line(c, 26 + fs, -48, 22 + fs, -70, lw_thin, hd)
    elif hair == "sukuna":
        for dx_h in (-30, 0, 30):
            line(c, dx_h + fs * 0.5, -66, dx_h * 1.15 + fs * 0.35, -94, lw_thin * 1.1, "#C76878")
    elif hair == "aizen":
        # Signature loose brown front strand draping between brows
        strand = skia.Path()
        strand.moveTo(12 + fs, -56)
        strand.quadTo(26 + fs + w_off * 0.22, -28, 6 + fs + w_off * 0.25, -4 + by)
        strand.quadTo(10 + fs, -28, 0 + fs, -54)
        strand.close()
        shape(c, strand, hc, lw_mid, v=h_ink)
    elif hair == "dio":
        hb_ink = auto_ink("#2EB85C")
        rect(c, -rx + 2, -56, rx - 2, -40, "#2EB85C", lw_mid, r=5, v=hb_ink)
        heart = path_poly([
            (fs, -34), (fs - 14, -47), (fs - 8, -58),
            (fs, -50), (fs + 8, -58), (fs + 14, -47),
        ])
        shape(c, heart, "#2EB85C", lw_mid, v=hb_ink)


# ---------------------------------------------------------------------------
# Sharp Modern Anime Eyes, JoJo Face, Back Head & Side-Profile Head
# ---------------------------------------------------------------------------
def _draw_sharingan(c, ex, ey, sq, lw_mid, lw_thin, spin_deg=0.0):
    eye_box = skia.Path()
    eye_box.moveTo(ex - 14.5 * sq, ey - 4.5)
    eye_box.quadTo(ex, ey - 11.5, ex + 14.5 * sq, ey - 4.5)
    eye_box.quadTo(ex + 11.5 * sq, ey + 9.5, ex, ey + 9.5)
    eye_box.quadTo(ex - 11.5 * sq, ey + 9.5, ex - 14.5 * sq, ey - 4.5)
    eye_box.close()

    c.drawPath(eye_box, fp("#FBFBF7"))
    c.save()
    c.clipPath(eye_box, doAntiAlias=True)
    c.drawCircle(ex, ey + 1.0, 10.2 * sq, fp("#D91622"))
    c.drawCircle(ex, ey + 1.0, 10.2 * sq, ink(lw_thin * 1.1, INK))
    c.drawCircle(ex, ey + 1.0, 6.0 * sq, ink(lw_thin * 0.85, INK, 185))
    c.drawCircle(ex, ey + 1.0, 2.5 * sq, fp(INK))
    for i in range(3):
        ang = math.radians(spin_deg + i * 120.0)
        tx = ex + math.cos(ang) * 6.0 * sq
        ty = ey + 1.0 + math.sin(ang) * 6.0
        c.drawCircle(tx, ty, 2.0, fp(INK))
    c.drawCircle(ex - 3.0 * sq, ey - 2.6, 1.8, fp((255, 255, 255), 225))
    c.restore()

    c.drawPath(eye_box, ink(lw_mid, INK))
    line(c, ex - 15 * sq, ey - 4.8, ex + 15 * sq, ey - 4.8, lw_mid * 1.4, INK)


def _draw_shock_eye(c, ex, ey, sq, lw_mid, lw_thin, iris_col):
    eye_box = skia.Path()
    eye_box.moveTo(ex - 14.5 * sq, ey - 5.5)
    eye_box.quadTo(ex, ey - 14.5, ex + 14.5 * sq, ey - 5.5)
    eye_box.quadTo(ex + 12.5 * sq, ey + 10.5, ex, ey + 10.5)
    eye_box.quadTo(ex - 12.5 * sq, ey + 10.5, ex - 14.5 * sq, ey - 5.5)
    eye_box.close()

    c.drawPath(eye_box, fp("#FBFBF7"))
    c.save()
    c.clipPath(eye_box, doAntiAlias=True)
    c.drawCircle(ex, ey, 7.2 * sq, fp(iris_col))
    c.drawCircle(ex, ey, 7.2 * sq, ink(lw_thin, INK))
    c.drawCircle(ex, ey, 2.6 * sq, fp(INK))
    c.drawCircle(ex - 2.2 * sq, ey - 2.4, 1.8, fp("#FFFFFF"))
    c.restore()
    c.drawPath(eye_box, ink(lw_mid, INK))
    line(c, ex - 15 * sq, ey - 5.5, ex + 15 * sq, ey - 5.5, lw_mid * 1.45, INK)


def _draw_intense_awe_eye(c, ex, ey, sq, lw_mid, iris_col, px_off=0.0):
    eye_box = skia.Path()
    eye_box.moveTo(ex - 14.5 * sq, ey - 5.5)
    eye_box.lineTo(ex + 14.5 * sq, ey - 5.5)
    eye_box.lineTo(ex + 11.0 * sq, ey + 7.5)
    eye_box.lineTo(ex - 11.0 * sq, ey + 7.5)
    eye_box.close()

    c.drawPath(eye_box, fp("#FBFBF7"))
    c.save()
    c.clipPath(eye_box, doAntiAlias=True)
    c.drawCircle(ex + px_off * 0.55, ey + 0.5, 4.8 * sq, fp(iris_col))
    c.drawCircle(ex + px_off * 0.55, ey + 0.5, 2.0 * sq, fp(INK))
    c.drawCircle(ex - 1.6 * sq + px_off * 0.4, ey - 1.8, 1.6, fp("#FFFFFF"))
    c.restore()
    c.drawPath(eye_box, ink(lw_mid, INK))
    line(c, ex - 16 * sq, ey - 6.0, ex + 16 * sq, ey - 6.0, lw_mid * 1.5, INK)


def _draw_jojo_face(c, fx, eyy, lw_outer, lw_mid, lw_thin, yaw, pitch_px, eyes, mouth, brow, brow_tilt, spec):
    skin_ink = auto_ink(spec["skin"])
    for sx in (-1, 1):
        ck = skia.Path()
        ck.moveTo(fx + sx * 44, eyy + 9)
        ck.lineTo(fx + sx * 32, eyy + 30)
        ck.lineTo(fx + sx * 21, eyy + 46)
        c.drawPath(ck, ink(lw_mid, INK))
        for hi in range(3):
            hx_ = fx + sx * (40 - hi * 5)
            hy_ = eyy + 20 + hi * 8
            line(c, hx_, hy_, hx_ - sx * 8, hy_ + 4, lw_thin, "#8E6846")
        line(c, fx + sx * 49, eyy - 22, fx + sx * 44, eyy + 4, lw_thin * 1.2, INK)

    nx_off = fx * 1.08
    nose = skia.Path()
    nose.moveTo(nx_off - 3, eyy - 14)
    nose.lineTo(nx_off + 4.5, eyy + 16)
    nose.lineTo(nx_off - 3.5, eyy + 19)
    c.drawPath(nose, ink(lw_mid, skin_ink))
    poly(c, [(nx_off - 3, eyy - 12), (nx_off + 4.5, eyy + 16), (nx_off - 8, eyy + 12)], fp("#B58962", 160), 0)

    for ex0 in (-26.0, 26.0):
        ex = ex0 + fx
        far = (yaw > 0 and ex0 > 0) or (yaw < 0 and ex0 < 0)
        sq = math.cos(abs(yaw) * 0.65) if far else 1.0
        inner = 1.0 if ex0 < 0 else -1.0

        if eyes == "closed":
            e = skia.Path()
            e.moveTo(ex - 13 * sq, eyy)
            e.quadTo(ex, eyy + 5.5, ex + 13 * sq, eyy)
            c.drawPath(e, ink(lw_mid * 1.25, INK))
        else:
            eb = skia.Path()
            eb.moveTo(ex - 15 * sq, eyy - 4.5)
            eb.lineTo(ex + 15 * sq, eyy - 4.5)
            eb.lineTo(ex + 11.5 * sq, eyy + 8.5)
            eb.lineTo(ex - 11.5 * sq, eyy + 8.5)
            eb.close()
            c.drawPath(eb, fp("#FBFBF7"))
            c.save()
            c.clipPath(eb, doAntiAlias=True)
            c.drawCircle(ex, eyy + 1.5, 8.0 * sq, fp("#D89624"))
            c.drawCircle(ex, eyy + 1.5, 8.0 * sq, ink(lw_thin, INK))
            c.drawCircle(ex, eyy + 1.5, 3.2 * sq, fp(INK))
            c.drawCircle(ex - 2.6 * sq, eyy - 1.8, 1.8, fp("#FFFFFF"))
            c.restore()
            c.drawPath(eb, ink(lw_mid, INK))
            line(c, ex - 16.5 * sq, eyy - 5.2, ex + 16.5 * sq, eyy - 5.2, lw_outer * 0.9, INK)
            line(c, ex - 9 * sq, eyy + 12, ex + 9 * sq, eyy + 12, lw_thin, "#7A583A")

        by = eyy - 19.0 - brow * 6.5
        y_l = by + (brow_tilt * 6.5 if inner < 0 else -brow_tilt * 6.5)
        y_r = by + (brow_tilt * 6.5 if inner > 0 else -brow_tilt * 6.5)
        poly(
            c,
            [
                (ex - 14 * sq, y_l - 3.5),
                (ex + 14 * sq, y_r - 3.5),
                (ex + 12.5 * sq, y_r + 2.8),
                (ex - 12.5 * sq, y_l + 2.8),
            ],
            INK,
            0,
        )

    mx, my = nx_off, 40.0 + pitch_px
    if mouth == "smirk":
        m = skia.Path()
        m.moveTo(mx - 16, my + 2)
        m.quadTo(mx + 3, my + 7, mx + 19, my - 5)
        c.drawPath(m, ink(lw_mid * 1.15, skin_ink))
    else:
        ul = skia.Path()
        ul.moveTo(mx - 15, my + 2)
        ul.lineTo(mx - 4.5, my - 2.5)
        ul.lineTo(mx, my)
        ul.lineTo(mx + 4.5, my - 2.5)
        ul.lineTo(mx + 15, my + 2)
        c.drawPath(ul, ink(lw_mid, skin_ink))
        line(c, mx - 11, my + 6.5, mx + 11, my + 6.5, lw_thin * 1.2, "#8E6648")
    line(c, mx - 5.5, my + 19, mx + 5.5, my + 19, lw_thin * 1.1, skin_ink)


def _draw_back_head(c, spec, R, lw_outer, lw_mid, lw_thin, wind, glance_side=0.0, light_dir=-1.0, rim_col=None, rim_w=5.0, boil=None):
    hair = spec.get("hair")
    hc = spec.get("hair_col", "#1C1B22")
    skin_ink = auto_ink(spec["skin"])
    h_ink = auto_ink(hc)
    rx = _head_rx(spec)

    if abs(glance_side) > 0.15:
        d = 1.0 if glance_side > 0 else -1.0
        circ(c, d * (rx - 4), 4, 12, spec["skin"], lw_mid, v=skin_ink)

    _draw_hair_back(c, spec, R, lw_outer, lw_thin, face=glance_side, wind=wind, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w)

    head = _make_head_path(R, spec, 0.0)

    if hair == "saitama":
        c.drawPath(head, fp(spec["skin"]))
        c.save()
        c.clipPath(head, doAntiAlias=True)
        lit = skia.Path(head)
        lit.offset(-7.0, -14.0)
        diff = skia.Op(head, lit, skia.PathOp.kDifference_PathOp)
        if diff is not None:
            c.drawPath(diff, fp(spec["skin_d"]))
        c.restore()
        c.drawPath(head, ink(lw_outer, skin_ink))
        gl = skia.Path()
        gl.addArc(skia.Rect(-rx + 18, -R + 14, rx - 22, R - 22), 210, 46)
        c.drawPath(gl, ink(lw_outer * 1.12, (255, 255, 255), 185))
    elif hair == "meruem":
        c.drawPath(head, fp(spec["skin"]))
        c.drawPath(head, ink(lw_outer, skin_ink))
        _draw_hair_front(c, spec, R, lw_outer, lw_mid, lw_thin, 0.0, wind, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w)
    else:
        c.drawPath(head, fp(hc))
        c.save()
        c.clipPath(head, doAntiAlias=True)
        c.drawRect(skia.Rect(-rx - 4, R - 22, rx + 4, R + 6), fp(spec["skin"]))
        nape = path_poly([
            (-rx - 4, R - 22), (-46, R - 8), (-18, R - 26), (0, R - 6),
            (22, R - 24), (48, R - 10), (rx + 4, R - 22), (rx + 4, -R - 4), (-rx - 4, -R - 4),
        ])
        c.drawPath(nape, fp(hc))
        c.restore()
        _draw_hair_cel_highlight(c, head, rx, R, spec, light_dir=light_dir)
        c.drawPath(head, ink(lw_outer, h_ink))


def _draw_side_profile_head(
    c, spec, R, lw_outer, lw_mid, lw_thin, face, eyes, mouth, brow, brow_tilt,
    salt_nose=False, mouth_shape=None, light_dir=-1.0, rim_col=None, rim_w=5.0, boil=None
):
    d = 1.0 if face >= 0.0 else -1.0
    hair = spec.get("hair")
    skin_ink = auto_ink(spec["skin"])
    rx = _head_rx(spec)

    # Sleek structured anime side-profile head silhouette (defined brow ridge, nose, sharp chin/jaw!)
    head = skia.Path()
    head.moveTo(0.0, -R)
    head.cubicTo(d * rx * 0.72, -R, d * rx * 0.96, -R * 0.56, d * rx * 0.94, -18.0)
    head.lineTo(d * (rx * 1.08), 8.0)
    head.lineTo(d * (rx * 0.94), 16.0)
    head.lineTo(d * (rx * 0.96), 44.0)
    head.quadTo(d * (rx * 0.92), 72.0, d * (rx * 0.62), R * 0.94)
    head.lineTo(d * 8.0, R * 0.90)
    head.cubicTo(-d * rx * 0.62, R * 0.86, -d * rx * 0.98, 42.0, -d * rx * 0.98, 0.0)
    head.cubicTo(-d * rx * 0.98, -R * 0.60, -d * rx * 0.66, -R, 0.0, -R)
    head.close()

    c.drawPath(head, fp(spec["skin"]))
    c.save()
    c.clipPath(head, doAntiAlias=True)
    lit = skia.Path(head)
    lit.offset(-d * 13.0, -16.0)
    sh_diff = skia.Op(head, lit, skia.PathOp.kDifference_PathOp)
    if sh_diff is not None:
        c.drawPath(sh_diff, fp(spec["skin_d"]))
    rm = skia.Path(head)
    rm.offset(-light_dir * min(float(rim_w) * 0.8, 6.0), 2.0)
    rm_diff = skia.Op(head, rm, skia.PathOp.kDifference_PathOp)
    if rm_diff is not None:
        c.drawPath(rm_diff, fp(_resolve_rim_color(spec["skin"], rim_col, a_day=180, a_aura=220)))
    c.restore()
    c.drawPath(head, ink(lw_outer, skin_ink))

    ex = d * 42.0
    eyy = -6.0
    if eyes == "wide":
        oval(c, ex - 10, eyy - 12, ex + 10, eyy + 12, "#FBFBF7", lw_mid, v=INK)
        c.drawCircle(ex + d * 3.5, eyy, 4.0, fp(spec.get("eye_col", INK)))
    elif eyes == "closed":
        line(c, ex - 10, eyy, ex + 10, eyy, lw_mid * 1.15, INK)
    else:
        c.drawOval(skia.Rect(ex - 4.5, eyy - 7.5, ex + 4.5, eyy + 7.5), fp(spec.get("eye_col", INK)))
        line(c, ex - 8 * d, eyy - 7.5, ex + 9 * d, eyy - 6.0, lw_mid * 1.15, INK)
    by = eyy - 21.0 - brow * 6.5
    line(c, ex - 10, by - brow_tilt * 4.5, ex + 10, by + brow_tilt * 4.5, lw_mid * 1.15, INK)

    mx = d * 58.0
    my = 38.0
    code = str(mouth_shape).upper() if mouth_shape is not None else None
    if code == "D":
        oval(c, mx - 11, my - 6, mx + 11, my + 10, "#5A1A1E", lw_mid, v=skin_ink)
    elif code == "C":
        oval(c, mx - 9.5, my - 4.5, mx + 9.5, my + 8, "#5A1A1E", lw_mid, v=skin_ink)
    elif code in ("E", "F"):
        oval(c, mx - 7, my - 4.5, mx + 7, my + 5.5, "#5A1A1E", lw_mid, v=skin_ink)
    elif code in ("B", "G", "H"):
        rect(c, mx - 8, my - 3, mx + 8, my + 4.5, "#5A1A1E", lw_mid * 0.9, r=3, v=skin_ink)
    elif mouth in ("open", "mid"):
        oval(c, mx - 9, my - 4.5, mx + 9, my + 7, "#5A1A1E", lw_mid, v=skin_ink)
    else:
        line(c, mx - 12 * d, my, mx + 7 * d, my, lw_mid * 1.15, skin_ink)

    if hair == "meruem":
        crest_col = spec.get("crest_col", "#5A3E82")
        cap = skia.Path()
        cap.moveTo(-d * (rx + 18), -22)
        cap.cubicTo(-d * (rx + 6), -R - 46, d * (rx + 4), -R - 46, d * (rx + 14), -30)
        cap.cubicTo(d * 18, -16, -d * 36, -12, -d * (rx + 18), -22)
        cap.close()
        _fill_cel_hair_path(c, cap, spec, lw_outer, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w, draw_hi=True, y_off=-14.0)
        oval(c, -d * 28 - 24, -R - 10, -d * 28 + 24, -38, crest_col, lw_mid, v=auto_ink(crest_col))
        rect(c, -d * 14 - 8.5, -20, -d * 14 + 8.5, 38, "#9EB386", lw_mid, r=5, v=auto_ink("#9EB386"))
    else:
        _draw_hair_front(c, spec, R * 0.96, lw_outer, lw_mid, lw_thin, d * 0.65, 0.0, light_dir=light_dir, rim_col=rim_col, rim_w=rim_w)

    if salt_nose:
        nx = d * (rx * 1.05)
        ny = 6.0
        salt_ink = auto_ink("#FFFFFF")
        for dx, dy, sr in ((0, -3.5, 3.6), (3.5 * d, 0, 3.2), (-2 * d, 3.5, 3.0), (2 * d, 6.5, 2.6), (-3.5 * d, -1, 2.8)):
            circ(c, nx + dx, ny + dy, sr, "#FFFFFF", lw_thin, v=salt_ink)


# ---------------------------------------------------------------------------
# 5 Clean Cartoon-Matched Anime Mouth Shapes Mapped from Rhubarb Codes
# ---------------------------------------------------------------------------
def _draw_resting_mouth(c, mx, my, rest_style, yaw_v, lw_mid, lw_thin, m_ink):
    if rest_style == "smile":
        m = skia.Path()
        m.moveTo(mx - 14.5, my - 1)
        m.quadTo(mx, my + 10, mx + 14.5, my - 1)
        c.drawPath(m, ink(lw_mid * 1.12, m_ink))
        return
    if rest_style == "smirk":
        d = 1.0 if yaw_v >= 0 else -1.0
        m = skia.Path()
        m.moveTo(mx - 13.5 * d, my + 2.5)
        m.quadTo(mx + 3.5 * d, my + 9, mx + 19 * d, my - 6.5)
        c.drawPath(m, ink(lw_mid * 1.18, m_ink))
        return
    if rest_style == "frown":
        m = skia.Path()
        m.moveTo(mx - 13.5, my + 6.5)
        m.quadTo(mx, my - 4.5, mx + 13.5, my + 6.5)
        c.drawPath(m, ink(lw_mid * 1.15, m_ink))
        return
    if rest_style == "scowl":
        m = skia.Path()
        m.moveTo(mx - 16, my + 7.5)
        m.quadTo(mx, my - 6.5, mx + 16, my + 7.5)
        c.drawPath(m, ink(lw_mid * 1.20, m_ink))
        return
    if rest_style == "grit":
        rect(c, mx - 16, my - 4.5, mx + 16, my + 8.5, "#FAFAF4", lw_mid, r=4, v=m_ink)
        line(c, mx - 14, my + 2, mx + 14, my + 2, lw_thin * 1.1, m_ink)
        for tx in (-7, 0, 7):
            line(c, mx + tx, my - 3.5, mx + tx, my + 7.5, lw_thin, m_ink)
        return
    line(c, mx - 12.5, my + 2, mx + 12.5, my + 2, lw_mid * 1.12, m_ink)


def _draw_rhubarb_mouth(c, mx, my, code, mouth_mood, rest_mouth, yaw_v, lw_mid, lw_thin, m_ink=INK):
    sh_code = str(code).strip().upper()
    mood = str(mouth_mood or "smug").strip().lower()
    is_angry = mood in ("angry", "scolding")
    is_deadpan = mood == "deadpan"

    if sh_code in ("X", "A"):
        valid_rest = {"smile", "smirk", "flat", "frown", "scowl", "grit"}
        if rest_mouth in valid_rest:
            rest_use = rest_mouth
        elif is_angry:
            rest_use = "frown"
        elif is_deadpan:
            rest_use = "flat"
        elif mood == "excited":
            rest_use = "smile"
        else:
            rest_use = "smirk"
        _draw_resting_mouth(c, mx, my, rest_use, yaw_v, lw_mid, lw_thin, m_ink)
        return

    if sh_code in ("B", "G", "H"):
        if is_angry:
            mw = 13.5
            mp = skia.Path()
            mp.moveTo(mx - mw, my + 4.0)
            mp.quadTo(mx, my - 4.0, mx + mw, my + 4.0)
            mp.lineTo(mx + mw * 0.86, my + 9.2)
            mp.quadTo(mx, my + 4.5, mx - mw * 0.86, my + 9.2)
            mp.close()
            c.drawPath(mp, fp("#52141A"))
            c.save()
            c.clipPath(mp, doAntiAlias=True)
            c.drawRect(skia.Rect(mx - mw - 2, my - 5.0, mx + mw + 2, my + 2.2), fp("#FAFAF4"))
            c.restore()
            c.drawPath(mp, ink(lw_mid, m_ink))
        elif is_deadpan:
            rc = skia.Rect(mx - 12.5, my - 3.2, mx + 12.5, my + 6.5)
            rr = skia.RRect.MakeRectXY(rc, 3.8, 3.8)
            c.drawRRect(rr, fp("#5A1A1E"))
            c.save()
            cp = skia.Path()
            cp.addRRect(rr)
            c.clipPath(cp, doAntiAlias=True)
            c.drawRect(skia.Rect(mx - 13.0, my - 3.8, mx + 13.0, my + 0.5), fp("#FAFAF4"))
            c.restore()
            c.drawRRect(rr, ink(lw_mid, m_ink))
        else:
            mw = 13.0
            mp = skia.Path()
            mp.moveTo(mx - mw, my - 1.8)
            mp.quadTo(mx, my - 0.5, mx + mw, my - 1.8)
            mp.cubicTo(mx + mw * 0.85, my + 8.5, mx - mw * 0.85, my + 8.5, mx - mw, my - 1.8)
            mp.close()
            c.drawPath(mp, fp("#5A1A1E"))
            c.save()
            c.clipPath(mp, doAntiAlias=True)
            c.drawRect(skia.Rect(mx - mw - 2, my - 2.8, mx + mw + 2, my + 1.6), fp("#FAFAF4"))
            c.restore()
            c.drawPath(mp, ink(lw_mid, m_ink))
        return

    if sh_code == "C":
        if is_angry:
            mw, mh = 16.5, 13.5
            mp = skia.Path()
            mp.moveTo(mx - mw, my + 5.5)
            mp.quadTo(mx, my - 7.0, mx + mw, my + 5.5)
            mp.lineTo(mx + mw * 0.86, my + mh + 2.5)
            mp.quadTo(mx, my + mh * 0.45 + 3.0, mx - mw * 0.86, my + mh + 2.5)
            mp.close()
            c.drawPath(mp, fp("#52141A"))
            c.save()
            c.clipPath(mp, doAntiAlias=True)
            c.drawRect(skia.Rect(mx - mw - 2, my - 7.5, mx + mw + 2, my + 2.2), fp("#FAFAF4"))
            c.drawOval(skia.Rect(mx - 8.5, my + mh * 0.65, mx + 8.5, my + mh + 6.5), fp("#C8525A"))
            c.restore()
            c.drawPath(mp, ink(lw_mid * 1.05, m_ink))
        elif is_deadpan:
            rc = skia.Rect(mx - 14.5, my - 4.5, mx + 14.5, my + 11.0)
            rr = skia.RRect.MakeRectXY(rc, 6.0, 6.0)
            c.drawRRect(rr, fp("#5A1A1E"))
            c.save()
            cp = skia.Path()
            cp.addRRect(rr)
            c.clipPath(cp, doAntiAlias=True)
            c.drawRect(skia.Rect(mx - 15.0, my - 5.0, mx + 15.0, my + 0.0), fp("#FAFAF4"))
            c.drawOval(skia.Rect(mx - 8.5, my + 6.5, mx + 8.5, my + 14.0), fp("#C4545C"))
            c.restore()
            c.drawRRect(rr, ink(lw_mid * 1.02, m_ink))
        else:
            mw, mh = 16.5, 14.5
            mp = skia.Path()
            mp.moveTo(mx - mw, my - 3.5)
            mp.quadTo(mx, my - 1.8, mx + mw, my - 3.5)
            mp.cubicTo(mx + mw * 0.90, my + mh, mx - mw * 0.90, my + mh, mx - mw, my - 3.5)
            mp.close()
            c.drawPath(mp, fp("#5A1A1E"))
            c.save()
            c.clipPath(mp, doAntiAlias=True)
            c.drawRect(skia.Rect(mx - mw - 2, my - 4.5, mx + mw + 2, my + 1.5), fp("#FAFAF4"))
            c.drawOval(skia.Rect(mx - 9.0, my + mh * 0.45, mx + 9.0, my + mh + 4.5), fp("#D05860"))
            c.restore()
            c.drawPath(mp, ink(lw_mid * 1.02, m_ink))
        return

    if sh_code == "D":
        if is_angry:
            mw, mh = 20.5, 20.5
            mp = skia.Path()
            mp.moveTo(mx - mw, my + 7.0)
            mp.quadTo(mx, my - 9.5, mx + mw, my + 7.0)
            mp.lineTo(mx + mw * 0.86, my + mh * 0.86 + 6.0)
            mp.quadTo(mx, my + mh * 0.44 + 6.0, mx - mw * 0.86, my + mh * 0.86 + 6.0)
            mp.close()
            c.drawPath(mp, fp("#52141A"))
            c.save()
            c.clipPath(mp, doAntiAlias=True)
            c.drawRect(skia.Rect(mx - mw - 2, my - 10.0, mx + mw + 2, my + 2.8), fp("#FAFAF4"))
            c.drawOval(skia.Rect(mx - 11.0, my + mh * 0.48 + 2.8, mx + 11.0, my + mh + 9.0), fp("#C8525A"))
            c.drawRect(skia.Rect(mx - mw - 2, my + mh * 0.68 + 3.5, mx + mw + 2, my + mh + 11.0), fp("#FAFAF4"))
            c.restore()
            c.drawPath(mp, ink(lw_mid * 1.08, m_ink))
        elif is_deadpan:
            rc = skia.Rect(mx - 16.5, my - 5.5, mx + 16.5, my + 16.5)
            rr = skia.RRect.MakeRectXY(rc, 8.2, 8.2)
            c.drawRRect(rr, fp("#5A1A1E"))
            c.save()
            cp = skia.Path()
            cp.addRRect(rr)
            c.clipPath(cp, doAntiAlias=True)
            c.drawRect(skia.Rect(mx - 17.0, my - 6.0, mx + 17.0, my + 0.5), fp("#FAFAF4"))
            c.drawOval(skia.Rect(mx - 10.0, my + 9.5, mx + 10.0, my + 20.0), fp("#C8565E"))
            c.restore()
            c.drawRRect(rr, ink(lw_mid * 1.05, m_ink))
        else:
            mw, mh = 20.0, 22.5
            mp = skia.Path()
            mp.moveTo(mx - mw, my - 5.5)
            mp.quadTo(mx, my - 3.2, mx + mw, my - 5.5)
            mp.cubicTo(mx + mw * 0.94, my + mh, mx - mw * 0.94, my + mh, mx - mw, my - 5.5)
            mp.close()
            c.drawPath(mp, fp("#5A1A1E"))
            c.save()
            c.clipPath(mp, doAntiAlias=True)
            c.drawRect(skia.Rect(mx - mw - 2, my - 6.5, mx + mw + 2, my + 2.2), fp("#FAFAF4"))
            c.drawOval(skia.Rect(mx - 11.5, my + mh * 0.42, mx + 11.5, my + mh + 5.5), fp("#D05860"))
            c.restore()
            c.drawPath(mp, ink(lw_mid * 1.05, m_ink))
        return

    if sh_code in ("E", "F"):
        if is_angry:
            rx, ry, cy = 9.5, 9.0, my + 4.0
            oval(c, mx - rx, cy - ry, mx + rx, cy + ry, "#52141A", lw_mid, v=m_ink)
            line(c, mx - 5.5, cy - ry + 3.0, mx + 5.5, cy - ry + 3.0, lw_thin, "#FAFAF4")
        elif is_deadpan:
            rx, ry, cy = 8.8, 8.2, my + 3.5
            oval(c, mx - rx, cy - ry, mx + rx, cy + ry, "#5A1A1E", lw_mid, v=m_ink)
        else:
            rx, ry, cy = 9.5, 8.8, my + 3.2
            mp = skia.Path()
            mp.addOval(skia.Rect(mx - rx, cy - ry, mx + rx, cy + ry))
            c.drawPath(mp, fp("#5A1A1E"))
            c.save()
            c.clipPath(mp, doAntiAlias=True)
            c.drawOval(skia.Rect(mx - 6.0, cy + 1.8, mx + 6.0, cy + ry + 3.2), fp("#D05860"))
            c.restore()
            c.drawPath(mp, ink(lw_mid, m_ink))
        return

    _draw_resting_mouth(c, mx, my, "flat", yaw_v, lw_mid, lw_thin, m_ink)


def _draw_mood_mouth(c, mx, my, mouth, mouth_mood, yaw_v, lw_mid, lw_thin, mouth_shape=None, m_ink=INK):
    if mouth_shape is not None:
        code = str(mouth_shape).strip().upper()
        if code in RHUBARB_CODES:
            _draw_rhubarb_mouth(c, mx, my, code, mouth_mood, mouth, yaw_v, lw_mid, lw_thin, m_ink=m_ink)
            return

    if isinstance(mouth, str) and mouth.strip().upper() in RHUBARB_CODES:
        _draw_rhubarb_mouth(c, mx, my, mouth.strip().upper(), mouth_mood, None, yaw_v, lw_mid, lw_thin, m_ink=m_ink)
        return

    if mouth in ("smile", "smirk", "flat", "frown", "scowl", "grit"):
        _draw_resting_mouth(c, mx, my, mouth, yaw_v, lw_mid, lw_thin, m_ink)
        return

    legacy_map = {"mid": "C", "open": "D", "shout": "D", "o": "E"}
    mapped = legacy_map.get(str(mouth).strip().lower(), "X")
    _draw_rhubarb_mouth(c, mx, my, mapped, mouth_mood, None, yaw_v, lw_mid, lw_thin, m_ink=m_ink)


# ---------------------------------------------------------------------------
# Main Character Renderer (Sleek Gojo-Inspired Proportions & Locked Anchors)
# ---------------------------------------------------------------------------
def draw_char(
    c,
    x,
    y,
    s,
    spec,
    face=0.0,
    yaw=None,
    pitch=0.0,
    spring_lag=0.0,
    eyes="dot",
    mouth="smile",
    mouth_mood="smug",
    mouth_shape=None,
    brow=0.0,
    brow_tilt=0.0,
    arms=("down", "down"),
    props=(None, None),
    tilt=0.0,
    body_tilt=0.0,
    bob=0.0,
    squash=0.0,
    sweat=-1.0,
    dread=0.0,
    vein=0.0,
    vein_side=None,
    light=-1,
    rim=None,
    legs=None,
    pupil=0.0,
    pupil_y=0.0,
    sparkle=0.0,
    wind=0.0,
    eye_glow=None,
    sharingan_spin=0.0,
    salt_nose=False,
    seated=False,
    hide_legs=False,
    coat_open=False,
    back_view=False,
    glance_side=0.0,
    side_profile=False,
    crouch=0.0,
    fingers=(False, False),
    frame_idx=0,
    boil_seed=None,
    enable_boil=None,
):
    """Draw sleek Gojo-inspired cel-shaded anime character with:
    - Slimmed canon-differentiated heads (~14% slimmer) & exposed visible neck
    - Broad angled inverted-trapezoid torsos, raised waist/belt break & longer tapered legs
    - Seamless blended 2-pass continuous arm/elbow joints (zero detached shoulder balls!)
    - Crisp 5-7 px scene-aware graphic rim-light stripes (warm golden sunlight in daylight,
      colored aura strictly on active power-up states)
    - 100% locked floor y, desk y, and wrist targets for complete `scenes.py` compatibility."""
    lw_outer, lw_mid, lw_thin = line_weights(s)
    rim_w = _rim_stripe_width(s, max_local=8.5)
    R = HEAD_R
    rx = _head_rx(spec)
    skin_ink = auto_ink(spec["skin"])

    base_face = clamp(float(face), -0.85, 0.85)
    yaw_delta = 0.0 if yaw is None else clamp(float(yaw) - base_face, -0.10, 0.10)
    yaw_v = clamp(base_face + yaw_delta, -0.85, 0.85)
    pitch_px = clamp(float(pitch) * 10.0, -2.5, 2.5)

    metrics = _build_metrics(spec, yaw_v=yaw_v, side_profile=side_profile)
    shoulder_x = (
        18.0
        if side_profile
        else max(metrics["shoulder_w"] - metrics["arm_w"] * 0.44, 48.0)
    )
    bounce_y = bob * 0.25 + squash * 36.0

    if spec.get("always_sharingan") and eyes != "closed":
        eyes = "sharingan"

    c.save()
    c.translate(float(x), float(y))
    c.scale(float(s), float(s))

    if spec.get("outfit") == "meruem":
        td = -1.0 if (side_profile and yaw_v >= 0.0) else 1.0
        tail = skia.Path()
        tail.moveTo(td * 26, BODY_BOT - 24)
        tail.cubicTo(td * 124, BODY_BOT - 18, td * 138, BODY_BOT + 72, td * 82, BODY_BOT + 92)
        c.drawPath(tail, ink(lw_outer * 2.4, auto_ink("#8CA680")))
        c.drawPath(tail, ink(lw_outer * 1.55, "#8CA680"))

    _draw_legs(
        c, spec, lw_outer, lw_mid, lw_thin,
        face=yaw_v, legs=legs, seated=seated,
        side_profile=side_profile, crouch=crouch,
        hide_legs=hide_legs, light_dir=light,
        rim_col=rim, rim_w=rim_w,
    )

    c.translate(0.0, -bob * 0.65 + crouch * 34.0)
    c.scale(1.0 + squash * 0.52, 1.0 - squash)

    if body_tilt:
        c.translate(0.0, BODY_BOT)
        c.rotate(float(body_tilt))
        c.translate(0.0, -BODY_BOT)

    # Back arms drawn behind torso & head
    front_arms = []
    if not side_profile:
        for idx, side in enumerate((-1, 1)):
            _, _, _, is_front, _, _, _, _ = _arm_eval(arms[idx])
            if is_front and not back_view:
                front_arms.append((idx, side))
            else:
                _draw_arm(
                    c, side, arms[idx], shoulder_x, spec,
                    lw_outer, lw_mid, lw_thin,
                    prop=props[idx], fingers=fingers[idx],
                    light_dir=light, rim_col=rim, rim_w=rim_w,
                    is_front_pass=False, side_profile=False,
                )

    # Sleek trouser/pelvis bridge connecting raised waist seamlessly into hip sockets
    _draw_pelvis_trouser_block(
        c, metrics, spec, lw_outer, lw_thin, light, rim, rim_w,
        hide_legs=(hide_legs or (legs is not None and len(legs) == 0)),
    )

    # Crisp inverted-trapezoid upper torso & tailored outfit landmarks
    body = _make_torso_path(metrics, spec, back_view=back_view)
    _draw_outfit(
        c, body, metrics, spec, lw_outer, lw_mid, lw_thin, light,
        face=yaw_v, wind=wind, coat_open=coat_open, back_view=back_view,
        bounce_y=bounce_y, spring_lag=spring_lag, rim_col=rim, rim_w=rim_w,
    )

    # Distinct visible anime neck with crisp angled chin cast shadow & sunlit rim sliver!
    neck_w = metrics["neck_w"]
    nx_c = yaw_v * 3.5
    neck_top = HEAD_CY + 60.0
    neck_bot = BODY_TOP + 16.0
    neck_p = skia.Path()
    neck_p.moveTo(-neck_w * 0.90 + nx_c, neck_top)
    neck_p.lineTo(neck_w * 0.90 + nx_c, neck_top)
    neck_p.lineTo(neck_w * 1.08 + nx_c, neck_bot)
    neck_p.quadTo(nx_c, neck_bot + 9.0, -neck_w * 1.08 + nx_c, neck_bot)
    neck_p.close()

    c.drawPath(neck_p, fp(spec["skin"]))
    c.save()
    c.clipPath(neck_p, doAntiAlias=True)
    # Crisp angular chin cast shadow across upper neck
    chin_sh = path_poly([
        (-neck_w - 6 + nx_c, neck_top - 4.0),
        (neck_w + 6 + nx_c, neck_top - 4.0),
        (neck_w + 6 + nx_c, BODY_TOP - 8.0),
        (nx_c + 2.0, BODY_TOP + 2.0),
        (-neck_w - 6 + nx_c, BODY_TOP - 11.0),
    ])
    c.drawPath(chin_sh, fp(spec["skin_d"]))
    # Side neck cel shadow on -light edge
    n_sh = skia.Path(neck_p)
    n_sh.offset(light * 8.5, -2.0)
    ndiff = skia.Op(neck_p, n_sh, skia.PathOp.kDifference_PathOp)
    if ndiff is not None:
        c.drawPath(ndiff, fp(spec["skin_d"], 210))
    # Subtle warm sunlit rim tick on +light edge of neck
    n_rm = skia.Path(neck_p)
    n_rm.offset(-light * min(rim_w * 0.55, 4.0), 0.0)
    nrdiff = skia.Op(neck_p, n_rm, skia.PathOp.kDifference_PathOp)
    if nrdiff is not None:
        c.drawPath(nrdiff, fp(_resolve_rim_color(spec["skin"], rim, a_day=185, a_aura=220)))
    c.restore()
    c.drawPath(neck_p, ink(lw_mid * 1.15, skin_ink))

    # Visible side-profile arm drawn over torso
    if side_profile:
        vis_side = 1 if yaw_v >= 0 else -1
        vis_idx = 1 if yaw_v >= 0 else 0
        _draw_arm(
            c, vis_side, arms[vis_idx], shoulder_x, spec,
            lw_outer, lw_mid, lw_thin,
            prop=props[vis_idx], fingers=fingers[vis_idx],
            light_dir=light, rim_col=rim, rim_w=rim_w,
            is_front_pass=True, side_profile=True,
        )

    c.save()
    c.translate(0.0, HEAD_CY + pitch_px)
    c.rotate(float(tilt))

    if back_view:
        _draw_back_head(
            c, spec, R, lw_outer, lw_mid, lw_thin, wind,
            glance_side=glance_side, light_dir=light, rim_col=rim, rim_w=rim_w,
        )
        c.restore()
        c.restore()
        return

    if side_profile:
        _draw_side_profile_head(
            c, spec, R, lw_outer, lw_mid, lw_thin, yaw_v, eyes, mouth, brow, brow_tilt,
            salt_nose=salt_nose, mouth_shape=mouth_shape, light_dir=light, rim_col=rim, rim_w=rim_w,
        )
        c.restore()
        c.restore()
        return

    # 1) Canon-verified back hair layer (ONLY for long / twintails / nape_tufts / spiky styles!)
    c.save()
    c.translate(-yaw_v * 11.0, -pitch_px * 0.55)
    _draw_hair_back(
        c, spec, R, lw_outer, lw_thin, yaw_v * 0.5, wind,
        spring_lag=spring_lag, light_dir=light, rim_col=rim, rim_w=rim_w,
    )
    c.restore()

    # 2) Stylized side ears
    _draw_25d_ears(c, spec, R, lw_outer, lw_thin, yaw_v, pitch_px, light_dir=light)

    # 3) Canon-differentiated slimmed anime head silhouette
    head = _make_head_path(R, spec, yaw_v)
    c.drawPath(head, fp(spec["skin"]))

    hair_key = spec.get("hair")
    has_bangs = hair_key not in ("saitama", "meruem", None)
    front_hair_path = (
        _build_hair_front_path(spec, R, yaw_v * 0.72, wind, bounce_y=bounce_y, spring_lag=spring_lag)
        if has_bangs
        else None
    )

    # 4) Hard 2-tone face cel shading, +6px bang cast shadow & crisp graphic rim sliver
    c.save()
    c.clipPath(head, doAntiAlias=True)

    lit = skia.Path(head)
    lit.offset(light * 13.5 + yaw_v * 10.0, -18.0 + pitch_px * 0.75)
    sh_diff = skia.Op(head, lit, skia.PathOp.kDifference_PathOp)
    if sh_diff is not None:
        c.drawPath(sh_diff, fp(spec["skin_d"]))

    # Exact +6px downward bang cast shadow (STRICTLY omitted for bald Saitama & carapace Meruem!)
    if has_bangs and front_hair_path is not None:
        c.save()
        c.translate(yaw_v * 7.5, 6.0 + pitch_px * 1.1)
        c.drawPath(front_hair_path, fp(spec["skin_d"], 178))
        c.restore()

    # Crisp sunlit/aura graphic rim stripe along light-facing cheek/jaw edge
    rm = skia.Path(head)
    rm.offset(-light * min(rim_w * 0.85, 6.5), 2.5)
    rm_diff = skia.Op(head, rm, skia.PathOp.kDifference_PathOp)
    if rm_diff is not None:
        c.drawPath(rm_diff, fp(_resolve_rim_color(spec["skin"], rim, a_day=185, a_aura=225)))

    c.restore()

    # Dread / eye-shadow gloom band (drawn BEFORE Sukuna's markings so markings stay razor-sharp!)
    if dread > 0.0:
        draw_eye_shadow_band(c, head, R, intensity=dread, pitch_px=pitch_px)

    c.drawPath(head, ink(lw_outer, skin_ink))

    fx = yaw_v * 22.0
    eyy = -5.0 + pitch_px * 0.75

    if spec.get("jojo_face"):
        _draw_jojo_face(c, fx, eyy, lw_outer, lw_mid, lw_thin, yaw_v, pitch_px, eyes, mouth, brow, brow_tilt, spec)
        c.save()
        c.translate(yaw_v * 7.0, pitch_px * 0.8)
        _draw_hair_front(
            c, spec, R, lw_outer, lw_mid, lw_thin, yaw_v * 0.5, wind,
            bounce_y=bounce_y, spring_lag=spring_lag, light_dir=light,
            rim_col=rim, rim_w=rim_w, front_path=front_hair_path,
        )
        c.restore()
        c.restore()
        for idx, side in front_arms:
            _draw_arm(
                c, side, arms[idx], shoulder_x, spec,
                lw_outer, lw_mid, lw_thin,
                prop=props[idx], fingers=fingers[idx],
                light_dir=light, rim_col=rim, rim_w=rim_w,
                is_front_pass=True, side_profile=False,
            )
        c.restore()
        return

    if spec.get("scars") == "shanks":
        sx_sc = -25.5 + fx
        for off in (-6, 0, 6):
            line(c, sx_sc + off - 3.5, eyy - 19, sx_sc + off + 3.5, eyy + 18, lw_thin * 1.15, "#8C222A")

    # 5) Sharp Modern Anime Eyes & Expressive Brows
    iris_col = spec.get("eye_col", INK)
    for ex0 in (-25.5, 25.5):
        ex = ex0 + fx
        far = (yaw_v > 0 and ex0 > 0) or (yaw_v < 0 and ex0 < 0)
        sq = math.cos(abs(yaw_v) * 0.65) if far else 1.0
        px_off = pupil * 4.8
        py_off = pupil_y * 4.0
        inner = 1.0 if ex0 < 0 else -1.0
        outer = -inner

        if eyes == "sharingan":
            _draw_sharingan(c, ex, eyy, sq, lw_mid, lw_thin, spin_deg=sharingan_spin)
        elif eyes == "shock":
            _draw_shock_eye(c, ex, eyy, sq, lw_mid, lw_thin, iris_col)
        elif eyes == "intense_awe":
            _draw_intense_awe_eye(c, ex, eyy, sq, lw_mid, iris_col, px_off=px_off)
        elif eyes == "stressed_shut":
            line(c, ex - 11.5 * sq, eyy + 1.5, ex + 11.5 * sq, eyy - 1.5 * inner, lw_mid * 1.2, INK)
            line(c, ex - 8 * sq, eyy + 7.5, ex + 8 * sq, eyy + 6.5, lw_thin, "#9A7452")
        elif eyes == "deadpan":
            oval(c, ex - 10.5 * sq, eyy - 6.0, ex + 10.5 * sq, eyy + 6.0, "#FBFBF7", lw_mid * 0.92)
            c.drawCircle(ex + px_off * 0.4, eyy, 2.5, fp(INK))
        elif eyes == "wide":
            oval(c, ex - 14.0 * sq, eyy - 14.0, ex + 14.0 * sq, eyy + 14.0, "#FBFBF7", lw_mid * 1.05)
            c.drawOval(
                skia.Rect(
                    ex - 4.8 * sq + px_off,
                    eyy - 4.8 + py_off,
                    ex + 4.8 * sq + px_off,
                    eyy + 4.8 + py_off,
                ),
                fp(iris_col),
            )
            c.drawCircle(ex - 1.6 * sq + px_off * 0.5, eyy - 2.0 + py_off * 0.5, 1.7, fp("#FFFFFF"))
            line(c, ex - 14.5 * sq, eyy - 10.0, ex + 14.5 * sq, eyy - 10.0, lw_thin * 1.1, INK, 160)
        elif eyes == "cross":
            inward = 5.8 if ex0 < 0 else -5.8
            oval(c, ex - 14.0 * sq, eyy - 14.0, ex + 14.0 * sq, eyy + 14.0, "#FBFBF7", lw_mid * 1.05)
            c.drawCircle(ex + inward, eyy + 3.5, 4.3 * sq, fp(INK))
        elif eyes == "sparkle":
            oval(c, ex - 14.0 * sq, eyy - 14.0, ex + 14.0 * sq, eyy + 14.0, "#FBFBF7", lw_mid * 1.05)
            c.drawCircle(ex + px_off * 0.5, eyy, 7.2 * sq, fp(INK))
            c.drawCircle(ex - 1.8, eyy - 3.2, 3.2, fp("#FFFFFF"))
            c.drawCircle(ex + 2.6, eyy + 2.2, 1.7, fp("#FFFFFF"))
        elif eyes == "closed":
            e = skia.Path()
            e.moveTo(ex - 10.0 * sq, eyy)
            e.quadTo(ex, eyy + 6.5, ex + 10.0 * sq, eyy)
            c.drawPath(e, ink(lw_mid * 1.15))
        elif eyes == "half":
            # Sleek modern anime half-lidded eye with white sclera & crisp upper lash line
            ebox = skia.Path()
            ebox.moveTo(ex - 12.5 * sq, eyy - 3.2)
            ebox.lineTo(ex + 12.5 * sq, eyy - 3.2)
            ebox.quadTo(ex + 10.5 * sq, eyy + 8.0, ex, eyy + 8.0)
            ebox.quadTo(ex - 10.5 * sq, eyy + 8.0, ex - 12.5 * sq, eyy - 3.2)
            ebox.close()
            c.drawPath(ebox, fp("#FBFBF7"))
            c.save()
            c.clipPath(ebox, doAntiAlias=True)
            c.drawOval(
                skia.Rect(ex - 5.4 * sq + px_off * 0.5, eyy - 6.0, ex + 5.4 * sq + px_off * 0.5, eyy + 6.8),
                fp(iris_col),
            )
            c.drawCircle(ex + px_off * 0.5, eyy + 1.0, 2.3 * sq, fp(INK))
            c.drawCircle(ex - 1.8 * sq + px_off * 0.4, eyy - 1.0, 1.6, fp("#FFFFFF", 225))
            c.restore()
            c.drawPath(ebox, ink(lw_thin * 1.1, INK, 185))
            # Crisp sharp upper lash with subtle outer flick
            lash = skia.Path()
            lash.moveTo(ex - 13.5 * sq, eyy - 3.0)
            lash.quadTo(ex, eyy - 4.6, ex + 13.5 * sq, eyy - 3.0)
            c.drawPath(lash, ink(lw_mid * 1.38, INK))
        elif eyes in ("squint", "glare"):
            ebox = skia.Path()
            ebox.moveTo(ex - 12.5 * sq, eyy - 4.8)
            ebox.lineTo(ex + 12.5 * sq, eyy - 4.8)
            ebox.quadTo(ex + 9.5 * sq, eyy + 6.5, ex, eyy + 6.5)
            ebox.quadTo(ex - 9.5 * sq, eyy + 6.5, ex - 12.5 * sq, eyy - 4.8)
            ebox.close()
            c.drawPath(ebox, fp("#FBFBF7"))
            c.save()
            c.clipPath(ebox, doAntiAlias=True)
            c.drawCircle(ex + px_off * 0.5, eyy + 0.8, 4.4 * sq, fp(iris_col))
            c.drawCircle(ex + px_off * 0.5, eyy + 0.8, 2.0 * sq, fp(INK))
            c.drawCircle(ex - 1.4 * sq + px_off * 0.4, eyy - 1.0, 1.4, fp("#FFFFFF", 220))
            c.restore()
            c.drawPath(ebox, ink(lw_mid * 0.9, INK))
            line(c, ex - 13.5 * sq, eyy - 4.8, ex + 13.5 * sq, eyy - 4.8, lw_mid * 1.42, INK)
        else:
            # Clean sharp default anime eye with crisp upper lash & white sclera
            ebox = skia.Path()
            ebox.moveTo(ex - 11.5 * sq, eyy - 5.0)
            ebox.quadTo(ex, eyy - 10.5, ex + 11.5 * sq, eyy - 5.0)
            ebox.quadTo(ex + 9.5 * sq, eyy + 8.5, ex, eyy + 8.5)
            ebox.quadTo(ex - 9.5 * sq, eyy + 8.5, ex - 11.5 * sq, eyy - 5.0)
            ebox.close()
            c.drawPath(ebox, fp("#FBFBF7"))
            c.save()
            c.clipPath(ebox, doAntiAlias=True)
            c.drawOval(
                skia.Rect(
                    ex - 5.4 * sq + px_off * 0.5,
                    eyy - 6.8 + py_off * 0.4,
                    ex + 5.4 * sq + px_off * 0.5,
                    eyy + 7.2 + py_off * 0.4,
                ),
                fp(iris_col),
            )
            c.drawCircle(ex + px_off * 0.5, eyy + 0.5 + py_off * 0.3, 2.4 * sq, fp(INK))
            c.drawCircle(ex + 1.5 * outer + px_off * 0.4, eyy - 2.4, 1.9, fp((255, 255, 255), 235))
            c.restore()
            c.drawPath(ebox, ink(lw_thin * 1.05, INK, 175))
            lash = skia.Path()
            lash.moveTo(ex - 12.2 * sq, eyy - 4.5)
            lash.quadTo(ex, eyy - 10.8, ex + 12.2 * sq, eyy - 4.5)
            c.drawPath(lash, ink(lw_mid * 1.38, INK))

        if eye_glow:
            c.drawCircle(ex, eyy, 12.0 * sq, fp(eye_glow, 115, blur=6.0, blend=skia.BlendMode.kPlus))
            c.drawCircle(ex, eyy, 3.8 * sq, fp("#FFFFFF", 200, blend=skia.BlendMode.kPlus))
            trail_dir = -1.0 if ex0 < 0 else 1.0
            c.drawLine(ex, eyy, ex + trail_dir * 24.0 * sq, eyy - 7.0, ink(lw_outer, eye_glow, 175))

        by = eyy - 21.5 - brow * 7.5
        if eyes == "deadpan":
            line(c, ex - 8 * sq, by + 3.5, ex + 8 * sq, by + 3.5, lw_mid * 0.85)
        else:
            y_l = by + (brow_tilt * 6.8 if inner < 0 else -brow_tilt * 6.8)
            y_r = by + (brow_tilt * 6.8 if inner > 0 else -brow_tilt * 6.8)
            line(c, ex - 12 * sq, y_l, ex + 12 * sq, y_r, lw_mid * 1.18)

    # Sukuna black facial markings ALWAYS drawn ABOVE cel-shading & dread bands!
    if spec.get("markings") == "sukuna":
        for sx in (-1, 1):
            arc_f = skia.Path()
            arc_f.moveTo(fx + sx * 13, eyy - 54)
            arc_f.quadTo(fx + sx * 32, eyy - 45, fx + sx * 37, eyy - 28)
            c.drawPath(arc_f, ink(lw_outer * 0.90, INK))
            chk = skia.Path()
            chk.moveTo(fx + sx * 40, eyy + 15)
            chk.quadTo(fx + sx * 50, eyy + 30, fx + sx * 34, eyy + 46)
            c.drawPath(chk, ink(lw_outer * 0.82, INK))
            oval(c, fx + sx * 25.5 - 8, eyy + 13.5, fx + sx * 25.5 + 8, eyy + 19.5, "#D6242C", lw_thin * 1.1, v=INK)
            c.drawCircle(fx + sx * 25.5, eyy + 16.5, 1.8, fp(INK))
        rect(c, fx - 8.5, eyy + 5.5, fx + 8.5, eyy + 10.5, INK, 0, r=2)

    if spec.get("glasses") == "rect":
        for ex0 in (-25.5, 25.5):
            ex = ex0 + fx
            far = (yaw_v > 0 and ex0 > 0) or (yaw_v < 0 and ex0 < 0)
            sq = math.cos(abs(yaw_v) * 0.65) if far else 1.0
            rc = skia.Rect(ex - 19 * sq, eyy - 12, ex + 19 * sq, eyy + 12)
            c.drawRect(rc, fp((225, 240, 255), 62))
            c.drawRect(rc, ink(lw_mid, "#222838"))
            line(c, ex - 12 * sq, eyy - 7, ex - 3 * sq, eyy + 7, lw_thin, (255, 255, 255), 185)
        line(c, fx - 7, eyy - 2, fx + 7, eyy - 2, lw_mid, "#222838")

    # 6) Crisp minimal angled anime nose shadow
    mx = yaw_v * 28.0
    my = 39.0 + pitch_px * 1.0
    ny_nose = 12.0 + pitch_px * 0.9
    ndir = 1.0 if yaw_v >= 0.0 else -1.0

    if s >= 0.60:
        poly(
            c,
            [
                (mx + ndir * 0.5, ny_nose - 8.0),
                (mx + ndir * (4.0 + abs(yaw_v) * 4.0), ny_nose + 5.0),
                (mx - ndir * 2.0, ny_nose + 6.5),
            ],
            spec["skin_d"],
            0,
        )
        line(
            c,
            mx + ndir * 1.6, ny_nose - 5.5,
            mx + ndir * (3.9 + abs(yaw_v) * 3.6), ny_nose + 4.8,
            lw_thin, skin_ink,
        )
        line(
            c,
            mx + ndir * 0.9, ny_nose + 5.8,
            mx + ndir * 3.8, ny_nose + 5.2,
            lw_thin * 0.9, skin_ink, 190,
        )

    if salt_nose:
        salt_ink = auto_ink("#FFFFFF")
        for dx, dy, sr in ((-6.0, -2.5, 4.2), (3.2, -4.2, 3.8), (7.8, 2.2, 3.6), (-1.8, 4.6, 4.0), (2.2, 8.8, 3.2)):
            c.drawCircle(mx + dx, ny_nose - 2.0 + dy, sr * 1.8, fp("#FFFFFF", 140, blur=3.0, blend=skia.BlendMode.kPlus))
            circ(c, mx + dx, ny_nose - 2.0 + dy, sr, "#FFFFFF", lw_thin, salt_ink)

    # 7) Clean 5-shape mood-locked Rhubarb mouth
    _draw_mood_mouth(c, mx, my, mouth, mouth_mood, yaw_v, lw_mid, lw_thin, mouth_shape=mouth_shape, m_ink=skin_ink)

    # 8) Front hair + clean temple sideburns (or Saitama bald shine / Meruem carapace)
    c.save()
    c.translate(yaw_v * 7.5, pitch_px * 1.1)
    _draw_hair_front(
        c, spec, R, lw_outer, lw_mid, lw_thin, yaw_v * 0.72, wind,
        bounce_y=bounce_y, spring_lag=spring_lag, light_dir=light,
        rim_col=rim, rim_w=rim_w, front_path=front_hair_path,
    )
    c.restore()

    # 9) Comedy & dramatic overlays (sparkle, anger vein, sweatdrop)
    if sparkle > 0.0:
        k = pop(min(sparkle, 1.0)) * (1.0 if sparkle < 1.0 else max(0.0, 2.0 - sparkle))
        sx_ = mx + 22.0 * (1.0 if yaw_v >= 0 else -1.0)
        sy_ = my - 7.0
        st = skia.Path()
        for i in range(8):
            r_ = (18.0 if i % 2 == 0 else 4.5) * k
            a = i * math.pi / 4.0
            px_ = sx_ + r_ * math.cos(a)
            py_ = sy_ + r_ * math.sin(a)
            if i == 0:
                st.moveTo(px_, py_)
            else:
                st.lineTo(px_, py_)
        st.close()
        c.drawPath(st, fp("#FFFFFF"))
        c.drawCircle(sx_, sy_, 22.0 * k, fp((255, 255, 255), 80, blur=7.0, blend=skia.BlendMode.kPlus))

    if vein > 0.0:
        v_dir = float(vein_side) if vein_side is not None else (-1.0 if yaw_v > 0 else 1.0)
        draw_anger_vein(c, v_dir * 38.0, -40.0, size=0.95, pulse_t=vein, lw=lw_mid)

    if sweat >= 0.0:
        sd = -1.0 if yaw_v > 0 else 1.0
        draw_sweatdrop(c, sd * 54.0, -50.0, size=0.95, progress=sweat, lw=lw_mid)

    c.restore()

    # 10) Front arms drawn over torso & head with seamless blended shoulders
    for idx, side in front_arms:
        _draw_arm(
            c, side, arms[idx], shoulder_x, spec,
            lw_outer, lw_mid, lw_thin,
            prop=props[idx], fingers=fingers[idx],
            light_dir=light, rim_col=rim, rim_w=rim_w,
            is_front_pass=True, side_profile=False,
        )

    c.restore()


# ---------------------------------------------------------------------------
# Subtitles & Kinetic Callouts
# ---------------------------------------------------------------------------
def draw_subtitle(c, words, active_idx, y=1575.0):
    if not words:
        return
    max_w = float(W - 116)
    size = 64.0

    def _layout(sz):
        f = skia.Font(MARKER, sz)
        sp_w = max(f.measureText(" ") * 2.05, sz * 0.44)
        widths = [f.measureText(w) for w in words]
        total = sum(widths) + sp_w * max(len(words) - 1, 0)
        return f, sp_w, widths, total

    f, sp_w, widths, total = _layout(size)
    while total > max_w and size > 34.0:
        size -= 3.0
        f, sp_w, widths, total = _layout(size)

    pad_x = 30.0
    pad_y = 22.0
    pill_w = min(total + pad_x * 2.0, float(W - 44))
    rc = skia.Rect(
        W / 2.0 - pill_w / 2.0,
        y - size * 0.85 - pad_y,
        W / 2.0 + pill_w / 2.0,
        y + size * 0.30 + pad_y,
    )
    c.drawRRect(skia.RRect.MakeRectXY(rc, 22.0, 22.0), fp((10, 12, 22), 182))
    c.drawRRect(skia.RRect.MakeRectXY(rc, 22.0, 22.0), ink(3.5, (255, 255, 255), 35))

    x = W / 2.0 - total / 2.0
    stroke_w = max(9.5, size * 0.19)

    for i, w in enumerate(words):
        is_active = (i == active_idx)
        c.drawString(w, x + 4.0, y + 5.0, f, fp((0, 0, 0), 195, blur=5.0))
        if is_active:
            c.drawString(w, x, y, f, fp(YELLOW, 125, blur=12.0, blend=skia.BlendMode.kPlus))
            c.drawString(w, x, y, f, ink(stroke_w, INK, 255))
            c.drawString(w, x, y, f, fp(YELLOW, 255))
        else:
            c.drawString(w, x, y, f, ink(stroke_w, INK, 255))
            c.drawString(w, x, y, f, fp(CREAM, 250))
        x += widths[i] + sp_w


def pop_callout(c, text, x, y, t_local, size=104.0, color=LIME, rot=-5.0, stroke=16.0):
    if t_local <= 0.0:
        return
    sc = pop(min(t_local / 0.26, 1.0))
    c.save()
    c.translate(float(x), float(y))
    c.rotate(float(rot))
    c.scale(sc, sc)
    label(c, text, 0, 0, size, color, font=MARKER, align="center", stroke=stroke, skew=-0.06)
    c.restore()


def stamp_hit(c, text, x, y, u, rot=-8.0, size=114.0, color=RED):
    if u <= 0.0:
        return
    sc = 2.45 - 1.45 * ease_out(min(u * 5.0, 1.0))
    a = min(u * 8.0, 1.0)
    w = text_w(text, size, MARKER)
    c.save()
    c.translate(float(x), float(y))
    c.rotate(float(rot))
    c.scale(sc, sc)
    for inset, wd in ((0.0, 12.0), (14.0, 4.5)):
        rc = skia.Rect(
            -w / 2.0 - 42.0 + inset,
            -size * 0.94 + inset,
            w / 2.0 + 42.0 - inset,
            size * 0.34 - inset,
        )
        c.drawRRect(skia.RRect.MakeRectXY(rc, 14.0, 14.0), ink(wd, color, 255 * a))
    label(c, text, 0, 0, size, color, font=MARKER, align="center", skew=0.0, alpha=a)
    c.restore()


def render_cast_sheet(out_path):
    cols, rows = 5, 3
    cell_w, cell_h = 420, 580
    hdr_h = 120
    sw = cols * cell_w
    sh = hdr_h + rows * cell_h

    surf = skia.Surface(sw, sh)
    c = surf.getCanvas()
    c.clear(col("#F4EFE0"))

    rect(c, 0, 0, sw, hdr_h, "#1E2233", 0)
    label(
        c,
        "CLASS 3-S CAST SHEET (15 PUPPETS) — SLEEK ANIME SILHOUETTE UPGRADE",
        sw / 2.0,
        74,
        40,
        CREAM,
        font=MARKER,
        align="center",
        skew=0.0,
    )
    label(
        c,
        "Canon Jawlines & Clean Hair | Inverted-Trapezoid Torsos | Blended Shoulders | Bold Graphic Rim Stripes",
        sw / 2.0,
        106,
        21,
        GOLD,
        font=KALAM,
        align="center",
        skew=0.0,
    )

    no_ref = {"jinwoo", "sukuna", "saitama", "dio", "frieren", "shanks", "gilgamesh", "anos"}
    tier_col = {"LEAD": "#D62828", "SPEAKING": "#2B6CB0", "GAG": "#B7791F", "FILLER": "#4A5568"}

    for idx, cid in enumerate(CAST_ORDER):
        spec = CAST[cid]
        col_i = idx % cols
        row_i = idx // cols
        x0 = col_i * cell_w
        y0 = hdr_h + row_i * cell_h
        cx = x0 + cell_w / 2.0

        bg_c = "#FAF6EA" if cid not in no_ref else "#FFFDF5"
        rect(c, x0 + 12, y0 + 12, x0 + cell_w - 12, y0 + cell_h - 12, bg_c, 4.0, r=18.0, v="#C8BFA6")

        tc = tier_col.get(spec["tier"], "#4A5568")
        badge = f"{spec['tier']} *" if cid in no_ref else spec["tier"]
        rect(c, x0 + 26, y0 + 24, x0 + 186, y0 + 58, tc, 0, r=8.0)
        label(c, badge, x0 + 106, y0 + 49, 21, CREAM, font=KALAM, align="center", skew=0.0)

        if cid == "saitama":
            eyes, mouth, bt = "deadpan", "flat", 0.0
        elif cid == "sasuke":
            eyes, mouth, bt = "sharingan", "flat", 0.45
        elif cid == "sukuna":
            eyes, mouth, bt = "glare", "smirk", 0.75
        elif cid == "vegeta":
            eyes, mouth, bt = "glare", "scowl", 0.85
        elif cid in ("jinwoo", "meruem"):
            eyes, mouth, bt = "half", "flat", 0.35
        elif cid in ("reigen", "aizen", "dio", "gilgamesh"):
            eyes, mouth, bt = "half", "smirk", 0.15
        else:
            eyes, mouth, bt = "dot", "smile", 0.0

        arms = (
            ("pocket", "point_up") if cid == "reigen"
            else (("down", "glasses") if cid == "aizen"
            else (("down", "hip") if cid in ("dio", "vegeta", "sukuna") else ("down", "down")))
        )
        sc = 0.64 if cid in ("vegeta", "goku") else 0.68

        c.drawOval(skia.Rect(cx - 72, y0 + 474, cx + 72, y0 + 496), fp((0, 0, 0), 48, blur=6))
        draw_char(
            c,
            cx,
            y0 + 486,
            sc,
            spec,
            face=0.14 if cid != "saitama" else 0.0,
            eyes=eyes,
            mouth=mouth,
            brow=0.25 if cid in ("reigen", "dio") else 0.0,
            brow_tilt=bt,
            arms=arms,
        )

        title = f"* {spec['name']}" if cid in no_ref else spec["name"]
        label(c, title, cx, y0 + cell_h - 30, 30, INK, font=MARKER, align="center", skew=0.0)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    surf.makeImageSnapshot().save(out_path, skia.kPNG)
    return out_path
