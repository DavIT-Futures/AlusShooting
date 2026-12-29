import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canSee, cellCenter, findPath, lightShape, raycast } from '../src/game/geometry.ts';
import { ARMOR, HELMET, VEST } from '../src/game/gear.ts';
import { gunCode, GUNS, gunOf } from '../src/game/guns.ts';
import { MAPS, TILE } from '../src/game/maps.ts';
import { applyRemote, Mirror, Recorder } from '../src/net/mirror.ts';
import { addHuman, createWorld, equip, handToBot, isVisible, laserOf, update, wear, type Config, type World } from '../src/game/world.ts';

const base: Config = { map: 'house', time: 'day', mode: 'deathmatch', difficulty: 'normal', opponents: 5, length: 'normal' };

function run(world: World, seconds: number, each?: () => void): void {
  for (let i = 0; i < seconds * 60 && !world.over; i++) {
    update(world, 1 / 60);
    each?.();
    world.events.length = 0;
  }
}

for (const map of MAPS) {
  test(`${map.id}: mapa jest zamknięta i wszędzie da się dojść`, () => {
    for (let c = 0; c < map.columns; c++) assert.ok(map.opaque[c] && map.opaque[(map.rows - 1) * map.columns + c]);
    for (let r = 0; r < map.rows; r++) assert.ok(map.opaque[r * map.columns] && map.opaque[(r + 1) * map.columns - 1]);
    const start = map.open[0]!;
    for (const cell of map.open.slice(1)) assert.ok(findPath(map, start, cell).length > 0, `pole ${cell % map.columns},${Math.floor(cell / map.columns)}`);
    assert.ok(map.lamps.length > 0 && map.medkits.length > 0);
  });

  for (const mode of ['deathmatch', 'team'] as const) {
    for (const time of ['day', 'night'] as const) {
      test(`${map.id}, ${mode}, ${time}: boty walczą i nie wychodzą ze ścian`, () => {
        const world = createWorld({ ...base, map: map.id, mode, time }, []);
        run(world, 90, () => {
          for (const f of world.fighters) {
            const cell = Math.floor(f.y / TILE) * map.columns + Math.floor(f.x / TILE);
            assert.equal(world.map.solid[cell], false);
          }
        });
        const kills = world.fighters.reduce((sum, f) => sum + f.kills, 0);
        assert.ok(kills >= 3, `tylko ${kills} trafionych`);
      });
    }
  }
}

test('promień i światło nie przechodzą przez ścianę', () => {
  const map = MAPS[0]!;
  const from = { x: 1.5 * TILE, y: 1.5 * TILE };
  assert.ok(Math.abs(raycast(map, from.x, from.y, -1, 0, 999) - TILE / 2) < 1e-6);
  const shape = lightShape(map, from.x, from.y, 500);
  for (let i = 0; i < shape.length; i += 2) assert.ok(shape[i]! >= TILE - 13 && shape[i + 1]! >= TILE - 13);
  assert.equal(canSee(map, from, cellCenter(map, 5 * map.columns + 8)), false);
});

test('gracz trafia tego, na kogo świeci laser', () => {
  const world = createWorld({ ...base, opponents: 1 });
  const player = world.player!;
  const enemy = world.fighters[1]!;
  enemy.brain = null;
  Object.assign(player, { x: 3 * TILE, y: 17.5 * TILE });
  Object.assign(enemy, { x: 8 * TILE, y: 17.5 * TILE, shield: 0 });
  Object.assign(player.controls, { aim: 0, fire: true });
  player.aim = 0;
  assert.equal(laserOf(world, player).target, enemy);
  run(world, 1.5);
  assert.equal(player.kills, 1);
});

test('koledzy z drużyny nie robią sobie krzywdy', () => {
  const world = createWorld({ ...base, mode: 'team', opponents: 2 });
  const [player, friend] = world.fighters as [any, any];
  world.fighters.length = 2;
  friend.brain = null;
  Object.assign(player, { x: 3 * TILE, y: 17.5 * TILE });
  Object.assign(friend, { x: 5 * TILE, y: 17.5 * TILE, shield: 0 });
  Object.assign(player.controls, { aim: 0, fire: true });
  run(world, 1);
  assert.equal(friend.hp, 100);
});

test('mecz kończy się po czasie, a drużyny mają równe składy', () => {
  const world = createWorld({ ...base, length: 'short', mode: 'team', opponents: 4 });
  assert.equal(world.fighters.filter((f) => f.team === 0).length, 4);
  assert.equal(world.fighters.filter((f) => f.team === 1).length, 4);
  world.goal = 9999;
  run(world, 301);
  assert.equal(world.over, true);
});

