import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/api";
import { prisma } from "@/lib/db";
import { config, endpoint, financeAllowed } from "@/lib/mcp/access";
import { catalog, scopes } from "@/lib/mcp/catalog";
import { limit } from "@/lib/mcp/activity";
import s from "./page.module.css";
export const dynamic = "force-dynamic";
async function owner() {
  const gate = await requireUser();
  if ("error" in gate) redirect("/login");
  return gate.email.toLowerCase();
}
async function revoke(form: FormData) {
  "use server";
  const email = await owner(),
    g = config()?.grants.find(
      (x) => x.id === form.get("id") && x.email === email,
    );
  if (!g || form.get("confirm") !== "yes") return;
  await prisma.$transaction(async (tx) => {
    const row = await tx.mcpConnection.upsert({
      where: { id: g.id },
      create: { id: g.id, owner: email },
      update: {},
    });
    if (row.owner !== email) throw Error("Connection unavailable.");
    if (row.revokedAt) return;
    await tx.mcpConnection.update({
      where: { id: g.id },
      data: {
        revokedAt: new Date(),
        events: { create: { operation: "Revoke", result: "Revoked" } },
      },
    });
  });
  revalidatePath("/settings/integrations");
}
async function records(email: string, ids: string[]) {
  const where = { owner: email, id: { in: ids } };
  const [rows, events] = await Promise.all([
    prisma.mcpConnection.findMany({ where }),
    prisma.mcpActivity.findMany({
      where: { connection: where },
      orderBy: { at: "desc" },
      take: 20,
    }),
  ]);
  return { rows, events };
}
export default async function Integrations() {
  const email = await owner(),
    c = config(),
    mine = c?.grants.filter((g) => g.email === email) ?? [],
    state = c
      ? await records(
          email,
          mine.map((g) => g.id),
        ).catch(() => null)
      : null;
  return (
    <div className={s.root}>
      <a href="/settings">‹ Settings</a>
      <h1>Integrations</h1>
      <p>Manage how approved AI applications read your workspace.</p>
      <section className={s.hero}>
        <div>
          <small>Model Context Protocol</small>
          <h2>Virality Studio MCP</h2>
        </div>
        <b>{!c ? "Off" : !state ? "Storage unavailable" : "Configured"}</b>
        <p>
          {c
            ? endpoint(c)
            : "No external access. An administrator must configure an OAuth issuer and approved connections before activation."}
        </p>
        <span>
          Streamable HTTP · OAuth · Read-only · {limit} requests per grant per
          minute
        </span>
      </section>
      <section>
        <h2>Your connections</h2>
        <p>
          Access requires both a local grant and matching OAuth permissions.
          Grants apply across the workspace, not just one campaign.
        </p>
        {!mine.length ? (
          <strong>No applications approved for this account.</strong>
        ) : !state ? (
          <strong>Cannot read access records. Requests fail closed.</strong>
        ) : (
          mine.map((g) => {
            const row = state.rows.find((r) => r.id === g.id);
            return (
              <article key={g.id}>
                <strong>{g.label}</strong> ·{" "}
                {row?.revokedAt ? "Revoked" : row ? "Used" : "Not used yet"}
                <p>
                  {g.scopes
                    .filter(
                      (x) => x !== "finance:read" || financeAllowed(email),
                    )
                    .join(" · ")}
                </p>
                {!row?.revokedAt && (
                  <details>
                    <summary>Revoke access</summary>
                    <form action={revoke}>
                      <input type="hidden" name="id" value={g.id} />
                      <label>
                        <input
                          type="checkbox"
                          name="confirm"
                          value="yes"
                          required
                        />{" "}
                        Stop future requests from this connection. Reconnecting
                        needs a new grant.
                      </label>
                      <button>Confirm revocation</button>
                    </form>
                  </details>
                )}
              </article>
            );
          })
        )}
      </section>
      <section>
        <h2>Available tools · {catalog.length}</h2>
        <p>
          This catalog describes supported reads, not current permissions.
          Finance also requires Studio administrator access.
        </p>
        {scopes.map((scope) => (
          <details key={scope}>
            <summary>
              {scope} · {catalog.filter((x) => x.scope === scope).length}
            </summary>
            {catalog
              .filter((x) => x.scope === scope)
              .map((x) => (
                <article key={x.tool.name}>
                  <code>{x.tool.name}</code>
                  <p>{x.tool.description}</p>
                </article>
              ))}
          </details>
        ))}
      </section>
      <section>
        <h2>Recent activity</h2>
        <p>
          Last 20 accepted requests and revocations. Arguments and returned data
          are not stored in this log.
        </p>
        {state?.events.length ? (
          state.events.map((e) => (
            <article key={e.id}>
              {e.at.toISOString().slice(0, 16).replace("T", " ")} UTC ·{" "}
              {mine.find((g) => g.id === e.connectionId)?.label} ·{" "}
              <code>{e.operation}</code> · {e.result}
            </article>
          ))
        ) : (
          <strong>
            {c && !state ? "Activity unavailable." : "No activity to show."}
          </strong>
        )}
      </section>
    </div>
  );
}
