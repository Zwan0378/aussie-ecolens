from __future__ import annotations

import html
import xml.etree.ElementTree as ET
from pathlib import Path


OUT = Path(r"C:\Users\xijia\Desktop\FIT5225_A2\doc\ecolens_architecture_layout.drawio")

AWS_ICON = {
    "cognito": "sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=#F54749;gradientDirection=north;fillColor=#B0084D;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=10;aspect=fixed;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.cognito;",
    "apigw": "sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=#945DF2;gradientDirection=north;fillColor=#5A30B5;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=10;aspect=fixed;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.api_gateway;",
    "lambda": "sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=#F78E04;gradientDirection=north;fillColor=#D05C17;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=10;aspect=fixed;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.lambda;",
    "s3": "sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=#60A337;gradientDirection=north;fillColor=#277116;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=10;aspect=fixed;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.s3;",
    "sns": "sketch=0;outlineConnect=0;fontColor=#232F3E;gradientColor=#F34482;gradientDirection=north;fillColor=#BC1356;strokeColor=#ffffff;dashed=0;verticalLabelPosition=bottom;verticalAlign=top;align=center;html=1;fontSize=10;aspect=fixed;shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.sns;",
}

GCP_ICON = {
    "functions": "html=1;fillColor=#5184F3;strokeColor=none;verticalAlign=top;labelPosition=center;verticalLabelPosition=bottom;align=center;spacingTop=-4;fontSize=10;fontStyle=1;fontColor=#333333;shape=mxgraph.gcp2.hexIcon;prIcon=cloud_functions;",
    "firestore": "html=1;fillColor=#5184F3;strokeColor=none;verticalAlign=top;labelPosition=center;verticalLabelPosition=bottom;align=center;spacingTop=-4;fontSize=10;fontStyle=1;fontColor=#333333;shape=mxgraph.gcp2.hexIcon;prIcon=cloud_firestore;",
}

STYLE = {
    "user": "rounded=1;whiteSpace=wrap;html=1;fillColor=#F5F5F5;strokeColor=#666666;fontSize=12;fontStyle=1;fontColor=#333333;",
    "web": "rounded=1;whiteSpace=wrap;html=1;fillColor=#E8F0FE;strokeColor=#4285F4;fontSize=12;fontStyle=1;fontColor=#1A73E8;",
    "aws_box": "rounded=1;whiteSpace=wrap;html=1;fillColor=#EAF6FF;strokeColor=#9EC5DF;dashed=0;fontStyle=1;fontColor=#334155;align=left;verticalAlign=top;spacingLeft=8;spacingTop=6;",
    "gcp_box": "rounded=1;whiteSpace=wrap;html=1;fillColor=#EAF6FF;strokeColor=#9EC5DF;dashed=0;fontStyle=1;fontColor=#334155;align=left;verticalAlign=top;spacingLeft=8;spacingTop=6;",
    "lambda_box": "rounded=1;whiteSpace=wrap;html=1;fillColor=#EEF7E9;strokeColor=#B7D7B0;dashed=0;fontStyle=1;fontColor=#334155;align=left;verticalAlign=top;spacingLeft=8;spacingTop=6;",
    "legend": "rounded=1;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#94A3B8;fontSize=10;align=left;verticalAlign=top;spacingLeft=8;spacingTop=6;",
    "small_label": "text;html=1;strokeColor=none;fillColor=none;align=center;verticalAlign=middle;whiteSpace=wrap;rounded=0;fontSize=10;fontColor=#374151;",
    "red_label": "text;html=1;strokeColor=none;fillColor=none;align=center;verticalAlign=middle;whiteSpace=wrap;rounded=0;fontSize=10;fontColor=#E24B4A;",
    "edge": "edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=classic;endFill=1;strokeColor=#4B5563;fontSize=10;",
    "dashed": "edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=classic;endFill=1;strokeColor=#4B5563;dashed=1;dashPattern=8 8;fontSize=10;",
    "red": "edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=classic;endFill=1;strokeColor=#E24B4A;fontColor=#E24B4A;strokeWidth=2;fontSize=10;",
    "red_left": "edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=classic;endFill=1;strokeColor=#E24B4A;fontColor=#E24B4A;strokeWidth=2;fontSize=10;exitX=0;exitY=0.5;exitDx=0;exitDy=0;entryX=0.5;entryY=0;entryDx=0;entryDy=0;",
    "red_dashed": "edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=classic;endFill=1;strokeColor=#E24B4A;fontColor=#E24B4A;strokeWidth=2;dashed=1;dashPattern=8 8;fontSize=10;",
    "green": "edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;endArrow=classic;endFill=1;strokeColor=#2E7D32;fontColor=#2E7D32;strokeWidth=2;fontSize=10;",
}


