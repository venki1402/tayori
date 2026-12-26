import { Suspense } from "react";
import { GroupHome } from "@/components/group-home";

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col gap-8 px-5 py-10">
      
      <Suspense fallback={<p>Loading…</p>}>
        <GroupHome />
      </Suspense>
    </main>
  );
}
