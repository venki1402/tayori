import { Suspense } from "react";
import { JoinScreen } from "@/components/join-screen";

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col gap-8 px-5 py-10">
      <p className="text-xl font-heading">Tayori</p>
      <Suspense fallback={<p>Loading…</p>}>
        <JoinScreen />
      </Suspense>
    </main>
  );
}