class Builder:
    def __init__(self):
        self.mxfile = ET.Element("mxfile", {"host": "app.diagrams.net"})
        self.diagram = ET.SubElement(self.mxfile, "diagram", {"name": "Page-1", "id": "ecolens-layout"})
        self.model = ET.SubElement(
            self.diagram,
            "mxGraphModel",
            {
                "dx": "1800",
                "dy": "1100",
                "grid": "1",
                "gridSize": "10",
                "guides": "1",
                "tooltips": "1",
                "connect": "1",
                "arrows": "1",
                "fold": "1",
                "page": "1",
                "pageScale": "1",
                "pageWidth": "2050",
                "pageHeight": "1320",
                "math": "0",
                "shadow": "0",
            },
        )
        self.root = ET.SubElement(self.model, "root")
        ET.SubElement(self.root, "mxCell", {"id": "0"})
        ET.SubElement(self.root, "mxCell", {"id": "1", "parent": "0"})
        self.i = 1

    def nid(self, prefix="n"):
        self.i += 1
        return f"{prefix}{self.i}"

    def vertex(self, id_, value, style, x, y, w, h):
        cell = ET.SubElement(
            self.root,
            "mxCell",
            {"id": id_, "value": value, "style": style, "vertex": "1", "parent": "1"},
        )
        ET.SubElement(cell, "mxGeometry", {"x": str(x), "y": str(y), "width": str(w), "height": str(h), "as": "geometry"})
        return id_

    def edge(self, source, target, value, style="edge", points=None):
        cell = ET.SubElement(
            self.root,
            "mxCell",
            {
                "id": self.nid("e"),
                "value": value,
                "style": STYLE[style],
                "edge": "1",
                "parent": "1",
                "source": source,
                "target": target,
            },
        )
        geo = ET.SubElement(cell, "mxGeometry", {"relative": "1", "as": "geometry"})
        if points:
            arr = ET.SubElement(geo, "Array", {"as": "points"})
            for x, y in points:
                ET.SubElement(arr, "mxPoint", {"x": str(x), "y": str(y)})
        return cell

    def write(self):
        ET.indent(self.mxfile, space="  ")
        OUT.parent.mkdir(parents=True, exist_ok=True)
        ET.ElementTree(self.mxfile).write(OUT, encoding="utf-8", xml_declaration=True)
        print(f"wrote {OUT}")


def br(text: str) -> str:
    return html.escape(text).replace("\n", "<br>")


