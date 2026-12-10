'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build, parseCsvLine } = require('../faa-registry');

// Same column layout as the FAA releasable aircraft MASTER.txt and ACFTREF.txt (trimmed to the columns used).
const MASTER = [
  'N-NUMBER,SERIAL NUMBER,MFR MDL CODE,ENG MFR MDL,YEAR MFR,TYPE REGISTRANT,NAME,STREET,STREET2,CITY,STATE,ZIP CODE,REGION,COUNTY,COUNTRY,LAST ACTION DATE,CERT ISSUE DATE,CERTIFICATION,TYPE AIRCRAFT,TYPE ENGINE,STATUS CODE,',
  '101AG ,S1 ,05601AA,00000,2024,7,LOKE DRONE LC                     ,123 FARM RD   ,  ,CHETEK            ,WI,54728,3,005,US,20240101,20240101,31 ,6,10,V ,',
  '102AG ,S2 ,05601AB,00000,2024,7,LOKE DRONE LC                     ,123 FARM RD   ,  ,CHETEK            ,WI,54728,3,005,US,20240101,20240101,31 ,6,10,V ,',
  '103AG ,S3 ,05601AA,00000,2024,1,GILLIS CRAIG D                    ,9 HOME LN     ,  ,AMES              ,IA,50010,3,169,US,20240101,20240101,31 ,6,10,V ,',
  '104AG ,S4 ,07700AT,00000,1980,3,CROP DOCTOR AVIATION INC          ,1 AIRPORT RD  ,  ,MARCUS            ,IA,51035,3,035,US,20240101,20240101,31 ,4,1 ,V ,',
  '105AG ,S5 ,05601AA,00000,2024,5,IOWA STATE UNIVERSITY             ,1 CAMPUS      ,  ,AMES              ,IA,50011,3,169,US,20240101,20240101,31 ,6,10,V ,',
  '106AG ,S6 ,05601AA,00000,2024,7,EXPIRED SPRAY LLC                 ,1 RD          ,  ,AMES              ,IA,50010,3,169,US,20240101,20240101,31 ,6,10,T ,',
  '107AG ,S7 ,08800XG,00000,2025,7,"PRAIRIE, SKY AG LLC"             ,2 RD          ,  ,CAPE MAY CH       ,NJ,08210,1,009,US,20250101,20250101,31 ,6,10,V ,'
].join('\r\n');
const REF = [
  'CODE,MFR,MODEL,TYPE-ACFT,TYPE-ENG,AC-CAT,BUILD-CERT-IND,NO-ENG,NO-SEATS,AC-WEIGHT,SPEED,TC-DATA-SHEET,TC-DATA-HOLDER,',
  '05601AA,DJI                           ,AGRAS T50          ,6,10,1,0,8 ,0 ,CLASS 1,0,,,',
  '05601AB,DJI                           ,AGRAS T40          ,6,10,1,0,8 ,0 ,CLASS 1,0,,,',
  '07700AT,AIR TRACTOR INC               ,AT-301             ,4,1 ,1,0,1 ,1 ,CLASS 1,0,,,',
  '08800XG,XAG                           ,P100 PRO           ,6,10,1,0,4 ,0 ,CLASS 1,0,,,'
].join('\r\n');

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'faa-test-'));
  fs.writeFileSync(path.join(dir, 'MASTER.txt'), '﻿' + MASTER);
  fs.writeFileSync(path.join(dir, 'ACFTREF.txt'), REF);
  return dir;
}

test('csv parser handles quoted commas', () => {
  assert.deepStrictEqual(parseCsvLine('a,"b, c",d'), ['a', 'b, c', 'd']);
});

test('spray drone registrants only, grouped, no street address', () => {
  const { rows, agAircraft } = build(fixture());
  assert.strictEqual(agAircraft, 4);
  const names = rows.map(r => r.name);
  assert.deepStrictEqual(names.sort(), ['GILLIS CRAIG D', 'LOKE DRONE LC', 'PRAIRIE, SKY AG LLC'].sort());
  const loke = rows.find(r => r.name === 'LOKE DRONE LC');
  assert.strictEqual(loke.fleet, 2);
  assert.deepStrictEqual(loke.models, ['Agras T40', 'Agras T50']);
  assert.deepStrictEqual(loke.modelCounts, { 'Agras T40': 1, 'Agras T50': 1 });
  assert.strictEqual(rows.find(r => r.name === 'GILLIS CRAIG D').kind, 'person');
  const text = JSON.stringify(rows);
  assert.ok(!/FARM RD|HOME LN|STREET/i.test(text), 'street addresses must never be kept');
  assert.ok(!/Crop Doctor|Iowa State|Expired/i.test(text), 'manned aircraft, schools and lapsed registrations are skipped');
});
