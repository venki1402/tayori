import { Suspense } from "react";
import { PlayScreen } from "@/components/play-screen";

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col gap-8 px-5 py-10">
      
      <Suspense fallback={<p>Loading…</p>}>
        <PlayScreen />
      </Suspense>
    </main>
  );
}
