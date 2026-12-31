import { NextResponse } from "next/server";
import { readJson, teamRoute } from "@/lib/api-helpers";
import type { Slot } from "@/lib/models";
import { deleteSlot, setSlotActive } from "@/lib/repo";
import { auditDay, auditPlace, auditSchedule } from "@/lib/schedule-audit";

export const dynamic = "force-dynamic";

const describe = (slot: Slot) => `${auditDay(slot.date)}, ${slot.time}: ${auditPlace(slot.providerId, slot.officeId)}`;

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = teamRoute(async (request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const body = await readJson<{ active?: boolean }>(request);

  if (typeof body.active !== "boolean") {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const slot = await setSlotActive(id, body.active);
  if (!slot) return NextResponse.json({ error: "Slot not found" }, { status: 404 });
  await auditSchedule(body.active ? "slot.on" : "slot.off", describe(slot));
  return NextResponse.json({ slot });
});

export const DELETE = teamRoute(async (_request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const slot = await deleteSlot(id);
  if (!slot) {
    return NextResponse.json(
      { error: "Slot not found, or it already has a booking" },
      { status: 409 },
    );
  }
  await auditSchedule("slot.delete", describe(slot));
  return NextResponse.json({ ok: true });
});
