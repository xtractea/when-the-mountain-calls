// When the Mountain Calls — seeded mountain pass generation.
// The pass is nine named regions in a 3x3 grid, carved into one ASCII map and
// stitched together with corridors. Each seed deals exactly one quest
// (recover a relic / break a curse / drive out a beast), one true clue carved
// somewhere on the pass, and gear that gates the dangerous ground.

export const MAP_W = 78;
export const MAP_H = 39;
const RW = 26; // region width  (3 * 26 = 78)
const RH = 13; // region height (3 * 13 = 39)

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const REGIONS = [
  { name: 'Pinewood', glyph: '♣', floor: '.', tint: '#7fae6d', decor: ['♣', '♣', '♠', '·'] },
  { name: 'Scree Slope', glyph: '▲', floor: ':', tint: '#b8a88a', decor: ['▲', '·', '°', '▲'] },
  { name: 'Frozen Tarn', glyph: '~', floor: '~', tint: '#a8d8e8', decor: ['~', '·', '*', '~'], hazard: 'ice', needs: 'crampons' },
  { name: 'Old Shrine', glyph: '†', floor: '.', tint: '#c9b8d9', decor: ['†', '·', '☼', '·'] },
  { name: 'Rope Bridge', glyph: '=', floor: '=', tint: '#d9b380', decor: ['=', '·', '=', '·'], hazard: 'gap', needs: 'rope' },
  { name: 'Crystal Cave', glyph: '◆', floor: '.', tint: '#8fd0d8', decor: ['◆', '·', '✦', '·'], hazard: 'dark', needs: 'lantern' },
  { name: 'Wolf Den', glyph: '♠', floor: '.', tint: '#9a8f7a', decor: ['♠', '·', '∴', '·'] },
  { name: 'Abandoned Camp', glyph: '⌂', floor: '.', tint: '#d8a878', decor: ['⌂', '·', '♨', '·'] },
  { name: 'Summit Cairn', glyph: '☼', floor: ':', tint: '#e8e4d8', decor: ['☼', '·', '▲', '·'] },
];

export const GEAR = {
  crampons: { glyph: 'c', name: 'iron crampons', blurb: 'bite into ice' },
  rope: { glyph: 'r', name: 'climbing rope', blurb: 'cross the broken bridge' },
  lantern: { glyph: 'l', name: 'storm lantern', blurb: 'see in the Crystal Cave' },
  blade: { glyph: '/', name: 'silver-edged blade', blurb: '+3 attack, bane of beasts' },
  shield: { glyph: ']', name: 'oak shield', blurb: '+2 defence' },
  boots: { glyph: 'b', name: 'felt boots', blurb: 'wolves notice you later' },
  amulet: { glyph: '"', name: 'sun amulet', blurb: 'the curse cannot touch you' },
  waterskin: { glyph: 'w', name: 'waterskin', blurb: 'a second wind: heal once at 1 HP' },
};

export const QUESTS = {
  relic: {
    title: 'Recover the Relic',
    intro: 'The Starfall Relic was lost somewhere on the pass. Find it and carry it back to the trailhead cairn (☼ at the pass entrance).',
    targetGlyph: '★', targetName: 'Starfall Relic',
  },
  curse: {
    title: 'Break the Curse',
    intro: 'A curse knots around the Old Shrine bell. Reach the bell (†) and ring it clean — the sun amulet keeps the curse from biting.',
    targetGlyph: 'Ω', targetName: 'Shrine Bell',
  },
  beast: {
    title: 'Drive Out the Beast',
    intro: 'Something huge dens on the pass and the caravans will not climb. Find the beast (B) and drive it off — silver bites deepest.',
    targetGlyph: 'B', targetName: 'the Beast',
  },
};

