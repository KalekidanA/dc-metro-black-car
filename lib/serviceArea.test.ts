import { test } from "node:test";
import assert from "node:assert/strict";
import { regionFromState, regionFromText, checkPickup, checkDropoff, servedAirport, tripArea } from "./serviceArea.ts";

test("regionFromState maps state codes and names", () => {
  assert.equal(regionFromState("DC"), "DC");
  assert.equal(regionFromState("District of Columbia"), "DC");
  assert.equal(regionFromState("va"), "VA");
  assert.equal(regionFromState("MD"), "MD");
  assert.equal(regionFromState("PA"), "OTHER");
  assert.equal(regionFromState(undefined), "UNKNOWN");
});

test("regionFromText detects Maryland, including BWI", () => {
  assert.equal(regionFromText("BWI Airport"), "MD");
  assert.equal(regionFromText("Baltimore/Washington International Thurgood Marshall Airport"), "MD");
  assert.equal(regionFromText("7101 Wisconsin Ave, Bethesda, MD 20814"), "MD");
  assert.equal(regionFromText("Silver Spring 20910"), "MD");
});

test("regionFromText detects DC and Virginia", () => {
  assert.equal(regionFromText("1600 Pennsylvania Ave NW, Washington, DC 20500"), "DC");
  assert.equal(regionFromText("Georgetown, Washington, DC"), "DC");
  assert.equal(regionFromText("Reagan National Airport (DCA)"), "VA");
  assert.equal(regionFromText("Dulles International Airport"), "VA");
  assert.equal(regionFromText("1 Saarinen Cir, Dulles 20166"), "VA"); // 201xx is VA, not DC
  assert.equal(regionFromText("Tysons, VA"), "VA");
  assert.equal(regionFromText("somewhere"), "UNKNOWN");
});

test("pickups: DC/VA ok, Maryland and other states blocked", () => {
  assert.equal(checkPickup("DC").status, "ok");
  assert.equal(checkPickup("VA").status, "ok");
  assert.equal(checkPickup("MD").status, "blocked");
  assert.equal(checkPickup("OTHER").status, "blocked");
  assert.equal(checkPickup("UNKNOWN").status, "unknown");
});

test("drop-offs: DC/VA ok, Maryland is 'we'll confirm', never blocked", () => {
  assert.equal(checkDropoff("DC").status, "ok");
  assert.equal(checkDropoff("VA").status, "ok");
  assert.equal(checkDropoff("MD").status, "confirm");
  assert.equal(checkDropoff("OTHER").status, "confirm");
});


test("servedAirport detects DCA and Dulles (IAD), not the town of Dulles or BWI", () => {
  assert.equal(servedAirport("Ronald Reagan Washington National Airport, Arlington, VA"), "DCA");
  assert.equal(servedAirport("DCA"), "DCA");
  assert.equal(servedAirport("Washington Dulles International Airport (IAD), 1 Saarinen Cir, Dulles, VA 20166"), "IAD");
  assert.equal(servedAirport("Dulles Airport"), "IAD");
  assert.equal(servedAirport("45020 Aviation Dr, Dulles, VA 20166"), null);
  assert.equal(servedAirport("Tysons, VA"), null);
  assert.equal(servedAirport("BWI Airport"), null);
});

test("tripArea: VA-only needs both ends in Virginia", () => {
  assert.equal(tripArea("VA", "VA"), "va_only");
  assert.equal(tripArea("DC", "VA"), "va_dc");
  assert.equal(tripArea("VA", "DC"), "va_dc");
  assert.equal(tripArea("DC", "DC"), "dc_only");
  assert.equal(tripArea("VA", "MD"), "other");
  assert.equal(tripArea("VA", "UNKNOWN"), "other");
});
