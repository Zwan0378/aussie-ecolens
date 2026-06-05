import os
import json
import boto3
from urllib.parse import urlparse, unquote

s3 = boto3.client('s3')

# Only these buckets may ever be presigned — an app-layer allowlist on top of the
# function's least-privilege IAM role (which only has s3:GetObject on these two).
ALLOWED_BUCKETS = set(
    b.strip() for b in os.environ.get(
        'ALLOWED_BUCKETS',
        'ecolens-uploads-jwan-2026,ecolens-thumbnails-jwan-2026',
    ).split(',') if b.strip()
)
EXPIRES = int(os.environ.get('PRESIGN_EXPIRES', '3600'))  # seconds

CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Allow-Methods': 'POST,OPTIONS',
}


def _response(status, body):
    return {'statusCode': status, 'headers': CORS_HEADERS, 'body': json.dumps(body)}


def _bucket_key(value):
    """Accept either a stored S3 URL (virtual-hosted or path style) or a
    {"bucket","key"} pair; return (bucket, key) — bucket/key may be None."""
    if isinstance(value, dict):
        return value.get('bucket'), value.get('key')
    if not isinstance(value, str) or not value:
        return None, None
    p = urlparse(value)
    host = p.netloc
    key = unquote(p.path.lstrip('/'))
    if '.s3' in host:                      # bucket.s3[.region].amazonaws.com/key
        return host.split('.s3')[0], key
    if host.startswith('s3') and key:      # s3[.region].amazonaws.com/bucket/key
        parts = key.split('/', 1)
        return parts[0], (parts[1] if len(parts) > 1 else '')
    return None, None


def _presign(value):
    bucket, key = _bucket_key(value)
    if not bucket or not key or bucket not in ALLOWED_BUCKETS:
        return None
    return s3.generate_presigned_url(
        'get_object',
        Params={'Bucket': bucket, 'Key': key},
        ExpiresIn=EXPIRES,
    )


def lambda_handler(event, context):
    method = event.get('requestContext', {}).get('http', {}).get('method', '')
    if method == 'OPTIONS':
        return _response(200, {})

    try:
        body = json.loads(event.get('body') or '{}')
    except json.JSONDecodeError:
        return _response(400, {'error': 'Invalid JSON body'})

    # Batch: {"urls": [...]} -> {"urls": {stableUrl: presignedUrl}} (skips not-allowed)
    if isinstance(body.get('urls'), list):
        out = {}
        for v in body['urls']:
            ps = _presign(v)
            if ps and isinstance(v, str):
                out[v] = ps
        return _response(200, {'urls': out})

    # Single: {"url": "..."} or {"bucket","key"} -> {"url": presignedUrl}
    ps = _presign(body.get('url') or body)
    if not ps:
        return _response(400, {'error': 'Unknown or not-allowed object'})
    return _response(200, {'url': ps})