const MONSTERS = [
  { glyph: 'w', name: 'wolf', hp: 6, atk: 2, def: 0, xp: 8, speed: 1 },
  { glyph: 'g', name: 'goat-thief', hp: 8, atk: 3, def: 0, xp: 12, speed: 1 },
  { glyph: 's', name: 'snow snake', hp: 5, atk: 4, def: 0, xp: 14, speed: 1 },
  { glyph: 't', name: 'troll', hp: 18, atk: 5, def: 1, xp: 30, speed: 0.6 },
  { glyph: 'e', name: 'eagle', hp: 7, atk: 3, def: 0, xp: 16, speed: 1.4 },
  { glyph: 'x', name: 'shade', hp: 12, atk: 5, def: 1, xp: 36, speed: 1 },
];

export function regionAt(x, y) {
  const rx = Math.min(2, Math.floor(x / RW));
  const ry = Math.min(2, Math.floor(y / RH));
  return ry * 3 + rx;
}

export function generatePass(seed) {
  const rng = makeRng(seed);
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const tiles = [];
  for (let y = 0; y < MAP_H; y++) {
    const row = [];
    for (let x = 0; x < MAP_W; x++) {
      const region = REGIONS[regionAt(x, y)];
      const border = x % RW === 0 || y % RH === 0 || x === MAP_W - 1 || y === MAP_H - 1;
      row.push({
        x, y, region: regionAt(x, y),
        wall: border && rng() < 0.92,
        floor: region.floor, decor: null, hazard: region.hazard || null,
        seen: false, visible: false,
      });
    }
    tiles.push(row);
  }
  // Carve each region: clear a wandering hollow so every region is walkable.
  const centres = [];
  for (let r = 0; r < 9; r++) {
    const ox = (r % 3) * RW, oy = Math.floor(r / 3) * RH;
    const cx = ox + 5 + Math.floor(rng() * (RW - 10));
    const cy = oy + 3 + Math.floor(rng() * (RH - 6));
    centres.push({ x: cx, y: cy });
    let x = cx, y = cy;
    for (let i = 0; i < 260; i++) {
      const t = tiles[y][x];
      if (x > ox && x < ox + RW - 1 && y > oy && y < oy + RH - 1) t.wall = false;
      const d = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
      x = Math.min(ox + RW - 2, Math.max(ox + 1, x + d[0]));
      y = Math.min(oy + RH - 2, Math.max(oy + 1, y + d[1]));
    }
    // Scatter decor + a few standing rocks/trees that block movement.
    for (let i = 0; i < 46; i++) {
      const dx = ox + 1 + Math.floor(rng() * (RW - 2));
      const dy = oy + 1 + Math.floor(rng() * (RH - 2));
      const t = tiles[dy][dx];
      if (!t.wall && Math.hypot(dx - cx, dy - cy) > 2) {
        t.decor = pick(REGIONS[r].decor);
        if (rng() < 0.16 && '♣♠▲⌂◆'.includes(t.decor)) t.wall = true;
      }
    }
  }
  // Stitch regions: corridors between orthogonal neighbours (all nine connected).
  const carve = (x0, y0, x1, y1) => {
    let x = x0, y = y0;
    while (x !== x1 || y !== y1) {
      tiles[y][x].wall = false; tiles[y][x].decor = null;
      if (x !== x1 && (y === y1 || rng() < 0.6)) x += Math.sign(x1 - x);
      else y += Math.sign(y1 - y);
    }
    tiles[y][x].wall = false;
  };
  for (let r = 0; r < 9; r++) {
    if (r % 3 < 2) carve(centres[r].x, centres[r].y, centres[r + 1].x, centres[r + 1].y);
    if (r < 6) carve(centres[r].x, centres[r].y, centres[r + 3].x, centres[r + 3].y);
  }

  const freeTile = (region, farFrom = []) => {
    for (let tries = 0; tries < 400; tries++) {
      const ox = (region % 3) * RW, oy = Math.floor(region / 3) * RH;
      const x = ox + 1 + Math.floor(rng() * (RW - 2));
      const y = oy + 1 + Math.floor(rng() * (RH - 2));
      const t = tiles[y][x];
      if (t.wall) continue;
      if (farFrom.some((p) => Math.hypot(p.x - x, p.y - y) < 6)) continue;
      return { x, y };
    }
    return centres[region];
  };

  const start = { ...centres[0] }; // trailhead cairn in the Pinewood
  tiles[start.y][start.x].decor = '☼';
  const questKind = pick(Object.keys(QUESTS));
  // Quest target lives in a far region; the clue sits in a third region and tells the truth.
  const farRegions = [2, 5, 8, 7].filter((r) => r !== 0);
  const targetRegion = questKind === 'curse' ? 3 : pick(farRegions);
  const target = freeTile(targetRegion, [start]);
  const clueRegion = pick([1, 3, 4, 6, 7].filter((r) => r !== targetRegion));
  const clue = freeTile(clueRegion, [start, target]);
  const clueText = questKind === 'relic'
    ? `Carved true: "The Starfall Relic rests in the ${REGIONS[targetRegion].name}. The ice, the gap and the dark each demand their tool."`
    : questKind === 'curse'
      ? 'Carved true: "Ring the Shrine Bell in the Old Shrine. Wear the sun amulet, or the curse will drink your strength."'
      : `Carved true: "The beast dens in the ${REGIONS[targetRegion].name}. Silver bites it deepest; felt boots keep you unheard."`;

  // Gear: the three gating tools + two of the rest, spread over safe-ish regions.
  const gearKinds = ['crampons', 'rope', 'lantern', ...['blade', 'shield', 'boots', 'amulet', 'waterskin']
    .sort(() => rng() - 0.5).slice(0, 3)];
  if (questKind === 'curse' && !gearKinds.includes('amulet')) gearKinds.push('amulet');
  if (questKind === 'beast' && !gearKinds.includes('blade')) gearKinds.push('blade');
  const items = [];
  const gearRegions = [0, 1, 3, 6, 7, 4, 8, 2];
  gearKinds.forEach((kind, i) => {
    const p = freeTile(gearRegions[i % gearRegions.length], [start]);
    items.push({ kind: 'gear', gear: kind, x: p.x, y: p.y, glyph: GEAR[kind].glyph, name: GEAR[kind].name });
  });
  for (let i = 0; i < 7; i++) {
    const p = freeTile(Math.floor(rng() * 9), [start]);
    items.push({ kind: 'potion', x: p.x, y: p.y, glyph: '!', name: 'healing draught' });
  }
  for (let i = 0; i < 10; i++) {
    const p = freeTile(Math.floor(rng() * 9), [start]);
    items.push({ kind: 'gold', x: p.x, y: p.y, glyph: '$', name: 'caravan coin', amount: 5 + Math.floor(rng() * 20) });
  }
  items.push({ kind: 'clue', x: clue.x, y: clue.y, glyph: '?', name: 'carved clue' });

  const monsters = [];
  const density = [1, 2, 2, 2, 1, 3, 2, 2, 3];
  for (let r = 0; r < 9; r++) {
    for (let i = 0; i < density[r]; i++) {
      const base = MONSTERS[Math.min(MONSTERS.length - 1, Math.floor(rng() * (2 + r * 0.55)))];
      const p = freeTile(r, [start]);
      monsters.push({
        ...base, x: p.x, y: p.y, maxHp: base.hp, awake: false, region: r,
        moveCredit: 0,
      });
    }
  }
  if (questKind === 'beast') {
    monsters.push({
      glyph: 'B', name: 'the Beast', hp: 34, maxHp: 34, atk: 7, def: 2, xp: 120,
      speed: 1, x: target.x, y: target.y, awake: false, region: targetRegion, moveCredit: 0, boss: true,
    });
  }

  return {
    seed, tiles, centres, start, questKind, target, targetRegion,
    clue, clueText, items, monsters,
  };
}
