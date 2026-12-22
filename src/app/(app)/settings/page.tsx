import type { Metadata } from "next";
import { GeneralSettingsForm } from "@/components/settings/general-settings-form";
import { DaysOffForm } from "@/components/settings/days-off-form";
import { SlaSettingsForm } from "@/components/settings/sla-settings-form";
import { requireCapability } from "@/lib/server/auth/current-user";
import { getDaysOff, getGeneralSettings, getSlaSettings } from "@/lib/server/queries/settings";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireCapability("settings.manage");
  const [general, sla, off] = await Promise.all([getGeneralSettings(), getSlaSettings(), getDaysOff()]);
  return (
    <div className="grid gap-6">
      <GeneralSettingsForm initial={general} />
      <SlaSettingsForm initial={sla} />
      <DaysOffForm initial={off} />
    </div>
  );
}
