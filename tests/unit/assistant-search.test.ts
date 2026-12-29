import { describe, expect, it } from "vitest";
import {
  namedEvent,
  onlySmallTalk,
  rankEvents,
  searchText,
} from "@/lib/assistant-search";

const event = (title: string, category = "other", city = "Dhaka") => ({
  title,
  category: category as "other",
  description: "",
  venue: { name: "Hall", address: "", city },
});
const events = [
  event("Laugh Out Loud", "comedy"),
  event("Winter Jazz Night", "concert", "Sylhet"),
  event("Harry Potter and the Goblet of Fire", "film"),
  event("Harry Potter and the Half-Blood Prince", "film"),
  event("হাসির রাত"),
];
const titles = (list: { title: string }[]) => list.map(({ title }) => title);

describe("what the host's entries are searched for", () => {
  it.each([
    ["Is there parking?", "car"],
    ["গাড়ি কোথায় রাখব?", "parking"],
    ["গাড়ি কোথায় রাখব?", "parking"],
    ["খাবারের ব্যবস্থা আছে?", "food"],
    ["Can my kids come?", "children"],
    ["gari rakhar jayga ache?", "parking"],
  ])("%s also finds %s", (question, word) =>
    expect(searchText(question)).toContain(word),
  );
  it("does not take a word for another that begins like it", () => {
    expect(searchText("Do you take cards?")).toBe("Do you take cards?");
  });
  it("goes on from the question before, unless it has its own subject", () => {
    expect(searchText("and for two?", "Is there parking?")).toContain("car");
    expect(searchText("And food?", "Is there parking?")).not.toContain("car");
  });
  it("stays as short as the database wants it", () => {
    const long = searchText("parking ".repeat(62), "x".repeat(400));
    expect(long.length).toBeLessThanOrEqual(500);
  });
});

it("puts the events that fit first", () => {
  expect(titles(rankEvents(events, "any concerts in Sylhet?"))[0]).toBe(
    "Winter Jazz Night",
  );
  expect(titles(rankEvents(events, "what is on?"))).toEqual(titles(events));
});
it("knows which event is named, and does not guess between two", () => {
  expect(namedEvent(events, "price of winter jazz")?.title).toBe(
    "Winter Jazz Night",
  );
  expect(namedEvent(events, "harry potter goblet of fire")?.title).toBe(
    "Harry Potter and the Goblet of Fire",
  );
  expect(namedEvent(events, "হাসির রাত কবে?")?.title).toBe("হাসির রাত");
  expect(namedEvent(events, "When is harry potter?")).toBeNull();
  expect(namedEvent(events, "How do refunds work?")).toBeNull();
});
it("sees when a message is only polite", () => {
  expect(
    ["Hi", "hello sir!", "Assalamu alaikum", "হ্যালো"].map(onlySmallTalk),
  ).toEqual(Array(4).fill("greeting"));
  expect(["Thank you so much", "thanks"].map(onlySmallTalk)).toEqual(
    Array(2).fill("thanks"),
  );
  expect(onlySmallTalk("Hi, when does it start?")).toBeNull();
});
