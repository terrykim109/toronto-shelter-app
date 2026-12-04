import { useCallback, useEffect, useRef, useState } from "react";
import { CommunityChat } from "./components/CommunityChat";
import { PostalSearch } from "./components/PostalSearch";
import { ShelterList } from "./components/ShelterList";
import { ShelterMap } from "./components/ShelterMap";
import { SupportSites } from "./components/SupportSites";
import { WeatherWidget } from "./components/WeatherWidget";
import type {
  GeocodeResult,
  Shelter,
  SupportSite,
  SupportSitesResponse,
} from "./types";
import {
  formatShelterPopupPrograms,
  formatSupportPopupPrograms,
  findNearest,
  getShelterLocationKey,
} from "./utils/geo";

function getProgramsAtLocation(
  shelter: Shelter,
  shelters: Shelter[]
): Shelter[] {
  const locationKey = getShelterLocationKey(shelter);
  return shelters.filter(
    (program) => getShelterLocationKey(program) === locationKey
  );
}

function shelterAvailabilityLabel(
  shelter: Shelter,
  shelters: Shelter[]
): string {
  const programs = getProgramsAtLocation(shelter, shelters);
  return formatShelterPopupPrograms(programs).join("\n");
}

function nearestStatus(
  shelter: Shelter,
  programs: Shelter[],
  distanceKm: number,
  origin: string
): string {
  const count = programs.length;
  return `Nearest available: ${shelter.LOCATION_NAME} · ${count} open ${
    count === 1 ? "program" : "programs"
  } (${distanceKm.toFixed(1)} km from ${origin})`;
}

function supportAvailabilityLabel(
  site: SupportSite,
  supportSites: SupportSite[]
): string {
  return formatSupportPopupPrograms(site, supportSites).join("\n");
}

type FocusTarget = {
  lat: number;
  lon: number;
  name: string;
  address?: string;
  capacityLabel: string;
  showPopup?: boolean;
} | null;

