import json
import math
import os
import random
import subprocess
import skia

from compositor import (
    apply_impact_flash,
    apply_optical_post,
    composite_character_layer,
    draw_bg_layer,
    draw_foreground_parallax,
    draw_volumetric_god_rays,
    has_painted_bg,
    render_style_break,
)
from kit import (
    C, CAST, CREAM, CYAN, EMERALD, FONT_HAND, FPS, GOLD, H, INK, K, KALAM,
    LIME, LW, MARKER, MOUTH_HZ, PURPLE, RED, W, YELLOW,
    add_light, auto_ink, back, blink, blur_begin, cached, char_blink, circ,
    clamp, col, cone_path, damped_spring, draw_3d_tumbled_card,
    draw_anger_vein, draw_chair_back, draw_char, draw_dread_lines,
    draw_embers, draw_eye_shadow_band, draw_hand_smear_arc, draw_smear_arc,
    draw_subtitle, draw_sweatdrop, ease, ease_out, ease_out_cubic,
    eyes_lead_pupil, fp, get_hand_world_pos, hx, ink, label, lerp, line,
    linear, make_line_boil, night, oval, path_poly, poly, pop, pop_callout,
    radial, rect, sample_mouth, save_alpha, shape, smooth_rhubarb_shape, sp,
    speed_lines, spring_follow, stamp_hit, text_w, walk_legs,
)
import timeline as _tl
from timeline import (
    CLIP_CUES, DURATIONS_PATH, SEATS, SHOTS, WORK_DIR,
    clip_frac, clip_local, get_mouth_shape, get_subtitle_at, is_thought,
    load_lip_cues, reload_timeline,
)

FLOOR_Y = 1220.0
SIDE_FLOOR_Y = 1240.0
_MOUTH_CACHE = None

_CAM = dict(z=1.0, ox=0.0, oy=0.0, wx=0.0)


# ---------------------------------------------------------------------------
# Smooth 30 FPS Timing & Multi-Plane Parallax Helpers
# ---------------------------------------------------------------------------
def shot_char_time(t, sh, use_ones=False):
    """Smooth 30fps character timing so character outlines never stutter against camera pans.
    Returns `(local_t, global_t, local_frame)`."""
    shot_start = sh["s0"]
    local_t = max(0.0, t - shot_start)
    local_frame = max(0, int(round(local_t * FPS)))
    return local_t, shot_start + local_t, local_frame


def _apply_plane_parallax(c, depth_mult):
    z_m = 1.0 + (_CAM["z"] - 1.0) * float(depth_mult)
    tx = (_CAM["ox"] + _CAM["wx"]) * float(depth_mult)
    ty = _CAM["oy"] * float(depth_mult)
    c.translate(W / 2.0 + tx, H / 2.0 + ty)
    c.scale(z_m, z_m)
    c.translate(-W / 2.0, -H / 2.0)


def _plane_shift(c, rel_mult):
    delta = float(rel_mult) - 1.0
    if abs(delta) < 1e-3:
        c.save()
        return
    z_rel = 1.0 + (_CAM["z"] - 1.0) * delta
    tx = (_CAM["ox"] + _CAM["wx"]) * delta
    ty = _CAM["oy"] * delta
    c.save()
    c.translate(W / 2.0 + tx, H / 2.0 + ty)
    c.scale(z_rel, z_rel)
    c.translate(-W / 2.0, -H / 2.0)


