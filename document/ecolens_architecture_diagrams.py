import os
os.environ['PATH'] = r'C:\tmp\graphviz\Graphviz-12.2.1-win64\bin' + os.pathsep + os.environ.get('PATH', '')

from diagrams import Diagram, Cluster, Edge
from diagrams.aws.security import Cognito
from diagrams.aws.network import APIGateway
from diagrams.aws.compute import Lambda
from diagrams.aws.storage import S3
from diagrams.aws.integration import SNS
from diagrams.gcp.compute import Functions
from diagrams.gcp.database import Firestore
from diagrams.onprem.client import User, Users
from diagrams.programming.framework import React

# Arrow = initiating side -> target (request / event / write / notify); responses NOT drawn.
#   RED    = cross-cloud call (AWS <-> GCP)
#   dashed = JWT verification or read-only / helper access
RED = "#E24B4A"
OUT = "C:/Users/xijia/Desktop/FIT5225_A2/document/ecolens_architecture_diagrams"

graph_attr = {"fontsize": "22", "labelloc": "t", "nodesep": "0.6",
              "ranksep": "1.4", "pad": "1.0", "bgcolor": "white", "splines": "spline",
              "dpi": "300"}
edge_attr = {"fontsize": "12"}
node_attr = {"fontsize": "12"}

LEGEND = (
    '<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="3" CELLPADDING="3" BGCOLOR="white">'
    '<TR><TD COLSPAN="2"><B>Legend</B></TD></TR>'
    '<TR><TD COLSPAN="2" ALIGN="LEFT">arrow = initiating side &#8594; target (request /'
    '<BR ALIGN="LEFT"/>event / write / notify); responses not drawn</TD></TR>'
    '<TR><TD BGCOLOR="' + RED + '" WIDTH="22"> </TD>'
    '<TD ALIGN="LEFT">red = cross-cloud call (AWS &#8596; GCP)</TD></TR>'
    '<TR><TD COLSPAN="2" ALIGN="LEFT">dashed = JWT verification or'
    '<BR ALIGN="LEFT"/>read-only / helper access</TD></TR>'
    '<TR><TD COLSPAN="2" ALIGN="LEFT"><B>1&#8211;7</B> = demo walkthrough order</TD></TR>'
    '</TABLE>>'
)

with Diagram("Aussie EcoLens - Cloud Solution Architecture Diagram (C4 container-level view)",
             filename=OUT, outformat="png", direction="LR",
             show=False, graph_attr=graph_attr, edge_attr=edge_attr, node_attr=node_attr) as d:

    user = User("End user")
    spa = React("Web app (browser)\nReact SPA")

    with Cluster("AWS Cloud"):
        cog = Cognito("Amazon Cognito\nUser authentication (JWT + JWKS)")
        apigw = APIGateway("Amazon API Gateway\nHTTP API + JWT authorizer")
        sns = SNS("Amazon SNS\nPer-species email notifications")
        s3u = S3("Amazon S3\nOriginal media storage")
        s3t = S3("Amazon S3\nThumbnail storage (+ dedup markers)")
        s3m = S3("Amazon S3\nAI model storage (env-swappable)")

        with Cluster("AWS Lambda functions"):
            la = Lambda("Upload service\npresigned PUT + dedup")
            lv = Lambda("View & download media\npresigned GET")
            lsub = Lambda("Manage subscriptions\nSNS filter policy")
            lops = Lambda("Delete & notify\ndelete S3 + publish")
            lproc = Lambda("AI image & video processing\nthumbnail / video 1fps / ML tags")
            linf = Lambda("Query-by-image (AI inference)\nquery file not persisted")

    with Cluster("GCP Cloud"):
        gcf = Functions("Cloud Functions\nSearch & data API")
        fs = Firestore("Cloud Firestore\nTags + URLs metadata DB")

    email = Users("Subscriber email")

    # --- main flow 1-7 ---
    user >> Edge(label="uses") >> spa
    spa >> Edge(label="1. Login") >> cog
    spa >> Edge(label="2. AWS API requests (signed in)") >> apigw
    spa >> Edge(label="3. PUT file using presigned URL") >> s3u
    s3u >> Edge(label="4. New-file event") >> lproc
    lproc >> Edge(label="5. Save tags & links (X-Internal-Key)", color=RED, penwidth="2.0") >> gcf
    spa >> Edge(label="6. Search / edit tags / delete") >> gcf
    gcf >> Edge(label="7. Search by image (X-Internal-Key)", color=RED, constraint="false") >> linf

    # --- API Gateway: verify JWT + invoke the 4 request Lambdas ---
    apigw >> Edge(label="verify JWT", style="dashed", constraint="false") >> cog
    apigw >> Edge(label="request presigned PUT URL + dedup") >> la
    apigw >> Edge(label="request presigned GET") >> lv
    apigw >> Edge(label="manage subscriptions") >> lsub
    apigw >> Edge(label="delete / notify") >> lops

    # --- upload dedup gate (NO file bytes pass through the Lambda) ---
    la >> Edge(label="read dedup/{md5} marker", style="dashed") >> s3t

    # --- Lambdas -> storage / SNS ---
    lv >> Edge(label="issue view links", style="dashed") >> s3u
    lv >> Edge(label="issue view links", style="dashed") >> s3t
    lsub >> Edge(label="set subscription / filter") >> sns
    lops >> Edge(label="delete original") >> s3u
    lops >> Edge(label="delete thumbnail") >> s3t
    lops >> Edge(label="notify on tag-add") >> sns
    lproc >> Edge(label="write thumbnail") >> s3t
    lproc >> Edge(label="read model", style="dashed") >> s3m
    lproc >> Edge(label="notify on upload") >> sns
    sns >> Edge(label="email") >> email

    # --- GCP internal + cross-cloud (red) ---
    gcf >> Edge(label="read / write / delete metadata") >> fs
    gcf >> Edge(label="delete / notify (forwards JWT)", color=RED, constraint="false") >> apigw
    gcf >> Edge(label="verify JWT (JWKS)", color=RED, style="dashed", constraint="false") >> cog

    # --- legend (anchored bottom-right near Firestore) ---
    d.dot.node("legend", label=LEGEND, shape="plaintext", margin="0")
    d.dot.edge(fs._id, "legend", style="invis")

print("done ->", OUT + ".png")
