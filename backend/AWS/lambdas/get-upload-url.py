import os
import json
import boto3
import uuid
from datetime import datetime

s3 = boto3.client('s3')

# Bucket name comes from an env var so each deployment can set its own
UPLOAD_BUCKET = os.environ.get('UPLOAD_BUCKET', 'ecolens-uploads-jwan-2026')


def lambda_handler(event, context):
    try:
        body = json.loads(event.get('body', '{}'))
        filename = body.get('filename')
        content_type = body.get('contentType', 'application/octet-stream')

        if not filename:
            return error_response(400, 'filename is required')

        # Use UTC + UUID prefix to avoid collisions
        now = datetime.utcnow()
        key = f"uploads/{now.year}/{now.month:02d}/{now.day:02d}/{uuid.uuid4()}-{filename}"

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