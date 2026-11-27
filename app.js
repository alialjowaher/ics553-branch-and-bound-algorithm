/* Branch and Bound Lab: user interface. Needs engine.js loaded first. */
(() => {
  "use strict";
  const E = window.BBEngine;
  const INF = Infinity;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const NS = "http://www.w3.org/2000/svg";
  const fmt = (v) => (v === INF ? "∞" : String(v));
  const city = (i) => String(i + 1);
  const edgeTxt = (e) => "(" + city(e[0]) + "," + city(e[1]) + ")";

  function svgEl(tag, attrs, parent) {
    const el = document.createElementNS(NS, tag);
    for (const k in attrs || {}) el.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(el);
    return el;
  }
  function h(tag, attrs, text) {
    const el = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === "class") el.className = attrs[k];
      else el.setAttribute(k, attrs[k]);
    }
    if (text !== undefined) el.textContent = text;
    return el;
  }

  /* =========================================================
   * Tabs
   * ======================================================= */
  const tabs = $$(".tabs [role=tab]");
  const tabByHash = { "#tsp": 0, "#strategies": 1, "#quiz": 2 };
  function selectTab(btn, updateHash) {
    tabs.forEach((b) => {
      const on = b === btn;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      $("#" + b.getAttribute("aria-controls")).hidden = !on;
    });
    stopPlay();
    stopStratPlay();
    if (updateHash) history.replaceState(null, "", Object.keys(tabByHash)[tabs.indexOf(btn)]);
  }
  tabs.forEach((b, i) => {
    b.addEventListener("click", () => selectTab(b, true));
    b.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const j = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      tabs[j].focus();
      selectTab(tabs[j], true);
      e.preventDefault();
    });
  });

  /* =========================================================
   * TSP lab
   * ======================================================= */
  const S = {
    instance: "book", A: E.BOOK, seed: 7, rule: "book", strategy: "LC",
    res: null, i: 0, prevI: -1, playing: false, timer: null, speed: 1, inspect: null, lastU: INF,
  };
  const PHASE = { setup: "Setup", bound: "Bound", branch: "Branch", select: "Select", prune: "Prune", solution: "New best", done: "Done" };
  const LIVE_KIND = { LC: "min-heap, smallest bound first", FIFO: "queue, oldest first", LIFO: "stack, top first" };
  const scrub = $("#scrub");
  let treeEls = null;
  let G = null;

  function run() {
    stopPlay();
    const opts = { strategy: S.strategy };
    if (S.instance === "book") {
      opts.bookNotes = E.BOOK_NOTES;
      if (S.rule === "book") opts.script = E.BOOK_SCRIPT;
    }
    S.res = E.solveTSP(S.A, opts);
    S.prevI = -1;
    S.lastU = INF;
    buildTree();
    buildGraph();
    scrub.max = String(S.res.steps.length - 1);
    $("#live-kind").textContent = LIVE_KIND[S.strategy];
    go(0);
  }

  function go(i) {
    const steps = S.res.steps;
    i = Math.max(0, Math.min(steps.length - 1, i));
    const forward = i === S.prevI + 1;
    const st = steps[i];
    S.i = i;
    S.inspect = null;
    $("#uninspect").hidden = true;
    renderNarration(st, i, steps.length);
    renderMatrix(st.matrix, forward);
    renderTree(st);
    renderLive(st, forward);
    renderGraph(st.graph, forward);
    scrub.value = String(i);
    $("#counter").textContent = i + 1 + " / " + steps.length;
    $("#prev").disabled = $("#first").disabled = i === 0;
    $("#next").disabled = $("#last").disabled = i === steps.length - 1;
    S.prevI = i;
  }

  function renderNarration(st, i, total) {
    const ph = $("#phase");
    ph.textContent = PHASE[st.phase] || st.phase;
    ph.dataset.p = st.phase;
    $("#step-no").textContent = "Step " + (i + 1) + " of " + total;
    $("#step-title").textContent = st.title;
    $("#step-text").innerHTML = st.text;
    const nar = $("#tab-tsp .narration");
    nar.classList.remove("enter");
    void nar.offsetWidth;
    nar.classList.add("enter");
  }

  // ---------- matrix ----------
  function renderMatrix(v, animate) {
    $("#matrix-title").textContent = v.title;
    const t = $("#matrix");
    t.innerHTML = "";
    const hasRow = Object.keys(v.rowNotes || {}).length > 0;
    const hasCol = Object.keys(v.colNotes || {}).length > 0;
    const thead = t.createTHead();
    const hr = thead.insertRow();
    hr.appendChild(h("th", { "aria-hidden": "true" }));
    v.cols.forEach((c) => hr.appendChild(h("th", { scope: "col", title: "to city " + city(c) }, city(c))));
    if (hasRow) hr.appendChild(h("th", { "aria-hidden": "true" }));
    const tb = t.createTBody();
    const del = (arr, x) => (arr || []).includes(x);
    v.rows.forEach((r) => {
      const tr = tb.insertRow();
      tr.appendChild(h("th", { scope: "row", title: "from city " + city(r) }, city(r)));
      v.cols.forEach((c) => {
        const k = r + "," + c;
        const val = v.m[r][c];
        const td = h("td", { class: "cell" }, fmt(val));
        if (val === INF) td.classList.add("inf");
        const cl = v.cls && v.cls[k];
        if (cl) td.classList.add(cl);
        if (animate && v.flash && v.flash.includes(k) && !cl) td.classList.add("flash");
        if (del(v.delRows, r)) td.classList.add("del-row");
        if (del(v.delCols, c)) td.classList.add("del-col");
        if (v.penal && v.penal[k] !== undefined) {
          const b = h("span", { class: "pen", title: "penalty" }, fmt(v.penal[k]));
          td.appendChild(b);
        }
        td.setAttribute("aria-label", "from " + city(r) + " to " + city(c) + ": " + fmt(val));
        tr.appendChild(td);
      });
      if (hasRow) tr.appendChild(h("td", { class: "note" }, v.rowNotes[r] || ""));
    });
    if (hasCol) {
      const tf = t.createTFoot().insertRow();
      tf.appendChild(h("th"));
      v.cols.forEach((c) => tf.appendChild(h("td", { class: "note" }, v.colNotes[c] || "")));
      if (hasRow) tf.appendChild(h("td"));
    }
  }

  function inspect(id) {
    const x = S.res.nodes[id];
    const st = S.res.steps[S.i];
    if (!st.tree.some((t) => t.id === id)) return;
    stopPlay();
    S.inspect = id;
    const rn = {}, cn = {};
    Object.keys(x.rowNotes || {}).forEach((r) => (rn[r] = "−" + x.rowNotes[r]));
    Object.keys(x.colNotes || {}).forEach((c) => (cn[c] = "−" + x.colNotes[c]));
    const cls = {};
    (x.finalEdges || []).forEach((e) => (cls[e[0] + "," + e[1]] = "tour"));
    const what = x.edge ? (x.inc ? ", includes " : ", excludes ") + edgeTxt(x.edge) : ", the root";
    renderMatrix({ title: "Node " + x.label + what + ", bound " + fmt(x.bound), rows: x.rows, cols: x.cols, m: x.m, cls, penal: {}, rowNotes: rn, colNotes: cn }, false);
    $("#uninspect").hidden = false;
    renderTree(st);
  }
  $("#uninspect").addEventListener("click", () => go(S.i));

  // ---------- tree ----------
  function buildTree() {
    const svg = $("#tree");
    svg.innerHTML = "";
    const nodes = S.res.nodes;
    const kids = nodes.map(() => []);
    nodes.forEach((n) => { if (n.parent !== null) kids[n.parent].push(n.id); });
    kids.forEach((k) => k.sort((a, b) => (nodes[b].inc ? 1 : 0) - (nodes[a].inc ? 1 : 0) || a - b));
    const pos = [];
    let leaf = 0;
    (function place(id, d) {
      if (!kids[id].length) { pos[id] = { x: leaf++, d }; return; }
      kids[id].forEach((c) => place(c, d + 1));
      pos[id] = { x: (pos[kids[id][0]].x + pos[kids[id][kids[id].length - 1]].x) / 2, d };
    })(0, 0);
    const DX = 86, DY = 86, W = 64, H = 46;
    const P = pos.map((p) => ({ x: p.x * DX, y: p.d * DY }));
    const xs = P.map((p) => p.x), ys = P.map((p) => p.y);
    const minX = Math.min(...xs) - W / 2 - 46, maxX = Math.max(...xs) + W / 2 + 46;
    const top = -H / 2 - 14, bottom = Math.max(...ys) + H / 2 + 30;
    svg.setAttribute("viewBox", `${minX} ${top} ${maxX - minX} ${bottom - top}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMin meet");
    const gE = svgEl("g", {}, svg), gN = svgEl("g", {}, svg);
    treeEls = { nodes: [], edges: [] };
    nodes.forEach((n) => {
      if (n.parent !== null) {
        const p = P[n.parent], c = P[n.id];
        const x1 = p.x, y1 = p.y + H / 2, x2 = c.x, y2 = c.y - H / 2;
        const g = svgEl("g", { class: "tedge absent" + (n.inc ? " inc" : "") }, gE);
        svgEl("path", { class: "ln", d: `M${x1},${y1} L${x2},${y2}`, pathLength: 1 }, g);
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        const len = Math.hypot(x2 - x1, y2 - y1) || 1;
        const nx = (-(y2 - y1) / len) * 10, ny = ((x2 - x1) / len) * 10;
        svgEl("path", { class: "cut", d: `M${mx - nx},${my - ny} L${mx + nx},${my + ny}`, pathLength: 1 }, g);
        const lbl = svgEl("text", { class: "elbl", x: mx + (n.inc ? -9 : 9), y: my - 3, "text-anchor": n.inc ? "end" : "start" }, g);
        lbl.textContent = (n.inc ? "" : "¬") + edgeTxt(n.edge);
        treeEls.edges[n.id] = g;
      }
      const g = svgEl("g", { class: "tnode absent", transform: `translate(${P[n.id].x},${P[n.id].y})`, role: "button", tabindex: "-1",
        "aria-label": `Node ${n.label}, bound ${fmt(n.bound)}. Show its matrix.` }, gN);
      const inner = svgEl("g", { class: "inner" }, g);
      svgEl("rect", { class: "halo", x: -W / 2, y: -H / 2, width: W, height: H, rx: 12 }, inner);
      svgEl("rect", { class: "body", x: -W / 2, y: -H / 2, width: W, height: H, rx: 11 }, inner);
      svgEl("text", { class: "lbl", y: -1 }, inner).textContent = n.label;
      svgEl("text", { class: "bnd", y: 16 }, inner).textContent = fmt(n.bound);
      const xb = svgEl("g", { transform: `translate(${W / 2 - 3},${-H / 2 + 3})` }, inner);
      const xbi = svgEl("g", { class: "xbi" }, xb);
      svgEl("circle", { r: 9.5 }, xbi);
      svgEl("path", { d: "M-3.6,-3.6 L3.6,3.6 M3.6,-3.6 L-3.6,3.6" }, xbi);
      if (n.tour) svgEl("text", { class: "tourtag", y: H / 2 + 18 }, g).textContent = "tour " + n.tourCost;
      g.addEventListener("click", () => inspect(n.id));
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inspect(n.id); } });
      treeEls.nodes[n.id] = g;
    });
  }

  function renderTree(st) {
    const present = new Map(st.tree.map((t) => [t.id, t]));
    const onPath = new Set(st.path || []);
    treeEls.nodes.forEach((g, id) => {
      const t = present.get(id);
      let cls = "tnode " + (t ? "st-" + t.status : "absent");
      if (S.inspect === id) cls += " inspected";
      g.setAttribute("class", cls);
      g.setAttribute("tabindex", t ? "0" : "-1");
    });
    treeEls.edges.forEach((g, id) => {
      const t = present.get(id);
      const n = S.res.nodes[id];
      let cls = "tedge" + (n.inc ? " inc" : "");
      if (!t) cls += " absent";
      else if (t.status === "pruned" || t.status === "infeasible") cls += " to-pruned";
      if (t && onPath.has(id)) cls += " onpath";
      g.setAttribute("class", cls);
    });
    // On narrow screens the tree scrolls sideways: keep the node being discussed in view.
    const wrap = $(".tree-wrap");
    if (wrap.scrollWidth > wrap.clientWidth + 4) {
      const focusId = (st.newNodes && st.newNodes.length ? st.newNodes[0] : null) ?? st.enode ?? (st.path && st.path.length ? st.path[st.path.length - 1] : 0);
      const g = treeEls.nodes[focusId];
      if (g) {
        const r = g.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
        wrap.scrollTo({ left: wrap.scrollLeft + (r.left + r.width / 2) - (wr.left + wr.width / 2), behavior: "smooth" });
      }
    }
  }

  // ---------- live nodes ----------
  function renderLive(st, forward) {
    const ol = $("#live");
    const before = new Set($$("li", ol).map((li) => li.dataset.id));
    ol.innerHTML = "";
    if (!st.live.length) {
      ol.appendChild(h("li", { class: "empty" }, st.phase === "done" ? "none left: search finished" : "none waiting"));
    }
    st.live.forEach((id, k) => {
      const n = S.res.nodes[id];
      const li = h("li", { "data-id": String(id) });
      li.append(n.label + " ", h("span", {}, fmt(n.bound)));
      if (k === 0 && st.phase !== "done") li.classList.add("next");
      if (forward && !before.has(String(id))) li.classList.add("enter");
      ol.appendChild(li);
    });
    const best = $(".best");
    $("#U").textContent = "U = " + fmt(st.U);
    best.classList.toggle("got", st.U !== INF);
    best.classList.remove("bump");
    if (forward && st.U !== S.lastU && st.U !== INF) { void best.offsetWidth; best.classList.add("bump"); }
    S.lastU = st.U;
    $("#st-gen").textContent = st.stats.generated;
    $("#st-exp").textContent = st.stats.expanded;
    $("#st-pru").textContent = st.stats.pruned;
    $("#st-max").textContent = st.stats.maxLive;
  }

  // ---------- cities graph ----------
  function buildGraph() {
    const svg = $("#graph");
    svg.innerHTML = "";
    const n = S.res.n;
    const cx = 150, cy = 124, R = n <= 4 ? 84 : 96;
    const defs = svgEl("defs", {}, svg);
    ["inc", "exc", "blk", "tent", "tour"].forEach((k) => {
      const m = svgEl("marker", { id: "ah-" + k, viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse" }, defs);
      svgEl("path", { d: "M0,0 L10,5 L0,10 z", class: "mk mk-" + k }, m);
    });
    const pts = [...Array(n)].map((_, i) => {
      const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
      return { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) };
    });
    G = { pts, edges: svgEl("g", {}, svg), labels: svgEl("g", {}, svg), cities: svgEl("g", {}, svg) };
    pts.forEach((p, i) => {
      const g = svgEl("g", { class: "city" }, G.cities);
      svgEl("circle", { cx: p.x, cy: p.y, r: 15 }, g);
      svgEl("text", { x: p.x, y: p.y }, g).textContent = city(i);
    });
  }

  function edgeGeom(i, j) {
    const a = G.pts[i], b = G.pts[j];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L;
    const bend = 14, nx = -uy * bend, ny = ux * bend;
    const sx = a.x + ux * 17 + nx * 0.4, sy = a.y + uy * 17 + ny * 0.4;
    const ex = b.x - ux * 18 + nx * 0.4, ey = b.y - uy * 18 + ny * 0.4;
    const qx = (a.x + b.x) / 2 + nx, qy = (a.y + b.y) / 2 + ny;
    const lx = 0.25 * sx + 0.5 * qx + 0.25 * ex + nx * 0.55;
    const ly = 0.25 * sy + 0.5 * qy + 0.25 * ey + ny * 0.55;
    return { d: `M${sx},${sy} Q${qx},${qy} ${ex},${ey}`, lx, ly };
  }

  function renderGraph(g, forward) {
    G.edges.innerHTML = "";
    G.labels.innerHTML = "";
    const A = S.res.A;
    const n = S.res.n;
    const draw = (e, cls, label, delay) => {
      const p = edgeGeom(e[0], e[1]);
      const path = svgEl("path", { class: "gedge " + cls, d: p.d, "marker-end": `url(#ah-${cls})` }, G.edges);
      if (cls === "tour") {
        path.setAttribute("pathLength", "1");
        path.style.animationDelay = (forward ? delay : 0) + "s";
        if (!forward) path.style.animationDuration = ".01s";
      }
      if (label !== null && label !== undefined) svgEl("text", { class: "glabel " + cls, x: p.lx, y: p.ly }, G.labels).textContent = label;
    };
    if (g.tour) {
      const t = g.tour;
      for (let k = 0; k < n; k++) draw([t[k], t[(k + 1) % n]], "tour", A[t[k]][t[(k + 1) % n]], k * 0.22);
      $("#graph-sub").textContent = "the complete tour";
    } else {
      g.excluded.forEach((e) => draw(e, "exc", null));
      if (g.blocked) draw(g.blocked, "blk", "∞");
      g.included.forEach((e) => draw(e, "inc", A[e[0]][e[1]]));
      if (g.tentative) draw(g.tentative, "tent", A[g.tentative[0]][g.tentative[1]]);
      $("#graph-sub").textContent = g.included.length || g.excluded.length || g.tentative
        ? "green: included, red dashed: excluded" : "no edges fixed yet";
    }
  }

  // ---------- playback ----------
  function dwell(st) {
    const len = st.text.replace(/<[^>]+>/g, "").length;
    return Math.min(9000, 1800 + len * 22) / S.speed;
  }
  function play() {
    if (S.i >= S.res.steps.length - 1) go(0);
    S.playing = true;
    $("#play").textContent = "Pause";
    $("#play").setAttribute("aria-label", "Pause");
    schedule();
  }
  function schedule() {
    clearTimeout(S.timer);
    S.timer = setTimeout(() => {
      if (!S.playing) return;
      if (S.i < S.res.steps.length - 1) { go(S.i + 1); schedule(); }
      else stopPlay();
    }, dwell(S.res.steps[S.i]));
  }
  function stopPlay() {
    S.playing = false;
    clearTimeout(S.timer);
    const b = $("#play");
    if (b) { b.textContent = "Play"; b.setAttribute("aria-label", "Play"); }
  }
  $("#play").addEventListener("click", () => (S.playing ? stopPlay() : play()));
  $("#next").addEventListener("click", () => { stopPlay(); go(S.i + 1); });
  $("#prev").addEventListener("click", () => { stopPlay(); go(S.i - 1); });
  $("#first").addEventListener("click", () => { stopPlay(); go(0); });
  $("#last").addEventListener("click", () => { stopPlay(); go(S.res.steps.length - 1); });
  scrub.addEventListener("input", () => { stopPlay(); go(+scrub.value); });
  $("#speed").addEventListener("change", (e) => { S.speed = +e.target.value; if (S.playing) schedule(); });

  // ---------- setup controls ----------
  const instSel = $("#instance"), ruleSel = $("#rule"), stratSel = $("#strategy");
  function syncSetup() {
    const book = S.instance === "book";
    ruleSel.disabled = !book;
    if (!book) ruleSel.value = "penalty";
    else ruleSel.value = S.rule;
    $("#reroll").hidden = !S.instance.startsWith("r");
    $("#edit").hidden = S.instance !== "custom";
    instSel.value = S.instance;
  }
  instSel.addEventListener("change", () => {
    const v = instSel.value;
    if (v === "custom") { openEditor(); return; }
    S.instance = v;
    if (v === "book") S.A = E.BOOK;
    else { S.seed = 1 + Math.floor(Math.random() * 99999); S.A = E.randomInstance(+v.slice(1), S.seed); }
    syncSetup();
    run();
  });
  ruleSel.addEventListener("change", () => { S.rule = ruleSel.value; run(); });
  stratSel.addEventListener("change", () => { S.strategy = stratSel.value; run(); });
  $("#reroll").addEventListener("click", () => {
    S.seed = 1 + Math.floor(Math.random() * 99999);
    S.A = E.randomInstance(+S.instance.slice(1), S.seed);
    run();
  });
  $("#edit").addEventListener("click", openEditor);

  // ---------- matrix editor ----------
  const dlg = $("#editor"), edN = $("#ed-n"), edGrid = $("#ed-grid"), edErr = $("#ed-error");
  function fillEditor(n) {
    edGrid.innerHTML = "";
    edGrid.style.gridTemplateColumns = `28px repeat(${n}, minmax(0, 1fr))`;
    const src = S.A.length === n ? S.A : E.randomInstance(n, 1 + Math.floor(Math.random() * 9999));
    edGrid.appendChild(h("span"));
    for (let j = 0; j < n; j++) edGrid.appendChild(h("span", {}, city(j)));
    for (let i = 0; i < n; i++) {
      edGrid.appendChild(h("span", {}, city(i)));
      for (let j = 0; j < n; j++) {
        const inp = h("input", { type: i === j ? "text" : "number", inputmode: "numeric", min: "1", max: "999", step: "1",
          "aria-label": `cost from ${city(i)} to ${city(j)}`, "data-i": String(i), "data-j": String(j) });
        if (i === j) { inp.value = "∞"; inp.disabled = true; }
        else { inp.value = String(src[i][j]); inp.required = true; }
        edGrid.appendChild(inp);
      }
    }
  }
  function openEditor() {
    stopPlay();
    edErr.textContent = "";
    edN.value = String(Math.min(6, Math.max(3, S.A.length)));
    fillEditor(+edN.value);
    dlg.showModal();
  }
  edN.addEventListener("change", () => fillEditor(+edN.value));
  $("#editor-form").addEventListener("submit", (e) => {
    const isRun = e.submitter && e.submitter.value === "run";
    if (!isRun) { syncSetup(); return; }
    const n = +edN.value;
    const A = [...Array(n)].map(() => Array(n).fill(INF));
    let bad = null;
    $$("input[data-i]", edGrid).forEach((inp) => {
      const i = +inp.dataset.i, j = +inp.dataset.j;
      if (i === j) return;
      const v = Number(inp.value);
      if (!Number.isInteger(v) || v < 1 || v > 999) bad = bad || inp;
      else A[i][j] = v;
    });
    if (bad) {
      e.preventDefault();
      edErr.textContent = `Cost from ${city(+bad.dataset.i)} to ${city(+bad.dataset.j)} must be a whole number from 1 to 999.`;
      bad.focus();
      return;
    }
    S.A = A;
    S.instance = "custom";
    syncSetup();
    run();
  });
  dlg.addEventListener("cancel", () => syncSetup());
  dlg.addEventListener("close", () => { if (dlg.returnValue !== "run") syncSetup(); });

  // ---------- keyboard ----------
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, select, textarea, dialog, [role=tab]")) return;
    if ((e.key === " " || e.key === "Enter") && e.target.closest("button, [role=button]")) return;
    const onTsp = !$("#tab-tsp").hidden, onStrat = !$("#tab-strat").hidden;
    if (!onTsp && !onStrat) return;
    const map = onTsp
      ? { ArrowRight: () => $("#next").click(), ArrowLeft: () => $("#prev").click(), Home: () => $("#first").click(), End: () => $("#last").click(), " ": () => $("#play").click() }
      : { ArrowRight: () => $("#s-next").click(), ArrowLeft: () => $("#s-prev").click(), Home: () => $("#s-first").click(), " ": () => $("#s-play").click() };
    if (map[e.key]) { e.preventDefault(); map[e.key](); }
  });

  /* =========================================================
   * Search strategies
   * ======================================================= */
  const SN = {
    A: { x: 220, y: 46, c: 0, kids: ["B", "C", "D"] },
    B: { x: 100, y: 142, c: 8, kids: ["E", "F"] },
    C: { x: 220, y: 142, c: 5, kids: [] },
    D: { x: 340, y: 142, c: 7, kids: ["G", "H"] },
    E: { x: 52, y: 238, c: 9, kids: [] },
    F: { x: 148, y: 238, c: 6, kids: [] },
    G: { x: 292, y: 238, c: 10, kids: [] },
    H: { x: 388, y: 238, c: 12, kids: [] },
  };
  const parentOf = {};
  Object.keys(SN).forEach((p) => SN[p].kids.forEach((k) => (parentOf[k] = p)));
  const DS = {
    FIFO: { name: "Queue", sub: "front on the left", tag: "Queue" },
    LIFO: { name: "Stack", sub: "top first", tag: "Stack" },
    LC: { name: "Min-heap", sub: "smallest cost first", tag: "Min-heap" },
  };
  const T = { s: "FIFO", i: 0, steps: [], timer: null, playing: false, els: {} };

  function list(arr) {
    if (arr.length === 1) return arr[0];
    return arr.slice(0, -1).join(", ") + " and " + arr[arr.length - 1];
  }

  function simulate(s) {
    const steps = [];
    let ds = ["A"];
    const order = [];
    const gen = new Set(["A"]);
    const view = () => (s === "LIFO" ? ds.slice().reverse() : s === "LC" ? ds.slice().sort((a, b) => SN[a].c - SN[b].c) : ds.slice());
    const intro = {
      FIFO: "FIFO branch and bound keeps live nodes in a <b>queue</b>: the node that has waited longest is expanded first, so the tree is explored level by level, like breadth-first search.",
      LIFO: "LIFO branch and bound keeps live nodes in a <b>stack</b>: the most recently generated node is expanded first, so the search dives deep before it backs up.",
      LC: "Least-cost (LC) branch and bound keeps live nodes in a <b>min-heap</b> keyed by cost (the bound): the most promising node is always expanded next. This is the strategy the book uses for the traveling salesman.",
    }[s];
    steps.push({ ds: view(), order: [], cur: null, gen: new Set(gen), title: "Start with the root A", text: `<p>${intro}</p><p>Only the root A is live at the start.</p>` });
    while (ds.length) {
      let x;
      if (s === "FIFO") x = ds.shift();
      else if (s === "LIFO") x = ds.pop();
      else { ds.sort((a, b) => SN[a].c - SN[b].c); x = ds.shift(); }
      order.push(x);
      const kids = SN[x].kids;
      kids.forEach((k) => gen.add(k));
      ds.push(...kids);
      const how = {
        FIFO: `Take <b>${x}</b> from the front of the queue`,
        LIFO: `Pop <b>${x}</b> from the top of the stack`,
        LC: x === "A" ? `Extract <b>A</b>, the only live node` : `Extract the cheapest live node, <b>${x}</b> (cost ${SN[x].c})`,
      }[s];
      const kidTxt = kids.length
        ? { FIFO: `Its children ${list(kids)} join the back of the queue.`, LIFO: `Push its children ${list(kids)}; ${kids[kids.length - 1]} is now on top.`, LC: `Insert its children ${list(kids.map((k) => k + " (" + SN[k].c + ")"))} into the heap.` }[s]
        : `${x} has no children.`;
      const last = !ds.length;
      steps.push({
        ds: view(), order: order.slice(), cur: x, gen: new Set(gen),
        title: `E-node ${order.length}: ${x}`,
        text: `<p>${how} and expand it. ${kidTxt}</p>` + (last ? `<p>The ${DS[s].name.toLowerCase()} is empty. Expansion order: <b>${order.join(" ")}</b>.</p>` : ""),
      });
    }
    return steps;
  }

  function buildStratTree() {
    const svg = $("#s-tree");
    svg.innerHTML = "";
    const gE = svgEl("g", {}, svg), gN = svgEl("g", {}, svg);
    T.els = { nodes: {}, edges: {} };
    Object.keys(SN).forEach((k) => {
      if (parentOf[k]) {
        const p = SN[parentOf[k]], c = SN[k];
        T.els.edges[k] = svgEl("line", { class: "sedge", x1: p.x, y1: p.y + 22, x2: c.x, y2: c.y - 22 }, gE);
      }
      const g = svgEl("g", { class: "snode", transform: `translate(${SN[k].x},${SN[k].y})` }, gN);
      svgEl("circle", { class: "halo", r: 22 }, g);
      svgEl("circle", { class: "body", r: 22 }, g);
      svgEl("text", { class: "l" }, g).textContent = k;
      if (k !== "A") svgEl("text", { class: "c", x: 27, y: 26, "text-anchor": "start" }, g).textContent = String(SN[k].c);
      const bpos = svgEl("g", { transform: "translate(-20,-20)" }, g);
      const b = svgEl("g", { class: "badge" }, bpos);
      svgEl("circle", { r: 11 }, b);
      svgEl("text", {}, b).textContent = "";
      T.els.nodes[k] = g;
    });
  }

  function renderStrat(i) {
    T.i = Math.max(0, Math.min(T.steps.length - 1, i));
    const st = T.steps[T.i];
    $("#s-phase").textContent = DS[T.s].tag;
    $("#s-phase").dataset.p = T.i === T.steps.length - 1 ? "done" : "select";
    $("#s-step").textContent = `Step ${T.i + 1} of ${T.steps.length}`;
    $("#s-title").textContent = st.title;
    $("#s-text").innerHTML = st.text;
    $("#s-tree").classList.toggle("lc", T.s === "LC");
    Object.keys(SN).forEach((k) => {
      const g = T.els.nodes[k];
      const idx = st.order.indexOf(k);
      let cls = "snode";
      if (idx >= 0) cls += " done";
      if (st.cur === k) cls += " current";
      if (st.ds.includes(k)) cls += " inds";
      if (T.s !== "LC") cls += " dim";
      g.setAttribute("class", cls);
      g.style.opacity = st.gen.has(k) ? "1" : "0.35";
      g.querySelector(".badge text").textContent = idx >= 0 ? String(idx + 1) : "";
      if (T.els.edges[k]) T.els.edges[k].setAttribute("class", "sedge" + (st.gen.has(k) ? " on" : ""));
    });
    $("#s-ds-title").textContent = DS[T.s].name;
    $("#s-ds-sub").textContent = DS[T.s].sub;
    const ol = $("#s-ds");
    ol.className = "chips ds" + (T.s === "LIFO" ? " stack" : "");
    ol.innerHTML = "";
    if (!st.ds.length) ol.appendChild(h("li", { class: "empty" }, "empty"));
    st.ds.forEach((k, j) => {
      const li = h("li", {}, k);
      if (T.s === "LC") li.appendChild(h("span", {}, String(SN[k].c)));
      if (j === 0) li.classList.add("next");
      ol.appendChild(li);
    });
    const slots = $("#s-order");
    slots.innerHTML = "";
    for (let j = 0; j < 8; j++) {
      const li = h("li", {}, st.order[j] || "");
      if (st.order[j]) li.classList.add("filled");
      slots.appendChild(li);
    }
    $("#s-prev").disabled = $("#s-first").disabled = T.i === 0;
    $("#s-next").disabled = T.i === T.steps.length - 1;
  }

  function setStrategy(s) {
    T.s = s;
    $$(".segmented button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.s === s)));
    T.steps = simulate(s);
    stopStratPlay();
    renderStrat(0);
  }
  function stopStratPlay() {
    T.playing = false;
    clearTimeout(T.timer);
    const b = $("#s-play");
    if (b) b.textContent = "Play";
  }
  function stratTick() {
    T.timer = setTimeout(() => {
      if (!T.playing) return;
      if (T.i < T.steps.length - 1) { renderStrat(T.i + 1); stratTick(); } else stopStratPlay();
    }, 2200);
  }
  $$(".segmented button").forEach((b) => {
    b.addEventListener("click", () => setStrategy(b.dataset.s));
    b.addEventListener("keydown", (e) => {
      const all = $$(".segmented button");
      const i = all.indexOf(b);
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const j = (i + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length;
        all[j].focus(); setStrategy(all[j].dataset.s); e.preventDefault(); e.stopPropagation();
      }
    });
  });
  $("#s-next").addEventListener("click", () => { stopStratPlay(); renderStrat(T.i + 1); });
  $("#s-prev").addEventListener("click", () => { stopStratPlay(); renderStrat(T.i - 1); });
  $("#s-first").addEventListener("click", () => { stopStratPlay(); renderStrat(0); });
  $("#s-play").addEventListener("click", () => {
    if (T.playing) { stopStratPlay(); return; }
    if (T.i >= T.steps.length - 1) renderStrat(0);
    T.playing = true;
    $("#s-play").textContent = "Pause";
    stratTick();
  });

  /* =========================================================
   * Quiz
   * ======================================================= */
  const QUIZ = [
    { q: "For the book's matrix A, what is the lower bound at the root after reducing rows and columns?",
      o: ["60", "63", "67", "75"], a: 1,
      why: "The row minimums add up to 7 + 5 + 12 + 21 + 15 = 60. Column 4 still has no 0 afterwards, so it is reduced by 3: 60 + 3 = 63." },
    { q: "In least-cost (LC) branch and bound, which live node becomes the next E-node?",
      o: ["The oldest live node", "The newest live node", "The live node with the smallest bound", "The node with the most children"], a: 2,
      why: "LC search keeps the live nodes in a min-heap keyed by their bound and always expands the most promising one." },
    { q: "Edge (3,5) is already included. We now include (2,3). Which entry must be set to ∞?",
      o: ["(3,2)", "(5,2)", "(5,3)", "(2,5)"], a: 1,
      why: "The fixed edges form the path 2→3→5. Using (5,2) would close the cycle 2→3→5→2 before visiting cities 1 and 4, so it is blocked." },
    { q: "The best tour found so far costs 67. A live node has bound 74. What happens to it?",
      o: ["It is expanded next", "It is pruned", "Its bound is lowered to 67", "It stays until the end, then is expanded"], a: 1,
      why: "Every tour in its subtree costs at least 74, which is more than 67, so it can never lead to a better tour." },
    { q: "How is the right child (excluding edge (i, j)) built from its parent's matrix?",
      o: ["Delete row i and column j", "Set (i, j) to ∞, then reduce", "Set (j, i) to ∞ only", "Copy the parent unchanged"], a: 1,
      why: "Excluding the edge means it can never be used: set (i, j) = ∞. Row i or column j may then lose its only 0, so we reduce again and add that amount to the bound." },
    { q: "Which strategy keeps the memory polynomial in the worst case?",
      o: ["FIFO (queue)", "LIFO (stack, depth-first)", "Least cost (min-heap)", "All three"], a: 1,
      why: "A depth-first search stores only the current path plus one sibling per level: O(n² · d) for TSP. FIFO and LC can store exponentially many live nodes." },
    { q: "What is the worst-case running time of this TSP branch and bound?",
      o: ["O(n³)", "O(n² log n)", "O(n² · (n − 1)!)", "O(n · 2ⁿ)"], a: 2,
      why: "Each node costs O(n²), and with little pruning the tree can grow to the order of (n − 1)! subproblems: the same order as brute force. O(n³) is the best case." },
  ];
  function renderQuiz() {
    const ol = $("#quiz");
    ol.innerHTML = "";
    let answered = 0, right = 0;
    const upd = () => { $("#score").textContent = answered === QUIZ.length ? `Score: ${right} of ${QUIZ.length}` : `${answered} of ${QUIZ.length} answered, ${right} correct`; };
    QUIZ.forEach((item) => {
      const li = h("li");
      li.appendChild(h("h3", {}, item.q));
      const opts = h("div", { class: "opts" });
      const why = h("p", { class: "why", hidden: "" });
      item.o.forEach((txt, k) => {
        const b = h("button", { type: "button" }, txt);
        b.addEventListener("click", () => {
          $$("button", opts).forEach((x, j) => { x.disabled = true; if (j === item.a) x.classList.add("right"); });
          const ok = k === item.a;
          if (!ok) b.classList.add("wrong");
          answered++; if (ok) right++;
          why.hidden = false;
          why.className = "why" + (ok ? "" : " no");
          why.innerHTML = `<b>${ok ? "Correct." : "Not quite."}</b> ${item.why}`;
          upd();
        });
        opts.appendChild(b);
      });
      li.append(opts, why);
      ol.appendChild(li);
    });
    upd();
  }
  $("#quiz-reset").addEventListener("click", renderQuiz);

  /* =========================================================
   * Start
   * ======================================================= */
  syncSetup();
  run();
  buildStratTree();
  setStrategy("FIFO");
  renderQuiz();
  if (tabByHash[location.hash] !== undefined) selectTab(tabs[tabByHash[location.hash]], false);
})();
