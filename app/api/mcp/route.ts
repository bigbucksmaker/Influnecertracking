import { serve } from "@/lib/mcp/server";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
export function POST(req: Request) {
  return serve(req);
}
export function GET(req: Request) {
  return serve(req);
}
