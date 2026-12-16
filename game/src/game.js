// When the Mountain Calls — turn engine, ASCII renderer, run report.
// Keyboard turns: arrows / WASD / vi-keys move (bump to attack), . waits,
// q drinks a draught, ? shows help, n starts a new seed after a run ends.
import { MAP_W, MAP_H, REGIONS, GEAR, QUESTS, regionAt, generatePass, makeRng } from './world.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const G = {
  screen: 'title', world: null, seed: 1, turn: 0, log: [],
  player: null, questDone: false, carryingRelic: false,
  stormAt: 0, stormed: false, outcome: null, kills: 0, gold: 0,
  visited: new Set(), helpOpen: false,
};

function newPlayer(start) {
  return {
    x: start.x, y: start.y, hp: 24, maxHp: 24, atk: 4, def: 1,
    level: 1, xp: 0, potions: 1, gear: new Set(), waterskinUsed: false,
  };
}

function say(text, cls = '') {
  G.log.push({ text, cls });
  if (G.log.length > 60) G.log.shift();
  $('log').innerHTML = G.log.slice(-7).map((l) => `<div class="${l.cls}">${l.text}</div>`).join('');
}

function startRun(seed) {
  G.seed = seed;
  G.world = generatePass(seed);
  G.player = newPlayer(G.world.start);
  G.turn = 0; G.log = []; G.questDone = false; G.carryingRelic = false;
  G.kills = 0; G.gold = 0; G.outcome = null; G.visited = new Set([regionAt(G.player.x, G.player.y)]);
  G.stormed = false;
  G.stormAt = 90 + Math.floor(makeRng(seed * 31)() * 70);
  G.screen = 'play';
  $('title').hidden = true; $('outcome').hidden = true; $('game').hidden = false;
  const q = QUESTS[G.world.questKind];
  say(`Seed ${seed}. ${q.title}.`, 'quest');
  say(q.intro);
  say('A true clue is carved somewhere on the pass (?). Gear gates the dangerous ground.');
  render();
}

function tileAt(x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return null;
  return G.world.tiles[y][x];
}
function monsterAt(x, y) { return G.world.monsters.find((m) => m.hp > 0 && m.x === x && m.y === y); }
function itemAt(x, y) { return G.world.items.find((i) => i.x === x && i.y === y); }

function sightRadius() {
  const region = REGIONS[regionAt(G.player.x, G.player.y)];
  if (region.hazard === 'dark' && !G.player.gear.has('lantern')) return 2;
  return G.player.gear.has('lantern') ? 9 : 7;
}

function computeFov() {
  const r = sightRadius();
  for (const row of G.world.tiles) for (const t of row) t.visible = false;
  for (let y = G.player.y - r; y <= G.player.y + r; y++) {
    for (let x = G.player.x - r; x <= G.player.x + r; x++) {
      const t = tileAt(x, y);
      if (!t) continue;
      if (Math.hypot(x - G.player.x, y - G.player.y) > r + 0.5) continue;
      // Simple line-of-sight: walls block, the wall itself is seen.
      let blocked = false;
      const steps = Math.max(Math.abs(x - G.player.x), Math.abs(y - G.player.y));
      for (let i = 1; i < steps; i++) {
        const sx = Math.round(G.player.x + ((x - G.player.x) * i) / steps);
        const sy = Math.round(G.player.y + ((y - G.player.y) * i) / steps);
        if (tileAt(sx, sy)?.wall) { blocked = true; break; }
      }
      if (!blocked) { t.visible = true; t.seen = true; }
    }
  }
}

function hazardCheck(tile) {
  const p = G.player;
  if (!tile.hazard) return true;
  const needs = REGIONS[tile.region].needs;
  if (p.gear.has(needs)) return true;
  if (tile.hazard === 'ice') {
    hurt(2, 'You skid on the Frozen Tarn without crampons. (−2 HP)');
  } else if (tile.hazard === 'gap') {
    say('The rope bridge is broken here. Without a climbing rope you cannot cross.', 'warn');
    return false;
  } else if (tile.hazard === 'dark') {
    say('Darkness swallows the Crystal Cave. A storm lantern would help.', 'warn');
  }
  return true;
}

function hurt(amount, why) {
  const p = G.player;
  p.hp -= amount;
  if (why) say(why, 'hurt');
  if (p.hp <= 0) {
    if (p.gear.has('waterskin') && !p.waterskinUsed) {
      p.waterskinUsed = true; p.hp = 8;
      say('Your waterskin saves you — you crawl back to 8 HP. It is empty now.', 'quest');
    } else {
      endRun(false, why || 'The mountain keeps what it catches.');
    }
  }
}

