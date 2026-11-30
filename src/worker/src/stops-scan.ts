/**
 * Pure, dependency-free parts of the 2.0.1 stop index build (src/stops.ts), kept import-free so the CPU
 * bench can load them straight into Node (`node scripts/bench-stops.mjs`, same V8 as workerd).
 *
 * The proxy's datasets are big JSON arrays of flat LTA records. Instead of JSON.parse (≈ 45 ms for 6 MB) we
 * scan one byte window at a time with a single global regex and keep compact TSV text, split into GROUPS
 * sections by the stop code's first digit ("\f" between sections) so the index can be assembled one group
 * per step:
 *   stops part:  "code<TAB>Description<TAB>RoadName[<TAB>lat,lng]<LF>" …
 *   routes part: "code<TAB>svc,svc<LF>" …                      (distinct within the window)
 *   index:       '{"v":2,"geo":1,…}<LF>' + "code<TAB>Description<TAB>RoadName<TAB>svc,svc[<TAB>lat,lng]<LF>" …  (natural order)
 * The index is read with indexOf (no parse on the request path).
 */

/** [name, road, services, (2.0.4) [lat, lng] when the index has coordinates] */
export type StopRow = [string, string, string[], [number, number]?];

/** Index groups by the stop code's first digit (Singapore codes spread over 0–9). One index step per group. */
export const GROUPS = ["01", "23", "45", "67", "89"] as const;
const GROUP_OF: Record<string, number> = {};
GROUPS.forEach((g, i) => [...g].forEach((d) => (GROUP_OF[d] = i)));
const SEP = "\f";
const sections = () => GROUPS.map(() => "");

const CODE = /^\d{5}$/;
const SVC = /^[0-9A-Z]{1,5}$/;
const STR = String.raw`"((?:[^"\\]|\\.)*)"`;
/** One flat record. */
const RECORD = /\{([^{}]*)\}/g;
const F_CODE = /"BusStopCode"\s*:\s*"?(\d{1,5})"?/;
const F_DESC = new RegExp(String.raw`"Description"\s*:\s*` + STR);
const F_ROAD = new RegExp(String.raw`"RoadName"\s*:\s*` + STR);
/** 2.0.4: BusStops coordinates (driver card "near bus stop" fallback). */
const F_LAT = /"Latitude"\s*:\s*"?(-?\d{1,3}(?:\.\d+)?)/;
const F_LNG = /"Longitude"\s*:\s*"?(-?\d{1,3}(?:\.\d+)?)/;
/** "lat,lng" (6 dp) when both are inside Singapore's box, else "". */
const geoOf = (rec: string) => {
  const lat = Number(F_LAT.exec(rec)?.[1]);
  const lng = Number(F_LNG.exec(rec)?.[1]);
  return lat > 1.1 && lat < 1.5 && lng > 103.5 && lng < 104.2 ? `${lat.toFixed(6)},${lng.toFixed(6)}` : "";
};
/** BusRoutes record, either field order, in ONE pass. */
const ROUTE_RE =
  /\{[^{}]*?(?:"ServiceNo"\s*:\s*"([^"\\]{1,8})"[^{}]*?"BusStopCode"\s*:\s*"?(\d{1,5})|"BusStopCode"\s*:\s*"?(\d{1,5})"?[^{}]*?"ServiceNo"\s*:\s*"([^"\\]{1,8})")[^{}]*\}/g;

const clean = (s: string) => {
  let v = s;
  if (v.includes("\\")) {
    try {
      v = String(JSON.parse(`"${v}"`));
    } catch {
      return "";
    }
  }
  return v.replace(/[\t\r\n\f]+/g, " ").trim();
};

/** BusStops records in `text` → stops part. Records without a 5-digit code or a name are skipped. */
export function scanStopsPart(text: string): { part: string; n: number } {
  const out = sections();
  let n = 0;
  RECORD.lastIndex = 0;
  for (let m = RECORD.exec(text); m; m = RECORD.exec(text)) {
    const rec = m[1]!;
    const c = F_CODE.exec(rec);
    const d = c && F_DESC.exec(rec);
    if (!c || !d) continue;
    const code = c[1]!.padStart(5, "0");
    const name = clean(d[1]!);
    if (!CODE.test(code) || !name) continue;
    const geo = geoOf(rec);
    out[GROUP_OF[code[0]!]!] += `${code}\t${name}\t${clean(F_ROAD.exec(rec)?.[1] ?? "")}${geo ? `\t${geo}` : ""}\n`;
    n++;
  }
  return { part: out.join(SEP), n };
}

