// =========================================================
// Eetwijzer — alle logica, volledig lokaal (geen server, geen login).
// =========================================================
(() => {
  "use strict";

  // ---------- storage ----------
  const KEYS = {
    favorites: "eetwijzer:favorites",
    log: "eetwijzer:log",
    weight: "eetwijzer:weight",
    settings: "eetwijzer:settings",
    hydration: "eetwijzer:hydration",
    weekplan: "eetwijzer:weekplan",
    planSyncDate: "eetwijzer:planSyncDate",
  };

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function save(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  let favorites = load(KEYS.favorites, []);
  // Set to a favorite's id while the add/edit recipe sheet is open for an
  // existing favorite (tapped from the list to edit it), null while it's
  // open for adding a brand new one. Lets one sheet + one save handler
  // serve both flows.
  let editingFavoriteId = null;
  let log = load(KEYS.log, []);
  let weight = load(KEYS.weight, []);
  let hydration = load(KEYS.hydration, {});
  let weekplan = load(KEYS.weekplan, {});
  let planSyncDate = load(KEYS.planSyncDate, "");
  let settings = load(KEYS.settings, {
    goalMode: "manual",
    manualGoal: 2000,
    profile: { sex: "vrouw", age: 30, heightCm: 170, weightKg: 70, activity: 1.55 },
  });

  const GLASSES_PER_DAY = 8;
  const ML_PER_GLASS = 250; // 8 x 250ml = 2 liter per day
  const ML_GOAL = GLASSES_PER_DAY * ML_PER_GLASS;

  function hydrationCountFor(dateISO) {
    return hydration[dateISO] || 0;
  }
  function setHydrationCount(dateISO, count) {
    hydration[dateISO] = Math.max(0, Math.min(GLASSES_PER_DAY, count));
    save(KEYS.hydration, hydration);
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function toISODate(d) {
    const tzOffsetMs = d.getTimezoneOffset() * 60000;
    return new Date(d.getTime() - tzOffsetMs).toISOString().slice(0, 10);
  }
  const todayISO = toISODate(new Date());

  function currentGoal() {
    if (settings.goalMode === "calculated") {
      return computeTDEE(settings.profile);
    }
    return Number(settings.manualGoal) || 2000;
  }

  function computeTDEE(p) {
    const w = Number(p.weightKg) || 0;
    const h = Number(p.heightCm) || 0;
    const a = Number(p.age) || 0;
    const base = 10 * w + 6.25 * h - 5 * a + (p.sex === "man" ? 5 : -161);
    const act = Number(p.activity) || 1.2;
    return Math.max(0, Math.round(base * act));
  }

  function guessMealForNow() {
    const hr = new Date().getHours();
    if (hr < 11) return "ontbijt";
    if (hr < 15) return "lunch";
    if (hr < 21) return "diner";
    return "snack";
  }

  const MEAL_ORDER = ["ontbijt", "lunch", "diner", "snack", "fruit"];
  const MEAL_LABELS = { ontbijt: "Ontbijt", lunch: "Lunch", diner: "Diner", snack: "Tussendoor", fruit: "Fruit" };

  // Quick-pick chips shown in the add-entry sheet, per meal segment — tapping
  // one logs it instantly. Instead of a fixed curated list, these are built
  // from the person's own logging history: for the selected meal, every
  // distinct entry name logged so far is counted, and the most-logged names
  // surface first (ties broken alphabetically). Each chip keeps the kcal
  // value from the most recent time that name was logged, so the number
  // stays current if a portion size changes over time. With no history yet
  // for a meal, the row has nothing to show and stays hidden — it fills in
  // naturally as entries get logged.
  const QUICK_PICK_LIMIT = 5;
  function topLoggedEntries(meal, limit) {
    const counts = new Map();
    log.forEach((e) => {
      if (e.meal !== meal) return;
      const entry = counts.get(e.name) || { count: 0, kcal: e.kcal };
      entry.count += 1;
      entry.kcal = e.kcal; // log is append-only, so the last match seen here is the most recent
      counts.set(e.name, entry);
    });
    return Array.from(counts, ([name, v]) => ({ name, kcal: v.kcal, count: v.count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, limit);
  }

  // Planning plans four moments a day — ontbijt/lunch/diner plus tussendoor
  // (snack). Fruit stays ad-hoc on the day itself (see Vandaag), not
  // scheduled in advance, since it isn't a recipe-style favorite.
  const PLAN_MEAL_ORDER = ["ontbijt", "lunch", "diner", "snack"];

  function favoriteById(id) {
    return favorites.find((f) => f.id === id);
  }

  // ---------- recipe categorization (basis & keuken) ----------
  // Best-effort guess from the recipe name, always editable afterwards —
  // used so autofill in Planning can mix rice/pasta/potatoes/salad and
  // cuisines across the week instead of repeating the same thing.
  const BASIS_LABELS = { rijst: "Rijst", pasta: "Pasta", aardappelen: "Aardappelen", salade: "Salade" };

  function guessBasis(name) {
    const n = name.toLowerCase();
    if (/\b(rijst|nasi|risotto|paella)/.test(n)) return "rijst";
    if (/\b(pasta|spaghetti|macaroni|penne|lasagn|tagliatelle|noedels|ramen)/.test(n)) return "pasta";
    if (/\b(aardappel|puree|stamppot|gratin|frieten|patat)/.test(n)) return "aardappelen";
    if (/\b(salad)/.test(n)) return "salade";
    return "anders";
  }

  function guessKeuken(name) {
    const n = name.toLowerCase();
    if (/\b(pasta|spaghetti|risotto|pizza|italiaan|lasagn|carbonara)/.test(n)) return "Italiaans";
    if (/\b(curry|wok|noedels|teriyaki|aziatisch|chinees|thais|indonesisch|japans|sushi|nasi|ramen)/.test(n)) return "Aziatisch";
    if (/\b(taco|burrito|mexicaan|chili|quesadilla|nacho)/.test(n)) return "Mexicaans";
    if (/\b(hutspot|stamppot|hachee|boerenkool|zuurkool|erwtensoep|nederland)/.test(n)) return "Nederlands";
    if (/\b(falafel|hummus|shakshuka|mediterran|griek|couscous)/.test(n)) return "Mediterraans";
    return "Overig";
  }

  const MOMENT_LABELS = { ontbijt: "Ontbijt", lunch: "Lunch", diner: "Diner", snack: "Tussendoor", fruit: "Fruit" };

  function guessMoment(name) {
    const n = name.toLowerCase();
    if (/\b(ontbijt|havermout|muesli|yoghurt|kwark|pannenkoek|smoothie|wentelteef|croissant|toast|granola|overnight)/.test(n)) return "ontbijt";
    if (/\b(lunch|broodje|soep|wrap|bagel|sandwich|salad)/.test(n)) return "lunch";
    return "diner";
  }

  function recipeMetaText(f) {
    const parts = [f.kcal + " kcal"];
    if (f.moment && MOMENT_LABELS[f.moment]) parts.push(MOMENT_LABELS[f.moment]);
    if (f.basis && BASIS_LABELS[f.basis]) parts.push(BASIS_LABELS[f.basis]);
    if (f.keuken && f.keuken !== "Overig") parts.push(f.keuken);
    return parts.join(" · ");
  }

  // ---------- toast ----------
  let toastTimer = null;
  function toast(msg) {
    let el = document.getElementById("toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.style.cssText =
        "position:fixed;left:50%;bottom:150px;transform:translateX(-50%);" +
        "background:#223324;color:#fff;padding:10px 18px;border-radius:999px;" +
        "font-size:14px;z-index:99;opacity:0;transition:opacity .25s;pointer-events:none;";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    requestAnimationFrame(() => (el.style.opacity = "1"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.style.opacity = "0"), 1600);
  }

  // ---------- view switching ----------
  const views = ["today", "week", "dashboard", "recipes", "settings"];
  let currentView = "today";

  function switchView(name) {
    currentView = name;
    views.forEach((v) => {
      const el = document.getElementById("view-" + v);
      if (el) el.hidden = v !== name;
    });
    document.querySelectorAll(".tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.view === name);
    });
    document.getElementById("fab-add").style.display = name === "week" ? "none" : "";
    if (name === "today") renderToday();
    if (name === "week") renderPlan();
    if (name === "dashboard") renderDashboard();
    if (name === "recipes") renderRecipes();
    if (name === "settings") renderSettings();
  }

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });
  document.getElementById("btn-open-settings").addEventListener("click", () => switchView("settings"));
  document.getElementById("btn-close-settings").addEventListener("click", () => switchView("today"));

  // ---------- RENDER: today ----------
  const RING_R = 92;
  const RING_CIRC = 2 * Math.PI * RING_R;
  // Two rings share this exact markup/logic: a full-size one on Vandaag
  // (id prefix "today-ring") for at-a-glance tracking while logging, and a
  // smaller one on Dashboard (id prefix "ring") alongside the week/weight
  // overview. Both must always keep working — see [[project-eetwijzer]].
  ["ring-progress", "today-ring-progress"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.strokeDasharray = RING_CIRC.toFixed(1);
  });

  // Mini progress rings around the water/fruit circles next to the big one.
  const MINI_RING_R = 47;
  const MINI_RING_CIRC = 2 * Math.PI * MINI_RING_R;
  ["water-ring-progress", "fruit-ring-progress"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.style.strokeDasharray = MINI_RING_CIRC.toFixed(1);
  });

  function setMiniRing(id, pct) {
    const el = document.getElementById(id);
    if (!el) return;
    const clamped = Math.max(0, Math.min(1, pct));
    el.style.strokeDashoffset = (MINI_RING_CIRC * (1 - clamped)).toFixed(1);
  }

  function entriesForDate(dateISO) {
    return log.filter((e) => e.dateISO === dateISO);
  }

  function renderRing(prefix) {
    const progressEl = document.getElementById(prefix + "-progress");
    const numberEl = document.getElementById(prefix + "-number");
    const subEl = document.getElementById(prefix + "-sub");
    if (!progressEl || !numberEl || !subEl) return;

    const todays = entriesForDate(todayISO);
    const total = todays.reduce((s, e) => s + e.kcal, 0);
    const goal = currentGoal();
    const pct = goal > 0 ? Math.min(total / goal, 1) : 0;

    progressEl.style.strokeDashoffset = (RING_CIRC * (1 - pct)).toFixed(1);
    progressEl.classList.toggle("is-over", total > goal);
    numberEl.textContent = total;
    if (total > goal) {
      subEl.textContent = (total - goal) + " kcal teveel";
    } else {
      subEl.textContent = (goal - total) + " kcal over";
    }
  }

  function renderToday() {
    document.getElementById("today-date").textContent = new Date().toLocaleDateString("nl-NL", {
      weekday: "long",
      day: "numeric",
      month: "long",
    });

    renderRing("today-ring");

    const todays = entriesForDate(todayISO);

    // grouped log list
    const listEl = document.getElementById("log-list");
    listEl.innerHTML = "";
    let anyEntries = false;
    MEAL_ORDER.forEach((meal) => {
      const items = todays.filter((e) => e.meal === meal);
      if (items.length === 0) return;
      anyEntries = true;
      const label = document.createElement("p");
      label.className = "log-group-label";
      label.textContent = MEAL_LABELS[meal];
      listEl.appendChild(label);
      items.forEach((e) => {
        const row2 = document.createElement("div");
        row2.className = "log-row";
        row2.innerHTML =
          '<span style="display:flex;align-items:center;min-width:0;">' +
          '<button class="log-row-del" aria-label="Verwijderen">✕</button>' +
          '<span class="log-row-name"></span>' +
          "</span>" +
          '<span class="log-row-kcal"></span>';
        row2.querySelector(".log-row-name").textContent = e.name;
        row2.querySelector(".log-row-kcal").textContent = e.kcal + " kcal";
        row2.querySelector(".log-row-del").addEventListener("click", () => {
          log = log.filter((x) => x.id !== e.id);
          save(KEYS.log, log);
          // Deleting today's entry also clears it from Planning if that's
          // what's planned for this moment — but only when no other logged
          // entry for this meal still has that same name, so a genuine
          // duplicate elsewhere isn't wiped out along with it.
          if (PLAN_MEAL_ORDER.includes(e.meal)) {
            const planned = resolvePlanSlot(getPlanDay(todayISO)[e.meal]);
            const stillLogged = log.some(
              (x) => x.dateISO === todayISO && x.meal === e.meal && x.name === e.name
            );
            if (planned && planned.name === e.name && !stillLogged) {
              setPlanSlotOnly(todayISO, e.meal, null);
            }
          }
          renderToday();
        });
        listEl.appendChild(row2);
      });
    });
    document.getElementById("today-empty-hint").hidden = anyEntries;

    renderHydration();
    renderFruit();
  }

  // ---------- RENDER: water (mini circle next to the ring) ----------
  function renderHydration() {
    const count = hydrationCountFor(todayISO);
    document.getElementById("water-count").textContent = count;
    const liters = ((count * ML_PER_GLASS) / 1000).toFixed(2).replace(".", ",");
    document.getElementById("water-liters").textContent = liters + " L";
    setMiniRing("water-ring-progress", count / GLASSES_PER_DAY);
  }

  document.getElementById("btn-water-plus").addEventListener("click", () => {
    setHydrationCount(todayISO, hydrationCountFor(todayISO) + 1);
    renderHydration();
  });
  document.getElementById("btn-water-minus").addEventListener("click", () => {
    setHydrationCount(todayISO, hydrationCountFor(todayISO) - 1);
    renderHydration();
  });

  // ---------- RENDER: fruit (mini circle next to the ring) ----------
  // Fruit is just its own meal category now (see meal-segmented "Fruit"
  // option) — logged the same way as any other food, so the count here is
  // simply today's number of "fruit" log entries. No separate storage.
  function renderFruit() {
    const count = entriesForDate(todayISO).filter((e) => e.meal === "fruit").length;
    document.getElementById("fruit-count").textContent = count;
    setMiniRing("fruit-ring-progress", count / 2);
  }

  // ---------- RENDER: week ----------
  function startOfIsoWeek(date) {
    const d = new Date(date);
    const day = (d.getDay() + 6) % 7; // Monday = 0
    d.setDate(d.getDate() - day);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  // ---------- RENDER: dashboard (calorieën + gewicht) ----------
  function renderDashboard() {
    renderRing("ring");

    renderCalorieWeek();
    renderWeightView();
  }

  function renderCalorieWeek() {
    const monday = startOfIsoWeek(new Date());
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      days.push(d);
    }
    const sunday = days[6];
    document.getElementById("week-range").textContent =
      monday.toLocaleDateString("nl-NL", { day: "numeric", month: "short" }) +
      " – " +
      sunday.toLocaleDateString("nl-NL", { day: "numeric", month: "short" });

    const goal = currentGoal();
    const dayTotals = days.map((d) => {
      const iso = toISODate(d);
      return entriesForDate(iso).reduce((s, e) => s + e.kcal, 0);
    });

    const total = dayTotals.reduce((a, b) => a + b, 0);
    document.getElementById("week-total").textContent = total;
    document.getElementById("week-avg").textContent = Math.round(total / 7);

    const maxVal = Math.max(goal, ...dayTotals, 1);
    const goalPct = Math.min((goal / maxVal) * 100, 100);
    document.getElementById("week-goal-line").style.bottom = goalPct + "%";

    const chart = document.getElementById("bar-chart");
    chart.innerHTML = "";
    const dayLabels = ["ma", "di", "wo", "do", "vr", "za", "zo"];
    dayTotals.forEach((val, i) => {
      const col = document.createElement("div");
      col.className = "bar-col";
      const bar = document.createElement("div");
      bar.className = "bar" + (val > goal ? " is-over" : "");
      const h = Math.max((val / maxVal) * 100, val > 0 ? 3 : 0);
      bar.style.height = h + "%";
      const lbl = document.createElement("span");
      lbl.className = "bar-day-label";
      lbl.textContent = dayLabels[i];
      col.appendChild(bar);
      col.appendChild(lbl);
      chart.appendChild(col);
    });
  }

  // ---------- RENDER: weight ----------
  function renderWeightView() {
    const sorted = [...weight].sort((a, b) => (a.dateISO < b.dateISO ? -1 : 1));
    document.getElementById("weight-latest").textContent =
      sorted.length > 0 ? sorted[sorted.length - 1].kg + " kg" : "—";

    document.getElementById("weight-empty-hint").hidden = sorted.length > 0;

    const svg = document.getElementById("weight-svg");
    svg.innerHTML = "";
    if (sorted.length >= 1) {
      const recent = sorted.slice(-20);
      const vals = recent.map((r) => r.kg);
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      const span = max - min || 1;
      const padX = 16, padY = 16, w = 320 - padX * 2, h = 160 - padY * 2;
      const pts = recent.map((r, i) => {
        const x = padX + (recent.length === 1 ? w / 2 : (i / (recent.length - 1)) * w);
        const y = padY + h - ((r.kg - min) / span) * h;
        return [x, y];
      });
      if (pts.length > 1) {
        const path = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
        path.setAttribute("points", pts.map((p) => p.join(",")).join(" "));
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "#4C7A52");
        path.setAttribute("stroke-width", "2.5");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        svg.appendChild(path);
      }
      pts.forEach((p) => {
        const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        c.setAttribute("cx", p[0]);
        c.setAttribute("cy", p[1]);
        c.setAttribute("r", "3.5");
        c.setAttribute("fill", "#4C7A52");
        svg.appendChild(c);
      });
    }

    const listEl = document.getElementById("weight-list");
    listEl.innerHTML = "";
    sorted
      .slice()
      .reverse()
      .slice(0, 10)
      .forEach((w) => {
        const row = document.createElement("div");
        row.className = "weight-row";
        const d = new Date(w.dateISO + "T00:00:00");
        row.innerHTML =
          "<span>" +
          d.toLocaleDateString("nl-NL", { day: "numeric", month: "short" }) +
          "</span><span>" +
          w.kg +
          " kg</span>";
        listEl.appendChild(row);
      });
  }

  // ---------- RENDER: planning (komende 7 dagen) ----------
  function next7Dates() {
    const base = new Date(todayISO + "T00:00:00");
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      out.push(toISODate(d));
    }
    return out;
  }

  function dayLabel(dateISO, i) {
    const d = new Date(dateISO + "T00:00:00");
    const weekday = d.toLocaleDateString("nl-NL", { weekday: "long" });
    const short = d.toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
    const cap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    return (i === 0 ? "Vandaag · " : "") + cap + " " + short;
  }

  // Short weekday abbreviation (ma/di/wo/do/vr/za/zo) — used in the swap
  // day badges, where a full weekday name wouldn't fit.
  function dayAbbrev(dateISO) {
    const d = new Date(dateISO + "T00:00:00");
    return d.toLocaleDateString("nl-NL", { weekday: "short" });
  }

  function getPlanDay(dateISO) {
    return Object.assign({ ontbijt: null, lunch: null, diner: null, snack: null }, weekplan[dateISO] || {});
  }

  // Just writes the slot, no side effects — used both by setPlanSlot below
  // and by the reverse Vandaag → Planning sync (see syncLogToPlanSlot),
  // which pushes its own log entry itself and would otherwise risk a second,
  // redundant one via setPlanSlot's auto-log check.
  function setPlanSlotOnly(dateISO, meal, value) {
    const day = getPlanDay(dateISO);
    day[meal] = value;
    weekplan[dateISO] = day;
    save(KEYS.weekplan, weekplan);
  }

  // A plan slot holds either a favorite id (string, the normal case — picked
  // via Planning or via "+ Kies recept" in Vandaag) or an ad-hoc
  // {name, kcal} object (set when Bas logs something in Vandaag by typing a
  // name/kcal manually, with no matching favorite to reference). This
  // resolves either shape to a plain {name, kcal}-ish object, or null.
  function resolvePlanSlot(value) {
    if (!value) return null;
    return typeof value === "string" ? favoriteById(value) : value;
  }

  function setPlanSlot(dateISO, meal, favoriteId) {
    const previous = dateISO === todayISO ? resolvePlanSlot(getPlanDay(dateISO)[meal]) : null;
    setPlanSlotOnly(dateISO, meal, favoriteId);

    // Planning for today stays in sync with Vandaag both ways: picking a
    // favorite here logs it straight away (if not already logged), and
    // clearing a slot that was logged removes that log entry too — but only
    // if no other log entry for this meal still has that same name (so a
    // manual duplicate elsewhere isn't silently deleted).
    if (dateISO === todayISO && favoriteId) {
      const f = favoriteById(favoriteId);
      if (f) {
        const alreadyLogged = log.some(
          (e) => e.dateISO === todayISO && e.meal === meal && e.name === f.name
        );
        if (!alreadyLogged) {
          log.push({ id: uid(), dateISO: todayISO, meal, name: f.name, kcal: f.kcal });
          save(KEYS.log, log);
        }
      }
    } else if (dateISO === todayISO && !favoriteId && previous) {
      const before = log.length;
      log = log.filter((e) => !(e.dateISO === todayISO && e.meal === meal && e.name === previous.name));
      if (log.length !== before) save(KEYS.log, log);
    }
  }

  // Reverse direction: logging something in Vandaag for ontbijt/lunch/diner
  // also fills today's Planning slot for that moment, so Planning always
  // reflects what was actually eaten today. `favoriteIdOrAdhoc` is either a
  // favorite id (when logged via "+ Kies recept") or a {name, kcal} object
  // (when logged manually, with no favorite behind it). Only one item fits
  // per moment in the planning grid, so this overwrites whatever was there —
  // same "last pick wins" behavior as setting a plan slot directly.
  function syncLogToPlanSlot(meal, favoriteIdOrAdhoc) {
    if (!PLAN_MEAL_ORDER.includes(meal)) return;
    setPlanSlotOnly(todayISO, meal, favoriteIdOrAdhoc);
  }

  // Catches plans made for a day before it became "today": once per calendar
  // day (guarded by planSyncDate so it never re-runs the same day), logs any
  // meal still planned for today that isn't logged yet. Never removes a log
  // entry, so it can't fight a manual deletion made earlier that same day.
  function syncPlanToLogForToday() {
    if (planSyncDate === todayISO) return;
    const day = getPlanDay(todayISO);
    PLAN_MEAL_ORDER.forEach((meal) => {
      const favId = day[meal];
      if (!favId) return;
      const f = favoriteById(favId);
      if (!f) return;
      const alreadyLogged = log.some(
        (e) => e.dateISO === todayISO && e.meal === meal && e.name === f.name
      );
      if (!alreadyLogged) {
        log.push({ id: uid(), dateISO: todayISO, meal, name: f.name, kcal: f.kcal });
      }
    });
    save(KEYS.log, log);
    planSyncDate = todayISO;
    save(KEYS.planSyncDate, planSyncDate);
  }

  // Daily budget for the four planned moments (ontbijt/lunch/diner/tussendoor):
  // streefdoel minus room for the two ad-hoc fruit pieces. Tussendoor used to
  // just get a flat buffer here since it wasn't plannable yet — now that it's
  // a real planned slot with its own favorite's kcal, it's counted the same
  // way as the other three, so no separate snack buffer is needed anymore.
  const FRUIT_KCAL_RESERVE = 200; // ~2 pieces of fruit, e.g. banaan + appel
  function mealBudget() {
    return Math.max(0, currentGoal() - FRUIT_KCAL_RESERVE);
  }

  let pickTarget = null; // { dateISO, meal, mode: "plan" | "log" }

  function renderPlan() {
    const days = next7Dates();
    document.getElementById("plan-range").textContent =
      new Date(days[0] + "T00:00:00").toLocaleDateString("nl-NL", { day: "numeric", month: "short" }) +
      " – " +
      new Date(days[6] + "T00:00:00").toLocaleDateString("nl-NL", { day: "numeric", month: "short" });

    const budget = mealBudget();
    const listEl = document.getElementById("plan-list");
    listEl.innerHTML = "";

    days.forEach((dateISO, i) => {
      const planDay = getPlanDay(dateISO);
      const card = document.createElement("div");
      card.className = "plan-day" + (i === 0 ? " is-today" : "");

      let plannedKcal = 0;
      PLAN_MEAL_ORDER.forEach((meal) => {
        const f = resolvePlanSlot(planDay[meal]);
        if (f) plannedKcal += f.kcal;
      });

      const header = document.createElement("div");
      header.className = "plan-day-header";
      header.innerHTML =
        '<span class="plan-day-name"></span><span class="plan-day-kcal"></span>';
      header.querySelector(".plan-day-name").textContent = dayLabel(dateISO, i);
      const kcalEl = header.querySelector(".plan-day-kcal");
      if (plannedKcal > 0) {
        kcalEl.textContent = "~" + plannedKcal + " / " + budget + " kcal";
        kcalEl.classList.toggle("is-over", plannedKcal > budget);
      } else {
        kcalEl.textContent = "";
      }
      card.appendChild(header);

      PLAN_MEAL_ORDER.forEach((meal) => {
        const favId = planDay[meal];
        const f = resolvePlanSlot(favId);
        const slot = document.createElement("div");
        slot.className = "plan-slot";

        const label = document.createElement("span");
        label.className = "plan-slot-label";
        label.textContent = MEAL_LABELS[meal];
        slot.appendChild(label);

        const valueBtn = document.createElement("button");
        valueBtn.className = "plan-slot-value" + (f ? "" : " is-empty");
        valueBtn.textContent = f ? f.name + " · " + f.kcal + " kcal" : "+ kies recept";
        valueBtn.addEventListener("click", () => openPicker(dateISO, meal));
        slot.appendChild(valueBtn);

        if (f) {
          if (f.url) {
            const linkBtn = document.createElement("a");
            linkBtn.className = "plan-slot-link";
            linkBtn.href = f.url;
            linkBtn.target = "_blank";
            linkBtn.rel = "noopener";
            linkBtn.setAttribute("aria-label", "Open recept");
            linkBtn.innerHTML =
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
              '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>' +
              '<polyline points="15 3 21 3 21 9"/>' +
              '<line x1="10" y1="14" x2="21" y2="3"/>' +
              "</svg>";
            slot.appendChild(linkBtn);
          }

          const clearBtn = document.createElement("button");
          clearBtn.className = "plan-slot-clear";
          clearBtn.setAttribute("aria-label", "Moment leegmaken");
          clearBtn.textContent = "✕";
          clearBtn.addEventListener("click", () => {
            setPlanSlot(dateISO, meal, null);
            renderPlan();
          });
          slot.appendChild(clearBtn);
        }

        card.appendChild(slot);
      });

      listEl.appendChild(card);
    });
  }

  function openPicker(dateISO, meal, mode) {
    mode = mode || "plan";
    pickTarget = { dateISO, meal, mode };
    document.getElementById("pick-recipe-title").textContent =
      mode === "log"
        ? MEAL_LABELS[meal] + " — kies een recept"
        : MEAL_LABELS[meal] + " — " + dayLabel(dateISO, next7Dates().indexOf(dateISO));

    document.getElementById("share-panel").hidden = true;
    showPickMainView();
    renderPickerList();
    openSheet("sheet-pick-recipe");
  }

  // Fills (or hides) the current-dish card with its quick actions. Open and
  // Delen both work either way now — url when there is one, otherwise the
  // recipe card (ingredients/kookboek, or as text for Delen) — so Open is
  // only disabled when there's truly nothing to show, and Delen is never
  // disabled since every favorite has at least a name + kcal to share.
  function renderCurrentDishBlock(f) {
    const block = document.getElementById("pick-current-block");
    block.hidden = !f;
    if (!f) return;
    document.getElementById("pick-current-name").textContent = f.name;
    document.getElementById("pick-current-kcal").textContent = f.kcal + " kcal";
    document.getElementById("btn-quick-open").disabled = !(f.url || f.ingredients || f.kookboek || f.pagina);
    document.getElementById("btn-quick-share").disabled = false;
  }

  // Resets the sheet to its default "favorites list" view — used on open,
  // and when backing out of the swap or recipe-detail sub-views.
  function showPickMainView() {
    document.getElementById("pick-swap-block").hidden = true;
    document.getElementById("pick-detail-block").hidden = true;
    document.getElementById("pick-recipe-list").hidden = false;
    document.getElementById("pick-recipe-empty-hint").hidden = favorites.length > 0;
    const current =
      pickTarget && pickTarget.mode === "plan"
        ? resolvePlanSlot(getPlanDay(pickTarget.dateISO)[pickTarget.meal])
        : null;
    renderCurrentDishBlock(current);
  }

  function renderPickerList() {
    const listEl = document.getElementById("pick-recipe-list");
    listEl.innerHTML = "";
    document.getElementById("pick-recipe-empty-hint").hidden = favorites.length > 0;
    // Full freedom to pick anything — but favorites tagged for this exact
    // moment are shown first, as a convenience, not a restriction.
    const targetMeal = pickTarget && pickTarget.meal;
    const sorted = [...favorites].sort((a, b) => {
      const aMatch = a.moment === targetMeal ? 0 : 1;
      const bMatch = b.moment === targetMeal ? 0 : 1;
      return aMatch - bMatch;
    });
    sorted.forEach((f) => {
      const btn = document.createElement("button");
      btn.className = "pick-option";
      btn.innerHTML =
        '<span><span class="pick-option-name"></span><br><span class="pick-option-meta"></span></span>';
      btn.querySelector(".pick-option-name").textContent = f.name;
      btn.querySelector(".pick-option-meta").textContent = recipeMetaText(f);
      btn.addEventListener("click", () => {
        if (!pickTarget) return;
        if (pickTarget.mode === "log") {
          // called from the "Iets gegeten" sheet — log it to today directly,
          // and mirror it into today's Planning slot for this moment too
          // (see syncLogToPlanSlot), so Planning always matches what was
          // actually eaten.
          log.push({ id: uid(), dateISO: todayISO, meal: pickTarget.meal, name: f.name, kcal: f.kcal });
          save(KEYS.log, log);
          syncLogToPlanSlot(pickTarget.meal, f.id);
          closeSheets();
          switchView("today");
          toast(f.name + " toegevoegd");
          return;
        }
        const isToday = pickTarget.dateISO === todayISO;
        setPlanSlot(pickTarget.dateISO, pickTarget.meal, f.id);
        closeSheets();
        renderPlan();
        if (isToday) toast(f.name + " gelogd voor vandaag");
      });
      listEl.appendChild(btn);
    });
  }

  document.getElementById("btn-cancel-pick").addEventListener("click", closeSheets);

  document.getElementById("btn-quick-clear").addEventListener("click", () => {
    if (pickTarget) setPlanSlot(pickTarget.dateISO, pickTarget.meal, null);
    closeSheets();
    renderPlan();
  });

  document.getElementById("btn-quick-open").addEventListener("click", () => {
    if (!pickTarget) return;
    const f = resolvePlanSlot(getPlanDay(pickTarget.dateISO)[pickTarget.meal]);
    if (!f) return;
    if (f.url) {
      window.open(f.url, "_blank", "noopener");
      return;
    }
    // No url saved for this favorite — fall back to a recipe card with
    // whatever's there (ingredients and/or the kookboek + pagina) instead
    // of just doing nothing.
    renderDetailBlock(f);
    document.getElementById("pick-recipe-list").hidden = true;
    document.getElementById("pick-recipe-empty-hint").hidden = true;
    document.getElementById("pick-current-block").hidden = true;
    document.getElementById("pick-detail-block").hidden = false;
  });

  document.getElementById("btn-detail-back").addEventListener("click", showPickMainView);

  // Fills the no-url fallback recipe card: ingredients as typed, and a
  // "Kookboek · p. X" line when either is set. Shows an empty-hint instead
  // on the rare case a favorite has neither (shouldn't normally be
  // reachable since Open is disabled then — see renderCurrentDishBlock).
  function renderDetailBlock(f) {
    document.getElementById("detail-title").textContent = f.name;
    document.getElementById("detail-kcal").textContent = f.kcal + " kcal";

    const kookboekRow = document.getElementById("detail-kookboek-row");
    if (f.kookboek || f.pagina) {
      const parts = [];
      if (f.kookboek) parts.push(f.kookboek);
      if (f.pagina) parts.push("p. " + f.pagina);
      document.getElementById("detail-kookboek-text").textContent = parts.join(" · ");
      kookboekRow.hidden = false;
    } else {
      kookboekRow.hidden = true;
    }

    const ingredientsBlock = document.getElementById("detail-ingredients-block");
    if (f.ingredients) {
      document.getElementById("detail-ingredients-text").textContent = f.ingredients;
      ingredientsBlock.hidden = false;
    } else {
      ingredientsBlock.hidden = true;
    }

    document.getElementById("detail-empty-hint").hidden = !!(f.kookboek || f.pagina || f.ingredients);
  }

  // Plain-text version of the recipe card, used to share a favorite that
  // has no url — includes everything: name + kcal, the kookboek/pagina
  // reference, and the full ingredients list, each only if set.
  function buildShareText(f) {
    const lines = [f.name + " — " + f.kcal + " kcal"];
    if (f.kookboek || f.pagina) {
      let line = "Uit: " + (f.kookboek || "kookboek");
      if (f.pagina) line += ", p. " + f.pagina;
      lines.push(line);
    }
    if (f.ingredients) {
      lines.push("");
      lines.push("Ingrediënten:");
      lines.push(f.ingredients);
    }
    return lines.join("\n");
  }

  document.getElementById("btn-quick-share").addEventListener("click", () => {
    if (!pickTarget) return;
    const f = resolvePlanSlot(getPlanDay(pickTarget.dateISO)[pickTarget.meal]);
    if (!f) return;
    if (typeof navigator.share === "function") {
      const payload = f.url ? { title: f.name, url: f.url } : { title: f.name, text: buildShareText(f) };
      navigator.share(payload).catch(() => {});
      return;
    }
    // No Web Share API (most desktop browsers) — fall back to a small
    // inline panel with the two most useful options by hand. "Kopieer"
    // label reflects what's actually being copied: the url, or the full
    // recipe-card text when there isn't one.
    document.getElementById("btn-share-copy-label").textContent = f.url ? "Kopieer link" : "Kopieer tekst";
    const panel = document.getElementById("share-panel");
    panel.hidden = !panel.hidden;
  });

  document.getElementById("btn-share-whatsapp").addEventListener("click", () => {
    if (!pickTarget) return;
    const f = resolvePlanSlot(getPlanDay(pickTarget.dateISO)[pickTarget.meal]);
    if (!f) return;
    const text = f.url ? f.name + " — " + f.url : buildShareText(f);
    window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank", "noopener");
  });

  document.getElementById("btn-share-copy").addEventListener("click", () => {
    if (!pickTarget) return;
    const f = resolvePlanSlot(getPlanDay(pickTarget.dateISO)[pickTarget.meal]);
    if (!f) return;
    const text = f.url || buildShareText(f);
    navigator.clipboard
      .writeText(text)
      .then(() => toast(f.url ? "Link gekopieerd" : "Tekst gekopieerd"))
      .catch(() => toast("Kopiëren niet gelukt"));
  });

  document.getElementById("btn-quick-swap").addEventListener("click", () => {
    if (!pickTarget) return;
    renderSwapDayList();
    document.getElementById("pick-recipe-list").hidden = true;
    document.getElementById("pick-recipe-empty-hint").hidden = true;
    document.getElementById("pick-current-block").hidden = true;
    document.getElementById("pick-swap-block").hidden = false;
  });

  document.getElementById("btn-swap-back").addEventListener("click", showPickMainView);

  // Lists the other 6 days for this same meal, each showing its current
  // dish (or "Leeg"), so swapping is an informed choice rather than a leap
  // of faith. Restricted to the same meal on purpose — swapping diner for
  // lunch would also scramble each day's kcal budget.
  function renderSwapDayList() {
    const { dateISO, meal } = pickTarget;
    document.getElementById("swap-title").textContent = "Verwissel " + MEAL_LABELS[meal].toLowerCase();
    const current = resolvePlanSlot(getPlanDay(dateISO)[meal]);
    document.getElementById("swap-desc").textContent = current
      ? current.name + " staat nu op " + dayAbbrev(dateISO) + ". Kies de dag om mee te verwisselen."
      : "Kies de dag om mee te verwisselen.";

    const listEl = document.getElementById("swap-day-list");
    listEl.innerHTML = "";
    const days = next7Dates();
    days
      .filter((d) => d !== dateISO)
      .forEach((d) => {
        const f = resolvePlanSlot(getPlanDay(d)[meal]);
        const row = document.createElement("button");
        row.className = "swap-day-row";
        row.innerHTML =
          '<span class="swap-day-badge"></span><span class="swap-day-info"></span>';
        row.querySelector(".swap-day-badge").textContent = dayAbbrev(d);
        const info = row.querySelector(".swap-day-info");
        if (f) {
          info.innerHTML = "";
          const nameEl = document.createElement("span");
          nameEl.textContent = f.name;
          const kcalEl = document.createElement("span");
          kcalEl.className = "swap-day-kcal";
          kcalEl.textContent = f.kcal + " kcal";
          info.appendChild(nameEl);
          info.appendChild(document.createElement("br"));
          info.appendChild(kcalEl);
        } else {
          info.innerHTML = '<span class="swap-day-kcal">Leeg</span>';
        }
        row.addEventListener("click", () => {
          swapPlanSlot(meal, dateISO, d);
          closeSheets();
          renderPlan();
          toast("Verwisseld met " + dayAbbrev(d));
        });
        listEl.appendChild(row);
      });
  }

  // Swaps whatever is planned for `meal` between two days (favorite id,
  // ad-hoc {name,kcal}, or empty — any combination). Mirrors setPlanSlot's
  // own today-sync logic so Vandaag stays correct if either side is today.
  function swapPlanSlot(meal, dateA, dateB) {
    const valueA = getPlanDay(dateA)[meal];
    const valueB = getPlanDay(dateB)[meal];
    setPlanSlotOnly(dateA, meal, valueB);
    setPlanSlotOnly(dateB, meal, valueA);

    function syncTodaySide(dateISO, oldValue, newValue) {
      if (dateISO !== todayISO) return;
      const oldF = resolvePlanSlot(oldValue);
      const newF = resolvePlanSlot(newValue);
      if (oldF && (!newF || newF.name !== oldF.name)) {
        log = log.filter((e) => !(e.dateISO === todayISO && e.meal === meal && e.name === oldF.name));
      }
      if (newF) {
        const alreadyLogged = log.some(
          (e) => e.dateISO === todayISO && e.meal === meal && e.name === newF.name
        );
        if (!alreadyLogged) {
          log.push({ id: uid(), dateISO: todayISO, meal, name: newF.name, kcal: newF.kcal });
        }
      }
    }
    syncTodaySide(dateA, valueA, valueB);
    syncTodaySide(dateB, valueB, valueA);
    save(KEYS.log, log);
  }


  // ---------- autofill ----------
  // Fills only empty slots, one meal category at a time (ontbijt, then
  // lunch, then diner) across all 7 days in order. Each slot is only ever
  // filled with a favorite tagged for that exact moment — no falling back
  // to other categories, so breakfast slots only ever get breakfast
  // recipes, lunch only lunch, diner only diner. Within a category, each
  // favorite is used at most once per week: once the pool of not-yet-used
  // recipes for that moment runs dry, any remaining empty slots for that
  // moment are left open rather than repeating one. While candidates
  // remain, we prefer ones that still fit the day's remaining calorie
  // budget, then pick whichever is least-used historically while nudging
  // away from repeating the previous day's basis/keuken for that moment.
  function usageCounts() {
    const counts = {};
    favorites.forEach((f) => (counts[f.id] = 0));
    log.forEach((e) => {
      const f = favorites.find((x) => x.name === e.name);
      if (f) counts[f.id]++;
    });
    return counts;
  }

  function autofillWeek() {
    if (favorites.length === 0) {
      toast("Voeg eerst favorieten toe om automatisch te kunnen invullen.");
      return;
    }
    const counts = usageCounts();
    const days = next7Dates();
    const budget = mealBudget();
    const recentBasis = {};
    const recentKeuken = {};
    const dayTotals = {};
    const usedThisWeek = {};
    PLAN_MEAL_ORDER.forEach((meal) => (usedThisWeek[meal] = new Set()));

    // account for slots already filled (manually or from a previous
    // autofill run, or mirrored in from a Vandaag log entry), both for the
    // budget/diversity trackers and so autofill never assigns a favorite
    // that's already used somewhere this week for that same moment.
    days.forEach((dateISO) => {
      const day = getPlanDay(dateISO);
      dayTotals[dateISO] = 0;
      PLAN_MEAL_ORDER.forEach((meal) => {
        const existingId = day[meal];
        if (!existingId) return;
        const f = resolvePlanSlot(existingId);
        if (f) {
          dayTotals[dateISO] += f.kcal;
          recentBasis[meal] = f.basis;
          recentKeuken[meal] = f.keuken;
          if (typeof existingId === "string") usedThisWeek[meal].add(existingId);
        }
      });
    });

    PLAN_MEAL_ORDER.forEach((meal) => {
      const pool = favorites.filter((f) => f.moment === meal && !usedThisWeek[meal].has(f.id));

      days.forEach((dateISO) => {
        const day = getPlanDay(dateISO);
        if (day[meal]) return; // already filled, leave it alone
        if (pool.length === 0) return; // no more unique recipes for this moment — leave open

        const remaining = budget - dayTotals[dateISO];
        const fitting = pool.filter((f) => f.kcal <= remaining);
        const candidates = fitting.length > 0 ? fitting : pool;

        let best = null;
        let bestScore = Infinity;
        candidates.forEach((f) => {
          let score = (counts[f.id] || 0) * 10;
          if (f.basis && f.basis === recentBasis[meal]) score += 3;
          if (f.keuken && f.keuken === recentKeuken[meal]) score += 1;
          if (score < bestScore) {
            bestScore = score;
            best = f;
          }
        });

        if (best) {
          setPlanSlot(dateISO, meal, best.id);
          counts[best.id] = (counts[best.id] || 0) + 1;
          dayTotals[dateISO] += best.kcal;
          recentBasis[meal] = best.basis;
          recentKeuken[meal] = best.keuken;
          pool.splice(pool.indexOf(best), 1);
        }
      });
    });

    renderPlan();
    toast("Week aangevuld");
  }

  document.getElementById("btn-autofill-week").addEventListener("click", autofillWeek);

  // ---------- RENDER: recipes ----------
  // Favorites are shown one moment at a time via the bubble selector above
  // the list (same control/pattern as the meal picker in "Iets gegeten"),
  // instead of one long list mixing ontbijt/lunch/diner/tussendoor/fruit.
  let recipesFilterMoment = "ontbijt";
  document.querySelectorAll("#recipes-moment-segmented .segmented-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      recipesFilterMoment = btn.dataset.moment;
      document.querySelectorAll("#recipes-moment-segmented .segmented-opt").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderRecipes();
    });
  });

  function renderRecipes() {
    const listEl = document.getElementById("recipe-list");
    listEl.innerHTML = "";
    const shown = favorites.filter((f) => f.moment === recipesFilterMoment);
    document.getElementById("recipes-empty-hint").hidden = shown.length > 0;
    shown.forEach((f) => {
      const row = document.createElement("div");
      row.className = "recipe-row";
      row.innerHTML =
        '<div class="recipe-row-main">' +
        '<span class="recipe-row-name"></span>' +
        '<span class="recipe-row-meta"></span>' +
        "</div>" +
        '<div class="recipe-row-actions">' +
        '<button class="recipe-del-btn" aria-label="Verwijderen">✕</button>' +
        "</div>";
      row.querySelector(".recipe-row-name").textContent = f.name;
      row.querySelector(".recipe-row-meta").textContent = recipeMetaText(f);
      row.querySelector(".recipe-row-main").addEventListener("click", () => openAddRecipeSheet(f));
      row.querySelector(".recipe-del-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        favorites = favorites.filter((x) => x.id !== f.id);
        save(KEYS.favorites, favorites);
        renderRecipes();
      });
      listEl.appendChild(row);
    });
  }

  // ---------- RENDER: settings ----------
  function renderSettings() {
    document.getElementById("input-manual-goal").value = settings.manualGoal || "";
    const p = settings.profile;
    document.getElementById("input-age").value = p.age || "";
    document.getElementById("input-height").value = p.heightCm || "";
    document.getElementById("input-weight-profile").value = p.weightKg || "";
    document.getElementById("input-activity").value = p.activity || 1.55;

    document.querySelectorAll("#sex-segmented .segmented-opt").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.sex === p.sex);
    });
    document.querySelectorAll("#goal-mode-segmented .segmented-opt").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.mode === settings.goalMode);
    });
    document.getElementById("goal-manual-block").hidden = settings.goalMode !== "manual";
    document.getElementById("goal-calc-block").hidden = settings.goalMode !== "calculated";
    document.getElementById("calc-goal-result").textContent = computeTDEE(p);
  }

  document.querySelectorAll("#goal-mode-segmented .segmented-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      settings.goalMode = btn.dataset.mode;
      save(KEYS.settings, settings);
      renderSettings();
    });
  });
  document.querySelectorAll("#sex-segmented .segmented-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      settings.profile.sex = btn.dataset.sex;
      save(KEYS.settings, settings);
      renderSettings();
    });
  });
  document.getElementById("input-manual-goal").addEventListener("input", (e) => {
    settings.manualGoal = Number(e.target.value) || 0;
    save(KEYS.settings, settings);
  });
  ["input-age", "input-height", "input-weight-profile", "input-activity"].forEach((id) => {
    document.getElementById(id).addEventListener("input", (e) => {
      const map = { "input-age": "age", "input-height": "heightCm", "input-weight-profile": "weightKg", "input-activity": "activity" };
      settings.profile[map[id]] = Number(e.target.value) || 0;
      save(KEYS.settings, settings);
      document.getElementById("calc-goal-result").textContent = computeTDEE(settings.profile);
    });
  });

  // export / import / reset
  document.getElementById("btn-export").addEventListener("click", () => {
    const backup = { favorites, log, weight, hydration, weekplan, settings, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "eetwijzer-backup-" + todayISO + ".json";
    a.click();
    URL.revokeObjectURL(url);
  });
  document.getElementById("btn-import").addEventListener("click", () => {
    document.getElementById("file-import").click();
  });
  document.getElementById("file-import").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        favorites = data.favorites || [];
        log = data.log || [];
        weight = data.weight || [];
        hydration = data.hydration || {};
        weekplan = data.weekplan || {};
        settings = data.settings || settings;
        save(KEYS.favorites, favorites);
        save(KEYS.log, log);
        save(KEYS.weight, weight);
        save(KEYS.hydration, hydration);
        save(KEYS.weekplan, weekplan);
        save(KEYS.settings, settings);
        toast("Back-up teruggezet");
        switchView(currentView);
      } catch (err) {
        toast("Kon dit bestand niet lezen");
      }
    };
    reader.readAsText(file);
  });
  document.getElementById("btn-reset").addEventListener("click", () => {
    if (!confirm("Alles wissen? Dit kan niet ongedaan gemaakt worden.")) return;
    favorites = [];
    log = [];
    weight = [];
    hydration = {};
    weekplan = {};
    settings = { goalMode: "manual", manualGoal: 2000, profile: { sex: "vrouw", age: 30, heightCm: 170, weightKg: 70, activity: 1.55 } };
    save(KEYS.favorites, favorites);
    save(KEYS.log, log);
    save(KEYS.weight, weight);
    save(KEYS.hydration, hydration);
    save(KEYS.weekplan, weekplan);
    save(KEYS.settings, settings);
    toast("Alles gewist");
    switchView(currentView);
  });

  // ---------- sheets ----------
  const backdrop = document.getElementById("sheet-backdrop");
  function openSheet(id) {
    document.querySelectorAll(".sheet").forEach((s) => (s.hidden = s.id !== id));
    backdrop.hidden = false;
  }
  function closeSheets() {
    backdrop.hidden = true;
  }
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeSheets();
  });

  // Opens the add/edit-recipe sheet. Pass a favorite to edit it in place
  // (e.g. to attach a url to one that doesn't have one yet); pass nothing
  // to add a brand new favorite.
  function openAddRecipeSheet(favorite) {
    editingFavoriteId = favorite ? favorite.id : null;
    document.querySelector("#sheet-add-recipe h2").textContent = favorite
      ? "Favoriet bewerken"
      : "Toevoegen aan favorieten";
    document.getElementById("recipe-url").value = (favorite && favorite.url) || "";
    document.getElementById("recipe-name").value = favorite ? favorite.name : "";
    document.getElementById("recipe-kcal").value = favorite ? favorite.kcal : "";
    document.getElementById("recipe-ingredients").value = (favorite && favorite.ingredients) || "";
    document.getElementById("recipe-kookboek").value = (favorite && favorite.kookboek) || "";
    document.getElementById("recipe-pagina").value = (favorite && favorite.pagina) || "";
    document.getElementById("recipe-moment").value = favorite ? favorite.moment : recipesFilterMoment;
    document.getElementById("recipe-basis").value = favorite ? favorite.basis : "anders";
    document.getElementById("recipe-keuken").value = favorite ? favorite.keuken : "Overig";
    syncRecipeNameClear();
    openSheet("sheet-add-recipe");
  }

  // FAB: context-sensitive
  document.getElementById("fab-add").addEventListener("click", () => {
    if (currentView === "dashboard") openSheet("sheet-add-weight");
    else if (currentView === "recipes") openAddRecipeSheet();
    else if (currentView === "week") return; // planning uses per-slot taps + autofill instead
    else {
      openSheet("sheet-add-entry");
      syncAddEntryExtras();
    }
  });
  document.getElementById("btn-add-weight").addEventListener("click", () => openSheet("sheet-add-weight"));
  document.getElementById("btn-add-recipe").addEventListener("click", () => openAddRecipeSheet());

  // --- add entry sheet ---
  let selectedMeal = guessMealForNow();

  // quick-pick chips — tapping one logs it immediately, same one-tap pattern
  // as the favorites chips on Vandaag. Rebuilt from logging history whenever
  // the active segment changes; shown for every meal (ontbijt/lunch/diner
  // included), alongside the "+ Kies recept" trigger for those three (see
  // syncAddEntryExtras below).
  function renderQuickPick(meal) {
    const presets = topLoggedEntries(meal, QUICK_PICK_LIMIT);
    const block = document.getElementById("quick-pick-block");
    const row = document.getElementById("quick-pick-row");
    row.innerHTML = "";
    if (!presets.length) {
      block.hidden = true;
      return;
    }
    block.hidden = false;
    presets.forEach((f) => {
      const chip = document.createElement("button");
      chip.className = "chip";
      chip.innerHTML = f.name + " <b>" + f.kcal + " kcal</b>";
      chip.addEventListener("click", () => {
        log.push({ id: uid(), dateISO: todayISO, meal, name: f.name, kcal: f.kcal });
        save(KEYS.log, log);
        syncLogToPlanSlot(meal, { name: f.name, kcal: f.kcal });
        document.getElementById("entry-name").value = "";
        document.getElementById("entry-kcal").value = "";
        closeSheets();
        switchView("today");
        toast(f.name + " toegevoegd");
      });
      row.appendChild(chip);
    });
  }

  // "+ Kies recept" trigger — shown in addition to the quick-pick chips for
  // ontbijt/lunch/diner (below them), opens the same recipe picker sheet
  // Planning uses (sheet-pick-recipe), in "log" mode so picking a recipe logs
  // it straight to today's log rather than filling a plan slot. This is how
  // anything outside the top-5 history chips — or a meal with no history
  // yet — still gets logged.
  function syncAddEntryExtras() {
    const activeBtn = document.querySelector("#meal-segmented .segmented-opt.is-active");
    const meal = activeBtn ? activeBtn.dataset.meal : null;
    renderQuickPick(meal);
    document.getElementById("recipe-pick-trigger-block").hidden = !PLAN_MEAL_ORDER.includes(meal);
  }
  document.getElementById("btn-pick-recipe-for-entry").addEventListener("click", () => {
    const activeBtn = document.querySelector("#meal-segmented .segmented-opt.is-active");
    const meal = activeBtn ? activeBtn.dataset.meal : selectedMeal;
    openPicker(todayISO, meal, "log");
  });

  document.querySelectorAll("#meal-segmented .segmented-opt").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedMeal = btn.dataset.meal;
      document.querySelectorAll("#meal-segmented .segmented-opt").forEach((b) => b.classList.toggle("is-active", b === btn));
      syncAddEntryExtras();
    });
  });

  document.getElementById("btn-cancel-entry").addEventListener("click", closeSheets);
  document.getElementById("btn-save-entry").addEventListener("click", () => {
    const name = document.getElementById("entry-name").value.trim();
    const kcal = Number(document.getElementById("entry-kcal").value);
    if (!name || !kcal) {
      toast("Vul een naam en calorieën in");
      return;
    }
    log.push({ id: uid(), dateISO: todayISO, meal: selectedMeal, name, kcal });
    save(KEYS.log, log);
    syncLogToPlanSlot(selectedMeal, { name, kcal });
    document.getElementById("entry-name").value = "";
    document.getElementById("entry-kcal").value = "";
    closeSheets();
    switchView("today");
    toast(name + " toegevoegd");
  });

  // --- add weight sheet ---
  document.getElementById("btn-cancel-weight").addEventListener("click", closeSheets);
  document.getElementById("btn-save-weight").addEventListener("click", () => {
    const kg = Number(document.getElementById("weight-value").value);
    if (!kg) {
      toast("Vul een gewicht in");
      return;
    }
    weight = weight.filter((w) => w.dateISO !== todayISO);
    weight.push({ id: uid(), dateISO: todayISO, kg });
    save(KEYS.weight, weight);
    document.getElementById("weight-value").value = "";
    closeSheets();
    switchView("dashboard");
    toast("Gewicht opgeslagen");
  });

  // --- add recipe sheet ---
  // "x" button inside the Naam field — mainly there so an autofilled name
  // (from a pasted link) can be wiped in one tap instead of select-all +
  // delete, to type a different name from scratch.
  const recipeNameInput = document.getElementById("recipe-name");
  const btnClearRecipeName = document.getElementById("btn-clear-recipe-name");
  function syncRecipeNameClear() {
    btnClearRecipeName.hidden = !recipeNameInput.value;
  }
  recipeNameInput.addEventListener("input", syncRecipeNameClear);
  btnClearRecipeName.addEventListener("click", () => {
    recipeNameInput.value = "";
    syncRecipeNameClear();
    recipeNameInput.focus();
  });

  // Deriving a readable name from a recipe URL, used instead of trying to
  // fetch the page: most recipe sites (Allerhande included) block automated
  // fetching, so rather than fight that, we just read the last part of the
  // URL itself — e.g. ".../recept/R-R1302886/aardappel-preischotel-met-pancettacrunch"
  // becomes "Aardappel-preischotel-met-pancettacrunch". No network request,
  // works instantly and offline, every time.
  function nameFromUrl(url) {
    try {
      const u = new URL(url);
      const parts = u.pathname.split("/").filter(Boolean);
      let slug = parts[parts.length - 1] || "";
      slug = decodeURIComponent(slug).replace(/[-_]+/g, " ").trim();
      if (!slug) return "";
      return slug.charAt(0).toUpperCase() + slug.slice(1);
    } catch (e) {
      return "";
    }
  }

  document.getElementById("recipe-url").addEventListener("input", (e) => {
    const name = nameFromUrl(e.target.value.trim());
    if (name) {
      document.getElementById("recipe-name").value = name;
      document.getElementById("recipe-moment").value = guessMoment(name);
      document.getElementById("recipe-basis").value = guessBasis(name);
      document.getElementById("recipe-keuken").value = guessKeuken(name);
      syncRecipeNameClear();
    }
  });

  document.getElementById("recipe-name").addEventListener("blur", (e) => {
    const name = e.target.value.trim();
    if (!name) return;
    document.getElementById("recipe-moment").value = guessMoment(name);
    document.getElementById("recipe-basis").value = guessBasis(name);
    document.getElementById("recipe-keuken").value = guessKeuken(name);
  });

  document.getElementById("btn-cancel-recipe").addEventListener("click", closeSheets);
  document.getElementById("btn-save-recipe").addEventListener("click", () => {
    const name = document.getElementById("recipe-name").value.trim();
    const kcal = Number(document.getElementById("recipe-kcal").value);
    const moment = document.getElementById("recipe-moment").value;
    const basis = document.getElementById("recipe-basis").value;
    const keuken = document.getElementById("recipe-keuken").value;
    if (!name || !kcal) {
      toast("Vul in elk geval een naam en calorieën in");
      return;
    }
    const url = document.getElementById("recipe-url").value.trim();
    const ingredients = document.getElementById("recipe-ingredients").value.trim();
    const kookboek = document.getElementById("recipe-kookboek").value.trim();
    const paginaRaw = document.getElementById("recipe-pagina").value;
    const pagina = paginaRaw ? Number(paginaRaw) : null;
    const source = url ? "url" : "manual";
    const wasEditing = !!editingFavoriteId;
    if (wasEditing) {
      const idx = favorites.findIndex((x) => x.id === editingFavoriteId);
      if (idx !== -1) {
        favorites[idx] = {
          ...favorites[idx],
          name,
          kcal,
          moment,
          basis,
          keuken,
          source,
          url: url || null,
          ingredients: ingredients || null,
          kookboek: kookboek || null,
          pagina,
        };
      }
    } else {
      favorites.push({
        id: uid(),
        name,
        kcal,
        moment,
        basis,
        keuken,
        source,
        url: url || null,
        ingredients: ingredients || null,
        kookboek: kookboek || null,
        pagina,
      });
    }
    save(KEYS.favorites, favorites);
    ["recipe-name", "recipe-kcal", "recipe-url", "recipe-ingredients", "recipe-kookboek", "recipe-pagina"].forEach(
      (id) => (document.getElementById(id).value = "")
    );
    syncRecipeNameClear();
    document.getElementById("recipe-moment").value = "diner";
    document.getElementById("recipe-basis").value = "anders";
    document.getElementById("recipe-keuken").value = "Overig";
    editingFavoriteId = null;
    closeSheets();
    switchView("recipes");
    toast(name + (wasEditing ? " bijgewerkt" : " toegevoegd aan favorieten"));
  });

  // ---------- service worker ----------
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }

  // ---------- init ----------
  syncPlanToLogForToday();
  renderToday();
})();
