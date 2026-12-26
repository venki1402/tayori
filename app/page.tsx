import { Suspense } from "react";
import { GroupsScreen } from "@/components/groups-screen";

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col gap-8 px-5 py-10">
      <h1 className="text-4xl">Tayori</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <GroupsScreen />
      </Suspense>
    </main>
  );
}
