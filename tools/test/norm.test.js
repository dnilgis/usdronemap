'use strict';
const test = require('node:test');
const assert = require('node:assert');
const N = require('../lib/norm');

test('title case keeps legal suffixes and fixes registry caps', () => {
  assert.strictEqual(N.titleCase('A & A AG LLC'), 'A & A Ag LLC');
  assert.strictEqual(N.titleCase("A WILBERT'S SONS LLC"), "A Wilbert's Sons LLC");
  assert.strictEqual(N.titleCase('19TH UAS PRECISION LLC'), '19th UAS Precision LLC');
  assert.strictEqual(N.titleCase('MCKEE-SMITH FARMS INC'), 'McKee-Smith Farms Inc');
});

test('dedupe key ignores suffix spelling (old list had YAMAHA x4)', () => {
  const k = N.nameKey('YAMAHA MOTOR CORP U S A');
  assert.strictEqual(N.nameKey('Yamaha Motor Corp USA'), k);
  assert.strictEqual(N.nameKey('LOKE DRONE LC'), N.nameKey('Loke Drone, L.L.C.'));
});

test('phones: NANP only (old list had 100- and 200- numbers)', () => {
  assert.strictEqual(N.formatPhone('(715) 797-2428'), '715-797-2428');
  assert.strictEqual(N.formatPhone('1-715-797-2428'), '715-797-2428');
  assert.strictEqual(N.formatPhone('100-555-1234'), '');
  assert.strictEqual(N.formatPhone('200-123-4567'), '');
  assert.strictEqual(N.formatPhone('911-555-1234'), '');
});

test('registry people vs businesses', () => {
  assert.ok(N.looksLikePerson('GILLIS CRAIG D'));
  assert.ok(!N.looksLikePerson('BIOSYSTEMS ENGINEERING'));
  assert.ok(!N.looksLikePerson('1M LLC'));
});

test('names are shown as stored: never reordered or re-cased (Sig, Dec 10 2026)', () => {
  assert.strictEqual(N.personDisplay, undefined, 'no name reordering helper');
  assert.strictEqual(N.displayName('ADKINS DANIEL A'), 'ADKINS DANIEL A');
  assert.strictEqual(N.displayName('MILLER DANIEL A SR'), 'MILLER DANIEL A SR');
  assert.strictEqual(N.displayName('LOKE DRONE LC'), 'LOKE DRONE LC');
  assert.strictEqual(N.displayName('Drop Tine Deer Recovery'), 'Drop Tine Deer Recovery');
  assert.strictEqual(N.displayName('  The Local Deer   recovery '), 'The Local Deer recovery', 'only extra spaces go');
});

test('not for hire: schools, government, makers, trusts', () => {
  assert.match(N.notForHireReason('AUBURN UNIVERSITY'), /school/);
  assert.match(N.notForHireReason('UNIVERISTY OF ALASKA FAIRBANKS'), /school/);
  assert.match(N.notForHireReason('DEPT OF HOMELAND SECURITY'), /government/);
  assert.match(N.notForHireReason('2022 WISK AERO BUSINESS TRUST'), /trust|manufacturer/);
  assert.match(N.notForHireReason('SKY WEST AVIATION INC TRUSTEE'), /trust/);
  assert.match(N.notForHireReason('YAMAHA MOTOR CORPORATION USA'), /manufacturer/);
  assert.strictEqual(N.notForHireReason('EA VISION AG SERVICES LLC'), '');
});

test('maker classes: Air Tractor is a crop duster, Agras is a drone', () => {
  assert.strictEqual(N.makerClass('AIR TRACTOR INC'), 'manned');
  assert.strictEqual(N.makerClass('AEROMOT'), 'manned');
  assert.strictEqual(N.makerClass('DJI'), 'ag');
  assert.strictEqual(N.makerClass('EAVISION'), 'ag');
  assert.strictEqual(N.makerClass('EFT'), 'ag');
  assert.strictEqual(N.makerClass('GENERAL ATOMICS'), 'other');
  assert.strictEqual(N.cleanMaker('EA VISION'), 'EAVision');
  assert.strictEqual(N.cleanMaker('HYLIO INC'), 'Hylio');
});

test('service keys from free text', () => {
  assert.deepStrictEqual(N.serviceKeys('Game Recovery; Pet Recovery'), ['deer', 'pet']);
  assert.deepStrictEqual(N.serviceKeys('Agriculture'), ['ag']);
});
