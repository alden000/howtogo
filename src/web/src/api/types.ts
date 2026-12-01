/** Types for the Worker contract (src/worker/API.md, v1). */
import type { LatLng } from '@howtogo/shared';

export interface SearchResult {
  name: string;
  address: string;
  postal: string;
  lat: number;
  lng: number;
  /** 1.1: where the hit came from — typed text ("direct"), the alias table ("alias") or the Claude rewrite ("ai"). Absent in fixture mode / mock. */
  via?: 'direct' | 'alias' | 'ai' | 'fuzzy';
  /** 2.0 D4 bilingual plate: official Chinese name from our data (never machine-translated), and where it came from. */
  zh?: string;
  zhSource?: 'station' | 'zhdb' | 'alias';
}

/**
 * 1.1: `search()` still resolves with a plain array (backward compatible) that also carries the
 * response-level flags of `/api/search` (src/worker/API.md).
 */
export type SearchResults = SearchResult[] & {
  /** Hits come from several distinct places suggested by the AI rewrite → show "Did you mean…". */
  didYouMean?: boolean;
  /** Voice: the speech alternative that produced results when the best transcript did not. */
  usedAlternative?: string;
  /** 1.1 UI: the query is an alias of ONE place (6g.2 a). `zh` may be missing (then the zh line uses `en`). */
  alias?: { zh?: string; en: string };
  /** 1.1 UI: the extra help found places for exactly one term (6g.2 c′). */
  guess?: string;
  /** 1.1 UI (`step: 1` only): the extra help is worth a second, full request (6g.2 b). */
  assist?: boolean;
};

/** 1.1 voice search: the other speech alternatives (best first, excluding `q`); the Worker uses ≤ 2. */
export interface SearchOptions {
  alternatives?: string[];
  /** 1.1 two-step search: 1 = Layer 1 only (fast; the answer says whether `assist` is worth it). */
  step?: 1;
}

export interface RouteParams {
  start: LatLng;
  end: LatLng;
  /** Epoch ms; sent as SGT date/time. Omitted → Worker uses now. */
  departAt?: number;
  mode?: 'TRANSIT' | 'BUS' | 'RAIL';
  maxWalkDistance?: number;
  numItineraries?: number;
}

export interface RevGeocodeResult {
  name: string;
  address: string;
  postal: string;
  /** QA-59: fixture (sample) mode — the Worker never names the position; name/address/postal are "". */
  sample?: boolean;
  /** QA-73 (1.2): an estate/building name near the point, shown as a secondary line. */
  estate?: string;
  /** 2.0.4-rc.2: no address here → the nearest bus stop (≤ 150 m) from the stop index. */
  stop?: { code: string; name: string; road?: string; m?: number };
}

export interface BusArrivalNext {
  etaMin: number;
  load: 'SEA' | 'SDA' | 'LSD';
  wheelchair: boolean;
  deck: 'single' | 'double' | 'bendy';
  /** M3 AC 4: true = time from the bus's GPS ("Live"); false = from the timetable ("About"). */
  monitored?: boolean;
  lat?: number;
  lng?: number;
}

export interface BusArrival {
  stop: string;
  fetchedAt: string;
  services: { no: string; operator: string; next: BusArrivalNext[] }[];
}

export interface AlertLine {
  line: string;
  direction: string;
  stations: string[];
  freePublicBus: string[];
  freeShuttle: string[];
  freeBusIslandWide?: boolean;
  shuttleDirection?: string;
}

export interface Alerts {
  status: 'normal' | 'disrupted';
  /** Status 1 + a message (planned works / minor delay): quiet Home line only. */
  minor?: boolean;
  lines: AlertLine[];
  messages: { text: string; createdAt: string | null }[];
}

export interface LiftOutage {
  line: string;
  station: string;
  stationName: string;
  liftId: string | null;
  desc: string;
}

export interface Lifts {
  fetchedAt: string;
  lifts: LiftOutage[];
}

export interface ShareCreateBody {
  destName: string;
  lang: string;
  senderName?: string;
  senderPhone?: string;
}

