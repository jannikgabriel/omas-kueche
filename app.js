(function () {
  const CFG = window.APP_CONFIG || {};
  const SUPABASE_URL = (CFG.supabaseUrl || "").trim().replace(/\/+$/, "");
  const SUPABASE_KEY = (CFG.supabaseAnonKey || "").trim();
  const hasSupabase = Boolean(SUPABASE_URL && SUPABASE_KEY);

  // ---------------- STANDARD-DATEN (Startbeispiele) ----------------
  const DEFAULT_RECIPES = [
    {
      id: "rec-1",
      title: "Omas Apfelkuchen vom Blech",
      category: "Kuchen & Gebäck",
      servings: 4,
      ingredients: [
        "250 g weiche Butter",
        "200 g Zucker",
        "4 Eier",
        "350 g Weizenmehl",
        "1 Päckchen Backpulver",
        "100 ml Milch",
        "1000 g säuerliche Äpfel"
      ],
      steps: [
        "Backofen auf 180 °C Ober-/Unterhitze (oder 160 °C Umluft) vorheizen.",
        "Butter und Zucker schaumig rühren, dann die Eier einzeln unterrühren.",
        "Mehl und Backpulver mischen und abwechselnd mit der Milch unter den Teig rühren.",
        "Äpfel schälen, entkernen und in Spalten schneiden.",
        "Teig auf ein gefettetes Blech streichen, Äpfel darauf verteilen und ca. 40 Minuten backen."
      ]
    },
    {
      id: "rec-2",
      title: "Norddeutsche Kartoffelsuppe",
      category: "Suppen",
      servings: 4,
      ingredients: [
        "1000 g mehlige Kartoffeln",
        "1 Bund Suppengrün",
        "1 Zwiebel",
        "1 EL Butter",
        "1200 ml Gemüsebrühe",
        "100 ml Sahne",
        "4 Wiener Würstchen"
      ],
      steps: [
        "Kartoffeln, Suppengrün und Zwiebel schälen und in kleine Würfel schneiden.",
        "Alles in einem großen Topf mit Butter kurz andünsten.",
        "Mit Gemüsebrühe ablöschen und etwa 25 Minuten weich kochen.",
        "Suppe nach Wunsch stampfen oder pürieren und die Sahne unterrühren.",
        "Würstchen in Scheiben schneiden, in der Suppe heiß werden lassen und mit Salz, Pfeffer und Majoran abschmecken."
      ]
    },
    {
      id: "rec-3",
      title: "Frikadellen mit Kartoffelpüree",
      category: "Herzhaft",
      servings: 4,
      ingredients: [
        "500 g gemischtes Hackfleisch",
        "1 altbackenes Brötchen",
        "1 Zwiebel",
        "1 Ei",
        "1 EL Senf",
        "800 g Kartoffeln",
        "150 ml warme Milch",
        "2 EL Butter"
      ],
      steps: [
        "Brötchen in lauwarmem Wasser einweichen und gut ausdrücken.",
        "Hackfleisch, ausgedrücktes Brötchen, gewürfelte Zwiebel, Ei, Senf, Salz und Pfeffer gut verkneten.",
        "Frikadellen formen und in der Pfanne von beiden Seiten goldbraun braten.",
        "Geschälte Kartoffeln 20 Minuten kochen, abgießen und mit warmer Milch, Butter und Muskat zerstampfen."
      ]
    }
  ];

  const DEFAULT_SHOPPING = [
    { id: "shop-1", name: "🥛 Milch", done: false },
    { id: "shop-2", name: "🍞 Frisches Brot", done: false },
    { id: "shop-3", name: "🥚 Eier", done: false }
  ];

  const DEFAULT_NOTES = [
    { id: "note-1", text: "👋 Tipp: Im Reiter 'Familie' können Termine und Medikamente eingetragen werden.", type: "info" }
  ];

  const QUICK_STAPLES = [
    "🥛 Milch", "🍞 Brot", "🧈 Butter", "🥚 Eier",
    "☕ Kaffee", "🧀 Käse", "🍎 Äpfel", "🥔 Kartoffeln",
    "🍌 Bananen", "🧻 Küchenrolle", "🍰 Sahne", "🧂 Zucker"
  ];

  // ---------------- ZUSTAND ----------------
  let state = {
    recipes: [],
    shopping: [],
    notes: [],
    meds: [],
    medSnooze: {},
    activeMedPopupId: null,
    wasteEvents: [],
    tvData: null,
    tvMode: "now",
    timers: [],
    alarmRinging: false,
    alarmLabel: "",
    activeRecipe: null,
    activePortions: 4,
    activeCategory: "Alle"
  };

  // ---------------- LOKALER SPEICHER & SUPABASE ----------------
  function loadLocal(key, fallback) {
    try {
      const raw = localStorage.getItem("omas_kueche_" + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveLocal(key, value) {
    try {
      localStorage.setItem("omas_kueche_" + key, JSON.stringify(value));
    } catch {}
  }

  async function sbFetch(path, options = {}) {
    if (!hasSupabase) return null;
    const headers = {
      apikey: SUPABASE_KEY,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(options.headers || {})
    };
    if (SUPABASE_KEY.startsWith("eyJ")) {
      headers.Authorization = `Bearer ${SUPABASE_KEY}`;
    }

    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      ...options,
      headers
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status} ${errText}`.trim());
    }
    if (res.status === 204) return null;
    return res.json();
  }

  async function syncFromCloud() {
    if (!hasSupabase) {
      document.getElementById("syncStatusText").textContent =
        "ℹ️ Läuft aktuell lokal im Browser (Supabase-URL oder Key in config.js fehlt noch).";
      return;
    }
    try {
      const [shopping, recipes, notes, waste] = await Promise.all([
        sbFetch("shopping_items?select=*&order=created_at.desc"),
        sbFetch("recipes?select=*&order=created_at.desc"),
        sbFetch("family_notes?select=*&order=created_at.desc"),
        sbFetch("waste_events?select=*&order=event_date.asc")
      ]);

      if (shopping) {
        state.shopping = shopping;
        saveLocal("shopping", shopping);
      }
      if (recipes && recipes.length > 0) {
        state.recipes = recipes;
        saveLocal("recipes", recipes);
      }
      if (notes) {
        state.notes = notes;
        saveLocal("notes", notes);
      }
      if (waste) {
        state.wasteEvents = waste;
        saveLocal("waste", waste);
      }

      // Medikamente separat laden, damit die App auch läuft falls SQL noch aussteht
      try {
        const meds = await sbFetch("med_reminders?select=*&order=remind_time.asc");
        if (meds) {
          state.meds = meds;
          saveLocal("meds", meds);
        }
      } catch {}

      document.getElementById("syncStatusText").textContent =
        "✅ Verbunden mit Supabase – Änderungen synchronisieren sich automatisch in der Familie.";
      renderAll();
    } catch (err) {
      console.error(err);
      document.getElementById("syncStatusText").textContent =
        `⚠️ Sync-Fehler: ${err.message || "Verbindung fehlgeschlagen"}`;
    }
  }

  // ---------------- UHRZEIT & DATUM ----------------
  function updateClock() {
    const now = new Date();
    document.getElementById("clockTime").textContent = now.toLocaleTimeString("de-DE", {
      hour: "2-digit",
      minute: "2-digit"
    });
    document.getElementById("clockDate").textContent = now.toLocaleDateString("de-DE", {
      weekday: "long",
      day: "numeric",
      month: "long"
    });
  }

  // ---------------- WETTER (Open-Meteo für Seppensen) ----------------
  function weatherInfoFromCode(code) {
    if (code === 0) return { icon: "☀️", text: "Sonnig" };
    if (code <= 3) return { icon: "⛅", text: "Leicht bewölkt" };
    if (code <= 48) return { icon: "🌫️", text: "Neblig" };
    if (code <= 67) return { icon: "🌧️", text: "Regen" };
    if (code <= 77) return { icon: "❄️", text: "Schnee" };
    if (code <= 82) return { icon: "🌦️", text: "Schauer" };
    return { icon: "⛈️", text: "Gewitter" };
  }

  function weatherTip(temp, rainProb, wind, code) {
    if (code >= 51 || rainProb >= 55) return "☂️ Schirm mitnehmen";
    if (temp <= 2) return "🧣 Sehr kalt – warm einpacken";
    if (temp <= 11) return "🧥 Jacke anziehen";
    if (wind >= 30) return "💨 Ziemlich windig heute";
    if (temp >= 24) return "☀️ Luftig & viel trinken";
    if (temp >= 17 && code <= 2) return "🌸 Schönes Spazierwetter";
    return "👌 Angenehmes Wetter";
  }

  async function loadWeather() {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${CFG.latitude}&longitude=${CFG.longitude}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max&timezone=Europe%2FBerlin&forecast_days=3`;
      const res = await fetch(url);
      const data = await res.json();

      const currTemp = Math.round(data.current.temperature_2m);
      const feelsLike = Math.round(data.current.apparent_temperature);
      const wind = Math.round(data.current.wind_speed_10m);
      const rainProb = data.daily.precipitation_probability_max ? data.daily.precipitation_probability_max[0] : 0;
      const currInfo = weatherInfoFromCode(data.current.weather_code);
      const tip = weatherTip(currTemp, rainProb, wind, data.current.weather_code);

      document.getElementById("weatherIcon").textContent = currInfo.icon;
      document.getElementById("weatherTemp").textContent = `${currTemp} °C`;
      document.getElementById("weatherDesc").textContent = `${currInfo.text} · ${CFG.locationName}`;

      const headerBox = document.getElementById("weatherHeaderBox");
      let extraEl = document.getElementById("weatherExtra");
      if (!extraEl) {
        extraEl = document.createElement("div");
        extraEl.id = "weatherExtra";
        extraEl.className = "weather-extra";
        headerBox.appendChild(extraEl);
      }
      extraEl.innerHTML = `
        <div class="weather-tip">${tip}</div>
        <div class="weather-meta">
          <span>🌡️ Gefühlt ${feelsLike}°</span>
          <span>💨 ${wind} km/h</span>
          <span>💧 Regen ${rainProb}%</span>
        </div>
      `;

      const forecastEl = document.getElementById("weatherForecast");
      forecastEl.innerHTML = "";
      data.daily.time.forEach((dateStr, idx) => {
        const d = new Date(dateStr + "T12:00:00");
        const dayName = idx === 0 ? "Heute" : idx === 1 ? "Morgen" : d.toLocaleDateString("de-DE", { weekday: "long" });
        const info = weatherInfoFromCode(data.daily.weather_code[idx]);
        const maxT = Math.round(data.daily.temperature_2m_max[idx]);
        const minT = Math.round(data.daily.temperature_2m_min[idx]);
        const div = document.createElement("div");
        div.className = "forecast-day";
        div.innerHTML = `
          <div style="font-weight:800; font-size:17px">${dayName}</div>
          <div style="font-size:38px; margin:4px 0">${info.icon}</div>
          <div style="font-weight:800; font-size:19px">${maxT}° / ${minT}°</div>
          <div style="font-size:15px; color:#5c6660">${info.text}</div>
        `;
        forecastEl.appendChild(div);
      });
    } catch {
      document.getElementById("weatherDesc").textContent = "Wetter offline";
    }
  }

  // ---------------- KÜCHENRADIO (NDR 90,3) ----------------
  const radioAudio = document.getElementById("radioAudio");
  const radioBtn = document.getElementById("radioToggleBtn");
  const radioLabel = document.getElementById("radioLabel");
  let isRadioPlaying = false;

  radioBtn.addEventListener("click", async () => {
    unlockAudio();
    if (!isRadioPlaying) {
      radioAudio.src = CFG.radioStreamUrl;
      radioLabel.textContent = "Verbinde…";
      try {
        await radioAudio.play();
        isRadioPlaying = true;
        radioBtn.classList.add("playing");
        radioLabel.textContent = `${CFG.radioName} läuft (Aus)`;
      } catch {
        radioLabel.textContent = `${CFG.radioName} an`;
        alert("Radio konnte gerade nicht gestartet werden (Internet prüfen).");
      }
    } else {
      radioAudio.pause();
      radioAudio.removeAttribute("src");
      isRadioPlaying = false;
      radioBtn.classList.remove("playing");
      radioLabel.textContent = `${CFG.radioName} an`;
    }
  });

  // ---------------- AUDIO & MULTI-TIMER ----------------
  let audioCtx = null;
  let alarmInterval = null;

  function unlockAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch {}
  }

  function playBeepPair() {
    try {
      unlockAudio();
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      [880, 1046.5].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.35, now + i * 0.22);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.22 + 0.2);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + i * 0.22);
        osc.stop(now + i * 0.22 + 0.21);
      });
    } catch {}
  }

  function playMedChime() {
    try {
      unlockAudio();
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.28, now + i * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.18 + 0.35);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + i * 0.18);
        osc.stop(now + i * 0.18 + 0.36);
      });
    } catch {}
  }

  function startTimer(minutes, label) {
    unlockAudio();
    const mins = Number(minutes);
    if (!mins || mins <= 0) return;
    state.timers.push({
      id: "t-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      label: label ? label.trim() : `${mins} Min Wecker`,
      endTime: Date.now() + mins * 60 * 1000
    });
    document.getElementById("customTimerLabel").value = "";
    renderTimers();
  }

  function triggerAlarm(label) {
    state.alarmRinging = true;
    state.alarmLabel = `${label} ist fertig!`;
    document.getElementById("alarmTitle").textContent = state.alarmLabel;
    document.getElementById("alarmBanner").classList.remove("hidden");
    playBeepPair();
    if (!alarmInterval) {
      alarmInterval = setInterval(playBeepPair, 1600);
    }
  }

  document.getElementById("dismissAlarmBtn").addEventListener("click", () => {
    state.alarmRinging = false;
    document.getElementById("alarmBanner").classList.add("hidden");
    if (alarmInterval) {
      clearInterval(alarmInterval);
      alarmInterval = null;
    }
  });

  function renderTimers() {
    const bar = document.getElementById("activeTimersBar");
    const now = Date.now();
    const remainingTimers = [];

    state.timers.forEach((t) => {
      if (t.endTime <= now) {
        triggerAlarm(t.label);
      } else {
        remainingTimers.push(t);
      }
    });
    state.timers = remainingTimers;

    if (state.timers.length === 0) {
      bar.classList.add("hidden");
      bar.innerHTML = "";
      return;
    }

    bar.classList.remove("hidden");
    bar.innerHTML = "";
    state.timers.forEach((t) => {
      const secTotal = Math.max(0, Math.ceil((t.endTime - now) / 1000));
      const hrs = Math.floor(secTotal / 3600);
      const m = String(Math.floor((secTotal % 3600) / 60)).padStart(2, "0");
      const s = String(secTotal % 60).padStart(2, "0");
      const timeStr = hrs > 0 ? `${hrs}:${m}:${s}` : `${m}:${s}`;

      const pill = document.createElement("div");
      pill.className = "active-timer-pill";
      pill.innerHTML = `
        <span>⏱️ ${escapeHtml(t.label)}:</span>
        <span class="active-timer-countdown">${timeStr}</span>
        <button class="btn btn-danger">Abbrechen</button>
      `;
      pill.querySelector("button").addEventListener("click", () => {
        state.timers = state.timers.filter((x) => x.id !== t.id);
        renderTimers();
      });
      bar.appendChild(pill);
    });
  }

  document.querySelectorAll(".btn-timer").forEach((btn) => {
    btn.addEventListener("click", () => {
      const label = document.getElementById("customTimerLabel").value;
      startTimer(btn.dataset.min, label);
    });
  });

  document.getElementById("startCustomTimerBtn").addEventListener("click", () => {
    const mins = document.getElementById("customTimerMin").value;
    const label = document.getElementById("customTimerLabel").value;
    if (mins) {
      startTimer(mins, label);
      document.getElementById("customTimerMin").value = "";
    }
  });

  // ---------------- MEDIKAMENTEN-ERINNERUNG & POP-UP ----------------
  function localYmd(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function getTodayKey() {
    return localYmd(new Date());
  }

  async function markMedTaken(medId) {
    const today = getTodayKey();
    const med = state.meds.find((m) => m.id === medId);
    if (!med) return;
    med.last_taken_date = today;
    saveLocal("meds", state.meds);
    renderMeds();
    if (hasSupabase && !String(med.id).startsWith("med-")) {
      await sbFetch(`med_reminders?id=eq.${med.id}`, {
        method: "PATCH",
        body: JSON.stringify({ last_taken_date: today })
      }).catch(() => {});
    }
  }

  function renderMeds() {
    const homeBox = document.getElementById("homeMedsList");
    const manageBox = document.getElementById("familyMedsManage");
    const today = getTodayKey();
    homeBox.innerHTML = "";
    manageBox.innerHTML = "";

    const sorted = [...state.meds].sort((a, b) => (a.remind_time || "").localeCompare(b.remind_time || ""));

    sorted.forEach((med) => {
      const isTaken = med.last_taken_date === today;

      const pill = document.createElement("div");
      pill.className = "med-pill" + (isTaken ? " taken" : "");
      pill.innerHTML = `
        <span>${isTaken ? "✅" : "💊"} ${escapeHtml(med.title)}</span>
        <span class="med-time-tag">${escapeHtml(med.remind_time)} Uhr</span>
      `;
      pill.addEventListener("click", async () => {
        if (!isTaken) {
          await markMedTaken(med.id);
        } else {
          med.last_taken_date = null;
          saveLocal("meds", state.meds);
          renderMeds();
          if (hasSupabase && !String(med.id).startsWith("med-")) {
            await sbFetch(`med_reminders?id=eq.${med.id}`, {
              method: "PATCH",
              body: JSON.stringify({ last_taken_date: null })
            }).catch(() => {});
          }
        }
      });
      homeBox.appendChild(pill);

      const row = document.createElement("div");
      row.className = "manage-row";
      row.innerHTML = `
        <span><strong>${escapeHtml(med.remind_time)} Uhr</strong> · ${escapeHtml(med.title)} ${isTaken ? "✅ (heute genommen)" : ""}</span>
        <button class="btn btn-danger">Löschen</button>
      `;
      row.querySelector("button").addEventListener("click", async () => {
        state.meds = state.meds.filter((x) => x.id !== med.id);
        saveLocal("meds", state.meds);
        renderMeds();
        if (hasSupabase && !String(med.id).startsWith("med-")) {
          await sbFetch(`med_reminders?id=eq.${med.id}`, { method: "DELETE" }).catch(() => {});
        }
      });
      manageBox.appendChild(row);
    });
  }

  function showMedPopup(med) {
    state.activeMedPopupId = med.id;
    document.getElementById("medModalTitle").textContent = med.title;
    document.getElementById("medModalTime").textContent = `${med.remind_time} Uhr`;
    document.getElementById("medModal").classList.remove("hidden");
    playMedChime();
  }

  function hideMedPopup() {
    state.activeMedPopupId = null;
    document.getElementById("medModal").classList.add("hidden");
  }

  function checkMedicationReminders() {
    if (state.activeMedPopupId) return;
    const now = new Date();
    const today = localYmd(now);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const nowMs = Date.now();

    const sorted = [...state.meds].sort((a, b) => (a.remind_time || "").localeCompare(b.remind_time || ""));
    for (const med of sorted) {
      if (med.last_taken_date === today) continue;
      const snoozeUntil = state.medSnooze[med.id] || 0;
      if (nowMs < snoozeUntil) continue;

      const parts = (med.remind_time || "").split(":");
      if (parts.length !== 2) continue;
      const targetMins = Number(parts[0]) * 60 + Number(parts[1]);

      // Erinnert ab der eingestellten Minute bis max. 3 Stunden danach
      if (nowMins >= targetMins && nowMins <= targetMins + 180) {
        showMedPopup(med);
        break;
      }
    }
  }

  document.getElementById("medTakenBtn").addEventListener("click", async () => {
    const id = state.activeMedPopupId;
    hideMedPopup();
    if (id && id !== "test-preview") {
      await markMedTaken(id);
    }
    setTimeout(checkMedicationReminders, 800);
  });

  document.getElementById("medSnoozeBtn").addEventListener("click", () => {
    const id = state.activeMedPopupId;
    hideMedPopup();
    if (id && id !== "test-preview") {
      state.medSnooze[id] = Date.now() + 10 * 60 * 1000;
    }
  });

  document.getElementById("addMedBtn").addEventListener("click", async () => {
    const title = document.getElementById("medTitleInput").value.trim();
    const remind_time = document.getElementById("medTimeInput").value;
    if (!title || !remind_time) {
      alert("Bitte Medikament und Uhrzeit angeben.");
      return;
    }
    const newMed = {
      id: "med-" + Date.now(),
      title,
      remind_time,
      last_taken_date: null
    };
    state.meds.push(newMed);
    saveLocal("meds", state.meds);
    document.getElementById("medTitleInput").value = "";
    renderMeds();
    if (hasSupabase) {
      await sbFetch("med_reminders", {
        method: "POST",
        body: JSON.stringify({ title, remind_time })
      }).catch(() => {});
      syncFromCloud();
    }
  });

  document.getElementById("testMedPopupBtn").addEventListener("click", () => {
    const first = state.meds[0] || {
      id: "test-preview",
      title: "Blutdrucktablette (Beispiel)",
      remind_time: new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })
    };
    showMedPopup({ ...first, id: "test-preview" });
  });

  // ---------------- TV-PROGRAMM ----------------
  function formatHm(isoStr) {
    return new Date(isoStr).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  }

  async function loadTvProgram() {
    try {
      const res = await fetch(`tv.json?t=${Date.now()}`);
      if (!res.ok) throw new Error("tv.json nicht gefunden");
      state.tvData = await res.json();
      const upd = new Date(state.tvData.updatedAt);
      document.getElementById("tvUpdatedLabel").textContent =
        `Aktualisiert: ${upd.toLocaleDateString("de-DE")} ${upd.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;
      renderTvProgram();
    } catch {
      document.getElementById("tvUpdatedLabel").textContent = "TV-Daten nicht geladen";
      document.getElementById("tvGrid").innerHTML = `
        <div class="card card-wide">
          <h2>📺 TV-Programm noch nicht geladen</h2>
          <p class="muted">
            Stelle sicher, dass <code>tv.json</code> im gleichen Ordner liegt und über einen Webserver (GitHub Pages oder lokal <code>python3 -m http.server 8080</code>) geöffnet wird.
          </p>
        </div>
      `;
    }
  }

  function renderTvProgram() {
    const grid = document.getElementById("tvGrid");
    if (!state.tvData || !state.tvData.channels) return;
    grid.innerHTML = "";

    const nowMs = Date.now();
    const todayYmd = localYmd(new Date());

    state.tvData.channels.forEach((ch) => {
      const progs = ch.programs || [];
      const card = document.createElement("div");
      card.className = "tv-card";

      if (state.tvMode === "now") {
        const current = progs.find((p) => {
          const s = new Date(p.start).getTime();
          const e = new Date(p.stop).getTime();
          return s <= nowMs && nowMs < e;
        });
        const next = progs.find((p) => new Date(p.start).getTime() >= nowMs);

        if (!current && !next) {
          card.innerHTML = `
            <div class="tv-channel-header"><span class="tv-channel-name">${escapeHtml(ch.name)}</span></div>
            <p class="muted">Aktuell keine Programmdaten.</p>
          `;
          grid.appendChild(card);
          return;
        }

        let pct = 0;
        if (current) {
          const s = new Date(current.start).getTime();
          const e = new Date(current.stop).getTime();
          pct = Math.max(2, Math.min(100, Math.round(((nowMs - s) / (e - s)) * 100)));
        }

        card.innerHTML = `
          <div class="tv-channel-header">
            <span class="tv-channel-name">${escapeHtml(ch.name)}</span>
            <span class="tv-time-badge">${current ? `${formatHm(current.start)} – ${formatHm(current.stop)}` : "Gleich"}</span>
          </div>
          ${current ? `
            <div class="tv-now-title">${escapeHtml(current.title)}</div>
            <div class="tv-progress-track"><div class="tv-progress-fill" style="width:${pct}%"></div></div>
            ${current.desc ? `<div class="tv-desc">${escapeHtml(current.desc)}</div>` : ""}
          ` : `<div class="muted">Gerade keine laufende Sendung</div>`}
          ${next ? `
            <div class="tv-next-box">
              <strong>Danach (${formatHm(next.start)} Uhr):</strong> ${escapeHtml(next.title)}
            </div>
          ` : ""}
        `;
      } else {
        const todayProgs = progs.filter((p) => localYmd(new Date(p.start)) === todayYmd);
        const prime =
          todayProgs.find((p) => {
            const d = new Date(p.start);
            const mins = d.getHours() * 60 + d.getMinutes();
            const dur = (new Date(p.stop) - d) / 60000;
            return mins >= 1210 && mins <= 1235 && dur >= 20;
          }) ||
          todayProgs.find((p) => {
            const d = new Date(p.start);
            const mins = d.getHours() * 60 + d.getMinutes();
            return mins >= 1190 && mins <= 1290;
          });

        if (!prime) {
          card.innerHTML = `
            <div class="tv-channel-header"><span class="tv-channel-name">${escapeHtml(ch.name)}</span></div>
            <p class="muted">Für heute 20:15 Uhr noch keine Daten.</p>
          `;
          grid.appendChild(card);
          return;
        }

        const startMs = new Date(prime.start).getTime();
        const minsUntilRemind = Math.floor((startMs - nowMs) / 60000) - 2;

        card.innerHTML = `
          <div class="tv-channel-header">
            <span class="tv-channel-name">${escapeHtml(ch.name)}</span>
            <span class="tv-time-badge">${formatHm(prime.start)} – ${formatHm(prime.stop)}</span>
          </div>
          <div class="tv-now-title">${escapeHtml(prime.title)}</div>
          ${prime.category ? `<div><span class="badge">${escapeHtml(prime.category)}</span></div>` : ""}
          ${prime.desc ? `<div class="tv-desc">${escapeHtml(prime.desc)}</div>` : ""}
        `;

        if (minsUntilRemind > 0) {
          const btn = document.createElement("button");
          btn.className = "btn btn-tv-remind";
          btn.textContent = `⏰ 2 Min vorher erinnern (${formatHm(prime.start)})`;
          btn.addEventListener("click", () => {
            startTimer(minsUntilRemind, `📺 ${ch.name}: ${prime.title}`);
            btn.textContent = "✅ Wecker ist gestellt!";
            btn.disabled = true;
          });
          card.appendChild(btn);
        }
      }

      grid.appendChild(card);
    });
  }

  document.querySelectorAll("#tvModePills .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#tvModePills .pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      state.tvMode = pill.dataset.tvmode;
      renderTvProgram();
    });
  });

  // ---------------- TRINK-ERINNERUNG ----------------
  function renderWater() {
    const data = loadLocal("water", { date: getTodayKey(), count: 0 });
    const count = data.date === getTodayKey() ? data.count : 0;
    const container = document.getElementById("waterGlasses");
    const filled = "🥛".repeat(Math.min(count, 10));
    container.textContent = count === 0 ? "Heute noch 0 Gläser" : `${filled} (${count})`;
  }

  document.getElementById("addWaterBtn").addEventListener("click", () => {
    const today = getTodayKey();
    const data = loadLocal("water", { date: today, count: 0 });
    const nextCount = data.date === today ? data.count + 1 : 1;
    saveLocal("water", { date: today, count: nextCount });
    renderWater();
  });

  // ---------------- MÜLLABFUHR & ICS-PARSER ----------------
  function styleForWaste(summary) {
    const s = summary.toLowerCase();
    if (s.includes("gelb") || s.includes("wertstoff")) return { color: "#eab308", light: true, icon: "♻️" };
    if (s.includes("papier") || s.includes("pappe")) return { color: "#1d4ed8", light: false, icon: "📦" };
    if (s.includes("bio")) return { color: "#78350f", light: false, icon: "🍂" };
    if (s.includes("grün") || s.includes("gruen") || s.includes("strauch")) return { color: "#15803d", light: false, icon: "🌿" };
    return { color: "#374151", light: false, icon: "🗑️" };
  }

  function parseIcs(text) {
    const unfolded = text.replace(/\r?\n[ \t]/g, "");
    const blocks = unfolded.split("BEGIN:VEVENT").slice(1);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const seen = new Set();
    const events = [];

    blocks.forEach((blk) => {
      const dtMatch = blk.match(/DTSTART[^:]*:(\d{8})/);
      const sumMatch = blk.match(/SUMMARY[^:]*:([^\r\n]+)/);
      if (!dtMatch || !sumMatch) return;
      const rawDate = dtMatch[1];
      const isoDate = `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`;
      if (isoDate < yesterday) return;
      const summary = sumMatch[1].trim();
      const key = `${isoDate}|${summary}`;
      if (seen.has(key)) return;
      seen.add(key);
      events.push({
        id: "w-" + key.replace(/[^a-zA-Z0-9]/g, ""),
        event_date: isoDate,
        summary
      });
    });

    return events.sort((a, b) => a.event_date.localeCompare(b.event_date));
  }

  function renderWaste() {
    const container = document.getElementById("wasteDisplay");
    const today = getTodayKey();
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const upcoming = state.wasteEvents
      .filter((e) => e.event_date >= today)
      .sort((a, b) => a.event_date.localeCompare(b.event_date))
      .slice(0, 4);

    if (upcoming.length === 0) {
      container.innerHTML = `<p class="muted">Noch keine kommenden Termine eingetragen. Im Reiter <strong>Familie</strong> kannst du die .ics-Datei vom Landkreis Harburg hochladen.</p>`;
      return;
    }

    container.innerHTML = "";
    upcoming.forEach((ev) => {
      const st = styleForWaste(ev.summary);
      let whenLabel = new Date(ev.event_date + "T12:00:00").toLocaleDateString("de-DE", {
        weekday: "short",
        day: "2-digit",
        month: "2-digit"
      });
      if (ev.event_date === today) whenLabel = "HEUTE!";
      else if (ev.event_date === tomorrow) whenLabel = "MORGEN (rausstellen!)";

      const div = document.createElement("div");
      div.className = "waste-item" + (st.light ? " light-bg" : "");
      div.style.background = st.color;
      div.innerHTML = `
        <span>${st.icon} ${escapeHtml(ev.summary)}</span>
        <span class="waste-when">${whenLabel}</span>
      `;
      container.appendChild(div);
    });
  }

  document.getElementById("icsFileInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseIcs(text);
    if (parsed.length === 0) {
      document.getElementById("icsStatus").textContent = "Keine zukünftigen Termine in dieser Datei gefunden.";
      return;
    }
    state.wasteEvents = parsed;
    saveLocal("waste", parsed);
    renderWaste();

    if (hasSupabase) {
      try {
        await sbFetch("waste_events?id=not.is.null", { method: "DELETE" });
        await sbFetch("waste_events", {
          method: "POST",
          body: JSON.stringify(parsed.map((p) => ({ event_date: p.event_date, summary: p.summary })))
        });
        document.getElementById("icsStatus").textContent = `✅ ${parsed.length} Mülltermine importiert & synchronisiert!`;
      } catch (err) {
        document.getElementById("icsStatus").textContent = `✅ ${parsed.length} Termine lokal geladen (Sync-Fehler: ${err.message}).`;
      }
    } else {
      document.getElementById("icsStatus").textContent = `✅ ${parsed.length} Mülltermine erfolgreich importiert!`;
    }
  });

  document.getElementById("addManualWasteBtn").addEventListener("click", async () => {
    const event_date = document.getElementById("manualWasteDate").value;
    const summary = document.getElementById("manualWasteType").value;
    if (!event_date) return;
    const newItem = { id: "w-" + Date.now(), event_date, summary };
    state.wasteEvents.push(newItem);
    saveLocal("waste", state.wasteEvents);
    renderWaste();
    if (hasSupabase) {
      await sbFetch("waste_events", { method: "POST", body: JSON.stringify({ event_date, summary }) }).catch(() => {});
    }
  });

  // ---------------- HINWEISE & BESUCH ----------------
  function renderNotes() {
    const homeList = document.getElementById("homeNotesList");
    const manageList = document.getElementById("familyNotesManage");
    homeList.innerHTML = "";
    manageList.innerHTML = "";

    if (state.notes.length === 0 && state.meds.length === 0) {
      homeList.innerHTML = `<p class="muted">Keine aktuellen Hinweise.</p>`;
    }

    state.notes.forEach((n) => {
      const div = document.createElement("div");
      div.className = "note-pill";
      div.textContent = n.text;
      homeList.appendChild(div);

      const row = document.createElement("div");
      row.className = "manage-row";
      row.innerHTML = `<span>${escapeHtml(n.text)}</span><button class="btn btn-danger">Löschen</button>`;
      row.querySelector("button").addEventListener("click", async () => {
        state.notes = state.notes.filter((x) => x.id !== n.id);
        saveLocal("notes", state.notes);
        renderNotes();
        if (hasSupabase) {
          await sbFetch(`family_notes?id=eq.${n.id}`, { method: "DELETE" }).catch(() => {});
        }
      });
      manageList.appendChild(row);
    });
  }

  document.getElementById("addNoteBtn").addEventListener("click", async () => {
    const input = document.getElementById("noteTextInput");
    const type = document.getElementById("noteTypeInput").value;
    const text = input.value.trim();
    if (!text) return;
    const item = { id: "n-" + Date.now(), text, type };
    state.notes.unshift(item);
    saveLocal("notes", state.notes);
    input.value = "";
    renderNotes();
    if (hasSupabase) {
      await sbFetch("family_notes", { method: "POST", body: JSON.stringify({ text, type }) }).catch(() => {});
      syncFromCloud();
    }
  });

  // ---------------- REZEPTE & VORLESEN ----------------
  function scaleIngredient(line, factor) {
    return line.replace(/^(\d+(?:[.,]\d+)?)/, (match) => {
      const num = parseFloat(match.replace(",", "."));
      const scaled = Math.round(num * factor * 10) / 10;
      return String(scaled).replace(".", ",");
    });
  }

  function renderRecipes() {
    const grid = document.getElementById("recipesGrid");
    grid.innerHTML = "";
    const filtered = state.recipes.filter(
      (r) => state.activeCategory === "Alle" || r.category === state.activeCategory
    );

    filtered.forEach((rec) => {
      const card = document.createElement("div");
      card.className = "recipe-card";
      card.innerHTML = `
        <div>
          <span class="badge">${escapeHtml(rec.category)}</span>
          <h3>${escapeHtml(rec.title)}</h3>
        </div>
        <div class="muted">${rec.servings} Portionen · ${(rec.steps || []).length} Schritte</div>
      `;
      card.addEventListener("click", () => openRecipeDetail(rec));
      grid.appendChild(card);
    });
  }

  function openRecipeDetail(rec) {
    state.activeRecipe = rec;
    state.activePortions = rec.servings || 4;
    document.getElementById("recipesListView").classList.add("hidden");
    document.getElementById("addRecipeModal").classList.add("hidden");
    document.getElementById("recipeDetailView").classList.remove("hidden");
    renderRecipeDetail();
  }

  function renderRecipeDetail() {
    const rec = state.activeRecipe;
    if (!rec) return;
    document.getElementById("detailCategory").textContent = rec.category;
    document.getElementById("detailTitle").textContent = rec.title;
    document.getElementById("portionCount").textContent = state.activePortions;

    const factor = state.activePortions / (rec.servings || 4);
    const ingList = document.getElementById("detailIngredients");
    ingList.innerHTML = "";
    (rec.ingredients || []).forEach((line) => {
      const li = document.createElement("li");
      li.textContent = "☐ " + scaleIngredient(line, factor);
      li.addEventListener("click", () => {
        li.classList.toggle("checked");
        li.textContent = (li.classList.contains("checked") ? "☑ " : "☐ ") + scaleIngredient(line, factor);
      });
      ingList.appendChild(li);
    });

    const stepList = document.getElementById("detailSteps");
    stepList.innerHTML = "";
    (rec.steps || []).forEach((st) => {
      const li = document.createElement("li");
      li.textContent = st;
      stepList.appendChild(li);
    });
  }

  document.getElementById("portionMinusBtn").addEventListener("click", () => {
    if (state.activePortions > 1) {
      state.activePortions--;
      renderRecipeDetail();
    }
  });

  document.getElementById("portionPlusBtn").addEventListener("click", () => {
    if (state.activePortions < 20) {
      state.activePortions++;
      renderRecipeDetail();
    }
  });

  document.getElementById("backToRecipesBtn").addEventListener("click", () => {
    stopSpeech();
    document.getElementById("recipeDetailView").classList.add("hidden");
    document.getElementById("recipesListView").classList.remove("hidden");
  });

  function stopSpeech() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    document.getElementById("stopSpeakBtn").classList.add("hidden");
    document.getElementById("speakRecipeBtn").classList.remove("hidden");
  }

  document.getElementById("speakRecipeBtn").addEventListener("click", () => {
    if (!("speechSynthesis" in window) || !state.activeRecipe) {
      alert("Vorlesen wird auf diesem Gerät leider nicht unterstützt.");
      return;
    }
    window.speechSynthesis.cancel();
    const text = `${state.activeRecipe.title}. Zubereitung: ${(state.activeRecipe.steps || []).join(" Nächster Schritt: ")}`;
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "de-DE";
    utter.rate = 0.92;
    const voices = window.speechSynthesis.getVoices();
    const deVoice = voices.find((v) => v.lang && v.lang.startsWith("de"));
    if (deVoice) utter.voice = deVoice;
    utter.onend = stopSpeech;
    document.getElementById("speakRecipeBtn").classList.add("hidden");
    document.getElementById("stopSpeakBtn").classList.remove("hidden");
    window.speechSynthesis.speak(utter);
  });

  document.getElementById("stopSpeakBtn").addEventListener("click", stopSpeech);

  document.querySelectorAll("#recipeFilters .pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll("#recipeFilters .pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      state.activeCategory = pill.dataset.cat;
      renderRecipes();
    });
  });

  document.getElementById("openAddRecipeBtn").addEventListener("click", () => {
    document.getElementById("recipesListView").classList.add("hidden");
    document.getElementById("addRecipeModal").classList.remove("hidden");
  });

  document.getElementById("cancelAddRecipeBtn").addEventListener("click", () => {
    document.getElementById("addRecipeModal").classList.add("hidden");
    document.getElementById("recipesListView").classList.remove("hidden");
  });

  document.getElementById("saveRecipeBtn").addEventListener("click", async () => {
    const title = document.getElementById("newRecipeTitle").value.trim();
    const category = document.getElementById("newRecipeCategory").value;
    const servings = Number(document.getElementById("newRecipeServings").value) || 4;
    const ingredients = document.getElementById("newRecipeIngredients").value.split("\n").map((s) => s.trim()).filter(Boolean);
    const steps = document.getElementById("newRecipeSteps").value.split("\n").map((s) => s.trim()).filter(Boolean);

    if (!title || ingredients.length === 0 || steps.length === 0) {
      alert("Bitte Titel, Zutaten und Schritte ausfüllen.");
      return;
    }

    const newRec = { id: "rec-" + Date.now(), title, category, servings, ingredients, steps };
    state.recipes.unshift(newRec);
    saveLocal("recipes", state.recipes);

    document.getElementById("newRecipeTitle").value = "";
    document.getElementById("newRecipeIngredients").value = "";
    document.getElementById("newRecipeSteps").value = "";
    document.getElementById("addRecipeModal").classList.add("hidden");
    document.getElementById("recipesListView").classList.remove("hidden");
    renderRecipes();

    if (hasSupabase) {
      await sbFetch("recipes", {
        method: "POST",
        body: JSON.stringify({ title, category, servings, ingredients, steps })
      }).catch(() => {});
      syncFromCloud();
    }
  });

  // ---------------- EINKAUFSLISTE ----------------
  function renderQuickStaples() {
    const box = document.getElementById("quickStaples");
    box.innerHTML = "";
    QUICK_STAPLES.forEach((item) => {
      const btn = document.createElement("button");
      btn.className = "staple-btn";
      btn.textContent = "+ " + item;
      btn.addEventListener("click", () => addShoppingItem(item));
      box.appendChild(btn);
    });
  }

  async function addShoppingItem(name) {
    const clean = name.trim();
    if (!clean) return;
    const item = { id: "s-" + Date.now(), name: clean, done: false };
    state.shopping.unshift(item);
    saveLocal("shopping", state.shopping);
    renderShopping();
    if (hasSupabase) {
      await sbFetch("shopping_items", { method: "POST", body: JSON.stringify({ name: clean, done: false }) }).catch(() => {});
      syncFromCloud();
    }
  }

  function renderShopping() {
    const list = document.getElementById("shoppingList");
    list.innerHTML = "";
    const sorted = [...state.shopping].sort((a, b) => Number(a.done) - Number(b.done));

    if (sorted.length === 0) {
      list.innerHTML = `<li class="muted" style="padding:16px">Die Einkaufsliste ist gerade leer.</li>`;
      return;
    }

    sorted.forEach((item) => {
      const li = document.createElement("li");
      li.className = "shopping-item" + (item.done ? " done" : "");
      li.innerHTML = `
        <span>${item.done ? "☑" : "☐"} ${escapeHtml(item.name)}</span>
        <button class="btn btn-danger">✕</button>
      `;
      li.addEventListener("click", async (e) => {
        if (e.target.tagName === "BUTTON") {
          state.shopping = state.shopping.filter((x) => x.id !== item.id);
          saveLocal("shopping", state.shopping);
          renderShopping();
          if (hasSupabase) await sbFetch(`shopping_items?id=eq.${item.id}`, { method: "DELETE" }).catch(() => {});
          return;
        }
        item.done = !item.done;
        saveLocal("shopping", state.shopping);
        renderShopping();
        if (hasSupabase) {
          await sbFetch(`shopping_items?id=eq.${item.id}`, {
            method: "PATCH",
            body: JSON.stringify({ done: item.done })
          }).catch(() => {});
        }
      });
      list.appendChild(li);
    });
  }

  document.getElementById("addShoppingBtn").addEventListener("click", () => {
    const inp = document.getElementById("shoppingInput");
    addShoppingItem(inp.value);
    inp.value = "";
  });

  document.getElementById("clearDoneShoppingBtn").addEventListener("click", async () => {
    const doneItems = state.shopping.filter((x) => x.done);
    state.shopping = state.shopping.filter((x) => !x.done);
    saveLocal("shopping", state.shopping);
    renderShopping();
    if (hasSupabase && doneItems.length > 0) {
      await sbFetch("shopping_items?done=eq.true", { method: "DELETE" }).catch(() => {});
    }
  });

  // ---------------- KÜCHENHELFER ----------------
  function initHelpers() {
    const ovenBox = document.getElementById("ovenButtons");
    const ovenRes = document.getElementById("ovenResult");
    const temps = [140, 160, 175, 180, 200, 220, 240];

    function showOven(uml) {
      ovenRes.innerHTML = `Umluft: <strong>${uml} °C</strong> &nbsp;≙&nbsp; Ober-/Unterhitze: <strong>${uml + 20} °C</strong>`;
    }
    temps.forEach((t) => {
      const b = document.createElement("button");
      b.className = "btn btn-secondary";
      b.textContent = `${t} °C Umluft`;
      b.addEventListener("click", () => showOven(t));
      ovenBox.appendChild(b);
    });
    showOven(160);

    const gramsPerEl = { mehl: 10, zucker: 15, butter: 15, hafer: 10, kakao: 8, milch: 15 };
    const unitNames = { el: "EL", tl: "TL", tasse: "Tasse(n)" };
    const ingNames = { mehl: "Weizenmehl", zucker: "Zucker", butter: "Butter", hafer: "Haferflocken", kakao: "Backkakao", milch: "Milch/Wasser" };

    function updateConv() {
      const amount = parseFloat(document.getElementById("convAmount").value) || 0;
      const unit = document.getElementById("convUnit").value;
      const ing = document.getElementById("convIngredient").value;
      let factor = 1;
      if (unit === "tl") factor = 0.33;
      if (unit === "tasse") factor = 10;
      const grams = Math.round(amount * gramsPerEl[ing] * factor);
      const unitLabel = ing === "milch" ? "ml" : "g";
      document.getElementById("convResult").textContent =
        `${amount} ${unitNames[unit]} ${ingNames[ing]} ≈ ${grams} ${unitLabel}`;
    }

    ["convAmount", "convUnit", "convIngredient"].forEach((id) => {
      document.getElementById(id).addEventListener("input", updateConv);
    });
    updateConv();

    const seasonByMonth = {
      0: ["Grünkohl", "Rosenkohl", "Rotkohl", "Weißkohl", "Porree", "Lageräpfel"],
      1: ["Grünkohl", "Porree", "Pastinaken", "Steckrüben", "Wirsing", "Lageräpfel"],
      2: ["Spinat", "Bärlauch", "Radieschen", "Rhabarber (früh)", "Porree"],
      3: ["Spargel", "Rhabarber", "Spinat", "Frühlingszwiebeln", "Radieschen"],
      4: ["Spargel", "Erdbeeren", "Rhabarber", "Kopfsalat", "Kohlrabi"],
      5: ["Erdbeeren", "Kirschen", "Johannisbeeren", "Blumenkohl", "Erbsen", "Neue Kartoffeln"],
      6: ["Himbeeren", "Heidelbeeren", "Zucchini", "Gurken", "Bohnen", "Tomaten"],
      7: ["Pflaumen", "Zwetschgen", "Mirabellen", "Mais", "Paprika", "Tomaten", "Äpfel"],
      8: ["Äpfel", "Birnen", "Kürbis", "Pflaumen", "Karotten", "Brokkoli"],
      9: ["Kürbis", "Äpfel", "Birnen", "Rotkohl", "Weißkohl", "Steckrüben"],
      10: ["Grünkohl", "Rosenkohl", "Feldsalat", "Kürbis", "Wirsing", "Pastinaken"],
      11: ["Grünkohl", "Rosenkohl", "Rotkohl", "Chicorée", "Äpfel", "Birnen"]
    };
    const items = seasonByMonth[new Date().getMonth()] || [];
    const sBox = document.getElementById("seasonDisplay");
    items.forEach((it) => {
      const span = document.createElement("span");
      span.className = "season-tag";
      span.textContent = it;
      sBox.appendChild(span);
    });
  }

  // ---------------- NAVIGATION & HILFSFUNKTIONEN ----------------
  document.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("view-" + btn.dataset.view).classList.add("active");
      if (btn.dataset.view === "tv") loadTvProgram();
    });
  });

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderAll() {
    renderWaste();
    renderMeds();
    renderNotes();
    renderWater();
    renderRecipes();
    renderShopping();
  }

  // ---------------- START ----------------
  state.recipes = loadLocal("recipes", DEFAULT_RECIPES);
  state.shopping = loadLocal("shopping", DEFAULT_SHOPPING);
  state.notes = loadLocal("notes", DEFAULT_NOTES);
  state.meds = loadLocal("meds", []);
  state.wasteEvents = loadLocal("waste", []);

  renderQuickStaples();
  initHelpers();
  renderAll();
  updateClock();
  loadWeather();
  syncFromCloud();
  loadTvProgram();
  checkMedicationReminders();

  setInterval(updateClock, 10000);
  setInterval(renderTimers, 1000);
  setInterval(checkMedicationReminders, 5000);
  setInterval(loadWeather, 30 * 60 * 1000);
  setInterval(syncFromCloud, 30 * 1000);
  setInterval(loadTvProgram, 15 * 60 * 1000);
})();