import json
import os
import boto3

SNS_TOPIC_ARN = os.environ.get('SNS_TOPIC_ARN', 'arn:aws:sns:us-east-1:162923527008:ecolens-notifications')

sns = boto3.client('sns')

# CORS is handled by the Lambda Function URL config (AllowOrigins/Headers/Methods).
# Responses must NOT also set their own Access-Control-* headers: if both the code
# and the Function URL set Access-Control-Allow-Origin, the browser sees a duplicate
# value and rejects the response. Same pattern as the upload Lambda, which works.


def _response(status, body):
    return {
        'statusCode': status,
        'body': json.dumps(body),
    }


def find_subscription(email):
    paginator = sns.get_paginator('list_subscriptions_by_topic')
    for page in paginator.paginate(TopicArn=SNS_TOPIC_ARN):
        for sub in page['Subscriptions']:
            if sub['Protocol'] == 'email' and sub['Endpoint'] == email:
                return sub['SubscriptionArn']
    return None


def get_subscribed_species(subscription_arn):
    if subscription_arn in ('PendingConfirmation', None):
        return []
    attrs = sns.get_subscription_attributes(SubscriptionArn=subscription_arn)
    policy_str = attrs['Attributes'].get('FilterPolicy', '')
    if not policy_str:
        return []
    try:
        policy = json.loads(policy_str)
        return policy.get('species', [])
    except Exception:
        return []


def handle_get(email):
    arn = find_subscription(email)
    if arn is None or arn == 'PendingConfirmation':
        return _response(200, {'tags': [], 'pending': arn == 'PendingConfirmation'})
    species = get_subscribed_species(arn)
    return _response(200, {'tags': species, 'pending': False})


def handle_update(email, tags):
    arn = find_subscription(email)
    filter_policy = json.dumps({'species': tags}) if tags else json.dumps({'species': ['__none__']})

    if arn is None:
        sub = sns.subscribe(
            TopicArn=SNS_TOPIC_ARN,
            Protocol='email',
            Endpoint=email,
            Attributes={'FilterPolicy': filter_policy},
            ReturnSubscriptionArn=True,
        )
        return _response(200, {'success': True, 'tags': tags, 'pending': True})

    if arn == 'PendingConfirmation':
        return _response(200, {'success': True, 'tags': tags, 'pending': True,
                               'message': 'Please confirm your email subscription first.'})

    sns.set_subscription_attributes(
        SubscriptionArn=arn,
        AttributeName='FilterPolicy',
        AttributeValue=filter_policy,
    )
    return _response(200, {'success': True, 'tags': tags, 'pending': False})


def lambda_handler(event, context):
    method = event.get('requestContext', {}).get('http', {}).get('method', '')
    if method == 'OPTIONS':
        return _response(200, {})

    try:
        body = json.loads(event.get('body') or '{}')
        action = body.get('action')
        email = body.get('email')

        if not email:
            return _response(400, {'error': 'email is required'})

        if action == 'get':
            return handle_get(email)
        elif action == 'update':
            tags = body.get('tags', [])
            return handle_update(email, tags)
        else:
            return _response(400, {'error': 'invalid action'})

    except Exception as e:
        print(f'Error: {str(e)}')
        return _response(500, {'error': str(e)})
