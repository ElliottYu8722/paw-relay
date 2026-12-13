import assert from "node:assert/strict";
import test from "node:test";
import { breedPressed, breedStillFits, breedText, filterBreeds, normalizeStoredBreed } from "./breeds.ts";
import { computeHighRiskFactors, sanitizePetHighRiskFactors } from "./petUtils.ts";
import type { PetProfile } from "../types/pet.ts";

function pet(partial: Partial<PetProfile>): PetProfile {
  return {
    id: "p",
    name: "歐弟",
    species: "dog",
    ageYears: 4,
    weightKg: 10,
    neutered: true,
    sex: "male",
    avatarEmoji: "歐",
    chronicConditions: [],
    allergies: [],
    highRiskFactors: [],
    primaryClinic: "",
    ...partial,
  };
}

test("breed search follows species and nicknames, and old records without breed do not crash", () => {
  assert.deepEqual(filterBreeds("dog", "豺犬"), ["柴犬"]);
  assert.ok(filterBreeds("cat", "英短").includes("英國短毛貓"));
  assert.equal(filterBreeds("cat", "柴").length, 0);
  assert.equal(normalizeStoredBreed(undefined), undefined);
  assert.equal(normalizeStoredBreed("  "), undefined);
  assert.equal(normalizeStoredBreed("柴犬"), "柴犬");
  const legacy = sanitizePetHighRiskFactors(pet({ breed: undefined }));
  assert.equal(legacy.breed, undefined);
  assert.equal(breedText(legacy.breed), "品種未填");
  assert.equal(breedStillFits("dog", "柴犬"), true);
  assert.equal(breedStillFits("cat", "柴犬"), false);
  const factors = computeHighRiskFactors({ species: "cat", sex: "male", ageYears: 4, chronicConditions: [] });
  const shiba = sanitizePetHighRiskFactors(pet({ species: "cat", sex: "male", breed: "柴犬", highRiskFactors: factors }));
  const british = sanitizePetHighRiskFactors(pet({ species: "cat", sex: "male", breed: "英國短毛貓", highRiskFactors: factors }));
  assert.deepEqual(shiba.highRiskFactors, british.highRiskFactors);
  assert.notEqual(shiba.breed, british.breed);
  assert.ok(factors.some((item) => item.includes("公貓")));
  const custom = breedPressed("橘白", "dog");
  assert.equal(custom.other, true);
  assert.equal(custom.uncertain, false);
  const unsure = breedPressed("不確定", "dog");
  assert.equal(unsure.uncertain, true);
  assert.equal(unsure.other, false);
  const cleared = breedPressed("", "dog");
  assert.equal(cleared.uncertain || cleared.other, false);
});
