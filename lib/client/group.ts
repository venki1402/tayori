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
  /** A visitor's private copy of a demo group. */
  demo: boolean;
  slackConnected: boolean;
  /** The bot posts the show's audio to a channel. */
  slackChannel: boolean;
  slackLang: string;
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
    failReason: string | null;
  };
  latestShowDate: string | null;
  earlierShows: number;
  members: Member[];
};