export default function App() {
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [overnight, setOvernight] = useState<SupportSite[]>([]);
  const [cooling, setCooling] = useState<SupportSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [supportLoading, setSupportLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [focus, setFocus] = useState<FocusTarget>(null);
  const [selectedShelter, setSelectedShelter] = useState<Shelter | null>(null);
  const [searchResultId, setSearchResultId] = useState<string | number | null>(
    null
  );
  const [sortOrigin, setSortOrigin] = useState<{
    lat: number;
    lon: number;
  } | null>(null);
  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lon: number;
  } | null>(null);
  const [locationMessage, setLocationMessage] = useState(
    "Your browser may ask permission to use your location. You can enter a postal code instead."
  );
  const [detailRevealRequest, setDetailRevealRequest] = useState(0);
  const manualSearchStarted = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function loadShelters() {
      setLoading(true);
      try {
        const response = await fetch("/api/shelters");
        if (!response.ok) {
          throw new Error("Could not load shelter data.");
        }
        const data: Shelter[] = await response.json();
        if (!cancelled) {
          setShelters(data);
          setError(null);
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setError("Unable to load shelter occupancy data right now.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    async function loadSupportSites() {
      setSupportLoading(true);
      try {
        const response = await fetch("/api/support-sites");
        if (!response.ok) {
          throw new Error("Could not load support sites.");
        }
        const data: SupportSitesResponse = await response.json();
        if (!cancelled) {
          setOvernight(data.overnight || []);
          setCooling(data.cooling || []);
        }
      } catch (err) {
        console.error(err);
        if (!cancelled) {
          setOvernight([]);
          setCooling([]);
        }
      } finally {
        if (!cancelled) setSupportLoading(false);
      }
    }

    loadShelters();
    loadSupportSites();
    return () => {
      cancelled = true;
    };
  }, []);

  const focusPlace = useCallback(
    (
      place: {
        lat: number | null;
        lon: number | null;
        name: string;
        address?: string | null;
        capacityLabel: string;
      },
      options?: { scrollToMap?: boolean }
    ) => {
      if (place.lat == null || place.lon == null) {
        setError("That location does not have map coordinates yet.");
        return;
      }

      setError(null);
      setFocus({
        lat: place.lat,
        lon: place.lon,
        name: place.name,
        address: place.address || undefined,
        capacityLabel: place.capacityLabel,
      });

      if (options?.scrollToMap) {
        document.getElementById("map-heading")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }
    },
    []
  );

  useEffect(() => {
    let active = true;

    if (!navigator.geolocation) {
      setLocationMessage(
        "Location isn't available in this browser. Enter a postal code to find nearby shelters."
      );
      return () => {
        active = false;
      };
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!active || manualSearchStarted.current) return;
        const point = { lat: coords.latitude, lon: coords.longitude };
        setUserLocation(point);
        setSortOrigin(point);
        setFocus({
          ...point,
          name: "Your location",
          capacityLabel: "Shelters are sorted by distance.",
          showPopup: false,
        });
        setLocationMessage(
          "Showing shelters near your location. Enter a postal code to search another area."
        );
      },
      (geolocationError) => {
        if (!active || manualSearchStarted.current) return;
        setLocationMessage(
          geolocationError.code === geolocationError.PERMISSION_DENIED
            ? "Location access wasn't granted. You can still search by postal code."
            : "Couldn't determine your location. You can still search by postal code."
        );
      },
      { enableHighAccuracy: false, maximumAge: 300000, timeout: 10000 }
    );

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!userLocation || loading || manualSearchStarted.current) return;
    const nearest = findNearest(userLocation, shelters);
    if (!nearest) {
      setStatus("No mapped shelters are available to sort by distance.");
      return;
    }

    const programs = getProgramsAtLocation(nearest.place, shelters);
    setStatus(
      nearestStatus(nearest.place, programs, nearest.distanceKm, "your location")
    );
    setSearchResultId(getShelterLocationKey(nearest.place));
    setFocus({
      lat: nearest.place.lat,
      lon: nearest.place.lon,
      name: nearest.place.LOCATION_NAME,
      address: nearest.place.LOCATION_ADDRESS,
      capacityLabel: shelterAvailabilityLabel(nearest.place, shelters),
    });
  }, [loading, shelters, userLocation]);

  const focusShelter = useCallback(
    (shelter: Shelter, options?: { scrollToMap?: boolean }) => {
      setSelectedShelter(shelter.profile ? shelter : null);
      focusPlace(
        {
          lat: shelter.lat,
          lon: shelter.lon,
          name: shelter.LOCATION_NAME,
          address: shelter.LOCATION_ADDRESS,
          capacityLabel: shelterAvailabilityLabel(shelter, shelters),
        },
        { scrollToMap: options?.scrollToMap ?? !shelter.profile }
      );
    },
    [focusPlace, shelters]
  );

  const selectShelter = useCallback(
    (shelter: Shelter) => {
      setSearchResultId(null);
      focusShelter(shelter);
    },
    [focusShelter]
  );

  const showShelterDetails = useCallback(
    (shelter: Shelter) => {
      setSearchResultId(null);
      setSelectedShelter(shelter);
      setDetailRevealRequest((request) => request + 1);
    },
    []
  );

  const closeShelterDetail = useCallback(() => {
    setSelectedShelter(null);
  }, []);

  const focusSupportSite = useCallback(
    (site: SupportSite) => {
      focusPlace(
        {
          lat: site.lat,
          lon: site.lon,
          name: site.name,
          address: site.address,
          capacityLabel: supportAvailabilityLabel(site, [
            ...overnight,
            ...cooling,
          ]),
        },
        { scrollToMap: true }
      );
    },
    [cooling, focusPlace, overnight]
  );

  const handleSearch = useCallback(
    async (postal: string) => {
      if (!postal) return;

      setBusy(true);
      setError(null);
      setStatus(null);
      setSearchResultId(null);
      manualSearchStarted.current = true;

      try {
        const response = await fetch(
          `/api/geocode?postal=${encodeURIComponent(postal)}`
        );
        const payload = await response.json();

        if (!response.ok) {
          throw new Error(payload.error || "Postal code lookup failed.");
        }

        const point = payload as GeocodeResult;
        const nearest = findNearest(point, shelters);
        if (!nearest) {
          throw new Error("No mapped shelters are available yet.");
        }

        const programs = getProgramsAtLocation(nearest.place, shelters);
        setStatus(
          nearestStatus(nearest.place, programs, nearest.distanceKm, point.fsa)
        );
        setSearchResultId(getShelterLocationKey(nearest.place));
        setUserLocation(null);
        setSortOrigin({ lat: point.lat, lon: point.lon });
        setLocationMessage(
          "Showing shelters near your postal code. Enter another postal code to search a different area."
        );
        focusShelter(nearest.place, { scrollToMap: true });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Something went wrong.";
        setError(message);
      } finally {
        setBusy(false);
      }
    },
    [focusShelter, shelters]
  );

  const allSupportSites = [...overnight, ...cooling];

  return (
    <div className="page">
      <PostalSearch
        onSearch={handleSearch}
        busy={busy || loading}
        error={error}
        status={status}
        locationMessage={locationMessage}
      />
      <ShelterMap
        shelters={shelters}
        supportSites={allSupportSites}
        focus={focus}
        onShowDetails={showShelterDetails}
      />
      <ShelterList
        shelters={shelters}
        loading={loading}
        selectedId={
          selectedShelter ? getShelterLocationKey(selectedShelter) : null
        }
        priorityId={searchResultId}
        sortOrigin={sortOrigin}
        revealRequest={detailRevealRequest}
        onSelect={selectShelter}
        onClose={closeShelterDetail}
      />
      <SupportSites
        overnight={overnight}
        cooling={cooling}
        loading={supportLoading}
        onSelect={focusSupportSite}
      />
      <CommunityChat />
      <WeatherWidget />
      <footer className="footer">
        Occupancy and overnight service data from the City of Toronto Open Data
        portal. Cooling centres from Toronto GIS. Postal lookup uses a local
        Toronto FSA coordinate set. Shelter detail profiles were researched
        offline by AI agents from public sources and may not reflect same-day
        intake rules — call ahead when you can.
      </footer>
    </div>
  );
}
