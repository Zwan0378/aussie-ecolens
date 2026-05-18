// Configuration is loaded from environment variables (Vite).
// Each team member sets their own values in `.env.local` (not committed to git).
// See `.env.example` for the template.

export const cognitoConfig = {
  authority: import.meta.env.VITE_COGNITO_AUTHORITY,
  client_id: import.meta.env.VITE_COGNITO_CLIENT_ID,
  redirect_uri: "http://localhost:5173/callback",
  response_type: "code",
  scope: "email openid phone",
  post_logout_redirect_uri: "http://localhost:5173",
  automaticSilentRenew: true,
};

export const cognitoDomain = import.meta.env.VITE_COGNITO_DOMAIN;

export const API_BASE = {
  AWS: import.meta.env.VITE_AWS_API_BASE,
  GCP: import.meta.env.VITE_GCP_API_BASE,
};

export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';