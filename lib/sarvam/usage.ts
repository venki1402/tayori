import { supabaseAdmin } from "@/lib/supabase/admin";
import { CapReachedError } from "./errors";
import type { UsageRow } from "./types";

/** Where spend is read and written. Swapped for a fake in unit tests. */
export type UsageStore = {
  spentTodayInr(): Promise<number>;
  record(row: UsageRow): Promise<void>;
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Midnight today in India, as a UTC instant. The cap resets then. */
export function startOfIstDay(now = new Date()): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - IST_OFFSET_MS);
}

const supabaseStore: UsageStore = {
  async spentTodayInr() {
    // Summed in the database. Fetching the rows and adding them up here
    // stopped counting at the Data API's limit of 1,000 rows.
    const { data, error } = await supabaseAdmin().rpc("usage_spent_since", {
      since: startOfIstDay().toISOString(),
    });
    if (error) throw new Error(`usage_log read failed: ${error.message}`);
    // An answer that is not a number must not read as "nothing spent"
    // (Number(null) is 0).
    const spent = data === null || data === undefined ? NaN : Number(data);
    if (!Number.isFinite(spent)) throw new Error("usage_log read failed: no total");
    return spent;
  },
  async record(row) {
    const { error } = await supabaseAdmin().from("usage_log").insert(row);
    if (error) throw new Error(`usage_log write failed: ${error.message}`);
  },
};

let store: UsageStore = supabaseStore;

export function setUsageStore(next: UsageStore | null): void {
  store = next ?? supabaseStore;
}

export function dailyCapInr(): number {
  const cap = Number(process.env.SARVAM_DAILY_CAP_INR);
  // No cap set means no live spending at all, not unlimited spending.
  return Number.isFinite(cap) && cap > 0 ? cap : 0;
}

/** Throws before any request is sent if this call would pass the cap. */
export async function assertUnderCap(nextCostInr: number): Promise<void> {
  const cap = dailyCapInr();
  const spent = await store.spentTodayInr();
  if (spent + nextCostInr > cap) throw new CapReachedError(spent, cap);
}

export async function recordUsage(row: UsageRow): Promise<void> {
  await store.record(row);
}