def _load_mouth_tracks():
    global _MOUTH_CACHE
    if _MOUTH_CACHE is None:
        path = os.path.join(WORK_DIR, "mouth_tracks.json")
        if os.path.isfile(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    _MOUTH_CACHE = json.load(f)
            except (OSError, ValueError):
                _MOUTH_CACHE = {}
        else:
            _MOUTH_CACHE = {}
    return _MOUTH_CACHE


def _raw_mouth_shape(clip_id, t, stoic=False):
    if not clip_id or is_thought(clip_id):
        return "X"
    cue = _tl.CLIP_CUES.get(clip_id)
    if cue is None or cue.get("thought") or cue.get("lip_sync") is False:
        return "X"
    dt = clip_local(clip_id, t)
    if dt < 0.0 or dt >= cue["dur"]:
        return "X"

    if load_lip_cues(clip_id) is not None:
        code = get_mouth_shape(clip_id, dt)
        if stoic and code == "D":
            return "C"
        return code

    tr = _load_mouth_tracks().get(clip_id)
    if tr:
        m = sample_mouth(tr, dt, hz=MOUTH_HZ)
        if m is None or m == "closed":
            return "X"
        rms_to_rhubarb = {"mid": "C", "open": "C" if stoic else "D", "shout": "D", "o": "E"}
        return rms_to_rhubarb.get(m, "C")

    code = get_mouth_shape(clip_id, dt)
    if code != "X":
        return "C" if (stoic and code == "D") else code
    ph = math.sin(dt * 18.0)
    if ph > 0.35:
        return "C" if stoic else "D"
    return "B" if ph > -0.25 else "X"


def talk_mouth_shape(clip_id, t, stoic=False):
    """Read smooth 30fps Rhubarb mouth code ('A'..'H', 'X') with 1-2 frame micro-flicker smoothing.
    Strictly returns 'X' on silence and on all internal-thought / lip_sync=False shots."""
    if not clip_id or is_thought(clip_id):
        return "X"
    cue = _tl.CLIP_CUES.get(clip_id)
    if cue is None or cue.get("thought") or cue.get("lip_sync") is False:
        return "X"
    dt = clip_local(clip_id, t)
    if dt < 0.0 or dt >= cue["dur"]:
        return "X"
    return smooth_rhubarb_shape(lambda tt: _raw_mouth_shape(clip_id, tt, stoic=stoic), t, dt_frame=1.0 / FPS)


def talk_mouth(clip_id, t, rest="flat", stoic=False):
    """Backward-compatible legacy RMS mouth helper (preserved intact)."""
    if not clip_id or is_thought(clip_id):
        return rest
    dt = clip_local(clip_id, t)
    if dt < 0.0:
        return rest
    tr = _load_mouth_tracks().get(clip_id)
    if tr:
        m = sample_mouth(tr, dt, hz=MOUTH_HZ)
        if m is None or m == "closed":
            return rest
        return "mid" if (stoic and m == "open") else m
    cue = _tl.CLIP_CUES.get(clip_id)
    if cue and 0.0 <= dt <= cue["dur"]:
        ph = math.sin(dt * 18.0)
        if ph > 0.35:
            return "mid" if stoic else "open"
        return "mid" if ph > -0.25 else rest
    return rest


def is_speaking(clip_id, t):
    if not clip_id or is_thought(clip_id):
        return False
    cue = _tl.CLIP_CUES.get(clip_id)
    return cue is not None and (cue["t0"] <= t <= cue["t1"])


def speech_head_motion(clip_id, t_char, base_yaw=0.0, base_pitch=0.0, yaw_amp=0.05, pitch_amp=0.04, still=False):
    """Controlled smooth 30fps 2.5D head movement: yaw delta strictly <= +-0.08, nod <= +-2.5px."""
    if still:
        return base_yaw, base_pitch * 0.25, spring_follow(t_char, freq=4.5, lag_frames=3.0, amp=0.06)
    dt = clip_local(clip_id, t_char) if clip_id else -1.0
    if dt < 0.0 or not is_speaking(clip_id, t_char):
        lag = spring_follow(t_char, freq=5.5, lag_frames=3.0, amp=0.10)
        return base_yaw, base_pitch * 0.4, lag
    code = talk_mouth_shape(clip_id, t_char)
    strong = 1.0 if code in ("D", "E") else 0.0
    dyaw = clamp(math.sin(dt * 2.4) * min(yaw_amp, 0.07), -0.08, 0.08)
    dpitch = clamp(strong * min(pitch_amp, 0.06), -0.08, 0.08)
    lag = spring_follow(t_char, freq=10.0, lag_frames=3.0, amp=0.22 + 0.20 * strong)
    return base_yaw + dyaw, base_pitch * 0.4 + dpitch, lag


# ---------------------------------------------------------------------------
# Props: Ground Shadows, Cel-Shaded Desks, Chairs, Podium & Araki JoJo 'ゴ'
# ---------------------------------------------------------------------------
def draw_floor_shadow(c, x, feet_y, s=1.0, rx=135.0, ry=20.0, alpha=84):
    c.drawOval(
        skia.Rect(x - rx * s, feet_y - ry * 0.5 * s, x + rx * s, feet_y + ry * 1.1 * s),
        fp((25, 16, 8), alpha, blur=8.0 * min(s, 1.2)),
    )


def draw_desk(c, x, feet_y, s=1.0, cracked=False, notebook=False, frame_idx=0, enable_boil=False):
    top_y = feet_y - 190.0 * s
    half_w = 132.0 * s
    lw = clamp(3.6 * min(s, 1.15), 2.2, 4.2)
    wood_ink = auto_ink("#C2925A")
    leg_top = top_y + 42.0 * s
    for sx in (-1, 1):
        lx = x + sx * (half_w - 18.0 * s)
        line(c, lx, leg_top, lx, feet_y + 6.0 * s, lw * 1.15, "#505664")
    box_rc = skia.Rect(x - half_w + 12 * s, top_y + 20 * s, x + half_w - 12 * s, top_y + 56 * s)
    c.drawRect(box_rc, fp("#9E7142"))
    c.drawRect(skia.Rect(x - half_w + 12 * s, top_y + 20 * s, x + half_w - 12 * s, top_y + 34 * s), fp("#7D562E"))
    c.drawRect(box_rc, ink(lw * 0.72, wood_ink))
    top_rc = skia.Rect(x - half_w, top_y, x + half_w, top_y + 24.0 * s)
    r_top = skia.RRect.MakeRectXY(top_rc, 5.0 * s, 5.0 * s)
    c.drawRRect(r_top, fp("#DAB07A"))
    c.drawRect(skia.Rect(x - half_w + 2 * s, top_y + 15.0 * s, x + half_w - 2 * s, top_y + 23.0 * s), fp("#BD8E56"))
    line(c, x - half_w + 18 * s, top_y + 8 * s, x + half_w - 24 * s, top_y + 8 * s, lw * 0.32, "#A67642", 160)
    line(c, x - half_w + 34 * s, top_y + 16 * s, x + half_w - 16 * s, top_y + 16 * s, lw * 0.30, "#946636", 150)
    c.drawRRect(r_top, ink(lw, wood_ink))
    if notebook:
        rect(c, x - 52 * s, top_y - 8 * s, x + 48 * s, top_y + 4 * s, "#F8F5EC", lw * 0.62, r=2.0, v=auto_ink("#F8F5EC"))
        line(c, x - 2 * s, top_y - 8 * s, x - 2 * s, top_y + 4 * s, lw * 0.42, "#9BA8BD")
    if cracked:
        cr1 = path_poly([(x - 10 * s, top_y + 4 * s), (x - 42 * s, top_y + 16 * s), (x - 74 * s, top_y + 2 * s)], close=False)
        cr2 = path_poly([(x + 8 * s, top_y + 4 * s), (x + 38 * s, top_y + 18 * s), (x + 78 * s, top_y + 6 * s)], close=False)
        c.drawPath(cr1, ink(lw * 0.68, wood_ink))
        c.drawPath(cr2, ink(lw * 0.68, wood_ink))


def draw_side_chair(c, seat_cx, feet_y, s=1.0, facing=1.0, frame_idx=0, enable_boil=False):
    lw = clamp(3.6 * min(s, 1.15), 2.2, 4.2)
    d = 1.0 if facing >= 0.0 else -1.0
    wood_ink = auto_ink("#B88452")
    seat_y = feet_y - 125.0 * s
    back_x = seat_cx - d * 78.0 * s
    front_x = seat_cx + d * 68.0 * s
    x0, x1 = min(back_x, front_x), max(back_x, front_x)
    line(c, back_x, feet_y - 315.0 * s, back_x, feet_y + 2.0 * s, lw * 1.1, "#4E5462")
    line(c, front_x - d * 10 * s, seat_y + 18 * s, front_x - d * 10 * s, feet_y + 2.0 * s, lw * 1.1, "#4E5462")
    line(c, x0 + 8 * s, feet_y - 45 * s, x1 - 8 * s, feet_y - 45 * s, lw * 0.72, "#4E5462")
    rect(c, back_x - 16 * s, feet_y - 318.0 * s, back_x + 16 * s, feet_y - 180.0 * s, "#B88452", lw, r=8 * s, v=wood_ink)
    rect(c, x0 - 6 * s, seat_y, x1 + 6 * s, seat_y + 22 * s, "#A97448", lw, r=6 * s, v=wood_ink)


def draw_side_desk(c, desk_cx, feet_y, s=1.0, notebook=False, frame_idx=0, enable_boil=False):
    lw = clamp(3.6 * min(s, 1.15), 2.2, 4.2)
    wood_ink = auto_ink("#CFA16A")
    top_y = feet_y - 196.0 * s
    hw = 92.0 * s
    line(c, desk_cx - hw + 14 * s, top_y + 42 * s, desk_cx - hw + 14 * s, feet_y + 2 * s, lw * 1.1, "#4E5462")
    line(c, desk_cx + hw - 14 * s, top_y + 42 * s, desk_cx + hw - 14 * s, feet_y + 2 * s, lw * 1.1, "#4E5462")
    rect(c, desk_cx - hw + 10 * s, top_y + 20 * s, desk_cx + hw - 10 * s, top_y + 56 * s, "#A37648", lw * 0.75, v=wood_ink)
    rect(c, desk_cx - hw, top_y, desk_cx + hw, top_y + 24 * s, "#CFA16A", lw, r=5 * s, v=wood_ink)
    line(c, desk_cx - hw + 14 * s, top_y + 10 * s, desk_cx + hw - 14 * s, top_y + 10 * s, lw * 0.32, "#9C6E3C", 160)
    if notebook:
        rect(c, desk_cx - 40 * s, top_y - 8 * s, desk_cx + 38 * s, top_y + 2 * s, "#F8F5EC", lw * 0.55, r=2, v=auto_ink("#F8F5EC"))


def draw_side_empty_set(c, x, feet_y, s, facing=1.0):
    d = 1.0 if facing >= 0.0 else -1.0
    draw_floor_shadow(c, x + d * 70.0 * s, feet_y, s=s, rx=160.0, ry=16.0)
    draw_side_chair(c, x - d * 10.0 * s, feet_y, s=s, facing=d)
    draw_side_desk(c, x + d * 158.0 * s, feet_y, s=s)


def draw_side_seated_student(c, cid, x, feet_y, s, facing=1.0, notebook=False, frame_idx=0, enable_boil=False, **char_kw):
    d = 1.0 if facing >= 0.0 else -1.0
    draw_floor_shadow(c, x + d * 70.0 * s, feet_y, s=s, rx=165.0, ry=18.0)
    draw_side_chair(c, x - d * 10.0 * s, feet_y, s=s, facing=d)
    draw_char(
        c, x, feet_y, s, CAST[cid], face=d, side_profile=True, seated=True,
        arms=("desk_rest", "desk_rest"), **char_kw,
    )
    draw_side_desk(c, x + d * 158.0 * s, feet_y, s=s, notebook=notebook)


def draw_jojo_menacing(c, x, y, s=1.0, rot=0.0):
    c.save()
    c.translate(float(x), float(y))
    c.rotate(float(rot))
    c.scale(float(s), float(s))
    main = path_poly([(-36, -24), (24, -32), (34, -22), (24, 24), (16, 30), (-34, 34), (-38, 16), (6, 14), (12, -12), (-32, -8)])
    d1 = path_poly([(28, -44), (42, -36), (34, -14), (22, -20)])
    d2 = path_poly([(44, -34), (58, -24), (48, -4), (36, -12)])
    for p_ in (main, d1, d2):
        c.drawPath(p_, fp("#C838FF", 130, blur=12.0, blend=skia.BlendMode.kPlus))
    c.save()
    c.translate(7.0, 8.0)
    for p_ in (main, d1, d2):
        c.drawPath(p_, fp("#12051E", 230))
    c.restore()
    grad = sp(linear(-36, -38, 48, 34, [hx("#F25EFF"), hx("#9D22E8"), hx("#520A94")], [0.0, 0.5, 1.0]))
    for p_ in (main, d1, d2):
        c.drawPath(p_, grad)
        c.drawPath(p_, ink(6.0, "#140622"))
    line(c, -26, -22, 18, -26, 2.8, "#FFD6FF", 210)
    c.restore()


def draw_sukuna_legs_on_desk(c, x, feet_y, s=1.0, frame_idx=0, enable_boil=False):
    top_y = feet_y - 190.0 * s
    lw = clamp(3.6 * min(s, 1.15), 2.2, 4.2)
    leg_ink = auto_ink("#2E2D3C")
    skin_ink = auto_ink("#F2D0B4")
    c.drawOval(skia.Rect(x - 102 * s, top_y - 4 * s, x + 102 * s, top_y + 16 * s), fp((30, 18, 8), 88, blur=6.0))

    bot_shin = skia.Path()
    bot_shin.moveTo(x - 86 * s, top_y + 10 * s)
    bot_shin.quadTo(x - 56 * s, top_y - 36 * s, x - 8 * s, top_y - 32 * s)
    bot_shin.lineTo(x + 76 * s, top_y - 10 * s)
    bot_shin.lineTo(x + 64 * s, top_y + 10 * s)
    bot_shin.lineTo(x - 74 * s, top_y + 14 * s)
    bot_shin.close()
    shape(c, bot_shin, "#21202C", lw * 0.92, v=leg_ink)

    top_shin = skia.Path()
    top_shin.moveTo(x + 88 * s, top_y + 10 * s)
    top_shin.quadTo(x + 56 * s, top_y - 42 * s, x + 10 * s, top_y - 38 * s)
    top_shin.lineTo(x - 72 * s, top_y - 14 * s)
    top_shin.lineTo(x - 58 * s, top_y + 8 * s)
    top_shin.lineTo(x + 74 * s, top_y + 14 * s)
    top_shin.close()
    shape(c, top_shin, "#2E2D3C", lw * 0.92, v=leg_ink)

    for sx, sy_off, tilt_d in ((76 * s, -22 * s, 26), (-74 * s, -26 * s, -28)):
        c.save()
        c.translate(x + sx, top_y + sy_off)
        c.rotate(tilt_d)
        oval(c, -19 * s, -30 * s, 19 * s, 26 * s, "#F2D0B4", lw * 0.80, v=skin_ink)
        rect(c, -21 * s, 12 * s, 21 * s, 29 * s, "#3B3128", lw * 0.72, r=6 * s, v=auto_ink("#3B3128"))
        line(c, 0, -14 * s, -15 * s, 14 * s, lw * 0.65, "#231E1A")
        line(c, 0, -14 * s, 15 * s, 14 * s, lw * 0.65, "#231E1A")
        c.restore()


def draw_seated_student(
    c,
    cid,
    x,
    feet_y,
    s,
    cracked=False,
    notebook=False,
    sukuna_feet_up=False,
    desk=True,
    chair=True,
    frame_idx=0,
    enable_boil=None,
    **char_kw,
):
    draw_floor_shadow(c, x, feet_y, s=s)
    if chair:
        draw_chair_back(c, x, feet_y, s)
    if sukuna_feet_up:
        draw_char(c, x, feet_y, s, CAST[cid], seated=False, hide_legs=True, legs=[], **char_kw)
    else:
        draw_char(c, x, feet_y, s, CAST[cid], seated=True, **char_kw)
    if desk:
        draw_desk(c, x, feet_y, s, cracked=cracked, notebook=notebook)
    if sukuna_feet_up:
        draw_sukuna_legs_on_desk(c, x, feet_y, s)


def draw_rear_seated_student(c, cid, x, feet_y, s, glance_side=0.0, wind=0.0, bob=0.0):
    draw_floor_shadow(c, x, feet_y, s=s)
    draw_desk(c, x, feet_y - 16.0 * s, s * 0.94)
    draw_char(
        c, x, feet_y, s, CAST[cid],
        back_view=True, glance_side=glance_side, wind=wind, bob=bob,
        seated=True, arms=("desk_rest", "desk_rest"),
    )
    draw_chair_back(c, x, feet_y, s)


def draw_podium(c, x, base_y, s=1.0, briefcase=False, coffee=False, chalk_bounce=0.0, steam_t=None, frame_idx=0, enable_boil=False):
    lw = clamp(3.8 * min(s, 1.15), 2.6, 4.4)
    pw, ph = 158.0 * s, 310.0 * s
    top_y = base_y - ph
    wood_ink = auto_ink("#8A5A32")
    c.drawOval(skia.Rect(x - pw * 1.05, base_y - 18 * s, x + pw * 1.05, base_y + 26 * s), fp((0, 0, 0), 75, blur=10))
    body_rc = skia.Rect(x - pw * 0.78, top_y + 28 * s, x + pw * 0.78, base_y)
    c.drawRect(body_rc, fp("#82542E"))
    c.drawRect(skia.Rect(x - pw * 0.78, top_y + 28 * s, x + pw * 0.78, top_y + 52 * s), fp("#5E3A1C"))
    c.drawRect(body_rc, ink(lw, wood_ink))
    panel_rc = skia.Rect(x - pw * 0.62, top_y + 56 * s, x + pw * 0.62, base_y - 32 * s)
    c.drawRect(panel_rc, fp("#966439"))
    c.drawRect(skia.Rect(x + pw * 0.14, top_y + 56 * s, x + pw * 0.62, base_y - 32 * s), fp("#7A4F2B"))
    c.drawRect(panel_rc, ink(lw * 0.65, wood_ink))
    for gx in (-0.42, -0.14, 0.16, 0.44):
        line(c, x + pw * gx, top_y + 66 * s, x + pw * gx, base_y - 42 * s, lw * 0.28, "#633D1E", 135)
    top_rc = skia.Rect(x - pw, top_y, x + pw, top_y + 34 * s)
    r_top = skia.RRect.MakeRectXY(top_rc, 6 * s, 6 * s)
    c.drawRRect(r_top, fp("#BC8654"))
    c.drawRect(skia.Rect(x - pw + 4 * s, top_y + 22 * s, x + pw - 4 * s, top_y + 33 * s), fp("#966438"))
    line(c, x - pw + 18 * s, top_y + 12 * s, x + pw - 18 * s, top_y + 12 * s, lw * 0.35, "#D6A270", 160)
    c.drawRRect(r_top, ink(lw, wood_ink))
    by = -abs(math.sin(chalk_bounce * math.pi * 2.5)) * 46.0 * s if chalk_bounce > 0.0 else 0.0
    rect(c, x - 95 * s, top_y - 10 * s + by, x - 52 * s, top_y + by, "#FAF8F2", lw * 0.45, r=2.0, v=auto_ink("#FAF8F2"))
    rect(c, x - 44 * s, top_y - 10 * s + by * 0.7, x - 12 * s, top_y + by * 0.7, "#FFE87A", lw * 0.45, r=2.0, v=auto_ink("#FFE87A"))
    if briefcase:
        b_ink = auto_ink("#4A3224")
        c.save()
        c.translate(x + 42 * s, top_y - 36 * s + by * 0.25)
        rect(c, -68 * s, -44 * s, 68 * s, 36 * s, "#4A3224", lw * 0.85, r=8 * s, v=b_ink)
        rect(c, -68 * s, 2 * s, 68 * s, 36 * s, "#362216", 0, r=6 * s)
        rect(c, -26 * s, -62 * s, 26 * s, -44 * s, "#322218", lw * 0.75, r=4 * s, v=b_ink)
        line(c, -68 * s, -12 * s, 68 * s, -12 * s, lw * 0.65, b_ink)
        rect(c, -12 * s, -20 * s, 12 * s, -2 * s, GOLD, lw * 0.55, r=2 * s, v=auto_ink(GOLD))
        c.restore()
    if coffee:
        c_ink = auto_ink("#C8A068")
        cx_c, cy_c = x - 114.0 * s, top_y - 22.0 * s
        rect(c, cx_c - 15 * s, cy_c - 22 * s, cx_c + 15 * s, top_y + 1 * s, "#C8A068", lw * 0.65, r=4 * s, v=c_ink)
        rect(c, cx_c - 15 * s, cy_c - 9 * s, cx_c + 15 * s, cy_c + 7 * s, "#3B2820", 0)
        line(c, cx_c - 15 * s, cy_c - 9 * s, cx_c + 15 * s, cy_c - 9 * s, lw * 0.4, c_ink)
        line(c, cx_c - 15 * s, cy_c + 7 * s, cx_c + 15 * s, cy_c + 7 * s, lw * 0.4, c_ink)
        if steam_t is not None:
            for si in range(3):
                su = ((steam_t * 0.9) + si * 0.33) % 1.0
                sx_s = cx_c + math.sin(steam_t * 4.0 + si * 2.0) * 10.0 * s
                sy_s = cy_c - 28.0 * s - su * 54.0 * s
                c.drawCircle(sx_s, sy_s, (5.0 + 10.0 * su) * s, fp("#FFFDF6", int(130 * (1.0 - su)), blur=5.0))


def draw_jinwoo_shadow(c, cx, cy, t, spread=1.0, scale=1.0, tall_wisps=False):
    sp_ = max(spread, 0.05) * scale
    c.drawOval(skia.Rect(cx - 290 * sp_, cy - 68 * sp_, cx + 275 * sp_, cy + 115 * sp_), fp("#4A1B96", 125, blur=24.0))
    pts = []
    for i in range(28):
        ang = (i / 28.0) * math.tau
        jag = 1.0 + 0.36 * math.sin(ang * 5.0 + t * 2.2) + 0.24 * math.cos(ang * 9.0 - t * 3.1) + (0.40 if i % 4 == 0 else -0.12)
        pts.append((cx + math.cos(ang) * 238.0 * sp_ * jag, cy + math.sin(ang) * 76.0 * sp_ * jag + 10.0 * sp_))
    pool = path_poly(pts, close=True)
    c.drawPath(pool, fp("#100A1C", 242))
    c.drawPath(pool, ink(4.8, "#7D3AE8", 225))
    wisp_mult = 1.65 if tall_wisps else 1.0
    for ox, h_w, ph in ((-158, 96, 0.0), (-64, 134, 1.4), (58, 122, 2.7), (154, 92, 4.1)):
        wx, wy = cx + ox * sp_, cy + 8.0 * sp_
        hh = h_w * wisp_mult
        sway = math.sin(t * 3.6 + ph) * 22.0 * sp_
        wisp = skia.Path()
        wisp.moveTo(wx - 26 * sp_, wy)
        wisp.cubicTo(wx - 34 * sp_ + sway * 0.4, wy - hh * 0.55 * sp_, wx + sway, wy - hh * sp_, wx + 6 * sp_ + sway, wy - hh * 1.15 * sp_)
        wisp.cubicTo(wx + 26 * sp_ + sway * 0.6, wy - hh * 0.55 * sp_, wx + 24 * sp_, wy - 12 * sp_, wx + 26 * sp_, wy)
        wisp.close()
        c.drawPath(wisp, fp("#170D2C", 225))
        c.drawPath(wisp, ink(3.6, "#8F4BFF", 195))
    if spread > 0.35:
        eye_y_off = -24.0 if tall_wisps else 14.0
        for ex, ey in (
            (cx - 118 * sp_, cy + eye_y_off * sp_),
            (cx + 96 * sp_, cy + (eye_y_off + 8.0) * sp_),
            (cx - 8 * sp_, cy + (eye_y_off + 24.0) * sp_),
        ):
            for dx_e, tilt_e in ((-13 * scale, 3), (13 * scale, -3)):
                c.drawCircle(ex + dx_e, ey, 11 * scale, fp(CYAN, 130, blur=6.0, blend=skia.BlendMode.kPlus))
                eye_p = path_poly([(ex + dx_e - 8 * scale, ey - tilt_e * scale), (ex + dx_e + 8 * scale, ey + tilt_e * scale), (ex + dx_e, ey + 4.5 * scale)])
                c.drawPath(eye_p, fp("#D8F8FF"))


def draw_lightning_bolt(c, x0, y0, x1, y1, seed=1, color=EMERALD, width=6.0, branch=False):
    rng = random.Random(seed)
    pts = [(x0, y0)]
    for i in range(1, 7):
        u = i / 7.0
        pts.append((lerp(x0, x1, u) + rng.uniform(-38, 38), lerp(y0, y1, u) + rng.uniform(-28, 28)))
    pts.append((x1, y1))
    p = path_poly(pts, close=False)
    c.drawPath(p, ink(width * 2.6, color, 130))
    c.drawPath(p, ink(width, "#EEFFF6", 248))
    if branch and len(pts) > 4:
        bx0, by0 = pts[3]
        bx1, by1 = bx0 + rng.uniform(-110, 110), by0 + rng.uniform(-90, 90)
        bp_ = path_poly([(bx0, by0), (lerp(bx0, bx1, 0.5) + rng.uniform(-20, 20), lerp(by0, by1, 0.5)), (bx1, by1)], close=False)
        c.drawPath(bp_, ink(width * 1.4, color, 110))
        c.drawPath(bp_, ink(width * 0.55, "#FFFFFF", 220))


def draw_sunbeams(c, x_origin, lean=320.0, count=3, alpha=42):
    for i in range(count):
        x0 = x_origin + i * 210.0
        p = cone_path(x0, 220.0, 145.0, 310.0, 1450.0, lean=lean)
        sh = linear(x0, 220.0, x0 + lean, 1650.0, [hx("#FFE9A6", alpha), hx("#FFE9A6", 0)])
        c.drawPath(p, sp(sh, blend=skia.BlendMode.kPlus))


def draw_dust_motes(c, t, count=28, seed=19, color="#FFF3C8", alpha=145):
    rng = random.Random(seed)
    for _ in range(count):
        x0, y0 = rng.uniform(40, W - 40), rng.uniform(180, H - 240)
        r, ph = rng.uniform(2.0, 5.2), rng.uniform(0, math.tau)
        c.drawCircle(x0 + math.sin(t * 0.65 + ph) * 24.0, y0 + math.cos(t * 0.55 + ph) * 18.0, r, fp(color, alpha * (0.55 + 0.45 * math.sin(t * 1.9 + ph))))


def draw_ceiling_smoke(c, x, y, t, scale=1.0):
    for i in range(6):
        u = ((t * 0.45) + i / 6.0) % 1.0
        sx = x + math.sin(t * 1.8 + i * 1.3) * 26.0 * u * scale
        sy = y + u * 165.0 * scale
        c.drawCircle(sx, sy, (16.0 + 36.0 * u) * scale, fp("#9AA0B4", (1.0 - u) * 85.0, blur=10.0))


def draw_wind_streaks(c, t, direction=-1.0, color="#FFFFFF", count=20, alpha=165):
    rng = random.Random(31)
    for i in range(count):
        y, spd, ln = rng.uniform(120, H - 180), rng.uniform(1600.0, 2900.0), rng.uniform(150.0, 390.0)
        off = (t * spd + i * 247.0) % (W + ln * 2.0)
        x = (W + ln - off) if direction < 0 else (off - ln)
        line(c, x, y, x + ln * direction, y + rng.uniform(-14, 14), rng.uniform(3.0, 7.5), color, alpha)


def draw_radial_camera_wind(c, t, cx=W / 2.0, cy=H * 0.46, color=EMERALD, count=36):
    rng = random.Random(202)
    for i in range(count):
        ang, spd = rng.uniform(0.0, math.tau), rng.uniform(1.6, 2.8)
        u = (t * spd + i * 0.13) % 1.0
        r_near, r_far = lerp(1150.0, 140.0, u), lerp(920.0, 80.0, u)
        line(
            c,
            cx + math.cos(ang) * r_near, cy + math.sin(ang) * r_near * 1.15,
            cx + math.cos(ang) * r_far, cy + math.sin(ang) * r_far * 1.15,
            lerp(11.0, 2.2, u), color, math.sin(u * math.pi) * 195.0,
        )


def low_lift_forward_walk_legs(phase):
    s1 = math.sin(phase)
    s2 = -s1
    lift1 = max(0.0, s1) * 11.0
    lift2 = max(0.0, s2) * 11.0
    return [
        ((-23.0, -140.0), (-25.0, -74.0 - lift1 * 0.5), (-25.0, -10.0 - lift1 - s1 * 7.0), 0.0, "front_l"),
        ((23.0, -140.0), (25.0, -74.0 - lift2 * 0.5), (25.0, -10.0 - lift2 - s2 * 7.0), 0.0, "front_r"),
    ]


# ---------------------------------------------------------------------------
# Foreground Parallax Silhouettes (1.6x Multi-Plane Depth)
# ---------------------------------------------------------------------------
def _draw_fg_shoulder_left(c):
    poly(c, [(-140, H + 80), (-140, 1440), (145, 1610), (225, H + 80)], "#1A1B28", 0)
    rect(c, -120, 1735, 310, H + 80, "#3A281A", 0, r=14)


def _draw_fg_shoulder_right(c):
    poly(c, [(W + 140, H + 80), (W + 140, 1440), (W - 145, 1610), (W - 225, H + 80)], "#1A1B28", 0)
    rect(c, W - 310, 1735, W + 120, H + 80, "#3A281A", 0, r=14)


def _draw_fg_both_shoulders(c):
    _draw_fg_shoulder_left(c)
    _draw_fg_shoulder_right(c)


def _draw_fg_plane(c, fg_fn, sigma=12.0):
    _plane_shift(c, 1.60)
    draw_foreground_parallax(c, fg_fn, sigma=sigma)
    c.restore()


# ---------------------------------------------------------------------------
# Richly Textured Procedural Classroom Backdrops (Fallback behind Painted BGs)
# ---------------------------------------------------------------------------
def _draw_plaster_wall(c, x0, y0, x1, y1, top_hex="#F4ECDA", bot_hex="#DECFA8", seed=11):
    rc = skia.Rect(x0, y0, x1, y1)
    c.drawRect(rc, sp(linear(x0, y0, x0, y1, [hx(top_hex), hx(bot_hex)])))
    rng = random.Random(seed)
    for _ in range(42):
        px = rng.uniform(x0 + 20, x1 - 20)
        py = rng.uniform(y0 + 20, y1 - 20)
        rx = rng.uniform(45, 140)
        ry = rng.uniform(18, 56)
        c.drawOval(skia.Rect(px - rx, py - ry, px + rx, py + ry), fp("#CAB892", 26, blur=14.0))


def _draw_wainscoting(c, x0, y0, x1, y1, lw=LW):
    rc = skia.Rect(x0, y0, x1, y1)
    c.drawRect(rc, sp(linear(x0, y0, x0, y1, [hx("#CFA472"), hx("#9C6E3E")])))
    c.drawRect(rc, ink(lw))
    line(c, x0, y0 + 12, x1, y0 + 12, lw * 0.55, "#E5BD8C", 180)
    for px in range(int(x0) + 70, int(x1), 95):
        line(c, px, y0 + 14, px, y1 - 6, 2.4, "#7C542C", 135)


def _draw_scorch_crater(c, hx_, hy_, hr):
    """Clean cel-shaded broken drywall hole with hairline cracks — ZERO giant dark blurry airbrush rings!"""
    outer = []
    inner = []
    for i in range(16):
        ang = (i / 16.0) * math.tau
        jag = 1.0 + (0.24 if i % 2 == 0 else -0.16) + 0.10 * math.sin(i * 3.1)
        outer.append((hx_ + math.cos(ang) * hr * 1.32 * jag, hy_ + math.sin(ang) * hr * 0.66 * jag))
        inner.append((hx_ + math.cos(ang) * hr * 0.88 * jag, hy_ + math.sin(ang) * hr * 0.42 * jag))
    shape(c, path_poly(outer), "#8C857A", LW * 0.80, v=auto_ink("#8C857A"))
    shape(c, path_poly(inner), "#1C1B24", 0)
    for i in range(0, 16, 3):
        ang = (i / 16.0) * math.tau
        x0, y0 = outer[i]
        line(c, x0, y0, x0 + math.cos(ang) * min(38.0, hr * 0.55), y0 + math.sin(ang) * min(20.0, hr * 0.30), 2.5, "#6E675C", 170)


def _draw_chalkboard_detailed(c, bx0, by0, bx1, by1):
    frame_rc = skia.Rect(bx0 - 20, by0 - 20, bx1 + 20, by1 + 26)
    c.drawRRect(skia.RRect.MakeRectXY(frame_rc, 8, 8), sp(linear(bx0, by0 - 20, bx0, by1 + 26, [hx("#8C5C34"), hx("#5E3B1E")])))
    c.drawRRect(skia.RRect.MakeRectXY(frame_rc, 8, 8), ink(LW))
    board_rc = skia.Rect(bx0, by0, bx1, by1)
    c.drawRect(board_rc, sp(linear(bx0, by0, bx1, by1, [hx("#2E614B"), hx("#1F4636"), hx("#285541")], [0.0, 0.55, 1.0])))
    c.save()
    c.clipRect(board_rc)
    for cx_, cy_, rx_, ry_, al in (
        (bx0 + 210, by0 + 180, 170, 85, 22),
        (bx0 + 480, by0 + 290, 230, 110, 26),
        (bx1 - 220, by0 + 210, 160, 75, 18),
    ):
        c.drawOval(skia.Rect(cx_ - rx_, cy_ - ry_, cx_ + rx_, cy_ + ry_), fp("#FFFFFF", al, blur=26.0))
    for ly in (by0 + 125, by0 + 175, by0 + 235):
        line(c, bx0 + 85, ly, bx0 + 340, ly - 6, 2.2, "#DCEEE4", 36)
    for gx in range(int(bx0) + 120, int(bx1), 160):
        line(c, gx, by0, gx, by1, 1.5, "#173629", 55)
    c.restore()
    c.drawRect(board_rc, ink(LW))
    rect(c, bx0 - 12, by1 + 2, bx1 + 12, by1 + 26, "#96663D", LW * 0.8)
    rect(c, bx0 + 92, by1 - 14, bx0 + 177, by1 + 4, "#3A3A46", LW * 0.6)
    rect(c, bx0 + 92, by1 - 24, bx0 + 177, by1 - 12, "#D8893E", LW * 0.5)


def _draw_wood_floor(c, x0, y0, x1, y1):
    c.drawRect(skia.Rect(x0, y0, x1, y1), sp(linear(0, y0, 0, y1, [hx("#D4AC7A"), hx("#966C40")])))
    line(c, x0, y0, x1, y0, LW)
    py, step = y0 + 55.0, 62.0
    idx = 0
    while py < y1:
        line(c, x0, py, x1, py, 2.6, "#856038", 135)
        for jx in range(int(x0) + (idx % 3) * 140, int(x1), 320):
            line(c, jx, py - step * 0.8, jx - 28, py, 2.0, "#7C5832", 95)
        py += step
        step *= 1.18
        idx += 1


def _draw_bg_corridor(c):
    _draw_plaster_wall(c, -200, -200, W + 200, H + 200, "#EFE6D0", "#D6C7A7", seed=1)
    poly(c, [(-150, -100), (W + 150, -100), (W + 150, 390), (-150, 390)], sp(linear(0, -100, 0, 390, [hx("#CCC2AC"), hx("#E5DDD0")])), LW)
    for x in range(120, W, 260):
        line(c, x, -100, W * 0.56, 390, 3.0, "#BEB5A0")
    rect(c, -80, 390, 220, 1280, sp(linear(-80, 390, 220, 1280, [hx("#D2C8B8"), hx("#B5AA98")])), LW)
    for wy in (440, 740, 1020):
        rect(c, -40, wy, 175, wy + 250, sp(linear(-40, wy, 175, wy + 250, [hx("#FFF8DC"), hx("#FCE2A6")])), LW * 0.8)
        line(c, 65, wy, 65, wy + 250, 4.5, "#6D543B")
    _draw_plaster_wall(c, 220, 390, W + 200, 1060, "#EFE6D2", "#DDD0B4", seed=2)
    _draw_wainscoting(c, 220, 1060, W + 200, 1340, LW)
    c.drawRect(skia.Rect(-200, 1340, W + 200, H + 200), sp(linear(0, 1340, 0, H, [hx("#C8BA9E"), hx("#9E8D70")])))
    line(c, -200, 1340, W + 200, 1340, LW)
    for i in range(-2, 10):
        line(c, 540 + i * 110, 1340, 540 + i * 260, H + 120, 3.0, "#96856A")
    dx0, dy0, dx1, dy1 = 470, 520, 965, 1340
    rect(c, dx0 - 20, dy0 - 20, dx1 + 20, dy1, "#6A472A", LW)
    line(c, dx0 - 40, dy1, dx1 + 40, dy1, 8.0, "#4A4E5A")
    rect(c, 595, 424, 840, 496, "#F7F3E6", LW * 0.85, r=8)
    label(c, "CLASS 3-S", 718, 474, 42, INK, font=MARKER, align="center", skew=0.0)
    draw_sunbeams(c, 40, lean=420, count=2, alpha=38)


def _draw_bg_open_doorway(c):
    _draw_bg_corridor(c)
    dx0, dy0, dx1, dy1 = 230, 480, 860, 1340
    rect(c, dx0 - 24, dy0 - 24, dx1 + 24, dy1, "#5C3C22", LW)
    c.drawRect(skia.Rect(dx0, dy0, dx1, dy1), sp(linear(dx0, dy0, dx0, dy1, [hx("#FFF8DC"), hx("#D8C9AA")])))
    for wy in (540, 810):
        rect(c, dx0 + 70, wy, dx0 + 280, wy + 210, sp(linear(dx0 + 70, wy, dx0 + 280, wy + 210, [hx("#FFFFFF"), hx("#FCE8B2")])), LW * 0.7)
    line(c, dx0, 1110, dx1, 1110, 4.0, "#B4A486")
    door_rc = skia.Rect(dx0 - 95, dy0, dx0 + 38, dy1)
    c.drawRect(door_rc, sp(linear(dx0 - 95, dy0, dx0 + 38, dy1, [hx("#AD7A4C"), hx("#7E542E")])))
    c.drawRect(door_rc, ink(LW))
    for gx in range(dx0 - 75, dx0 + 25, 28):
        line(c, gx, dy0 + 10, gx, dy1 - 10, 2.2, "#684222", 140)


def _draw_bg_front(c):
    fy = 1320.0
    _draw_plaster_wall(c, -260, -240, W + 260, fy, "#F4ECDA", "#DFD1B2", seed=3)
    _draw_wainscoting(c, -260, 1110, W + 260, fy, LW)
    rect(c, -260, -240, W + 260, 300, sp(linear(0, -240, 0, 300, [hx("#CFC7B2"), hx("#E5DEC8")])), LW)
    for cx_ in range(-100, W + 200, 180):
        line(c, cx_, -240, cx_, 300, 2.5, "#C2BAA6")
    for cy_ in (100, 200):
        line(c, -260, cy_, W + 260, cy_, 2.5, "#C2BAA6")
    for hx_, hy_, hr in ((290, 185, 62), (760, 160, 52)):
        _draw_scorch_crater(c, hx_, hy_, hr)
    _draw_wood_floor(c, -260, fy, W + 260, H + 260)
    _draw_chalkboard_detailed(c, 128, 475, 952, 1045)
    circ(c, W / 2.0, 380, 52, "#FAF7EE", LW * 0.9)
    line(c, W / 2.0, 380, W / 2.0, 344, 4.5)
    line(c, W / 2.0, 380, W / 2.0 + 28, 390, 4.5)
    rect(c, 142, 346, 355, 412, "#F7F3E6", LW * 0.75, r=6)
    label(c, "CLASS 3-S", 248, 392, 36, INK, font=MARKER, align="center", skew=0.0)
    rect(c, -180, 430, 74, 1110, sp(linear(-180, 430, 74, 1110, [hx("#FFF6D2"), hx("#F7DA94")])), LW)
    line(c, -180, 770, 74, 770, LW)
    rect(c, 1006, 500, 1240, fy, sp(linear(1006, 500, 1240, fy, [hx("#AD7A4C"), hx("#825832")])), LW)
    rect(c, 1030, 540, 1190, 890, "#DCE8EE", LW * 0.75)
    draw_sunbeams(c, -20, lean=420, count=2, alpha=34)


def _draw_bg_front_open(c):
    fy = 1320.0
    _draw_plaster_wall(c, -220, -220, W + 220, fy, "#F4ECDA", "#DFD1B2", seed=4)
    rect(c, -220, -220, W + 220, 300, sp(linear(0, -220, 0, 300, [hx("#CFC7B2"), hx("#E5DEC8")])), LW)
    for cx_ in range(-100, W + 200, 180):
        line(c, cx_, -220, cx_, 300, 2.5, "#C2BAA6")
    for cy_ in (100, 200):
        line(c, -220, cy_, W + 220, cy_, 2.5, "#C2BAA6")
    for hx_, hy_, hr in ((230, 185, 58), (640, 165, 50)):
        _draw_scorch_crater(c, hx_, hy_, hr)
    _draw_wainscoting(c, -220, 1110, 815, fy, LW)
    _draw_chalkboard_detailed(c, -20, 490, 740, 1025)
    rect(c, 18, 346, 228, 412, "#F7F3E6", LW * 0.75, r=6)
    label(c, "CLASS 3-S", 123, 392, 35, INK, font=MARKER, align="center", skew=0.0)
    circ(c, 380, 380, 50, "#FAF7EE", LW * 0.85)
    line(c, 380, 380, 380, 344, 4.5)
    line(c, 380, 380, 406, 390, 4.5)
    rect(c, 815, 465, 1120, fy, "#6A472A", LW)
    c.drawRect(skia.Rect(835, 485, 1090, fy), sp(linear(835, 485, 1090, fy, [hx("#FFF6D8"), hx("#E5D8BA")])))
    line(c, 835, 1070, 1090, 1070, 3.5, "#C2B598")
    rect(c, 815, 480, 868, fy, "#9E6D43", LW * 0.85)
    _draw_wood_floor(c, -220, fy, W + 220, H + 240)
    draw_sunbeams(c, 840, lean=-420, count=1, alpha=36)


def _draw_bg_back_pano(c):
    pw, fy = 2000.0, FLOOR_Y
    _draw_plaster_wall(c, -100, -100, pw + 100, fy, "#F4ECDA", "#DFD1B2", seed=5)
    rect(c, -100, -100, pw + 100, 290, sp(linear(0, -100, 0, 290, [hx("#CFC7B2"), hx("#E5DEC8")])), LW)
    for hx_, hy_, hr in ((640, 175, 58), (1380, 165, 52)):
        _draw_scorch_crater(c, hx_, hy_, hr)
    rect(c, 190, 990, 1810, fy, sp(linear(190, 990, 190, fy, [hx("#B58556"), hx("#8E6238")])), LW)
    for kx in range(230, 1740, 140):
        rect(c, kx, 1018, kx + 122, fy - 24, sp(linear(kx, 1018, kx, fy - 24, [hx("#9C6E44"), hx("#7C5430")])), LW * 0.65)
    rect(c, 580, 470, 1420, 850, "#8C5C34", LW, r=6)
    rect(c, 600, 490, 1400, 830, sp(linear(600, 490, 1400, 830, [hx("#D4A670"), hx("#B88852")])), LW * 0.75)
    for px, py, cp in ((650, 535, "#FAF6EA"), (850, 565, "#FFF2C2"), (1070, 525, "#E8F4FA"), (1210, 645, "#FAF6EA")):
        rect(c, px, py, px + 145, py + 115, cp, LW * 0.55)
    _draw_wood_floor(c, -100, fy, pw + 100, H + 100)
    for pts in (
        [(620, 1815), (780, 1845), (940, 1825), (1120, 1865)],
        [(780, 1845), (735, 1888), (645, 1905)],
    ):
        c.drawPath(path_poly(pts, close=False), ink(3.2, "#785634", 165))
    rect(c, -100, 290, 190, fy, "#DFD5BE", LW)
    rect(c, 10, 460, 178, fy, "#9E6D43", LW)
    rect(c, 32, 505, 154, 860, "#DCE8EE", LW * 0.75)
    rect(c, 1810, 290, pw + 100, fy, "#DFD5BE", LW)
    c.drawRect(skia.Rect(1825, 390, pw + 40, 1020), sp(linear(1825, 390, 1825, 1020, [hx("#8DC2F2"), hx("#FFE2A6")])))
    rect(c, 1825, 390, pw + 40, 1020, None, LW, v="#6E4A2C")
    line(c, 1825, 705, pw + 40, 705, LW * 0.85, "#6E4A2C")
    draw_sunbeams(c, 1820, lean=-560, count=2, alpha=48)


def _draw_bg_aisle_south(c):
    fy = FLOOR_Y
    _draw_plaster_wall(c, -260, -240, W + 260, fy, "#F4ECDA", "#DFD1B2", seed=6)
    rect(c, -260, -240, W + 260, 290, sp(linear(0, -240, 0, 290, [hx("#CFC7B2"), hx("#E5DEC8")])), LW)
    rect(c, 220, 990, W + 260, fy, sp(linear(220, 990, 220, fy, [hx("#B58556"), hx("#8E6238")])), LW)
    for kx in range(250, W + 200, 135):
        rect(c, kx, 1018, kx + 118, fy - 24, sp(linear(kx, 1018, kx, fy - 24, [hx("#9C6E44"), hx("#7C5430")])), LW * 0.65)
    rect(c, 620, 470, W + 240, 860, "#8C5C34", LW, r=6)
    rect(c, 642, 492, W + 220, 838, sp(linear(642, 492, W + 220, 838, [hx("#D4A670"), hx("#B88852")])), LW * 0.75)
    _draw_wood_floor(c, -260, fy, W + 260, H + 260)
    poly(c, [(-260, 290), (225, 390), (225, fy), (-260, fy + 165)], "#DFD5BE", LW)
    poly(c, [(-90, 425), (195, 485), (195, fy), (-90, fy + 100)], "#9E6D43", LW)
    poly(c, [(-55, 480), (168, 532), (168, 885), (-55, 860)], "#DCE8EE", LW * 0.8)
    line(c, 55, 506, 55, 872, 4.5, "#6E4A2C")


def _draw_bg_window_south(c):
    fy = FLOOR_Y
    _draw_plaster_wall(c, -260, -240, W + 260, fy, "#F4ECDA", "#DFD1B2", seed=7)
    rect(c, -260, -240, W + 260, 290, sp(linear(0, -240, 0, 290, [hx("#CFC7B2"), hx("#E5DEC8")])), LW)
    rect(c, -260, 990, 825, fy, sp(linear(-260, 990, -260, fy, [hx("#B58556"), hx("#8E6238")])), LW)
    for kx in range(-180, 760, 135):
        rect(c, kx, 1018, kx + 118, fy - 24, sp(linear(kx, 1018, kx, fy - 24, [hx("#9C6E44"), hx("#7C5430")])), LW * 0.65)
    rect(c, -160, 470, 440, 860, "#8C5C34", LW, r=6)
    rect(c, -140, 492, 420, 838, sp(linear(-140, 492, 420, 838, [hx("#D4A670"), hx("#B88852")])), LW * 0.75)
    _draw_wood_floor(c, -260, fy, W + 260, H + 260)
    poly(c, [(825, 390), (W + 260, 280), (W + 260, fy + 165), (825, fy)], "#DFD5BE", LW)
    win_p = path_poly([(848, 430), (W + 140, 340), (W + 140, 1045), (848, 995)])
    c.drawPath(win_p, sp(linear(848, 340, 848, 1045, [hx("#8DC2F2"), hx("#FFE2A6")])))
    c.drawPath(win_p, ink(LW, "#6E4A2C"))
    line(c, 848, 715, W + 140, 695, LW * 0.85, "#6E4A2C")
    line(c, 980, 392, 980, 1020, LW * 0.85, "#6E4A2C")
    draw_sunbeams(c, 880, lean=-480, count=2, alpha=52)


def _draw_bg_center_south(c):
    fy = FLOOR_Y
    _draw_plaster_wall(c, -280, -240, W + 280, fy, "#F4ECDA", "#DFD1B2", seed=8)
    rect(c, -280, -240, W + 280, 285, sp(linear(0, -240, 0, 285, [hx("#CFC7B2"), hx("#E5DEC8")])), LW)
    for hx_, hy_, hr in ((260, 170, 52), (820, 160, 48)):
        _draw_scorch_crater(c, hx_, hy_, hr)
    rect(c, -280, 990, W + 280, fy, sp(linear(0, 990, 0, fy, [hx("#B58556"), hx("#8E6238")])), LW)
    for kx in range(60, 960, 130):
        rect(c, kx, 1018, kx + 112, fy - 24, sp(linear(kx, 1018, kx, fy - 24, [hx("#9C6E44"), hx("#7C5430")])), LW * 0.65)
    rect(c, 190, 470, 890, 860, "#8C5C34", LW, r=6)
    rect(c, 210, 490, 870, 840, sp(linear(210, 490, 870, 840, [hx("#D4A670"), hx("#B88852")])), LW * 0.75)
    for px, py, cp in ((260, 530, "#FAF6EA"), (455, 560, "#FFF2C2"), (650, 525, "#E8F4FA"), (360, 680, "#FAF6EA")):
        rect(c, px, py, px + 135, py + 105, cp, LW * 0.55)
    _draw_wood_floor(c, -280, fy, W + 280, H + 280)
    draw_sunbeams(c, 960, lean=-460, count=2, alpha=36)


def _draw_bg_side_win(c):
    fy = SIDE_FLOOR_Y
    _draw_plaster_wall(c, -300, -240, W + 300, fy, "#F4ECDA", "#DFD1B2", seed=9)
    rect(c, -300, -240, W + 300, 290, sp(linear(0, -240, 0, 290, [hx("#CFC7B2"), hx("#E5DEC8")])), LW)
    for wx in (60, 410, 760):
        c.drawRect(skia.Rect(wx, 375, wx + 290, 990), sp(linear(0, 375, 0, 990, [hx("#8DC2F2"), hx("#FFE2A6")])))
        c.drawCircle(wx + 95, 545, 52, fp("#FFF8E8", 180))
        c.drawCircle(wx + 150, 525, 66, fp("#FFF8E8", 180))
        c.drawCircle(wx + 210, 550, 48, fp("#FFF8E8", 180))
        rect(c, wx, 375, wx + 290, 990, None, LW, v="#6E4A2C")
        line(c, wx + 145, 375, wx + 145, 990, LW * 0.8, "#6E4A2C")
        line(c, wx, 685, wx + 290, 685, LW * 0.8, "#6E4A2C")
    rect(c, -300, 990, W + 300, 1022, "#B88958", LW)
    _draw_wainscoting(c, -300, 1022, W + 300, fy, LW)
    _draw_wood_floor(c, -300, fy, W + 300, H + 280)
    draw_sunbeams(c, 160, lean=160, count=3, alpha=38)


def _draw_bg_back_corner(c):
    fy = FLOOR_Y
    _draw_plaster_wall(c, -240, -240, W + 240, fy, "#EFE5CE", "#D8C8A6", seed=10)
    rect(c, -240, -240, W + 240, 295, sp(linear(0, -240, 0, 295, [hx("#CCC4B0"), hx("#E2DAC6")])), LW)
    rect(c, -100, 455, 255, fy, sp(linear(-100, 455, 255, fy, [hx("#9E6D42"), hx("#764E2A")])), LW)
    rect(c, -55, 505, 215, 860, "#DCE8EE", LW * 0.8)
    rect(c, 295, 635, W + 240, fy, sp(linear(295, 635, 295, fy, [hx("#AC7C4E"), hx("#845A34")])), LW)
    for row_y in (665, 860, 1045):
        for col_x in (325, 535, 745, 955):
            rect(c, col_x, row_y, col_x + 188, min(row_y + 165, fy - 18), sp(linear(col_x, row_y, col_x, row_y + 160, [hx("#94663E"), hx("#724C2A")])), LW * 0.7)
    _draw_wood_floor(c, -240, fy, W + 240, H + 240)


def _draw_cached_bg(c, key, draw_fn, pad=220, dof_sigma=0.0, dark_emerald=False):
    _plane_shift(c, 0.35)
    draw_bg_layer(c, key, draw_fn, dof_sigma=dof_sigma, dark_emerald=dark_emerald, w=W, h=H, pad=pad)
    c.restore()


def _draw_blurred_cu(c, key, draw_fn, dark_emerald=False, dof_sigma=9.5):
    _plane_shift(c, 0.35)
    draw_bg_layer(c, key, draw_fn, dof_sigma=dof_sigma, dark_emerald=dark_emerald, w=W, h=H, pad=180)
    c.restore()


# ---------------------------------------------------------------------------
# ACT 1: THE ENTRANCE (Shots 1 - 10)
# ---------------------------------------------------------------------------
def sh01_corridor_energy(c, t, sh):
    """00:00-00:02.8: Clean soft warm sunlight at the rattling Class 3-S door (animated door over BG)."""
    dt = t - sh["s0"]
    _draw_cached_bg(c, "bg_corridor", _draw_bg_corridor)
    imp = 0.0
    for ti in (0.45, 1.45, 2.25):
        if ti <= dt < ti + 0.35:
            imp = max(imp, 1.0 - (dt - ti) / 0.35)
    vib_x = math.sin(dt * 95.0) * (4.0 + 14.0 * imp)
    dx0, dy0, dx1, dy1 = 470 + vib_x, 520, 965 + vib_x, 1340

    for i, ang_d in enumerate((-26.0, -10.0, 6.0)):
        pulse = 0.72 + 0.28 * math.sin(dt * 4.5 + i * 1.4) + imp * 0.25
        c.save()
        c.translate(dx0 + 18, dy0 + 190 + i * 195)
        c.rotate(ang_d)
        p = cone_path(0, 0, 34, 165, 560, lean=-110)
        c.drawPath(
            p,
            sp(
                linear(0, 0, -110, 560, [hx("#FFF0B8", int(75 * pulse)), hx("#FFE49A", 0)]),
                blend=skia.BlendMode.kPlus,
                blur=14.0,
            ),
        )
        c.restore()

    rect(c, dx0, dy0, dx1, dy1, "#9E6D43", LW, v=auto_ink("#9E6D43"))
    rect(c, dx0 + 38, dy0 + 48, dx1 - 38, dy0 + 455, sp(linear(dx0, dy0 + 48, dx0, dy0 + 455, [hx("#FFF9E0"), hx("#F8DFA4")])), LW * 0.85, v=auto_ink("#9E6D43"))
    rect(c, dx0 + 44, dy0 + 54, dx1 - 44, dy0 + 449, fp("#FFF4CC", int(95 + 55 * imp), blur=12.0, blend=skia.BlendMode.kPlus), 0)
    rect(c, dx0 + 32, dy0 + 495, dx0 + 62, dy0 + 615, "#5A3A20", LW * 0.7, r=6, v=auto_ink("#5A3A20"))
    add_light(c, dx0 + 10, dy0 + 250, 145 + 40 * imp, "#FFF0BE", 95)

    rng = random.Random(101)
    for i in range(16):
        c.drawCircle(rng.uniform(460, 975), 520 + ((dt * 320.0 + i * 77.0) % 780.0), rng.uniform(3.0, 6.5), fp("#EFE9D8", 150))
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=120.0, lean=420.0, count=2, alpha=0.11, dust_count=18)


