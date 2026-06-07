import json
import os
import boto3

# Required: the SNS topic this function manages subscriptions on. No hardcoded
# default — an ARN embeds the AWS account id (which differs per deployment), so a
# stale default would silently target the wrong account. Fail fast if it is unset.
SNS_TOPIC_ARN = os.environ.get('SNS_TOPIC_ARN')
if not SNS_TOPIC_ARN:
    raise RuntimeError('SNS_TOPIC_ARN environment variable is required')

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
        # '__none__' is the "match nothing" sentinel written when the user clears
        # all tags (silenced but still subscribed) — never surface it as a followed
        # species, or the UI would render a "__none__" chip.
        return [s for s in policy.get('species', []) if s != '__none__']
    except Exception:
        return []


def handle_get(email):
    arn = find_subscription(email)
    if arn is None or arn == 'PendingConfirmation':
        return _response(200, {'tags': [], 'pending': arn == 'PendingConfirmation',
                               'subscribed': False})
    species = get_subscribed_species(arn)
    # subscribed=True even with zero tags: the user may have cleared all species
    # (silenced via the __none__ sentinel) yet still hold a confirmed subscription.
    # The UI needs this to decide whether to offer "turn off all notifications".
    return _response(200, {'tags': species, 'pending': False, 'subscribed': True})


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


def handle_unsubscribe(email):
    """Global opt-out: delete the user's SNS email subscription entirely. This is
    the channel-level unsubscribe (CAN-SPAM / GDPR style), distinct from clearing
    tags — which only silences delivery via a '__none__' FilterPolicy while keeping
    the confirmed subscription. Idempotent: no subscription, or an unconfirmed
    pending one (no real ARN to delete; it auto-expires), -> already unsubscribed."""
    arn = find_subscription(email)
    if arn in (None, 'PendingConfirmation'):
        return _response(200, {'success': True, 'subscribed': False, 'tags': []})
    sns.unsubscribe(SubscriptionArn=arn)
    return _response(200, {'success': True, 'subscribed': False, 'tags': []})


def lambda_handler(event, context):
    method = event.get('requestContext', {}).get('http', {}).get('method', '')
    if method == 'OPTIONS':
        return _response(200, {})

    try:
        # Identity comes from the API Gateway-VERIFIED Cognito ID token, NOT the
        # request body — otherwise any authenticated user could pass someone else's
        # email and read / modify / unsubscribe their subscription (IDOR). The
        # frontend may still include email in the body; it is ignored here.
        claims = (event.get('requestContext', {}).get('authorizer', {})
                       .get('jwt', {}).get('claims', {}))
        email = claims.get('email')
        if not email:
            return _response(401, {'error': 'no verified email in token'})

        body = json.loads(event.get('body') or '{}')
        action = body.get('action')

        if action == 'get':
            return handle_get(email)
        elif action == 'update':
            tags = body.get('tags', [])
            return handle_update(email, tags)
        elif action == 'unsubscribe':
            return handle_unsubscribe(email)
        else:
            return _response(400, {'error': 'invalid action'})

    except Exception as e:
        print(f'Error: {str(e)}')
        return _response(500, {'error': str(e)})
