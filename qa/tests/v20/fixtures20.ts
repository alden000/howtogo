/**
 * QA 2.0 route fixtures (SYNTHETIC, hand-built with the shared fixture builder; not recorded, no network).
 * The shared set (src/shared/test/fixtures) has no route whose step list reaches a train *change*: guidance's
 * `transfer` step kind needs rail → walk → rail (guideModel.isTrainChange), and bishanToRafflesPlace's NS→NE
 * option is never the picked one. This one is a single option, so it is always the route shown:
 *
 *   walk → bus 139 (Toa Payoh Int 52009 → Tan Tock Seng Hosp 50111) → walk → NS (Novena → Dhoby Ghaut)
 *        → walk change NS24 → NE6 (the `transfer` step, AC 41) → NE (Dhoby Ghaut → Clarke Quay) → walk.
 *
 * The bus stops are the two STOPS_FULL rows in h20.ts, so /api/stops sign data stays consistent.
 */
import { buildPlan, type StopSpec } from '../../../src/shared/test/fixtures/builder';
import { FIXTURE_T0 } from '../../../src/shared/test/fixtures/index';

const S = (name: string, lat: number, lng: number, code?: string): StopSpec => (code ? { name, lat, lng, code } : { name, lat, lng });

const origin = S('Origin', 1.33465, 103.8491);
const dest = S('Destination', 1.2886, 103.8467);
const TPI = S('TOA PAYOH INT', 1.3327, 103.8475, '52009');
const TTSH_STOP = S('TAN TOCK SENG HOSP', 1.3214, 103.8462, '50111');
const NS20 = S('NOVENA MRT STATION', 1.3204, 103.8436, 'NS20');
const NS21 = S('NEWTON MRT STATION', 1.3124, 103.838, 'NS21');
const NS22 = S('ORCHARD MRT STATION', 1.304, 103.832, 'NS22');
const NS23 = S('SOMERSET MRT STATION', 1.3005, 103.8388, 'NS23');
const NS24 = S('DHOBY GHAUT MRT STATION', 1.299, 103.8456, 'NS24');
const NE6 = S('DHOBY GHAUT MRT STATION', 1.2993, 103.8454, 'NE6');
const NE5 = S('CLARKE QUAY MRT STATION', 1.2888, 103.8465, 'NE5');

export const busMrtTransfer = buildPlan(origin, dest, FIXTURE_T0, [
  {
    fare: '1.92',
    legs: [
      { mode: 'WALK', from: origin, to: TPI, via: [[1.334, 103.8488]] },
      {
        mode: 'BUS',
        route: '139',
        routeLongName: 'SBST BUS 139',
        agencyName: 'SBS Transit',
        agencyId: '1:SBST',
        waitS: 240,
        stops: [TPI, S('BLK 79', 1.3282, 103.8469, '52071'), TTSH_STOP],
      },
      { mode: 'WALK', from: TTSH_STOP, to: NS20, via: [[1.3209, 103.845]] },
      { mode: 'RAIL', route: 'NS', routeLongName: 'NORTH SOUTH LINE', agencyName: 'SMRT Corporation', agencyId: '1:SMRT', waitS: 120, stops: [NS20, NS21, NS22, NS23, NS24] },
      { mode: 'WALK', from: NS24, to: NE6 },
      { mode: 'SUBWAY', route: 'NE', routeLongName: 'NORTH EAST LINE', agencyName: 'SBS Transit', agencyId: '1:SBST', waitS: 180, stops: [NE6, NE5] },
      { mode: 'WALK', from: NE5, to: dest, via: [[1.2887, 103.8466]] },
    ],
  },
]);