/** BusRoutes records in `text` → routes part (distinct services per stop within the window). */
export function scanRoutesPart(text: string): { part: string; n: number } {
  const svc = new Map<string, string[]>();
  let n = 0;
  ROUTE_RE.lastIndex = 0;
  for (let m = ROUTE_RE.exec(text); m; m = ROUTE_RE.exec(text)) {
    n++;
    const code = (m[2] ?? m[3]!).padStart(5, "0");
    const no = (m[1] ?? m[4]!).trim().toUpperCase();
    if (!CODE.test(code) || !SVC.test(no)) continue;
    const list = svc.get(code);
    if (!list) svc.set(code, [no]);
    else if (!list.includes(no)) list.push(no);
  }
  const out = sections();
  for (const [code, list] of svc) out[GROUP_OF[code[0]!]!] += `${code}\t${list.join(",")}\n`;
  return { part: out.join(SEP), n };
}

/**
 * One index group: the group's section of every stops part and routes part → index lines for its stops.
 * Later stops parts win for a repeated code; services are merged (distinct) and sorted with `compare`.
 */
export function buildIndexGroup(
  group: number,
  stopParts: string[],
  routeParts: string[],
  compare: (a: string, b: string) => number,
): { lines: string; count: number; withServices: number } {
  const svc = new Map<string, string>();
  for (const part of routeParts) {
    const sec = part.split(SEP)[group] ?? "";
    let at = 0;
    while (at < sec.length) {
      const nl = sec.indexOf("\n", at);
      const end = nl < 0 ? sec.length : nl;
      const tab = sec.indexOf("\t", at);
      if (tab > at && tab < end) {
        const code = sec.slice(at, tab);
        const more = sec.slice(tab + 1, end);
        const had = svc.get(code);
        svc.set(code, had ? `${had},${more}` : more);
      }
      at = end + 1;
    }
  }
  const stops = new Map<string, string>();
  for (const part of stopParts) {
    const sec = part.split(SEP)[group] ?? "";
    for (const line of sec.split("\n")) {
      const tab = line.indexOf("\t");
      if (tab > 0) stops.set(line.slice(0, tab), line);
    }
  }
  let lines = "";
  let withServices = 0;
  for (const [code, line] of stops) {
    const raw = svc.get(code);
    let list = "";
    if (raw) {
      withServices++;
      list = raw.includes(",") ? [...new Set(raw.split(","))].sort(compare).join(",") : raw;
    }
    // 2.0.4: a stops-part line may end with "\tlat,lng"; in the index it goes after the services.
    const f = line.split("\t");
    const geo = f[3] ?? "";
    lines += `${f.slice(0, 3).join("\t")}\t${list}${geo ? `\t${geo}` : ""}\n`;
  }
  return { lines, count: stops.size, withServices };
}

/** Header + group lines → the index text. */
export function joinIndex(header: Record<string, unknown>, groups: string[]): string {
  return `${JSON.stringify(header)}\n${groups.join("")}`;
}

