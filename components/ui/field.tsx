import type { ReactNode } from "react";

export const inputClass =
  "h-12 w-full rounded-base border-2 border-border bg-secondary-background px-3 text-lg";
export const bigButton = "h-20 w-full text-xl font-heading";
export const linkButton =
  "flex h-12 items-center justify-center rounded-base border-2 border-border bg-secondary-background text-lg";
export const panel = "rounded-base border-2 border-border bg-secondary-background";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className={`${panel} p-4`}>
      {children}
    </p>
  );
}
