import { AudioCheck } from "@/components/audio-check";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col gap-8 px-5 py-10">
      <header>
        <h1 className="text-4xl">Tayori</h1>
        <p className="mt-2">
          Record up to 28 seconds. This page checks that your phone can record
          and play a clip.
        </p>
      </header>
      <AudioCheck />
    </main>
  );
}
