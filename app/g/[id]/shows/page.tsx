import { Suspense } from "react";
import { ShowsScreen } from "@/components/shows-screen";

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col gap-8 px-5 py-10">
      <Suspense fallback={null}>
        <ShowsScreen />
      </Suspense>
    </main>
  );
}
