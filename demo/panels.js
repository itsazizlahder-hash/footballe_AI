"use strict";

const Panels = (() => {
  const { $, esc, icon, fmt, clock, button, panelButton, heading, facts, legend } = UI;
  const titles = {
    sources: "Importer et diffuser", squad: "Équipes et joueurs", tactics: "Tableau tactique",
    stats: "Statistiques détaillées", reports: "Rapports et exports", study: "Étude des tirs",
    model: "Modèle et performances", device: "Appareil de calcul", geometry: "Calibration du terrain",
    credits: "Crédits et données",
  };
  const still = (name, alt) => `<figure><img src="media/${name}.jpg" width="1440" height="720" alt="${esc(alt)}">
    <figcaption>Capture du studio local · ${esc(alt)}</figcaption></figure>`;

  function install(view, api) {
    const dialog = $("panel"), body = $("sheet-body");
    const pages = { sources, squad, tactics, stats, reports, model, geometry, credits, device,
      study: () => Study.open(view, body) };

    function close() {
      if (!dialog.open) return;
      Study.stop();
      dialog.close();
    }

    function open(key) {
      Study.stop();
      $("video").pause();
      $("sheet-title").textContent = titles[key];
      dialog.dataset.page = key;
      if (!dialog.open) dialog.showModal();
      pages[key]();
      UI.identifyControls(body);
      body.scrollTop = 0;
      $("close").focus({ preventScroll: true });
    }

    $("close").onclick = close;
    dialog.addEventListener("close", () => {
      if (!dialog.open) { Study.stop(); body.replaceChildren(); }
    });
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const b = dialog.getBoundingClientRect();
      if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom) close();
    });
    document.addEventListener("click", event => {
      const target = event.target.closest("button");
      if (!target) return;
      if (target.dataset.panel) open(target.dataset.panel);
      if (target.dataset.signal) { close(); api.replay(+target.dataset.signal); }
    });

    function sources() {
      const { live } = view;
      body.innerHTML = `
        <div class="split">
          <div class="subcard">
            ${heading("Nouvelle analyse", "upload_file")}
            <p class="note">La démo utilise trois extraits déjà analysés. L’import de fichiers et de liens est réservé au studio local.</p>
            ${button("Voir l’import original", "show-import", "image")}
          </div>
          <div class="subcard">
            ${heading("Quasi-direct", "sensors")}
            <p class="note">Rejouez « ${esc(view.clip.title)} » à vitesse réelle avec ses données précalculées, sans caméra ni transfert de fichier.</p>
            ${button(live ? "Terminer" : "Démarrer la simulation", "start-live", live ? "stop_circle" : "play_arrow", "primary")}
          </div>
        </div>
        <div class="row wrap">
          ${heading("Bibliothèque des analyses", "video_library")}
          ${panelButton("Appareil de calcul", "device", "memory", "subtle push")}
        </div>
        ${view.clips.map((clip, i) => `<div class="job row">
          <img src="media/${clip.id}.jpg" alt="">
          <div class="flex"><b>${esc(clip.title)}</b>
            <p class="note">${fmt(clip.duration, 1, " s")} · ${clip.frames.length} relevés · ${clip.events.length ? "1 signal de tir" : "aucun signal de tir"}</p>
          </div>
          <span class="status">${i === view.index ? "En cours" : "Précalculé"}</span>
          <button class="outline" id="job-${clip.id}" data-load="${i}">${icon("play_arrow")}Ouvrir</button>
        </div>`).join("")}
        <p class="note">SoccerTrack v2 · Match universitaire · 25 images par seconde · Sans son</p>`;
      $("start-live").onclick = () => { close(); if (live) api.finishLive(); else api.simulate(); };
      $("show-import").onclick = () => {
        $("sheet-title").textContent = "Sources du studio local";
        body.innerHTML = `
          <div class="row wrap">
            <select id="example" aria-label="Capture de l’application" class="flex">
              <option value="import">Importer une vidéo</option>
              <option value="live-sources">Choisir une source de direct</option>
              <option value="compute">Choisir un appareil de calcul</option>
            </select>
            ${panelButton("Bibliothèque", "sources", "video_library")}
          </div><div id="example-image"></div>`;
        const select = $("example");
        select.onchange = () => {
          $("example-image").innerHTML = still(select.value, select.selectedOptions[0].text);
        };
        select.onchange();
      };
      for (const btn of body.querySelectorAll("[data-load]")) btn.onclick = () => {
        close();
        api.load(+btn.dataset.load);
        window.scrollTo(0, 0);
      };
    }

    function squad() {
      body.innerHTML = `
        <div class="legend">${legend(view.roster)}</div>
        <div class="row wrap">
          <select id="scope" class="flex" aria-label="Filtrer les pistes">
            <option value="all">Toutes les pistes</option>
            <option value="named">Nommées</option>
            <option value="other">Non nommées</option>
          </select>
          ${button("Modifier les équipes", "edit-teams", "palette")}
          ${button("Pointer dans la vidéo", "point", "touch_app")}
        </div>
        <div class="table-wrap">
          <table><thead><tr><th>Piste</th><th>Joueur</th><th>Maillot</th><th>Présence (s)</th>
            <th>Distance (m)</th><th>Mesure (s)</th><th>Zones</th><th>Action</th></tr></thead>
            <tbody id="squad-rows"></tbody></table>
        </div>
        <p class="note">Sélectionnez une piste pour retrouver le joueur dans la vidéo. Les distances excluent les interruptions et les vitesses aberrantes. Une piste ne garantit pas une identité.</p>`;
      $("edit-teams").onclick = () => { close(); api.edit(0); $("home").focus(); };
      $("point").onclick = () => { close(); $("player").scrollIntoView({ block: "nearest" }); };
      function draw() {
        const scope = $("scope").value;
        const tracks = view.summary.tracks.filter(t => scope === "all" || !!view.roster.links[t.id] === (scope === "named"));
        $("squad-rows").innerHTML = tracks.map(t => {
          const link = view.roster.links[t.id];
          return `<tr><td>#${t.id}</td><td>${esc(link?.name || Match.roles[t.role])}</td>
            <td>${esc(link?.number || "—")}</td><td>${fmt(t.seconds)}</td>
            <td>${t.valid ? fmt(t.metres) : "—"}</td><td>${fmt(t.valid)}</td><td>${t.zones.size}</td>
            <td><button class="outline" data-track="${t.id}" aria-label="Ouvrir la piste ${t.id}">${icon("person_outline")}Voir</button></td></tr>`;
        }).join("") || '<tr><td colspan="8">Aucune piste pour ce filtre.</td></tr>';
        for (const b of body.querySelectorAll("[data-track]")) {
          b.onclick = () => { close(); api.edit(+b.dataset.track); };
        }
      }
      $("scope").onchange = draw;
      draw();
    }

    function signalSection() {
      return !view.clip.events.length ? "" : `<div class="row wrap">
        ${heading("Revoir un tir détecté", "north_east")}${UI.signals(view.clip)}
        <span class="note">Signal à confirmer</span></div>`;
    }

    function tactics() {
      body.innerHTML = `
        <div class="row wrap">
          <select id="map-mode" class="flex" aria-label="Affichage du terrain">
            <option value="current">Positions instantanées</option><option value="heat">Densité cumulée</option>
          </select>
          <select id="map-team" class="flex" aria-label="Équipe du tableau tactique"></select>
          ${panelButton("Étude des tirs", "study", "gps_fixed")}
        </div>
        <div class="study">
          <div class="stackcol"><div id="tactical-pitch" class="pitch" role="img" aria-label="Données tactiques"></div>
            <p class="note" id="tactical-note"></p>
          </div>
          <div class="stackcol">
            <div class="legend">${legend(view.roster)}</div>
            <div><h3>Structure collective</h3>${UI.shape(view.frame.shape)}</div>
            <h3>Occupation des zones</h3><div id="zones" class="zones"></div>
          </div>
        </div>${signalSection()}`;
      UI.options($("map-team"), UI.teamOptions(view.roster), view.filter.team);
      $("map-mode").value = view.live ? "current" : "heat";
      function draw() {
        const heat = $("map-mode").value === "heat", team = +$("map-team").value;
        const filter = { team }, { clip, frame } = view;
        const subview = { ...view, filter, layers: { ...view.layers, map: !heat } };
        const paths = !heat && view.layers.trails ? Match.trails(clip, frame, filter) : [];
        const frames = view.live ? clip.frames.slice(0, frame.index + 1) : clip.frames;
        const grid = heat ? Match.density(frames, filter) : null;
        $("tactical-pitch").innerHTML = Graphics.pitch(frame, subview, paths, grid);
        $("tactical-note").textContent = heat ? "Densité des positions calibrées · " +
          (view.live ? "depuis le début de la simulation" : "extrait complet") : "Positions à " + clock(frame.t, true);
        $("zones").innerHTML = Array.from({ length: 12 }, (_, i) =>
          '<div class="zone">' + view.summary.zones.map((values, j) => team && team !== j + 1
            ? "" : `<span style="color:var(--kit${j + 1})">${fmt(values[i], 0, " s")}</span>`).join("") + "</div>").join("");
      }
      $("map-mode").onchange = $("map-team").onchange = draw;
      draw();
    }

    function geometry() {
      body.innerHTML = `
        <p>La caméra suit le jeu. ONZE a enregistré une projection pour chaque relevé de cet extrait. Cliquez sur le terrain pour lire la position correspondante.</p>
        <div class="study">
          <div id="geo-pitch" class="pitch" role="img" aria-label="Repères du terrain"></div>
          <div class="stackcol">
            ${heading("Panorama rectifié", "center_focus_weak")}
            <div>${facts([["Échelle", "105 × 68 m"], ["Instant", clock(view.frame.t, true)],
              ["Calibration", Math.round(view.frame.score * 100) + "/100"]])}</div>
            <div id="geo-value" class="cal"></div>
            <label>Position horizontale (m)<input id="geo-x" type="range" min="0" max="105" step="0.5"></label>
            <label>Position verticale (m)<input id="geo-y" type="range" min="0" max="68" step="0.5"></label>
          </div>
        </div>
        <p class="note">La calibration manuelle de la caméra fixe reste disponible dans le studio local. Ce repère ne modifie pas les données précalculées.</p>`;
      const pitch = $("geo-pitch"), x = $("geo-x"), y = $("geo-y");
      const base = Graphics.pitch(view.frame, { ...view, layers: { ...view.layers, map: true } }, [], null);
      const inv = Match.inverse(view.frame.h);
      function draw(left, top) {
        UI.slider(x, left);
        UI.slider(y, top);
        const point = [+x.value, +y.value];
        const [u, v] = Match.project(inv, point);
        const caption = u < 0 || u > 1280 || v < 0 || v > 720 ? "Hors champ" :
          `Vidéo · ${fmt(u * .75, 0)} × ${fmt(v * .75, 0)} px`;
        $("geo-value").textContent = `${fmt(point[0])} × ${fmt(point[1])} m · ${caption}`;
        pitch.innerHTML = base.replace("</svg>", `<circle cx="${20 + 6*point[0]}" cy="${20 + 6*point[1]}"
          r="13" fill="none" stroke="#fff" stroke-width="3"/></svg>`);
      }
      pitch.style.cursor = "crosshair";
      pitch.onclick = e => {
        const rect = pitch.getBoundingClientRect();
        draw(((e.clientX - rect.x) * 670 / rect.width - 20) / 6, ((e.clientY - rect.y) * 448 / rect.height - 20) / 6);
      };
      x.oninput = y.oninput = () => draw(+x.value, +y.value);
      draw(...(view.frame.ball?.world || [52.5, 34]));
    }

    function performance() {
      const session = view.clip.session;
      return `${heading("Mesures de la session originale", "speed")}
        <div class="split">
          <div>${facts([["Analyses", session.analysed], ["Cadence moyenne", fmt(session.mean_fps, 2, " ips")],
            ["Suivis intermédiaires", session.tracked], ["Écartées avant analyse", session.dropped]])}</div>
          <div>${facts([["Rendus horodatés", session.painted], ["Latence médiane", fmt(session.median, 0, " ms")],
            ["Latence p95", fmt(session.p95, 0, " ms")], ["Temps écoulé", fmt(session.elapsed_s, 1, " s")]])}</div>
        </div>
        <p class="note">Mesures de la session d’origine complète. Elles dépendent du matériel utilisé lors de l’enregistrement.</p>`;
    }

    function stats() {
      const { clip, summary } = view;
      body.innerHTML = `
        <p class="mint">Démo · ${esc(clip.title)} · Résultats précalculés</p>
        <div class="split">
          <div class="subcard">${heading("Couverture vidéo", "videocam")}
            <div>${facts([["Durée", fmt(clip.duration, 1, " s")], ["Images à 25 ips", Math.round(clip.duration * 25)],
              ["Relevés calibrés", summary.samples], ["Pistes distinctes", summary.tracks.length],
              ["Joueurs et gardiens par relevé", fmt(summary.average)]])}</div>
          </div>
          <div class="subcard">${heading("Fiabilité du suivi", "analytics")}
            <div>${facts([["Ballon observé", fmt(summary.coverage, 1, " %")],
              ["Absence maximale", fmt(summary.longest, 1, " s")], ["Relevés par seconde", fmt(summary.rate, 2)],
              ["Signaux de tir", clip.events.length]])}</div>
          </div>
        </div>
        <p class="note">Le taux de présence du ballon exclut les projections. La couverture des observations fiables est insuffisante pour estimer la possession.</p>
        ${signalSection()}${performance()}
        ${panelButton("Rapports et exports", "reports", "file_download")}`;
    }

    function reports() {
      const { clip } = view;
      const local = location.protocol === "file:";
      const outputs = [
        ["html", "Rapport du staff · HTML"], ["json", "Synthèse tactique · JSON"],
        ["tracks", "Pistes et positions · CSV"], ["observations", "Observations du ballon · CSV"],
      ];
      body.innerHTML = `
        <p class="mint">${esc(clip.title)} · Données précalculées · ${fmt(clip.duration, 1, " s")}</p>
        ${heading("Fichiers de l’analyse", "file_download")}
        <div class="downloads">
          ${outputs.map(([type, title]) =>
            `<button class="download" data-file="${type}">${icon("file_download")}${title}</button>`).join("")}
          <a class="download" id="video-file" href="media/${clip.id}.mp4"
            ${local ? 'target="_blank" rel="noopener"' : 'download="onze-' + clip.id + '.mp4"'}>
            ${icon("movie")}${local ? "Ouvrir l’extrait" : "Extrait sans calques"} · MP4</a>
        </div>
        <p class="note">Les fichiers HTML et JSON incluent les associations de joueurs saisies dans cet onglet. Les CSV utilisent les coordonnées de l’analyse en 1280 × 720 et les positions en mètres.</p>
        <p class="note">Le studio local permet aussi de générer un film personnalisé avec ses calques. La démo fournit uniquement la vidéo source de l’extrait.</p>
        <p class="note">${Exports.attribution}</p>
        ${panelButton("Statistiques détaillées", "stats", "bar_chart")}`;
      for (const btn of body.querySelectorAll("[data-file]")) {
        btn.onclick = () => Exports.download(view, btn.dataset.file);
      }
    }

    function model() {
      body.innerHTML = `
        <p class="mint">Démo · Modèle utilisé lors de l’enregistrement</p>
        <div class="split">
          <div class="subcard">${heading("Football11n", "memory")}
            <div>${facts([["Époques", 65], ["Entrée du test", "512 px"], ["Moteur de la session", "OpenVINO GPU"]])}</div>
          </div>
          <div class="subcard">${heading("Images de test", "analytics")}
            <div>${facts([["Joueurs retrouvés par plan", "18,09"], ["Rappel du ballon", "0 sur 29"],
              ["Temps médian", "138 ms"], ["Temps p95", "201 ms"]])}</div>
          </div>
        </div>
        <p class="note">Ce test du détecteur à 512 px est distinct de la vidéo. Sur les extraits, le suivi du mouvement apporte aussi des observations du ballon. Les identifiants, les équipes et les signaux peuvent comporter des erreurs.</p>
        ${performance()}${panelButton("Appareil de calcul du studio", "device", "developer_board")}`;
    }

    function device() {
      body.innerHTML = `
        <p class="mint">Lecture dans le navigateur · Aucun calcul d’inférence</p>
        <p>La version locale propose plusieurs appareils de calcul pour analyser une nouvelle vidéo. Le choix du moteur est désactivé dans la démo.</p>
        ${still("compute", "Réglages de calcul de l’application complète")}
        ${panelButton("Modèle et performances", "model", "memory")}`;
    }

    function credits() {
      body.innerHTML = `
        ${heading("ONZE · Abdelaziz Lahder", "sports_soccer")}
        <p>La démo rejoue des résultats précalculés. La simulation reproduit une séance enregistrée. Les associations de joueurs sont temporaires et aucune vidéo personnelle n’est envoyée.</p>
        <p>${Exports.attribution}</p>
        <p>Les extraits du studio proviennent du même match. Les groupes et identifiants des pistes peuvent varier d’un extrait à l’autre.</p>
        <div class="row"><img alt="Hudl StatsBomb" src="media/statsbomb.svg" width="32" height="32">
          <p>Étude des tirs sur les données du match 2 de <a href="https://github.com/metrica-sports/sample-data">Metrica Sports</a>.
          Fréquences de conversion issues de <a href="https://github.com/hudl/open-data">StatsBomb Open Data</a>.</p>
        </div>
        <p>Captures et interface du <a href="https://github.com/itsazizlahder-hash/footballe_AI" target="_blank" rel="noopener">studio ONZE</a>.</p>
        <p class="note">Material Icons, copyright 2018 Google, Inc. Police réduite aux icônes de la démo.
          <a href="media/Material-Icons-LICENSE.txt" target="_blank" rel="noopener">Licence Apache 2.0</a>.</p>`;
    }
    return { close };
  }
  return { install };
})();
