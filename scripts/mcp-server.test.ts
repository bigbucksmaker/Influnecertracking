import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { generateKeyPair, SignJWT } from "jose";
import { serve } from "../lib/mcp/server";
import { authenticate, config, endpoint, type Access } from "../lib/mcp/access";
import { catalog, scopes } from "../lib/mcp/catalog";
const origin = "https://workspace.invalid",
  email = "tester@example.invalid",
  clientId = "test-client";
const grant = {
  email,
  id: "example1",
  label: "Example",
  clientId,
  subject: "fixture",
  scopes: ["creators:read", "finance:read"],
};
const settings = {
  origin,
  issuer: "https://issuer.invalid",
  jwks: "https://issuer.invalid/jwks",
  grants: [grant],
};
const env = {
  NODE_ENV: "test",
  ALLOWED_EMAIL_DOMAIN: "example.invalid",
  MCP_ENABLED: "true",
  MCP_CONFIG_JSON: JSON.stringify(settings),
} as const;
const c = config(env)!;
const access: Access = {
  id: grant.id,
  owner: email,
  scopes: ["creators:read"],
};
const headers = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};
const call = (name: string, args: object = {}) =>
  new Request(endpoint(c), {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      method: "tools/call",
      params: { name, arguments: args },
      id: 1,
    }),
  });
function fixture() {
  const logs: string[] = [],
    reads: string[] = [];
  const read = async (name: string) => {
    reads.push(name);
    return { sample: 1 };
  };
  return {
    logs,
    reads,
    s: {
      config: () => c,
      authenticate: async () => access,
      reserve: async (_: Access, op: string) => {
        logs.push(op);
        return { id: "event" };
      },
      finish: async (_: string, status: string) => {
        logs.push(status);
      },
      directoryRead: read,
      launchRead: read,
    },
  };
}
test("explicit enable, valid domain, unique grant, no development bypass", () => {
  assert(c);
  for (const patch of [
    { MCP_ENABLED: undefined },
    { DEV_AUTH_BYPASS: "true" },
    { ALLOWED_EMAIL_DOMAIN: "other.invalid" },
    { MCP_CONFIG_JSON: "{}" },
    {
      MCP_CONFIG_JSON: JSON.stringify({ ...settings, grants: [grant, grant] }),
    },
  ])
    assert.equal(config({ ...env, ...patch }), null);
});
test("synthetic access tokens require exact user, audience, issuer and client; no admin means no finance", async () => {
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  const now = Math.floor(Date.now() / 1000);
  const token = async (patch: object) =>
    "Bearer " +
    (await new SignJWT({
      email,
      email_verified: true,
      client_id: clientId,
      scope: "finance:read creators:read launches:read",
      iat: now,
      sub: grant.subject,
      iss: c.issuer,
      aud: endpoint(c),
      exp: now + 300,
      ...patch,
    })
      .setProtectedHeader({ alg: "ES256", typ: "at+jwt" })
      .sign(privateKey));
  const check = async (patch: object) =>
    authenticate(await token(patch), c, async () => publicKey);
  assert.deepEqual((await check({}))?.scopes, ["creators:read"]);
  for (const patch of [
    { email_verified: false },
    { email: "other@example.invalid" },
    { aud: "other" },
    { iss: "other" },
    { exp: now - 1 },
    { client_id: "other" },
    { sub: "other" },
  ])
    assert.equal(await check(patch), null);
});
test("disabled, origin, challenge, revoked, rate and unavailable audit paths do not read", async () => {
  const { s, reads } = fixture(),
    req = () => call("search_creators");
  assert.equal((await serve(req(), { ...s, config: () => null })).status, 404);
  const bad = req();
  bad.headers.set("origin", "https://other.invalid");
  assert.equal((await serve(bad, s)).status, 403);
  const challenge = await serve(req(), {
    ...s,
    authenticate: async () => null,
  });
  assert.equal(challenge.status, 401);
  assert.match(
    challenge.headers.get("www-authenticate") || "",
    /oauth-protected-resource\/api\/mcp/,
  );
  assert.equal(
    (await serve(req(), { ...s, reserve: async () => "revoked" as const }))
      .status,
    403,
  );
  assert.equal(
    (await serve(req(), { ...s, reserve: async () => "limited" as const }))
      .status,
    429,
  );
  assert.equal(
    (
      await serve(req(), {
        ...s,
        reserve: async () => {
          throw Error();
        },
      })
    ).status,
    503,
  );
  assert.deepEqual(reads, []);
});
test("official client initializes, lists only granted tools and reads over stateless HTTP", async () => {
  const { s, reads } = fixture();
  const client = new Client({ name: "fixture", version: "1" });
  const transport = new StreamableHTTPClientTransport(new URL(endpoint(c)), {
    fetch: async (input, init) => serve(new Request(String(input), init), s),
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((t) => t.name),
      catalog
        .filter((x) => x.scope === "creators:read")
        .map((x) => x.tool.name),
    );
    const response = await client.callTool({
      name: "search_creators",
      arguments: {},
    });
    assert.deepEqual(response.content, [
      { type: "text", text: '{"sample":1}' },
    ]);
    assert.deepEqual(reads, ["search_creators"]);
  } finally {
    await client.close();
  }
});
test("dispatch every scoped read; deny guessed tools, excess parameters and cross-scope calls; audit no inputs", async () => {
  const { s, logs, reads } = fixture();
  for (const name of ["get_campaign_economics", "hidden", "get_creator"]) {
    const r = await serve(
      call(name, { handle: "example", note: "PRIVATE" }),
      s,
    );
    assert.equal((await r.json()).result.isError, true);
  }
  assert.deepEqual(reads, []);
  assert(!JSON.stringify(logs).includes("PRIVATE"));
  for (const x of catalog) {
    const args = Object.fromEntries(
      x.tool.inputSchema.required.map((k) => [k, "example"]),
    );
    const r = await serve(call(x.tool.name, args), {
      ...s,
      authenticate: async () => ({ ...access, scopes: [x.scope] }),
    });
    assert.equal(r.headers.get("cache-control"), "private, no-store");
    assert.equal((await r.json()).result.content[0].text, '{"sample":1}');
  }
  assert.equal(new Set(reads).size, 12);
  assert.equal(scopes.length, 5);
});
test("finance requires the role plus both scope grants", async () => {
  const saved = process.env.STUDIO_ADMIN_EMAILS;
  try {
    process.env.STUDIO_ADMIN_EMAILS = email;
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    for (const scope of ["creators:read", "finance:read"]) {
      const token = await new SignJWT({
        email,
        email_verified: true,
        client_id: clientId,
        scope,
      })
        .setIssuer(c.issuer)
        .setSubject(grant.subject)
        .setAudience(endpoint(c))
        .setIssuedAt()
        .setExpirationTime("5m")
        .setProtectedHeader({ alg: "ES256", typ: "at+jwt" })
        .sign(privateKey);
      const principal = await authenticate(
        "Bearer " + token,
        c,
        async () => publicKey,
      );
      assert.deepEqual(principal?.scopes, [scope]);
    }
  } finally {
    if (saved === undefined) delete process.env.STUDIO_ADMIN_EMAILS;
    else process.env.STUDIO_ADMIN_EMAILS = saved;
  }
});