def sh02_reigen_hallway(c, t, sh):
    """00:03-00:06: Smooth 30fps Reigen in clean warm sunlight hallway with natural 2-frame blink."""
    dt, char_t, _ = shot_char_time(t, sh)
    _draw_cached_bg(c, "bg_corridor", _draw_bg_corridor)
    rect(c, 470, 520, 965, 1340, "#9E6D43", LW, v=auto_ink("#9E6D43"))
    rect(c, 508, 568, 927, 975, sp(linear(508, 568, 508, 975, [hx("#FFF8DE"), hx("#F6DBA0")])), LW * 0.85, v=auto_ink("#9E6D43"))
    rect(c, 514, 574, 921, 969, fp("#FFF2C2", 75, blur=10.0, blend=skia.BlendMode.kPlus), 0)

    wk = K(dt, 0.0, 0.72)
    rx = lerp(120.0, 410.0, ease_out(wk))
    walking = wk < 0.96
    ph = dt * 11.5
    sigh_drop = 10.0 * ease(K(dt, 0.75, 0.35))
    base_y = lerp(0.60, 0.36, K(dt, 0.75, 0.35))
    yaw_v, pitch_v, lag = speech_head_motion("clip1", char_t, base_yaw=base_y, base_pitch=0.06, still=True)
    m_shape = talk_mouth_shape("clip1", t)
    p_lead = eyes_lead_pupil(dt, 0.75, -1.0, lead_sec=0.12, settle_sec=0.22)
    draw_floor_shadow(c, rx, 1500.0, s=1.1)

    def _sub(cc):
        draw_char(
            cc, rx, 1500.0 + sigh_drop, 1.42, CAST["reigen"],
            face=base_y, yaw=yaw_v, pitch=pitch_v, spring_lag=lag,
            eyes="stressed_shut" if (0.78 < dt < 1.15) else ("closed" if char_blink(char_t, "reigen") else "half"),
            pupil=p_lead,
            mouth="flat", mouth_shape=m_shape, mouth_mood="deadpan",
            brow=-0.2, brow_tilt=-0.45,
            arms=("hold_briefcase", "hold_coffee"), props=("briefcase", "coffee"),
            tilt=2.0 * math.sin(ph) if walking else -2.5,
            bob=6.0 * abs(math.sin(ph)) if walking else 0.0,
            squash=0.04 * math.sin(K(dt, 0.72, 0.25) * math.pi),
            light=1, rim=None, legs=walk_legs(ph) if walking else None,
        )

    composite_character_layer(c, _sub, mood="corridor", light_dir=-1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=110.0, lean=420.0, count=2, alpha=0.11, dust_count=18)


def sh03_door_slide(c, t, sh):
    dt = t - sh["s0"]
    slide_x = -540.0 * ease_out(K(dt, 0.14, 0.62))
    c.drawRect(skia.Rect(0, 0, W, H), sp(linear(0, 0, W, 0, [hx("#FFF6D2"), hx("#FFE4A0")])))
    c.save()
    c.translate(slide_x, 0.0)
    rect(c, 80, -80, W + 450, H + 80, sp(linear(80, 0, W + 450, 0, [hx("#AE7A4C"), hx("#855934")])), LW * 1.4, v=auto_ink("#855934"))
    for gx in range(200, W + 400, 140):
        line(c, gx, -80, gx, H + 80, 4.0, "#754C2A")
    rect(c, 420, 690, 540, 1180, "#5B3B21", LW * 1.3, r=26, v=auto_ink("#5B3B21"))
    rect(c, 444, 720, 518, 1150, "#3D2614", LW * 0.9, r=18, v=auto_ink("#3D2614"))
    poly(c, [(-220, 910), (455, 860), (455, 1020), (-220, 1090)], "#7E8290", LW * 1.3, v=auto_ink("#7E8290"))
    rect(c, 395, 855, 465, 1025, "#F6F3EA", LW * 1.1, v=auto_ink("#F6F3EA"))
    oval(c, 445, 845, 565, 1035, CAST["reigen"]["skin"], LW * 1.3, v=auto_ink(CAST["reigen"]["skin"]))
    for fy in (895, 940, 985):
        line(c, 500, fy, 560, fy, LW * 0.9, auto_ink(CAST["reigen"]["skin"]))
    c.restore()
    if 0.15 < dt < 0.72:
        draw_wind_streaks(c, t, direction=-1.0, color="#FFF8DE", count=14, alpha=140)


def sh04_wind_gust(c, t, sh):
    dt = t - sh["s0"]
    _draw_blurred_cu(c, "bg_open_doorway", _draw_bg_open_doorway, dof_sigma=7.5)
    gust = 1.0 - ease(K(dt, 0.45, 0.55)) if dt < 1.05 else 0.0
    wind_val = -gust + math.sin(K(dt, 0.95, 0.45) * math.pi) * 0.12
    lag = spring_follow(t, freq=16.0, lag_frames=3.0, amp=0.65 * gust + 0.10)

    def _sub(cc):
        draw_char(
            cc, W * 0.50, 1595.0, 1.92, CAST["reigen"],
            face=0.05, yaw=0.05 - 0.08 * gust, pitch=-0.04 * gust, spring_lag=lag,
            eyes="closed" if (1.28 <= dt <= 1.38) else "half",
            mouth="flat", mouth_shape="X", mouth_mood="deadpan", brow=0.0,
            arms=("hold_briefcase", "hold_coffee"), props=("briefcase", "coffee"),
            tilt=-2.0 * gust, wind=wind_val, light=-1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0, rim_shift=4.0, rim_alpha=0.55)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=280.0, lean=360.0, count=2, alpha=0.14, dust_count=24)
    if gust > 0.05:
        draw_wind_streaks(c, t, direction=-1.0, color="#FFFFFF", count=24, alpha=200 * gust)
        for i, base_y in enumerate((250, 390, 1280, 1460)):
            u = (dt * 2.9 + i * 0.27) % 1.0
            px = lerp(W + 140, -180, u)
            py = base_y + math.sin(dt * 10 + i) * 32
            rx_d = dt * (210 + i * 35) + i * 40
            ry_d = dt * (165 + i * 28) + i * 75
            rz_d = -22 + i * 15 + dt * 95

            def _draw_sheet(pc):
                rect(pc, -58, -40, 58, 40, "#FAF8F0", 4.2, r=4, v=auto_ink("#FAF8F0"))
                line(pc, -38, -16, 38, -16, 2.2, "#9AA8C0")
                line(pc, -38, 4, 24, 4, 2.2, "#9AA8C0")

            draw_3d_tumbled_card(c, px, py, 116.0, 80.0, rx_d, ry_d, rz_d, _draw_sheet)


