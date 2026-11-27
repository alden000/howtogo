/** Demo / mock stop index (mirrors src/worker/fixtures/stops.ts; SYNTHETIC service lists, not LTA data). Lazy. */
export const MOCK_STOPS_AS_OF = '2026-11-18T19:20:00.000Z';
export const MOCK_STOPS = [
  { code: '52009', name: 'Toa Payoh Int', road: 'Lor 6 Toa Payoh', services: ['8', '13', '26', '31', '54', '73', '88', '105', '139', '142', '145', '232'] },
  { code: '50111', name: 'Tan Tock Seng Hosp', road: 'Jln Tan Tock Seng', services: ['21', '124', '139'] },
  { code: '54261', name: 'Blk 215', road: 'Ang Mo Kio Ave 1', services: ['73', '136'] },
  { code: '54009', name: 'Ang Mo Kio Int', road: 'Ang Mo Kio Ave 6', services: ['24', '73', '136', '162', '169'] },
];
