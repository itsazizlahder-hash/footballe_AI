"use strict";

// The geometry, colours and labels follow app/graphics.py.
const Graphics = (() => {
  const ink = "#09151a", white = "#eef4fa", gold = "#ffca55", mint = "#2de4a7";
  const arrows = { green: "#42ff9f", yellow: "#ffda50", red: "#ff544e" };
  const escaped = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const escape = value => String(value).replace(/[&<>"']/g, c => escaped[c]);
  const round = value => Math.round(value * 10) / 10;
  const pitchPoint = ([x, y]) => [20 + 6 * x, 20 + 6 * y];

  function colour(p, roster, enabled = true) {
    if (!enabled) return white;
    return p.role === 2 ? gold : p.role === 1 ? "#bba2ff" : roster.colors[p.team - 1] || white;
  }
  function contrast(fill) {
    const [r, g, b] = fill.slice(1).match(/../g).map(hex => parseInt(hex, 16));
    return .299 * r + .587 * g + .114 * b > 140 ? ink : "#fff";
  }
  function svg(width, height, body) {
    return `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg"
      font-family="Segoe UI,Arial,sans-serif" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
  }
  function text(x, y, value, size, fill = white) {
    return `<text x="${round(x)}" y="${round(y)}" font-size="${size}" font-weight="700" fill="${fill}"
      dominant-baseline="central" text-anchor="middle">${escape(value)}</text>`;
  }
  function circle([x, y], r, fill, stroke = ink, width = 2.8, dashed = false) {
    return `<circle cx="${round(x)}" cy="${round(y)}" r="${r}" fill="${fill}" stroke="${stroke}"
      stroke-width="${width}" ${dashed ? 'stroke-dasharray="5 5"' : ""}/>`;
  }
  function line(points, color, width, opacity = 1) {
    if (points.length < 2 || points.some(p => !p)) return "";
    const vertices = points.map(p => p.map(round).join(",")).join(" ");
    return `<polyline points="${vertices}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${opacity}"/>`;
  }
  function arrow(a, b, color, unit) {
    if (!a || !b) return "";
    const dx = b[0] - a[0], dy = b[1] - a[1], distance = Math.hypot(dx, dy);
    if (distance < 2) return "";
    const scale = Math.min(14 * unit / distance, .4);
    const tip = [-.62, .62].map(m => [b[0] - scale * (dx + m*dy), b[1] - scale * (dy - m*dx)]);
    const parts = [[ink, 7.4], [arrows[color], 4.3]].map(([c, w]) =>
      line([a, b], c, w * unit) + line([tip[0], b, tip[1]], c, w * unit));
    return `<g data-direction="${color}">${parts.join("")}</g>`;
  }
  function tag(cx, bottom, value, size, fill, cards = [], max = 1280) {
    const label = value.length > 22 ? value.slice(0, 21) + "…" : value;
    const w = size * (.61 * label.length + 1.05), h = size * 1.53;
    const x = Match.clamp(cx - w / 2, 2, max - w - 2);
    let y = Math.max(2, bottom - h);
    const original = y;
    for (let i = 0; i < 6 && y >= h + 5; i++) {
      if (!cards.some(([l, t, r, b]) => x < r + 2 && x + w > l - 2 && y < b + 2 && y + h > t - 2)) break;
      y -= h + 3;
    }
    cards.push([x, y, x + w, y + h]);
    const stem = y < original ? line([[cx, bottom], [x + w / 2, y + h]], fill, size * .12, .9) : "";
    return stem + `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}"
      rx="${round(size * .34)}" fill="${fill}" stroke="#08101550"/>` +
      text(x + w / 2, y + h / 2, label, size, contrast(fill));
  }

  function overlay(frame, view, paths, width) {
    const { layers, filter, roster, review } = view;
    const inv = Match.inverse(frame.h), cards = [];
    const size = round(Match.clamp(13700 / Math.max(1, width), 14.8, 24));
    let out = "";
    for (const path of paths) {
      const points = path.points.map(p => Match.project(inv, p));
      out += line(points, ink, 4.5, .5) + line(points, colour(path.p, roster, layers.colors), 2.5, .92);
    }
    for (const p of frame.players) {
      if (!Match.selected(p, filter)) continue;
      const [x, y, r, b] = p.box;
      const fill = colour(p, roster, layers.colors), cx = (x + r) / 2;
      out += `<g data-player="${p.id}" data-role="${p.role}" data-safe="${Number(p.safe)}">`;
      if (layers.boxes) {
        out += `<rect x="${round(x)}" y="${round(y)}" width="${round(r-x)}" height="${round(b-y)}"
          rx="2.6" fill="none" stroke="${fill}" stroke-width="2.1"/>`;
      }
      if (layers.colors) {
        out += `<ellipse cx="${round(cx)}" cy="${round(b)}" rx="${round(Math.max(6.6, (r-x)*.61))}"
          ry="3.7" fill="none" stroke="${fill}" stroke-width="${round(size * .16)}"/>`;
      }
      const label = Match.label(p, roster, layers);
      if (label) out += tag(cx, y - 4, label, size, fill, cards);
      out += "</g>";
    }
    const { ball, event } = frame;
    if (layers.ball && ball) {
      out += `<g data-ball="${ball.kind ? "mesure" : "projection"}">` +
        circle(ball.xy, 12, "none", ink, 5) + circle(ball.xy, 12, "none", mint, 3, !ball.kind) + "</g>";
    }
    if (layers.arrows && event) {
      // Map the launch ray to the current camera after a pan.
      const current = point => Match.project(inv, Match.project(event.h, point));
      out += arrow(current(event.start), current(event.end), event.color, 1.32);
    }
    if (review) {
      const selected = frame.players.find(p => p.id === filter.id);
      const x = review.x ?? selected?.world?.[0] ?? ball?.world?.[0];
      if (x != null) {
        const points = [0, 68].map(y => Match.project(inv, [x, y]));
        out += '<g data-review="line">' + line(points, ink, 6) + line(points, gold, 2.8) + "</g>";
      }
      out += tag(164, 48, "Aide · sans verdict", Math.max(17, size), gold);
    }
    return svg(1280, 720, out);
  }

  const field = '<rect width="670" height="448" rx="14" fill="#12372e"/>' +
    Array.from({ length: 6 }, (_, i) =>
      `<rect x="${20 + 105*i}" y="20" width="52.5" height="408" fill="#0a2e26" opacity=".63"/>`).join("") +
    `<g fill="none" stroke="#71a999" stroke-width="1.6">
      <rect x="20" y="20" width="630" height="408"/>
      <path d="M335 20V428M20 103H119V345H20M650 103H551V345H650M20 169H53V279H20M650 169H617V279H650
        M20 202H9V246H20M650 202H661V246H650M119 180Q163 224 119 268M551 180Q507 224 551 268"/>
      <circle cx="335" cy="224" r="54.9"/></g>` +
    [86, 335, 584].map(x => circle([x, 224], 3.6, "#80b4a4", "none")).join("");

  function heat(grid) {
    const peak = Math.max(...grid);
    return grid.map((count, i) => {
      if (!count) return "";
      const a = Math.sqrt(count / peak);
      return `<rect data-heat="${i}" x="${20 + i%12 * 52.5}" y="${20 + Math.floor(i/12) * 51}"
        width="52.5" height="51" fill="rgb(${Math.round(88 + 165*a)},${Math.round(206 - 102*a)},48)"
        opacity="${(a*.77).toFixed(2)}"/>`;
    }).join("");
  }

  function pitch(frame, view, paths, grid) {
    const { layers, filter, roster } = view;
    let body = field + (grid ? heat(grid) : "");
    for (const path of paths) {
      body += line(path.points.map(pitchPoint), colour(path.p, roster, layers.colors), 3, .78);
    }
    if (frame && layers.map) {
      for (const p of frame.players) {
        if (!p.world || !Match.selected(p, filter)) continue;
        const [x, y] = pitchPoint(p.world);
        body += circle([x, y], 10, colour(p, roster, layers.colors), p.role === 1 ? white : ink);
        if (filter.id) body += text(x, y - 26, "#" + p.id, 21);
      }
      if (layers.ball && frame.ball?.world) body += circle(pitchPoint(frame.ball.world), 7.5, "#ffff6e");
    }
    return svg(670, 448, body);
  }

  function study(event, index, showArrow, showChance, roster) {
    const frame = event.frames[index];
    let body = field;
    for (const [team, id, x, y, keeper] of frame.people) {
      const p = pitchPoint([x, y]), kit = roster.colors[team - 1];
      body += circle(p, 11.5, kit, keeper ? white : ink, keeper ? 3 : 1.5);
      body += text(...p, id, 11, contrast(kit));
    }
    let segment = [];
    for (const row of event.frames.slice(Math.max(0, index - 6), index + 1)) {
      if (row.ball) segment.push(pitchPoint(row.ball));
      else { body += line(segment, white, 2, .65); segment = []; }
    }
    body += line(segment, white, 2, .65);
    if (frame.ball) {
      const p = pitchPoint(frame.ball);
      if (index === 15 && event.end) {
        if (showArrow) body += arrow(p, pitchPoint(event.end), event.color, 1);
        const band = event.probability;
        if (showChance && band?.support) body += tag(p[0], p[1] - 26, `But · ${band.low}–${band.high} %`, 15, white, [], 670);
      }
      body += circle(p, 6, "#f8ff7e", ink, 2.5);
    }
    return svg(670, 448, body);
  }

  return { overlay, pitch, study, escape, arrows };
})();
