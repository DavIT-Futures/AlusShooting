import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EFFECTS } from '../src/audio/effects.ts';
import { reloadSound, shotSound } from '../src/audio/shots.ts';
import { RATE } from '../src/audio/synth.ts';
import { gunCode, gunOf, GUNS } from '../src/game/guns.ts';

const power = (samples: Float32Array) => samples.reduce((sum, value) => sum + value * value, 0);

function check(name: string, samples: Float32Array): void {
  assert.ok(samples.every((value) => Math.abs(value) <= 1.0001), `${name}: za głośno albo zepsute próbki`);
  assert.ok(power(samples) > 0.1, `${name}: cisza`);
  assert.ok(Math.abs(samples.at(-1)!) < 0.001, `${name}: trzask na końcu`);
}

test('każda broń ma własny strzał, a tłumik go ucisza', () => {
  const shots = GUNS.map(({ id }) => {
    const loud = shotSound(gunOf(gunCode(id)), 1);
    const quiet = shotSound(gunOf(gunCode(id, ['silencer'])), 1);
    check(id, loud);
    check(`${id} z tłumikiem`, quiet);
    assert.ok(power(quiet) < power(loud) / 2, `${id}: tłumik nie ucisza`);
    return loud.slice(0, RATE / 20).join();
  });
  assert.equal(new Set(shots).size, GUNS.length);
});

test('dźwięk przeładowania kończy się razem z przeładowaniem', () => {
  for (const { id } of GUNS) {
    const gun = gunOf(gunCode(id, ['magazine']));
    const samples = reloadSound(gun);
    check(`przeładowanie ${id}`, samples);
    assert.ok(Math.abs(samples.length / RATE - gun.reload) < 0.2, id);
  }
});

test('pozostałe dźwięki dają się odtworzyć', () => {
  for (const [name, make] of Object.entries(EFFECTS)) check(name, make(1));
});
