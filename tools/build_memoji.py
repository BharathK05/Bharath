"""Builds the header portrait from the pictures and videos in Desktop/memoji-3d.

    pip install opencv-python numpy scipy pillow
    python tools/build_memoji.py [folder]

Everything is measured in the pixels of reference.png (331 x 439), the original
portrait. The look-*.png pictures become a grid of head turns; each video
becomes a strip of cut-out frames. If annoyed.mp4, angry.mp4 or calm.mp4 is
missing, the still pictures stand in for it.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import binary_fill_holes

ROOT = Path(__file__).resolve().parent.parent
SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "memoji-3d"
OUT = ROOT / "public" / "memoji"

ART_W, ART_H = 331, 439
SCALE = 168 / ART_W  # stored pixels per art pixel
W, H = 496, 658  # working size for the head turns, 1.5 x the art
COLUMNS, ROWS = 17, 7

# Which part of each video to use, in frames, how fast to play it, and the
# frame that shows the expression best. Higher `detail` keeps fewer frames.
# `level` is a frame where he faces forward with his normal colour, for lining up
# (the first, if not given), and `front` is where a clip that starts turned away
# has come round to face forward.
# Videos not listed are trimmed by motion.
CUTS = {
    "wave": dict(start=22, end=150, speed=1.6, peak=74, detail=1.1),
    "wink": dict(start=12, end=119, speed=1.7, peak=62, hurry=(78, 104)),
    "laugh": dict(start=24, end=196, speed=2.2, peak=102, detail=2.6),
    "gasp": dict(start=18, end=100, speed=1.5, peak=40, hurry=(50, 70)),
    "blink": dict(video="gasp", start=125, end=141, speed=1.7, peak=132),
    # He frowns, then turns away; the next clip starts turned away and snaps back.
    "annoyed": dict(start=48, end=174, speed=2.0, peak=118, hurry=(72, 101), detail=2.2),
    "angry": dict(start=18, end=138, speed=1.9, peak=92, detail=2.2, front=38, level=43),
    "calm": dict(start=18, end=132, speed=1.9, peak=132, hurry=(62, 119), detail=2, level=239),
}


# ---------------------------------------------------------------- cutting out


def matte(bgr):
    """Alpha for a figure on a plain grey backdrop that reaches the top and sides."""
    h, w = bgr.shape[:2]
    img = cv2.GaussianBlur(bgr, (0, 0), max(0.6, w / 1600)).astype(np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = xx / w - 0.5, yy / h - 0.5
    basis = np.stack([np.ones_like(u), u, v, u * u, v * v, u * v], -1)
    use = np.zeros((h, w), bool)
    use[: max(2, h // 60)] = True
    use[: h // 2, : w // 40] = use[: h // 2, -w // 40 :] = True
    # Model the backdrop as a smooth gradient, refitted without the figure.
    for _ in range(4):
        k, *_ = np.linalg.lstsq(basis[use][::7], img[use][::7], rcond=None)
        dist = np.linalg.norm(img - basis @ k, axis=-1)
        use = dist < 16
        use[h * 3 // 4 :, w // 4 : -w // 4] = False
    # Only backdrop reachable from the top or sides counts, so a grey shirt stays.
    _, label = cv2.connectedComponents((dist < 26).astype(np.uint8), connectivity=4)
    seeds = np.unique(np.concatenate([label[0], label[: h * 2 // 3, 0], label[: h * 2 // 3, -1]]))
    solid = (~np.isin(label, seeds[seeds > 0])).astype(np.uint8)
    _, label, stats, _ = cv2.connectedComponentsWithStats(solid)
    solid = (label == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
    r = max(1, round(w / 430))
    solid = cv2.erode(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1,) * 2))
    return cv2.GaussianBlur(solid.astype(np.float32), (0, 0), r * 0.8)


def premultiply(bgr, alpha):
    return np.dstack([bgr.astype(np.float32) * alpha[..., None], alpha * 255])


def on_white(p):
    return (p[..., :3] + 252 * (1 - p[..., 3:] / 255)).clip(0, 255).astype(np.uint8)


def picture(name):
    """A picture at working size, premultiplied. They all share the art's framing."""
    img = cv2.imread(str(SOURCE / name), cv2.IMREAD_UNCHANGED)
    if img is None:
        raise SystemExit(f"Missing picture: {SOURCE / name}")
    alpha = img[..., 3].astype(np.float32) / 255 if name == "reference.png" else matte(img[..., :3])
    how = cv2.INTER_AREA if img.shape[1] > W else cv2.INTER_CUBIC
    return cv2.resize(premultiply(img[..., :3], alpha), (W, H), interpolation=how).clip(0, 255)


