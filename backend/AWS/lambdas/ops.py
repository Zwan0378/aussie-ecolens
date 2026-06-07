import os
import json
import base64
import boto3
from urllib.parse import unquote

# Lightweight AWS-side "media ops" function: S3 delete + SNS notify. These need
# NO ML model, so they live here instead of riding on the heavy ML container
# (ecolens-process-image). Reached via the shared API Gateway (ecolens-api) on the
# POST /ops route, gated by the Cognito JWT authorizer — the GCP backend forwards
# the end-user's token. Auth is therefore enforced at the gateway (exactly like
# upload-url / subscriptions / media-url), so this function does no in-code auth
# and there is NO public Function URL.
s3 = boto3.client('s3')
sns = boto3.client('sns')

THUMBNAILS_BUCKET = os.environ.get('THUMBNAILS_BUCKET', 'ecolens-thumbnails-jwan-2026')
# Env-only: no hardcoded account id (an ARN embeds the AWS account, which differs
# per deployment). delete needs no SNS; the notify path guards on this below.
SNS_TOPIC_ARN = os.environ.get('SNS_TOPIC_ARN')
# Shared GCP<->AWS service secret. /ops only trusts callers that present it (the
# GCP backend), so an authenticated end-user can't call /ops directly and bypass
# GCP's owner/editor checks. Same key as B<->GCP ingest/inference.
INTERNAL_API_KEY = os.environ.get('INTERNAL_API_KEY')


def _resp(status, body):
    return {'statusCode': status, 'headers': {'Content-Type': 'application/json'}, 'body': json.dumps(body)}


def _parse_s3_url(url):
    """https://{bucket}.s3[.region].amazonaws.com/{key} -> (bucket, key)."""
    if not url or '://' not in url:
        return None, None
    host, _, key = url.split('://', 1)[1].partition('/')
    if '.s3' not in host:
        return None, None
    bucket = host.split('.s3', 1)[0]
    key = unquote(key)
    return (bucket or None), (key or None)


def handle_delete(data):
    """Delete S3 objects (full images + thumbnails) for the given URLs, and clear
    the dedup marker dedup/{md5} for each, so a delete truly removes the file from
    storage and the dedup ledger (rubric 2.3.2). Idempotent + best-effort."""
    deleted = []
    for url in (data.get('urls') or []):
        bucket, key = _parse_s3_url(url)
        if not bucket or not key:
            continue
        try:
            s3.delete_object(Bucket=bucket, Key=key)
            deleted.append(key)
        except Exception as e:
            print(f'Failed to delete s3://{bucket}/{key}: {e}')
    for md5 in (data.get('md5s') or []):
        marker = f'dedup/{md5}'
        try:
            s3.delete_object(Bucket=THUMBNAILS_BUCKET, Key=marker)
            deleted.append(marker)
        except Exception as e:
            print(f'Failed to delete dedup marker {marker}: {e}')
    return _resp(200, {'deleted': deleted, 'count': len(deleted)})


def handle_notify(data):
    """Publish SNS email notifications for species manually added via tag-edit
    (spec 4.4 "added or updated"). Per-species SNS FilterPolicy decides who is
    actually emailed, so we publish every added species unconditionally."""
    if not SNS_TOPIC_ARN:
        print('SNS_TOPIC_ARN not set — skipping notify')
        return _resp(503, {'error': 'notifications not configured'})
    species = data.get('species') or []
    ref = data.get('ref') or 'an existing file'
    seen = set()
    published = []
    for sp in species:
        if not sp or sp in seen:
            continue
        seen.add(sp)
        try:
            sns.publish(
                TopicArn=SNS_TOPIC_ARN,
                Subject=f'Tag added: {sp}',
                Message=f'The species "{sp}" was added to {ref} in EcoLens.',
                MessageAttributes={'species': {'DataType': 'String', 'StringValue': sp}},
            )
            published.append(sp)
        except Exception as e:
            print(f'Failed to publish notification for {sp}: {e}')
    print(f'notify: requested={species} published={published}')
    return _resp(200, {'notified': published, 'count': len(published)})


def lambda_handler(event, context):
    # Two layers: (1) the API Gateway Cognito authorizer authenticates the caller;
    # (2) this in-code shared-secret check ensures only the GCP backend (which has
    # already enforced the owner/editor check) can actually invoke /ops. Without
    # it, any authenticated user could call /ops directly and delete / notify on
    # resources they don't own. Fail-closed: no key configured -> reject.
    headers = event.get('headers') or {}
    provided = headers.get('x-internal-key') or headers.get('X-Internal-Key')
    if not INTERNAL_API_KEY or provided != INTERNAL_API_KEY:
        return _resp(403, {'error': 'forbidden'})

    raw = event.get('body') or ''
    if event.get('isBase64Encoded'):
        raw = base64.b64decode(raw).decode('utf-8')
    try:
        data = json.loads(raw) if raw else {}
    except Exception:
        data = {}

    action = data.get('action')
    print(f'ops: action={action}')
    if action == 'delete':
        return handle_delete(data)
    if action == 'notify':
        return handle_notify(data)
    return _resp(400, {'error': 'unknown action'})
