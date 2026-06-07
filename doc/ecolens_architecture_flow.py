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


# Arrow = initiating side -> target; responses / returned data are not drawn.
# Red = cross-cloud call. Dashed = JWT verification or read-only/helper access.
RED = "#E24B4A"
OUT = r"C:\Users\xijia\Desktop\FIT5225_A2\doc\ecolens_architecture_flow"

graph_attr = {
    "fontsize": "22",
    "labelloc": "t",
    "nodesep": "0.6",
    "ranksep": "1.35",
    "pad": "1.0",
    "bgcolor": "white",
    "splines": "spline",
    "dpi": "300",
}
edge_attr = {"fontsize": "12"}
node_attr = {"fontsize": "12"}

LEGEND = (
    '<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="3" CELLPADDING="3" BGCOLOR="white">'
    '<TR><TD COLSPAN="2"><B>Legend</B></TD></TR>'
    '<TR><TD COLSPAN="2" ALIGN="LEFT">arrow = initiating side &#8594; target'
    '<BR ALIGN="LEFT"/>responses / returned data are not drawn</TD></TR>'
    '<TR><TD BGCOLOR="' + RED + '" WIDTH="22"> </TD>'
    '<TD ALIGN="LEFT">red = cross-cloud call</TD></TR>'
    '<TR><TD COLSPAN="2" ALIGN="LEFT">dashed = JWT verification or'
    '<BR ALIGN="LEFT"/>read-only / helper access</TD></TR>'
    '<TR><TD COLSPAN="2" ALIGN="LEFT"><B>1&#8211;7</B> = demo walkthrough order</TD></TR>'
    "</TABLE>>"
)

with Diagram(
    "Aussie EcoLens - Cloud Solution Architecture Diagram (C4 container-level view)",
    filename=OUT,
    outformat="png",
    direction="LR",
    show=False,
    graph_attr=graph_attr,
    edge_attr=edge_attr,
    node_attr=node_attr,
) as d:
    user = User("End user")
    spa = React("Web app (browser)\nReact SPA")

    with Cluster("AWS Cloud"):
        cognito = Cognito("Amazon Cognito\nUser authentication\nJWT + JWKS")
        apigw = APIGateway("Amazon API Gateway\nHTTP API\nJWT authorizer")
        sns = SNS("Amazon SNS\nPer-species email\nnotifications")
        s3_original = S3("Amazon S3\nOriginal media storage\nprivate raw/full-size")
        s3_thumb = S3("Amazon S3\nThumbnail storage\npreviews + dedup/{md5}")
        s3_model = S3("Amazon S3\nAI model storage\nenv-swappable model")

        with Cluster("AWS Lambda functions"):
            upload = Lambda("Upload service\npresigned PUT\n+ checksum dedup")
            view = Lambda("View & download media\npresigned GET")
            subs = Lambda("Manage subscriptions\nSNS filter policy")
            ops = Lambda("Delete & notify\ndelete S3 + publish")
            process = Lambda("AI image & video processing\nthumbnail / video 1fps\nML tags")
            infer = Lambda("Query-by-image\nAI inference\nquery file not persisted")

    with Cluster("GCP Cloud"):
        gcp_api = Functions("Cloud Functions\nSearch & data API\nqueries / tag edit / delete")
        firestore = Firestore("Cloud Firestore\nTags + URLs\nmetadata DB")

    email = Users("Subscriber email")

    # Main walkthrough flow.
    user >> Edge(label="uses") >> spa
    spa >> Edge(label="1. Login") >> cognito
    spa >> Edge(label="2. AWS API requests\n(signed in)") >> apigw
    spa >> Edge(label="3. PUT file using\npresigned URL") >> s3_original
    s3_original >> Edge(label="4. New-file event") >> process
    process >> Edge(label="5. Save tags & links\n(X-Internal-Key)", color=RED, penwidth="2.0") >> gcp_api
    spa >> Edge(label="6. Search / edit tags / delete") >> gcp_api
    gcp_api >> Edge(
        label="7. Search by image\n(X-Internal-Key)",
        color=RED,
        penwidth="2.0",
        constraint="false",
    ) >> infer

    # Authentication and AWS route invokes.
    apigw >> Edge(label="verify JWT", style="dashed", constraint="false") >> cognito
    apigw >> Edge(label="request presigned PUT URL\n+ checksum dedup") >> upload
    apigw >> Edge(label="request presigned GET") >> view
    apigw >> Edge(label="manage subscriptions") >> subs
    apigw >> Edge(label="delete / notify") >> ops

    # Upload dedup gate. No file bytes pass through the Upload service.
    upload >> Edge(label="read dedup/{md5} marker", style="dashed") >> s3_thumb

    # AWS storage, model and notification paths.
    view >> Edge(label="issue view links", style="dashed") >> s3_original
    view >> Edge(label="issue view links", style="dashed") >> s3_thumb
    subs >> Edge(label="set subscription / filter") >> sns
    ops >> Edge(label="delete original") >> s3_original
    ops >> Edge(label="delete thumbnail") >> s3_thumb
    ops >> Edge(label="notify on tag-add") >> sns
    process >> Edge(label="write thumbnail") >> s3_thumb
    process >> Edge(label="read model", style="dashed") >> s3_model
    process >> Edge(label="notify on upload") >> sns
    sns >> Edge(label="email") >> email

    # GCP metadata and cross-cloud security paths.
    gcp_api >> Edge(label="read / write / delete metadata") >> firestore
    gcp_api >> Edge(
        label="delete / notify\n(forwards JWT)",
        color=RED,
        penwidth="2.0",
        constraint="false",
    ) >> apigw
    gcp_api >> Edge(
        label="verify JWT (JWKS)",
        color=RED,
        style="dashed",
        constraint="false",
    ) >> cognito

    d.dot.node("legend", label=LEGEND, shape="plaintext", margin="0")
    d.dot.edge(firestore._id, "legend", style="invis")

print(f"generated {OUT}.png")
