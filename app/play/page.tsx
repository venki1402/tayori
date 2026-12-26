import { PlayScreen } from "@/components/play-screen";

export default function Play() {
  return (
    <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col gap-8 px-5 py-10">
      <h1 className="text-4xl">Today&apos;s show</h1>
      <PlayScreen />
    </main>
  );
}
