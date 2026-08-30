# Rendert assets/images/icon.png (1024x1024). Design: Original-Geometrie
# (gruenes Kreuz auf hellem Grund), aber mit sauberer Renderpipeline statt
# hard-pixeliger Kanten: 4x Supersampling, 3px-Anteilung an den Kanten,
# radiales Helligkeits-Plateau im Hintergrund (keine Banderung).
from PIL import Image, ImageDraw
import math

SS = 4
W = 1024 * SS

# Farben (aus dem Original gemessen)
BG_TOP = (250, 252, 250)
BG_BOTTOM = (214, 228, 218)
GREEN_HI = (34, 197, 94)
GREEN_LO = (16, 148, 66)

SS_SCALE = W / 1024.0
CROSS_HALF = 220 * SS_SCALE  # Kreuzarm-Abstand Mitte->Aussenkante
ARM_HALF = 77 * SS_SCALE     # Balkenbreite halbiert
RADIUS = 26 * SS_SCALE       # Kantenradius der Kreuzenden

def bg_color(x, y):
    t = y / (W - 1)
    # sanfter Verlauf + leichtes radiales Plateau gegen Banderung
    g = tuple(int(a + (b - a) * t) for a, b in zip(BG_TOP, BG_BOTTOM))
    dx, dy = (x - W / 2) / W, (y - W / 2) / W
    d = math.sqrt(dx * dx + dy * dy)
    lift = int(10 * max(0.0, 1.0 - d * 2.4))
    return tuple(min(255, c + lift) for c in g)

def cross_alpha(x, y):
    # Distanz zum Kreuz (2 Rechtecke), mit weichem 3px-Kantenuebergang
    in_v = abs(x - W / 2) <= ARM_HALF and abs(y - W / 2) <= CROSS_HALF
    in_h = abs(y - W / 2) <= ARM_HALF and abs(x - W / 2) <= CROSS_HALF
    if not (in_v or in_h):
        return 0.0
    # Abstand zur Kante (fuer Anteilung)
    d_v = min(ARM_HALF - abs(x - W / 2), CROSS_HALF - abs(y - W / 2))
    d_h = min(ARM_HALF - abs(y - W / 2), CROSS_HALF - abs(x - W / 2))
    edge = min(d_v, d_h) if (in_v and in_h) else (d_v if in_v else d_h)
    soft = 1.5 * SS_SCALE
    return max(0.0, min(1.0, (edge + soft) / (2 * soft)))

def cross_color(x, y):
    t = (y - (W / 2 - CROSS_HALF)) / (2 * CROSS_HALF)
    return tuple(int(a + (b - a) * t) for a, b in zip(GREEN_HI, GREEN_LO))

def rounded_rect_mask(draw, rect, radius):
    draw.rounded_rectangle(rect, radius=radius, fill=255)

def render():
    im = Image.new("RGB", (W, W))
    px = im.load()
    for y in range(W):
        bg_row = bg_color(0, y)
        for x in range(W):
            px[x, y] = bg_row
    # Kreuz als Maske zeichnen (abgerundete Enden), dann Farbe per Pixel
    mask = Image.new("L", (W, W), 0)
    d = ImageDraw.Draw(mask)
    cx, cy = W / 2, W / 2
    d.rounded_rectangle(
        [cx - ARM_HALF, cy - CROSS_HALF, cx + ARM_HALF, cy + CROSS_HALF],
        radius=RADIUS, fill=255)
    d.rounded_rectangle(
        [cx - CROSS_HALF, cy - ARM_HALF, cx + CROSS_HALF, cy + ARM_HALF],
        radius=RADIUS, fill=255)
    mpx = mask.load()
    for y in range(W):
        for x in range(W):
            a = mpx[x, y] / 255.0
            if a > 0:
                c = cross_color(x, y)
                r0, g0, b0 = px[x, y]
                px[x, y] = (
                    int(r0 + (c[0] - r0) * a),
                    int(g0 + (c[1] - g0) * a),
                    int(b0 + (c[2] - b0) * a))
    return im.resize((1024, 1024), Image.LANCZOS)

import os

OUT = os.path.join(os.path.dirname(__file__), "icon.png")
im = render()
im.save(OUT)
print("icon.png geschrieben:", im.size)
