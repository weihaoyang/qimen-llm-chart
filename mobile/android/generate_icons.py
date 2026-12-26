import os
from PIL import Image, ImageDraw, ImageFont

ROOT = r"F:\qmdj\mobile\android\res"
DENSITIES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

FONT_CANDIDATES = [
    r"C:\Windows\Fonts\simsun.ttc",
    r"C:\Windows\Fonts\STSONG.TTF",
    r"C:\Windows\Fonts\simkai.ttf",
    r"C:\Windows\Fonts\msyhbd.ttc",
    r"C:\Windows\Fonts\msyh.ttc",
]


def load_font(size: int) -> ImageFont.FreeTypeFont:
    for path in FONT_CANDIDATES:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def render_icon(size: int, round_mask: bool = False) -> Image.Image:
    # Supersample 4x for crisp antialiasing
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Outer lacquer-ink rounded square or circle
    pad = int(s * 0.05)
    outer_box = [pad, pad, s - pad, s - pad]
    if round_mask:
        draw.ellipse(outer_box, fill=(21, 28, 39, 255))
        rim_pad = int(s * 0.09)
        draw.ellipse([rim_pad, rim_pad, s - rim_pad, s - rim_pad], outline=(212, 162, 60, 145), width=max(2, int(s * 0.015)))
    else:
        radius = int(s * 0.22)
        draw.rounded_rectangle(outer_box, radius=radius, fill=(21, 28, 39, 255))
        rim_pad = int(s * 0.095)
        draw.rounded_rectangle(
            [rim_pad, rim_pad, s - rim_pad, s - rim_pad],
            radius=int(s * 0.175),
            outline=(212, 162, 60, 145),
            width=max(2, int(s * 0.014)),
        )

    # Inner vermilion seal stamp
    seal_pad = int(s * 0.21)
    seal_box = [seal_pad, seal_pad, s - seal_pad, s - seal_pad]
    draw.rounded_rectangle(
        seal_box,
        radius=int(s * 0.11),
        fill=(189, 60, 42, 255),
        outline=(255, 232, 198, 120),
        width=max(2, int(s * 0.012)),
    )

    # Centered classical serif glyph "几"
    font = load_font(int(s * 0.42))
    text = "几"
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx = (s - tw) / 2 - bbox[0]
    ty = (s - th) / 2 - bbox[1] - int(s * 0.01)
    draw.text((tx, ty), text, font=font, fill=(252, 248, 239, 255))

    return img.resize((size, size), Image.Resampling.LANCZOS)


def main():
    for folder, px in DENSITIES.items():
        out_dir = os.path.join(ROOT, folder)
        os.makedirs(out_dir, exist_ok=True)
        render_icon(px, round_mask=False).save(os.path.join(out_dir, "ic_launcher.png"), "PNG")
        render_icon(px, round_mask=True).save(os.path.join(out_dir, "ic_launcher_round.png"), "PNG")
    # Also save a crisp 256px brand icon for the web download modal
    pub_dir = r"F:\qmdj\public\downloads"
    os.makedirs(pub_dir, exist_ok=True)
    render_icon(256, round_mask=False).save(os.path.join(pub_dir, "zhiji-app-icon.png"), "PNG")
    print("Generated all Android launcher icons + 256px web icon.")


if __name__ == "__main__":
    main()