def sh05_chalk_drop(c, t, sh):
    dt = t - sh["s0"]
    c.drawRect(skia.Rect(-100, -100, W + 100, H + 100), sp(linear(0, 0, 0, H, [hx("#CFC0A2"), hx("#9E8C6E")])))
    line(c, -100, 960, W + 100, 960, LW * 1.1, "#7A694F")
    for pts in ([(180, 1280), (420, 1340), (640, 1295), (890, 1380)], [(420, 1340), (360, 1520), (240, 1620)]):
        c.drawPath(path_poly(pts, close=False), ink(5.5, "#5A4834"))
    c.save()
    c.translate(790, 1260)
    c.drawOval(skia.Rect(-160, 75, 290, 155), fp((0, 0, 0), 95, blur=12))
    shape(c, path_poly([(-130, 80), (-110, -25), (30, -85), (260, -85), (280, 110), (-110, 110)]), "#23222A", LW * 1.2, v=auto_ink("#23222A"))
    hl = skia.Path()
    hl.moveTo(-78, 12)
    hl.quadTo(-10, -35, 65, -26)
    c.drawPath(hl, ink(9.0, "#FFFFFF", 145))
    c.restore()
    ground_y = 1325.0
    if dt < 0.22:
        u = dt / 0.22
        cx, cy, rot = 420.0, lerp(180.0, ground_y, u * u), lerp(-35, 14, u)
    elif dt < 0.44:
        u = (dt - 0.22) / 0.22
        cx, cy, rot = lerp(420.0, 520.0, u), ground_y - math.sin(u * math.pi) * 210.0, lerp(14, 140, u)
    elif dt < 0.60:
        u = (dt - 0.44) / 0.16
        cx, cy, rot = lerp(520.0, 585.0, u), ground_y - math.sin(u * math.pi) * 72.0, lerp(140, 200, u)
    else:
        u = ease_out(K(dt, 0.60, 0.28))
        cx, cy, rot = lerp(585.0, 622.0, u), ground_y, lerp(200, 218, u)
    c.drawOval(skia.Rect(cx - 46, ground_y + 10, cx + 46, ground_y + 34), fp((0, 0, 0), 75, blur=6))
    c.save()
    c.translate(cx, cy)
    c.rotate(rot)
    rect(c, -46, -16, 42, 16, "#FAF8F2", LW * 0.9, r=4, v=auto_ink("#FAF8F2"))
    poly(c, [(42, -16), (54, -4), (44, 8), (42, 16)], "#E6E2D6", LW * 0.7, v=auto_ink("#FAF8F2"))
    c.restore()
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=160.0, lean=360.0, count=2, alpha=0.11, dust_count=16)


def sh06_pov_pan(c, t, sh):
    """00:10-00:13: Full 14-student seating pan with staggered deterministic blinks & ceiling holes on top."""
    dt = t - sh["s0"]
    pan_x = lerp(0.0, -(2000.0 - W), ease(K(dt, 0.0, sh["dur"])))
    c.save()
    c.translate(pan_x, 0.0)
    if has_painted_bg("bg_back_pano"):
        draw_bg_layer(c, "bg_back_pano", _draw_bg_back_pano, dof_sigma=0.0, dark_emerald=False, w=2000, h=H, pad=0)
        for hx_, hy_, hr in ((640, 175, 58), (1380, 165, 52)):
            _draw_scorch_crater(c, hx_, hy_, hr)
    else:
        c.drawImage(cached("bg_back_pano", _draw_bg_back_pano, w=2000, h=H, pad_x=0, pad_y=0), 0, 0, skia.SamplingOptions())
    draw_ceiling_smoke(c, 640, 175, t, 1.1)
    draw_ceiling_smoke(c, 1380, 165, t + 1.4, 1.0)
    row_y = {3: 1295.0, 2: 1425.0, 1: 1580.0, 0: 1765.0}
    row_s = {3: 0.44, 2: 0.54, 1: 0.65, 0: 0.78}
    col_x = {3: 370.0, 2: 790.0, 1: 1210.0, 0: 1630.0}
    fillers = {"frieren", "shanks", "gilgamesh", "anos"}
    for r in (3, 2, 1, 0):
        for s_item in SEATS:
            if s_item["row"] != r:
                continue
            cid = s_item["cid"]
            bl = char_blink(t, cid)
            ey = "deadpan" if cid == "saitama" else ("closed" if bl else "dot")
            m = "flat" if cid in ("saitama", "jinwoo", "meruem", "sasuke") or cid in fillers else "smile"
            yaw_s = clamp((col_x[s_item["col"]] + pan_x - W * 0.5) / 1400.0, -0.10, 0.10)
            draw_seated_student(
                c, cid, col_x[s_item["col"]], row_y[r], row_s[r],
                notebook=(cid in ("rimuru", "aizen", "saitama")),
                face=yaw_s, yaw=yaw_s, eyes=ey, mouth=m, mouth_shape="X",
                arms=("desk_rest", "desk_rest"), light=1,
            )
    c.restore()
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=940.0, lean=-460.0, count=3, alpha=0.12, dust_count=32)