# ----------------------------------------------------------------- landmarks

YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
NAMES = ["up-left", "up", "up-right", "left", None, "right", "down-left", "down", "down-right"]
# The only points placed by hand: the nose in each look-*.png, in working pixels.
NOSES = [(182, 367), (245, 335), (305, 368), (160, 382), (248, 382), (327, 383), (210, 380), (248, 382), (310, 385)]


def blobs(mask, smallest):
    n, label, stats, centre = cv2.connectedComponentsWithStats(mask.astype(np.uint8), connectivity=4)
    found = [(stats[i], centre[i], label == i) for i in range(1, n) if stats[i][4] >= smallest]
    return sorted(found, key=lambda b: -b[0][4])


def furthest(mask, direction):
    ys, xs = np.where(mask)
    q = xs * direction[0] + ys * direction[1]
    k = q >= q.max() - 1.5
    return xs[k].mean(), ys[k].mean()


def ray(mask, centre, angle):
    r = np.arange(520)
    x = (centre[0] + r * np.cos(angle)).round().astype(int)
    y = (centre[1] + r * np.sin(angle)).round().astype(int)
    ok = (x >= 0) & (x < W) & (y >= 0) & (y < H)
    hit = np.zeros(520, bool)
    hit[ok] = mask[y[ok], x[ok]]
    i = np.where(hit)[0].max()
    return centre[0] + i * np.cos(angle), centre[1] + i * np.sin(angle)


def landmarks(p, nose):
    """The same points in every picture: eyes, brows, mouth, face, hair, ears, chin."""
    alpha = p[..., 3] / 255
    bgr = (p[..., :3] / np.maximum(alpha, 0.02)[..., None]).clip(0, 255)
    blue, red, light = bgr[..., 0], bgr[..., 2], bgr.mean(-1)
    solid = alpha > 0.5
    nx, ny = nose
    skin = solid & (red - blue > 38) & (light > 95) & (red > 140)
    white = (light > 200) & (red - blue < 30)
    patches = blobs(skin, 150)
    face = next(m for _, _, m in patches if m[int(ny) - 60, int(nx)] or m[int(ny) - 40, int(nx)])
    full = binary_fill_holes(face)
    points = [(nx, ny)]

    holes = [b for b in blobs(full & ~face, 150) if b[1][1] < ny - 12]
    eyes = [b for b in holes if (white & b[2]).sum() > 120][:2]
    if len(eyes) < 2:  # an eye at the edge of the face is not a hole; find its white
        near = solid & white & (YY < ny) & (YY > ny - 130)
        for s, c, _ in blobs(cv2.dilate(near.astype(np.uint8), np.ones((5, 5))) > 0, 150):
            if all(abs(c[0] - e[1][0]) > 45 for e in eyes):
                box = np.zeros_like(solid)
                box[s[1] - 3 : s[1] + s[3] + 3, s[0] - 3 : s[0] + s[2] + 3] = True
                m = box & solid & ~skin
                ys, xs = np.where(m)
                eyes.append((s, (xs.mean(), ys.mean()), m))
                break
    eyes.sort(key=lambda b: b[1][0])
    for _, _, m in eyes:
        points += [furthest(m, d) for d in ((-1, 0), (1, 0), (0, -1), (0, 1))]
        core = (cv2.erode(m.astype(np.uint8), np.ones((7, 7))) > 0) & ~white
        iris = blobs(cv2.morphologyEx(core.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9))) > 0, 40)[0][2]
        centre, _ = cv2.minEnclosingCircle(np.argwhere(iris)[:, ::-1].astype(np.float32))
        points.append(centre)

    level = np.mean([e[1][1] for e in eyes])
    dark = solid & ~skin & (light < 85) & (YY < level - 22) & (YY > level - 110)
    for eye in eyes:
        near = [b for b in blobs(dark, 120) if abs(b[1][0] - eye[1][0]) < 45 and b[0][2] < 130 and b[0][3] < 60]
        brow = min(near, key=lambda b: abs(b[1][1] - (eye[1][1] - 62)))[2]
        points += [furthest(brow, d) for d in ((-1, 0.15), (1, 0.15), (0, -1))]

    mouth = next(
        m for s, c, m in patches if ny + 15 < c[1] < ny + 95 and abs(c[0] - nx) < 60 and s[4] > 400
    )
    lobes = [furthest(mouth, d) for d in ((-1, -0.2), (1, -0.2), (-0.6, 1), (0.6, 1), (0, -1))]
    points += lobes

    middle = (np.mean([e[1][0] for e in eyes]) * 0.5 + nx * 0.5, ny - 45)
    points += [ray(full, middle, a) for a in np.radians(np.arange(0, 360, 24))]

    head = solid & (YY < ny + 150 - abs(XX - nx) * 0.35)
    across = np.where(head.any(0))[0]
    middle = ((across.min() + across.max()) / 2, ny - 90)
    around = [-168, -150, -132, -114, -96, -78, -60, -42, -24, -12, 48, 132]
    points += [ray(head, middle, a) for a in np.radians(around)]

    ears = blobs(skin & ~face & (abs(YY - ny + 20) < 75) & (abs(XX - nx) > 75), 120)
    for side in (-1, 1):
        ear = [m for _, c, m in ears if (c[0] - nx) * side > 0]
        if ear:
            ear = np.logical_or.reduce(ear)
            points += [furthest(ear, d) for d in ((side, 0), (side * 0.3, -1), (side * 0.2, 1))]
        else:  # turned out of sight: use the edge of the head where it would be
            for dy in (-20, -50, 18):
                row = np.where(head[int(ny + dy)])[0]
                points.append((row.min() if side < 0 else row.max(), ny + dy))
    points.append(furthest(head, (0, -1)))

    top = int(max(lobes[2][1], lobes[3][1]) + 14)
    for dx in (-34, 0, 34):  # where the beard ends and the neck begins
        x = int((nx + W / 2) / 2 + dx)
        neck = np.where(red[top : top + 150, x] - blue[top : top + 150, x] > 24)[0]
        points.append((x, top + (neck[0] if len(neck) else 40)))
    return np.array(points, np.float64)


