import { GET as command } from "../command/route";
import { clientReport } from "@/lib/client-report";
import { summary } from "@/lib/launch-review";
import type { CommandData } from "@/lib/command";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!url.searchParams.get("tracker"))
    return new Response(null, { status: 400 });
  const result = await command(req);
  if (!result.ok) return new Response(null, { status: result.status });
  const data: CommandData = await result.json();
  if (!summary(data).finished || data.opsUnavailable)
    return new Response(null, { status: 409 });
  return new Response(clientReport(data), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": 'attachment; filename="launch-report.html"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}
