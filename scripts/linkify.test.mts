import assert from "node:assert/strict";
import { test } from "node:test";
import { splitLinks, hasLinks } from "../lib/linkify.ts";

const links = (s: string) => splitLinks(s).filter((p) => p.href).map((p) => `${p.text} -> ${p.href}`);

test("phones", () => {
  assert.deepEqual(links("National DV Hotline: 800-799-7233."), ["800-799-7233 -> tel:8007997233"]);
  assert.deepEqual(links("2-1-1 • 211sandiego.org • countywide referrals"), ["2-1-1 -> tel:211", "211sandiego.org -> https://211sandiego.org"]);
  assert.deepEqual(links("988, press 1"), ["988 -> tel:988"]);
  assert.deepEqual(links("HHSA; 211"), ["211 -> tel:211"]);
  assert.deepEqual(links("City: 858-694-7000"), ["858-694-7000 -> tel:8586947000"]);
  assert.deepEqual(links("Kaiser: 855-839-7613."), ["855-839-7613 -> tel:8558397613"]);
});
test("websites keep paths and drop trailing punctuation", () => {
  assert.deepEqual(links("rtfhsd.org/get-help/ • CES access"), ["rtfhsd.org/get-help/ -> https://rtfhsd.org/get-help/"]);
  assert.deepEqual(links("sandiego.gov/homelessness-strategies-and-solutions/assistance • City"), ["sandiego.gov/homelessness-strategies-and-solutions/assistance -> https://sandiego.gov/homelessness-strategies-and-solutions/assistance"]);
  assert.deepEqual(links("Visit benefitscal.com."), ["benefitscal.com -> https://benefitscal.com"]);
  assert.deepEqual(links("va.gov/san-diego-health-care/ • vvsd.net"), ["va.gov/san-diego-health-care/ -> https://va.gov/san-diego-health-care/", "vvsd.net -> https://vvsd.net"]);
});
test("emails", () => { assert.deepEqual(links("write to help@example.org today"), ["help@example.org -> mailto:help@example.org"]); });
test("no false links", () => {
  assert.equal(hasLinks("Father Joe's Villages; San Diego Rescue Mission"), false);
  assert.equal(hasLinks("DMV homeless fee waiver (DL 933)"), false);
  assert.equal(hasLinks("Community C.A.R.E. events / DMV"), false);
  assert.equal(hasLinks("HSSD L.I.F.T. / multidisciplinary case conferencing"), false);
  assert.equal(hasLinks("HomelessCourtProgram"), false);
  assert.equal(hasLinks("Room 2110 and 19880"), false);
});
test("text is preserved", () => {
  const s = "Access and Crisis Line: 888-724-7240 • 988 crisis support • 911 immediate • sandiegocounty.gov/bhs";
  assert.equal(splitLinks(s).map((p) => p.text).join(""), s);
});