/** The header line of an index text, or null when it is not one. */
export function indexHeader(text: string): Record<string, unknown> | null {
  const nl = text.indexOf("\n");
  try {
    const h = JSON.parse(nl < 0 ? text : text.slice(0, nl)) as unknown;
    return h && typeof h === "object" && !Array.isArray(h) ? (h as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** One stop's row from an index text (indexOf, no parse). */
export function indexRow(text: string, code: string): StopRow | undefined {
  const at = text.indexOf(`\n${code}\t`);
  if (at < 0) return undefined;
  const end = text.indexOf("\n", at + 1);
  const f = text.slice(at + 1, end < 0 ? undefined : end).split("\t");
  return [f[1] ?? "", f[2] ?? "", f[3] ? f[3].split(",") : []];
}

/** Metres between two points (equirectangular; exact enough within a few km). */
export function metres(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const k = Math.PI / 180;
  const x = (bLng - aLng) * k * Math.cos(((aLat + bLat) / 2) * k);
  const y = (bLat - aLat) * k;
  return Math.sqrt(x * x + y * y) * 6_371_000;
}

export interface NearStop {
  code: string;
  name: string;
  road: string;
  m: number;
}

/** 2.0.4: the nearest stop with coordinates within `maxM` of the point, from an index text (one line scan). */
export function nearestInText(text: string, lat: number, lng: number, maxM: number): NearStop | null {
  let best: NearStop | null = null;
  let at = text.indexOf("\n") + 1;
  while (at > 0 && at < text.length) {
    const nl = text.indexOf("\n", at);
    const end = nl < 0 ? text.length : nl;
    const lastTab = text.lastIndexOf("\t", end - 1);
    const comma = lastTab > at ? text.indexOf(",", lastTab) : -1;
    if (comma > lastTab && comma < end) {
      const sLat = Number(text.slice(lastTab + 1, comma));
      const sLng = Number(text.slice(comma + 1, end));
      // A services field ("8,13") parses to small numbers; only real coordinates pass the box.
      if (sLat > 1.1 && sLat < 1.5 && sLng > 103.5 && sLng < 104.2 && Math.abs(sLat - lat) < 0.01) {
        const m = metres(lat, lng, sLat, sLng);
        if (m <= maxM && (!best || m < best.m)) {
          const f = text.slice(at, end).split("\t");
          best = { code: f[0] ?? "", name: f[1] ?? "", road: f[2] ?? "", m: Math.round(m) };
        }
      }
    }
    at = end + 1;
  }
  return best;
}

/**
 * Reads the body, counting bytes, and keeps only bytes [offset, offset + max): to the end, or (with a known
 * Content-Length) only until the window is full. The window is cut after its last `}` unless it reaches the
 * end of the body. Memory: one window (≤ max bytes) plus one 256 KB read buffer.
 * Native bodies (service binding / workerd) are read with a BYOB reader in 256 KB reads, so skipping the bytes
 * before `offset` costs a few dozen reads instead of one per small chunk; JS streams use the default reader.
 */
export async function readWindow(
  body: ReadableStream<Uint8Array>,
  offset: number,
  max: number,
  knownTotal: number | null = null,
): Promise<{ bytes: Uint8Array; total: number; end: boolean }> {
  const win = new Uint8Array(max);
  let len = 0;
  let pos = 0;
  let byob: ReadableStreamBYOBReader | null = null;
  try {
    byob = body.getReader({ mode: "byob" });
  } catch {
    byob = null;
  }
  const reader = byob ?? body.getReader();
  let buf: ArrayBuffer | null = byob ? new ArrayBuffer(READ_BYTES) : null;
  for (;;) {
    if (knownTotal !== null && pos >= Math.min(offset + max, knownTotal)) {
      await reader.cancel().catch(() => undefined);
      pos = Math.max(pos, knownTotal);
      break;
    }
    const r = byob ? await byob.read(new Uint8Array(buf!)) : await (reader as ReadableStreamDefaultReader<Uint8Array>).read();
    if (r.done || !r.value) break;
    const value = r.value;
    const from = Math.max(offset - pos, 0);
    const to = Math.min(value.byteLength, offset + max - pos);
    if (to > from) {
      win.set(value.subarray(from, to), len);
      len += to - from;
    }
    pos += value.byteLength;
    if (byob) buf = value.buffer as ArrayBuffer; // the read detached the old buffer; reuse the returned one
  }
  const end = offset + len >= pos;
  let bytes = win.subarray(0, len);
  if (!end) bytes = bytes.subarray(0, bytes.lastIndexOf(0x7d) + 1);
  return { bytes, total: pos, end };
}
const READ_BYTES = 262_144;

/** True when a window that does not start the body starts at a record boundary ("," or "]" after spaces). */
export function startsAtBoundary(bytes: Uint8Array): boolean {
  let i = 0;
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x0a || bytes[i] === 0x0d || bytes[i] === 0x09)) i++;
  return bytes[i] === 0x2c || bytes[i] === 0x5d;
}
