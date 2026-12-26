"use strict";

(() => {
  const { $, clock, fmt, facts, icon, setHTML, notify } = UI;
  const video = $("video"), overlay = $("overlay"), seekbar = $("seek");
  const clips = recordings.map(Match.decode);
  const rosters = clips.map(() => ({ names: ["Équipe A", "Équipe B"], colors: ["#68beff", "#ffa66a"], links: {} }));
  const view = {
    clips, layers: Match.defaults(), filter: { team: 0, id: 0 }, tab: "tactics",
    live: false, review: null, rate: 1, missing: false,
  };
  let segment, lastSample = -1, pendingTime = 0, previousLive, animation;
  const panels = Panels.install(view, { load, replay, edit, tab, simulate, finishLive });

  function setup() {
    UI.options($("library"), clips.map((c, i) => [i, c.title]), 0);
    $("library").onchange = e => load(+e.target.value);
    $("nav-studio").onclick = () => {
      panels.close();
      tab("tactics");
      window.scrollTo(0, 0);
    };
    $("layers").innerHTML = Object.entries(Match.layers).map(([key, [title, glyph]]) =>
      UI.button(title, "layer-" + key, glyph, "layer")).join("");
    for (const key of Object.keys(Match.layers)) {
      $("layer-" + key).onclick = () => {
        view.layers[key] = !view.layers[key];
        if (key === "probability" && view.layers[key]) {
          notify("Estimation indisponible sur les extraits. Consultez les intervalles dans Étude des tirs.");
        }
        styleLayers();
      };
    }
    $("reset").onclick = () => { view.layers = Match.defaults(); styleLayers(); };
    $("filter-team").onchange = e => {
      view.filter = { team: +e.target.value, id: 0 };
      refreshOptions();
      render();
    };
    $("filter-player").onchange = e => {
      const id = view.filter.id = +e.target.value;
      if (id && !view.frame.players.some(p => p.id === id)) {
        const first = view.clip.frames.find(f => f.players.some(p => Match.selected(p, view.filter)));
        if (first) { video.pause(); seek(first.t); }
      }
      render();
    };
    for (const key of ["team", "quality", "tactics"]) $("tab-" + key).onclick = () => tab(key);
    document.querySelector(".tabs").onkeydown = event => {
      const names = ["tactics", "team", "quality"];
      const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!move) return;
      event.preventDefault();
      event.stopPropagation();
      tab(names[(names.indexOf(view.tab) + move + 3) % 3]);
      $("tab-" + view.tab).focus();
    };
    $("track").onchange = () => edit(+$("track").value);
    $("save-teams").onclick = () => { saveTeams(); notify("Équipes enregistrées pour cet extrait."); };
    $("assign").onclick = () => assign(false);
    $("unlink").onclick = () => assign(true);
    $("play").onclick = toggle;
    $("back").onclick = () => seek(view.frame.t - 5);
    $("next").onclick = () => seek(view.frame.t + 5);
    $("simulate").onclick = () => view.live ? finishLive() : simulate();
    $("fullscreen").onclick = fullscreen;
    document.addEventListener("fullscreenchange", refreshFull);
    $("review").onclick = review;
    $("ruler").onclick = () => {
      video.pause();
      stageMessage("Cliquez sur le terrain pour placer la ligne.");
    };
    $("speed").onchange = e => {
      view.rate = video.playbackRate = +e.target.value;
      render();
    };
    seekbar.oninput = () => seek(+seekbar.value);
    document.addEventListener("keydown", shortcuts);
    video.addEventListener("click", point);
    video.addEventListener("play", () => { syncPlay(); if (!video.requestVideoFrameCallback) fallback(); });
    video.addEventListener("pause", syncPlay);
    video.addEventListener("ended", () => {
      if (view.live) finishLive(true);
      else if (view.review) endReview();
      else render(view.clip.duration);
    });
    video.addEventListener("loadedmetadata", () => {
      if (pendingTime) video.currentTime = pendingTime;
      video.playbackRate = view.live ? 1 : view.review ? .5 : view.rate;
    });
    video.addEventListener("seeked", () => render(video.currentTime));
    video.addEventListener("error", () => {
      if (!video.error) return;
      view.missing = true;
      if (view.live) finishLive(true);
      if (view.review) endReview();
      stageMessage("Vidéo indisponible. Le curseur permet de consulter les relevés.");
      syncPlay();
    });
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(videoFrame);
    new ResizeObserver(() => render()).observe(video);
    UI.identifyControls(document);
    load(0);
  }

  function load(index, at = 0) {
    if (view.live) finishLive(true);
    if (view.review) endReview();
    video.pause();
    const clip = clips[index];
    Object.assign(view, {
      clip, index, summary: Match.summarise(clip), roster: rosters[index],
      frame: Match.snapshot(clip, at), filter: { team: 0, id: 0 }, missing: false,
    });
    pendingTime = at;
    video.poster = "media/" + clip.id + ".jpg";
    video.src = "media/" + clip.id + ".mp4";
    video.load();
    video.playbackRate = view.rate;
    $("speed").value = String(view.rate);
    $("library").value = String(index);
    $("session-result").hidden = true;
    $("duration").textContent = "/ " + clock(clip.duration);
    seekbar.max = clip.duration;
    $("markers").innerHTML = clip.events.map(e =>
      `<span class="signal" style="left:${100 * e.t / clip.duration}%"></span>`).join("");
    $("shot-count").textContent = clip.events.length;
    $("signals").innerHTML = UI.signals(clip) || '<p class="note">Aucun signal de tir sur cet extrait.</p>';
    $("fps").textContent = fmt(view.summary.rate, 1, " Hz");
    $("ball-status").textContent = fmt(view.summary.coverage, 1, " %");
    $("home").value = view.roster.names[0];
    $("away").value = view.roster.names[1];
    $("kit1").value = view.roster.colors[0];
    $("kit2").value = view.roster.colors[1];
    $("track").value = "";
    $("name").value = $("number").value = "";
    $("identity").replaceChildren();
    stageMessage("");
    refreshOptions();
    tab("tactics");
    styleLayers();
    syncPlay();
  }

  function styleLayers() {
    for (const [key, active] of Object.entries(view.layers)) {
      $("layer-" + key).setAttribute("aria-pressed", active);
    }
    $("layer-count").textContent = Object.values(view.layers).filter(Boolean).length + " / 11";
    render();
  }

  function refreshOptions() {
    const { roster, filter } = view;
    const track = +$("track").value;
    UI.options($("filter-team"), UI.teamOptions(roster), filter.team);
    UI.options($("filter-player"), [[0, "Tous les joueurs"], ...UI.trackOptions(view, filter.team)], filter.id);
    UI.options($("track"), [[0, "Choisir un joueur"], ...UI.trackOptions(view)], track);
    $("legend").innerHTML = UI.legend(roster);
    roster.colors.forEach((value, i) => document.documentElement.style.setProperty("--kit" + (i+1), value));
  }

  function stageMessage(message) {
    $("pause-label").textContent = message;
    $("pause-label").hidden = !message;
  }

  function syncPlay() {
    $("play").innerHTML = icon(video.paused ? "play_arrow" : "pause");
    $("play").setAttribute("aria-label", video.paused ? "Lecture" : "Pause");
    $("play").disabled = view.missing;
    $("simulate").disabled = view.missing;
    $("review").disabled = view.missing || view.live;
    render();
  }

  function videoFrame(now, info) {
    video.requestVideoFrameCallback(videoFrame);
    if (!video.seeking && !video.paused && Math.abs(info.mediaTime - video.currentTime) < .25) tick(info.mediaTime);
  }

  function fallback() {
    cancelAnimationFrame(animation);
    if (video.paused) return;
    if (!video.seeking) tick(video.currentTime);
    animation = requestAnimationFrame(fallback);
  }

  function tick(time) {
    if (view.review && time >= view.review.until - .001) return endReview();
    render(time, false);
  }

  function render(time = view.frame?.t || 0, force = true) {
    if (!view.clip) return;
    const { clip, filter, layers } = view;
    const frame = view.frame = Match.snapshot(clip, time);
    if (!frame) return;
    $("now").textContent = clock(time);
    UI.slider(seekbar, time);
    seekbar.setAttribute("aria-valuetext", clock(time, true) + " sur " + clock(clip.duration, true));
    $("input-fps").textContent = fmt(video.paused ? 0 : 25 * video.playbackRate, 1, " ips");
    const paths = layers.trails ? Match.trails(clip, frame, filter) : [];
    overlay.innerHTML = Graphics.overlay(frame, view, paths, video.clientWidth);
    const changed = force || lastSample !== frame.index;
    lastSample = frame.index;
    if (changed) {
      $("people").textContent = frame.players.filter(p => p.role !== 2).length;
      $("ball-status").textContent = view.live ? ballStatus(frame.ball) : fmt(view.summary.coverage, 1, " %");
      $("latency").textContent = view.live ? fmt(clip.session.median, 0, " ms") : "—";
      $("dropped").textContent = view.live ? String(clip.session.dropped) : "—";
    }
    if (view.tab === "tactics") {
      const pitch = $("pitch");
      pitch.hidden = !layers.map && !layers.heat && !layers.trails;
      if (!pitch.hidden) {
        const first = Math.max(0, Match.locate(clip.frames, time - 10) + 1);
        const grid = layers.heat ? Match.density(clip.frames.slice(first, frame.index + 1), filter) : null;
        pitch.innerHTML = Graphics.pitch(frame, view, paths, grid);
      }
      if (changed) {
        setHTML($("shape"), UI.shape(frame.shape));
        $("calibration").textContent = "Panorama rectifié · calibration " + Math.round(frame.score * 100) + "/100";
        const p = frame.players.find(p => p.id === filter.id);
        const speed = p?.speed != null ? fmt(p.speed * 3.6, 1, " km/h") : "Vitesse indisponible";
        $("focus").textContent = (filter.id ? "#" + filter.id + " · " + (p ? speed : "Hors champ")
          : "Positions des joueurs de champ visibles") + (layers.heat ? " · densité sur 10 s" : "");
      }
      const detail = [];
      if (frame.event && layers.arrows) detail.push(Match.directions[frame.event.color]);
      if (layers.probability) detail.push("Probabilité indisponible pour cet extrait");
      $("chance").textContent = detail.join(" · ");
    }
    if (view.tab === "quality" && changed) quality();
    if (view.tab === "team" && changed) linkState();
    if (view.live) $("monitor").textContent = (frame.index + 1) + " / " + clip.frames.length + " relevés précalculés";
  }

  function ballStatus(ball) {
    return !ball ? "—" : ball.kind === 0 ? "Projeté" : "Observé";
  }

  function quality() {
    const { frame, summary } = view;
    const roles = frame.players.map(p => p.role);
    setHTML($("quality-facts"), facts([
      ["Détecteur d’origine", "Football11n"], ["Moteur d’origine", "OpenVINO GPU"],
      ["Relevés de l’extrait", summary.samples], ["Durée", fmt(view.clip.duration, 1, " s")],
      ["Joueurs et gardiens", roles.filter(r => r !== 2).length],
      ["Arbitres", roles.filter(r => r === 2).length], ["Gardiens proposés", roles.filter(r => r === 1).length],
      ["Ballon", frame.ball?.kind === 1 ? "Mouvement" : ballStatus(frame.ball)],
      ["Absence maximale", fmt(summary.longest, 1, " s")], ["Calibration", "Panorama rectifié"],
      ["Pistes continues", frame.players.filter(p => p.safe).length],
    ]));
  }

  function tab(name) {
    view.tab = name;
    for (const key of ["team", "tactics", "quality"]) {
      $(key).hidden = key !== name;
      $("tab-" + key).setAttribute("aria-selected", key === name);
      $("tab-" + key).tabIndex = key === name ? 0 : -1;
    }
    if (name === "team") refreshOptions();
    render();
  }

  function saveTeams() {
    view.roster.names = [$("home").value.trim() || "Équipe A", $("away").value.trim() || "Équipe B"];
    view.roster.colors = [$("kit1").value, $("kit2").value];
    [$("home").value, $("away").value] = view.roster.names;
    refreshOptions();
    render();
  }

  function linkState() {
    const id = +$("track").value;
    const p = view.frame.players.find(p => p.id === id);
    $("link-state").textContent = !id ? "Cliquez sur un joueur dans la vidéo ou choisissez sa piste."
      : !p ? "Piste hors champ à cet instant." : Match.roles[p.role] + " · segment " + p.segment
        + (p.safe ? " · continu" : " · identité masquée");
    $("unlink").disabled = !view.roster.links[id];
    $("assign").disabled = !p || p.role === 2 || !p.safe;
  }

  function edit(id) {
    video.pause();
    if (id && !view.frame.players.some(p => p.id === id && p.safe)) {
      const track = view.summary.tracks.find(t => t.id === id);
      if (track) seek(track.safeAt ?? track.first);
    }
    tab("team");
    $("track").value = String(id);
    const p = view.frame.players.find(p => p.id === id);
    segment = p?.segment;
    const link = view.roster.links[id];
    $("name").value = link?.name || "";
    $("number").value = link?.number || "";
    const data = view.summary.tracks.find(t => t.id === id);
    $("identity").innerHTML = data ? facts([["Présence", fmt(data.seconds, 1, " s")],
      ["Distance partielle", data.valid ? fmt(data.metres, 1, " m") : "—"], ["Zones occupées", data.zones.size + " / 12"]]) : "";
    linkState();
    if (window.matchMedia("(max-width: 940px)").matches) $("inspector").scrollIntoView({ block: "start" });
  }

  function assign(remove) {
    const id = +$("track").value;
    if (!id) return;
    if (remove) delete view.roster.links[id];
    else {
      const p = view.frame.players.find(p => p.id === id);
      if (!p?.safe || p.role === 2) return notify("Sélectionnez une piste continue de joueur.");
      if (p.segment !== segment) {
        segment = p.segment;
        return notify("Le segment a changé. Vérifiez le joueur avant de confirmer.");
      }
      const name = $("name").value.trim(), number = $("number").value.trim();
      if (!name && !number) return notify("Saisissez un nom ou un numéro.");
      view.roster.links[id] = { segment, name, number };
    }
    saveTeams();
    edit(id);
    notify(remove ? "Association supprimée." : "Association enregistrée dans cet onglet.");
  }

  function point(event) {
    const b = video.getBoundingClientRect();
    const x = (event.clientX - b.left) * 1280 / b.width, y = (event.clientY - b.top) * 720 / b.height;
    if (view.review && video.paused) {
      const position = Match.project(view.frame.h, [x, y]);
      if (!position || position[0] < 0 || position[0] > 105 || position[1] < 0 || position[1] > 68) {
        return stageMessage("Choisissez un point à l’intérieur du terrain.");
      }
      view.review.x = position[0];
      stageMessage("");
      return render();
    }
    const people = view.frame.players.filter(p => Match.selected(p, view.filter));
    const who = Match.hitTest(people, x, y);
    if (who && !view.review && !document.fullscreenElement && !$("player").classList.contains("expanded")) edit(who.id);
    else toggle();
  }

  function seek(t) {
    pendingTime = Match.clamp(t, 0, view.clip.duration);
    if (video.readyState >= 1 && !view.missing) video.currentTime = pendingTime;
    render(pendingTime);
  }

  async function play() {
    try {
      if (video.ended || video.currentTime >= view.clip.duration - .001) seek(0);
      await video.play();
    } catch (error) {
      if (error.name === "AbortError" || view.missing) return;
      if (view.live) finishLive();
      notify("Lecture indisponible. Appuyez sur Lecture pour réessayer.");
    }
  }

  function toggle() {
    if (video.paused) { if (!view.missing) { stageMessage(""); play(); } }
    else video.pause();
  }

  function replay(t) {
    if (view.review) endReview();
    seek(Math.max(0, t - 2.2));
    $("player").scrollIntoView({ block: "nearest" });
    play();
  }

  function review() {
    if (view.review) return endReview();
    const until = video.currentTime < .1 ? Math.min(view.clip.duration, 10) : video.currentTime;
    view.review = { until, x: null };
    $("review").textContent = "Retour";
    $("ruler").hidden = false;
    $("speed").disabled = true;
    $("speed").value = "0.5";
    video.playbackRate = .5;
    seek(Math.max(0, until - 10));
    play();
  }

  function endReview() {
    const until = view.review.until;
    view.review = null;
    video.pause();
    stageMessage("");
    $("review").textContent = "VAR 10 s";
    $("ruler").hidden = true;
    $("speed").disabled = false;
    $("speed").value = String(view.rate);
    video.playbackRate = view.rate;
    seek(until);
  }

  function simulate() {
    if (view.review) endReview();
    previousLive = { time: video.currentTime, rate: view.rate };
    view.live = true;
    $("library").disabled = $("speed").disabled = $("review").disabled = true;
    $("source-chip").hidden = false;
    $("session-result").hidden = false;
    $("session-result").innerHTML = '<span id="monitor"></span><span class="note push">Latence et images écartées de la session originale</span>';
    $("simulate").innerHTML = icon("stop_circle") + "<span>Terminer</span>";
    $("speed").value = "1";
    video.playbackRate = 1;
    seek(0);
    $("player").scrollIntoView({ block: "nearest" });
    play();
  }

  function finishLive(ended = false) {
    video.pause();
    view.live = false;
    $("library").disabled = $("speed").disabled = false;
    $("review").disabled = view.missing;
    $("source-chip").hidden = true;
    $("simulate").innerHTML = icon("sensors") + "<span>Simulation Live</span>";
    $("speed").value = String(previousLive.rate);
    video.playbackRate = previousLive.rate;
    const count = view.frame.index + 1;
    $("session-result").innerHTML = icon("check_circle_outline") +
      `<span>Simulation terminée · ${count} relevés parcourus</span>` +
      UI.button("Revoir l’extrait", "last-replay", "replay", "outline push");
    $("last-replay").onclick = () => { $("session-result").hidden = true; replay(0); };
    seek(ended ? 0 : previousLive.time);
  }

  function refreshFull() {
    const full = document.fullscreenElement || $("player").classList.contains("expanded");
    $("fullscreen").innerHTML = icon(full ? "fullscreen_exit" : "fullscreen");
    $("fullscreen").setAttribute("aria-label", full ? "Quitter le plein écran" : "Plein écran");
  }

  async function fullscreen() {
    const player = $("player");
    if (document.fullscreenElement) return document.exitFullscreen();
    if (!player.classList.contains("expanded") && player.requestFullscreen) {
      try { await player.requestFullscreen(); return; } catch { /* use the CSS fallback */ }
    }
    player.classList.toggle("expanded");
    refreshFull();
  }

  function shortcuts(event) {
    if ($("panel").open || event.altKey || event.ctrlKey || event.metaKey || event.target.matches("input,select,textarea")) return;
    if (event.key === "Escape" && $("player").classList.contains("expanded")) fullscreen();
    else if (event.code === "Space" && !event.target.matches("button,a")) {
      event.preventDefault();
      if (!event.repeat) toggle();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      seek(view.frame.t + (event.key === "ArrowLeft" ? -5 : 5));
    }
  }
  setup();
})();
