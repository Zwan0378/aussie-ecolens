import { WebStorageStateStore } from "oidc-client-ts";

export const cognitoConfig = {
  authority: import.meta.env.VITE_COGNITO_AUTHORITY,
  client_id: import.meta.env.VITE_COGNITO_CLIENT_ID,
  redirect_uri: "http://localhost:5173/callback",
  response_type: "code",
  scope: "email openid phone",
  post_logout_redirect_uri: "http://localhost:5173",
  automaticSilentRenew: true,
  // Persist auth state across the Cognito redirect (survives a full page reload).
  // The signin "state" (what "No matching state found in storage" is about) and the
  // user/tokens must BOTH live in the same persistent store across the Cognito redirect.
  stateStore: new WebStorageStateStore({ store: window.localStorage }),
  userStore: new WebStorageStateStore({ store: window.localStorage }),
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