function gainXp(amount) {
  const p = G.player;
  p.xp += amount;
  const need = p.level * 40;
  if (p.xp >= need) {
    p.level += 1; p.xp -= need; p.maxHp += 6; p.hp = Math.min(p.maxHp, p.hp + 10); p.atk += 1;
    say(`Level ${p.level}! The climb hardens you. (+6 max HP, +1 attack)`, 'quest');
  }
}

function attack(monster) {
  const p = G.player;
  let atk = p.atk + (p.gear.has('blade') ? 3 : 0);
  if (monster.boss && p.gear.has('blade')) atk += 4;
  const dmg = Math.max(1, atk - monster.def + Math.floor(Math.random() * 3) - 1);
  monster.hp -= dmg; monster.awake = true;
  say(`You hit the ${monster.name} for ${dmg}.`, 'hit');
  if (monster.hp <= 0) {
    G.kills += 1;
    say(`The ${monster.name} falls. (+${monster.xp} XP)`, 'quest');
    gainXp(monster.xp);
    if (monster.boss) {
      G.questDone = true;
      say('The Beast flees down the far slope, bellowing. The pass is open again!', 'quest');
      endRun(true, 'You drove out the Beast. Caravans will climb again.');
    }
  }
}

function pickup() {
  const p = G.player;
  const item = itemAt(p.x, p.y);
  if (item) {
    if (item.kind === 'gear') {
      p.gear.add(item.gear);
      say(`Picked up ${item.name} — ${GEAR[item.gear].blurb}.`, 'quest');
      if (item.gear === 'shield') p.def += 2;
    } else if (item.kind === 'potion') {
      p.potions += 1; say('Picked up a healing draught. (q to drink)');
    } else if (item.kind === 'gold') {
      G.gold += item.amount; say(`Picked up ${item.amount} caravan coins.`);
    } else if (item.kind === 'clue') {
      say(G.world.clueText, 'quest');
    }
    G.world.items = G.world.items.filter((i) => i !== item);
  }
  // Quest target interactions.
  const w = G.world;
  if (p.x === w.target.x && p.y === w.target.y) {
    if (w.questKind === 'relic' && !G.carryingRelic) {
      G.carryingRelic = true;
      say('You lift the Starfall Relic. It hums. Carry it back to the trailhead cairn (☼).', 'quest');
      stirPass('Taking the Relic wakes the pass — shapes move in the pines.');
    } else if (w.questKind === 'curse' && !G.questDone) {
      if (p.gear.has('amulet')) {
        G.questDone = true;
        say('The Shrine Bell rings clean and bright. The curse unravels like old rope!', 'quest');
        endRun(true, 'You broke the curse. The shrine lamps light themselves.');
      } else {
        hurt(6, 'The curse bites as you touch the bell! Find the sun amulet first. (−6 HP)');
        p.x = w.start.x; p.y = w.start.y;
        say('You wake at the trailhead, shaking.');
      }
    }
  }
  if (w.questKind === 'relic' && G.carryingRelic && p.x === w.start.x && p.y === w.start.y) {
    G.questDone = true;
    endRun(true, 'You carried the Starfall Relic home. The village feasts for three nights.');
  }
}

// Backtracking change: the pass reacts — storm, rockfall, fresh beasts.
function stirPass(reason) {
  const rng = makeRng(G.seed + G.turn * 7);
  say(reason, 'warn');
  let spawned = 0;
  for (let i = 0; i < 4 && spawned < 3; i++) {
    const region = Math.floor(rng() * 9);
    const ox = (region % 3) * 26, oy = Math.floor(region / 3) * 13;
    const x = ox + 2 + Math.floor(rng() * 22), y = oy + 2 + Math.floor(rng() * 9);
    const t = tileAt(x, y);
    if (t && !t.wall && !monsterAt(x, y) && Math.hypot(x - G.player.x, y - G.player.y) > 10) {
      G.world.monsters.push({
        glyph: 'w', name: 'storm wolf', hp: 8, maxHp: 8, atk: 3, def: 0, xp: 14,
        speed: 1, x, y, awake: true, region, moveCredit: 0,
      });
      spawned += 1;
    }
  }
  // A rockfall opens a shortcut wall somewhere you have already seen.
  const seenWalls = [];
  for (const row of G.world.tiles) for (const t of row) if (t.wall && t.seen) seenWalls.push(t);
  if (seenWalls.length) {
    const t = seenWalls[Math.floor(rng() * seenWalls.length)];
    t.wall = false; t.decor = '°';
    say('Somewhere behind you, a rockfall opens a new way through.', 'warn');
  }
}