test('przetrwanie: fale nadchodzą, a po trzech upadkach jest koniec', () => {
  const world = createWorld({ ...base, mode: 'survival', difficulty: 'hard', opponents: 3 });
  run(world, 4);
  assert.equal(world.wave, 1);
  assert.equal(world.fighters.length, 4);
  for (const f of world.fighters) if (!f.human) f.hp = 0.1;
  world.fighters = world.fighters.filter((f) => f.human);
  run(world, 5);
  assert.equal(world.wave, 2);
  run(world, 240);
  assert.equal(world.over, true);
  assert.equal(world.lives, 0);
});

test('drugi telefon pokazuje tę samą grę i steruje swoim ludzikiem', () => {
  const config: Config = { ...base, time: 'night', opponents: 3 };
  const host = createWorld(config, ['Tata', 'Aluś']);
  const remote = host.fighters[1]!;
  const mirror = new Mirror(createWorld(config, []), remote.id);
  const recorder = new Recorder(0);
  let shots = 0;
  const sizes: number[] = [];
  for (let i = 0; i < 60 * 31; i++) {
    // Drugi telefon pokazuje grę z małym opóźnieniem, więc w ostatniej sekundzie nikt już nie strzela.
    const calm = i >= 60 * 30;
    if (calm) {
      for (const fighter of host.fighters) {
        fighter.brain = null;
        Object.assign(fighter.controls, { moveX: 0, moveY: 0, fire: false });
      }
    }
    if (mirror.world.player) Object.assign(mirror.world.player.controls, { moveX: calm ? 0 : Math.sin(i / 50), moveY: 0, aim: i / 60, fire: !calm });
    const own = mirror.world.player?.controls;
    if (own) applyRemote(remote, { step: mirror.stamp(), x: own.moveX, y: own.moveY, aim: own.aim, fire: own.fire, reload: false, light: true, pulls: 0, tosses: 0, heals: 0, toss: [0, 0, 0], gun: 0, gear: 0, style: 0 }, host.clock);
    update(host, 1 / 60);
    // Tak jak na łączu: wiadomość to tekst, a stan idzie co trzecią klatkę.
    recorder.note(host.events);
    host.events.length = 0;
    if (i % 3 === 0) {
      const text = JSON.stringify(recorder.take(host));
      sizes.push(text.length);
      // Co trzecia wiadomość ginie po drodze.
      if (i % 9) mirror.receive(JSON.parse(text));
    }
    mirror.update(1 / 60);
    shots += mirror.world.events.filter((event) => event.type === 'shot').length;
    mirror.world.events.length = 0;
  }
  assert.equal(mirror.world.fighters.length, 5);
  assert.equal(mirror.world.player?.name, 'Aluś');
  // Większa wiadomość idzie w dwóch pakietach, więc łatwiej ją zgubić. Może się zdarzyć, ale rzadko.
  const large = sizes.filter((size) => size >= 1100).length;
  assert.ok(large < sizes.length / 100, `${large} z ${sizes.length} wiadomości ma ponad 1100 bajtów`);
  assert.ok(shots > 50, `${shots} strzałów`);
  mirror.world.fighters.forEach((copy, i) => {
    const original = host.fighters[i]!;
    assert.equal(copy.kills, original.kills);
    if (copy.alive && original.alive) assert.ok(Math.hypot(copy.x - original.x, copy.y - original.y) < 60);
  });
});

test('razem: dołączenie w trakcie i wyjście z gry', () => {
  const world = createWorld({ ...base, mode: 'team', opponents: 0 }, ['Tata', 'Aluś']);
  assert.deepEqual(world.fighters.map((f) => f.team), [0, 0, 1, 1]);
  const late = addHuman(world, 'Ola');
  assert.equal(late.team, 0);
  handToBot(world, late);
  run(world, 5);
  assert.ok(late.brain);
});

test('zepsute wiadomości nie psują gry', () => {
  const world = createWorld(base, ['Tata', 'Aluś']);
  applyRemote(world.fighters[1]!, { x: NaN, y: 1e9, aim: 'x', fire: 1, reload: null, light: {} } as any, 0);
  run(world, 1);
  assert.ok(world.fighters.every((f) => Number.isFinite(f.x) && Number.isFinite(f.y) && Number.isFinite(f.aim)));
});

const lane = (y: number, from: number, to: number) => ({ from: { x: from * TILE, y: y * TILE }, to: { x: to * TILE, y: y * TILE } });

