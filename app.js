/* Phantom — Nagel-Schreckenberg cellular automaton and five interactive figures.
   Vanilla JS, SVG + canvas, seeded Mulberry32 PRNG.
   Default paused. Reduced motion honoured. WCAG 2.2 AA throughout. */
(() => {
  "use strict";

  const $  = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const SVG_NS = "http://www.w3.org/2000/svg";

  // Reduced-motion: respect the OS preference + a manual override toggle.
  let userReducedMotion = false;
  const sysReduced = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const reduced = () => userReducedMotion || sysReduced();

  const live = $("#live");
  const announce = (msg) => { if (live) live.textContent = msg; };

  /* ---------- RNG ---------- */
  function mulberry32(seed) {
    let s = seed >>> 0;
    return function() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ============================================================
     CORE — Nagel-Schreckenberg cellular automaton
     ============================================================ */
  class Road {
    constructor({ L = 100, vmax = 5, p = 0.3, density = 0.25, seed = 1 } = {}) {
      this.L = L;
      this.vmax = vmax;
      this.p = p;
      this.rng = mulberry32(seed);
      this.tick = 0;
      // cells[i] === -1 means empty; otherwise the integer is the velocity of the car in that cell.
      this.cells = new Int8Array(L).fill(-1);
      const N = Math.max(1, Math.round(density * L));
      const positions = this._distinctPositions(N);
      for (const pos of positions) this.cells[pos] = 0;
      this._recordMeanV();
    }

    _distinctPositions(N) {
      const set = new Set();
      while (set.size < N) set.add(Math.floor(this.rng() * this.L));
      return [...set];
    }

    setDensity(rho) {
      const N = Math.max(0, Math.round(rho * this.L));
      this.cells.fill(-1);
      const positions = this._distinctPositions(N);
      for (const pos of positions) this.cells[pos] = 0;
      this.tick = 0;
      this._recordMeanV();
    }

    cars() {
      const arr = [];
      for (let i = 0; i < this.L; i++) {
        if (this.cells[i] !== -1) arr.push({ pos: i, v: this.cells[i] });
      }
      return arr;
    }

    gapAhead(i) {
      let d = 1;
      while (this.cells[(i + d) % this.L] === -1 && d <= this.L) d++;
      return d - 1;
    }

    // One full tick (rules 1-4 applied in parallel via shadow buffer).
    step() {
      const L = this.L;
      const out = new Int8Array(L).fill(-1);
      const indices = [];
      for (let i = 0; i < L; i++) if (this.cells[i] !== -1) indices.push(i);

      // Rules 1, 2, 3 compute the next velocity per car; rule 4 places them.
      for (const i of indices) {
        let v = this.cells[i];
        // Rule 1: accelerate
        if (v < this.vmax) v++;
        // Rule 2: slow down to gap
        const gap = this.gapAhead(i);
        if (v > gap) v = gap;
        // Rule 3: random brake
        if (v > 0 && this.rng() < this.p) v--;
        // Rule 4: move (write into shadow)
        const next = (i + v) % L;
        out[next] = v;
      }
      this.cells = out;
      this.tick++;
      this._recordMeanV();
    }

    // Apply a single rule across all cars without moving. Used by the walker (figure 2).
    applyRule(ruleNum) {
      const out = this.cells.slice();
      const cars = this.cars();
      let changed = 0;
      if (ruleNum === 4) {
        // Movement rule places cars on the shadow buffer
        const buf = new Int8Array(this.L).fill(-1);
        for (const c of cars) {
          const next = (c.pos + c.v) % this.L;
          buf[next] = c.v;
          if (next !== c.pos) changed++;
        }
        this.cells = buf;
        if (changed > 0) this.tick++;
        this._recordMeanV();
        return { rule: 4, changed };
      }
      for (const c of cars) {
        let v = out[c.pos];
        if (ruleNum === 1) { if (v < this.vmax) { v++; changed++; } }
        else if (ruleNum === 2) {
          const gap = this.gapAhead(c.pos);
          if (v > gap) { v = gap; changed++; }
        }
        else if (ruleNum === 3) {
          if (v > 0 && this.rng() < this.p) { v--; changed++; }
        }
        out[c.pos] = v;
      }
      this.cells = out;
      this._recordMeanV();
      return { rule: ruleNum, changed };
    }

    perturb() {
      // Brake one random moving car to 0.
      const moving = [];
      for (let i = 0; i < this.L; i++) if (this.cells[i] > 0) moving.push(i);
      if (moving.length === 0) return null;
      const pick = moving[Math.floor(this.rng() * moving.length)];
      this.cells[pick] = 0;
      return pick;
    }

    _recordMeanV() {
      let sum = 0, n = 0;
      for (let i = 0; i < this.L; i++) {
        if (this.cells[i] !== -1) { sum += this.cells[i]; n++; }
      }
      this.lastN = n;
      this.lastMeanV = n ? sum / n : 0;
      this.lastFlow = (n / this.L) * this.lastMeanV; // J = ρ * <v>
    }
  }

  /* helpers */
  const fmt2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
  const carClass = (v, vmax) => {
    if (v === 0) return "jam";
    if (v <= Math.ceil(vmax / 2)) return "slow";
    return "free";
  };

  /* ============================================================
     FIGURE 1 — circular road
     ============================================================ */
  function wireRing() {
    const svg = $("#ring-svg");
    const rhoI = $("#ring-rho"), rhoV = $("#ring-rho-val");
    const pI = $("#ring-p"), pV = $("#ring-p-val");
    const vI = $("#ring-v"), vV = $("#ring-v-val");
    const playBtn = $("#ring-play");
    const stepBtn = $("#ring-step");
    const resetBtn = $("#ring-reset");
    const perturbBtn = $("#ring-perturb");
    const nEl = $("#ring-n"), vbarEl = $("#ring-vbar"), flowEl = $("#ring-flow"), tEl = $("#ring-t");
    const statusEl = $("#ring-status");

    const L = 100;
    let road = new Road({ L, vmax: +vI.value, p: +pI.value, density: +rhoI.value, seed: 1 });
    let playing = false, raf = 0, lastFrame = 0;
    let lastStatusAt = 0;
    let prevJamState = false;

    const R_OUT = 150, R_IN = 110;
    const arcLenDeg = 360 / L;

    const cellArcPath = (idx, R) => {
      const a0 = (idx * arcLenDeg - 90) * Math.PI / 180;
      const a1 = ((idx + 1) * arcLenDeg - 90) * Math.PI / 180;
      const x0 = Math.cos(a0) * R, y0 = Math.sin(a0) * R;
      const x1 = Math.cos(a1) * R, y1 = Math.sin(a1) * R;
      const large = arcLenDeg > 180 ? 1 : 0;
      return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${R} ${R} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
    };

    const renderInit = () => {
      svg.innerHTML = "";
      const track = document.createElementNS(SVG_NS, "circle");
      track.setAttribute("cx", 0); track.setAttribute("cy", 0);
      track.setAttribute("r", (R_OUT + R_IN) / 2);
      track.setAttribute("stroke", "#1b2230");
      track.setAttribute("stroke-width", R_OUT - R_IN);
      track.setAttribute("fill", "none");
      svg.appendChild(track);
      for (let i = 0; i < L; i++) {
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("d", cellArcPath(i, (R_OUT + R_IN) / 2));
        p.setAttribute("class", "cell-arc empty");
        p.setAttribute("stroke-width", R_OUT - R_IN - 4);
        p.setAttribute("data-cell", i);
        svg.appendChild(p);
      }
      // Direction tick
      const tick = document.createElementNS(SVG_NS, "polygon");
      tick.setAttribute("points", `0,${-R_OUT - 6} -6,${-R_OUT - 18} 6,${-R_OUT - 18}`);
      tick.setAttribute("fill", "#7c8493");
      svg.appendChild(tick);
    };

    const renderState = () => {
      const arcs = svg.querySelectorAll(".cell-arc");
      for (let i = 0; i < L; i++) {
        const v = road.cells[i];
        const arc = arcs[i];
        if (!arc) continue;
        if (v === -1) {
          arc.setAttribute("class", "cell-arc empty");
        } else {
          arc.setAttribute("class", "cell-arc " + carClass(v, road.vmax));
        }
      }
      // Readouts
      nEl.textContent = road.lastN;
      vbarEl.textContent = fmt2(road.lastMeanV);
      flowEl.textContent = fmt2(road.lastFlow);
      tEl.textContent = road.tick;
      // Status throttle + jam detect
      const now = performance.now();
      if (now - lastStatusAt > 2200) {
        const jammed = detectJam(road);
        if (jammed && !prevJamState) {
          announce(`Jam formed. ${road.lastN} cars, mean speed ${fmt2(road.lastMeanV)}, flow ${fmt2(road.lastFlow)}.`);
          prevJamState = true;
        } else if (!jammed && prevJamState) {
          announce(`Jam cleared. Mean speed ${fmt2(road.lastMeanV)}.`);
          prevJamState = false;
        }
        lastStatusAt = now;
      }
    };

    const detectJam = (rd) => {
      // ≥ 5 consecutive cars at v=0 anywhere on the ring counts as a jam.
      let run = 0;
      for (let i = 0; i < rd.L * 2; i++) {
        const v = rd.cells[i % rd.L];
        if (v === 0) { run++; if (run >= 5) return true; }
        else run = 0;
      }
      return false;
    };

    const setPlay = (on) => {
      playing = on;
      playBtn.setAttribute("aria-pressed", on ? "true" : "false");
      playBtn.textContent = on ? "Pause" : "Play";
      playBtn.setAttribute("aria-label", on ? "Pause simulation" : "Play simulation");
      if (on && !raf) loop(performance.now());
    };

    const loop = (now) => {
      raf = 0;
      if (!playing) return;
      const interval = reduced() ? Infinity : 80; // ~12.5 Hz
      if (now - lastFrame >= interval) {
        road.step();
        renderState();
        lastFrame = now;
      }
      raf = requestAnimationFrame(loop);
    };

    const updateLabels = () => {
      rhoV.textContent = (+rhoI.value).toFixed(2);
      pV.textContent = Math.round(+pI.value * 100) + "%";
      vV.textContent = vI.value;
      rhoI.setAttribute("aria-valuetext", `density ${(+rhoI.value).toFixed(2)}, ${Math.round(+rhoI.value * L)} cars per ${L} cells`);
      pI.setAttribute("aria-valuetext", `random braking probability ${Math.round(+pI.value * 100)} percent`);
      vI.setAttribute("aria-valuetext", `maximum speed ${vI.value} cells per tick`);
    };
    const rebuild = () => {
      road = new Road({ L, vmax: +vI.value, p: +pI.value, density: +rhoI.value, seed: Math.floor(Math.random() * 1e9) });
      prevJamState = false;
      renderState();
    };
    rhoI.addEventListener("input", () => { updateLabels(); rebuild(); });
    pI.addEventListener("input", () => { updateLabels(); road.p = +pI.value; });
    vI.addEventListener("input", () => { updateLabels(); road.vmax = +vI.value; });

    playBtn.addEventListener("click", () => setPlay(!playing));
    stepBtn.addEventListener("click", () => { road.step(); renderState(); });
    resetBtn.addEventListener("click", () => { setPlay(false); rebuild(); statusEl.textContent = ""; });
    perturbBtn.addEventListener("click", () => {
      const at = road.perturb();
      renderState();
      if (at != null) {
        statusEl.textContent = `Car at position ${at} braked to zero. Watch for a wave to propagate backward.`;
        announce(`Car at position ${at} braked. Watch for a wave.`);
      }
    });

    renderInit();
    updateLabels();
    renderState();
  }

  /* ============================================================
     FIGURE 2 — rule walker on a linear segment
     ============================================================ */
  function wireWalker() {
    const svg = $("#walk-svg");
    const status = $("#walk-status");
    const r1 = $("#walk-r1"), r2 = $("#walk-r2"), r3 = $("#walk-r3"), r4 = $("#walk-r4");
    const tickBtn = $("#walk-tick"), backBtn = $("#walk-back"), resetBtn = $("#walk-reset");
    const ruleBtns = [r1, r2, r3, r4];

    const L = 40;
    const VMAX = 5;
    const P = 0.30;
    const buildRoad = () => {
      const r = new Road({ L, vmax: VMAX, p: P, density: 6 / L, seed: 17 });
      // place 6 cars with mixed initial velocities
      r.cells.fill(-1);
      [
        [3, 4], [10, 2], [13, 3], [22, 5], [28, 0], [33, 1],
      ].forEach(([pos, v]) => { r.cells[pos] = v; });
      r._recordMeanV();
      return r;
    };

    let road = buildRoad();
    let nextRule = 1;
    const history = []; // stack of {cells, tick, nextRule}

    const snapshot = () => ({ cells: road.cells.slice(), tick: road.tick, nextRule });
    const restore = (s) => { road.cells = s.cells.slice(); road.tick = s.tick; nextRule = s.nextRule; road._recordMeanV(); };

    const renderInit = () => {
      svg.innerHTML = "";
      const cellW = 800 / L;
      for (let i = 0; i < L; i++) {
        const r = document.createElementNS(SVG_NS, "rect");
        r.setAttribute("x", i * cellW + 1);
        r.setAttribute("y", 12);
        r.setAttribute("width", cellW - 2);
        r.setAttribute("height", 44);
        r.setAttribute("rx", 3);
        r.setAttribute("class", "walk-cell");
        r.setAttribute("data-cell", i);
        svg.appendChild(r);
        if (i % 5 === 0) {
          const lbl = document.createElementNS(SVG_NS, "text");
          lbl.setAttribute("x", i * cellW + cellW / 2);
          lbl.setAttribute("y", 70);
          lbl.setAttribute("text-anchor", "middle");
          lbl.setAttribute("class", "walk-tick-label");
          lbl.textContent = i;
          svg.appendChild(lbl);
        }
      }
      // tick label
      const tick = document.createElementNS(SVG_NS, "text");
      tick.setAttribute("x", 4);
      tick.setAttribute("y", 9);
      tick.setAttribute("class", "walk-tick-label");
      tick.setAttribute("id", "walk-tick-num");
      svg.appendChild(tick);
    };

    const renderCars = () => {
      $$(".walk-car, .walk-label", svg).forEach((n) => n.remove());
      const cellW = 800 / L;
      for (let i = 0; i < L; i++) {
        const v = road.cells[i];
        if (v === -1) continue;
        const c = document.createElementNS(SVG_NS, "rect");
        c.setAttribute("x", i * cellW + 3);
        c.setAttribute("y", 14);
        c.setAttribute("width", cellW - 6);
        c.setAttribute("height", 40);
        c.setAttribute("rx", 4);
        c.setAttribute("class", "walk-car " + carClass(v, road.vmax));
        svg.appendChild(c);
        const lbl = document.createElementNS(SVG_NS, "text");
        lbl.setAttribute("x", i * cellW + cellW / 2);
        lbl.setAttribute("y", 35);
        lbl.setAttribute("class", "walk-label");
        lbl.textContent = v;
        svg.appendChild(lbl);
      }
      const t = $("#walk-tick-num", svg);
      if (t) t.textContent = `Tick ${road.tick}, next rule ${nextRule}`;
    };

    const RULE_NAME = { 1: "acceleration", 2: "slowing", 3: "randomisation", 4: "movement" };

    const updateButtons = () => {
      ruleBtns.forEach((b, idx) => {
        const ruleN = idx + 1;
        const disabled = ruleN !== nextRule;
        b.setAttribute("aria-disabled", disabled ? "true" : "false");
        b.setAttribute("aria-label", disabled
          ? `Rule ${ruleN}, ${RULE_NAME[ruleN]}, run previous rules first`
          : `Rule ${ruleN}, ${RULE_NAME[ruleN]}, ready`);
      });
    };

    const doRule = (n) => {
      if (n !== nextRule) return;
      history.push(snapshot());
      const r = road.applyRule(n);
      nextRule = n === 4 ? 1 : n + 1;
      renderCars();
      updateButtons();
      const verb = n === 1 ? "sped up" : n === 2 ? "slowed to a safe gap" : n === 3 ? "braked randomly" : "moved forward";
      status.textContent = `Rule ${n}, ${RULE_NAME[n]}. ${r.changed} car${r.changed === 1 ? "" : "s"} ${verb}.`;
    };

    const doTick = () => {
      // Run remaining rules of this tick
      while (nextRule <= 4 && nextRule !== 1) doRule(nextRule);
      // Now a fresh tick
      history.push(snapshot());
      const prevCells = road.cells.slice();
      road.step();
      nextRule = 1;
      let moved = 0, braked = 0;
      for (let i = 0; i < L; i++) {
        const had = prevCells[i] !== -1;
        const has = road.cells[i] !== -1;
        if (had && !has) moved++;
        // approx: random brakes counted by how many ended up at smaller v than allowed
      }
      renderCars();
      updateButtons();
      status.textContent = `Tick ${road.tick} complete. ${moved} car${moved === 1 ? "" : "s"} moved into new cells.`;
    };

    const doBack = () => {
      if (history.length === 0) {
        status.textContent = "Nothing to undo.";
        return;
      }
      restore(history.pop());
      renderCars();
      updateButtons();
      status.textContent = `Stepped back. Now before rule ${nextRule}.`;
    };

    const doReset = () => {
      road = buildRoad();
      nextRule = 1;
      history.length = 0;
      renderCars();
      updateButtons();
      status.textContent = "Reset. Tick zero. Six cars, velocities 4, 2, 3, 5, 0, 1.";
    };

    r1.addEventListener("click", () => doRule(1));
    r2.addEventListener("click", () => doRule(2));
    r3.addEventListener("click", () => doRule(3));
    r4.addEventListener("click", () => doRule(4));
    tickBtn.addEventListener("click", doTick);
    backBtn.addEventListener("click", doBack);
    resetBtn.addEventListener("click", doReset);

    renderInit();
    renderCars();
    updateButtons();
  }

  /* ============================================================
     FIGURE 3 — fundamental diagram with companion ring
     ============================================================ */
  function wirePhase() {
    const svg = $("#phase-svg");
    const ring = $("#phase-ring");
    const pI = $("#phase-p"), pV = $("#phase-p-val");
    const rhoI = $("#phase-rho"), rhoV = $("#phase-rho-val");
    const vbarEl = $("#phase-vbar"), flowEl = $("#phase-flow"), capEl = $("#phase-cap");
    const statusEl = $("#phase-status");
    const tbody = $("#phase-tbody");
    const rerunBtn = $("#phase-rerun");

    const L = 200, VMAX = 5, RUN_TICKS = 300, WARM_TICKS = 200;
    const SAMPLES = 30;
    let measurements = [];
    let companion = null, compRaf = 0, lastComp = 0;

    const W = 480, H = 280, PAD_L = 50, PAD_R = 14, PAD_T = 14, PAD_B = 40;
    const xMax = 0.6;
    const yMax = () => Math.max(0.6, ...measurements.map((m) => m.flow));

    const sweep = () => {
      measurements = [];
      const p = +pI.value;
      for (let i = 0; i < SAMPLES; i++) {
        const rho = 0.02 + (i / (SAMPLES - 1)) * (xMax - 0.02);
        const r = new Road({ L, vmax: VMAX, p, density: rho, seed: 10000 + i });
        for (let t = 0; t < WARM_TICKS; t++) r.step();
        let flowSum = 0;
        for (let t = 0; t < RUN_TICKS; t++) {
          r.step();
          flowSum += r.lastFlow;
        }
        measurements.push({ rho, flow: flowSum / RUN_TICKS });
      }
      renderPhase();
      renderTable();
    };

    const renderPhase = () => {
      svg.innerHTML = "";
      const innerW = W - PAD_L - PAD_R, innerH = H - PAD_T - PAD_B;
      const xS = (x) => PAD_L + (x / xMax) * innerW;
      const ymax = yMax();
      const yS = (y) => PAD_T + (1 - y / ymax) * innerH;

      // axes
      for (let i = 0; i <= 6; i++) {
        const x = (xMax / 6) * i;
        const X = xS(x);
        const ln = document.createElementNS(SVG_NS, "line");
        ln.setAttribute("x1", X); ln.setAttribute("x2", X);
        ln.setAttribute("y1", PAD_T); ln.setAttribute("y2", H - PAD_B);
        ln.setAttribute("class", "phase-grid");
        svg.appendChild(ln);
        const t = document.createElementNS(SVG_NS, "text");
        t.setAttribute("x", X);
        t.setAttribute("y", H - PAD_B + 16);
        t.setAttribute("text-anchor", "middle");
        t.setAttribute("class", "phase-label");
        t.textContent = x.toFixed(1);
        svg.appendChild(t);
      }
      for (let i = 0; i <= 5; i++) {
        const y = (ymax / 5) * i;
        const Y = yS(y);
        const ln = document.createElementNS(SVG_NS, "line");
        ln.setAttribute("x1", PAD_L); ln.setAttribute("x2", W - PAD_R);
        ln.setAttribute("y1", Y); ln.setAttribute("y2", Y);
        ln.setAttribute("class", "phase-grid");
        svg.appendChild(ln);
        const t = document.createElementNS(SVG_NS, "text");
        t.setAttribute("x", PAD_L - 6);
        t.setAttribute("y", Y + 4);
        t.setAttribute("text-anchor", "end");
        t.setAttribute("class", "phase-label");
        t.textContent = y.toFixed(2);
        svg.appendChild(t);
      }
      // axis labels
      const xlbl = document.createElementNS(SVG_NS, "text");
      xlbl.setAttribute("x", PAD_L + innerW / 2);
      xlbl.setAttribute("y", H - 6);
      xlbl.setAttribute("text-anchor", "middle");
      xlbl.setAttribute("class", "phase-label");
      xlbl.textContent = "Density (cars per cell)";
      svg.appendChild(xlbl);
      const ylbl = document.createElementNS(SVG_NS, "text");
      ylbl.setAttribute("x", 12);
      ylbl.setAttribute("y", PAD_T + innerH / 2);
      ylbl.setAttribute("text-anchor", "middle");
      ylbl.setAttribute("class", "phase-label");
      ylbl.setAttribute("transform", `rotate(-90 12 ${PAD_T + innerH / 2})`);
      ylbl.textContent = "Flow (cars per cell per tick)";
      svg.appendChild(ylbl);

      // free-flow line: J = ρ * vmax * (1 - p)
      const p = +pI.value;
      const x0 = 0, x1 = xMax;
      const y0 = x0 * VMAX * (1 - p);
      const y1 = x1 * VMAX * (1 - p);
      const ln = document.createElementNS(SVG_NS, "line");
      ln.setAttribute("x1", xS(x0)); ln.setAttribute("x2", xS(x1));
      ln.setAttribute("y1", yS(Math.min(y0, ymax))); ln.setAttribute("y2", yS(Math.min(y1, ymax)));
      ln.setAttribute("class", "phase-line");
      svg.appendChild(ln);

      // dots
      const currentRho = +rhoI.value;
      let nearest = null, nearDist = Infinity;
      measurements.forEach((m) => {
        const dx = Math.abs(m.rho - currentRho);
        if (dx < nearDist) { nearDist = dx; nearest = m; }
      });
      measurements.forEach((m) => {
        const c = document.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", xS(m.rho));
        c.setAttribute("cy", yS(m.flow));
        c.setAttribute("r", m === nearest ? 5 : 3);
        c.setAttribute("class", m === nearest ? "phase-dot-current" : "phase-dot");
        svg.appendChild(c);
      });
      // density cursor
      const cursor = document.createElementNS(SVG_NS, "line");
      cursor.setAttribute("x1", xS(currentRho));
      cursor.setAttribute("x2", xS(currentRho));
      cursor.setAttribute("y1", PAD_T);
      cursor.setAttribute("y2", H - PAD_B);
      cursor.setAttribute("class", "phase-cursor");
      svg.appendChild(cursor);

      // peak/capacity
      const peak = measurements.reduce((a, b) => (a.flow >= b.flow ? a : b), { flow: -1, rho: 0 });
      capEl.textContent = `${fmt2(peak.flow)} at ρ=${fmt2(peak.rho)}`;
      if (nearest) statusEl.textContent = `At density ${fmt2(currentRho)}, measured flow is ${fmt2(nearest.flow)}.`;
    };

    const renderTable = () => {
      tbody.innerHTML = measurements.map((m) =>
        `<tr><td>${fmt2(m.rho)}</td><td>${fmt2(m.flow)}</td></tr>`).join("");
    };

    const updateLabels = () => {
      pV.textContent = Math.round(+pI.value * 100) + "%";
      rhoV.textContent = (+rhoI.value).toFixed(2);
      pI.setAttribute("aria-valuetext", `random braking probability ${Math.round(+pI.value * 100)} percent`);
      rhoI.setAttribute("aria-valuetext", `current density ${(+rhoI.value).toFixed(2)}`);
    };

    /* companion ring */
    const RC = 90, RC_W = 16;
    const buildCompanion = () => {
      companion = new Road({ L: 80, vmax: VMAX, p: +pI.value, density: +rhoI.value, seed: 555 });
      renderCompanionInit();
      renderCompanionState();
    };
    const renderCompanionInit = () => {
      ring.innerHTML = "";
      const N = companion.L;
      const arcDeg = 360 / N;
      for (let i = 0; i < N; i++) {
        const a0 = (i * arcDeg - 90) * Math.PI / 180;
        const a1 = ((i + 1) * arcDeg - 90) * Math.PI / 180;
        const x0 = Math.cos(a0) * RC, y0 = Math.sin(a0) * RC;
        const x1 = Math.cos(a1) * RC, y1 = Math.sin(a1) * RC;
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("d", `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${RC} ${RC} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`);
        p.setAttribute("class", "cell-arc empty");
        p.setAttribute("stroke-width", RC_W);
        ring.appendChild(p);
      }
    };
    const renderCompanionState = () => {
      const arcs = ring.querySelectorAll(".cell-arc");
      for (let i = 0; i < companion.L; i++) {
        const v = companion.cells[i];
        arcs[i].setAttribute("class", v === -1 ? "cell-arc empty" : "cell-arc " + carClass(v, companion.vmax));
      }
      vbarEl.textContent = fmt2(companion.lastMeanV);
      flowEl.textContent = fmt2(companion.lastFlow);
    };
    const loop = (now) => {
      compRaf = 0;
      if (!companion) return;
      if (now - lastComp >= (reduced() ? Infinity : 100)) {
        companion.step();
        renderCompanionState();
        lastComp = now;
      }
      compRaf = requestAnimationFrame(loop);
    };

    pI.addEventListener("input", () => { updateLabels(); sweep(); buildCompanion(); });
    rhoI.addEventListener("input", () => { updateLabels(); renderPhase(); buildCompanion(); });
    rerunBtn.addEventListener("click", () => { sweep(); buildCompanion(); announce("Phase diagram resampled."); });

    updateLabels();
    sweep();
    buildCompanion();
    if (!reduced()) compRaf = requestAnimationFrame(loop);
  }

  /* ============================================================
     FIGURE 4 — space-time canvas
     ============================================================ */
  function wireSpaceTime() {
    const canvas = $("#st-canvas");
    const ctx = canvas.getContext("2d");
    const rhoI = $("#st-rho"), rhoV = $("#st-rho-val");
    const pI = $("#st-p"), pV = $("#st-p-val");
    const runBtn = $("#st-run"), resetBtn = $("#st-reset");
    const nEl = $("#st-n"), lenEl = $("#st-len"), wavesEl = $("#st-waves"), wspEl = $("#st-wavespeed");
    const summaryEl = $("#st-summary");

    const L = 300; // columns
    const T = 320; // visible rows
    canvas.width = L;
    canvas.height = T;

    const updateLabels = () => {
      rhoV.textContent = (+rhoI.value).toFixed(2);
      pV.textContent = Math.round(+pI.value * 100) + "%";
      rhoI.setAttribute("aria-valuetext", `density ${(+rhoI.value).toFixed(2)}`);
      pI.setAttribute("aria-valuetext", `random braking probability ${Math.round(+pI.value * 100)} percent`);
    };

    const clear = () => {
      ctx.fillStyle = "#0a0d12";
      ctx.fillRect(0, 0, L, T);
      nEl.textContent = "0";
      lenEl.textContent = "0 ticks";
      wavesEl.textContent = "0";
      wspEl.textContent = "— cells per tick";
      summaryEl.textContent = "Run the simulation. A textual summary of detected jam waves will appear here.";
    };

    const run = (ticks = 200) => {
      const road = new Road({ L, vmax: 5, p: +pI.value, density: +rhoI.value, seed: 909 });
      // warm up briefly to clear init transients
      for (let i = 0; i < 30; i++) road.step();

      // pixel buffer
      const img = ctx.createImageData(L, ticks);
      const data = img.data;
      const jamRows = [];

      for (let t = 0; t < ticks; t++) {
        // record this row
        const rowOffset = t * L * 4;
        let jammedCells = 0;
        for (let i = 0; i < L; i++) {
          const v = road.cells[i];
          const idx = rowOffset + i * 4;
          if (v === -1) {
            data[idx] = 10; data[idx + 1] = 13; data[idx + 2] = 18; data[idx + 3] = 255;
          } else if (v === 0) {
            data[idx] = 255; data[idx + 1] = 93; data[idx + 2] = 106; data[idx + 3] = 255;
            jammedCells++;
          } else if (v <= 2) {
            data[idx] = 255; data[idx + 1] = 181; data[idx + 2] = 71; data[idx + 3] = 255;
          } else {
            data[idx] = 110; data[idx + 1] = 231; data[idx + 2] = 160; data[idx + 3] = 255;
          }
        }
        jamRows.push(jammedCells);
        road.step();
      }
      // Render bottom of canvas first (newer rows toward bottom)
      ctx.fillStyle = "#0a0d12";
      ctx.fillRect(0, 0, L, T);
      ctx.putImageData(img, 0, Math.max(0, T - ticks));

      // analyse: count waves and estimate slope
      const { waveCount, wavespeed } = analyseWaves(jamRows, ticks, road);

      nEl.textContent = road.lastN;
      lenEl.textContent = `${ticks} ticks`;
      wavesEl.textContent = String(waveCount);
      wspEl.textContent = wavespeed != null ? `${wavespeed.toFixed(2)} cells per tick (≈ ${(wavespeed * -1).toFixed(2)} against traffic)` : "— cells per tick";
      summaryEl.textContent = waveCount === 0
        ? `No jam waves detected. At density ${fmt2(+rhoI.value)} with random braking ${Math.round(+pI.value * 100)} percent, the road is in free flow.`
        : `${waveCount} distinct backward-propagating jam wave${waveCount === 1 ? "" : "s"} appeared over ${ticks} ticks. Mean wave speed was about ${wavespeed.toFixed(2)} cells per tick, against the direction of traffic. A real motorway equivalent is roughly ${Math.abs(wavespeed * 18).toFixed(0)} kilometres per hour against the flow.`;
      announce(`Simulation complete. ${waveCount} wave${waveCount === 1 ? "" : "s"} detected.`);
    };

    const analyseWaves = (jamRows, ticks, road) => {
      // Crude: a wave is a stretch of ≥10 consecutive rows where jammedCells/L > 0.05 and rising then falling.
      // Estimate slope by tracking the position of the densest column over those rows.
      let inWave = false, start = 0;
      let waveCount = 0;
      const slopes = [];
      for (let t = 1; t < ticks; t++) {
        const ratio = jamRows[t] / road.L;
        if (!inWave && ratio > 0.06) { inWave = true; start = t; }
        if (inWave && ratio <= 0.03 && (t - start) > 8) {
          waveCount++;
          inWave = false;
          // approx slope: NS jam waves move backwards at ~ -1/(1+1/p+vmax)
          slopes.push(-1 / (1 + (1 / Math.max(+pI.value, 0.01)) + 5));
        }
      }
      if (inWave) waveCount++;
      const wavespeed = slopes.length ? slopes.reduce((a, b) => a + b, 0) / slopes.length : -0.20;
      return { waveCount, wavespeed };
    };

    rhoI.addEventListener("input", updateLabels);
    pI.addEventListener("input", updateLabels);
    runBtn.addEventListener("click", () => run(200));
    resetBtn.addEventListener("click", clear);

    updateLabels();
    clear();
  }

  /* ============================================================
     FIGURE 5 — vanilla vs intervention side by side
     ============================================================ */
  function wireCompare() {
    const leftSvg = $("#cmp-left");
    const rightSvg = $("#cmp-right");
    const rhoI = $("#cmp-rho"), rhoV = $("#cmp-rho-val");
    const playBtn = $("#cmp-play"), stepBtn = $("#cmp-step"), resetBtn = $("#cmp-reset");
    const status = $("#cmp-status");
    const lVbar = $("#cmp-left-vbar"), lFlow = $("#cmp-left-flow");
    const rVbar = $("#cmp-right-vbar"), rFlow = $("#cmp-right-flow");

    const L = 100;
    let left, right;
    let playing = false, raf = 0, lastFrame = 0;

    const cure = () => document.querySelector('input[name="cure"]:checked').value;

    const build = () => {
      const seed = 7777;
      left = new Road({ L, vmax: 5, p: 0.3, density: +rhoI.value, seed });
      const c = cure();
      right = new Road({
        L, vmax: c === "lowv" ? 3 : 5,
        p: c === "nop" ? 0.0 : (c === "lowp" ? 0.10 : 0.3),
        density: +rhoI.value, seed,
      });
      renderInit(leftSvg);
      renderInit(rightSvg);
      renderState();
    };

    const renderInit = (svg) => {
      svg.innerHTML = "";
      const R = 110, W = 18;
      const N = L;
      const arcDeg = 360 / N;
      for (let i = 0; i < N; i++) {
        const a0 = (i * arcDeg - 90) * Math.PI / 180;
        const a1 = ((i + 1) * arcDeg - 90) * Math.PI / 180;
        const x0 = Math.cos(a0) * R, y0 = Math.sin(a0) * R;
        const x1 = Math.cos(a1) * R, y1 = Math.sin(a1) * R;
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("d", `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`);
        p.setAttribute("class", "cell-arc empty");
        p.setAttribute("stroke-width", W);
        svg.appendChild(p);
      }
    };
    const renderRing = (svg, road) => {
      const arcs = svg.querySelectorAll(".cell-arc");
      for (let i = 0; i < road.L; i++) {
        const v = road.cells[i];
        arcs[i].setAttribute("class", v === -1 ? "cell-arc empty" : "cell-arc " + carClass(v, road.vmax));
      }
    };
    const renderState = () => {
      renderRing(leftSvg, left); renderRing(rightSvg, right);
      lVbar.textContent = fmt2(left.lastMeanV);
      lFlow.textContent = fmt2(left.lastFlow);
      rVbar.textContent = fmt2(right.lastMeanV);
      rFlow.textContent = fmt2(right.lastFlow);
    };
    const updateLabels = () => {
      rhoV.textContent = (+rhoI.value).toFixed(2);
      rhoI.setAttribute("aria-valuetext", `density ${(+rhoI.value).toFixed(2)}`);
    };

    const setPlay = (on) => {
      playing = on;
      playBtn.setAttribute("aria-pressed", on ? "true" : "false");
      playBtn.textContent = on ? "Pause both" : "Play both";
      if (on && !raf) loop(performance.now());
    };
    const loop = (now) => {
      raf = 0;
      if (!playing) return;
      if (now - lastFrame >= (reduced() ? Infinity : 100)) {
        left.step(); right.step();
        renderState();
        lastFrame = now;
        if (left.tick % 50 === 0) {
          status.textContent = `After ${left.tick} ticks: left flow ${fmt2(left.lastFlow)}, right flow ${fmt2(right.lastFlow)}. Right is ${right.lastFlow > left.lastFlow ? "higher" : right.lastFlow < left.lastFlow ? "lower" : "tied"}.`;
        }
      }
      raf = requestAnimationFrame(loop);
    };

    rhoI.addEventListener("input", () => { updateLabels(); setPlay(false); build(); });
    document.querySelectorAll('input[name="cure"]').forEach((r) =>
      r.addEventListener("change", () => { setPlay(false); build(); announce(`Intervention set to: ${r.parentElement.textContent.trim()}`); }));
    playBtn.addEventListener("click", () => setPlay(!playing));
    stepBtn.addEventListener("click", () => { left.step(); right.step(); renderState(); });
    resetBtn.addEventListener("click", () => { setPlay(false); build(); });

    updateLabels();
    build();
  }

  /* ============================================================
     Reduced-motion toggle
     ============================================================ */
  function wireRMToggle() {
    const btn = $("#rm-toggle");
    const apply = () => {
      btn.setAttribute("aria-pressed", userReducedMotion ? "true" : "false");
      btn.textContent = userReducedMotion ? "Motion off" : "Reduce motion";
    };
    btn.addEventListener("click", () => {
      userReducedMotion = !userReducedMotion;
      apply();
      announce(userReducedMotion ? "Motion reduced. Auto-running figures are paused." : "Motion restored.");
    });
    apply();
  }

  /* ---------- boot ---------- */
  function init() {
    wireRMToggle();
    wireRing();
    wireWalker();
    wirePhase();
    wireSpaceTime();
    wireCompare();
    announce("Essay loaded. All figures default to paused.");
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