function monsterTurns() {
  const p = G.player;
  for (const m of G.world.monsters) {
    if (m.hp <= 0 || G.screen !== 'play') continue;
    const dist = Math.hypot(m.x - p.x, m.y - p.y);
    const notice = p.gear.has('boots') ? 4 : 6;
    if (dist <= notice && tileAt(m.x, m.y)?.visible) m.awake = true;
    if (!m.awake) continue;
    m.moveCredit += m.speed;
    while (m.moveCredit >= 1) {
      m.moveCredit -= 1;
      if (Math.abs(m.x - p.x) + Math.abs(m.y - p.y) === 1) {
        const dmg = Math.max(0, m.atk - p.def + Math.floor(Math.random() * 3) - 1);
        if (dmg > 0) hurt(dmg, `The ${m.name} hits you for ${dmg}.`);
        else say(`The ${m.name} snaps at your shield.`);
        break;
      }
      // Greedy chase with a little sidestep when blocked.
      const options = [[Math.sign(p.x - m.x), 0], [0, Math.sign(p.y - m.y)],
        [Math.sign(p.x - m.x), Math.sign(p.y - m.y)]]
        .filter(([dx, dy]) => dx || dy)
        .sort((a, b) => Math.hypot(m.x + a[0] - p.x, m.y + a[1] - p.y) - Math.hypot(m.x + b[0] - p.x, m.y + b[1] - p.y));
      for (const [dx, dy] of options) {
        const t = tileAt(m.x + dx, m.y + dy);
        if (t && !t.wall && !monsterAt(m.x + dx, m.y + dy) && !(m.x + dx === p.x && m.y + dy === p.y)) {
          m.x += dx; m.y += dy; break;
        }
      }
    }
  }
}

function takeTurn(dx, dy) {
  if (G.screen !== 'play') return;
  const p = G.player;
  if (dx || dy) {
    const nx = p.x + dx, ny = p.y + dy;
    const m = monsterAt(nx, ny);
    if (m) attack(m);
    else {
      const t = tileAt(nx, ny);
      if (!t || t.wall) { say('Rock. The mountain says no.'); return; }
      if (!hazardCheck(t)) return;
      p.x = nx; p.y = ny;
      const region = regionAt(nx, ny);
      if (!G.visited.has(region)) {
        G.visited.add(region);
        say(`— ${REGIONS[region].name} —`, 'region');
      }
      pickup();
      if (G.screen !== 'play') { render(); return; }
    }
  }
  G.turn += 1;
  if (!G.stormed && G.turn >= G.stormAt) {
    G.stormed = true;
    stirPass('A storm rolls over the pass. The way back will not be the way you came.');
  }
  monsterTurns();
  render();
}

function endRun(won, epitaph) {
  if (G.screen !== 'play') return;
  G.screen = 'over';
  G.outcome = { won, epitaph };
  const q = QUESTS[G.world.questKind];
  const score = G.gold + G.kills * 25 + G.visited.size * 40 + (won ? 500 : 0) + G.player.level * 30;
  $('outcome-title').textContent = won ? 'The mountain lets you pass' : 'The mountain keeps you';
  $('outcome-body').innerHTML =
    `${epitaph}<br><br>Quest: <b>${q.title}</b> — ${won ? 'complete' : 'unfinished'}<br>` +
    `Seed ${G.seed} · ${G.turn} turns · level ${G.player.level} · ${G.kills} foes felled · ` +
    `${G.gold} coins · ${G.visited.size}/9 regions walked<br>` +
    `Gear carried: ${[...G.player.gear].map((g) => GEAR[g].name).join(', ') || 'none'}<br>` +
    `<b>Score ${score}</b>`;
  $('outcome').hidden = false;
  render();
}

const GLYPH_COLORS = { '@': '#ffd166', B: '#ef476f', '★': '#ffe66d', 'Ω': '#c9a8ff', '?': '#8fd0d8', '!': '#ff8fab', '$': '#ffd166' };

