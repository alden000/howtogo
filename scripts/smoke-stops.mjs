// /api/health `stops` shape check for smoke:deploy (2.0.1; QA-95).
// stops = {source: proxy|fixture|none, age (s)|null, asOf, sourceLastUpdated, count, building}.
//  - proxy: a built index → age integer ≥ 0, asOf string, sourceLastUpdated string|null.
//  - none:  no index yet → age null, asOf null.
//  - fixture: the synthetic fixture index, ONLY when the Worker runs in fixture mode (preview without keys):
//    age null (never refreshed), asOf the fixture's date string, sourceLastUpdated null (QA-95: the preview returned
//    {source:"fixture", age:null, asOf:"2026-11-18…", sourceLastUpdated:null, count:4, building:false}).
// --expect-live (production): fixture is refused; proxy/none keep the strict checks.
export function stopsOk(s, { fixtureMode = false, expectLive = false } = {}) {
  if (!s || typeof s !== "object") return false;
  if (!(Number.isInteger(s.count) && s.count >= 0 && typeof s.building === "boolean")) return false;
  const lastOk = s.sourceLastUpdated === null || typeof s.sourceLastUpdated === "string";
  switch (s.source) {
    case "proxy":
      return Number.isInteger(s.age) && s.age >= 0 && typeof s.asOf === "string" && lastOk;
    case "none":
      return s.age === null && s.asOf === null;
    case "fixture":
      return fixtureMode === true && !expectLive && s.age === null && typeof s.asOf === "string" && s.sourceLastUpdated === null;
    default:
      return false;
  }
}

/** One info line for the log (age may be null). */
export function stopsInfo(s) {
  if (!s || typeof s !== "object") return "?";
  if (!s.asOf) return `${s.source ?? "?"} none${s.building ? " (building)" : ""}`;
  const age = Number.isInteger(s.age) ? ` age ${Math.round(s.age / 3600)} h` : "";
  return `${s.source} ${s.count}@${String(s.asOf).slice(0, 10)}${age}${s.building ? " (building)" : ""}`;
}
