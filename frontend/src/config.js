import { WebStorageStateStore } from "oidc-client-ts";

// Cognito OIDC issuer + Hosted-UI domain, both config-driven via env.
const cognitoAuthority = import.meta.env.VITE_COGNITO_AUTHORITY;
export const cognitoDomain = import.meta.env.VITE_COGNITO_DOMAIN;

export const cognitoConfig = {
  authority: cognitoAuthority,
  client_id: import.meta.env.VITE_COGNITO_CLIENT_ID,
  // Derive from the current origin instead of hardcoding a port/host, so the
  // app works whatever origin it's served from (dev :5173, or a hosted HTTPS
  // origin later). The origin used here MUST be registered as a Callback URL on
  // the Cognito app client (localhost:5173 is; add the hosted URL when you host).
  redirect_uri: `${window.location.origin}/callback`,
  response_type: "code",
  scope: "email openid phone",
  // spec §3: an unauthenticated user is redirected to the SIGN-UP page to register
  // a new account. We override the OIDC metadata so signinRedirect() targets the
  // Cognito Hosted-UI /signup endpoint instead of the default /oauth2/authorize
  // (sign-in) view. /signup accepts the SAME OAuth params, so the auth-code + PKCE
  // flow is unchanged; returning users use the "Sign in" link Cognito renders on
  // that page. Full metadata (values verbatim from the pool's
  // .well-known/openid-configuration) makes this override deterministic + skips
  // discovery. NOTE: silent renew also uses authorization_endpoint; /signup with
  // prompt=none returns a code for an already-valid session, so renewal is unaffected.
  metadata: {
    issuer: cognitoAuthority,
    authorization_endpoint: `${cognitoDomain}/signup`,
    token_endpoint: `${cognitoDomain}/oauth2/token`,
    userinfo_endpoint: `${cognitoDomain}/oauth2/userInfo`,
    end_session_endpoint: `${cognitoDomain}/logout`,
    jwks_uri: `${cognitoAuthority}/.well-known/jwks.json`,
    revocation_endpoint: `${cognitoDomain}/oauth2/revoke`,
  },
  post_logout_redirect_uri: window.location.origin,
  automaticSilentRenew: true,
  // stateStore = the short-lived signin "state" (the thing behind "No matching state
  // found in storage"). It must survive the full-page Cognito redirect, so keep it in
  // localStorage. (localStorage is also oidc-client-ts's default for stateStore.)
  stateStore: new WebStorageStateStore({ store: window.localStorage }),
  // userStore = the signed-in user + tokens. MUST stay in sessionStorage because the
  // API client (src/api/client.js -> getIdToken) reads the id_token from sessionStorage.
  // If these two disagree, login "succeeds" but every API call sees no token and hard-
  // redirects back to /login. (sessionStorage is also the oidc-client-ts default here.)
  userStore: new WebStorageStateStore({ store: window.sessionStorage }),
  // After a successful sign-in, strip ?code&state from the URL so React
  // StrictMode's second render (and any page refresh) does not try to
  // re-process the already-consumed state -> fixes "No matching state found in storage".
  onSigninCallback: () => {
    window.history.replaceState({}, document.title, window.location.pathname);
  },
};

export const API_BASE = {
  AWS: import.meta.env.VITE_AWS_API_BASE,
  AWS_SUBS: import.meta.env.VITE_AWS_SUBS_API_BASE,
  // Presign-GET endpoint: turns a stored (private) S3 object URL into a
  // short-lived viewable URL so media buckets can stay private.
  AWS_MEDIA: import.meta.env.VITE_AWS_MEDIA_API_BASE,
  GCP: import.meta.env.VITE_GCP_API_BASE,
};

export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';