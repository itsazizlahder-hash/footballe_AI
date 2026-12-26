"use strict";

const Exports = (() => {
  const { esc, clock, fmt, facts } = UI;
  const credit = "SoccerTrack v2 · Atom Scott, Ikuma Uchida, Kento Kuroda, Yufi Kim, Keisuke Fujii (2025)";
  const license = "https://creativecommons.org/licenses/by/4.0/";
  const origin = "https://atomscott.github.io/SoccerTrack-v2/";
  const changes = "Match universitaire 128058, deuxième mi-temps. Extrait sans son, rectifié, recadré et réencodé par ONZE.";
  const attribution = `${credit} · <a href="${origin}">Source</a> · <a href="${license}">CC BY 4.0</a>. ${changes}`;

  function file(name, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function csv(clip, kind) {
    // All values are numeric or fixed role/source labels, never free-text user inputs.
    const ball = kind === "observations";
    const rows = [ball ? ["time_s","source","x_px","y_px","x_m","y_m"] :
      ["time_s","track_id","team","role","left_px","top_px","right_px","bottom_px",
        "x_m","y_m","speed_m_s","confidence","continuous","segment"]];
    if (ball) {
      for (const { t, ball } of clip.observations) {
        rows.push([t, ["projection","motion","detection"][ball.kind], ...ball.xy, ...(ball.world || ["",""])]);
      }
    } else {
      for (const f of clip.frames) {
        for (const p of f.players) {
          rows.push([f.t, p.id, p.team, Match.roles[p.role], ...p.box, ...(p.world || ["",""]),
            p.speed, p.confidence, Number(p.safe), p.segment]);
        }
      }
    }
    return rows.map(row => row.join(",")).join("\r\n") + "\r\n";
  }
  const rounded = value => Math.round(value * 1000) / 1000;
  function summary({ clip, summary: stats, roster }) {
    return {
      mode: "precomputed-demo", title: clip.title, duration_s: clip.duration,
      source: { credit, origin, license, changes, offset_s: clip.sourceTime },
      coordinates_px: [1280,720], pitch_m: [105,68], samples: stats.samples,
      ball_coverage_pct: rounded(stats.coverage), players_per_sample: rounded(stats.average),
      shots: clip.events.map(e => ({ time_s: e.t, direction: Match.directions[e.color], speed_m_s: e.speed })),
      original_session: clip.session,
      team_names: roster.names, colors: roster.colors, zones_player_seconds: stats.zones.map(team => team.map(rounded)),
      tracks: stats.tracks.map(t => ({
        id: t.id, role: Match.roles[t.role], seconds: rounded(t.seconds),
        distance_m: t.valid ? rounded(t.metres) : null, measured_s: rounded(t.valid),
        zones: t.zones.size, manual_label: roster.links[t.id] || null,
      })),
    };
  }
  function report(view) {
    const data = summary(view);
    const rows = data.tracks.map(t => {
      const link = t.manual_label;
      const name = link ? [link.number, link.name, "· segment " + link.segment].filter(Boolean).join(" ") : "—";
      return `<tr><td>#${t.id}</td><td>${t.role}</td><td>${esc(name)}</td><td>${fmt(t.seconds)}</td>
        <td>${fmt(t.distance_m)}</td><td>${fmt(t.measured_s)}</td><td>${t.zones}</td></tr>`;
    }).join("");
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
      <title>ONZE · Rapport · ${esc(data.title)}</title>
      <style>
        body{max-width:950px;margin:auto;padding:20px;font:15px/1.5 system-ui;color:#172734}
        h1{font-style:italic}h1,small,a{color:#067451}h2{font-size:20px}
        .line{display:flex;justify-content:space-between;gap:12px}
        .line,td,th{padding:7px;border-bottom:1px solid #d5dee3}th{background:#e5f7f1}
        table{width:100%;border-collapse:collapse;font-size:14px;text-align:left}
        .table{overflow:auto}td{overflow-wrap:anywhere}tr{break-inside:avoid}
        @media print{body{padding:0}table{font-size:11px}}
      </style></head><body><h1>ONZE · ${esc(data.title)}</h1>
      <small>Démo · Données précalculées · ${esc(data.team_names.join(" / "))}</small>
      <h2>Rapport du staff</h2>
      ${facts([["Durée", fmt(data.duration_s, 2, " s")], ["Relevés", data.samples],
        ["Joueurs et gardiens par relevé", fmt(data.players_per_sample)],
        ["Ballon observé", fmt(data.ball_coverage_pct, 1, " %")], ["Pistes distinctes", data.tracks.length],
        ["Signaux de tir", data.shots.length]])}
      <p>${data.shots.map(e => clock(e.time_s, true) + " · " + e.direction).join(" / ")}</p>
      <p>Les signaux de tir restent à vérifier. La couverture du ballon est insuffisante pour estimer la possession.</p>
      <h2>Pistes et déplacements</h2><p>Une piste ne garantit pas une identité. Les distances excluent les ruptures et les vitesses aberrantes. Les noms et les numéros sont saisis manuellement.</p>
      <div class="table"><table><thead><tr><th>Piste</th><th>Rôle</th><th>Association</th><th>Présence (s)</th>
      <th>Distance (m)</th><th>Mesure (s)</th><th>Zones</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p>${attribution}</p></body></html>`;
  }
  function download(view, type) {
    const name = "onze-demo-" + view.clip.id;
    if (type === "html") file(name + ".html", report(view), "text/html;charset=utf-8");
    else if (type === "json") file(name + ".json", JSON.stringify(summary(view), null, 2), "application/json");
    else file(name + "-" + type + ".csv", "\ufeff" + csv(view.clip, type), "text/csv;charset=utf-8");
  }
  return { download, report, summary, csv, attribution };
})();
