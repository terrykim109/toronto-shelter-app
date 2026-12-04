import { useEffect, useMemo, useRef, useState } from "react";
import type { Shelter } from "../types";
import {
  formatOccupiedCapacity,
  groupSheltersByLocation,
  sortByDistance,
  type ShelterLocation,
} from "../utils/geo";

const PAGE_SIZE = 10;

type ShelterListProps = {
  shelters: Shelter[];
  loading: boolean;
  selectedId?: string | number | null;
  priorityId?: string | number | null;
  sortOrigin?: { lat: number; lon: number } | null;
  revealRequest?: number;
  onSelect: (shelter: Shelter) => void;
  onClose: () => void;
};

function accessLabel(access: string | undefined): string | null {
  if (!access || access === "unknown") return null;
  if (access === "walk-in") return "Walk-in";
  if (access === "referral") return "Referral";
  if (access === "mixed") return "Walk-in / referral";
  return null;
}

function hasEnrichment(location: ShelterLocation): boolean {
  return Boolean(location.profileShelter);
}

function ExpandedDetails({
  shelter,
  programs,
  onClose,
}: {
  shelter: Shelter;
  programs: Shelter[];
  onClose: () => void;
}) {
  const profile = shelter.profile;
  if (!profile) return null;

  const access = accessLabel(profile.access);

  return (
    <div className="shelter-expand" id="shelter-expand">
      <div className="shelter-expand-toolbar">
        <div>
          <p className="shelter-expand-capacity">Open programs</p>
          <ul className="shelter-expand-programs">
            {programs.map((program, index) => (
              <li
                key={`${program.PROGRAM_NAME || program.OVERNIGHT_SERVICE_TYPE || "program"}-${index}`}
              >
                {program.PROGRAM_NAME ||
                  program.OVERNIGHT_SERVICE_TYPE ||
                  "Program unavailable"}
                {" · "}
                {formatOccupiedCapacity(program)}
                {program.SECTOR ? ` · ${program.SECTOR}` : ""}
              </li>
            ))}
          </ul>
        </div>
        <button type="button" className="shelter-detail-close" onClick={onClose}>
          Collapse
        </button>
      </div>

      {profile.summary ? (
        <p className="shelter-detail-summary">{profile.summary}</p>
      ) : null}

      <dl className="shelter-detail-facts">
        {profile.whoServed ? (
          <div>
            <dt>Who it serves</dt>
            <dd>{profile.whoServed}</dd>
          </div>
        ) : null}
        {access ? (
          <div>
            <dt>Access</dt>
            <dd>{access}</dd>
          </div>
        ) : null}
        {profile.phone ? (
          <div>
            <dt>Phone</dt>
            <dd>
              <a href={`tel:${profile.phone.replace(/[^\d+]/g, "")}`}>
                {profile.phone}
              </a>
            </dd>
          </div>
        ) : null}
        {profile.website ? (
          <div>
            <dt>Website</dt>
            <dd>
              <a
                href={profile.website}
                target="_blank"
                rel="noopener noreferrer"
              >
                Organization site
              </a>
            </dd>
          </div>
        ) : null}
        {profile.intakeNotes ? (
          <div>
            <dt>Intake</dt>
            <dd>{profile.intakeNotes}</dd>
          </div>
        ) : null}
        {profile.transit ? (
          <div>
            <dt>Transit</dt>
            <dd>{profile.transit}</dd>
          </div>
        ) : null}
      </dl>

      {profile.requirements.length > 0 ? (
        <div className="shelter-detail-requirements">
          <h3>Before you go</h3>
          <ul>
            {profile.requirements.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="shelter-detail-meta">
        Profile reviewed {profile.lastReviewed}
        {profile.confidence ? ` · ${profile.confidence} confidence` : ""}
      </p>
    </div>
  );
}

export function ShelterList({
  shelters,
  loading,
  selectedId,
  priorityId,
  sortOrigin,
  revealRequest = 0,
  onSelect,
  onClose,
}: ShelterListProps) {
  const expandedRef = useRef<HTMLLIElement | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const locations = useMemo(() => groupSheltersByLocation(shelters), [shelters]);
  const enrichedCount = locations.filter(hasEnrichment).length;

  useEffect(() => {
    if (
      selectedId == null ||
      (priorityId != null && String(selectedId) === String(priorityId))
    ) {
      return;
    }
    expandedRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, [selectedId, priorityId]);

  useEffect(() => {
    if (selectedId == null) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId, onClose]);

  useEffect(() => {
    if (priorityId != null) setCurrentPage(1);
  }, [priorityId, sortOrigin]);

  const orderedShelters = useMemo(
    () =>
      sortOrigin
        ? sortByDistance(sortOrigin, locations)
        : priorityId == null
          ? locations
          : [...locations].sort((a, b) => {
              const priority = String(priorityId);
              const aIsPriority = a.id === priority;
              const bIsPriority = b.id === priority;
              return Number(bIsPriority) - Number(aIsPriority);
            }),
    [locations, priorityId, sortOrigin]
  );
  const pageCount = Math.max(1, Math.ceil(orderedShelters.length / PAGE_SIZE));
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const visibleShelters = orderedShelters.slice(
    pageStart,
    pageStart + PAGE_SIZE
  );
  const firstVisible = orderedShelters.length === 0 ? 0 : pageStart + 1;
  const lastVisible = Math.min(pageStart + PAGE_SIZE, orderedShelters.length);

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, pageCount));
  }, [pageCount]);

  useEffect(() => {
    if (revealRequest === 0 || selectedId == null) return;
    const targetIndex = orderedShelters.findIndex(
      (location) => location.id === String(selectedId)
    );
    if (targetIndex >= 0) {
      setCurrentPage(Math.floor(targetIndex / PAGE_SIZE) + 1);
    }
  }, [orderedShelters, revealRequest, selectedId]);

  useEffect(() => {
    if (revealRequest === 0 || selectedId == null) return;
    expandedRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [currentPage, revealRequest, selectedId]);

  function changePage(page: number) {
    setCurrentPage(page);
    document.getElementById("list-heading")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  return (
    <section className="list-section" aria-labelledby="list-heading">
      <div className="section-header">
        <h2 id="list-heading">Shelters reporting open space</h2>
        <p>
          {loading
            ? "Loading occupancy data…"
            : enrichedCount > 0
              ? `${locations.length} locations reporting open capacity · ${enrichedCount} with extra details${sortOrigin ? " · Sorted by distance" : ""}`
              : `${locations.length} locations reporting open capacity${sortOrigin ? " · Sorted by distance" : ""}`}
        </p>
      </div>

      {loading ? (
        <p className="message">Fetching the latest shelter data…</p>
      ) : (
        <ul className="shelter-list">
          {visibleShelters.map((location) => {
            const shelter = location.shelter;
            const id = location.id;
            const prioritized = priorityId != null && id === String(priorityId);
            const canExpand = hasEnrichment(location);
            const selected =
              canExpand &&
              selectedId != null &&
              String(selectedId) === id;
            const profile = location.profileShelter?.profile;
            const access = accessLabel(profile?.access);
            const selectableShelter =
              location.profileShelter ??
              location.programs.find(
                (program) => program.lat != null && program.lon != null
              ) ??
              shelter;

            return (
              <li
                key={`${id}`}
                ref={selected ? expandedRef : null}
                className={selected ? "shelter-item-expanded" : undefined}
              >
                <button
                  type="button"
                  className={`shelter-row${selected ? " shelter-row-selected" : ""}${prioritized ? " shelter-row-priority" : ""}`}
                  onClick={() => {
                    if (!canExpand) {
                      onSelect(selectableShelter);
                      return;
                    }
                    if (selected) onClose();
                    else onSelect(selectableShelter);
                  }}
                  disabled={
                    location.lat == null || location.lon == null
                  }
                  aria-expanded={canExpand ? selected : undefined}
                >
                  <span className="shelter-name">{shelter.LOCATION_NAME}</span>
                  <span className="shelter-meta">
                    {shelter.LOCATION_ADDRESS || "Address unavailable"}
                    {shelter.LOCATION_POSTAL_CODE
                      ? ` · ${shelter.LOCATION_POSTAL_CODE}`
                      : ""}
                  </span>
                  {location.programs.map((program, index) => (
                    <span
                      className="shelter-meta"
                      key={`${program.PROGRAM_NAME || program.OVERNIGHT_SERVICE_TYPE || "program"}-${index}`}
                    >
                      {program.PROGRAM_NAME ||
                        program.OVERNIGHT_SERVICE_TYPE ||
                        "Program unavailable"}{" "}
                      · {formatOccupiedCapacity(program)}
                      {program.SECTOR ? ` · ${program.SECTOR}` : ""}
                    </span>
                  ))}
                  {prioritized ? (
                    <span className="shelter-expand-hint">
                      Nearest to your location
                    </span>
                  ) : null}
                  {!selected && profile ? (
                    <span className="shelter-chips" aria-label="Extra details">
                      {profile.whoServed ? (
                        <span className="shelter-chip">{profile.whoServed}</span>
                      ) : null}
                      {access ? (
                        <span className="shelter-chip">{access}</span>
                      ) : null}
                      {profile.phone ? (
                        <span className="shelter-chip">{profile.phone}</span>
                      ) : null}
                    </span>
                  ) : null}
                  {canExpand ? (
                    <span className="shelter-expand-hint">
                      {selected ? "Expanded" : "Show details"}
                    </span>
                  ) : null}
                </button>

                {selected && location.profileShelter ? (
                  <ExpandedDetails
                    shelter={location.profileShelter}
                    programs={location.programs}
                    onClose={onClose}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {!loading && pageCount > 1 ? (
        <nav className="pagination" aria-label="Available shelter pages">
          <button
            type="button"
            onClick={() => changePage(currentPage - 1)}
            disabled={currentPage === 1}
          >
            Previous
          </button>
          {Array.from({ length: pageCount }, (_, index) => {
            const page = index + 1;
            return (
              <button
                key={page}
                type="button"
                onClick={() => changePage(page)}
                aria-label={`Page ${page}`}
                aria-current={currentPage === page ? "page" : undefined}
              >
                {page}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => changePage(currentPage + 1)}
            disabled={currentPage === pageCount}
          >
            Next
          </button>
          <span className="pagination-status" aria-live="polite">
            Page {currentPage} of {pageCount} · Showing {firstVisible}–
            {lastVisible} of {orderedShelters.length}
          </span>
        </nav>
      ) : null}
    </section>
  );
}
