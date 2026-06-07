from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(r"C:\Users\xijia\Desktop\FIT5225_A2")
OUT = ROOT / "doc" / "ecolens_architecture_manual_layout.png"
RESOURCE_ROOT = Path(r"C:\Users\xijia\AppData\Roaming\Python\Python312\site-packages\resources")

W, H = 2600, 1600
AWS = (560, 120, 2170, 1250)
GCP = (1480, 1280, 2520, 1540)
LAMBDA_CLUSTER = (840, 300, 1540, 900)

COLORS = {
    "aws_bg": "#E8F5FB",
    "gcp_bg": "#E8F5FB",
    "lambda_bg": "#EEF7E9",
    "line": "#475569",
    "muted": "#64748B",
    "red": "#D94343",
    "green": "#2E7D32",
    "blue": "#2563EB",
    "black": "#111827",
}


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    names = ["arialbd.ttf" if bold else "arial.ttf", "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"]
    for name in names:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


F_TITLE = font(32)
F_CLUSTER = font(15, bold=True)
F_LABEL = font(18)
F_SMALL = font(15)
F_SMALL_B = font(15, bold=True)
F_TINY = font(13)


def icon_path(kind: str) -> Path:
    paths = {
        "user": "onprem/client/user.png",
        "users": "onprem/client/users.png",
        "react": "programming/framework/react.png",
        "cognito": "aws/security/cognito.png",
        "apigw": "aws/network/api-gateway.png",
        "lambda": "aws/compute/lambda.png",
        "s3": "aws/storage/simple-storage-service-s3.png",
        "sns": "aws/integration/simple-notification-service-sns.png",
        "gcf": "gcp/compute/functions.png",
        "firestore": "gcp/database/firestore.png",
    }
    return RESOURCE_ROOT / paths[kind]


def text_size(draw: ImageDraw.ImageDraw, text: str, fnt: ImageFont.ImageFont) -> tuple[int, int]:
    box = draw.multiline_textbbox((0, 0), text, font=fnt, spacing=3)
    return box[2] - box[0], box[3] - box[1]


def center_text(draw: ImageDraw.ImageDraw, xy: tuple[int, int], text: str, fnt, fill=COLORS["black"], spacing=3):
    x, y = xy
    tw, th = text_size(draw, text, fnt)
    draw.multiline_text((x - tw / 2, y - th / 2), text, font=fnt, fill=fill, spacing=spacing, align="center")


