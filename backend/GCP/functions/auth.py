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


def _verify_claims(token):
    """Verify the token against ANY configured pool and return its decoded claims,
    or None if it's invalid for all of them."""
    for provider in _PROVIDERS:
        try:
            signing_key = provider["jwks"].get_signing_key_from_jwt(token)
            return jwt.decode(
                token,
                signing_key.key,
                algorithms=["RS256"],
                audience=provider["audience"],
                issuer=provider["issuer"],
            )
        except Exception:
            continue
    return None


def require_auth(request):
    auth_header = request.headers.get("Authorization", "")

    if not auth_header.startswith("Bearer "):
        return unauthorized("Missing Bearer token")

    token = auth_header.split(" ", 1)[1]
    if _verify_claims(token) is not None:
        return None  # token is valid for some pool

    return unauthorized("Invalid token")


def get_caller(request):
    """Return the verified caller identity {"sub","email"} for ownership checks,
    or None when the token is missing/invalid. require_auth only says IF the
    request is authentic; this says WHO is acting (tag-edit / delete / share /
    claim need the uploader's identity)."""
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None
    token = auth_header.split(" ", 1)[1]
    claims = _verify_claims(token)
    if not claims:
        return None
    return {"sub": claims.get("sub"), "email": claims.get("email")}
