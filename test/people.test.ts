import assert from "node:assert/strict";
import { test } from "node:test";
import type { Person } from "../lib/assignments.ts";
import { searchPeople, sortPeople } from "../lib/people.ts";

const people: Person[] = [["Åse", "Berg"], ["Bo", "Ørum"], ["Zoë Marie", "Ahm"], ["Anna", "Berg"], ["Øjvind", "Dahl"]].map(
  ([firstName, lastName], id) => ({ id, name: `${firstName} ${lastName}`, firstName, lastName }),
);
const names = (list: Person[]) => list.map((p) => p.firstName);

test("people are sorted by first or last name, both ways", () => {
  assert.deepEqual(names(sortPeople(people, "firstName")), ["Anna", "Bo", "Zoë Marie", "Øjvind", "Åse"]);
  assert.deepEqual(names(sortPeople(people, "firstName", true)), ["Åse", "Øjvind", "Zoë Marie", "Bo", "Anna"]);
  assert.deepEqual(names(sortPeople(people, "lastName")), ["Zoë Marie", "Anna", "Åse", "Øjvind", "Bo"]);
});

test("a search finds any part of the name", () => {
  assert.deepEqual(names(searchPeople(people, "")), names(people));
  assert.deepEqual(names(searchPeople(people, " berg AN")), ["Anna"]);
  assert.deepEqual(names(searchPeople(people, "zoe")), ["Zoë Marie"]);
  assert.deepEqual(names(searchPeople(people, "å")), ["Åse"]);
  assert.deepEqual(names(searchPeople(people, "x")), []);
});
