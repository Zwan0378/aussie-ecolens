import os
import jwt
from flask import jsonify
from jwt import PyJWKClient
from utils import add_cors_headers


COGNITO_REGION = os.environ.get("COGNITO_REGION", "us-east-1")

# Accept tokens from one OR MORE Cognito user pools.
# Format: comma-separated "poolId:appClientId" pairs.
# Default includes the original (zifan) pool AND jwan's self-deployed pool,
# so every teammate's login works without breaking anyone else.
# Override with the COGNITO_POOLS env var if needed.
_DEFAULT_POOLS = (
    "us-east-1_TaE6LNK4o:ru3vqmbc34dohpjrcqjfh7heu,"
    "us-east-1_wmfn95TxB:lu7v8dfekuac237l4ad202m9i"
)
_POOLS_RAW = os.environ.get("COGNITO_POOLS", _DEFAULT_POOLS)

# Pre-build a verifier for each configured pool.
_PROVIDERS = []
for _entry in _POOLS_RAW.split(","):
    _entry = _entry.strip()
    if not _entry:
        continue
    _pool_id, _, _client_id = _entry.partition(":")
    _issuer = f"https://cognito-idp.{COGNITO_REGION}.amazonaws.com/{_pool_id}"
    _PROVIDERS.append({
        "issuer": _issuer,
        "audience": _client_id,
        "jwks": PyJWKClient(f"{_issuer}/.well-known/jwks.json"),
    })


def unauthorized(message="Unauthorized"):
    response = jsonify({"error": message})
    response.status_code = 401
    return add_cors_headers(response)


def require_auth(request):
    auth_header = request.headers.get("Authorization", "")

    if not auth_header.startswith("Bearer "):
        return unauthorized("Missing Bearer token")

    token = auth_header.split(" ", 1)[1]

    last_error = None
    for provider in _PROVIDERS:
        try:
            signing_key = provider["jwks"].get_signing_key_from_jwt(token)
            jwt.decode(
                token,
                signing_key.key,
                algorithms=["RS256"],
                audience=provider["audience"],
                issuer=provider["issuer"],
            )
            return None  # token is valid for this pool
        except Exception as e:
            last_error = e
            continue

    return unauthorized(f"Invalid token: {str(last_error)}")
