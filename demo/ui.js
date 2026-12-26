"use strict";

const UI = (() => {
  const $ = id => document.getElementById(id);
  const esc = Graphics.escape;
  const clock = (seconds, precise = false) => {
    const ticks = Math.max(0, Math.floor(seconds * 100 + .0001));
    const pair = n => String(n).padStart(2, "0");
    return pair(Math.floor(ticks / 6000)) + ":" + pair(Math.floor(ticks / 100) % 60)
      + (precise ? "," + pair(ticks % 100) : "");
  };
  const fmt = (v, digits = 1, unit = "") => Number.isFinite(v) ? v.toFixed(digits).replace(".", ",") + unit : "—";
  const icon = name => `<i aria-hidden="true">${name}</i>`;
  const button = (label, id, glyph, style = "outline") =>
    `<button id="${id}" class="${style}">${glyph ? icon(glyph) : ""}${esc(label)}</button>`;
  const panelButton = (label, key, glyph, style = "outline") =>
    `<button data-panel="${key}" class="${style}">${icon(glyph)}${esc(label)}</button>`;
  const legend = roster => roster.names.map(name =>
    `<div class="team-name"><span>${esc(name)}</span></div>`).join("");
  const heading = (title, glyph) => `<div class="row"><i class="mint" aria-hidden="true">${glyph}</i><h3>${esc(title)}</h3></div>`;
  const facts = pairs => pairs.map(([k,v]) =>
    `<div class="line"><span class="muted">${esc(k)}</span><b>${esc(v ?? "—")}</b></div>`).join("");
  const shape = values => {
    const metrics = ["À l’image", "Profondeur", "Largeur", "Compacité", "Surface", "Centre (x, y)"];
    const format = (row, i) => {
      if (!row || row[i] == null) return "—";
      if (i === 0) return fmt(row[i], 0);
      if (i === 4) return fmt(row[i], 0, " m²");
      if (i === 5) return fmt(row[5], 0) + " · " + fmt(row[6], 0);
      return fmt(row[i], 1, " m");
    };
    return metrics.map((name, i) => `<div class="statline"><span class="muted">${name}</span>
      <b>${format(values[0], i)}</b><b>${format(values[1], i)}</b></div>`).join("");
  };
  function options(element, items, value) {
    element.replaceChildren(...items.map(([v, text]) => new Option(text, v)));
    element.value = String(value);
  }
  function teamOptions(roster) {
    return [[0, "Deux équipes"], [1, roster.names[0]], [2, roster.names[1]]];
  }
  function trackOptions(view, team = 0) {
    const visible = new Set(view.frame.players.map(p => p.id));
    return view.summary.tracks
      .filter(track => !team || view.clip.frames.some(frame => frame.players.some(p => p.id === track.id && p.team === team)))
      .sort((a, b) => Number(visible.has(b.id)) - Number(visible.has(a.id)))
      .map(track => [track.id, `#${track.id} · ${view.roster.links[track.id]?.name || Match.roles[track.role]}${visible.has(track.id) ? "" : " · hors champ"}`]);
  }
  function slider(input, value) {
    input.value = value;
    input.style.setProperty("--pct", 100 * Number(input.value) / Number(input.max) + "%");
  }
  function signals(clip) {
    return clip.events.map(event =>
      `<button class="outline" data-signal="${event.t}" title="Revoir le signal · ${Match.directions[event.color]}">
        ${icon("replay")}${clock(event.t, true)}</button>`).join("");
  }
  function setHTML(el, html) {
    if (el.onzeHTML !== html) {
      el.innerHTML = html;
      el.onzeHTML = html;
    }
  }
  function identifyControls(el) {
    for (const node of el.querySelectorAll("i")) node.setAttribute("aria-hidden", "true");
    for (const node of el.querySelectorAll("[id]")) node.dataset.testid = node.id;
  }
  let timer;
  function notify(message) {
    const toast = $("toast");
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { toast.hidden = true; }, 3800);
  }
  return { $, esc, clock, fmt, icon, button, panelButton, legend, heading, facts, shape, options, teamOptions,
    trackOptions, slider, signals, setHTML, identifyControls, notify };
})();
