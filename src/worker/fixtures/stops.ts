/**
 * Fixture mode (AC 21) stop index for the bus stops of the SYNTHETIC fixture trips (52009 → 50111 on 139,
 * 54261 → 54009 on 73). Pole names follow LTA's style; the service lists are SYNTHETIC samples, not LTA
 * data. 2.0.4: each row ends with APPROXIMATE [lat, lng] (the driver card's near-bus-stop fallback).
 * Rows have the same [name, road, services, geo] shape as the KV index `stops:v2` (src/stops.ts).
 */
import type { StopIndex } from "../src/stops";

export const FIXTURE_STOP_INDEX: StopIndex = {
  asOf: "2026-11-18T19:20:00.000Z",
  stops: {
    "52009": ["Toa Payoh Int", "Lor 6 Toa Payoh", ["8", "13", "26", "31", "54", "73", "88", "105", "139", "142", "145", "232"], [1.332640, 103.847450]],
    "50111": ["Tan Tock Seng Hosp", "Jln Tan Tock Seng", ["21", "124", "139"], [1.320960, 103.845830]],
    "54261": ["Blk 215", "Ang Mo Kio Ave 1", ["73", "136"], [1.367200, 103.841100]],
    "54009": ["Ang Mo Kio Int", "Ang Mo Kio Ave 6", ["24", "73", "136", "162", "169"], [1.369600, 103.848100]],
  },
};
