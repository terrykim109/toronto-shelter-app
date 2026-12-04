import type { Shelter, SupportSite } from "../types";

export type ShelterLocation = {
  id: string;
  shelter: Shelter;
  programs: Shelter[];
  profileShelter: Shelter | null;
  lat: number | null;
  lon: number | null;
};

export function getShelterLocationKey(
  shelter: Pick<Shelter, "LOCATION_ID" | "LOCATION_NAME">
): string {
  const locationId = String(shelter.LOCATION_ID ?? "").trim();
  return locationId
    ? `id:${locationId}`
    : `name:${shelter.LOCATION_NAME.trim().toLowerCase()}`;
}

export function groupSheltersByLocation(shelters: Shelter[]): ShelterLocation[] {
  const locations = new Map<string, ShelterLocation>();

  for (const shelter of shelters) {
    const id = getShelterLocationKey(shelter);
    let location = locations.get(id);
    if (!location) {
      location = {
        id,
        shelter,
        programs: [],
        profileShelter: null,
        lat: shelter.lat,
        lon: shelter.lon,
      };
      locations.set(id, location);
    }

    location.programs.push(shelter);
    if (!location.profileShelter && shelter.profile) {
      location.profileShelter = shelter;
    }
    if (
      (location.lat == null || location.lon == null) &&
      shelter.lat != null &&
      shelter.lon != null
    ) {
      location.lat = shelter.lat;
      location.lon = shelter.lon;
    }
  }

  return Array.from(locations.values());
}

export function getDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (val: number) => (val * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function sortByDistance<T extends { lat: number | null; lon: number | null }>(
  origin: { lat: number; lon: number },
  places: T[]
): T[] {
  function distance(place: T): number {
    if (typeof place.lat !== "number" || typeof place.lon !== "number") {
      return Number.POSITIVE_INFINITY;
    }
    return getDistance(origin.lat, origin.lon, place.lat, place.lon);
  }

  return [...places].sort((a, b) => {
    const distanceDifference = distance(a) - distance(b);
    return Number.isNaN(distanceDifference) ? 0 : distanceDifference;
  });
}

/**
 * Returns the place closest to the origin by great-circle distance, ignoring
 * places without coordinates. Ties keep the earliest place in the input.
 */
export function findNearest<T extends { lat: number | null; lon: number | null }>(
  origin: { lat: number; lon: number },
  places: T[]
): { place: T & { lat: number; lon: number }; distanceKm: number } | null {
  let nearest: { place: T & { lat: number; lon: number }; distanceKm: number } | null =
    null;

  for (const place of places) {
    if (typeof place.lat !== "number" || typeof place.lon !== "number") continue;
    const distanceKm = getDistance(origin.lat, origin.lon, place.lat, place.lon);
    if (!nearest || distanceKm < nearest.distanceKm) {
      nearest = { place: place as T & { lat: number; lon: number }, distanceKm };
    }
  }

  return nearest;
}

type CapacityRecord = {
  CAPACITY_ACTUAL_ROOM?: string | number | null;
  OCCUPIED_ROOMS?: string | number | null;
  CAPACITY_ACTUAL_BED?: string | number | null;
  OCCUPIED_BEDS?: string | number | null;
};

function getCapacityMeasure(
  shelter: CapacityRecord
): { unit: "room" | "bed"; capacity: number; occupied: number } | null {
  const roomCap = parseInt(String(shelter.CAPACITY_ACTUAL_ROOM ?? ""), 10);
  const roomOcc = parseInt(String(shelter.OCCUPIED_ROOMS ?? ""), 10);
  const bedCap = parseInt(String(shelter.CAPACITY_ACTUAL_BED ?? ""), 10);
  const bedOcc = parseInt(String(shelter.OCCUPIED_BEDS ?? ""), 10);

  if (!Number.isNaN(roomCap) && roomCap > 0 && roomCap > (roomOcc || 0)) {
    return { unit: "room", capacity: roomCap, occupied: roomOcc || 0 };
  }
  if (!Number.isNaN(bedCap) && bedCap > 0 && bedCap > (bedOcc || 0)) {
    return { unit: "bed", capacity: bedCap, occupied: bedOcc || 0 };
  }
  if (!Number.isNaN(roomCap) && roomCap > 0) {
    return { unit: "room", capacity: roomCap, occupied: roomOcc || 0 };
  }
  if (!Number.isNaN(bedCap) && bedCap > 0) {
    return { unit: "bed", capacity: bedCap, occupied: bedOcc || 0 };
  }

  return null;
}

export function formatOpenCapacity(shelter: CapacityRecord): string {
  const measure = getCapacityMeasure(shelter);
  if (!measure) return "Capacity unavailable";

  const open = Math.max(measure.capacity - measure.occupied, 0);
  const unit = measure.unit === "room" ? "room" : "bed";
  return `${open} ${open === 1 ? unit : `${unit}s`} open`;
}

export function formatShelterPopupPrograms(programs: Shelter[]): string[] {
  const multiplePrograms = programs.length > 1;
  return programs.map((program) => {
    const availability = formatOpenCapacity(program);
    if (!multiplePrograms) return availability;

    const name =
      program.PROGRAM_NAME || program.OVERNIGHT_SERVICE_TYPE || "Program";
    return `${name} · ${availability}`;
  });
}

export function formatSupportPopupPrograms(
  site: SupportSite,
  supportSites: SupportSite[]
): string[] {
  const programs = supportSites.filter(
    (candidate) =>
      candidate.name.trim().toLowerCase() === site.name.trim().toLowerCase() &&
      candidate.lat === site.lat &&
      candidate.lon === site.lon
  );
  const uniquePrograms = Array.from(
    new Map(
      programs.map((program) => [
        [
          program.category,
          program.type,
          program.programName?.trim().toLowerCase() || "",
          program.sector?.trim().toLowerCase() || "",
        ].join("|"),
        program,
      ])
    ).values()
  );
  const multiplePrograms = uniquePrograms.length > 1;

  return uniquePrograms.map((program) => {
    if (program.category === "cooling") return program.type;

    const programName = program.programName?.trim();
    const name =
      programName &&
      programName.toLowerCase() !== program.name.trim().toLowerCase()
        ? programName
        : program.type;
    const availability = program.available
      ? formatOpenCapacity(program)
      : `Full · ${formatOpenCapacity(program)}`;

    return multiplePrograms ? `${name}: ${availability}` : availability;
  });
}

export function formatOccupiedCapacity(shelter: CapacityRecord): string {
  const measure = getCapacityMeasure(shelter);
  if (!measure) return "Capacity unavailable";

  const unit = measure.unit === "room" ? "room" : "bed";
  return `${measure.occupied} of ${measure.capacity} ${
    measure.capacity === 1 ? unit : `${unit}s`
  } occupied`;
}
