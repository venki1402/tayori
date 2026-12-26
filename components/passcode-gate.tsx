"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { savePasscode } from "@/lib/client/api";

/** Shown when the server rejects the passcode. Temporary until sign-in. */
export function PasscodeGate({ onSaved, message }: { onSaved: () => void; message?: string }) {
  const [value, setValue] = useState("");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        savePasscode(value.trim());
        onSaved();
      }}
    >
      <label className="flex flex-col gap-2">
        <span>Passcode</span>
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          className="h-12 rounded-base border-2 border-border bg-secondary-background px-3 text-lg"
        />
      </label>
      {message ? <p role="alert">{message}</p> : null}
      <Button type="submit" className="h-14 w-full text-xl font-heading">
        Continue
      </Button>
    </form>
  );
}
