"use strict";

// Browser equivalents of app/playback.py, app/journal.py and app/tactics.py.
// Video coordinates are in the recording's 1280 × 720 reference frame.
const Match = (() => {
  const roles = ["Joueur", "Gardien", "Arbitre"];
  const directions = { green: "Vers le cadre", yellow: "Incertain", red: "Écart ou obstacle" };
  const layers = {
    names: ["Noms des joueurs", "person_outline"],
    numbers: ["Numéros de maillot", "tag"],
    ids: ["Identifiants", "badge"],
    boxes: ["Rectangles de détection", "crop_free"],
    ball: ["Ballon", "sports_soccer"],
    arrows: ["Trajectoire du tir", "north_east"],
    probability: ["Probabilité de but", "percent"],
    colors: ["Couleurs des équipes", "palette"],
    map: ["Minimap", "map"],
    heat: ["Heatmaps", "local_fire_department"],
    trails: ["Trajectoires des joueurs", "timeline"],
  };
  function defaults() {
    const off = ["boxes", "heat", "trails", "probability"];
    return Object.fromEntries(Object.keys(layers).map(k => [k, !off.includes(k)]));
  }

  function decode(raw) {
    function player([id, team, role, segment, safe, box, world, speed, confidence, provisional]) {
      return { id, team, role, segment, safe: !!safe, box, world, speed, confidence, provisional: !!provisional };
    }
    function ball(b) {
      return b && { kind: b[0], xy: b[1], world: b[2] };
    }
    const frames = raw.frames.map(f => ({ ...f, ball: ball(f.ball), players: f.players.map(player) }));
    const observations = raw.observations.map(([t, b]) => ({ t, ball: ball(b) }));
    return { ...raw, frames, observations };
  }

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const selected = (p, filter) => (!filter.team || p.team === filter.team) && (!filter.id || p.id === filter.id);
  const continuous = (a, b) => b && b.id === a.id && b.role === a.role && b.segment === a.segment;
  const blend = (a, b, weight) => a && b ? a.map((n, i) => n + (b[i] - n) * weight) : a;

  // Return the last observation at or before the media clock, even after a backwards seek.
  function locate(rows, t) {
    let lo = 0, hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (rows[mid].t <= t + .00001) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  }

  function snapshot(clip, time) {
    const t = clamp(time, 0, clip.duration);
    const index = locate(clip.frames, t);
    const frame = clip.frames[index], next = clip.frames[index + 1];
    if (!frame || t - frame.t > .6) return null;
    let players = frame.players;
    if (next && frame.epoch === next.epoch && next.t - frame.t <= .6 && t > frame.t) {
      const following = new Map(next.players.map(p => [p.id, p]));
      const weight = (t - frame.t) / (next.t - frame.t);
      players = players.map(p => {
        const n = following.get(p.id);
        if (!p.safe || !continuous(p, n) || !n.safe) return p;
        return { ...p, box: blend(p.box, n.box, weight), world: blend(p.world, n.world, weight) };
      });
    }
    const obs = clip.observations[locate(clip.observations, t)];
    const ball = obs && t - obs.t < .1 ? obs.ball : t - frame.t <= .21 ? frame.ball : null;
    const event = clip.events.find(e => t >= e.t && t - e.t < 1.15);
    return { ...frame, index, t, players, ball, event };
  }

  function hitTest(players, x, y) {
    let hit, distance = Infinity;
    for (const p of players) {
      const [l, top, r, b] = p.box;
      const pad = Math.max(5, (b - top) * .15);
      if (x < l - pad || x > r + pad || y < top - pad || y > b + pad) continue;
      const d = Math.hypot(x - (l + r) / 2, y - (top + b) / 2);
      if (d < distance) { hit = p; distance = d; }
    }
    return hit;
  }

  function label(p, roster, layers) {
    const link = roster.links[p.id];
    const linked = p.safe && link?.segment === p.segment;
    const role = p.role === 2 ? "A" : p.role === 1 ? (p.provisional ? "G?" : "G") : "";
    return [layers.ids && role, layers.numbers && linked && link.number,
      layers.names && linked && link.name, layers.ids && "#" + p.id].filter(Boolean).join(" ");
  }

  function project(h, [x, y]) {
    const z = h[6] * x + h[7] * y + h[8];
    if (Math.abs(z) < 1e-9) return null;
    return [(h[0] * x + h[1] * y + h[2]) / z, (h[3] * x + h[4] * y + h[5]) / z];
  }

  // The scale of the inverse homography cancels in project().
  function inverse([a, b, c, d, e, f, g, h, i]) {
    return [e*i-f*h, c*h-b*i, b*f-c*e, f*g-d*i, a*i-c*g, c*d-a*f, d*h-e*g, b*g-a*h, a*e-b*d];
  }

  function trails(clip, frame, filter) {
    const paths = [];
    let previous = new Map();
    for (let i = Math.max(0, locate(clip.frames, frame.t - 3) + 1); i <= frame.index; i++) {
      const row = clip.frames[i], current = new Map();
      if (row.epoch !== frame.epoch) continue;
      for (const p of row.players) {
        if (!p.safe || !p.world || !selected(p, filter)) continue;
        let seq = previous.get(p.id);
        if (!seq || !continuous(p, seq.p) || row.t - seq.t >= .6) {
          seq = { p, points: [] };
          paths.push(seq);
        }
        seq.points.push(p.world);
        seq.t = row.t;
        current.set(p.id, seq);
      }
      previous = current;
    }
    return paths.filter(s => s.points.length >= 2);
  }

  function cell([x, y], w, h) {
    return clamp(Math.floor(x * w / 105), 0, w - 1) + w * clamp(Math.floor(y * h / 68), 0, h - 1);
  }

  function density(frames, filter) {
    const grid = Array(96).fill(0);
    for (const f of frames) {
      for (const p of f.players) {
        if (p.world && !p.role && selected(p, filter)) grid[cell(p.world, 12, 8)]++;
      }
    }
    return grid;
  }

  function summarise(clip) {
    const tracks = new Map(), zones = [Array(12).fill(0), Array(12).fill(0)];
    let previous = new Map(), observed = 0, lost = 0, longest = 0, people = 0;
    clip.frames.forEach((frame, i) => {
      const dt = (clip.frames[i + 1]?.t ?? clip.duration) - frame.t;
      const measured = frame.ball && frame.ball.kind !== 0;
      if (measured) observed++;
      lost = measured ? 0 : lost + dt;
      longest = Math.max(longest, lost);
      const current = new Map();
      for (const p of frame.players) {
        if (p.role !== 2) people++;
        if (!tracks.has(p.id)) {
          tracks.set(p.id, { id: p.id, role: p.role, first: frame.t, safeAt: null, seconds: 0,
            metres: 0, valid: 0, zones: new Set(), team: p.team });
        }
        const track = tracks.get(p.id);
        track.seconds += dt;
        if (!track.team) track.team = p.team;
        if (p.safe && track.safeAt == null) track.safeAt = frame.t;
        if (p.world) {
          const zone = cell(p.world, 4, 3);
          track.zones.add(zone);
          if (!p.role && p.team) zones[p.team - 1][zone] += dt;
          const last = previous.get(p.id);
          if (last?.world && continuous(p, last) && frame.epoch === clip.frames[i - 1].epoch) {
            const gap = frame.t - clip.frames[i - 1].t;
            const metres = Math.hypot(p.world[0] - last.world[0], p.world[1] - last.world[1]);
            if (gap > 0 && gap < .6 && metres <= 12 * gap) {
              track.metres += metres;
              track.valid += gap;
            }
          }
        }
        current.set(p.id, p);
      }
      previous = current;
    });
    const n = clip.frames.length;
    return { tracks: [...tracks.values()].sort((a, b) => a.id - b.id), zones,
      samples: n, coverage: 100 * observed / n, longest, average: people / n, rate: n / clip.duration };
  }

  return { roles, directions, layers, defaults, decode, clamp, selected, locate, snapshot, hitTest, label,
    project, inverse, trails, density, summarise };
})();
