// Imports TypeScript directly; requires Node's type stripping
// (--experimental-strip-types on Node 22.6–22.17, on by default afterwards).
import test from "node:test";
import assert from "node:assert/strict";
import {
  findNearest,
  formatOccupiedCapacity,
  formatOpenCapacity,
  formatShelterPopupPrograms,
  formatSupportPopupPrograms,
  groupSheltersByLocation,
  getShelterLocationKey,
  getDistance,
  sortByDistance,
} from "../client/src/utils/geo.ts";

const CN_TOWER = { lat: 43.6426, lon: -79.3871 };
const OTTAWA_PARLIAMENT = { lat: 45.4236, lon: -75.7009 };

test("getDistance is zero for identical points and symmetric", () => {
  assert.equal(getDistance(CN_TOWER.lat, CN_TOWER.lon, CN_TOWER.lat, CN_TOWER.lon), 0);
  const there = getDistance(CN_TOWER.lat, CN_TOWER.lon, OTTAWA_PARLIAMENT.lat, OTTAWA_PARLIAMENT.lon);
  const back = getDistance(OTTAWA_PARLIAMENT.lat, OTTAWA_PARLIAMENT.lon, CN_TOWER.lat, CN_TOWER.lon);
  assert.equal(there, back);
});

test("getDistance returns great-circle kilometres (Toronto to Ottawa is about 350 km)", () => {
  const km = getDistance(CN_TOWER.lat, CN_TOWER.lon, OTTAWA_PARLIAMENT.lat, OTTAWA_PARLIAMENT.lon);
  assert.ok(km > 345 && km < 360, `got ${km}`);
});

test("sortByDistance orders places nearest-first and leaves places without coordinates last", () => {
  const places = [
    { name: "far", lat: 43.8, lon: -79.2 },
    { name: "unmapped", lat: null, lon: null },
    { name: "near", lat: 43.645, lon: -79.39 },
  ];

  const sorted = sortByDistance(CN_TOWER, places);
  assert.deepEqual(
    sorted.map((place) => place.name),
    ["near", "far", "unmapped"]
  );
  assert.equal(places[0].name, "far");
});

test("findNearest picks the closest place and skips places without coordinates", () => {
  const places = [
    { name: "unmapped", lat: null, lon: null },
    { name: "far", lat: 43.8, lon: -79.2 },
    { name: "near", lat: 43.645, lon: -79.39 },
  ];
  const nearest = findNearest(CN_TOWER, places);
  assert.equal(nearest?.place.name, "near");
  assert.ok(nearest.distanceKm < 1);
});

test("findNearest keeps the first of equally distant places", () => {
  const places = [
    { name: "first", lat: 43.65, lon: -79.38 },
    { name: "second", lat: 43.65, lon: -79.38 },
  ];
  assert.equal(findNearest(CN_TOWER, places)?.place.name, "first");
});

test("findNearest returns null when no place has coordinates", () => {
  assert.equal(findNearest(CN_TOWER, []), null);
  assert.equal(findNearest(CN_TOWER, [{ lat: null, lon: null }]), null);
});

test("getShelterLocationKey groups programs by physical location", () => {
  assert.equal(
    getShelterLocationKey({ LOCATION_ID: 12, LOCATION_NAME: "Shelter" }),
    "id:12"
  );
  assert.equal(
    getShelterLocationKey({ LOCATION_NAME: "  Shelter Name " }),
    "name:shelter name"
  );
});

test("groupSheltersByLocation keeps program capacities separate", () => {
  const locations = groupSheltersByLocation([
    {
      LOCATION_ID: 12,
      LOCATION_NAME: "Shared Shelter",
      PROGRAM_NAME: "Program A",
      CAPACITY_ACTUAL_BED: 2,
      OCCUPIED_BEDS: 1,
      lat: 43.6,
      lon: -79.3,
    },
    {
      LOCATION_ID: 12,
      LOCATION_NAME: "Shared Shelter",
      PROGRAM_NAME: "Program B",
      CAPACITY_ACTUAL_BED: 9,
      OCCUPIED_BEDS: 7,
      lat: 43.6,
      lon: -79.3,
    },
  ]);

  assert.equal(locations.length, 1);
  assert.deepEqual(
    locations[0].programs.map((program) => [
      program.PROGRAM_NAME,
      formatOpenCapacity(program),
    ]),
    [
      ["Program A", "1 bed open"],
      ["Program B", "2 beds open"],
    ]
  );
});

