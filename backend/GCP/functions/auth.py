import jwt
from flask import jsonify
from jwt import PyJWKClient
from utils import add_cors_headers


COGNITO_REGION = "us-east-1"
COGNITO_USER_POOL_ID = "us-east-1_TaE6LNK4o"
COGNITO_APP_CLIENT_ID = "ru3vqmbc34dohpjrcqjfh7heu"

COGNITO_ISSUER = (
    f"https://cognito-idp.{COGNITO_REGION}.amazonaws.com/"
    f"{COGNITO_USER_POOL_ID}"
)

JWKS_URL = f"{COGNITO_ISSUER}/.well-known/jwks.json"
_jwks_client = PyJWKClient(JWKS_URL)


def unauthorized(message="Unauthorized"):
    response = jsonify({"error": message})
    response.status_code = 401
    return add_cors_headers(response)


def require_auth(request):
    auth_header = request.headers.get("Authorization", "")

    if not auth_header.startswith("Bearer "):
        return unauthorized("Missing Bearer token")

    token = auth_header.split(" ", 1)[1]

    try:
        signing_key = _jwks_client.get_signing_key_from_jwt(token)

        jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            audience=COGNITO_APP_CLIENT_ID,
            issuer=COGNITO_ISSUER,
        )

        return None

    except Exception as e:
        return unauthorized(f"Invalid token: {str(e)}")