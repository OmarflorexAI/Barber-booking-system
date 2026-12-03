import type { Slot, SlotQuery } from "@/components/slot-picker";
import { RULES } from "@/server/booking-engine/availability";
import { staffSlotsAction } from "./actions";

/** Days the staff pickers offer: today plus the staff window (`RULES.staffMaxDaysAhead`). */
export const STAFF_DAYS = RULES.staffMaxDaysAhead + 1;

/** `SlotPicker.loadSlots` for staff screens. Module-level so its identity is stable. */
export async function loadStaffSlots(q: SlotQuery): Promise<Slot[]> {
  const r = await staffSlotsAction(q);
  if (!r.ok) throw new Error(r.code);
  return r.slots;
}
