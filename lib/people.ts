// Finding someone in a list of names.

import type { Person } from "./assignments.ts";

export type NameOrder = "firstName" | "lastName";

/** "Zoë" is also found as "zoe". Å stays å, because it is a letter of its own. */
const simple = (s: string): string =>
  s.toLowerCase().replace(/[^\u0000-\u007f]/g, (c) => (c === "å" ? c : c.normalize("NFD").replace(/[\u0300-\u036f]/g, "")));

/** The people whose name has every word of the search in it, in any order. */
export function searchPeople(people: Person[], search: string): Person[] {
  const words = simple(search.normalize("NFC")).split(/\s+/).filter(Boolean);
  return people.filter((p) => {
    const name = simple(p.name.normalize("NFC"));
    return words.every((w) => name.includes(w));
  });
}

/** Sorted the Danish way, where æ, ø and å come last. */
export function sortPeople(people: Person[], order: NameOrder, descending = false): Person[] {
  const other = order === "firstName" ? "lastName" : "firstName";
  const sorted = [...people].sort(
    (a, b) => a[order].localeCompare(b[order], "da") || a[other].localeCompare(b[other], "da"),
  );
  return descending ? sorted.reverse() : sorted;
}
