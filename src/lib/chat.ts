import { useSyncExternalStore } from "react";
import type { AssistantAnswer } from "@/lib/assistant";

/** What the page that is open is about, for the questions asked there. */
export type ChatPlace = {
  slug: string;
  title: string;
  /** The visitor's own booking, on its page. */
  booking: string | null;
};
export type Turn = AssistantAnswer & {
  question: string;
  /** Where it was asked. */
  about: string | null;
  booking: string | null;
};
type Chat = {
  turns: Turn[];
  place: ChatPlace | null;
  /** Under the last answer: where a booking's page puts its own steps. */
  slot: HTMLElement | null;
};

// One conversation for the whole visit. It lives in this tab only, so it goes
// on from page to page and after a reload, and ends with the tab.
const key = "tixwix:chat";
const mostTurns = 30;
const empty: Chat = { turns: [], place: null, slot: null };
let chat = empty;
let read = false;
const listeners = new Set<() => void>();

function stored(): Turn[] {
  try {
    const turns: unknown = JSON.parse(sessionStorage.getItem(key) ?? "[]");
    return Array.isArray(turns)
      ? turns.filter(
          (turn) =>
            typeof turn?.question === "string" && Array.isArray(turn.sources),
        )
      : [];
  } catch {
    return [];
  }
}
function current() {
  if (!read) {
    read = true;
    chat = { ...chat, turns: stored() };
  }
  return chat;
}
function change(next: Partial<Chat>) {
  chat = { ...current(), ...next };
  listeners.forEach((tell) => tell());
}
function keep(turns: Turn[]) {
  change({ turns });
  try {
    if (turns.length) sessionStorage.setItem(key, JSON.stringify(turns));
    else sessionStorage.removeItem(key);
  } catch {
    // Without storage the conversation lasts until the page is loaded again.
  }
}

export const addTurn = (turn: Turn) =>
  keep([...current().turns, turn].slice(-mostTurns));
export const forgetChat = () => {
  if (current().turns.length) keep([]);
};
export const setChatPlace = (place: ChatPlace | null) => change({ place });
export const setChatSlot = (slot: HTMLElement | null) => {
  if (current().slot !== slot) change({ slot });
};

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
export const useChat = () =>
  useSyncExternalStore(subscribe, current, () => empty);

/** The site's header says it. Pages that are the same for everybody only know it
    in the browser. Null until then. */
export const useSignedIn = () =>
  useSyncExternalStore(
    () => () => {},
    () => !!document.querySelector("[data-signed-in]"),
    () => null,
  );