function duel(distance: number): { world: World; player: any; enemy: any } {
  const world = createWorld({ ...base, opponents: 1 });
  const [player, enemy] = world.fighters as [any, any];
  enemy.brain = null;
  const { from, to } = lane(17.5, 3, 3 + distance);
  Object.assign(player, from);
  Object.assign(enemy, { ...to, shield: 0 });
  player.controls.aim = player.aim = 0;
  return { world, player, enemy };
}

test('jedno naciśnięcie to jeden strzał, a w środek głowy boli bardziej', () => {
  const { world, player, enemy } = duel(3);
  player.controls.pulls = 1;
  run(world, 1);
  assert.equal(player.ammo, 11);
  assert.ok(enemy.hp < 65, `życie ${enemy.hp}`);
  const side = duel(3);
  side.player.y += 14;
  side.player.controls.pulls = 1;
  run(side.world, 1);
  assert.equal(side.enemy.hp, 76);
});

test('granat wybuchowy rani, oślepiający oślepia, a dymny zasłania', () => {
  const frag = duel(5);
  frag.player.controls.toss = { kind: 'frag', aim: 0, reach: 5 * TILE };
  run(frag.world, 2.5);
  assert.ok(frag.enemy.hp < 60 || !frag.enemy.alive);
  assert.equal(frag.player.grenades[0], 1);

  const flash = duel(5);
  flash.player.controls.toss = { kind: 'flash', aim: 0, reach: 4 * TILE };
  run(flash.world, 1.2);
  assert.ok(flash.enemy.blind > 0.5);

  const smoke = duel(6);
  assert.equal(isVisible(smoke.world, smoke.player, smoke.enemy), true);
  smoke.player.controls.toss = { kind: 'smoke', aim: 0, reach: 3 * TILE };
  run(smoke.world, 3);
  assert.equal(isVisible(smoke.world, smoke.player, smoke.enemy), false);
  run(smoke.world, 9);
  assert.equal(isVisible(smoke.world, smoke.player, smoke.enemy), true);
});

test('zgubione wiadomości nie zjadają strzałów z przycisku', () => {
  const world = createWorld(base, ['Tata', 'Aluś']);
  const remote = world.fighters[1]!;
  const message = { step: 1, x: 0, y: 0, aim: 0, fire: false, reload: false, light: true, tosses: 0, heals: 0, toss: [0, 0, 0] as [number, number, number], gun: 0, gear: 0, style: 0 };
  applyRemote(remote, { ...message, pulls: 40 }, world.clock);
  assert.equal(remote.controls.pulls, 0);
  applyRemote(remote, { ...message, pulls: 41 }, world.clock);
  applyRemote(remote, { ...message, pulls: 43 }, world.clock);
  applyRemote(remote, { ...message, pulls: 43 }, world.clock);
  assert.equal(remote.controls.pulls, 3);
});

test('każda broń strzela, a dodatki ją zmieniają', () => {
  for (const { id, pellets } of GUNS) {
    const { world, player, enemy } = duel(3);
    equip(player, gunCode(id));
    assert.equal(player.gun.id, id);
    player.controls.pulls = 1;
    update(world, 1 / 60);
    assert.equal(world.bullets.length, pellets, id);
    run(world, 0.5);
    assert.ok(enemy.hp < 100 || !enemy.alive, id);
  }
  const plain = gunOf(gunCode('rifle'));
  const best = gunOf(gunCode('rifle', ['magazine', 'barrel', 'stock', 'silencer']));
  assert.ok(best.magazine > plain.magazine && best.damage > plain.damage && best.bloom < plain.bloom && best.quiet);
  assert.equal(gunOf(NaN).id, 'pistol');
  assert.equal(gunOf(9999).id, 'pistol');
});

test('kupiona w czasie walki broń czeka do powrotu do gry', () => {
  const { world, player } = duel(3);
  player.controls.pulls = 1;
  run(world, 0.2);
  equip(player, gunCode('smg'));
  assert.equal(player.gun.id, 'pistol');
  player.alive = false;
  player.respawnIn = 0;
  run(world, 0.1);
  assert.equal(player.gun.id, 'smg');
});