def draw_round(draw, box, fill, outline="#94A3B8", radius=16, width=2):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def draw_arrow(
    draw: ImageDraw.ImageDraw,
    points: list[tuple[int, int]],
    label: str = "",
    color: str = COLORS["line"],
    width: int = 3,
    dashed: bool = False,
    label_offset: tuple[int, int] = (0, -24),
    label_font=F_SMALL,
):
    if dashed:
        for a, b in zip(points, points[1:]):
            draw_dashed_line(draw, a, b, color=color, width=width)
    else:
        draw.line(points, fill=color, width=width, joint="curve")

    p1, p2 = points[-2], points[-1]
    draw_arrowhead(draw, p1, p2, color=color, size=13 + width)

    if label:
        mid = points[len(points) // 2]
        lx = mid[0] + label_offset[0]
        ly = mid[1] + label_offset[1]
        center_text(draw, (lx, ly), label, label_font, fill=color)


def draw_dashed_line(draw, a, b, color, width=2, dash=14, gap=9):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    dist = math.hypot(dx, dy)
    if dist == 0:
        return
    ux, uy = dx / dist, dy / dist
    pos = 0
    while pos < dist:
        end = min(pos + dash, dist)
        p1 = (ax + ux * pos, ay + uy * pos)
        p2 = (ax + ux * end, ay + uy * end)
        draw.line([p1, p2], fill=color, width=width)
        pos += dash + gap


def draw_arrowhead(draw, p1, p2, color, size=14):
    x1, y1 = p1
    x2, y2 = p2
    angle = math.atan2(y2 - y1, x2 - x1)
    left = angle + math.pi * 0.82
    right = angle - math.pi * 0.82
    pts = [
        (x2, y2),
        (x2 + size * math.cos(left), y2 + size * math.sin(left)),
        (x2 + size * math.cos(right), y2 + size * math.sin(right)),
    ]
    draw.polygon(pts, fill=color)


def paste_icon(img: Image.Image, kind: str, center: tuple[int, int], size=82):
    icon = Image.open(icon_path(kind)).convert("RGBA")
    icon.thumbnail((size, size), Image.Resampling.LANCZOS)
    x = int(center[0] - icon.width / 2)
    y = int(center[1] - icon.height / 2)
    img.alpha_composite(icon, (x, y))


class Node:
    def __init__(self, key, kind, center, title, subtitle="", icon_size=84):
        self.key = key
        self.kind = kind
        self.center = center
        self.title = title
        self.subtitle = subtitle
        self.icon_size = icon_size

    @property
    def x(self):
        return self.center[0]

    @property
    def y(self):
        return self.center[1]

    def anchor(self, side: str) -> tuple[int, int]:
        dx = self.icon_size // 2 + 12
        dy = self.icon_size // 2 + 12
        if side == "left":
            return (self.x - dx, self.y)
        if side == "right":
            return (self.x + dx, self.y)
        if side == "top":
            return (self.x, self.y - dy)
        if side == "bottom":
            return (self.x, self.y + dy)
        return self.center

    def draw(self, img: Image.Image, draw: ImageDraw.ImageDraw):
        paste_icon(img, self.kind, self.center, self.icon_size)
        text = self.title if not self.subtitle else f"{self.title}\n{self.subtitle}"
        center_text(draw, (self.x, self.y + self.icon_size // 2 + 40), text, F_SMALL)


def main():
    img = Image.new("RGBA", (W, H), "white")
    draw = ImageDraw.Draw(img)

    center_text(draw, (W // 2, 52), "Aussie EcoLens - Cloud Solution Architecture Diagram (C4 container-level view)", F_TITLE)

    # Cloud boundaries.
    draw_round(draw, AWS, COLORS["aws_bg"], "#A7C5D9", radius=18, width=2)
    draw.text((AWS[0] + 14, AWS[1] + 12), "AWS Cloud", font=F_CLUSTER, fill="#334155")
    draw_round(draw, GCP, COLORS["gcp_bg"], "#A7C5D9", radius=18, width=2)
    draw.text((GCP[0] + 14, GCP[1] + 12), "GCP Cloud", font=F_CLUSTER, fill="#334155")
    draw_round(draw, LAMBDA_CLUSTER, COLORS["lambda_bg"], "#BCD8B5", radius=16, width=2)
    draw.text((LAMBDA_CLUSTER[0] + 14, LAMBDA_CLUSTER[1] + 12), "AWS Lambda functions", font=F_CLUSTER, fill="#334155")

    nodes = {
        "user": Node("user", "user", (360, 145), "End user", "", 88),
        "spa": Node("spa", "react", (360, 340), "Web app (browser)", "React SPA", 86),
        "cognito": Node("cognito", "cognito", (900, 220), "Amazon Cognito", "User auth (JWT + JWKS)", 88),
        "apigw": Node("apigw", "apigw", (650, 470), "Amazon API Gateway", "HTTP API + JWT authorizer", 92),
        "upload": Node("upload", "lambda", (960, 390), "Upload service", "presigned PUT + dedup", 76),
        "view": Node("view", "lambda", (1190, 390), "View & download", "presigned GET", 76),
        "subs": Node("subs", "lambda", (1420, 390), "Manage subscriptions", "SNS filter policy", 76),
        "ops": Node("ops", "lambda", (960, 680), "Delete & notify", "delete S3 + publish", 76),
        "process": Node("process", "lambda", (1190, 680), "AI image & video processing", "thumbnail / video 1fps / ML tags", 76),
        "infer": Node("infer", "lambda", (1420, 680), "Query-by-image", "AI inference; not persisted", 76),
        "s3o": Node("s3o", "s3", (1860, 390), "Amazon S3", "Original media storage", 86),
        "s3t": Node("s3t", "s3", (1860, 680), "Amazon S3", "Thumbnail storage + dedup/{md5}", 86),
        "s3m": Node("s3m", "s3", (1860, 950), "Amazon S3", "AI model storage", 86),
        "sns": Node("sns", "sns", (1860, 1160), "Amazon SNS", "Per-species email notifications", 86),
        "email": Node("email", "users", (2320, 1160), "Subscriber email", "", 88),
        "gcf": Node("gcf", "gcf", (1740, 1400), "Cloud Functions", "Search & data API", 86),
        "fs": Node("fs", "firestore", (2240, 1400), "Cloud Firestore", "Tags + URLs metadata DB", 86),
    }

    for n in nodes.values():
        n.draw(img, draw)

    # Top-left auth layout, matching the proposed read direction.
    draw_arrow(draw, [nodes["user"].anchor("bottom"), nodes["spa"].anchor("top")], "uses", label_offset=(0, -18))
    draw_arrow(draw, [nodes["spa"].anchor("right"), nodes["cognito"].anchor("left")], "1. Login", label_offset=(0, -26))
    draw_arrow(draw, [nodes["spa"].anchor("bottom"), (360, 470), nodes["apigw"].anchor("left")], "2. AWS API requests\n(signed in)", label_offset=(0, -34))
    draw_arrow(draw, [nodes["cognito"].anchor("bottom"), (900, 470), nodes["apigw"].anchor("right")], "verify JWT", dashed=True, label_offset=(36, -26))

    # Presigned upload sub-flow: control request versus file bytes.
    draw_arrow(draw, [nodes["apigw"].anchor("right"), nodes["upload"].anchor("left")], "request presigned PUT URL\n+ checksum dedup", label_offset=(0, -40))
    draw_arrow(draw, [nodes["upload"].anchor("right"), (1600, 390), (1600, 680), nodes["s3t"].anchor("left")], "read dedup/{md5} marker", dashed=True, label_offset=(-10, -24))
    draw_arrow(draw, [nodes["spa"].anchor("right"), (520, 300), (1860, 300), nodes["s3o"].anchor("top")], "3. PUT file using presigned URL", color=COLORS["green"], width=4, label_offset=(0, -22), label_font=F_SMALL_B)

    # AWS routes and processing.
    draw_arrow(draw, [nodes["apigw"].anchor("right"), nodes["view"].anchor("left")], "request presigned GET", label_offset=(0, 28))
    draw_arrow(draw, [nodes["apigw"].anchor("right"), (800, 530), (800, 390), nodes["subs"].anchor("left")], "manage subscriptions", label_offset=(0, -24))
    draw_arrow(draw, [nodes["apigw"].anchor("right"), (800, 545), (800, 680), nodes["ops"].anchor("left")], "delete / notify", label_offset=(0, 26))

    draw_arrow(draw, [nodes["s3o"].anchor("bottom"), (1860, 560), (1190, 560), nodes["process"].anchor("top")], "4. New-file event", label_offset=(0, -26))
    draw_arrow(draw, [nodes["process"].anchor("right"), nodes["s3t"].anchor("left")], "write thumbnail", label_offset=(0, -24))
    draw_arrow(draw, [nodes["process"].anchor("right"), (1600, 680), (1600, 950), nodes["s3m"].anchor("left")], "read model", dashed=True, label_offset=(-10, -24))
    # Query-by-image also uses the same env-driven model; omit the extra line to reduce clutter.

    # View, delete, and notification support.
    draw_arrow(draw, [nodes["view"].anchor("right"), (1500, 390), nodes["s3o"].anchor("left")], "issue view links", dashed=True, label_offset=(0, -26))
    # Thumbnail view links follow the same presigned-GET path; omit the duplicate line on the main figure.
    draw_arrow(draw, [nodes["subs"].anchor("right"), (1650, 390), (1650, 1160), nodes["sns"].anchor("left")], "set subscription / filter", label_offset=(0, -24))
    draw_arrow(draw, [nodes["ops"].anchor("right"), (1545, 680), (1545, 390), nodes["s3o"].anchor("left")], "delete original", label_offset=(0, -24))
    draw_arrow(draw, [nodes["ops"].anchor("right"), nodes["s3t"].anchor("left")], "delete thumbnail", label_offset=(0, 24))
    draw_arrow(draw, [nodes["ops"].anchor("right"), (1670, 680), (1670, 1160), nodes["sns"].anchor("left")], "notify on tag-add", label_offset=(12, 24))
    draw_arrow(draw, [nodes["process"].anchor("right"), (1690, 680), (1690, 1160), nodes["sns"].anchor("left")], "notify on upload", label_offset=(-10, -24))
    draw_arrow(draw, [nodes["sns"].anchor("right"), nodes["email"].anchor("left")], "email", label_offset=(0, -22))

    # Cross-cloud and GCP.
    draw_arrow(draw, [nodes["process"].anchor("bottom"), (1190, 1135), (1740, 1135), nodes["gcf"].anchor("top")], "5. Save tags & links\n(X-Internal-Key)", color=COLORS["red"], width=4, label_offset=(0, -38), label_font=F_SMALL_B)
    draw_arrow(draw, [nodes["spa"].anchor("bottom"), (360, 1450), nodes["gcf"].anchor("left")], "6. Search / edit tags / delete", color=COLORS["blue"], width=3, label_offset=(0, -28), label_font=F_SMALL_B)
    draw_arrow(draw, [nodes["gcf"].anchor("top"), (1740, 1120), (1420, 1120), nodes["infer"].anchor("bottom")], "7. Search by image\n(X-Internal-Key)", color=COLORS["red"], width=4, label_offset=(0, -42), label_font=F_SMALL_B)
    draw_arrow(draw, [nodes["gcf"].anchor("right"), nodes["fs"].anchor("left")], "read / write / delete metadata", label_offset=(0, -24))
    draw_arrow(draw, [nodes["gcf"].anchor("top"), (1720, 1090), (650, 1090), nodes["apigw"].anchor("bottom")], "delete / notify\n(forwards JWT)", color=COLORS["red"], width=3, label_offset=(0, -38))
    draw_arrow(draw, [nodes["gcf"].anchor("top"), (1680, 1060), (900, 1060), nodes["cognito"].anchor("bottom")], "verify JWT (JWKS)", color=COLORS["red"], width=2, dashed=True, label_offset=(0, -28))

    # Legend.
    lx, ly, lw, lh = 1990, 230, 510, 190
    draw_round(draw, (lx, ly, lx + lw, ly + lh), "white", "#94A3B8", radius=10, width=2)
    draw.text((lx + 20, ly + 15), "Legend", font=F_SMALL_B, fill=COLORS["black"])
    draw.text((lx + 20, ly + 50), "arrow = initiator -> target; responses not drawn", font=F_TINY, fill=COLORS["black"])
    draw.line([(lx + 22, ly + 88), (lx + 95, ly + 88)], fill=COLORS["red"], width=6)
    draw.text((lx + 112, ly + 78), "red = cross-cloud call", font=F_TINY, fill=COLORS["black"])
    draw_dashed_line(draw, (lx + 22, ly + 123), (lx + 95, ly + 123), COLORS["line"], width=3)
    draw.text((lx + 112, ly + 113), "dashed = JWT verify / read-only / helper", font=F_TINY, fill=COLORS["black"])
    draw.text((lx + 22, ly + 148), "1-7 = demo walkthrough order", font=F_TINY, fill=COLORS["black"])

    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(OUT, quality=95)
    print(f"generated {OUT}")


if __name__ == "__main__":
    main()