STILL = np.array(  # shoulders and the picture's border do not move
    [(120, 575), (165, 560), (200, 590), (248, 600), (296, 590), (331, 560), (376, 575)]
    + [(x, y) for y in (600, 625, 657) for x in np.linspace(0, W - 1, 7)]
    + [(x, -40) for x in (0, W / 2, W)]
    + [(x, y) for x in (-50, W + 50) for y in (0, 200, 400)],
    np.float64,
)


# ------------------------------------------------------------------ morphing

STEP = 8
GX, GY = np.meshgrid(np.arange(0, W + STEP, STEP, np.float64), np.arange(0, H + STEP, STEP, np.float64))
FLOW = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
FLOW.setFinestScale(1)
FLOW.setPatchSize(10)
FLOW.setPatchStride(4)
FLOW.setVariationalRefinementIterations(8)


def field(at, source):
    """Offsets that sample `source`-shaped art into a picture shaped like `at`."""
    solve = RBFInterpolator(at, source - at, kernel="thin_plate_spline", smoothing=6)
    coarse = solve(np.stack([GX.ravel(), GY.ravel()], -1)).reshape(*GX.shape, 2).astype(np.float32)
    fine = cv2.resize(coarse, (GX.shape[1] * STEP, GX.shape[0] * STEP), interpolation=cv2.INTER_CUBIC)
    shift = np.float32([[1, 0, 0.5 - STEP / 2], [0, 1, 0.5 - STEP / 2]])
    return cv2.warpAffine(fine, shift, (W, H), borderMode=cv2.BORDER_REPLICATE)


