"use server";

import { revalidatePath } from "next/cache";
import { validateThresholds } from "@/lib/domain/settings";
import { daysOffSchema, generalSettingsSchema, slaSchema } from "@/lib/validation/settings";
import { ActionError, defineAction } from "../action";
import { db } from "../db";

export const updateGeneralSettingsAction = defineAction({
  capability: "settings.manage",
  schema: generalSettingsSchema,
  run: async (input, { user }) => {
    const thresholdError = validateThresholds(input);
    if (thresholdError) return { ok: false, error: thresholdError, fieldErrors: { thinMarginPct: [thresholdError] } };
    await db.settings.upsert({
      where: { id: 1 },
      create: { id: 1, ...input, updatedById: user.id },
      update: { ...input, updatedById: user.id },
    });
    revalidatePath("/settings");
    return { ok: true, message: "Settings saved" };
  },
});

export const updateSlaAction = defineAction({
  capability: "settings.manage",
  schema: slaSchema,
  run: async ({ sla }, { user }) => {
    await db.$transaction(
      sla.map(({ taskType, slaHours }) =>
        db.taskTypeConfig.upsert({
          where: { taskType },
          create: { taskType, slaHours, updatedById: user.id },
          update: { slaHours, updatedById: user.id },
        }),
      ),
    );
    revalidatePath("/settings");
    return { ok: true, message: "SLAs saved" };
  },
});

/** Days off apply to due dates set from now on; tasks that already have one keep it. */
export const updateDaysOffAction = defineAction({
  capability: "settings.manage",
  schema: daysOffSchema,
  run: async ({ weekly, holidays }, { user }) => {
    const saved = await db.settings.updateMany({ where: { id: 1 }, data: { weeklyOffDays: weekly, holidays, updatedById: user.id } });
    if (saved.count !== 1) throw new ActionError("Save the rates and margins first.");
    revalidatePath("/settings");
    return { ok: true, message: "Days off saved" };
  },
});
