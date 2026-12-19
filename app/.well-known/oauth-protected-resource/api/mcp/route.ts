import { config, endpoint } from "@/lib/mcp/access";
import { scopes } from "@/lib/mcp/catalog";
export const dynamic = "force-dynamic";
export function GET(req: Request) {
  const c = config();
  if (!c || new URL(req.url).origin !== c.origin)
    return new Response(null, { status: 404 });
  return Response.json(
    {
      resource: endpoint(c),
      authorization_servers: [c.issuer],
      scopes_supported: scopes,
      bearer_methods_supported: ["header"],
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      },
    },
  );
}
