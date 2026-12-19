import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { scopes, type Scope } from "./catalog";
const https = z
  .string()
  .url()
  .refine((v) => {
    const u = new URL(v);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash
    );
  });
const short = z.string().min(1).max(200);
const schema = z
  .object({
    origin: https,
    issuer: https,
    jwks: https,
    grants: z
      .array(
        z
          .object({
            id: z.string().regex(/^[a-zA-Z0-9_-]{6,64}$/),
            label: short,
            email: z.string().email().toLowerCase(),
            subject: short,
            clientId: short,
            scopes: z.array(z.enum(scopes)).nonempty(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();
export type Config = z.infer<typeof schema>;
export type Access = { id: string; owner: string; scopes: Scope[] };
export function config(env: NodeJS.ProcessEnv = process.env) {
  if (env.MCP_ENABLED !== "true" || env.DEV_AUTH_BYPASS === "true") return null;
  try {
    const c = schema.parse(JSON.parse(env.MCP_CONFIG_JSON || ""));
    const domain = env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();
    if (
      !domain ||
      new URL(c.origin).origin !== c.origin ||
      c.grants.some((g) => !g.email.endsWith("@" + domain)) ||
      new Set(c.grants.map((g) => g.id)).size !== c.grants.length ||
      new Set(c.grants.map((g) => JSON.stringify([g.subject, g.clientId])))
        .size !== c.grants.length
    )
      return null;
    return c;
  } catch {
    return null;
  }
}
export function financeAllowed(email: string) {
  return (process.env.STUDIO_ADMIN_EMAILS || "")
    .split(",")
    .some((x) => x.trim().toLowerCase() === email.toLowerCase());
}
export function endpoint(c: Config) {
  return c.origin + "/api/mcp";
}
export function discovery(c: Config) {
  return c.origin + "/.well-known/oauth-protected-resource/api/mcp";
}
let cache: { url: string; key: JWTVerifyGetKey } | undefined;
function remote(url: string) {
  if (cache?.url !== url)
    cache = {
      url,
      key: createRemoteJWKSet(new URL(url), { timeoutDuration: 4000 }),
    };
  return cache.key;
}
export async function authenticate(
  header: string | null,
  c: Config,
  resolve?: JWTVerifyGetKey,
): Promise<Access | null> {
  const token = header?.match(/^Bearer ([\w.-]{1,8192})$/i)?.[1];
  if (!token) return null;
  try {
    const { payload: p } = await jwtVerify(token, resolve ?? remote(c.jwks), {
      issuer: c.issuer,
      audience: endpoint(c),
      algorithms: ["RS256", "ES256"],
      typ: "at+jwt",
      requiredClaims: [
        "sub",
        "exp",
        "iat",
        "client_id",
        "scope",
        "email",
        "email_verified",
      ],
      maxTokenAge: "1h",
    });
    const g = c.grants.find(
      (g) =>
        g.subject === p.sub &&
        g.clientId === p.client_id &&
        typeof p.email === "string" &&
        g.email === p.email.toLowerCase(),
    );
    if (
      !g ||
      p.email_verified !== true ||
      typeof p.scope !== "string" ||
      p.aud !== endpoint(c)
    )
      return null;
    const given = new Set(p.scope.split(" "));
    return {
      id: g.id,
      owner: g.email,
      scopes: g.scopes.filter(
        (s) =>
          given.has(s) && (s !== "finance:read" || financeAllowed(g.email)),
      ),
    };
  } catch {
    return null;
  }
}
