"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The name of the app at the top of every screen but the first, as the way back to your groups. */
export function HomeLink() {
  if (usePathname() === "/") return null;
  return (
    <Link href="/" className="mx-auto flex min-h-12 w-full max-w-[420px] items-center px-5 pt-2 font-heading">
      Tayori
    </Link>
  );
}