def sample(p, offsets):
    return cv2.remap(
        p, XX + offsets[..., 0], YY + offsets[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE
    )


def flow(a, b, limit):
    grey = [cv2.cvtColor(on_white(p), cv2.COLOR_BGR2GRAY) for p in (a, b)]
    f = FLOW.calc(*grey, None)
    size = np.maximum(np.linalg.norm(f, axis=-1, keepdims=True), 1e-3)
    return cv2.GaussianBlur(f * np.minimum(1, limit / size), (0, 0), 2.5)


def blend(a, b, t, limit, swift=False):
    """Meets in the middle with optical flow, then keeps one firm outline.

    `swift` swaps the pictures over quickly halfway, for expressions, where a
    slow mix would show two pairs of eyes.
    """
    ab, ba = flow(a, b, limit), flow(b, a, limit)
    mix = float(np.clip((t - 0.42) / 0.16, 0, 1)) if swift else t
    m = sample(a, -ab * t) * (1 - mix) + sample(b, -ba * (1 - t)) * mix
    alpha = m[..., 3:]
    firm = np.clip((alpha / 255 - 0.5) * 3 + 0.5, 0, 1) * 255
    return np.dstack([m[..., :3] / np.maximum(alpha, 1) * firm, firm])


def morph(a, points_a, b, points_b, t):
    if t <= 0:
        return a
    if t >= 1:
        return b
    at = points_a * (1 - t) + points_b * t
    return blend(sample(a, field(at, points_a)), sample(b, field(at, points_b)), t, 9)


def head_turns():
    pictures = [picture("reference.png" if n is None else f"look-{n}.png") for n in NAMES]
    points = [np.vstack([landmarks(p, n), STILL]) for p, n in zip(pictures, NOSES)]

    def between(items, count):
        """Spreads three (picture, points) pairs over `count` evenly spaced steps."""
        for i in range(count):
            u = i / (count - 1) * 2
            k = min(1, int(u))
            t = u - k
            (a, pa), (b, pb) = items[k], items[k + 1]
            yield morph(a, pa, b, pb, t), pa * (1 - t) + pb * t

    across = [list(between(list(zip(pictures[r : r + 3], points[r : r + 3])), COLUMNS)) for r in (0, 3, 6)]
    down = [list(between([row[c] for row in across], ROWS)) for c in range(COLUMNS)]
    return [[down[c][r][0] for c in range(COLUMNS)] for r in range(ROWS)], pictures[4]


# -------------------------------------------------------------------- videos

LEFT, TOP, RIGHT = -110, -30, 600  # the part of the stage worth looking at
STAGE = (round((RIGHT - LEFT) * SCALE), round((ART_H - TOP) * SCALE))


def seat(p, body):
    """Puts a picture on the stage, with the shoulders of the videos.

    The pictures cut the shoulders off square, and holding one set of shoulders
    keeps them still while the head turns.
    """
    to_stage = np.float32([[SCALE / 1.5, 0, -LEFT * SCALE], [0, SCALE / 1.5, -TOP * SCALE]])
    p = cv2.warpAffine(cv2.GaussianBlur(p, (0, 0), 0.75), to_stage, STAGE, flags=cv2.INTER_LINEAR)
    y = np.arange(STAGE[1], dtype=np.float32) / SCALE + TOP
    hold = np.clip((y - 372) / 16, 0, 1)[:, None, None]
    return p * (1 - hold) + body * hold


def read_video(path):
    capture = cv2.VideoCapture(str(path))
    while True:
        ok, frame = capture.read()
        if not ok:
            return
        yield frame


def align(first, neutral):
    """Scale and position of the art's head inside a video's first frame."""
    grey = cv2.cvtColor(on_white(premultiply(first, matte(first))), cv2.COLOR_BGR2GRAY)
    art = cv2.cvtColor(cv2.resize(on_white(neutral), (ART_W, ART_H), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
    best = (-1, 1, (0, 0))
    for s in np.linspace(0.8, 1.6, 161):
        head = cv2.resize(art[:345], None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        if head.shape[0] < grey.shape[0] and head.shape[1] < grey.shape[1]:
            _, score, _, at = cv2.minMaxLoc(cv2.matchTemplate(grey, head, cv2.TM_CCOEFF_NORMED))
            best = max(best, (score, s, at))
    return best


def clip(name, neutral, only_first=False):
    cut = CUTS.get(name, {})
    video = list(read_video(SOURCE / f"{cut.get('video', name)}.mp4"))
    level = video[cut.get("level", 0)]
    score, s, (x, y) = align(level, neutral)
    small = [cv2.resize(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), (320, 180), interpolation=cv2.INTER_AREA).astype(np.float32) for f in video]
    motion = np.array([0] + [np.abs(b - a).mean() for a, b in zip(small, small[1:])])
    if "start" not in cut:
        busy = np.where(np.convolve(motion, np.ones(5) / 5, "same") > 0.6)[0]
        cut = dict(start=int(max(0, busy[0] - 3)), end=int(min(len(video) - 1, busy[-1] + 3)), speed=1.7)
    quick = cut.get("hurry", (0, 0))

    # Keep a frame whenever enough has changed since the last one kept.
    keep, times, clock, moved = [], [], 0.0, 9.0
    for i in range(cut["start"], cut["end"] + 1):
        moved += motion[i]
        if moved > cut.get("detail", 1.5) or i == cut["end"] or (keep and i - keep[-1] >= 4):
            keep.append(i)
            times.append(round(clock * 1000))
            moved = 0
        clock += 1 / 24 / cut["speed"] / (3 if quick[0] <= i < quick[1] else 1)

    to_stage = np.float32([[SCALE / s, 0, (-x / s - LEFT) * SCALE], [0, SCALE / s, (-y / s - TOP) * SCALE]])

    def stage(frame):
        p = cv2.GaussianBlur(premultiply(frame, matte(frame)), (0, 0), max(0.1, s / SCALE / 5))
        return cv2.warpAffine(p, to_stage, STAGE, flags=cv2.INTER_LINEAR)

    # Nudge the video's colours to the pictures', judged on the cheeks and nose.
    box = np.s_[round((225 - TOP) * SCALE) : round((270 - TOP) * SCALE), round((95 - LEFT) * SCALE) : round((237 - LEFT) * SCALE)]
    mine = stage(level)[box][..., :3].reshape(-1, 3).mean(0)
    theirs = neutral[round(225 * 1.5) : round(270 * 1.5), round(95 * 1.5) : round(237 * 1.5), :3].reshape(-1, 3).mean(0)
    gain = np.append((theirs / mine).clip(0.85, 1.18), 1)
    if only_first:
        return np.minimum(stage(level) * gain, 255)
    print(f"{name}: match {score:.3f}, frames {cut['start']}-{cut['end']}, kept {len(keep)}, {times[-1]} ms, colour {gain[:3].round(2)}")
    peak = min(range(len(keep)), key=lambda k: abs(keep[k] - cut.get("peak", cut["end"])))
    front = next((t for i, t in zip(keep, times) if i >= cut.get("front", 0)), 0)
    return [np.minimum(stage(video[i]) * gain, 255) for i in keep], times, peak, front


def stand_in(first, last, body, count, ms):
    """A short morph between two still pictures with the same head position."""
    ease = lambda t: t * t * (3 - 2 * t)
    steps = [ease(i / (count - 1)) for i in range(count)]
    art = [first if t == 0 else last if t == 1 else blend(first, last, t, 14, swift=True) for t in steps]
    return [seat(p, body) for p in art], [round(i / (count - 1) * ms) for i in range(count)], count - 1, 0


# -------------------------------------------------------------------- output


GAP = 4  # clear pixels between frames, so they do not bleed into each other


def save(name, images, columns, quality=46):
    """Packs frames into one sheet, trimming the empty border they share.

    x and y in the result are where a frame sits, in art pixels.
    """
    seen = np.max([p[..., 3] for p in images], 0) > 6
    ys, xs = np.where(seen)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    w, h = int(x1 - x0), int(y1 - y0)
    rows = -(-len(images) // columns)
    down, across = h + GAP, w + GAP
    sheet = np.zeros((rows * down, columns * across, 4), np.float32)
    for i, p in enumerate(images):
        r, c = divmod(i, columns)
        sheet[r * down : r * down + h, c * across : c * across + w] = p[y0:y1, x0:x1]
    alpha = sheet[..., 3:]
    rgb = np.where(alpha > 0, sheet[..., :3] / np.maximum(alpha, 1) * 255, 0)[..., ::-1]
    path = OUT / f"{name}.avif"
    Image.fromarray(np.dstack([rgb, alpha]).clip(0, 255).round().astype(np.uint8), "RGBA").save(path, quality=quality, speed=3)
    print(f"  {path.name}: {len(images)} frames of {w}x{h}, {path.stat().st_size // 1024} KB")
    return dict(columns=columns, w=w, h=h, x=round(LEFT + x0 / SCALE, 2), y=round(TOP + y0 / SCALE, 2))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.iterdir():
        old.unlink()
    grid, neutral = head_turns()
    wave = clip("wave", neutral)
    body = clip("wave", neutral, only_first=True)
    sheets = {"gaze": save("gaze", [seat(p, body) for row in grid for p in row], COLUMNS)}
    sheets["still"] = save("still", [seat(neutral, body)], 1, quality=70)

    clips = {}
    stills = {n: picture(f"{n}.png") for n in ("annoyed", "angry")}
    spare = {
        "annoyed": (neutral, stills["annoyed"], body, 9, 420),
        "angry": (stills["annoyed"], stills["angry"], body, 9, 380),
        "calm": (stills["angry"], neutral, body, 11, 800),
    }
    for name in ("wave", "wink", "laugh", "gasp", "blink", "annoyed", "angry", "calm"):
        if name in spare and not (SOURCE / f"{name}.mp4").exists():
            print(f"{name}: no {name}.mp4 yet, using the still pictures")
            images, times, peak, front = stand_in(*spare[name])
        else:
            images, times, peak, front = wave if name == "wave" else clip(name, neutral)
        clips[name] = dict(**save(name, images, 12), times=times, peak=peak, front=front)

    manifest = dict(
        scale=SCALE, gap=GAP, art=[ART_W, ART_H], grid=[COLUMNS, ROWS], **sheets, clips=clips
    )
    (ROOT / "src" / "memoji" / "sheets.json").write_text(json.dumps(manifest) + "\n")


main()
