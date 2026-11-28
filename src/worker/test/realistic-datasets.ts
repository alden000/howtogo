/**
 * SYNTHETIC production-size proxy datasets (import-free: also loaded by scripts/bench-stops.mjs in Node).
 * 5 100 stops (≈ 0.65 MB) and 26 000 BusRoutes rows with every DataMall field (≈ 6.1 MB, the size the director
 * measured on the live proxy). Deterministic. Not LTA data.
 */
const ROADS = ["Ang Mo Kio Ave 6", "Lor 6 Toa Payoh", "Bt Timah Rd", "Upp Changi Rd East", "Jurong West St 64", "Woodlands Ave 2", "Yishun Ring Rd", "Tampines Ave 4"];
const NAMES = ["Blk 215", "Opp Blk 112", "Aft Jln Bahar", "Bef Lor 5", "Opp Tan Tock Seng Hosp", "Toa Payoh Int", "Hotel Grand Pacific", "St. Michael's Pr Sch"];

/** Production-size SYNTHETIC datasets. Stop codes 10000 + i; services "1".."520" + some letter suffixes. */
export function realisticDatasets(lastUpdated: string | null = "2026-11-27T19:01:12.000Z"): { lastUpdated: string | null; stops: string; routes: string; stopCount: number; routeRows: number } {
  const stopCount = 5100;
  const stops = [];
  for (let i = 0; i < stopCount; i++) {
    stops.push({
      BusStopCode: String(10000 + i * 17).padStart(5, "0"),
      RoadName: ROADS[i % ROADS.length],
      Description: NAMES[i % NAMES.length],
      Latitude: 1.28 + (i % 97) * 0.0013,
      Longitude: 103.7 + (i % 89) * 0.0021,
    });
  }
  const routeRows = 26000;
  const rows = [];
  let seq = 0;
  for (let r = 0; r < routeRows; r++) {
    const svcN = Math.floor(r / 50) + 1; // ~520 services × ~50 stops
    const svc = svcN % 9 === 0 ? `${svcN}A` : svcN % 13 === 0 ? `${svcN}e` : String(svcN);
    seq = r % 50 === 0 ? 1 : seq + 1;
    const stop = (r * 7919) % stopCount;
    rows.push({
      ServiceNo: svc,
      Operator: ["SBST", "SMRT", "TTS", "GAS"][svcN % 4],
      Direction: (r % 100) < 50 ? 1 : 2,
      StopSequence: seq,
      BusStopCode: String(10000 + stop * 17).padStart(5, "0"),
      Distance: Math.round(seq * 0.437 * 10) / 10,
      WD_FirstBus: "0530",
      WD_LastBus: "2345",
      SAT_FirstBus: "0535",
      SAT_LastBus: "2350",
      SUN_FirstBus: "0600",
      SUN_LastBus: "2355",
    });
  }
  return { lastUpdated, stops: JSON.stringify(stops), routes: JSON.stringify(rows), stopCount, routeRows };
}

