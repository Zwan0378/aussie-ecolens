import os

os.environ["PATH"] = (
    r"C:\tmp\graphviz\Graphviz-12.2.1-win64\bin"
    + os.pathsep
    + os.environ.get("PATH", "")
)

from diagrams import Cluster, Diagram, Edge
from diagrams.aws.compute import Lambda
from diagrams.aws.integration import SNS
from diagrams.aws.network import APIGateway
from diagrams.aws.security import Cognito
from diagrams.aws.storage import S3
from diagrams.gcp.compute import Functions
from diagrams.gcp.database import Firestore
from diagrams.onprem.client import User, Users
from diagrams.programming.framework import React


OUT = r"C:\Users\xijia\Desktop\FIT5225_A2\doc\ecolens_architecture_flow_clean"
RED = "#D94343"
BLUE = "#2F67D8"
GREEN = "#2E7D32"
GRAY = "#64748B"

graph_attr = {
    "fontsize": "22",
    "labelloc": "t",
    "nodesep": "0.9",
    "ranksep": "1.2",
    "pad": "0.65",
    "bgcolor": "white",
    "splines": "ortho",
    "dpi": "300",
}
edge_attr = {"fontsize": "11", "color": GRAY, "fontcolor": "#334155"}
node_attr = {"fontsize": "12"}

LEGEND = (
    "Legend\\n"
    "arrow = initiator -> target; responses not drawn\\n"
    "red = cross-cloud call\\n"
    "dashed = JWT verify / read-only / helper\\n"
    "1-7 = demo order"
)

with Diagram(
    "Aussie EcoLens - Cloud Solution Architecture Diagram (C4 container-level view)",
    filename=OUT,
    outformat="png",
    show=False,
    direction="LR",
    graph_attr=graph_attr,
    edge_attr=edge_attr,
    node_attr=node_attr,
) as d:
    user = User("End user")
    spa = React("Web app (browser)\nReact SPA")

    with Cluster("AWS Cloud", direction="LR"):
        cognito = Cognito("Amazon Cognito\nUser auth\nJWT + JWKS")
        apigw = APIGateway("Amazon API Gateway\nHTTP API\nJWT authorizer")

        with Cluster("AWS Lambda functions", direction="TB"):
            upload = Lambda("Upload service\npresigned PUT\n+ checksum dedup")
            view = Lambda("View & download media\npresigned GET")
            subs = Lambda("Manage subscriptions\nSNS filter policy")
            ops = Lambda("Delete & notify\ndelete S3 + publish")
            process = Lambda("AI image & video processing\nthumbnail / video 1fps\nML tags")
            infer = Lambda("Query-by-image\nAI inference\nnot persisted")

        s3_original = S3("Amazon S3\nOriginal media\nprivate full-size")
        s3_thumb = S3("Amazon S3\nThumbnails\npreviews + dedup/{md5}")
        s3_model = S3("Amazon S3\nAI model\nenv-swappable")
        sns = SNS("Amazon SNS\nPer-species email")

    with Cluster("GCP Cloud", direction="LR"):
        gcp_api = Functions("Cloud Functions\nSearch & data API\nqueries / edit / delete")
        firestore = Firestore("Cloud Firestore\nTags + URLs DB")

    email = Users("Subscriber email")

    # Main path.
    user >> Edge(label="uses") >> spa
    spa >> Edge(label="1. Login") >> cognito
    spa >> Edge(label="2. AWS API requests\n(signed in)") >> apigw
    apigw >> Edge(label="request presigned PUT URL\n+ checksum dedup") >> upload
    upload >> Edge(label="read dedup/{md5} marker", style="dashed") >> s3_thumb
    spa >> Edge(label="3. PUT file using\npresigned URL", color=GREEN, fontcolor=GREEN, penwidth="2") >> s3_original
    s3_original >> Edge(label="4. New-file event") >> process
    process >> Edge(label="5. Save tags + URLs\nX-Internal-Key", color=RED, fontcolor=RED, penwidth="2") >> gcp_api
    spa >> Edge(label="6. Search / edit / delete", color=BLUE, fontcolor=BLUE, constraint="false") >> gcp_api
    gcp_api >> Edge(label="7. Search by image\nX-Internal-Key", color=RED, fontcolor=RED, penwidth="2", constraint="false") >> infer

    # Security and core supporting paths.
    apigw >> Edge(label="verify JWT", style="dashed") >> cognito
    gcp_api >> Edge(label="verify JWT (JWKS)", color=RED, fontcolor=RED, style="dashed", constraint="false") >> cognito
    gcp_api >> Edge(label="read / write / delete") >> firestore

    process >> Edge(label="write thumbnail") >> s3_thumb
    process >> Edge(label="read model", style="dashed") >> s3_model
    process >> Edge(label="notify on upload") >> sns

    apigw >> Edge(label="request presigned GET") >> view
    view >> Edge(label="issue view links", style="dashed") >> s3_original
    view >> Edge(label="issue view links", style="dashed") >> s3_thumb

    apigw >> Edge(label="manage subscriptions") >> subs
    subs >> Edge(label="set filter policy") >> sns

    gcp_api >> Edge(label="delete / notify\nforwards JWT", color=RED, fontcolor=RED, penwidth="2", constraint="false") >> apigw
    apigw >> Edge(label="delete / notify") >> ops
    ops >> Edge(label="delete original") >> s3_original
    ops >> Edge(label="delete thumbnail") >> s3_thumb
    ops >> Edge(label="notify on tag-add") >> sns

    sns >> Edge(label="email") >> email

    d.dot.node("legend", label=LEGEND, shape="box", margin="0.12", fontsize="13")
    d.dot.edge(firestore._id, "legend", style="invis")

print(f"generated {OUT}.png")
