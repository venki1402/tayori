"use client";

export type Member = { id: string; name: string; listenLang: string; role: string; posted: boolean };
export type Group = {
  id: string;
  name: string;
  type: string;
  role: "owner" | "member";
  me: string;
  inviteCode: string;
  giveToGet: boolean;
  streak: number;
  missedMentionPaused: boolean;
  cutoffTime: string;
  timeZone: string;
  openShow: {
    date: string;
    noteCount: number;
    status: string;
    buildsLeft: number;
    question: string;
    withheld: number;
  };
  latestShowDate: string | null;
  members: Member[];
};

/** "27 December" from "2026-12-27". */
export function niceDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}
