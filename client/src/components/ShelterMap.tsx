import { useEffect } from "react";
import {
  CircleMarker,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import type { Shelter, SupportSite } from "../types";
import {
  formatShelterPopupPrograms,
  formatSupportPopupPrograms,
  groupSheltersByLocation,
  type ShelterLocation,
} from "../utils/geo";

const TORONTO_CENTER: [number, number] = [43.65107, -79.347015];

const defaultIcon = L.icon({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

L.Marker.prototype.options.icon = defaultIcon;

type FocusTarget = {
  lat: number;
  lon: number;
  name: string;
  address?: string;
  capacityLabel: string;
  showPopup?: boolean;
} | null;

type ShelterMapProps = {
  shelters: Shelter[];
  supportSites: SupportSite[];
  focus: FocusTarget;
  onShowDetails: (shelter: Shelter) => void;
};

function MapFocus({ focus }: { focus: FocusTarget }) {
  const map = useMap();

  useEffect(() => {
    if (!focus) return;
    map.setView([focus.lat, focus.lon], 14);
    if (focus.showPopup === false) {
      map.closePopup();
      return;
    }
    const content = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = focus.name;
    content.appendChild(title);
    content.appendChild(document.createElement("br"));

    const address = document.createElement("span");
    address.textContent = focus.address || "";
    content.appendChild(address);
    content.appendChild(document.createElement("br"));

    const capacity = document.createElement("span");
    capacity.textContent = focus.capacityLabel;
    capacity.style.whiteSpace = "pre-line";
    content.appendChild(capacity);

    L.popup().setLatLng([focus.lat, focus.lon]).setContent(content).openOn(map);
  }, [focus, map]);

  return null;
}

function supportColor(site: SupportSite): string {
  if (site.category === "cooling") return "#77848E";
  if (site.type === "Warming Centre") return "#576878";
  return "#33414D";
}

export function ShelterMap({
  shelters,
  supportSites,
  focus,
  onShowDetails,
}: ShelterMapProps) {
  const shelterLocations = groupSheltersByLocation(shelters).filter(
    (location): location is ShelterLocation & { lat: number; lon: number } =>
      typeof location.lat === "number" && typeof location.lon === "number"
  );

  const supportWithCoords = supportSites.filter(
    (s): s is SupportSite & { lat: number; lon: number } =>
      typeof s.lat === "number" && typeof s.lon === "number"
  );
  const supportLocations = new Map<
    string,
    {
      sites: (SupportSite & { lat: number; lon: number })[];
      lat: number;
      lon: number;
    }
  >();
  for (const site of supportWithCoords) {
    const key = JSON.stringify([
      site.name.trim().toLowerCase(),
      site.lat,
      site.lon,
    ]);
    const location = supportLocations.get(key);
    if (location) location.sites.push(site);
    else {
      supportLocations.set(key, {
        sites: [site],
        lat: site.lat,
        lon: site.lon,
      });
    }
  }

  return (
    <section className="map-section" aria-labelledby="map-heading">
      <div className="section-header">
        <h2 id="map-heading">Map</h2>
        <p>
          Shelters as pins · warming, respite, and cooling sites as circles
        </p>
      </div>
      <div className="map-frame">
        <MapContainer
          center={TORONTO_CENTER}
          zoom={11}
          scrollWheelZoom={false}
          className="map"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {shelterLocations.map((location) => {
            const profileShelter = location.profileShelter;
            const programLabels = formatShelterPopupPrograms(
              location.programs
            );
            return (
              <Marker
                key={location.id}
                position={[location.lat, location.lon]}
              >
                <Popup>
                  <strong>{location.shelter.LOCATION_NAME}</strong>
                  <br />
                  {location.shelter.LOCATION_ADDRESS || "Address unavailable"}
                  {location.programs.map((program, index) => (
                    <div key={`${program.PROGRAM_NAME || "program"}-${index}`}>
                      {programLabels[index]}
                      {program.SECTOR ? ` · ${program.SECTOR}` : ""}
                    </div>
                  ))}
                  {profileShelter ? (
                    <button
                      type="button"
                      className="map-info-button"
                      aria-label={`View extra information for ${location.shelter.LOCATION_NAME}`}
                      title="View extra information"
                      onClick={() => onShowDetails(profileShelter)}
                    >
                      i
                    </button>
                  ) : null}
                </Popup>
              </Marker>
            );
          })}
          {Array.from(supportLocations.entries()).map(([key, location]) => {
            const programLabels = formatSupportPopupPrograms(
              location.sites[0],
              location.sites
            );

            return (
              <CircleMarker
                key={key}
                center={[location.lat, location.lon]}
                radius={8}
                pathOptions={{
                  color: supportColor(location.sites[0]),
                  fillColor: supportColor(location.sites[0]),
                  fillOpacity: location.sites.some((site) => site.available)
                    ? 0.7
                    : 0.35,
                  weight: 1.5,
                }}
              >
                <Popup>
                  <strong>{location.sites[0].name}</strong>
                  <br />
                  {location.sites[0].address || "Address unavailable"}
                  {programLabels.map((label, index) => (
                    <div key={`${key}-${index}`}>{label}</div>
                  ))}
                </Popup>
              </CircleMarker>
            );
          })}
          <MapFocus focus={focus} />
        </MapContainer>
      </div>
    </section>
  );
}
