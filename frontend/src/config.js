export const cognitoConfig = {
  authority: "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_TaE6LNK4o",
  client_id: "ru3vqmbc34dohpjrcqjfh7heu",
  redirect_uri: "http://localhost:5173/callback",
  response_type: "code",
  scope: "email openid phone",
  post_logout_redirect_uri: "http://localhost:5173",
  automaticSilentRenew: true,
};

export const cognitoDomain = "https://us-east-1tae6lnk4o.auth.us-east-1.amazoncognito.com";

export const API_BASE = {
  AWS: "https://l6fddb22ag5wzxxy7yylxqyn5q0tcqlg.lambda-url.us-east-1.on.aws",
  GCP: "",
};

export const USE_MOCK = false;