def main():
    b = Builder()

    # Boundaries first so they stay behind service icons.
    b.vertex("aws", "AWS Cloud", STYLE["aws_box"], 360, 170, 1450, 1050)
    b.vertex("lambdas", "AWS Lambda functions (6 services)", STYLE["lambda_box"], 650, 560, 820, 390)
    b.vertex("gcp", "GCP Cloud", STYLE["gcp_box"], 40, 620, 310, 320)

    # Client and auth.
    b.vertex("user", "End user", STYLE["user"], 980, 25, 120, 50)
    b.vertex("web", br("Web app (browser)\nReact SPA"), STYLE["web"], 960, 105, 160, 60)
    b.vertex("cognito", br("Amazon Cognito\nUser authentication (JWT + JWKS)"), AWS_ICON["cognito"], 1370, 270, 78, 78)
    b.vertex("apigw", br("Amazon API Gateway\nHTTP API + JWT authorizer"), AWS_ICON["apigw"], 980, 330, 78, 78)

    # AWS Lambda functions.
    b.vertex("upload", br("Upload service\npresigned PUT + dedup"), AWS_ICON["lambda"], 710, 650, 78, 78)
    b.vertex("view", br("View & download media\npresigned GET"), AWS_ICON["lambda"], 885, 650, 78, 78)
    b.vertex("subs", br("Manage subscriptions\nSNS filter policy"), AWS_ICON["lambda"], 1060, 650, 78, 78)
    b.vertex("ops", br("Delete & notify\ndelete S3 + publish"), AWS_ICON["lambda"], 1235, 650, 78, 78)
    b.vertex("process", br("AI image & video processing\nthumbnail / video 1fps / ML tags"), AWS_ICON["lambda"], 800, 820, 78, 78)
    b.vertex("infer", br("Query-by-image (AI inference)\nquery file not persisted"), AWS_ICON["lambda"], 1110, 820, 78, 78)

    # AWS storage and notification.
    b.vertex("s3o", br("Amazon S3\nOriginal media storage"), AWS_ICON["s3"], 650, 290, 78, 78)
    b.vertex("s3m", br("Amazon S3\nAI model storage"), AWS_ICON["s3"], 740, 1060, 78, 78)
    b.vertex("s3t", br("Amazon S3\nThumbnail storage + dedup/{md5}"), AWS_ICON["s3"], 1035, 1060, 78, 78)
    b.vertex("sns", br("Amazon SNS\nEmail notifications"), AWS_ICON["sns"], 1550, 700, 78, 78)
    b.vertex("email", "Subscriber<br>email", "rounded=1;whiteSpace=wrap;html=1;fillColor=#FFEAF1;strokeColor=#BC1356;fontSize=10;fontColor=#BC1356;", 1855, 715, 110, 50)

    # GCP services.
    b.vertex("fs", br("Cloud Firestore\nImage database (tags & URLs)"), GCP_ICON["firestore"], 80, 745, 84, 72)
    b.vertex("gcf", br("Cloud Functions\nSearch & data API"), GCP_ICON["functions"], 245, 745, 84, 72)

    # Legend.
    legend = br(
        "Legend\n"
        "arrow = initiator -> target; responses not drawn\n"
        "red = cross-cloud call\n"
        "dashed = JWT verify / read-only / helper\n"
        "1-7 = demo walkthrough order"
    )
    b.vertex("legend", legend, STYLE["legend"], 1490, 220, 330, 130)

    # Main flow and core supporting lines.
    b.edge("user", "web", "uses")
    b.edge("web", "cognito", "1. Login", "edge", [(1120, 135), (1410, 135)])
    b.edge("web", "apigw", "2. AWS API requests (signed in)")
    b.edge("apigw", "cognito", "verify JWT", "dashed", [(1190, 368)])
    b.edge("web", "s3o", "3. PUT file using presigned URL", "green", [(960, 265), (690, 265)])
    b.edge("s3o", "process", "4. New-file event", "edge", [(690, 470), (840, 470)])
    b.edge("process", "gcf", "", "red", [(650, 860), (520, 860), (520, 705), (290, 705)])
    b.vertex("save_label", br("5. Save tags & links\n(X-Internal-Key)"), STYLE["red_label"], 385, 695, 170, 34)
    b.edge("web", "gcf", "", "red_left", [(250, 135), (250, 705)])
    b.vertex("search_label", "6. Search / edit tags / delete", STYLE["red_label"], 365, 475, 205, 24)
    b.edge("gcf", "infer", "", "red", [(300, 975), (1145, 975)])
    b.vertex("infer_label", br("7. Search by image\n(X-Internal-Key)"), STYLE["red_label"], 565, 958, 170, 34)
    b.edge("gcf", "fs", "read / write / delete")

    # Keep only support lines that protect marks.
    b.edge("apigw", "upload", "", "edge", [(1019, 535), (749, 535)])
    b.edge("apigw", "view", "", "edge", [(1019, 535), (924, 535)])
    b.edge("apigw", "subs", "", "edge", [(1019, 535), (1099, 535)])
    b.edge("apigw", "ops", "", "edge", [(1019, 535), (1274, 535)])
    b.vertex("upload_route_label", br("presigned PUT\n+ dedup"), STYLE["small_label"], 670, 608, 145, 34)
    b.vertex("view_route_label", "presigned GET", STYLE["small_label"], 850, 614, 130, 24)
    b.vertex("subs_route_label", "subscriptions", STYLE["small_label"], 1025, 614, 130, 24)
    b.vertex("ops_route_label", "delete / notify", STYLE["small_label"], 1197, 614, 130, 24)
    b.edge("upload", "s3t", "read dedup/{md5}", "dashed", [(750, 985), (1075, 985)])
    b.edge("view", "s3o", "", "dashed", [(924, 545), (690, 545)])
    b.vertex("full_links_label", "issue full-size links", STYLE["small_label"], 650, 530, 150, 24)
    b.edge("view", "s3t", "issue thumbnail links", "dashed", [(924, 1000), (1075, 1000)])
    b.edge("subs", "sns", "set filter policy")
    b.edge("ops", "s3o", "", "edge", [(1274, 515), (690, 515)])
    b.vertex("delete_original_label", "delete original", STYLE["small_label"], 1140, 498, 120, 24)
    b.edge("ops", "s3t", "delete thumbnail", "edge", [(1274, 985), (1075, 985)])
    b.edge("ops", "sns", "publish")
    b.edge("process", "s3t", "write thumbnail", "edge", [(840, 1020), (1075, 1020)])
    b.edge("process", "s3m", "read model", "dashed", [(779, 990)])
    b.edge("process", "sns", "notify on upload", "edge", [(840, 780), (1589, 780)])
    b.edge("sns", "email", "email")
    b.edge("gcf", "apigw", "", "red", [(300, 430), (1019, 430)])
    b.vertex("gcp_api_label", br("delete / notify\n(forwards JWT)"), STYLE["red_label"], 580, 410, 160, 34)
    b.edge("gcf", "cognito", "", "red_dashed", [(300, 470), (1410, 470)])
    b.vertex("gcp_jwt_label", "verify JWT (JWKS)", STYLE["red_label"], 945, 455, 150, 24)

    b.write()


if __name__ == "__main__":
    main()
