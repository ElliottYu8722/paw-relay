import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_PETS } from "../data/demoData.ts";
import {
  FRIEND_CODE_NOT_FOUND,
  filterPatientDirectory,
  listPatientDirectory,
  lookupPetByFriendCode,
  sortPatientDirectory,
} from "./patientDirectory.ts";

test("demo pets carry owner names and case numbers", () => {
  assert.ok(INITIAL_PETS.length >= 3);
  for (const pet of INITIAL_PETS) {
    assert.equal(typeof pet.ownerName, "string");
    assert.ok(pet.ownerName && pet.ownerName.trim().length > 0);
    assert.match(pet.caseNo || "", /^PR-\d{4}-\d{3}$/);
  }
});

test("patient directory search matches owner name, pet name, and case number", () => {
  const pudding = INITIAL_PETS.find((pet) => pet.name === "布丁");
  const mochi = INITIAL_PETS.find((pet) => pet.name === "麻糬");
  const odi = INITIAL_PETS.find((pet) => pet.name === "歐弟");
  assert.ok(pudding && mochi && odi);

  assert.deepEqual(
    filterPatientDirectory(INITIAL_PETS, pudding.ownerName || "").map((pet) => pet.id),
    [pudding.id]
  );
  assert.deepEqual(
    filterPatientDirectory(INITIAL_PETS, "麻糬").map((pet) => pet.id),
    [mochi.id]
  );
  assert.deepEqual(
    filterPatientDirectory(INITIAL_PETS, (odi.caseNo || "").toLowerCase()).map((pet) => pet.id),
    [odi.id]
  );
  assert.equal(filterPatientDirectory(INITIAL_PETS, "沒有這個人").length, 0);
  assert.equal(filterPatientDirectory(INITIAL_PETS, "   ").length, INITIAL_PETS.length);
});

test("patient directory sorts by owner, pet name, and case number", () => {
  const byOwner = sortPatientDirectory(INITIAL_PETS, "ownerName").map((pet) => pet.ownerName);
  const ownerSorted = [...byOwner].sort((a, b) =>
    (a || "").localeCompare(b || "", "zh-Hant", { numeric: true, sensitivity: "base" })
  );
  assert.deepEqual(byOwner, ownerSorted);
  assert.notDeepEqual(byOwner, [...byOwner].reverse());

  assert.deepEqual(
    sortPatientDirectory(INITIAL_PETS, "petName").map((pet) => pet.name),
    ["布丁", "麻糬", "歐弟"]
  );
  assert.deepEqual(
    sortPatientDirectory(INITIAL_PETS, "caseNo").map((pet) => pet.caseNo),
    ["PR-2026-001", "PR-2026-008", "PR-2026-014"]
  );

  const searched = listPatientDirectory(INITIAL_PETS, "林", "caseNo");
  assert.deepEqual(
    searched.map((pet) => pet.caseNo),
    ["PR-2026-001"]
  );
});

test("unrecognized friend code returns an error and does not fall back to another pet", () => {
  const activePet = INITIAL_PETS[0];
  const missed = lookupPetByFriendCode(INITIAL_PETS, "PAW-NOT-REAL");
  assert.equal(missed.pet, null);
  assert.equal(missed.error, FRIEND_CODE_NOT_FOUND);
  assert.notEqual(missed.pet, activePet);

  const hit = lookupPetByFriendCode(INITIAL_PETS, " paw-pud301 ");
  assert.equal(hit.error, null);
  assert.equal(hit.pet?.id, "pet-pudding");
  assert.notEqual(hit.pet?.id, INITIAL_PETS.find((pet) => pet.id !== "pet-pudding")?.id);

  assert.deepEqual(lookupPetByFriendCode(INITIAL_PETS, "   "), { pet: null, error: null });
});
