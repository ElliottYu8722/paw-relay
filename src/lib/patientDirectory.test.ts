import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_PETS } from "../data/demoData.ts";
import { seedSnapshot } from "./cloud/seed.ts";
import {
  FRIEND_CODE_NOT_FOUND,
  filterPatientDirectory,
  listPatientDirectory,
  lookupPetByFriendCode,
  matchHandoffToPatient,
  scopePatientsToVet,
  sortPatientDirectory,
  suggestNextCaseNo,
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

test("a vet directory lists only that doctor's cloud patients, with the link's owner and case number", () => {
  const links = seedSnapshot(0).links;
  const lee = scopePatientsToVet(INITIAL_PETS, links, "vet-lee");
  const yu = scopePatientsToVet(INITIAL_PETS, links, "vet-yu");
  const chen = scopePatientsToVet(INITIAL_PETS, links, "vet-chen");

  assert.deepEqual(lee.map((pet) => pet.name), ["布丁"]);
  assert.equal(lee[0]?.ownerName, "林小姐");
  assert.equal(lee[0]?.caseNo, "TY-7K3P-01");
  assert.notEqual(lee[0]?.ownerName, INITIAL_PETS.find((pet) => pet.id === "pet-pudding")?.ownerName);
  assert.equal(lee.some((pet) => pet.name === "麻糬" || pet.name === "歐弟"), false);

  assert.deepEqual(yu.map((pet) => pet.id), ["pet-mochi"]);
  assert.equal(yu[0]?.caseNo, "TY-9M2Q-01");
  assert.equal(yu[0]?.ownerName, "陳先生");
  assert.equal(yu.some((pet) => pet.id === "pet-pudding"), false);

  assert.deepEqual(chen.map((pet) => pet.id), ["pet-odi"]);
  assert.equal(chen[0]?.caseNo, "ZL-4B8N-01");
  assert.equal(listPatientDirectory(lee, "麻糬", "petName").length, 0);
  assert.deepEqual(listPatientDirectory(lee, "TY-7K3P", "caseNo").map((pet) => pet.id), ["pet-pudding"]);
});

test("matchHandoffToPatient matches existing case or returns null for new patient creation", () => {
  const links = seedSnapshot(0).links;
  const lee = scopePatientsToVet(INITIAL_PETS, links, "vet-lee");
  const hit = matchHandoffToPatient(lee, { name: "布丁", species: "貓" });
  assert.equal(hit?.id, "pet-pudding");

  const miss = matchHandoffToPatient(lee, { name: "小白", species: "犬" });
  assert.equal(miss, null);

  assert.equal(suggestNextCaseNo("DR-7K3P", 1), "PR-7K3P-02");
  assert.equal(suggestNextCaseNo("DR-9M2Q", 0), "PR-9M2Q-01");
});