test('wybuch rozwala ściany do końca meczu, na obu telefonach i tylko w tym meczu', () => {
  const world = createWorld({ ...base, opponents: 0 }, ['Tata', 'Aluś']);
  const { map } = world;
  const inside = map.block.findIndex((block, cell) => block === 'wall' && cell % map.columns > 2 && cell > map.columns * 3 && !map.solid[cell + map.columns]);
  const { x, y } = cellCenter(map, inside + map.columns);
  const mirror = new Mirror(createWorld(base, []), 1);
  const recorder = new Recorder(0);
  world.grenades.push({ id: 99, kind: 'frag', x, y: y - 10, z: 0, vx: 0, vy: 0, vz: 0, fuse: 0.01, owner: world.fighters[0]! });
  for (let i = 0; i < 60; i++) {
    run(world, 0.05);
    mirror.receive(recorder.take(world));
    for (let j = 0; j < 3; j++) mirror.update(1 / 60);
  }
  assert.equal(map.solid[inside], false);
  assert.deepEqual([...mirror.world.map.broken.keys()].sort(), [...map.broken.keys()].sort());
  // Mur dookoła mapy zostaje, a następny mecz zaczyna się z całą mapą.
  for (let column = 0; column < map.columns; column++) assert.ok(map.solid[column]);
  assert.equal(createWorld(base).map.solid[inside], true);
});

test('ostrzelana ściana pęka powoli, a karabin niszczy ją dużo szybciej niż pistolet', () => {
  const shotsToBreak = (id: Parameters<typeof gunCode>[0]) => {
    const world = createWorld({ ...base, opponents: 0 });
    const { map } = world;
    const player = world.player!;
    const cell = map.block.findIndex((block, i) => block === 'wall' && i > map.columns * 3 && i % map.columns > 2 && !map.solid[i + map.columns] && i < map.columns * 8);
    equip(player, gunCode(id));
    let shots = 0;
    while (map.solid[cell] && shots < 2000) {
      Object.assign(player, cellCenter(map, cell + map.columns), { heat: 0 });
      player.controls.aim = player.aim = -Math.PI / 2;
      const before = player.ammo;
      player.controls.pulls = 1;
      run(world, 1 / 60);
      if (player.ammo < before) shots++;
      if (shots === 5 && id === 'rifle') assert.ok(map.cracks.get(cell)! > 0);
    }
    return shots;
  };
  const [rifle, pistol] = [shotsToBreak('rifle'), shotsToBreak('pistol')];
  assert.ok(rifle > 30 && rifle < 60, `karabin ${rifle}`);
  assert.ok(pistol > 100 && pistol < 160, `pistolet ${pistol}`);
});

test('hełm i kamizelka biorą na siebie część obrażeń, aż się zużyją', () => {
  const shoot = (gear: number, side: number) => {
    const { world, player, enemy } = duel(3);
    wear(enemy, gear);
    player.y += side;
    player.controls.pulls = 1;
    run(world, 0.5);
    return enemy;
  };
  assert.equal(shoot(0, 14).hp, 76);
  assert.ok(shoot(VEST, 14).hp > 85);
  assert.equal(shoot(HELMET, 14).hp, 76);
  const head = shoot(HELMET, 0);
  assert.ok(head.hp > shoot(0, 0).hp + 25);
  assert.ok(head.helmet < ARMOR.helmet.points);
  // W trakcie walki nie da się naprawić kamizelki ponownym założeniem.
  const { world, player } = duel(3);
  player.controls.pulls = 1;
  run(world, 0.1);
  wear(player, VEST);
  assert.equal(player.vest, 0);
});

test('własna apteczka leczy raz, także na prośbę drugiego telefonu', () => {
  const world = createWorld({ ...base, opponents: 0 }, ['Tata', 'Aluś']);
  const remote = world.fighters[1]!;
  const message = { step: 1, x: 0, y: 0, aim: 0, fire: false, reload: false, light: true, pulls: 0, tosses: 0, toss: [0, 0, 0] as [number, number, number], gun: 0, gear: 0, style: 0 };
  applyRemote(remote, { ...message, heals: 3 }, world.clock);
  Object.assign(remote, { hp: 20, sinceHurt: 0 });
  for (let i = 0; i < 5; i++) {
    applyRemote(remote, { ...message, heals: 4 }, world.clock);
    run(world, 0.05);
  }
  assert.equal(remote.hp, 80);
});