export interface SetupCreated {
  code: string;
  expiresAt: string;
}

export interface ShareCreated {
  id: string;
  ownerToken: string;
  viewPath: string;
  expiresAt: string;
}

/** Exactly the Worker's accepted statuses (API.md); defined once in @howtogo/shared. */
export type ShareStatus = import('@howtogo/shared').ShareStatus;

/** PUT /api/share/:id body (API.md). `acc` and `updatedAt` are required by the Worker's validator. */
export interface SharePut {
  /** Position is optional (status-only updates, API.md M4). */
  lat?: number;
  lng?: number;
  acc?: number;
  heading?: number | null;
  speed?: number | null;
  etaISO?: string | null;
  stepText?: string | null;
  step?: import('@howtogo/shared').ShareStep | null;
  status: ShareStatus;
  updatedAt: number;
}

export interface ShareState {
  destName: string;
  lang: string;
  status: ShareStatus | 'waiting' | 'ended';
  lat: number | null;
  lng: number | null;
  acc: number | null;
  heading: number | null;
  etaISO: string | null;
  stepText: string | null;
  updatedAt: number | string | null;
  expiresAt: string;
}

export type LiveEvent =
  | { type: 'state'; state: ShareState }
  | { type: 'expired' }
  | { type: 'ended'; reason: 'ended' | 'expired' | 'not_found' }
  | { type: 'connection'; status: 'connecting' | 'open' | 'reconnecting' | 'closed' };

export interface LiveConnection {
  close(): void;
}

/** The whole client surface. Implemented by the HTTP client and by the mock API. */
/** `/api/stops` body (same shape as `@howtogo/shared/signs` StopsResponse). */
export interface StopsBody {
  asOf: string | null;
  stops: { code: string; name: string; road?: string; services?: string[] }[];
}

export interface Api {
  search(q: string, signal?: AbortSignal, opts?: SearchOptions): Promise<SearchResults>;
  /** Raw OneMap body (normalise with `normalizeOneMapPlan`). */
  route(p: RouteParams, signal?: AbortSignal): Promise<unknown>;
  revgeocode(p: LatLng): Promise<RevGeocodeResult>;
  /** QA-72/73 (1.2) "哪一座？/ Which block?": addressable blocks (with postal codes) near a point, nearest first. */
  nearbyBlocks?(p: LatLng): Promise<SearchResult[]>;
  busArrival(stop: string, service?: string): Promise<BusArrival>;
  alerts(): Promise<Alerts>;
  lifts(): Promise<Lifts>;
  /** 2.0 (M7 AC 44): LTA stop index rows for the trip's bus stops (`/api/stops?codes=`, 1–12 codes). */
  stops?(codes: string[]): Promise<StopsBody>;
  shareCreate(body: ShareCreateBody): Promise<ShareCreated>;
  sharePut(id: string, ownerToken: string, body: SharePut): Promise<void>;
  shareGet(id: string): Promise<ShareState>;
  shareDelete(id: string, ownerToken: string): Promise<void>;
  shareLive(id: string, onEvent: (e: LiveEvent) => void): LiveConnection;
  /** Caregiver setup box: ciphertext only (API.md). */
  setupCreate(ct: string): Promise<SetupCreated>;
  setupGet(code: string): Promise<{ ct: string; expiresAt: string }>;
  /** 2.0.5 multilingual voice: POST the recorded clip to `/api/voice` (Whisper + Claude). Absent in mock mode. */
  voice?(audio: Blob, signal?: AbortSignal): Promise<VoiceAnswer>;
}

/** 2.0.5 `/api/voice` answer: what was said (Simplified), Whisper's language, and the place search texts (best first). */
export interface VoiceAnswer {
  /** The transcript. Never shown (Whisper mishears place names). */
  said: string;
  /** 2.0.6: one short clean line of what they asked for (Claude; the transcript when Claude was skipped). Shown as 你要找：“…”. */
  heard: string;
  lang: string;
  queries: string[];
}
