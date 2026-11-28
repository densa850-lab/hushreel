import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { OAuth2Client, type Credentials } from "google-auth-library";

export const YOUTUBE_UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload";

/** Per-user config dir (outside the repo). Override with HUSHREEL_CONFIG_DIR. */
export function configDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.HUSHREEL_CONFIG_DIR) return env.HUSHREEL_CONFIG_DIR;
  const base = env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(base, "hushreel");
}

export const tokenPath = (env: NodeJS.ProcessEnv = process.env) => join(configDir(env), "youtube-token.json");

export interface ClientCreds {
  clientId: string;
  clientSecret: string;
}

/** OAuth client from env vars or a downloaded client_secret JSON (Desktop app type). */
export function readClientCreds(env: NodeJS.ProcessEnv = process.env): ClientCreds {
  if (env.YOUTUBE_CLIENT_ID && env.YOUTUBE_CLIENT_SECRET) return { clientId: env.YOUTUBE_CLIENT_ID, clientSecret: env.YOUTUBE_CLIENT_SECRET };
  const file = env.YOUTUBE_CLIENT_SECRET_FILE;
  if (file && existsSync(file)) {
    const j = JSON.parse(readFileSync(file, "utf8")) as { installed?: { client_id: string; client_secret: string }; web?: { client_id: string; client_secret: string } };
    const c = j.installed ?? j.web;
    if (c?.client_id && c.client_secret) return { clientId: c.client_id, clientSecret: c.client_secret };
  }
  throw new Error(
    "No YouTube OAuth client found. Create a Desktop-app OAuth client in your own Google Cloud project, then set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET (or YOUTUBE_CLIENT_SECRET_FILE). See README: YouTube setup.",
  );
}

export function saveToken(tokens: Credentials, env: NodeJS.ProcessEnv = process.env): string {
  const p = tokenPath(env);
  mkdirSync(dirname(p), { recursive: true, mode: 0o700 });
  writeFileSync(p, JSON.stringify(tokens, null, 2), { mode: 0o600 });
  try {
    chmodSync(p, 0o600);
  } catch {
    /* best effort on platforms without chmod */
  }
  return p;
}

export function loadToken(env: NodeJS.ProcessEnv = process.env): Credentials | undefined {
  const p = tokenPath(env);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as Credentials) : undefined;
}

/** Build the consent URL for a loopback redirect (PKCE). Pure apart from the PKCE verifier generation. */
export async function buildAuthUrl(creds: ClientCreds, redirectUri: string): Promise<{ url: string; verifier: string }> {
  const client = new OAuth2Client({ clientId: creds.clientId, clientSecret: creds.clientSecret, redirectUri });
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const url = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [YOUTUBE_UPLOAD_SCOPE],
    code_challenge: codeChallenge,
    code_challenge_method: "S256" as never,
  });
  return { url, verifier: codeVerifier! };
}

/**
 * Local OAuth loopback flow (RFC 8252). Prints a URL for YOU to open in your own browser and sign in
 * with the YouTube account you want to upload to. Nothing is automated; the token is stored in your config dir.
 */
export async function authorizeYoutube(opts: { env?: NodeJS.ProcessEnv; print?: (s: string) => void; timeoutMs?: number } = {}): Promise<string> {
  const env = opts.env ?? process.env;
  const print = opts.print ?? ((s: string) => console.log(s));
  const creds = readClientCreds(env);
  const server = createServer();
  await new Promise<void>((res, rej) => server.once("error", rej).listen(0, "127.0.0.1", res));
  const port = (server.address() as { port: number }).port;
  const redirectUri = `http://127.0.0.1:${port}`;
  const { url, verifier } = await buildAuthUrl(creds, redirectUri);
  print(`Open this URL in your browser and approve access (upload permission only):\n\n${url}\n\nWaiting for the redirect on ${redirectUri} ...`);

  const code = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out waiting for authorization (5 min).")), opts.timeoutMs ?? 300_000);
    server.on("request", (req, res) => {
      const u = new URL(req.url ?? "/", redirectUri);
      const c = u.searchParams.get("code");
      const err = u.searchParams.get("error");
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      res.end(c ? "Authorization received. You can close this tab and return to the terminal." : `Authorization failed: ${err ?? "no code"}`);
      if (c) {
        clearTimeout(timer);
        resolve(c);
      } else if (err) {
        clearTimeout(timer);
        reject(new Error(`Authorization denied: ${err}`));
      }
    });
  }).finally(() => server.close());

  const client = new OAuth2Client({ clientId: creds.clientId, clientSecret: creds.clientSecret, redirectUri });
  const { tokens } = await client.getToken({ code, codeVerifier: verifier });
  if (!tokens.refresh_token) print("warn: Google did not return a refresh token; you may need to re-run auth and approve consent again.");
  return saveToken(tokens, env);
}