test('drugi telefon chodzi pełną prędkością mimo opóźnienia łącza', () => {
  const config = { map: 'house', time: 'day', mode: 'deathmatch', difficulty: 'easy', opponents: 0, length: 'long' } as const;
  const host = createWorld(config, ['A', 'B']);
  const remote = host.fighters[1]!;
  Object.assign(remote, { x: 4 * 64, y: 17.5 * 64, safe: { x: 4 * 64, y: 17.5 * 64 } });
  Object.assign(host.fighters[0]!, { x: 30 * 64, y: 1.5 * 64 });
  const mirror = new Mirror(createWorld(config, []), remote.id, 0);
  const recorder = new Recorder(0);
  const up: { at: number; data: string }[] = [];
  const down: { at: number; data: string }[] = [];
  const LAG = 9;
  let before = 0;
  let slowest = Infinity;
  for (let i = 0; i < 240; i++) {
    const me = mirror.world.player;
    const x = i >= 60 && i < 180 ? 1 : 0;
    if (me) me.controls.moveX = x;
    if (me && i % 3 === 0) {
      const controls = { step: mirror.stamp(), x, y: 0, aim: 0, fire: false, reload: false, light: false, pulls: 0, tosses: 0, heals: 0, toss: [0, 0, 0], gun: 0, gear: 0, style: 0 };
      up.push({ at: i + LAG, data: JSON.stringify(controls) });
    }
    while (up[0] && up[0].at <= i) applyRemote(remote, JSON.parse(up.shift()!.data), host.clock);
    update(host, 1 / 60);
    recorder.note(host.events);
    host.events.length = 0;
    if (i % 3 === 0) down.push({ at: i + LAG, data: JSON.stringify(recorder.take(host)) });
    while (down[0] && down[0].at <= i) mirror.receive(JSON.parse(down.shift()!.data));
    mirror.update(1 / 60);
    mirror.world.events.length = 0;
    if (me && i > 60 && i < 180) slowest = Math.min(slowest, (me.x - before) * 60);
    if (me) before = me.x;
  }
  assert.ok(slowest > 200, `najwolniej ${slowest}`);
  assert.ok(Math.abs(mirror.world.player!.x - remote.x) < 6, 'oba telefony widzą to samo miejsce');
});

test('kod broni przenosi dodatki i wraca do pistoletu przy złym numerze', () => {
  const baseRifle = gunOf(gunCode('rifle'));
  const moddedRifle = gunOf(gunCode('rifle', ['magazine', 'barrel', 'stock', 'silencer']));

  assert.equal(moddedRifle.id, 'rifle');
  assert.equal(moddedRifle.quiet, true);
  assert.equal(moddedRifle.magazine, Math.round(baseRifle.magazine * 1.5));
  assert.ok(Math.abs(moddedRifle.damage - baseRifle.damage * 1.15) < 1e-9);
  assert.ok(Math.abs(moddedRifle.spread - baseRifle.spread * 0.55) < 1e-9);
  assert.ok(Math.abs(moddedRifle.flash - baseRifle.flash * 0.25) < 1e-9);
  assert.equal(moddedRifle.tip, baseRifle.tip + 11);

  assert.equal(gunOf(-1).id, 'pistol');
  assert.equal(gunOf(1.5).id, 'pistol');
  assert.equal(gunOf(999999).id, 'pistol');
});

test('broń automatyczna przegrzewa się przy ciągłym ogniu, a krótkie serie jej nie szkodzą', () => {
  const start = (id: 'rifle' | 'pistol' | 'minigun') => {
    const world = createWorld({ ...base, opponents: 0 }, ['Tata']);
    equip(world.player!, gunCode(id));
    return world;
  };
  const world = start('minigun');
  const player = world.player!;
  player.controls.fire = true;
  run(world, 3);
  assert.equal(player.overheated, false);
  run(world, 2);
  assert.equal(player.overheated, true);
  const ammo = player.ammo;
  run(world, 1);
  assert.equal(player.ammo, ammo, 'przegrzana broń nie strzela');
  run(world, 2);
  assert.ok(player.ammo < ammo, 'po ostygnięciu strzela znowu');

  const short = start('rifle');
  for (let i = 0; i < 30; i++) {
    short.player!.controls.fire = i % 2 === 0;
    run(short, 0.6);
    assert.equal(short.player!.overheated, false);
  }
  const small = start('pistol');
  small.player!.controls.fire = true;
  for (let i = 0; i < 60; i++) {
    run(small, 0.5);
    assert.equal(small.player!.overheated, false);
  }
});

test('tłumik wydłuża lufę i zmniejsza błysk bez zmiany szybkostrzelności i śrucin', () => {
  const plain = gunOf(gunCode('shotgun'));
  const silenced = gunOf(gunCode('shotgun', ['silencer']));
  assert.equal(silenced.quiet, true);
  assert.equal(silenced.tip, plain.tip + 11);
  assert.ok(Math.abs(silenced.flash - plain.flash * 0.25) < 1e-9);
  assert.equal(silenced.pellets, plain.pellets);
  assert.equal(silenced.every, plain.every);
});