test("formatOpenCapacity reports only available rooms or beds", () => {
  assert.equal(
    formatOpenCapacity({ CAPACITY_ACTUAL_ROOM: "40", OCCUPIED_ROOMS: "38" }),
    "2 rooms open"
  );
  assert.equal(
    formatOpenCapacity({
      CAPACITY_ACTUAL_ROOM: null,
      CAPACITY_ACTUAL_BED: 12,
      OCCUPIED_BEDS: 9,
    }),
    "3 beds open"
  );
  assert.equal(
    formatOpenCapacity({ CAPACITY_ACTUAL_BED: 2, OCCUPIED_BEDS: 1 }),
    "1 bed open"
  );
  assert.equal(
    formatOpenCapacity({ CAPACITY_ACTUAL_BED: 10, OCCUPIED_BEDS: 10 }),
    "0 beds open"
  );
  assert.equal(formatOpenCapacity({}), "Capacity unavailable");
});

test("shelter map popups show program names only when a location has multiple programs", () => {
  const singleProgram = {
    PROGRAM_NAME: "Single Program",
    CAPACITY_ACTUAL_BED: 4,
    OCCUPIED_BEDS: 1,
  };
  const multiplePrograms = [
    { ...singleProgram },
    {
      PROGRAM_NAME: "Second Program",
      CAPACITY_ACTUAL_BED: 8,
      OCCUPIED_BEDS: 5,
    },
  ];

  assert.deepEqual(formatShelterPopupPrograms([singleProgram]), ["3 beds open"]);
  assert.deepEqual(formatShelterPopupPrograms(multiplePrograms), [
    "Single Program · 3 beds open",
    "Second Program · 3 beds open",
  ]);
});

test("support map popups show names for multiple programs and collapse duplicate centre entries", () => {
  const coolingCentre = {
    id: "cooling-1",
    name: "Metro Hall",
    address: "55 John St",
    postalCode: null,
    type: "Cooling Centre",
    category: "cooling",
    available: true,
    lat: 43.6,
    lon: -79.4,
  };
  const duplicateCoolingCentre = { ...coolingCentre, id: "cooling-2" };
  const overnightProgram = {
    id: "overnight-1",
    ...coolingCentre,
    type: "24-Hour Respite Site",
    category: "overnight",
    programName: "Winter Respite",
    CAPACITY_ACTUAL_BED: 6,
    OCCUPIED_BEDS: 2,
  };

  assert.deepEqual(
    formatSupportPopupPrograms(coolingCentre, [
      coolingCentre,
      duplicateCoolingCentre,
    ]),
    ["Cooling Centre"]
  );
  assert.deepEqual(
    formatSupportPopupPrograms(coolingCentre, [
      coolingCentre,
      overnightProgram,
    ]),
    ["Cooling Centre", "Winter Respite: 4 beds open"]
  );
});

test("formatOccupiedCapacity reports only occupied rooms or beds", () => {
  assert.equal(
    formatOccupiedCapacity({
      CAPACITY_ACTUAL_ROOM: "40",
      OCCUPIED_ROOMS: "38",
    }),
    "38 of 40 rooms occupied"
  );
  assert.equal(
    formatOccupiedCapacity({
      CAPACITY_ACTUAL_ROOM: null,
      CAPACITY_ACTUAL_BED: 12,
      OCCUPIED_BEDS: 9,
    }),
    "9 of 12 beds occupied"
  );
  assert.equal(
    formatOccupiedCapacity({
      CAPACITY_ACTUAL_BED: 12,
      OCCUPIED_BEDS: null,
    }),
    "0 of 12 beds occupied"
  );
  assert.equal(formatOccupiedCapacity({}), "Capacity unavailable");
});