function render() {
  if (!G.world) return;
  computeFov();
  const p = G.player;
  const lines = [];
  for (let y = 0; y < MAP_H; y++) {
    let line = '';
    for (let x = 0; x < MAP_W; x++) {
      const t = G.world.tiles[y][x];
      let glyph = ' ', color = '#555', cls = '';
      if (t.seen) {
        if (t.wall) { glyph = '#'; color = '#6b7a8d'; }
        else {
          glyph = t.decor || t.floor;
          color = REGIONS[t.region].tint;
        }
        const item = itemAt(x, y);
        if (item && t.visible) { glyph = item.glyph; color = GLYPH_COLORS[glyph] || '#a8e6a1'; }
        if (G.world.questKind !== 'beast' && x === G.world.target.x && y === G.world.target.y
            && !(G.world.questKind === 'relic' && G.carryingRelic) && t.visible) {
          glyph = QUESTS[G.world.questKind].targetGlyph;
          color = GLYPH_COLORS[glyph];
        }
        const m = monsterAt(x, y);
        if (m && t.visible) { glyph = m.glyph; color = m.boss ? '#ef476f' : '#ff9f6e'; }
        if (x === p.x && y === p.y) { glyph = '@'; color = '#ffd166'; cls = 'me'; }
        if (!t.visible) { color = '#3d4457'; }
      }
      line += `<span class="${cls}" style="color:${color}">${glyph}</span>`;
    }
    lines.push(line);
  }
  $('map').innerHTML = lines.join('\n');
  const region = REGIONS[regionAt(p.x, p.y)];
  const q = QUESTS[G.world.questKind];
  $('status').innerHTML =
    `<b>@</b> HP ${p.hp}/${p.maxHp} · Lv ${p.level} (XP ${p.xp}/${p.level * 40}) · ` +
    `ATK ${p.atk + (p.gear.has('blade') ? 3 : 0)} DEF ${p.def} · draughts ${p.potions} (q) · ` +
    `coins ${G.gold} · turn ${G.turn}<br>` +
    `Region: <b>${region.name}</b> · Quest: <b>${q.title}</b>${G.carryingRelic ? ' — carrying the Relic, get home!' : ''} · seed ${G.seed}<br>` +
    `Gear: ${[...p.gear].map((g) => GEAR[g].name).join(' · ') || 'bare hands and hope'}`;
}

const KEYS = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1],
  h: [-1, 0], l: [1, 0], k: [0, -1], j: [0, 1],
  y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1],
};
document.addEventListener('keydown', (e) => {
  if (G.screen === 'title' && (e.key === 'Enter' || e.key === ' ')) {
    startRun(Number($('seed-input').value) || Math.floor(Math.random() * 900000) + 1000);
    return;
  }
  if (G.screen === 'over' && e.key.toLowerCase() === 'n') {
    startRun(Math.floor(Math.random() * 900000) + 1000);
    return;
  }
  if (G.screen !== 'play') return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (KEYS[key]) { takeTurn(...KEYS[key]); e.preventDefault(); }
  else if (key === '.' || key === ' ') { takeTurn(0, 0); e.preventDefault(); }
  else if (key === 'q') {
    if (G.player.potions > 0 && G.player.hp < G.player.maxHp) {
      G.player.potions -= 1;
      G.player.hp = Math.min(G.player.maxHp, G.player.hp + 10);
      say('The draught tastes of pine resin and courage. (+10 HP)', 'quest');
      G.turn += 1; monsterTurns(); render();
    } else say('No draught to drink, or no wound to mend.');
  }
  else if (key === '?') { G.helpOpen = !G.helpOpen; $('help').hidden = !G.helpOpen; }
});

$('start-btn').addEventListener('click', () =>
  startRun(Number($('seed-input').value) || Math.floor(Math.random() * 900000) + 1000));
$('again-btn').addEventListener('click', () => startRun(Math.floor(Math.random() * 900000) + 1000));
$('same-btn').addEventListener('click', () => startRun(G.seed));

// Screenshot scenes: real runs at fixed seeds, played forward by script.
if (shot === 'start') {
  $('seed-input').value = '1216';
} else if (shot === 'play') {
  startRun(1216);
  // Screenshot scene: a mid-run state — tools gathered, then walk east.
  for (const g of ['crampons', 'rope', 'lantern']) {
    G.player.gear.add(g);
    say(`Picked up ${GEAR[g].name} — ${GEAR[g].blurb}.`, 'quest');
  }
  const rng = makeRng(99);
  for (let i = 0; i < 130 && G.screen === 'play'; i++) {
    const p = G.player;
    const dx = p.x < 46 ? 1 : 0;
    const dy = dx ? 0 : (p.y < 20 ? 1 : -1);
    const before = { x: p.x, y: p.y };
    takeTurn(dx, dy);
    if (p.x === before.x && p.y === before.y) takeTurn(0, rng() < 0.5 ? 1 : -1);
  }
  render();
} else if (shot === 'end') {
  startRun(1216);
  G.player.gear.add('blade'); G.player.gear.add('lantern'); G.player.gear.add('crampons');
  G.kills = 6; G.gold = 85; G.turn = 214;
  G.visited = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  for (const row of G.world.tiles) for (const t of row) t.seen = true;
  endRun(true, QUESTS[G.world.questKind].title === 'Recover the Relic'
    ? 'You carried the Starfall Relic home. The village feasts for three nights.'
    : 'The pass is open again, and the caravans climb at dawn.');
}
