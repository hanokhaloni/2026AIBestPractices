interface AuthConfig {
  issuer: string;
  clientId: string;
  scope: string;
}

interface ProviderMetadata {
  authorization_endpoint: string;
  token_endpoint: string;
}

const PENDING_KEY = 'pending-sign-in';

// Kept in memory only: a script or extension reading browser storage finds no token.
let accessToken: string | null = null;

export const currentToken = (): string | null => accessToken;
export const clearToken = (): void => {
  accessToken = null;
};

/** Standard authorization code flow with PKCE: the password never touches this app. */
export async function startSignIn(): Promise<void> {
  const { config, provider } = await loadProvider();
  const verifier = randomText();
  const state = randomText();
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state }));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const url = new URL(provider.authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    redirect_uri: redirectUri(),
    scope: config.scope,
    state,
    code_challenge: base64Url(new Uint8Array(digest)),
    code_challenge_method: 'S256',
  }).toString();
  location.assign(url);
}

/** Completes a sign-in if the identity provider has just sent the user back. */
export async function finishSignIn(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  if (!code && !params.has('error')) return;
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as {
    verifier: string;
    state: string;
  } | null;
  sessionStorage.removeItem(PENDING_KEY);
  history.replaceState(null, '', '/');
  // A state that is not ours means someone else started this sign-in.
  if (!code || !pending || pending.state !== params.get('state')) {
    throw new Error('Sign-in did not complete. Please try again.');
  }
  const { config, provider } = await loadProvider();
  const response = await fetch(provider.token_endpoint, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.clientId,
      redirect_uri: redirectUri(),
      code,
      code_verifier: pending.verifier,
    }),
  });
  if (!response.ok) throw new Error('Sign-in did not complete. Please try again.');
  accessToken = ((await response.json()) as { access_token: string }).access_token;
}

async function loadProvider(): Promise<{ config: AuthConfig; provider: ProviderMetadata }> {
  const config = await getJson<AuthConfig>('/config.json');
  const provider = await getJson<ProviderMetadata>(
    `${config.issuer}/.well-known/openid-configuration`,
  );
  return { config, provider };
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url).catch(() => null);
  if (!response?.ok) throw new Error('Sign-in is unavailable right now. Try again shortly.');
  return (await response.json()) as T;
}

const redirectUri = (): string => `${location.origin}/`;
const randomText = (): string => base64Url(crypto.getRandomValues(new Uint8Array(32)));
const base64Url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
