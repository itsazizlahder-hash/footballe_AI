"use strict";

// Load the separate Metrica validation set only when the inspector is opened.
const Study = (() => {
  const { $, clock, fmt, icon, button, facts, esc } = UI;
  let loading, timer;
  function stop() {
    clearTimeout(timer);
    timer = null;
  }
  function evidence() {
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "shots.js";
        script.onload = () => resolve(shotStudy);
        script.onerror = () => { loading = null; reject(new Error("Study unavailable")); };
        document.head.append(script);
      });
    }
    return loading;
  }
  const kind = { matched: "Tir détecté", missed: "Tir manqué par le suivi", false: "Fausse alerte" };
  function outcome(event) {
    if (event.kind === "false") return "Aucun tir annoté";
    for (const [key, label] of Object.entries({ GOAL: "But", SAVED: "Arrêt", BLOCKED: "Contré", WOODWORK: "Montant" })) {
      if (event.outcome?.includes(key)) return label;
    }
    return "Hors cadre";
  }

  async function open(view, body) {
    body.innerHTML = '<p class="note" id="loading-study" role="status">Ouverture des actions enregistrées…</p>';
    const pending = $("loading-study");
    let data;
    try {
      data = await evidence();
    } catch {
      pending.textContent = "Les actions n’ont pas pu être chargées. Fermez puis rouvrez cette fenêtre pour réessayer.";
      return;
    }
    if (!pending.isConnected || !$("panel").open) return;
    const { events, score } = data;
    body.innerHTML = `
      <b class="mint">Metrica Sports · Match 2 · Positions annotées à 5 Hz</b>
      <p class="note">Étude précalculée, indépendante de la vidéo du studio. ${score.matched} tirs retrouvés sur ${score.labelled},
        ${score.false_alarms} fausses alertes, ${score.correct_direction} directions correctes sur ${score.decisive} tranchées et ${score.uncertain} incertaines.</p>
      <select id="event-choice" aria-label="Action annotée"></select>
      <div class="study">
        <div class="stackcol">
          <div class="pitch" id="shot-pitch" role="img" aria-label="Reconstitution de l’action annotée"></div>
          <input type="range" min="0" max="25" value="15" step="1" id="shot-seek" aria-label="Instant de l’action">
          <div class="row wrap">
            ${button("Revoir ×0,5", "shot-replay", "replay", "primary")}
            ${button("Arrêt sur tir", "shot-freeze", "pause")}
            <b id="event-time" class="push"></b>
          </div>
        </div>
        <div class="stackcol">
          <h3 id="shot-verdict"></h3>
          <div id="evidence"></div>
          <label class="row"><input type="checkbox" id="show-arrow" checked> Flèche</label>
          <label class="row"><input type="checkbox" id="show-chance" checked> Probabilité de but</label>
          ${Object.entries(Match.directions).map(([key, title]) =>
            `<span class="row note"><i style="color:${Graphics.arrows[key]}">north_east</i>${title}</span>`).join("")}
        </div>
      </div>
      <div class="row">
        <img src="media/statsbomb.svg" alt="Hudl StatsBomb" width="32" height="32">
        <p class="note">Les intervalles proviennent de tirs comparables dans
        <a href="https://github.com/hudl/open-data" target="_blank" rel="noopener">StatsBomb Open Data</a>.
        Sans contexte suffisant, aucune estimation n’est affichée. Suivi et annotations de
        <a href="https://github.com/metrica-sports/sample-data" target="_blank" rel="noopener">Metrica Sports</a>.</p>
      </div>`;
    UI.identifyControls(body);
    const choices = events.map((e, i) => [i, clock(e.time) + " · " + kind[e.kind] + " · " + outcome(e)]);
    const first = events.findIndex(e => e.probability && e.kind === "matched" && e.color === "green");
    UI.options($("event-choice"), choices, Math.max(first, 0));
    let event, index;
    function draw() {
      const arrow = $("show-arrow").checked, chance = $("show-chance").checked;
      $("shot-pitch").innerHTML = Graphics.study(event, index, arrow, chance, view.roster);
      UI.slider($("shot-seek"), index);
      const t = event.frames[index].t;
      $("event-time").textContent = clock(event.time) + " · " + (t >= 0 ? "+" : "") + fmt(t, 1, " s");
      $("shot-verdict").textContent = kind[event.kind];
      const summary = [["Annotation", outcome(event)],
        ["Projection", arrow ? Match.directions[event.color] : "Masquée"],
        ["Direction", event.correct == null ? "—" : event.correct ? "Correcte" : "Erreur"]];
      if (chance) {
        const p = event.probability;
        summary.push(["Fréquence de but", p?.support ? `${p.low}–${p.high} %` : "Indisponible"]);
        if (p?.support) summary.push(["Tirs comparables", p.support]);
      }
      UI.setHTML($("evidence"), facts(summary));
    }
    function move(i) {
      stop();
      index = i;
      $("shot-replay").innerHTML = icon("replay") + "Revoir ×0,5";
      draw();
    }
    function choose() {
      event = events[+$("event-choice").value];
      $("shot-seek").max = event.frames.length - 1;
      move(15);
    }
    function step() {
      if (!$("shot-pitch")) return stop();
      if (++index >= event.frames.length) return move(15);
      draw();
      timer = setTimeout(step, index === 15 ? 1400 : 400);
    }
    $("shot-replay").onclick = () => {
      if (timer) return move(index);
      index = -1;
      $("shot-replay").innerHTML = icon("pause") + "Pause";
      step();
    };
    $("shot-seek").oninput = e => move(+e.target.value);
    $("shot-freeze").onclick = () => move(15);
    $("event-choice").onchange = choose;
    $("show-arrow").onchange = $("show-chance").onchange = draw;
    choose();
  }
  return { open, stop };
})();