def sh07_goku_cu(c, t, sh):
    """Internal thought (clip2): mouth strictly locked to 'X' + subtle anime dread lines."""
    dt = t - sh["s0"]
    _draw_blurred_cu(c, "bg_aisle_south", _draw_bg_aisle_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "dio", 275.0, 1310.0, 0.60, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "vegeta", 335.0, 1425.0, 0.88, face=0.0, eyes="glare", mouth="scowl", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "jinwoo", 885.0, 1425.0, 0.88, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "rimuru", 1045.0, 1625.0, 1.32, face=0.0, eyes="dot", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()
    c.restore()
    tense = ease(K(dt, 0.20, 0.36))
    yaw_v = -0.10 - 0.06 * tense
    if tense > 0.25:
        draw_dread_lines(c, 210.0, 560.0, 890.0, 1140.0, intensity=0.45 * tense, seed=71, count=14)

    def _sub(cc):
        draw_seated_student(
            cc, "goku", 555.0, 1665.0, 1.82,
            face=-0.12, yaw=yaw_v, pitch=-0.04 * tense,
            eyes="squint" if tense > 0.30 else ("closed" if char_blink(t, "goku") else "dot"),
            mouth="flat", mouth_shape="X", mouth_mood="deadpan",
            brow=-0.35 * tense, brow_tilt=0.88 * tense,
            arms=("desk_rest", "desk_rest"),
            sweat=(dt * 0.48) if dt > 0.32 else -1.0,
            dread=0.35 * tense, light=1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-440.0, count=2, alpha=0.11, dust_count=20)
    _draw_fg_plane(c, _draw_fg_shoulder_right, sigma=12.0)


def sh08_sasuke_cu(c, t, sh):
    _draw_blurred_cu(c, "bg_window_south", _draw_bg_window_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "gilgamesh", 775.0, 1310.0, 0.62, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=-1)
    draw_seated_student(c, "anos", 285.0, 1310.0, 0.62, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "aizen", 755.0, 1425.0, 0.88, notebook=True, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=-1)
    draw_seated_student(c, "sukuna", 245.0, 1425.0, 0.88, face=0.0, eyes="glare", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "meruem", -25.0, 1625.0, 1.32, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()
    c.restore()
    f = clip_frac("clip3", t)
    spin_deg = 360.0 * ease_out(K(f, 0.14, 0.32)) if f >= 0.14 else 0.0
    irritated = f >= 0.52
    yaw_v, pitch_v, lag = speech_head_motion("clip3", t, base_yaw=-0.26, base_pitch=0.0, still=True)
    m_shape = talk_mouth_shape("clip3", t, stoic=True)

    def _sub(cc):
        draw_seated_student(
            cc, "sasuke", 525.0, 1665.0, 1.82,
            face=-0.26, yaw=yaw_v, pitch=pitch_v, spring_lag=lag,
            eyes="sharingan",
            mouth="frown" if irritated else "flat",
            mouth_shape=m_shape, mouth_mood="deadpan",
            brow=-0.26 if irritated else -0.15, brow_tilt=0.92 if irritated else 0.65,
            arms=("desk_rest", "chin"), sharingan_spin=spin_deg, eye_glow=None,
            light=1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.14, dust_count=22)
    _draw_fg_plane(c, _draw_fg_shoulder_left, sigma=12.0)


def sh09_rimuru_cu(c, t, sh):
    dt = t - sh["s0"]
    _draw_blurred_cu(c, "bg_center_south", _draw_bg_center_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "shanks", 335.0, 1310.0, 0.62, face=0.0, eyes="dot", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "jinwoo", 295.0, 1425.0, 0.88, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "meruem", 815.0, 1425.0, 0.88, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "goku", 20.0, 1620.0, 1.32, face=0.0, eyes="dot", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "saitama", 1055.0, 1620.0, 1.32, face=0.0, eyes="deadpan", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()
    c.restore()
    yaw_v, pitch_v, lag = speech_head_motion("clip4", t, base_yaw=0.08, base_pitch=0.0, yaw_amp=0.05, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip4", t, stoic=True)

    def _sub(cc):
        draw_seated_student(
            cc, "rimuru", 525.0, 1660.0, 1.80, notebook=True,
            face=0.08, yaw=yaw_v, pitch=pitch_v, spring_lag=lag,
            eyes="wide", mouth="flat", mouth_shape=m_shape, mouth_mood="deadpan",
            brow=0.65, brow_tilt=-0.48, arms=("desk_rest", "desk_rest"),
            pupil=math.sin(dt * 4.2) * 0.78, sweat=dt * 0.55, tilt=1.5,
            light=1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.12, dust_count=20)
    _draw_fg_plane(c, _draw_fg_both_shoulders, sigma=13.0)


def sh10_saitama_silence(c, t, sh):
    _draw_blurred_cu(c, "bg_center_south", _draw_bg_center_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "sukuna", 355.0, 1310.0, 0.62, face=0.0, eyes="glare", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "meruem", 305.0, 1425.0, 0.88, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "sasuke", 845.0, 1425.0, 0.88, face=0.0, eyes="sharingan", mouth="flat", arms=("desk_rest", "desk_rest"), light=-1)
    c.restore()
    c.restore()

    def _sub(cc):
        draw_seated_student(
            cc, "saitama", W * 0.50, 1660.0, 1.84, notebook=True,
            face=0.0, yaw=0.0, pitch=0.0, eyes="deadpan",
            mouth="flat", mouth_shape="X", mouth_mood="deadpan",
            brow=0.0, arms=("desk_rest", "desk_rest"), light=1,
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.11, dust_count=18)


# ---------------------------------------------------------------------------
# ACT 2: HUMBLING THE GODS (Shots 11 - 18)
# ---------------------------------------------------------------------------
def sh11_briefcase_thud(c, t, sh):
    dt = t - sh["s0"]
    thud_t = 1.18
    _draw_cached_bg(c, "bg_front_open", _draw_bg_front_open)

    def _pose_at(tc):
        wk_ = K(tc, 0.0, 0.98)
        rx_ = lerp(965.0, 415.0, ease_out_cubic(wk_))
        walking_ = wk_ < 0.98
        landed_ = tc >= thud_t
        windup_ = 0.94 <= tc < thud_t
        ph_ = tc * 15.5
        if walking_:
            yv_ = lerp(-0.72, -0.24, ease(wk_))
            pv_ = 0.0
            ar_ = ("hold_briefcase", "hold_coffee")
            pr_ = ("briefcase", "coffee")
        elif windup_:
            wu_ = K(tc, 0.94, 0.24)
            yv_ = lerp(-0.24, 0.14, wu_)
            pv_ = -0.06 * wu_
            ar_ = (("hold_briefcase", "salt_windup", wu_), "hold_coffee")
            pr_ = ("briefcase", "coffee")
        else:
            su_ = K(tc, thud_t, 0.22)
            yv_ = 0.16
            pv_ = lerp(0.08, 0.0, ease_out(su_))
            ar_ = (("salt_windup", "desk_slam", K(tc, thud_t, 0.09)), "hip")
            pr_ = (None, None)
        sq_ = 0.065 * damped_spring(tc - thud_t, decay=7.5, freq=42.0) if landed_ else 0.0
        bob_ = 6.5 * abs(math.sin(ph_)) if walking_ else 0.0
        return rx_, walking_, landed_, windup_, ph_, yv_, pv_, ar_, pr_, sq_, bob_

    rx, walking, landed, windup, ph, yaw_v, pitch_v, arms_r, props_r, slam_sq, bob_v = _pose_at(dt)
    draw_floor_shadow(c, rx, 1495.0, s=1.02)
    lag = spring_follow(t, freq=14.0, lag_frames=3.0, amp=0.55 if walking else (0.75 if landed else 0.3))
    p_lead = eyes_lead_pupil(dt, 0.94, 1.0, lead_sec=0.14, settle_sec=0.20)

    def _left_hand_at(tc):
        rx_, _, _, _, _, yv_, _, ar_, _, sq_, bob_ = _pose_at(tc)
        return get_hand_world_pos(rx_, 1495.0, 1.22, -1, ar_[0], face=yv_, bob=bob_, squash=sq_)

    def _sub(cc):
        if not landed:
            for si in range(4):
                su = ((dt * 2.2) + si * 0.25) % 1.0
                cc.drawCircle(
                    rx - 95.0 + su * 85.0,
                    1130.0 - su * 58.0 + math.sin(dt * 8.0 + si) * 8.0,
                    7.0 + 13.0 * su,
                    fp("#FFFDF6", int(145 * (1.0 - su)), blur=5.5),
                )
        if 1.15 <= dt <= 1.28:
            draw_hand_smear_arc(cc, dt, _left_hand_at, color="#FFF6DC", accent_col=GOLD, curve_sign=-1.0, alpha=0.35)
        draw_char(
            cc, rx, 1495.0, 1.22, CAST["reigen"],
            face=yaw_v, yaw=yaw_v, pitch=pitch_v, spring_lag=lag,
            eyes="closed" if char_blink(t, "reigen") else ("glare" if windup else "half"),
            pupil=p_lead,
            mouth="smirk" if landed else "flat",
            mouth_shape="X",
            mouth_mood="smug" if landed else "deadpan",
            brow=0.35 if landed else 0.0,
            arms=arms_r, props=props_r,
            tilt=-3.0 * math.sin(ph * 0.5) if walking else (4.0 if windup else -1.5),
            bob=bob_v,
            squash=slam_sq,
            legs=walk_legs(ph, stride=46.0, lift=18.0) if walking else None,
            light=1, rim="#FFF4D6",
        )
        draw_podium(
            cc, 415.0, 1530.0, s=0.88,
            briefcase=landed, coffee=landed,
            chalk_bounce=K(dt, thud_t, 0.52) if landed else 0.0,
            steam_t=t if landed else None,
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0, rim_shift=4.0, rim_alpha=0.55)

    if landed and dt <= thud_t + 0.48:
        iu = ease_out((dt - thud_t) / 0.48)
        cx_p, cy_p = 450.0, 1255.0
        c.drawOval(
            skia.Rect(cx_p - 220 * iu, cy_p - 55 * iu, cx_p + 220 * iu, cy_p + 55 * iu),
            ink(10.0 * (1.0 - iu) + 2.0, GOLD, int(230 * (1.0 - iu))),
        )
        for ang_d in (-155, -125, -55, -25):
            a_r = math.radians(ang_d)
            c.drawCircle(
                cx_p + math.cos(a_r) * 145 * iu,
                cy_p + math.sin(a_r) * 75 * iu,
                22.0 * (1.0 - iu * 0.6),
                fp("#F5EAD2", int(185 * (1.0 - iu)), blur=5.0),
            )

    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=840.0, lean=-420.0, count=2, alpha=0.13, dust_count=22)
    track_glance = lerp(0.55, -0.35, ease(K(dt, 0.06, 0.96)))
    jolt_bob = max(0.0, damped_spring(dt - thud_t, decay=6.5, freq=40.0)) * 24.0 if landed else 0.0

    def _fg(fc):
        draw_rear_seated_student(fc, "saitama", 185.0, 1860.0, 1.04, glance_side=track_glance, bob=jolt_bob * 0.6)
        draw_rear_seated_student(fc, "rimuru", 895.0, 1860.0, 1.04, glance_side=track_glance, bob=jolt_bob * 1.15)

    _draw_fg_plane(c, _fg, sigma=6.5)


def sh12_reigen_intro(c, t, sh):
    """00:28-00:35: Clean ceiling crater cutaway + smooth 30fps Reigen with eyes-lead-head micro-acting."""
    dt = t - sh["s0"]
    f = clip_frac("clip5", t)
    if 0.16 <= f <= 0.27:
        c.drawRect(skia.Rect(-100, -100, W + 100, H + 100), sp(linear(0, 0, 0, H, [hx("#EDE6D2"), hx("#D6CDB8")])))
        for gx in range(0, W + 180, 180):
            line(c, gx, -100, gx, H + 100, 3.5, "#C8C0AC")
        for gy in range(0, H + 180, 180):
            line(c, -100, gy, W + 100, gy, 3.5, "#C8C0AC")
        _draw_scorch_crater(c, 540, 860, 225)
        line(c, 420, 730, 490, 930, 8.0, "#6E7482")
        line(c, 650, 710, 610, 960, 7.0, "#6E7482")
        draw_ceiling_smoke(c, 540, 850, t * 1.4, 2.0)
        return

    _draw_cached_bg(c, "bg_front", _draw_bg_front, dof_sigma=5.5)

    def _arms_at(tc):
        fc = clip_frac("clip5", sh["s0"] + tc)
        if fc < 0.16:
            return ("clap", "clap"), -0.15, 0.85, 0.10
        elif fc < 0.49:
            pu = K(fc, 0.26, 0.05)
            return ("hip", ("clap", "point_up", pu)), -0.10, 0.85, 0.12
        elif fc < 0.86:
            return ("hip", ("point_up", "gesture", K(fc, 0.49, 0.05))), 0.85, -0.20, -0.10
        else:
            su = K(fc, 0.86, 0.04)
            return (("hip", "desk_slam", su), ("gesture", "desk_slam", su)), 0.45, 0.85, 0.04

    annoyed = (f < 0.49) or (f >= 0.88)
    mood_m = "scolding" if annoyed else "smug"
    arms, brow, bt, b_yaw = _arms_at(dt)
    yaw_v, pitch_v, lag = speech_head_motion("clip5", t, base_yaw=b_yaw, base_pitch=0.0, yaw_amp=0.05, pitch_amp=0.04)
    m_shape = talk_mouth_shape("clip5", t)
    sq_clap = 0.05 * math.sin(K(f, 0.04, 0.10) * math.pi) if f < 0.16 else 0.0
    sq_slam = 0.065 * math.sin(K(f, 0.88, 0.09) * math.pi) if f >= 0.88 else 0.0
    bob_v = 1.5 if is_speaking("clip5", t) else 0.0
    p_lead = eyes_lead_pupil(f, 0.49, -1.0, lead_sec=0.05, settle_sec=0.08) + eyes_lead_pupil(f, 0.86, 1.0, lead_sec=0.04, settle_sec=0.07)

    def _sub(cc):
        draw_char(
            cc, W * 0.50, 1580.0, 1.56, CAST["reigen"],
            face=b_yaw, yaw=yaw_v, pitch=pitch_v, spring_lag=lag,
            eyes="closed" if char_blink(t, "reigen") else ("glare" if annoyed else "half"),
            pupil=p_lead,
            mouth="frown" if annoyed else "smirk",
            mouth_shape=m_shape, mouth_mood=mood_m, brow=brow, brow_tilt=bt, arms=arms,
            tilt=-2.5 if 0.49 <= f <= 0.82 else 0.0,
            bob=bob_v,
            squash=sq_clap + sq_slam,
            sparkle=(f - 0.63) * 6.0 if 0.63 <= f <= 0.80 else 0.0,
            light=-1, rim="#FFF4D6",
        )
        draw_podium(cc, W * 0.50, 1745.0, s=1.45, briefcase=True, coffee=True, steam_t=t)

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0, rim_shift=4.0, rim_alpha=0.55)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=120.0, lean=420.0, count=3, alpha=0.14, dust_count=26)


def sh13_reigen_jinwoo(c, t, sh):
    """00:36-00:40: Jin-Woo's glowing dark-purple shadow sludge cleanly visible ABOVE the subtitle bar."""
    dt = t - sh["s0"]
    _draw_cached_bg(c, "bg_center_south", _draw_bg_center_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 3.2)
    draw_seated_student(c, "dio", 220.0, 1285.0, 0.52, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "anos", 860.0, 1285.0, 0.52, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()
    draw_seated_student(c, "shanks", 565.0, 1370.0, 0.70, face=0.0, eyes="dot", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "sukuna", 935.0, 1370.0, 0.70, face=0.0, eyes="glare", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "vegeta", 335.0, 1475.0, 0.92, face=0.0, eyes="glare", mouth="scowl", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "meruem", 1020.0, 1475.0, 0.94, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()

    sx, sy = 670.0, 1472.0
    draw_jinwoo_shadow(c, sx, sy - 22.0, dt, spread=1.08, scale=0.98, tall_wisps=True)
    yaw_v, pitch_v, lag = speech_head_motion("clip6", t, base_yaw=0.68, base_pitch=0.04, yaw_amp=0.04, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip6", t)

    def _sub(cc):
        draw_seated_student(
            cc, "jinwoo", sx, sy, 1.00, face=-0.22, yaw=-0.22, eyes="half",
            mouth="flat", mouth_shape="X", arms=("desk_rest", "desk_rest"), light=1,
        )
        for ox, h_w, ph in ((-130, 88, 0.4), (-32, 76, 1.9), (98, 92, 3.2)):
            wx, wy = sx + ox, sy - 4.0
            sway = math.sin(dt * 3.8 + ph) * 16.0
            wisp = skia.Path()
            wisp.moveTo(wx - 22, wy)
            wisp.cubicTo(wx - 26 + sway * 0.4, wy - h_w * 0.55, wx + sway, wy - h_w, wx + 5 + sway, wy - h_w * 1.12)
            wisp.cubicTo(wx + 20 + sway * 0.6, wy - h_w * 0.55, wx + 18, wy - 10, wx + 22, wy)
            wisp.close()
            cc.drawPath(wisp, fp("#150B26", 215))
            cc.drawPath(wisp, ink(3.5, "#8E4BFF", 210))
        for ex, ey in ((sx - 102, sy - 34), (sx + 92, sy - 26)):
            for dx_e, tilt_e in ((-11, 2.5), (11, -2.5)):
                cc.drawCircle(ex + dx_e, ey, 10.0, fp(CYAN, 130, blur=5.0, blend=skia.BlendMode.kPlus))
                cc.drawPath(path_poly([(ex + dx_e - 7, ey - tilt_e), (ex + dx_e + 7, ey + tilt_e), (ex + dx_e, ey + 4.0)]), fp("#D8F8FF"))

        draw_char(
            cc, 155.0, 1775.0, 1.84, CAST["reigen"],
            face=0.68, yaw=yaw_v, pitch=pitch_v, spring_lag=lag,
            eyes="glare", mouth="frown", mouth_shape=m_shape, mouth_mood="scolding",
            brow=-0.1, brow_tilt=0.72, arms=("pocket", "point_down"),
            props=(None, "chalk"), light=1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.12, dust_count=20)
    _plane_shift(c, 1.35)
    blur_begin(c, 5.5)
    draw_seated_student(c, "saitama", 1055.0, 1845.0, 1.22, face=0.0, eyes="deadpan", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()
    c.restore()


def sh14_jinwoo_shock(c, t, sh):
    """00:41: Jin-Woo floor cutaway -> optional `jinwoo_aura` 0.90s style-break insert -> shocked THOUGHT CU."""
    dt = t - sh["s0"]
    if dt < 0.48:
        c.drawRect(skia.Rect(-100, -100, W + 100, H + 100), sp(linear(0, 0, 0, H, [hx("#CFA674"), hx("#8E653A")])))
        for fy in range(360, H, 145):
            line(c, -100, fy, W + 100, fy, 4.0, "#7D5834", 160)
        c.drawOval(skia.Rect(110, 810, 970, 1180), fp((32, 20, 10), 115, blur=26.0))
        rect(c, 60, -40, W - 60, 320, sp(linear(0, -40, 0, 320, [hx("#B48350"), hx("#7C532C")])), LW * 1.2, v=auto_ink("#8E6238"))
        for lx in (165, 915):
            rect(c, lx - 22, 315, lx + 22, 1085, sp(linear(lx - 22, 0, lx + 22, 0, [hx("#646B7C"), hx("#3C4250")])), LW)
            c.drawOval(skia.Rect(lx - 42, 1068, lx + 42, 1104), fp((20, 12, 6), 120, blur=8.0))
        for lx in (300, 780):
            rect(c, lx - 18, 220, lx + 18, 965, sp(linear(lx - 18, 0, lx + 18, 0, [hx("#545B6C"), hx("#323744")])), LW * 0.9)
            c.drawOval(skia.Rect(lx - 34, 952, lx + 34, 982), fp((20, 12, 6), 115, blur=7.0))

        for sx, bx in ((-1, 410.0), (1, 670.0)):
            c.drawOval(skia.Rect(bx - 76, 900, bx + 76, 980), fp((15, 10, 8), 140, blur=10.0))
            pant_p = path_poly([(bx - 58, 240), (bx + 58, 240), (bx + 46, 875), (bx - 46, 875)])
            shape(c, pant_p, "#25293A", LW * 1.15, v=auto_ink("#25293A"))
            sh_p = path_poly([(bx + sx * 8, 244), (bx + sx * 54, 244), (bx + sx * 42, 870), (bx + sx * 6, 870)])
            c.drawPath(sh_p, fp("#151824", 185))
            shoe_p = skia.Path()
            shoe_p.moveTo(bx - 46, 855)
            shoe_p.lineTo(bx + 46, 855)
            shoe_p.quadTo(bx + 62, 925, bx + 48, 965)
            shoe_p.quadTo(bx, 985, bx - 48, 965)
            shoe_p.quadTo(bx - 62, 925, bx - 46, 855)
            shoe_p.close()
            shape(c, shoe_p, "#181822", LW * 1.1, v=auto_ink("#181822"))
            line(c, bx - 22, 905, bx + 18, 905, 6.0, "#4B5066", 150)

        yank = ease_out(K(dt, 0.08, 0.34))
        draw_jinwoo_shadow(c, W / 2.0, lerp(1280.0, 910.0, yank), dt * 4.5, spread=lerp(1.65, 0.25, yank), scale=1.18)

        if yank > 0.05:
            for ox_t, phase_t, w_t in ((-310, 0.0, 48), (-150, 1.3, 56), (0, 2.4, 62), (155, 3.7, 54), (305, 5.0, 46)):
                sx0 = W / 2.0 + ox_t * (1.0 - yank * 0.65)
                sy0 = lerp(1640.0, 995.0, yank)
                tx = W / 2.0 + ox_t * 0.28
                ty = 910.0
                curl = math.sin(dt * 14.0 + phase_t) * 65.0 * (1.0 - yank * 0.4)
                tp = skia.Path()
                tp.moveTo(sx0 - w_t * 0.55 * (1.0 - yank * 0.4), sy0)
                tp.cubicTo(sx0 + curl, lerp(sy0, ty, 0.35), tx - curl * 0.6, lerp(sy0, ty, 0.72), tx, ty)
                tp.cubicTo(tx + w_t * 0.35 - curl * 0.4, lerp(sy0, ty, 0.72), sx0 + w_t * 0.65 + curl, lerp(sy0, ty, 0.35), sx0 + w_t * 0.55 * (1.0 - yank * 0.4), sy0)
                tp.close()
                c.drawPath(tp, fp("#4D1CA0", int(155 * (1.0 - yank * 0.35)), blur=10.0))
                c.drawPath(tp, fp("#140B26", int(225 * (1.0 - yank * 0.25))))
                c.drawPath(tp, ink(3.8, "#8A4FFF", int(210 * (1.0 - yank * 0.3))))
        return

    # Optional 0.90s anime style-break insert hook (cleanly no-ops if assets/inserts/jinwoo_aura.* is absent)
    if render_style_break(c, "jinwoo_aura", dt - 0.48, 0.90):
        return

    _draw_blurred_cu(c, "bg_center_south", _draw_bg_center_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "dio", 105.0, 1310.0, 0.62, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "anos", 780.0, 1310.0, 0.62, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "shanks", 345.0, 1425.0, 0.88, face=0.0, eyes="dot", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "sukuna", 925.0, 1425.0, 0.88, face=0.0, eyes="glare", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()
    c.restore()
    draw_dread_lines(c, 190.0, 520.0, 890.0, 1220.0, intensity=0.68, seed=141, count=18)

    def _sub(cc):
        draw_seated_student(
            cc, "jinwoo", W * 0.50, 1665.0, 1.88,
            face=0.0, yaw=0.0, pitch=0.0, eyes="shock",
            mouth="flat", mouth_shape="X", mouth_mood="deadpan",
            brow=0.95, brow_tilt=-0.42, arms=("desk_rest", "desk_rest"),
            eye_glow=None, dread=0.80, sweat=max(0.0, dt - 0.48) * 0.42,
            light=1, rim="#7A6AFF",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.11, dust_count=18)
    _draw_fg_plane(c, _draw_fg_both_shoulders, sigma=13.0)


def sh15_reigen_sukuna(c, t, sh):
    _draw_cached_bg(c, "bg_center_south", _draw_bg_center_south)
    f = clip_frac("clip8", t)
    _plane_shift(c, 0.75)
    draw_seated_student(c, "anos", 545.0, 1340.0, 0.70, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "gilgamesh", 930.0, 1340.0, 0.70, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=-1)
    draw_seated_student(c, "shanks", 325.0, 1490.0, 0.94, face=0.0, eyes="dot", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "aizen", 1020.0, 1490.0, 0.96, notebook=True, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=-1)
    c.restore()
    yaw_v, pitch_v, lag = speech_head_motion("clip8", t, base_yaw=0.68, base_pitch=0.0, yaw_amp=0.04, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip8", t)

    def _sub(cc):
        draw_seated_student(
            cc, "sukuna", 675.0, 1500.0, 1.04, sukuna_feet_up=True,
            face=-0.24, yaw=-0.24, pitch=0.0, eyes="glare",
            mouth="smirk", mouth_shape="X", brow=0.1, brow_tilt=0.65,
            arms=("hip", "hip"), tilt=-6.0, light=1,
        )
        draw_char(
            cc, 155.0, 1775.0, 1.84, CAST["reigen"],
            face=0.68, yaw=yaw_v, pitch=pitch_v, spring_lag=lag,
            eyes="glare", mouth="frown", mouth_shape=m_shape, mouth_mood="scolding",
            brow=0.25, brow_tilt=0.72,
            arms=("pocket", "point_short" if f < 0.34 else "gesture"),
            props=(None, "chalk" if f < 0.34 else None),
            light=1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.12, dust_count=20)
    _plane_shift(c, 1.35)
    blur_begin(c, 5.5)
    draw_seated_student(c, "sasuke", 1045.0, 1845.0, 1.22, face=0.0, eyes="sharingan", mouth="flat", arms=("desk_rest", "desk_rest"), light=-1)
    c.restore()
    c.restore()


def sh16_sukuna_rage(c, t, sh):
    """00:51-00:56: Clean Sukuna rage + side-view feet-off-desk cutaway + crisp SHARPIE?! stamp."""
    dt = t - sh["s0"]
    f = clip_frac("clip9", t)
    if 0.36 <= f <= 0.56:
        u = ease(clamp((f - 0.36) / 0.16, 0.0, 1.0))
        _draw_cached_bg(c, "bg_side_win", _draw_bg_side_win, dof_sigma=3.5)
        _plane_shift(c, 0.75)
        blur_begin(c, 3.8)
        draw_side_empty_set(c, 105.0, 1410.0, 0.82, facing=1.0)
        draw_side_seated_student(c, "aizen", 515.0, 1410.0, 0.82, facing=1.0, notebook=True, eyes="half", mouth="smirk")
        draw_side_empty_set(c, 75.0, 1540.0, 1.00, facing=1.0)
        c.restore()
        c.restore()
        chair_x, desk_x, fl_y = 440.0, 775.0, 1600.0
        draw_floor_shadow(c, chair_x + 150.0, fl_y, s=1.26, rx=200.0)
        draw_side_chair(c, chair_x, fl_y, s=1.26, facing=1.0)
        k1, a1 = (lerp(135.0, 95.0, u), lerp(-198.0, -138.0, u)), (lerp(245.0, 108.0, u), lerp(-205.0, -10.0, u))
        k2, a2 = (lerp(112.0, 78.0, u), lerp(-188.0, -134.0, u)), (lerp(218.0, 86.0, u), lerp(-202.0, -10.0, u))
        ft = lerp(-24.0, 0.0, u)
        sukuna_legs = [((4.0, -142.0), k2, a2, ft, "side_r"), ((12.0, -140.0), k1, a1, ft, "side_r")]
        slam_sq = 0.06 * math.sin(K(u, 0.65, 0.35) * math.pi) if u >= 0.65 else 0.0
        arm_r_side = ("hip", "desk_slam", K(u, 0.45, 0.35)) if u >= 0.45 else "hip"

        def _sub_side(cc):
            if u < 0.45:
                draw_side_desk(cc, desk_x, fl_y, s=1.26)
                draw_char(
                    cc, chair_x + 24.0, fl_y, 1.26, CAST["sukuna"],
                    face=0.68, yaw=0.68, eyes="glare",
                    mouth="scowl", mouth_shape="X", mouth_mood="angry",
                    brow=-0.35, brow_tilt=1.0, arms=("hip", arm_r_side),
                    tilt=lerp(-8.0, 2.0, u), squash=slam_sq,
                    vein=dt + 0.5, vein_side=1, legs=sukuna_legs, light=-1,
                )
            else:
                draw_char(
                    cc, chair_x + 24.0, fl_y, 1.26, CAST["sukuna"],
                    face=0.68, yaw=0.68, eyes="glare",
                    mouth="scowl", mouth_shape="X", mouth_mood="angry",
                    brow=-0.35, brow_tilt=1.0, arms=("hip", arm_r_side),
                    tilt=lerp(-8.0, 2.0, u), squash=slam_sq,
                    vein=dt + 0.5, vein_side=1, legs=sukuna_legs, light=-1,
                )
                draw_side_desk(cc, desk_x, fl_y, s=1.26)

        composite_character_layer(c, _sub_side, mood="daylight", light_dir=-1.0)
        draw_volumetric_god_rays(c, t, mood="daylight", x_origin=240.0, lean=180.0, count=2, alpha=0.12, dust_count=18)
        if u > 0.85:
            for dx_d in (-38, 42):
                c.drawCircle(chair_x + 150 + dx_d, fl_y - 10, 18, fp("#E6DDC6", 180, blur=4))
        return

    _draw_blurred_cu(c, "bg_center_south", _draw_bg_center_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "anos", 340.0, 1415.0, 0.86, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "gilgamesh", 825.0, 1415.0, 0.86, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=-1)
    draw_seated_student(c, "shanks", 25.0, 1615.0, 1.28, face=0.0, eyes="dot", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "aizen", 1045.0, 1615.0, 1.28, notebook=True, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=-1)
    c.restore()
    c.restore()
    feet_still_up = f < 0.36
    yaw_v, pitch_v, lag = speech_head_motion("clip9", t, base_yaw=0.05, base_pitch=0.0, yaw_amp=0.04, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip9", t)
    slam_sq = 0.06 * math.sin(K(f, 0.56, 0.12) * math.pi) if f >= 0.56 else 0.0

    def _sub_cu(cc):
        draw_seated_student(
            cc, "sukuna", W * 0.50, 1665.0, 1.88, sukuna_feet_up=feet_still_up,
            face=0.05, yaw=yaw_v, pitch=pitch_v, spring_lag=lag, squash=slam_sq,
            eyes="glare", mouth="scowl", mouth_shape=m_shape, mouth_mood="angry",
            brow=-0.35, brow_tilt=1.0,
            arms=("hip", "hip") if feet_still_up else ("desk_slam", "desk_slam"),
            vein=dt + 0.5, vein_side=1, dread=0.35, light=1,
        )

    composite_character_layer(c, _sub_cu, mood="daylight", light_dir=-1.0, rim_shift=4.0, rim_alpha=0.55)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.13, dust_count=22)
    _draw_fg_plane(c, _draw_fg_both_shoulders, sigma=13.0)


def sh17_reigen_aizen(c, t, sh):
    _draw_cached_bg(c, "bg_window_south", _draw_bg_window_south, dof_sigma=3.0)
    f = clip_frac("clip10", t)
    jab = K(f, 0.24, 0.16)
    _plane_shift(c, 0.75)
    blur_begin(c, 3.5)
    draw_seated_student(c, "anos", 455.0, 1345.0, 0.74, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "gilgamesh", 815.0, 1345.0, 0.74, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=-1)
    draw_seated_student(c, "sukuna", 295.0, 1505.0, 1.06, face=0.0, eyes="glare", mouth="scowl", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()
    c.restore()
    smirking = f < 0.72
    arm_r = ("gesture", "point_short", jab) if f >= 0.20 else "gesture"
    yaw_r, pitch_r, lag_r = speech_head_motion("clip10", t, base_yaw=0.72, base_pitch=0.0, yaw_amp=0.04, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip10", t)

    def _sub(cc):
        draw_seated_student(
            cc, "aizen", 680.0, 1530.0, 1.24, notebook=True,
            face=-0.24, yaw=-0.24, pitch=0.0,
            eyes=("closed" if char_blink(t, "aizen") else "half") if smirking else "wide",
            mouth="smirk" if smirking else "flat", mouth_shape="X",
            brow=0.25 if smirking else 0.65, arms=("desk_rest", "glasses"),
            light=-1, rim="#FFF4D6",
        )
        draw_char(
            cc, 160.0, 1775.0, 1.84, CAST["reigen"],
            face=0.72, yaw=yaw_r, pitch=pitch_r, spring_lag=lag_r,
            eyes="half", mouth="frown", mouth_shape=m_shape, mouth_mood="scolding",
            brow=0.3, brow_tilt=0.50, arms=("pocket", arm_r),
            props=(None, "chalk"), light=1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.14, dust_count=24)


def sh18_aizen_shock(c, t, sh):
    """01:02: Pen snap cutaway + Row 4 ONLY BG + Aizen THOUGHT (clip11: mouth='X') + dread lines."""
    dt = t - sh["s0"]
    if dt < 0.48:
        c.drawRect(skia.Rect(-100, -100, W + 100, H + 100), fp("#D8B07C"))
        rect(c, 90, 420, 990, 1540, "#FAF8F0", LW * 1.2, r=10, v=auto_ink("#FAF8F0"))
        for ly in range(520, 1480, 72):
            line(c, 145, ly, 935, ly, 3.0, "#B7CBE6")
        snapped = dt >= 0.15
        snap_u = ease_out(K(dt, 0.15, 0.16)) if snapped else 0.0
        trem = math.sin(dt * 110.0) * 5.0 if not snapped else 0.0
        skin_ink = auto_ink(CAST["aizen"]["skin"])
        c.save()
        c.translate(540 - 42 * snap_u + trem, 960 + 20 * snap_u)
        c.rotate(-16 * snap_u)
        rect(c, -265, -20, 0, 20, "#242632", LW, r=6, v=auto_ink("#242632"))
        poly(c, [(-540, 260), (-205, 22), (-125, 118), (-420, 420)], "#EDEBE4", LW * 1.15, v=auto_ink("#EDEBE4"))
        poly(c, [(-215, 30), (-150, -12), (-95, 76), (-165, 116)], "#1B1C22", LW, v=auto_ink("#1B1C22"))
        oval(c, -195, -52, -55, 72, CAST["aizen"]["skin"], LW * 1.05, v=skin_ink)
        for fx_ in (-165, -125, -88):
            rect(c, fx_ - 18, -56, fx_ + 18, 22, CAST["aizen"]["skin"], LW * 0.85, r=14, v=skin_ink)
        oval(c, -86, -24, -18, 34, CAST["aizen"]["skin"], LW * 0.9, v=skin_ink)
        c.restore()
        c.save()
        c.translate(540 + 42 * snap_u - trem, 960 - 20 * snap_u)
        c.rotate(18 * snap_u)
        rect(c, 0, -20, 265, 20, "#242632", LW, r=6, v=auto_ink("#242632"))
        rect(c, 232, -12, 294, 12, GOLD, LW * 0.7, r=3, v=auto_ink(GOLD))
        poly(c, [(540, 260), (205, 22), (125, 118), (420, 420)], "#EDEBE4", LW * 1.15, v=auto_ink("#EDEBE4"))
        poly(c, [(215, 30), (150, -12), (95, 76), (165, 116)], "#1B1C22", LW, v=auto_ink("#1B1C22"))
        oval(c, 55, -52, 195, 72, CAST["aizen"]["skin"], LW * 1.05, v=skin_ink)
        for fx_ in (88, 125, 165):
            rect(c, fx_ - 18, -56, fx_ + 18, 22, CAST["aizen"]["skin"], LW * 0.85, r=14, v=skin_ink)
        oval(c, 18, -24, 86, 34, CAST["aizen"]["skin"], LW * 0.9, v=skin_ink)
        c.restore()
        if snapped:
            for ix, iy, ir in ((495, 860, 12), (582, 885, 9), (535, 1065, 11), (610, 1020, 7)):
                c.drawCircle(lerp(540, ix, snap_u), lerp(960, iy, snap_u), ir, fp("#1C2236", 220))
            if dt <= 0.36:
                for ang in range(0, 360, 45):
                    a = math.radians(ang)
                    line(c, 540 + math.cos(a) * 28, 960 + math.sin(a) * 28, 540 + math.cos(a) * 105, 960 + math.sin(a) * 105, 7.5, YELLOW)
        return

    _draw_blurred_cu(c, "bg_window_south", _draw_bg_window_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "gilgamesh", 775.0, 1415.0, 0.86, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=-1)
    draw_seated_student(c, "anos", 245.0, 1415.0, 0.86, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()
    c.restore()
    draw_dread_lines(c, 200.0, 520.0, 880.0, 1200.0, intensity=0.72, seed=181, count=18)

    def _sub(cc):
        draw_seated_student(
            cc, "aizen", 535.0, 1665.0, 1.86, notebook=True,
            face=0.04, yaw=0.04, pitch=0.0, eyes="wide",
            mouth="flat", mouth_shape="X", mouth_mood="deadpan",
            brow=0.95, brow_tilt=-0.55, arms=("desk_rest", "desk_rest"),
            dread=0.88, sweat=max(0.0, dt - 0.48) * 0.40,
            light=-1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.14, dust_count=20)
    _draw_fg_plane(c, _draw_fg_shoulder_left, sigma=12.0)


# ---------------------------------------------------------------------------
# ACT 3: MERUEM'S TEST & SALT SPLASH (Shots 19 - 26)
# ---------------------------------------------------------------------------
def sh19_meruem_aura(c, t, sh):
    dt = t - sh["s0"]
    f = clamp(dt / max(sh["dur"], 0.1), 0.0, 1.0)
    drain = ease(K(f, 0.03, 0.15))
    tilt_deg = -11.5 * ease(K(f, 0.14, 0.28))
    rattle = math.sin(dt * 56.0) * (4.5 + 8.5 * ease(K(f, 0.45, 0.35))) * drain
    c.save()
    c.translate(W / 2.0 + rattle * 0.5, H / 2.0)
    c.rotate(tilt_deg)
    c.translate(-W / 2.0, -H / 2.0)
    _draw_cached_bg(c, "bg_meruem_aura", _draw_bg_center_south, pad=300, dof_sigma=5.5, dark_emerald=(drain > 0.25))
    _plane_shift(c, 0.75)
    blur_begin(c, 5.5)
    draw_seated_student(c, "sukuna", 355.0, 1360.0, 0.72, face=0.0, eyes="glare", mouth="grit", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "aizen", 795.0, 1360.0, 0.72, face=0.0, eyes="wide", mouth="flat", arms=("desk_rest", "desk_rest"), light=-1)
    c.restore()
    blur_begin(c, 3.8)
    draw_seated_student(c, "jinwoo", 55.0, 1565.0, 1.02, face=0.35, yaw=0.35, eyes="shock", mouth="grit", brow=0.4, brow_tilt=0.8, arms=("desk_slam", "desk_slam"), rim=EMERALD if drain > 0.2 else None, light=1)
    draw_seated_student(c, "sasuke", 1025.0, 1565.0, 1.02, face=-0.35, yaw=-0.35, eyes="sharingan", mouth="grit", brow=0.3, brow_tilt=0.85, arms=("shield_eyes", "desk_slam"), rim=EMERALD if drain > 0.2 else None, light=-1)
    c.restore()
    c.restore()
    if f >= 0.18:
        cu = ease_out(K(f, 0.18, 0.22))
        for pts in (
            [(540, 1580), (lerp(540, 290, cu), lerp(1580, 1685, cu)), (lerp(540, 140, cu), lerp(1580, 1795, cu))],
            [(540, 1580), (lerp(540, 790, cu), lerp(1580, 1690, cu)), (lerp(540, 960, cu), lerp(1580, 1805, cu))],
            [(540, 1580), (lerp(540, 480, cu), lerp(1580, 1825, cu))],
        ):
            c.drawPath(path_poly(pts, close=False), ink(6.5, "#092618"))
    if drain > 0.04:
        flame_pow = drain * (1.0 + 0.70 * ease(K(f, 0.42, 0.40)))
        col_g = linear(W / 2.0, 1680.0, W / 2.0, 180.0, [col(EMERALD, 185 * drain), col("#0CF2A8", 125 * drain), col(EMERALD, 0)])
        c.drawRect(skia.Rect(W / 2.0 - 290 * flame_pow, 140, W / 2.0 + 290 * flame_pow, 1700), sp(col_g, blend=skia.BlendMode.kPlus, blur=26.0))
        for sx, h_f, ph, wd in ((-220, 560, 0.0, 56), (-125, 760, 1.1, 64), (0, 880, 2.2, 74), (125, 740, 3.4, 64), (220, 540, 4.5, 56)):
            fl_w = math.sin(dt * 11.0 + ph) * 38.0
            top_y = 1560.0 - h_f * flame_pow
            fl = skia.Path()
            fl.moveTo(W * 0.50 + sx - wd, 1600)
            fl.cubicTo(W * 0.50 + sx - wd * 1.2 + fl_w, 1260, W * 0.50 + sx + fl_w, top_y + 120, W * 0.50 + sx + fl_w * 1.2, top_y)
            fl.cubicTo(W * 0.50 + sx + wd * 1.1, 1260, W * 0.50 + sx + wd, 1420, W * 0.50 + sx + wd, 1600)
            fl.close()
            c.drawPath(fl, fp("#072216", 195 * drain))
            c.drawPath(fl, ink(8.0, EMERALD, 235 * drain))
            c.drawPath(fl, fp(EMERALD, 120 * drain, blur=14.0, blend=skia.BlendMode.kPlus))
        speed_lines(c, W * 0.50, 950.0, seed=190 + int(dt * 14), count=72 if f >= 0.45 else 42, line_col=EMERALD, bg=None, inner_r=310)
    for trig in (0.05, 0.54, 0.80):
        if trig <= f <= trig + 0.18:
            su = ease_out((f - trig) / 0.18)
            rad = lerp(70.0, 980.0, su)
            c.drawCircle(W * 0.50, 950.0, rad, ink(22.0 * (1.0 - su) + 3.0, EMERALD, 240 * (1.0 - su)))
            c.drawCircle(W * 0.50, 950.0, rad * 0.82, ink(8.0 * (1.0 - su) + 1.5, "#FFFFFF", 180 * (1.0 - su)))

    yaw_m, pitch_m, lag_m = speech_head_motion("clip12", t, base_yaw=0.0, base_pitch=0.0, still=True)
    m_shape = talk_mouth_shape("clip12", t, stoic=True)

    def _sub_meruem(cc):
        draw_seated_student(
            cc, "meruem", W * 0.50, 1605.0, 1.54, cracked=(f >= 0.20),
            face=0.0, yaw=yaw_m, pitch=pitch_m, spring_lag=lag_m,
            eyes="glare", mouth="scowl", mouth_shape=m_shape, mouth_mood="angry",
            brow=-0.38, brow_tilt=0.98, arms=("desk_rest", "desk_rest"),
            eye_glow=EMERALD if f >= 0.06 else None, dread=0.60 * drain,
            light=1, rim=EMERALD if drain > 0.15 else None,
        )

    composite_character_layer(c, _sub_meruem, mood="emerald" if drain > 0.15 else "daylight", light_dir=-1.0, rim_shift=4.5, rim_alpha=0.70)

    if f >= 0.22:
        outer_x_lanes = (95.0, 155.0, 215.0, 250.0, 830.0, 875.0, 930.0, 985.0)
        for i, lane_x in enumerate(outer_x_lanes):
            lu = ((dt * 0.72) + i * 0.14) % 1.0
            sway_x = math.sin(dt * 3.5 + i) * 18.0
            px = clamp(lane_x + sway_x, 60.0, 262.0) if lane_x < 280.0 else clamp(lane_x + sway_x, 818.0, 1020.0)
            py = lerp(1720.0, 140.0, lu)
            rx_d = dt * (180 + i * 24) + i * 35
            ry_d = dt * (145 + i * 19) + i * 60
            rz_d = -30 + i * 24 + dt * (55 if i % 2 == 0 else -45)
            if i % 2 == 0:
                def _draw_p(pc):
                    rect(pc, -40, -28, 40, 28, "#E8F6EE", 3.5, r=3, v=auto_ink("#E8F6EE"))
                    line(pc, -26, -10, 26, -10, 2.0, "#7FA892")
                    line(pc, -26, 6, 16, 6, 2.0, "#7FA892")

                draw_3d_tumbled_card(c, px, py, 80.0, 56.0, rx_d, ry_d, rz_d, _draw_p)
            else:
                c.save()
                c.translate(px, py)
                c.rotate(rz_d)
                poly(c, [(-22, -14), (8, -22), (24, 4), (4, 20), (-20, 12)], "#3C4642", 4.0, EMERALD)
                c.restore()

    if f >= 0.36 and int(dt * 15) % 4 != 0:
        sb = int(dt * 16)
        draw_lightning_bolt(c, 160, 520, 330, 880, seed=sb, color=EMERALD, width=6.5, branch=True)
        draw_lightning_bolt(c, 920, 480, 750, 890, seed=sb + 11, color=EMERALD, width=6.5, branch=True)
        if f >= 0.58:
            draw_lightning_bolt(c, 120, 1240, 340, 990, seed=sb + 23, color="#6EFFC2", width=5.5, branch=True)
            draw_lightning_bolt(c, 960, 1280, 740, 1020, seed=sb + 37, color="#6EFFC2", width=5.5, branch=True)
    if drain > 0.02:
        night(c, [("pool", W * 0.50, 940.0, 480.0, 0.54)], "#0B2E20" if f >= 0.55 else "#144230")
        draw_volumetric_god_rays(c, t, mood="emerald", x_origin=860.0, lean=-440.0, count=3, alpha=0.14, dust_count=28)
        draw_embers(c, t, color=EMERALD, count=64 if f >= 0.45 else 34, seed=19, speed=360.0 if f >= 0.45 else 240.0)
        draw_embers(c, t * 1.4, color="#A8FFD6", count=28, seed=199, speed=460.0)
        if f >= 0.48:
            draw_wind_streaks(c, t, direction=-1.0, color=EMERALD, count=18, alpha=145)

    def _fg_debris(fc):
        _draw_fg_both_shoulders(fc)
        for idx_d, (dx_f, dy_f, rot_f) in enumerate(((150, 320, -18), (920, 280, 24), (140, 1380, 32), (930, 1420, -28))):
            fc.save()
            fc.translate(dx_f, dy_f - ((dt * 260.0 + idx_d * 190.0) % 420.0))
            fc.rotate(rot_f + dt * 45.0)
            rect(fc, -55, -35, 55, 35, "#0B291C", 0, r=6)
            fc.restore()

    _draw_fg_plane(c, _fg_debris, sigma=12.0)
    c.restore()


def sh20_reigen_squint(c, t, sh):
    _draw_blurred_cu(c, "bg_front", _draw_bg_front, dark_emerald=True)
    draw_radial_camera_wind(c, t, cx=W * 0.50, cy=H * 0.45, color="#5BFFB8", count=28)
    yaw_v, pitch_v, lag = speech_head_motion("clip13", t, base_yaw=0.04, base_pitch=0.0, yaw_amp=0.04, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip13", t)

    def _sub(cc):
        draw_char(
            cc, W * 0.50, 1600.0, 2.05, CAST["reigen"],
            face=0.04, yaw=yaw_v, pitch=pitch_v, spring_lag=lag,
            eyes="squint", mouth="frown", mouth_shape=m_shape, mouth_mood="scolding",
            brow=0.1, brow_tilt=0.45, arms=("hip", "neck_scratch"),
            tilt=2.5 + math.sin(t * 10.0) * 0.8,
            wind=math.sin(t * 24.0) * 0.35, light=-1, rim=EMERALD,
        )

    composite_character_layer(c, _sub, mood="emerald", light_dir=1.0, rim_shift=4.5, rim_alpha=0.65)
    draw_volumetric_god_rays(c, t, mood="emerald", x_origin=160.0, lean=420.0, count=2, alpha=0.13, dust_count=22)
    draw_radial_camera_wind(c, t * 1.35 + 0.5, cx=W * 0.50, cy=H * 0.46, color=EMERALD, count=24)
    draw_embers(c, t, color=EMERALD, count=26, seed=20, speed=250.0)


def sh21_walk_wind(c, t, sh):
    dt = t - sh["s0"]
    u = ease(K(dt, 0.0, sh["dur"]))
    _draw_cached_bg(c, "bg_front", _draw_bg_front)
    for gx in (-280, -110, 110, 280):
        line(c, W / 2.0 + gx * 0.45, 1320, W / 2.0 + gx * 2.1, H + 120, 4.0, EMERALD, 90)
    r_sc = lerp(0.98, 1.56, u)
    r_y = lerp(1445.0, 1715.0, u)
    ph = dt * 8.2
    sway_x = math.sin(ph) * 6.0 * r_sc
    step_bob = abs(math.sin(ph)) * 5.0
    if abs(math.cos(ph)) > 0.90:
        foot_side = -25.0 * r_sc if math.cos(ph) > 0 else 25.0 * r_sc
        c.drawOval(skia.Rect(W / 2.0 + foot_side - 44 * r_sc, r_y - 12, W / 2.0 + foot_side + 44 * r_sc, r_y + 18), ink(4.0, EMERALD, 165))
    draw_floor_shadow(c, W * 0.50 + sway_x, r_y, s=r_sc, rx=105.0)
    swing_u = 0.5 + 0.5 * math.sin(ph)
    lag = spring_follow(t, freq=14.0, lag_frames=3.0, amp=0.55)

    def _sub(cc):
        draw_char(
            cc, W * 0.50 + sway_x, r_y, r_sc, CAST["reigen"],
            face=0.03, yaw=0.03 + math.sin(ph * 0.5) * 0.04, pitch=0.03, spring_lag=lag,
            eyes="closed" if char_blink(t, "reigen") else "half",
            mouth="flat", mouth_shape="X", mouth_mood="deadpan", brow=0.0,
            arms=(("down", "walk_swing", swing_u), "dip_pocket"),
            body_tilt=4.5, tilt=-2.5 + math.sin(ph) * 1.4, bob=step_bob,
            wind=math.sin(t * 22.0) * 0.42,
            legs=low_lift_forward_walk_legs(ph), light=-1, rim=EMERALD,
        )

    composite_character_layer(c, _sub, mood="emerald", light_dir=1.0, rim_shift=4.5, rim_alpha=0.65)
    _plane_shift(c, 1.45)
    draw_rear_seated_student(c, "saitama", 115.0, 1865.0, 1.12, glance_side=0.35 * u)
    draw_rear_seated_student(c, "rimuru", 965.0, 1865.0, 1.12, glance_side=-0.45 * u, wind=0.75)
    c.restore()
    night(c, [("pool", W * 0.50, r_y - 310 * r_sc, 560, 0.82)], "#194C38")
    draw_volumetric_god_rays(c, t, mood="emerald", x_origin=160.0, lean=420.0, count=2, alpha=0.13, dust_count=24)
    draw_radial_camera_wind(c, t * 1.2, cx=W * 0.50, cy=H * 0.42, color=EMERALD, count=34)
    draw_embers(c, t, color=EMERALD, count=42, seed=21, speed=280.0)


def sh22_salt_splash(c, t, sh):
    """01:22-01:23.8: Subtle 4-frame motion arc + crisp flying salt crystals."""
    dt = t - sh["s0"]
    f = clip_frac("clip14", t)
    cue14 = _tl.CLIP_CUES.get("clip14")
    t_throw = (cue14["t0"] + cue14["dur"] * 0.46) if cue14 is not None else (sh["s0"] + sh["dur"] * 0.46)
    dt_throw = t - t_throw

    def _pose_at(tc):
        fc_ = clip_frac("clip14", sh["s0"] + tc)
        ru_ = K(fc_, 0.04, 0.24)
        tu_ = K(fc_, 0.44, 0.20)
        if fc_ < 0.44:
            ar_ = ("down", "coat_reach", ru_)
            co_ = True
            tl_ = lerp(0.0, -9.0, ease(ru_))
            by_ = lerp(0.45, 0.34, ru_)
            sq_ = -0.04 * ru_
        else:
            ar_ = ("coat_reach", "salt_throw", tu_)
            co_ = False
            tl_ = lerp(-9.0, 12.0, ease_out(tu_))
            by_ = lerp(0.34, 0.68, ease_out(tu_))
            sq_ = 0.075 * math.sin(tu_ * math.pi)
        return ar_, co_, tl_, by_, sq_

    arm_r, coat_open, tilt_a, base_y, sq_val = _pose_at(dt)
    _draw_blurred_cu(c, "bg_side_win", _draw_bg_side_win, dark_emerald=True)
    speed_lines(c, 420.0, 1020.0, seed=220 + int(t * 16), count=62, line_col=EMERALD if f < 0.45 else "#FFFFFF", bg=None, inner_r=290)
    m_shape = talk_mouth_shape("clip14", t)
    lag = spring_follow(t, freq=16.5, lag_frames=3.0, amp=0.70)

    def _throw_hand_at(tc):
        ar_, _, _, by_, sq_ = _pose_at(tc)
        return get_hand_world_pos(380.0, 1675.0, 1.82, 1, ar_, face=by_, squash=sq_)

    c.save()
    c.translate(W / 2.0, H / 2.0)
    c.rotate(-6.0 if f < 0.44 else 4.0)
    c.translate(-W / 2.0, -H / 2.0)

    def _sub(cc):
        if 0.0 <= dt_throw < (4.0 / float(FPS)):
            fade_4f = clamp(1.0 - (dt_throw / (4.0 / float(FPS))), 0.0, 1.0)
            draw_hand_smear_arc(
                cc, dt, _throw_hand_at,
                color="#FFFFFF", accent_col=YELLOW,
                threshold_px=45.0, max_width=32.0, curve_sign=-1.0,
                alpha=0.38 * (fade_4f ** 1.35),
            )
        draw_char(
            cc, 380.0, 1675.0, 1.82, CAST["reigen"],
            face=base_y, yaw=base_y, pitch=0.0, spring_lag=lag,
            eyes="glare", mouth="frown", mouth_shape=m_shape, mouth_mood="angry",
            brow=0.85, brow_tilt=0.85, arms=("hip", arm_r),
            tilt=tilt_a, squash=sq_val, coat_open=coat_open,
            wind=-0.65 if f >= 0.44 else 0.0,
            light=1, rim="#FFFFFF" if f >= 0.44 else EMERALD,
        )

    composite_character_layer(c, _sub, mood="emerald", light_dir=-1.0, rim_shift=4.5, rim_alpha=0.65)
    if 0.18 <= f <= 0.45:
        gl_u = math.sin(((f - 0.18) / 0.27) * math.pi)
        gx_, gy_ = 445.0, 1215.0
        add_light(c, gx_, gy_, 120.0 * gl_u, YELLOW, 200 * gl_u)
        st = skia.Path()
        for i in range(8):
            r_ = (82.0 if i % 2 == 0 else 16.0) * gl_u
            a = i * math.pi / 4.0
            px_, py_ = gx_ + r_ * math.cos(a), gy_ + r_ * math.sin(a)
            if i == 0:
                st.moveTo(px_, py_)
            else:
                st.lineTo(px_, py_)
        st.close()
        c.drawPath(st, fp("#FFFFFF", 240))
    if f >= 0.46:
        tu = ease_out(K(f, 0.46, 0.46))
        rng = random.Random(77)
        for _ in range(72):
            end_x, end_y = rng.uniform(720.0, 1200.0), rng.uniform(430.0, 1340.0)
            px, py = lerp(550.0, end_x, tu), lerp(940.0, end_y, tu)
            prev_x, prev_y = lerp(550.0, end_x, max(tu - 0.09, 0.0)), lerp(940.0, end_y, max(tu - 0.09, 0.0))
            r = rng.uniform(3.2, 9.5)
            line(c, prev_x, prev_y, px, py, r * 0.55, "#FFFFFF", 120 * (1.0 - tu * 0.4))
            circ(c, px, py, r, "#FFFFFF", 1.8, v=auto_ink("#FFFFFF"))
    c.restore()


def sh23_salt_impact(c, t, sh):
    """01:23.8-01:25: Optional `salt_splash_shock` 0.90s style-break insert -> clean daylight salt impact."""
    dt = t - sh["s0"]
    hit = dt >= 0.08
    if not hit:
        _draw_blurred_cu(c, "bg_center_south", _draw_bg_center_south, dark_emerald=True)

        def _sub_pre(cc):
            draw_seated_student(
                cc, "meruem", W * 0.50, 1675.0, 2.02, face=0.0, eyes="glare",
                mouth="flat", mouth_shape="X", brow=-0.35, brow_tilt=0.95,
                arms=("desk_rest", "desk_rest"), eye_glow=EMERALD, light=1,
            )

        composite_character_layer(c, _sub_pre, mood="emerald", light_dir=-1.0)
        u_in = dt / 0.08
        for i in range(18):
            ang = i * 0.35
            circ(c, lerp(W * 0.85, W * 0.50 + math.cos(ang) * 35, u_in), lerp(H * 0.25, 835.0 + math.sin(ang) * 35, u_in), 8.0, "#FFFFFF", 2.0, v=auto_ink("#FFFFFF"))
        return

    # Optional 0.90s anime style-break insert hook (cleanly no-ops if assets/inserts/salt_splash_shock.* is absent)
    if render_style_break(c, "salt_splash_shock", dt - 0.08, 0.90):
        return

    _draw_blurred_cu(c, "bg_center_south", _draw_bg_center_south)
    blur_begin(c, 4.5)
    draw_seated_student(c, "shanks", 95.0, 1425.0, 0.86, face=0.0, eyes="wide", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "sukuna", 355.0, 1415.0, 0.86, face=0.0, eyes="wide", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "aizen", 845.0, 1415.0, 0.86, notebook=True, face=0.0, eyes="wide", mouth="flat", arms=("desk_rest", "desk_rest"), light=-1)
    c.restore()
    jx = 14.0 * math.sin(dt * 95.0) if (0.08 <= dt <= 0.22) else 0.0

    def _sub_hit(cc):
        draw_seated_student(
            cc, "meruem", W * 0.50 + jx, 1675.0, 2.02, face=0.0, yaw=0.0, pitch=0.0,
            eyes="cross", mouth="flat", mouth_shape="X", mouth_mood="deadpan",
            brow=0.88, brow_tilt=-0.45, arms=("desk_rest", "desk_rest"),
            salt_nose=True, light=1,
        )

    composite_character_layer(c, _sub_hit, mood="daylight", light_dir=-1.0)
    if dt < 0.42:
        pu = ease_out((dt - 0.08) / 0.34)
        for ang in range(0, 360, 60):
            a = math.radians(ang)
            c.drawCircle(W * 0.50 + math.cos(a) * 58 * pu, 835 + math.sin(a) * 42 * pu, 22 * (1 - pu), fp("#FFFFFF", 200 * (1 - pu), blur=4))
    else:
        circ(c, W * 0.50 + 8.0, lerp(845.0, 1035.0, clamp((dt - 0.42) / 0.85, 0.0, 1.0)), 6.0, "#FFFFFF", 2.5, v=auto_ink("#FFFFFF"))
    if dt <= 0.58:
        su = ease_out((dt - 0.08) / 0.50)
        rng = random.Random(230)
        for _ in range(36):
            ang, dist = rng.uniform(0, math.tau), lerp(90.0, rng.uniform(520.0, 1180.0), su)
            sx, sy = W / 2.0 + math.cos(ang) * dist, H * 0.44 + math.sin(ang) * dist
            sz = rng.uniform(28.0, 74.0) * (1.0 - su * 0.45)
            c.save()
            c.translate(sx, sy)
            c.rotate(rng.uniform(0, 360) + su * 140)
            poly(c, [(0, -sz), (sz * 0.72, sz * 0.2), (-sz * 0.55, sz * 0.65)], fp(EMERALD, 210 * (1.0 - su)), 3.5, "#0B3220")
            c.restore()


def sh24_reigen_scold(c, t, sh):
    _draw_cached_bg(c, "bg_side_win", _draw_bg_side_win, dof_sigma=3.2)
    f = clip_frac("clip15", t)
    dio_beat = f >= 0.62
    _plane_shift(c, 0.75)
    blur_begin(c, 3.6)
    draw_side_seated_student(c, "aizen", 120.0, 1405.0, 0.78, facing=1.0, notebook=True, eyes="half", mouth="flat")
    draw_side_seated_student(c, "sasuke", 525.0, 1405.0, 0.78, facing=1.0, eyes="sharingan", mouth="flat")
    draw_side_seated_student(c, "frieren", 945.0, 1405.0, 0.78, facing=1.0, eyes="dot", mouth="flat")
    draw_side_seated_student(c, "sukuna", 45.0, 1545.0, 0.98, facing=1.0, eyes="glare", mouth="flat")
    c.restore()
    c.restore()
    fl_y, m_x, sc = 1595.0, 315.0, 1.18
    turn_u = K(f, 0.61, 0.10)
    base_yaw = lerp(-0.68, 0.30, back(turn_u, 1.2)) if dio_beat else -0.68
    r_arms = (("gesture", "point_back_high", K(f, 0.62, 0.08)), "hip") if dio_beat else ("point_short" if 0.24 <= f <= 0.56 else "gesture", "hip")
    yaw_r, pitch_r, lag_r = speech_head_motion("clip15", t, base_yaw=base_yaw, base_pitch=0.0, yaw_amp=0.04, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip15", t)
    p_lead = eyes_lead_pupil(f, 0.61, 1.0, lead_sec=0.06, settle_sec=0.10)

    def _sub(cc):
        draw_floor_shadow(cc, m_x + 75.0, fl_y, s=sc, rx=185.0)
        draw_side_chair(cc, m_x - 10.0, fl_y, s=sc, facing=1.0)
        draw_char(
            cc, m_x, fl_y, sc, CAST["meruem"], face=1.0, side_profile=True, seated=True,
            eyes="wide", mouth="flat", mouth_shape="X", brow=0.65,
            arms=("desk_rest", "desk_rest"), salt_nose=True, light=-1,
        )
        draw_side_desk(cc, m_x + 168.0, fl_y, s=sc)
        draw_floor_shadow(cc, 825.0, fl_y, s=1.05, rx=105.0)
        draw_char(
            cc, 825.0, fl_y, 1.26, CAST["reigen"],
            face=base_yaw, yaw=yaw_r, pitch=pitch_r, spring_lag=lag_r,
            eyes="closed" if char_blink(t, "reigen") else "glare",
            pupil=p_lead,
            mouth="frown", mouth_shape=m_shape, mouth_mood="scolding",
            brow=0.15, brow_tilt=0.62 if not dio_beat else 0.20, arms=r_arms,
            tilt=-2.5 if not dio_beat else 2.0, light=-1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=240.0, lean=180.0, count=3, alpha=0.13, dust_count=24)


def sh25_dio_gag(c, t, sh):
    """01:34-01:35: FIXED DIO seating & right-side neighbors matching 00:10-00:13 seating chart 100%!
    - Directly to DIO's right: Shanks (red-haired student, Column 2) on the EXACT same floor plane & row!
    - Next to Shanks at right edge: Sukuna (Column 3) on the same row alignment!
    - Removed misplaced black-haired Anos and duplicate yellow-suited blonde Gilgamesh!
    - DIO's own desk aligned cleanly on the same row floor plane (`y=1580`) with crisp aisle gap (`64px`)
      to Shanks's desk, chair angled naturally behind/beside his desk, left boot planted flat on floor,
      and right boot resting squarely on top of his own desk!"""
    dt = t - sh["s0"]
    _draw_cached_bg(c, "bg_back_corner", _draw_bg_back_corner, dof_sigma=3.0)

    # Row-aligned neighboring students to DIO's right (same floor plane ~1576-1580, natural slight recession)
    blur_begin(c, 2.2)
    draw_seated_student(
        c, "shanks", 760.0, 1576.0, 1.08,
        face=-0.12, yaw=-0.12,
        eyes="closed" if char_blink(t, "shanks") else "dot",
        mouth="flat", mouth_shape="X",
        arms=("desk_rest", "desk_rest"), light=1,
    )
    draw_seated_student(
        c, "sukuna", 1075.0, 1572.0, 1.04,
        face=-0.18, yaw=-0.18,
        eyes="glare",
        mouth="flat", mouth_shape="X",
        arms=("desk_rest", "desk_rest"), light=1,
    )
    c.restore()

    # DIO's desk aligned on the exact same row plane (`desk_y = 1580`, `s = 1.12`)
    # Desk spans x = 257..553 -> crisp 64px classroom aisle gap to Shanks's desk (left edge 617)
    # Desk top Y = 1580 - 190*1.12 = 1367.2
    chair_x, chair_y, sc = 265.0, 1568.0, 1.12
    desk_x, desk_y, dsc = 405.0, 1580.0, 1.12
    bl = (0.38 <= dt <= 0.48) or (0.86 <= dt <= 0.96)

    # Exact anchored geometry in DIO local coords (origin=(265, 1568), scale=1.12):
    # - Chair seat surface: local y = -122.0 (hips anchored solidly at y = -132.0)
    # - Supporting left leg: boot planted flat on wooden floor at local y = 0.0 -> world y = 1568
    # - Kicked-up right leg: desk top is local y = (1367.2 - 1568.0)/1.12 = -179.3;
    #   ankle at (+152, -189) places boot sole flush at local y = -179 -> world (435.2, 1367.5),
    #   dead center on top of DIO's own desk (x = 257..553)!
    dio_legs = [
        ((-14.0, -132.0), (-56.0, -98.0), (-62.0, -10.0), 0.0, "side_l"),
        ((16.0, -132.0), (86.0, -162.0), (152.0, -189.0), -8.0, "side_r"),
    ]

    def _sub(cc):
        draw_floor_shadow(cc, chair_x - 8.0, chair_y, s=sc, rx=130.0)
        draw_floor_shadow(cc, desk_x, desk_y, s=dsc, rx=142.0)
        draw_desk(cc, desk_x, desk_y, s=dsc, notebook=True)
        draw_chair_back(cc, chair_x, chair_y, s=sc)
        # Contact shadow under DIO's right boot resting solidly on top of his desk
        cc.drawOval(skia.Rect(402.0, 1362.0, 470.0, 1376.0), fp((28, 18, 8), 95, blur=4.0))
        draw_char(
            cc, chair_x, chair_y, sc, CAST["dio"],
            face=0.08, yaw=0.08, pitch=0.0,
            eyes="closed" if bl else "wide",
            mouth="flat", mouth_shape="X", mouth_mood="deadpan",
            brow=0.35, brow_tilt=-0.25,
            arms=("dio_drape", "dio_desk"),
            body_tilt=-12.0, tilt=10.0,
            legs=dio_legs, light=1,
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.11, dust_count=18)
    bob_j = math.sin(dt * 7.5) * 7.0
    draw_jojo_menacing(c, 120, 395 + bob_j, s=1.50, rot=-14)
    draw_jojo_menacing(c, 210, 520 - bob_j * 0.8, s=1.15, rot=8)
    draw_jojo_menacing(c, 115, 650 + bob_j * 0.6, s=0.90, rot=-10)
    draw_jojo_menacing(c, 555, 415 - bob_j, s=1.36, rot=12)
    draw_jojo_menacing(c, 630, 545 + bob_j * 0.7, s=1.02, rot=-8)


def sh26_meruem_awe(c, t, sh):
    """01:35-01:40: Meruem THOUGHT (clip16): mouth strictly locked to 'X' + forearm-aligned salt pinch."""
    dt = t - sh["s0"]
    _draw_blurred_cu(c, "bg_center_south", _draw_bg_center_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "sukuna", 315.0, 1420.0, 0.86, face=0.0, eyes="glare", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "aizen", 845.0, 1420.0, 0.86, notebook=True, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=-1)
    c.restore()
    c.restore()
    lift_u = ease(K(dt, 0.20, 0.65))

    def _sub(cc):
        draw_seated_student(
            cc, "meruem", W * 0.44, 1665.0, 1.90,
            face=0.14, yaw=0.14, pitch=0.0, eyes="intense_awe", pupil=0.85,
            mouth="flat", mouth_shape="X", mouth_mood="deadpan",
            brow=0.65, brow_tilt=-0.32,
            arms=("desk_rest", ("desk_rest", "hold_salt", lift_u)),
            props=(None, "salt_grain" if lift_u > 0.40 else None),
            salt_nose=(lift_u <= 0.40), dread=0.35, light=-1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0, rim_shift=4.0, rim_alpha=0.55)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=780.0, lean=-340.0, count=2, alpha=0.15, dust_count=26)
    _draw_fg_plane(c, _draw_fg_both_shoulders, sigma=13.0)


# ---------------------------------------------------------------------------
# ACT 4: THE LESSON & FINAL PUNCHLINE (Shots 27 - 33)
# ---------------------------------------------------------------------------
def sh27_pop_quiz(c, t, sh):
    """01:41-01:46: Active 5-shape smug mouth + eyes-lead-head chalkboard spin & rear student jolt."""
    dt = t - sh["s0"]
    f = clip_frac("clip17", t)
    _draw_cached_bg(c, "bg_front", _draw_bg_front)
    spin_u = K(f, 0.15, 0.22)
    base_yaw = lerp(-0.46, 0.06, back(spin_u, 1.3))
    yaw_r, pitch_r, lag_r = speech_head_motion("clip17", t, base_yaw=base_yaw, base_pitch=0.0, yaw_amp=0.05, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip17", t)
    p_lead = eyes_lead_pupil(f, 0.15, 1.0, lead_sec=0.06, settle_sec=0.12)

    def _sub(cc):
        draw_floor_shadow(cc, W * 0.46, 1495.0, s=1.05, rx=105.0)
        draw_char(
            cc, W * 0.46, 1495.0, 1.28, CAST["reigen"],
            face=base_yaw, yaw=yaw_r, pitch=pitch_r, spring_lag=lag_r,
            eyes="closed" if char_blink(t, "reigen") else "dot",
            pupil=p_lead,
            mouth="smirk", mouth_shape=m_shape, mouth_mood="smug", brow=0.55,
            arms=("present", "present") if f >= 0.34 else ("point_up", "hip"),
            props=(None, "chalk" if f < 0.34 else None),
            bob=1.5 if is_speaking("clip17", t) else 0.0, light=-1,
        )
        draw_podium(cc, 775.0, 1525.0, s=1.06, briefcase=True, coffee=True, steam_t=t)

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=120.0, lean=420.0, count=2, alpha=0.12, dust_count=20)

    bolt_jolt = max(0.0, damped_spring(dt - 0.34, decay=6.5, freq=38.0)) * 24.0 if dt >= 0.34 else 0.0

    def _fg_students(fc):
        draw_rear_seated_student(fc, "saitama", 135.0, 1930.0, 1.06, glance_side=0.18, bob=bolt_jolt)
        draw_rear_seated_student(fc, "rimuru", 535.0, 1955.0, 1.02, glance_side=-0.05, bob=bolt_jolt * 1.15)
        draw_rear_seated_student(fc, "goku", 945.0, 1930.0, 1.06, glance_side=-0.22, bob=bolt_jolt)

    _draw_fg_plane(c, _fg_students, sigma=7.5)


def sh28_vegeta_answer(c, t, sh):
    """01:46-01:50: Clean Vegeta 500x gravity desk slam with camera shake & crisp 500x GRAVITY! stamp."""
    dt = t - sh["s0"]
    f = clip_frac("clip18", t)
    _draw_blurred_cu(c, "bg_aisle_south", _draw_bg_aisle_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "dio", 305.0, 1385.0, 0.80, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "shanks", 905.0, 1425.0, 0.88, face=0.0, eyes="dot", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()
    c.restore()

    slammed = dt >= 0.08
    jolt_y = -20.0 * math.sin(K(dt, 0.08, 0.16) * math.pi) if (0.08 <= dt <= 0.24) else 0.0
    slam_sq = 0.065 * math.sin(K(dt, 0.08, 0.18) * math.pi) if (0.08 <= dt <= 0.26) else 0.0
    yaw_v, pitch_v, lag = speech_head_motion("clip18", t, base_yaw=-0.14, base_pitch=0.0, yaw_amp=0.04, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip18", t)

    def _veg_arm_at(tc):
        if tc < 0.02:
            return "fist_excited"
        if tc < 0.09:
            return ("fist_excited", "desk_slam", K(tc, 0.02, 0.07))
        return "desk_slam"

    arm_pose = _veg_arm_at(dt)

    def _sub(cc):
        draw_seated_student(
            cc, "vegeta", 555.0, 1645.0 + jolt_y, 1.80, cracked=slammed,
            face=-0.14, yaw=yaw_v, pitch=pitch_v, spring_lag=lag, squash=slam_sq,
            eyes="glare", mouth="scowl", mouth_shape=m_shape, mouth_mood="angry",
            brow=-0.35, brow_tilt=1.0, arms=(arm_pose, arm_pose),
            vein=dt if f > 0.45 else 0.0, vein_side=1,
            light=1, rim=GOLD if slammed else None,
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0, rim_shift=4.0, rim_alpha=0.55)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-440.0, count=2, alpha=0.12, dust_count=18)
    if slammed:
        draw_embers(c, t, color=GOLD, count=28, seed=28, speed=230.0)
    _draw_fg_plane(c, _draw_fg_shoulder_right, sigma=12.0)


def sh29_reigen_wrong(c, t, sh):
    _draw_blurred_cu(c, "bg_front", _draw_bg_front)
    f = clip_frac("clip19", t)
    wrong_phase = f < 0.34
    base_y = 0.04 if wrong_phase else -0.08
    yaw_r, pitch_r, lag_r = speech_head_motion("clip19", t, base_yaw=base_y, base_pitch=0.0, yaw_amp=0.04, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip19", t)

    if wrong_phase:
        arms_r = ("cross_x", "cross_x")
    else:
        pu = K(f, 0.34, 0.14)
        arms_r = (("cross_x", "hip", pu), ("cross_x", "point_up", pu))
    sq_v = 0.055 * math.sin(K(f, 0.0, 0.14) * math.pi) if f >= 0.0 else 0.0

    def _sub(cc):
        draw_char(
            cc, W * 0.50, 1595.0, 2.00, CAST["reigen"],
            face=base_y, yaw=yaw_r, pitch=pitch_r, spring_lag=lag_r,
            eyes="glare" if wrong_phase else ("closed" if char_blink(t, "reigen") else "half"),
            mouth="frown" if wrong_phase else "flat",
            mouth_shape=m_shape,
            mouth_mood="angry" if wrong_phase else "deadpan",
            brow=0.1 if wrong_phase else 0.55,
            brow_tilt=0.65 if wrong_phase else -0.1,
            arms=arms_r, squash=sq_v, light=-1, rim="#FFF4D6",
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=120.0, lean=420.0, count=2, alpha=0.12, dust_count=18)


def sh30_goku_taxes(c, t, sh):
    dt = t - sh["s0"]
    _draw_cached_bg(c, "bg_aisle_south", _draw_bg_aisle_south, dof_sigma=4.0)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "dio", 240.0, 1310.0, 0.60, face=0.0, eyes="half", mouth="smirk", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "vegeta", 315.0, 1425.0, 0.88, face=-0.1, eyes="glare", mouth="scowl", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "jinwoo", 885.0, 1425.0, 0.88, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "rimuru", 1045.0, 1615.0, 1.30, face=-0.1, eyes="dot", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    c.restore()
    c.restore()
    stand_u = ease_out(K(dt, 0.02, 0.24))
    floor_y = 1650.0
    yaw_g, pitch_g, lag_g = speech_head_motion("clip20", t, base_yaw=-0.14, base_pitch=0.0, yaw_amp=0.05, pitch_amp=0.03)
    m_shape = talk_mouth_shape("clip20", t)
    leap_sq = -0.065 * math.sin(K(dt, 0.02, 0.22) * math.pi)

    def _sub(cc):
        draw_floor_shadow(cc, 555.0, floor_y, s=1.54)
        draw_chair_back(cc, 555.0 + 125.0 * stand_u, floor_y, 1.48)
        draw_char(
            cc, 555.0, floor_y, 1.54, CAST["goku"],
            face=-0.14, yaw=yaw_g, pitch=pitch_g, spring_lag=lag_g,
            eyes="sparkle", mouth="smile", mouth_shape=m_shape, mouth_mood="excited",
            brow=0.95, arms=("fist_excited", "fist_excited"),
            crouch=1.0 - stand_u, squash=leap_sq, light=1, rim="#FFF4D6",
        )
        draw_desk(cc, 555.0, floor_y, 1.54)

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-440.0, count=2, alpha=0.12, dust_count=18)


def sh31_reigen_irs(c, t, sh):
    """01:59-02:02: Forearm-aligned stressed forehead rub + animated deadpan mouth + comedy dread lines."""
    dt = t - sh["s0"]
    _draw_blurred_cu(c, "bg_front", _draw_bg_front)
    pinch_u = K(dt, 0.12, 0.30)
    m_shape = talk_mouth_shape("clip21", t)
    draw_dread_lines(c, 180.0, 480.0, 900.0, 1140.0, intensity=0.52 * ease(pinch_u), seed=311, count=16)

    def _sub(cc):
        draw_char(
            cc, W * 0.50, 1620.0, 2.15, CAST["reigen"],
            face=0.04, yaw=0.04, pitch=0.04 * ease(pinch_u),
            eyes="stressed_shut" if dt > 0.22 else "half",
            mouth="flat", mouth_shape=m_shape, mouth_mood="deadpan",
            brow=-0.28, brow_tilt=-0.55,
            arms=("down", ("down", "pinch", pinch_u)),
            tilt=-2.5 * ease(pinch_u), dread=0.30, light=-1,
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=120.0, lean=420.0, count=2, alpha=0.11, dust_count=16)


def sh32_saitama_notes(c, t, sh):
    """02:02-02:06: POLISHED Saitama pen-click glove!
    Index, middle, and ring fingers wrap cleanly horizontally around the blue pen barrel BELOW
    the upper barrel collar, while the thumb rises naturally from the upper-right palm to press
    the silver clicker button cleanly from above — ZERO awkward index-finger hook over the top!"""
    dt = t - sh["s0"]
    if dt < 0.52:
        c.drawRect(skia.Rect(-100, -100, W + 100, H + 100), fp("#D8B07C"))
        rect(c, 90, 410, 990, 1560, "#FAF8F0", LW * 1.1, r=10, v=auto_ink("#FAF8F0"))
        for ly in range(510, 1500, 74):
            line(c, 145, ly, 935, ly, 3.0, "#B7CBE6")
        clicked = dt >= 0.22
        if clicked and dt <= 0.34:
            speed_lines(c, 520, 810, seed=32, count=48, line_col=CYAN, bg=None, inner_r=190)

        glove_fill = "#D63232"
        glove_shade = "#A81E22"
        glove_ink = auto_ink(glove_fill)
        lw_o, lw_m, lw_t = 4.2, 2.4, 1.5

        c.save()
        c.translate(520.0, 965.0)
        c.rotate(-22.0)

        btn_y = -152.0 if clicked else -176.0

        # 1) Yellow hero sleeve + red glove cuff entering cleanly from the right
        sleeve_p = path_poly([(175, -108), (680, -76), (680, 124), (175, 118)])
        c.drawPath(sleeve_p, fp("#F0C938"))
        c.save()
        c.clipPath(sleeve_p, doAntiAlias=True)
        c.drawRect(skia.Rect(170, 34, 685, 130), fp("#C49B1C"))
        c.restore()
        c.drawPath(sleeve_p, ink(lw_o, auto_ink("#F0C938")))

        cuff_p = skia.Path()
        cuff_p.addRRect(skia.RRect.MakeRectXY(skia.Rect(122, -114, 198, 124), 18, 18))
        c.drawPath(cuff_p, fp(glove_fill))
        c.save()
        c.clipPath(cuff_p, doAntiAlias=True)
        c.drawRect(skia.Rect(120, 42, 200, 128), fp(glove_shade))
        c.restore()
        c.drawPath(cuff_p, ink(lw_o, glove_ink))

        # 2) Back of palm sitting cleanly behind the pen barrel
        palm_p = skia.Path()
        palm_p.addOval(skia.Rect(2, -96, 158, 114))
        c.drawPath(palm_p, fp(glove_fill))
        c.save()
        c.clipPath(palm_p, doAntiAlias=True)
        c.drawRect(skia.Rect(0, 38, 162, 118), fp(glove_shade))
        c.restore()
        c.drawPath(palm_p, ink(lw_o, glove_ink))

        # 3) Blue click pen (drawn OVER back palm, UNDER wrapped fingers & pressing thumb!)
        rect(c, -15, btn_y, 15, -120, "#E0E4EE", lw_m * 1.1, r=6, v=auto_ink("#E0E4EE"))
        pen_rc = skia.Rect(-23, -122, 23, 224)
        pen_rr = skia.RRect.MakeRectXY(pen_rc, 10, 10)
        c.drawRRect(pen_rr, fp("#2E58A6"))
        c.drawRect(skia.Rect(5, -120, 22, 222), fp("#1F3E7A"))
        c.drawRRect(pen_rr, ink(lw_o * 0.95, auto_ink("#2E58A6")))
        # Silver pocket clip clearly visible along upper-left barrel between thumb & wrapped index finger!
        rect(c, -28, -114, -17, -64, "#D8DCE8", lw_m * 0.85, r=4, v=auto_ink("#D8DCE8"))
        # Metallic cone tip
        poly(c, [(-23, 224), (23, 224), (0, 304)], "#E6E8F0", lw_m * 1.2, v=auto_ink("#E6E8F0"))

        if clicked:
            circ(c, 0, 312, 6.5, INK, 0)
            add_light(c, 0, btn_y, 58, CYAN, 200)
            for ang in range(0, 360, 45):
                a = math.radians(ang)
                line(c, math.cos(a) * 16, btn_y + math.sin(a) * 16, math.cos(a) * 56, btn_y + math.sin(a) * 56, 4.8, "#FFFFFF")

        # 4) Three cleanly wrapped fingers (index, middle, ring) gripping horizontally around the blue barrel
        #    Positioned cleanly BELOW the upper barrel & clip (y = -38, +14, +66) — ZERO hooking over the top!
        for idx_f, (fy, f_len) in enumerate(((-38, 48), (14, 52), (66, 46))):
            fp_ = skia.Path()
            fp_.addRRect(skia.RRect.MakeRectXY(skia.Rect(-46, fy - 22, f_len, fy + 22), 21, 21))
            c.drawPath(fp_, fp(glove_shade if idx_f == 2 else glove_fill))
            c.save()
            c.clipPath(fp_, doAntiAlias=True)
            c.drawRect(skia.Rect(-48, fy + 6, f_len + 4, fy + 24), fp(glove_shade))
            # Subtle warm highlight along upper knuckle ridge
            c.drawRect(skia.Rect(-34, fy - 20, 14, fy - 13), fp("#F05858", 140))
            c.restore()
            c.drawPath(fp_, ink(lw_o * 0.92, glove_ink))
            line(c, -20, fy - 12, -20, fy + 10, lw_t, glove_ink, 165)

        # 5) Clean thumb rising diagonally from the upper-right palm so the rounded thumb pad
        #    presses straight down on the silver clicker button at (0, btn_y)!
        thumb = skia.Path()
        thumb.moveTo(86, -68)
        thumb.cubicTo(86, -124, 54, btn_y - 16, 12, btn_y - 18)
        thumb.cubicTo(-18, btn_y - 18, -22, btn_y + 12, 4, btn_y + 20)
        thumb.cubicTo(30, btn_y + 24, 46, -98, 52, -58)
        thumb.close()
        c.drawPath(thumb, fp(glove_fill))
        c.save()
        c.clipPath(thumb, doAntiAlias=True)
        c.drawRect(skia.Rect(-24, btn_y + 4, 92, -52), fp(glove_shade, 175))
        c.restore()
        c.drawPath(thumb, ink(lw_o, glove_ink))
        # Subtle knuckle crease line on the thumb joint
        line(c, 34, btn_y + 2, 54, btn_y + 18, lw_t * 1.1, glove_ink)

        c.restore()
        return

    _draw_blurred_cu(c, "bg_center_south", _draw_bg_center_south)
    _plane_shift(c, 0.75)
    blur_begin(c, 4.5)
    draw_seated_student(c, "sukuna", 355.0, 1310.0, 0.62, face=0.0, eyes="glare", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "meruem", 305.0, 1425.0, 0.88, face=0.0, eyes="half", mouth="flat", arms=("desk_rest", "desk_rest"), light=1)
    draw_seated_student(c, "sasuke", 845.0, 1425.0, 0.88, face=0.0, eyes="sharingan", mouth="flat", arms=("desk_rest", "desk_rest"), light=-1)
    c.restore()
    c.restore()
    f = clip_frac("clip22", t)
    look_down = ease(K(f, 0.58, 0.25))
    write_u = K(f, 0.58, 0.24)
    m_shape = talk_mouth_shape("clip22", t)

    def _sub(cc):
        draw_seated_student(
            cc, "saitama", W * 0.50, 1660.0, 1.84, notebook=True,
            face=0.04, yaw=0.04, pitch=look_down * 0.08, eyes="deadpan",
            mouth="flat", mouth_shape=m_shape, mouth_mood="deadpan",
            brow=0.0, arms=("desk_rest", ("gesture", "write_notes", write_u)),
            props=(None, "pen"), pupil_y=look_down * 1.2, tilt=look_down * 5.0,
            light=1,
        )

    composite_character_layer(c, _sub, mood="daylight", light_dir=-1.0)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=920.0, lean=-460.0, count=2, alpha=0.11, dust_count=18)
    _draw_fg_plane(c, _draw_fg_both_shoulders, sigma=13.0)


def sh33_reigen_finale(c, t, sh):
    """02:07-02:14: Active 5-shape smug mouth + cleanly unobstructed '$50 CASH ONLY' business cards."""
    f = clip_frac("clip23", t)
    smash_t = sh["s1"] - 0.48
    if t >= smash_t:
        c.drawRect(skia.Rect(-100, -100, W + 100, H + 100), fp((0, 0, 0)))
        return

    _draw_cached_bg(c, "bg_front", _draw_bg_front, dof_sigma=5.5)
    m_shape = "X" if (f >= 0.88 and not is_speaking("clip23", t)) else talk_mouth_shape("clip23", t)
    cards_out = f >= 0.72
    punch_in = f >= 0.88
    if punch_in:
        c.save()
        c.translate(W / 2.0, H * 0.46)
        c.scale(1.14, 1.14)
        c.translate(-W / 2.0, -H * 0.46)
    arms = ("clap", "clap") if f < 0.22 else (("hip", "card_fan") if cards_out else ("hip", "gesture"))
    base_y = 0.08 if cards_out else -0.05
    yaw_r, pitch_r, lag_r = speech_head_motion("clip23", t, base_yaw=base_y, base_pitch=0.0, yaw_amp=0.04, pitch_amp=0.03)
    sq_clap = 0.05 * math.sin(K(f, 0.02, 0.12) * math.pi) if f < 0.22 else 0.0

    def _sub(cc):
        draw_char(
            cc, W * 0.50, 1610.0, 1.88, CAST["reigen"],
            face=base_y, yaw=yaw_r, pitch=pitch_r, spring_lag=lag_r, squash=sq_clap,
            eyes="half" if f >= 0.50 else ("closed" if char_blink(t, "reigen") else "dot"),
            mouth="smirk", mouth_shape=m_shape, mouth_mood="smug",
            brow=0.85 if f >= 0.50 else 0.45, arms=arms, props=(None, None),
            tilt=-2.5 if cards_out else 0.0,
            sparkle=(f - 0.86) * 8.0 if f >= 0.86 else 0.0,
            light=-1, rim="#FFF4D6",
        )
        draw_podium(cc, W * 0.50, 1790.0, s=1.55, briefcase=True, coffee=True, steam_t=t)

    composite_character_layer(c, _sub, mood="daylight", light_dir=1.0, rim_shift=4.0, rim_alpha=0.55)
    draw_volumetric_god_rays(c, t, mood="daylight", x_origin=120.0, lean=420.0, count=3, alpha=0.14, dust_count=26)
    if punch_in:
        c.restore()
    if cards_out:
        cu = back(K(f, 0.72, 0.14), 1.4)
        wiggle = math.sin(t * 16.0) * 4.0 if f >= 0.86 else 0.0
        cy = lerp(2180.0, 1515.0, cu)
        suit_ink = auto_ink(CAST["reigen"]["suit"])
        skin_ink = auto_ink(CAST["reigen"]["skin"])
        card_ink = auto_ink("#FBF9F0")

        c.save()
        c.translate(W * 0.52, cy)
        c.rotate(wiggle)
        poly(c, [(65, 212), (220, 146), (360, 455), (145, 515)], CAST["reigen"]["suit"], LW * 0.9, v=suit_ink)
        poly(c, [(28, 176), (175, 122), (208, 176), (62, 230)], "#F6F3EA", LW * 0.8, v=auto_ink("#F6F3EA"))
        oval(c, -64, 72, 134, 224, CAST["reigen"]["skin"], LW * 0.85, v=skin_ink)
        c.restore()

        for ang, dx_c, ry_card in ((-22, -112, -24), (-11, -56, -12), (0, 0, 0), (11, 56, 12), (22, 112, 24)):
            cx_card = W * 0.52 + dx_c
            cy_card = cy + abs(ang) * 1.8
            rx_card = -12.0 * cu + math.cos(t * 12.0 + ang) * 2.5
            rz_card = ang + wiggle

            def _draw_bcard(bc):
                rect(bc, -155, -96, 155, 96, "#FBF9F0", LW * 0.78, r=10, v=card_ink)
                rect(bc, -155, -96, 155, -56, "#2A3E74", LW * 0.62, r=6, v=auto_ink("#2A3E74"))
                label(bc, "SPIRITS & SUCH", 0, -67, 27, CREAM, font=MARKER, align="center", skew=0.0)
                label(bc, "CONSULTING", 0, -12, 30, INK, font=KALAM, align="center", skew=0.0)
                label(bc, "$50  CASH ONLY", 0, 34, 33, RED, font=MARKER, align="center", skew=0.0)

            draw_3d_tumbled_card(c, cx_card, cy_card, 310.0, 192.0, rx_card, ry_card, rz_card, _draw_bcard, focal=620.0)

        c.save()
        c.translate(W * 0.52, cy)
        c.rotate(wiggle)
        thumb_p = skia.Path()
        thumb_p.moveTo(-40, 152)
        thumb_p.quadTo(-18, 86, 44, 78)
        thumb_p.quadTo(88, 82, 82, 128)
        thumb_p.quadTo(44, 166, -30, 180)
        thumb_p.close()
        shape(c, thumb_p, CAST["reigen"]["skin"], LW * 0.82, v=skin_ink)
        line(c, 16, 104, 46, 110, LW * 0.40, CAST["reigen"]["skin_d"])
        oval(c, 50, 134, 114, 192, CAST["reigen"]["skin"], LW * 0.75, v=skin_ink)
        c.restore()


# ---------------------------------------------------------------------------
# Shot dispatch table, Clean Post-Overlays & Multi-Plane Anime Camera Physics
# ---------------------------------------------------------------------------
SHOT_FUNCS = [
    sh01_corridor_energy, sh02_reigen_hallway, sh03_door_slide, sh04_wind_gust,
    sh05_chalk_drop, sh06_pov_pan, sh07_goku_cu, sh08_sasuke_cu,
    sh09_rimuru_cu, sh10_saitama_silence, sh11_briefcase_thud, sh12_reigen_intro,
    sh13_reigen_jinwoo, sh14_jinwoo_shock, sh15_reigen_sukuna, sh16_sukuna_rage,
    sh17_reigen_aizen, sh18_aizen_shock, sh19_meruem_aura, sh20_reigen_squint,
    sh21_walk_wind, sh22_salt_splash, sh23_salt_impact, sh24_reigen_scold,
    sh25_dio_gag, sh26_meruem_awe, sh27_pop_quiz, sh28_vegeta_answer,
    sh29_reigen_wrong, sh30_goku_taxes, sh31_reigen_irs, sh32_saitama_notes,
    sh33_reigen_finale,
]

STATIC_HOLD_SHOTS = {10, 23, 25}
TENSE_CU_SHOTS = {7, 8, 9, 14, 16, 18, 20, 26, 31, 32}


def _get_impact_flash_info(sh, t, dt, local_frame):
    """Harsh full-screen B&W/inverted impact flashes disabled — returns None for clean animation."""
    return None


def _draw_shot_overlay(c, t, sh):
    """Draw crisp comic callouts & stamps AFTER optical post + paper grain so typography stays sharp & bright."""
    num = sh["num"]
    dt = max(t - sh["s0"], 0.0)

    if num == 11:
        thud_t = 1.18
        if thud_t <= dt <= thud_t + 0.48:
            pop_callout(c, "*THUD!*", 435.0, 1085.0, dt - thud_t, size=76, color=YELLOW, rot=-6, stroke=13)
    elif num == 12:
        f = clip_frac("clip5", t)
        if 0.63 <= f <= 0.82:
            pop_callout(c, "GREATEST PSYCHIC!", W / 2.0, 560.0, (f - 0.63) * 4.5, size=82, color=GOLD, rot=-3)
    elif num == 16:
        f = clip_frac("clip9", t)
        if 0.02 <= f <= 0.34:
            stamp_hit(c, "SHARPIE?!", W / 2.0, 360.0, (f - 0.02) * 3.8, rot=-6, size=108, color=RED)
    elif num == 18:
        if 0.15 <= dt <= 0.36:
            pop_callout(c, "SNAP!", 540.0, 370.0, dt - 0.15, size=110, color=RED, rot=-6)
    elif num == 22:
        f = clip_frac("clip14", t)
        if 0.18 <= f < 0.45:
            pop_callout(c, "SPECIAL MOVE:", W / 2.0, 360.0, (f - 0.10) * 2.5, size=86, color=CREAM, rot=-4)
        elif f >= 0.45:
            pop_callout(c, "SALT SPLASH!", W / 2.0, 365.0, max((f - 0.45) * 2.8, 0.22), size=106, color=YELLOW, rot=-4, stroke=16)
    elif num == 24:
        f = clip_frac("clip15", t)
        if 0.25 <= f <= 0.58:
            pop_callout(c, "NO HATS INDOORS!", W / 2.0, 355.0, (f - 0.25) * 3.5, size=86, color=YELLOW, rot=-4)
    elif num == 27:
        f = clip_frac("clip17", t)
        if 0.35 <= f <= 0.62:
            pop_callout(c, "POP QUIZ!", W / 2.0, 565.0, (f - 0.35) * 3.5, size=98, color=LIME, rot=-4)
    elif num == 28:
        f = clip_frac("clip18", t)
        if 0.36 <= f <= 0.78:
            pop_callout(c, "500x GRAVITY!", W / 2.0, 355.0, (f - 0.36) * 3.0, size=94, color=GOLD, rot=4)
    elif num == 29:
        f = clip_frac("clip19", t)
        if 0.0 <= f <= 0.36:
            stamp_hit(c, "WRONG!", W / 2.0, 550.0, f * 3.2, rot=-7, size=114, color=RED)
        elif f >= 0.60:
            pop_callout(c, "DO YOUR TAXES!", W / 2.0, 550.0, (f - 0.60) * 3.2, size=82, color=LIME, rot=4)
    elif num == 32:
        if 0.21 <= dt <= 0.44:
            pop_callout(c, "CLICK!", 540.0, 365.0, dt - 0.21, size=104, color=CYAN, rot=5)
    elif num == 33:
        f = clip_frac("clip23", t)
        if f >= 0.52 and t < sh["s1"] - 0.48:
            pop_callout(c, "$50 CASH ONLY!", W / 2.0, 555.0, (f - 0.52) * 3.0, size=86, color=LIME, rot=-3)


def _camera_params(sh, u, dt):
    num = sh["num"]
    if num in STATIC_HOLD_SHOTS:
        return 1.0, 0.0, 0.0

    bx = math.sin(dt * 2.1 + num) * 1.6 if num in TENSE_CU_SHOTS else 0.0
    by = math.cos(dt * 1.7 + num) * 1.8 if num in TENSE_CU_SHOTS else 0.0

    if num == 1:
        shx = shy = 0.0
        for ti in (0.45, 1.45, 2.25):
            if dt >= ti:
                sp_ = damped_spring(dt - ti, decay=8.0, freq=45.0)
                shx += 16.0 * sp_
                shy += 11.0 * sp_ * 0.8
        return lerp(1.00, 1.09, ease_out_cubic(u)), shx, shy
    if num == 4:
        return 1.0 + 0.05 * (1.0 - ease_out_cubic(K(dt, 0.0, 0.28))), bx, by
    if num == 9:
        return lerp(1.02, 1.06, ease_out_cubic(u)), math.sin(dt * 8.0) * 5.0 + bx, math.cos(dt * 6.5) * 3.5 + by
    if num == 11:
        pan_ox = lerp(-72.0, 14.0, ease_out_cubic(K(dt, 0.0, 1.05)))
        sp_ = damped_spring(dt - 1.18, decay=7.5, freq=45.0) if dt >= 1.18 else 0.0
        return lerp(1.00, 1.08, ease_out_cubic(u)), pan_ox + sp_ * 14.0, sp_ * 18.0
    if num == 12:
        sp_ = damped_spring(dt - 6.8, decay=8.0, freq=45.0) if dt >= 6.8 else 0.0
        return lerp(1.00, 1.06, ease_out_cubic(u)), sp_ * 9.0, sp_ * 12.0
    if num == 14:
        if dt < 0.48:
            return 1.0, 0.0, 0.0
        sp_ = damped_spring(dt - 0.48, decay=8.0, freq=45.0)
        return lerp(1.00, 1.12, ease_out_cubic(K(dt, 0.48, 0.40))), bx + sp_ * 12.0, by + sp_ * 9.0
    if num == 16:
        sp_ = damped_spring(dt - 0.12, decay=8.0, freq=45.0)
        return lerp(1.00, 1.13, ease_out_cubic(K(dt, 0.0, 0.45))), bx + sp_ * 15.0, by + sp_ * 11.0
    if num == 19:
        rum = ease_out_cubic(K(dt, 0.4, 1.2))
        return lerp(1.00, 1.24, ease_out_cubic(u)), math.sin(dt * 62.0) * 7.5 * rum, math.cos(dt * 54.0) * 5.5 * rum
    if num == 22:
        sp_ = damped_spring(dt - 1.05, decay=7.5, freq=48.0) if dt >= 1.05 else 0.0
        return lerp(1.00, 1.18, ease_out_cubic(K(dt, 0.6, 0.55))), sp_ * 16.0, sp_ * 12.0
    if num == 28:
        sp_ = damped_spring(dt - 0.08, decay=8.0, freq=45.0) if dt >= 0.08 else 0.0
        return lerp(1.00, 1.08, ease_out_cubic(u)), sp_ * 16.0, sp_ * 14.0
    if num == 33:
        return lerp(1.00, 1.10, ease_out_cubic(u)), 0.0, 0.0
    return lerp(1.00, 1.06, ease_out_cubic(u)), bx, by


def render_frame_on_surface(surf, shot_idx, t, scale=1.0):
    sh = _tl.SHOTS[shot_idx]
    dt = max(t - sh["s0"], 0.0)
    u = clamp(dt / max(sh["dur"], 1e-4), 0.0, 1.0)
    smash_black = (sh["num"] == 33 and t >= sh["s1"] - 0.48)
    c = surf.getCanvas()
    c.clear(C((0, 0, 0)))

    wx = 0.0
    f_cur = int(round(t * FPS))

    z, ox, oy = _camera_params(sh, u, dt)
    _CAM["z"] = z
    _CAM["ox"] = ox
    _CAM["oy"] = oy
    _CAM["wx"] = wx

    c.save()
    c.scale(float(scale), float(scale))
    c.save()
    _apply_plane_parallax(c, 1.0)
    SHOT_FUNCS[shot_idx](c, t, sh)
    c.restore()
    c.restore()

    if not smash_black:
        apply_optical_post(
            surf,
            scale=scale,
            frame_idx=f_cur,
            bloom_alpha=0.22,
            bloom_sigma=20.0,
            grain_alpha=0.05,
            vig_strength=sh["vig"],
        )

        c.save()
        c.scale(float(scale), float(scale))
        _draw_shot_overlay(c, t, sh)
        if sh["num"] != 22:
            words, active_idx = get_subtitle_at(t)
            if words:
                sub_y = 1215.0 if (sh["num"] == 33 and clip_frac("clip23", t) >= 0.70) else 1575.0
                draw_subtitle(c, words, active_idx, y=sub_y)
        c.restore()


def render_shot_video(shot_idx, out_path, scale=1.0, fps=FPS, fast=False):
    reload_timeline(DURATIONS_PATH)
    sh = _tl.SHOTS[shot_idx]
    sw = int(round(W * scale))
    sh_h = int(round(H * scale))
    sw -= sw % 2
    sh_h -= sh_h % 2

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    tmp_path = out_path + ".tmp.mp4"
    n0 = int(round(sh["s0"] * fps))
    n1 = max(int(round(sh["s1"] * fps)), n0 + 1)

    preset = "veryfast" if (fast or scale < 0.9) else "medium"
    crf = "21" if (fast or scale < 0.9) else "17"

    proc = subprocess.Popen(
        [
            "ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgra",
            "-s", f"{sw}x{sh_h}", "-r", str(fps), "-i", "-",
            "-c:v", "libx264", "-crf", crf, "-preset", preset, "-pix_fmt", "yuv420p", tmp_path,
        ],
        stdin=subprocess.PIPE,
    )
    surf = skia.Surface(sw, sh_h)
    try:
        for f_idx in range(n0, n1):
            render_frame_on_surface(surf, shot_idx, f_idx / float(fps), scale=scale)
            proc.stdin.write(surf.makeImageSnapshot().toarray(colorType=skia.kBGRA_8888_ColorType).tobytes())
    finally:
        if proc.stdin:
            proc.stdin.close()

    rc = proc.wait()
    if rc != 0:
        raise RuntimeError(f"ffmpeg failed on shot {sh['num']} ({sh['name']}) with exit code {rc}")
    os.replace(tmp_path, out_path)
    return out_path


def render_shot_still(shot_idx, out_path, frac=0.55, scale=0.5):
    reload_timeline(DURATIONS_PATH)
    sh = _tl.SHOTS[shot_idx]
    t = sh["s0"] + sh["dur"] * clamp(frac, 0.05, 0.92)
    sw, sh_h = int(round(W * scale)), int(round(H * scale))
    surf = skia.Surface(sw, sh_h)
    render_frame_on_surface(surf, shot_idx, t, scale=scale)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    surf.makeImageSnapshot().save(out_path, skia.kPNG)
    return out_path
