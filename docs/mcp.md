# Private MCP reads (6.0)

Off by default. No campaign writes, approvals, payments, sign-off, messaging, new collection or public links. This app is a **resource server**, not an OAuth issuer. Never pass Google login cookies, ordinary Google ID tokens, API keys, or database credentials to clients. No account is connected by deploying this code.

## Activation checklist (separate approval per environment)

1. Keep MCP_ENABLED unset. Review `prisma/manual/mcp.sql` and apply only with approval on the intended database. It adds connection state and audit metadata, not campaign columns. Do not use schema push. Establish retention for McpActivity before launch. Keep revoked connection records. Neither the database nor the authorization provider is provisioned by this PR.
2. Choose a trusted issuer with OAuth authorization code + PKCE, explicit user consent, client registration, resource indicators and separate access-token audiences per environment. Configure short-lived signed JWT access tokens with `typ=at+jwt`, RS256 or ES256, a single `aud` equal to the full HTTPS endpoint, `iss`, `iat` (max age 1 hour), `exp`, `sub`, `client_id`, verified `email`, boolean `email_verified` and space-separated `scope`. Require MFA and current organization membership at the issuer. Issuer metadata and JWKS must be reachable. Use distinct registered clients and grant IDs per deployment. A dashboard login is not sufficient.
3. Set server-only `MCP_CONFIG_JSON` on the specific branch, with the following shape (fictional placeholders). Pin the issuer and its signing key endpoint. Use only an approved processing destination. `ALLOWED_EMAIL_DOMAIN` must be set, `DEV_AUTH_BYPASS` must not be true. `origin` has no path or trailing slash.

```json
{"origin":"https://workspace.invalid","issuer":"https://issuer.invalid","jwks":"https://issuer.invalid/jwks","grants":[{"id":"unique-grant-01","label":"Internal assistant","email":"user@example.invalid","subject":"issuer-subject","clientId":"registered-client","scopes":["creators:read"]}]}
```

4. After approval set `MCP_ENABLED=true`. The Streamable HTTP endpoint is `/api/mcp`; protected resource metadata is `/.well-known/oauth-protected-resource/api/mcp`. Use a server-side MCP host. Only no Origin or the configured same origin is allowed. Stateless JSON responses to POST, no persistent SSE stream. Vercel deployment protection is independent: do not turn it off for this test. Use an approved private test environment reachable by the client. Set edge limits on malformed and unauthenticated traffic. Disable request body/header capture in external logging.
5. Verify discovery, authorization and tools/list with one low-privilege internal user. Test scope reductions and revocation in `/settings/integrations`. Revoke at the issuer as well. Never recycle grant IDs. Turn the feature off and redeploy to disable all access. Test offline with `node --import tsx --test scripts/mcp*.test.ts` after dependency installation and Prisma generation.

## Scope boundaries

Grants are workspace-wide within each scope. Do not issue to customers or third parties expecting single-campaign isolation. The server intersects access token scopes with an exact client, subject, verified email and configured scopes. Only Studio administrators can additionally use `finance:read`. Revocation stops future reservations; already running requests can finish. On removal from the workspace, remove grants and revoke access promptly.

- `creators:read`: directory handle and follower snapshots; search by name, handle or tag. Aggregate performance sample, not a ranking. No rate fields.
- `campaigns:read`: internal names (may identify customers), dates, IDs and execution delivery flags by handle. Simulation hints are not definitive. Missing proof is not failed delivery.
- `launches:read`: grouped tracker references, main-post counters, timeline and comparison. UTC epoch milliseconds. Limits: 5,000 trackers in listing, 100 sessions and 20,000 readings per post; oversized reads fail. No quote attribution or provider fetches.
- `reports:client`: internal tool producing a restricted stopped-post numeric summary by known tracker ID, not a per-client access control or HTML export. Review before sharing. No roster or financial details.
- `finance:read`: campaign-wide USD projection, current closeout status and balances. No individual rates, transfer or sign-off. Prefer withholding this permission.

Up to 60 authenticated protocol requests per grant per fixed minute, one JSON-RPC message at a time. No tool arguments, outputs or bearer tokens in the application activity log. Activity records owner, grant, time, operation and result, including denied tool requests after reservation. Authentication failures, revoked grants and rate-limited requests do not create activity rows. No data returned if audit storage fails. Provider and hosting logs have separate policies.
