import { WebStorageStateStore } from "oidc-client-ts";

export const cognitoConfig = {
  authority: import.meta.env.VITE_COGNITO_AUTHORITY,
  client_id: import.meta.env.VITE_COGNITO_CLIENT_ID,
  redirect_uri: "http://localhost:5173/callback",
  response_type: "code",
  scope: "email openid phone",
  post_logout_redirect_uri: "http://localhost:5173",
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

export const cognitoDomain = import.meta.env.VITE_COGNITO_DOMAIN;

export const API_BASE = {
  AWS: import.meta.env.VITE_AWS_API_BASE,
  AWS_SUBS: import.meta.env.VITE_AWS_SUBS_API_BASE,
  GCP: import.meta.env.VITE_GCP_API_BASE,
};

export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';