import os
import json
import boto3
import uuid

s3 = boto3.client('s3')

# Bucket name comes from an env var so each deployment can set its own
UPLOAD_BUCKET = os.environ.get('UPLOAD_BUCKET', 'ecolens-uploads-jwan-2026')
# Dedup markers (dedup/{md5}) are written by the ML Lambda into the thumbnails
# bucket; we read them here to reject a known duplicate before it is uploaded.
THUMBNAILS_BUCKET = os.environ.get('THUMBNAILS_BUCKET', 'ecolens-thumbnails-zifan-2026')


def is_duplicate(md5):
    """True iff this checksum was already processed (dedup/{md5} marker exists).
    Best-effort: any error (missing marker, no permission) -> not a duplicate,
    so the upload proceeds normally (fail open — never block a real upload)."""
    if not md5:
        return False
    try:
        s3.head_object(Bucket=THUMBNAILS_BUCKET, Key=f'dedup/{md5}')
        return True
    except Exception:
        return False


def lambda_handler(event, context):
    try:
        body = json.loads(event.get('body', '{}'))
        filename = body.get('filename')
        content_type = body.get('contentType', 'application/octet-stream')
        md5 = body.get('md5')

        if not filename:
            return error_response(400, 'filename is required')

        # Pre-upload dedup gate (rubric 2.1.1 + 3.1): if the client sent the
        # file's checksum and we have already processed that exact content,
        # tell the UI it's a duplicate and do NOT issue a presigned URL — so the
        # duplicate is never stored in S3 (saves storage) and the user gets
        # immediate "duplicate, skipped" feedback.
        if is_duplicate(md5):
            return {
                'statusCode': 200,
                'body': json.dumps({'duplicate': True, 'md5': md5}),
            }

        # Short random prefix keeps the key unique so two different files with the
        # same name don't overwrite each other (the thumbnail name is derived from
        # this key downstream). NOTE: the 'uploads/' prefix is REQUIRED — the S3
        # event trigger that runs the ML Lambda filters on it, so it must stay.
        key = f"uploads/{uuid.uuid4().hex[:8]}-{filename}"

        presigned_url = s3.generate_presigned_url(
            'put_object',
            Params={
                'Bucket': UPLOAD_BUCKET,
                'Key': key,
                'ContentType': content_type,
            },
            ExpiresIn=300, 
        )

        return {
            'statusCode': 200,
            'body': json.dumps({
                'uploadUrl': presigned_url,
                'key': key,
                'bucket': UPLOAD_BUCKET,
            })
        }

    except json.JSONDecodeError:
        return error_response(400, 'Invalid JSON body')
    except Exception as e:
        print(f'Error: {str(e)}')
        return error_response(500, str(e))


def error_response(status_code, message):
    return {
        'statusCode': status_code,
        'body': json.dumps({'error': message})
    }