import assert from "node:assert/strict";
import { test } from "node:test";
import { buildIndex, search, type DirItem } from "../lib/fuzzy.ts";

const S = [{ code: "A", title: "Identification and vital documents" }, { code: "C", title: "Immediate needs" }, { code: "D", title: "Physical health" }, { code: "E", title: "Behavioral health" }, { code: "G", title: "CalAIM ECM and Community Supports" }, { code: "B", title: "Income and benefits" }];
let n = 0;
const I = (section_code: string, need: string, resource: string, keywords = ""): DirItem => ({ id: String(n++), section_code, need, resource, keywords });
const items = [
  I("A", "Birth certificate (California)", "County Vital Records; eligible fee waiver", "born records"),
  I("A", "Social Security card", "Social Security Administration", "ssn number replace"),
  I("C", "Meals", "Father Joe's Villages; San Diego Rescue Mission", "food hungry eat lunch dinner breakfast"),
  I("C", "Pet food / temporary pet care", "San Diego Humane Society", "dog cat animal"),
  I("B", "CalFresh", "HHSA; 211", "food stamps snap ebt groceries food"),
  I("D", "Dental care", "Family Health Centers; La Maestra", "dentist teeth tooth"),
  I("D", "Vision / eyeglasses", "Community clinics; Lions Optometric Vision Clinic", "eye glasses optometrist see"),
  I("D", "Medi-Cal enrollment", "HHSA; 211", "health insurance medicaid sign up"),
  I("D", "Primary care", "Family Health Centers; La Maestra", "doctor clinic checkup pcp"),
  I("E", "Suicide prevention", "988", "suicidal hotline lifeline crisis"),
  I("E", "Crisis response", "Mobile Crisis Response Team", "emergency mental health"),
  I("G", "Housing deposits", "Community Supports provider", "move in security deposit"),
];
const idx = buildIndex(items, S);
const top = (q: string) => search(idx, q).map((h) => h.item.need);

test("exact and plural", () => { assert.equal(top("meals")[0], "Meals"); assert.equal(top("meal")[0], "Meals"); });
test("typos", () => {
  assert.equal(top("dentel")[0], "Dental care");
  assert.equal(top("birht certificate")[0], "Birth certificate (California)");
    assert.ok(top("medi cal enrolment").includes("Medi-Cal enrollment"));
  assert.ok(top("sucide").includes("Suicide prevention"));
});
test("sounds like", () => { assert.ok(top("eyeglases").includes("Vision / eyeglasses")); assert.ok(top("dentel").includes("Dental care")); });
test("synonyms surface related entries", () => {
  const f = top("food");
  assert.ok(f.includes("Meals") && f.includes("CalFresh") && f.includes("Pet food / temporary pet care"));
  assert.ok(top("dentist").includes("Dental care"));
  assert.ok(top("i am hungry").includes("Meals"));
  assert.ok(top("doctor").includes("Primary care"));
});
test("sentences ignore filler words", () => { const r = top("I need help with food"); assert.ok(r.includes("Meals") && r.includes("CalFresh")); assert.deepEqual(r, top("food")); });
test("nonsense returns nothing", () => { assert.deepEqual(top("zzqxj"), []); assert.deepEqual(top(""), []); });
