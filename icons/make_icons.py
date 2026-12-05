from PIL import Image, ImageDraw

def draw(size):
    s = size * 4
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s * 0.22, fill=(28, 61, 52, 255))
    # database stack
    w, h = s * 0.5, s * 0.14
    x0 = s * 0.25
    for i, y in enumerate([0.24, 0.43, 0.62]):
        y0 = s * y
        d.rounded_rectangle([x0, y0, x0 + w, y0 + h], radius=h * 0.45, fill=(232, 240, 230, 255))
    # cookie bite dot accents
    r = s * 0.035
    for cx, cy in [(0.36, 0.31), (0.36, 0.50), (0.36, 0.69)]:
        d.ellipse([s * cx - r, s * cy - r, s * cx + r, s * cy + r], fill=(214, 140, 60, 255))
    return img.resize((size, size), Image.LANCZOS)

for n in (16, 32, 48, 128):
    draw(n).save(f"icons/icon{n}.png")
