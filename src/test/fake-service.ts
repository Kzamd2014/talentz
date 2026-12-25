/**
 * Tests only: a small OpenID Connect sign-in service on this machine, standing
 * in for Okta, Entra ID and the like. It signs real tokens and checks PKCE, the
 * client secret and the return address, as a real one does. `says` and `break`
 * set what it claims about the person and how it misbehaves.
 */
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export const CLIENT = { id: "talentz-client", secret: "s3cret/with+odd=chars" };

type Broken = Partial<{ signature: boolean; issuer: string; audience: string; nonce: string; expired: boolean; alg: "none"; tokenStatus: number; metadata: Record<string, unknown> }>;

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

export async function fakeService(port = 0) {
  const pair = () => generateKeyPairSync("rsa", { modulusLength: 2048 });
  const keys = pair();
  const otherKeys = pair();
  const codes = new Map<string, { challenge: string; redirect: string; nonce: string }>();
  const service = {
    url: "",
    /** What the ID token says about the person. */
    says: { sub: "person-1", email: "pat@example.com" } as Record<string, unknown>,
    broken: {} as Broken,
    /** Every address asked for, for checking what was sent. */
    asked: [] as { path: string; query: URLSearchParams; body: URLSearchParams; auth?: string }[],
    /** Approve a sign-in without a browser: the address it would send the person back to. */
    approve(start: string): string {
      const query = new URL(start).searchParams;
      const code = randomUUID();
      codes.set(code, { challenge: query.get("code_challenge")!, redirect: query.get("redirect_uri")!, nonce: query.get("nonce")! });
      const back = new URL(query.get("redirect_uri")!);
      back.search = new URLSearchParams({ code, state: query.get("state")! }).toString();
      return back.href;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };

  const token = (nonce: string) => {
    const now = Math.floor(Date.now() / 1000);
    const { broken } = service;
    const head = b64({ alg: broken.alg ?? "RS256", kid: "k1", typ: "JWT" });
    const body = b64({
      iss: broken.issuer ?? service.url,
      aud: broken.audience ?? CLIENT.id,
      iat: broken.expired ? now - 7200 : now,
      exp: broken.expired ? now - 3600 : now + 300,
      nonce: broken.nonce ?? nonce,
      ...service.says,
    });
    if (broken.alg === "none") return `${head}.${body}.`;
    const signature = sign("sha256", Buffer.from(`${head}.${body}`), broken.signature ? otherKeys.privateKey : keys.privateKey);
    return `${head}.${body}.${signature.toString("base64url")}`;
  };

  const server = createServer(async (request, response) => {
    const url = new URL(request.url!, service.url);
    let text = "";
    for await (const piece of request) text += piece;
    const body = new URLSearchParams(text);
    service.asked.push({ path: url.pathname, query: url.searchParams, body, auth: request.headers.authorization });
    const json = (value: unknown, status = 200) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    switch (url.pathname) {
      case "/.well-known/openid-configuration":
        return json({
          issuer: service.url,
          authorization_endpoint: `${service.url}/authorize`,
          token_endpoint: `${service.url}/token`,
          jwks_uri: `${service.url}/keys`,
          response_types_supported: ["code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256"],
          ...service.broken.metadata,
        });
      case "/keys":
        return json({ keys: [{ ...keys.publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" }] });
      case "/authorize":
        response.writeHead(302, { location: service.approve(url.href) });
        return response.end();
      case "/token": {
        if (service.broken.tokenStatus) return json({ error: "invalid_client", error_description: "secret details" }, service.broken.tokenStatus);
        const basic = `Basic ${Buffer.from(`${encodeURIComponent(CLIENT.id)}:${encodeURIComponent(CLIENT.secret)}`).toString("base64")}`;
        const decoded = (header = "") => decodeURIComponent(Buffer.from(header.replace("Basic ", ""), "base64").toString());
        const known = decoded(request.headers.authorization) === decoded(basic) || (body.get("client_id") === CLIENT.id && body.get("client_secret") === CLIENT.secret);
        if (!known) return json({ error: "invalid_client" }, 401);
        const code = codes.get(body.get("code") ?? "");
        codes.delete(body.get("code") ?? "");
        const challenge = createHash("sha256").update(body.get("code_verifier") ?? "").digest("base64url");
        if (!code || code.challenge !== challenge || code.redirect !== body.get("redirect_uri")) return json({ error: "invalid_grant" }, 400);
        return json({ access_token: "access", token_type: "Bearer", expires_in: 300, id_token: token(code.nonce) });
      }
      default:
        return json({ error: "not_found" }, 404);
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  service.url = `http://localhost:${(server.address() as AddressInfo).port}`;
  return service;
}

export type FakeService = Awaited<ReturnType<typeof fakeService>>;
