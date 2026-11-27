/*
 * Branch & Bound engine for the Traveling Salesman Problem
 * (matrix-reduction method of Little, Murty, Sweeney & Karel, as in Alsuwaiyel §12.5).
 *
 * solveTSP(A, options) runs the whole search and returns a list of "steps".
 * Each step is a full snapshot (matrix view, tree statuses, live nodes, tour graph,
 * explanation text), so the UI can jump forwards and backwards freely.
 */
(function (global) {
  "use strict";

  const INF = Infinity;
  const clone2 = (m) => m.map((r) => r.slice());
  const key = (r, c) => r + "," + c;
  const city = (i) => String(i + 1);
  const edgeTxt = (e) => "(" + city(e[0]) + "," + city(e[1]) + ")";
  const fmt = (v) => (v === INF ? "∞" : String(v));

  function nodeLabel(k) {
    // B, C, ..., Z, AA, AB, ... (A is the original matrix, as in the book)
    const n = k + 1;
    if (n < 26) return String.fromCharCode(65 + n);
    const a = Math.floor(n / 26) - 1;
    return String.fromCharCode(65 + a) + String.fromCharCode(65 + (n % 26));
  }

  // ---------- matrix operations ----------
  function rowReduce(m, rows, cols) {
    const out = clone2(m);
    const notes = {};
    const mins = [];
    const changed = [];
    let total = 0;
    for (const r of rows) {
      let mn = INF;
      let at = null;
      for (const c of cols) if (out[r][c] < mn) { mn = out[r][c]; at = c; }
      if (mn === INF) return { m: out, notes, mins, changed, total: INF, deadRow: r };
      if (mn > 0) {
        notes[r] = mn;
        total += mn;
        mins.push(key(r, at));
        for (const c of cols) if (out[r][c] !== INF) { out[r][c] -= mn; changed.push(key(r, c)); }
      }
    }
    return { m: out, notes, mins, changed, total };
  }

  function colReduce(m, rows, cols) {
    const out = clone2(m);
    const notes = {};
    const mins = [];
    const changed = [];
    let total = 0;
    for (const c of cols) {
      let mn = INF;
      let at = null;
      for (const r of rows) if (out[r][c] < mn) { mn = out[r][c]; at = r; }
      if (mn === INF) return { m: out, notes, mins, changed, total: INF, deadCol: c };
      if (mn > 0) {
        notes[c] = mn;
        total += mn;
        mins.push(key(at, c));
        for (const r of rows) if (out[r][c] !== INF) { out[r][c] -= mn; changed.push(key(r, c)); }
      }
    }
    return { m: out, notes, mins, changed, total };
  }

  function reduce(m, rows, cols) {
    const R = rowReduce(m, rows, cols);
    if (R.total === INF) return { m: R.m, rowNotes: R.notes, colNotes: {}, changed: R.changed, total: INF, dead: "row", deadAt: R.deadRow };
    const C = colReduce(R.m, rows, cols);
    if (C.total === INF) return { m: C.m, rowNotes: R.notes, colNotes: C.notes, changed: R.changed.concat(C.changed), total: INF, dead: "col", deadAt: C.deadCol };
    return { m: C.m, rowNotes: R.notes, colNotes: C.notes, changed: R.changed.concat(C.changed), total: R.total + C.total };
  }

  function penalties(m, rows, cols) {
    const out = [];
    for (const r of rows) {
      for (const c of cols) {
        if (m[r][c] !== 0) continue;
        let rmin = INF, cmin = INF;
        for (const c2 of cols) if (c2 !== c) rmin = Math.min(rmin, m[r][c2]);
        for (const r2 of rows) if (r2 !== r) cmin = Math.min(cmin, m[r2][c]);
        out.push({ r, c, rmin, cmin, p: rmin + cmin });
      }
    }
    return out;
  }

  function pathThrough(included, i, j) {
    const succ = new Map(included.map(([a, b]) => [a, b]));
    const pred = new Map(included.map(([a, b]) => [b, a]));
    let s = i, guard = 0;
    while (pred.has(s) && guard++ < 64) s = pred.get(s);
    const path = [s];
    let t = s;
    guard = 0;
    while (succ.has(t) && guard++ < 64) { t = succ.get(t); path.push(t); }
    return { s, t, path };
  }

  function tourFrom(edges, n) {
    if (edges.length !== n) return null;
    const succ = new Map(edges.map(([a, b]) => [a, b]));
    const order = [0];
    let cur = 0;
    for (let k = 0; k < n; k++) {
      if (!succ.has(cur)) return null;
      cur = succ.get(cur);
      if (k < n - 1) {
        if (order.includes(cur)) return null;
        order.push(cur);
      }
    }
    return cur === 0 && order.length === n ? order : null;
  }

  // ---------- the search ----------
  function solveTSP(A, opts) {
    opts = opts || {};
    const n = A.length;
    const strategy = opts.strategy || "LC";
    const script = opts.script || null; // {decisionKey: [i,j]} : book's split choices
    const bookNotes = opts.bookNotes || null; // {decisionKey: "html"}
    const steps = [];
    const nodes = [];
    let U = INF;
    let bestId = null;
    let generated = 0, expanded = 0, prunedCount = 0, maxLive = 0;
    const live = [];

    const cost = (e) => A[e[0]][e[1]];
    const decKey = (decs) => decs.map((d) => (d.inc ? "+" : "-") + city(d.edge[0]) + city(d.edge[1])).join("");

    function liveOrder() {
      const L = live.map((id) => nodes[id]);
      if (strategy === "FIFO") L.sort((a, b) => a.id - b.id);
      else if (strategy === "LIFO") L.sort((a, b) => b.depth - a.depth || (b.inc ? 1 : 0) - (a.inc ? 1 : 0) || b.id - a.id);
      else L.sort((a, b) => a.bound - b.bound || a.id - b.id);
      return L.map((x) => x.id);
    }

    function treeSnap() {
      return nodes.map((x) => ({ id: x.id, label: x.label, parent: x.parent, edge: x.edge, inc: x.inc, bound: x.bound, status: x.status, depth: x.depth }));
    }

    function graphOf(x, extra) {
      const g = { included: x ? x.included.slice() : [], excluded: x ? x.decisions.filter((d) => !d.inc).map((d) => d.edge) : [], tentative: null, tour: null, blocked: null };
      return Object.assign(g, extra || {});
    }

    function snap(s) {
      const order = liveOrder();
      maxLive = Math.max(maxLive, order.length);
      steps.push(Object.assign({
        tree: treeSnap(),
        live: order,
        U: U,
        bestId: bestId,
        stats: { generated, expanded, pruned: prunedCount, maxLive },
        newNodes: [],
        enode: null,
      }, s));
    }

    function mview(x, extra, title) {
      return Object.assign({
        title: title,
        rows: x.rows.slice(), cols: x.cols.slice(), m: clone2(x.m),
        cls: {}, penal: {}, rowNotes: {}, colNotes: {}, delRows: [], delCols: [], flash: [],
      }, extra || {});
    }

    function notesTxt(rn, cn) {
      const parts = [];
      for (const r of Object.keys(rn)) parts.push("row " + city(+r) + " by " + rn[r]);
      for (const c of Object.keys(cn)) parts.push("column " + city(+c) + " by " + cn[c]);
      return parts;
    }

    function addNode(parent, edge, inc, m, rows, cols, red, included, decisions) {
      const id = nodes.length;
      const x = {
        id, label: nodeLabel(id), parent: parent ? parent.id : null, edge, inc,
        m, rows, cols, rowNotes: red.rowNotes, colNotes: red.colNotes,
        bound: red.total === INF ? INF : (parent ? parent.bound : 0) + red.total,
        reduction: red.total,
        included, decisions, depth: parent ? parent.depth + 1 : 0,
        status: "live", tour: null, tourCost: null,
      };
      nodes.push(x);
      generated++;
      return x;
    }

    // ---- root ----
    const all = [...Array(n).keys()];
    const M0 = A.map((r, i) => r.map((v, j) => (i === j ? INF : v)));
    const blankView = (m, extra, title) => Object.assign({ title, rows: all, cols: all, m: clone2(m), cls: {}, penal: {}, rowNotes: {}, colNotes: {}, delRows: [], delCols: [], flash: [] }, extra || {});

    snap({
      phase: "setup", title: "Start with the cost matrix",
      text: `<p>Entry (i, j) is the cost of travelling from city i to city j; the diagonal is ∞. We want the cheapest <b>tour</b>: a closed path that visits all ${n} cities exactly once.</p>
             <p>Before we can prune anything, we need a <b>lower bound</b> on the cost of every tour. Reducing the matrix gives us one.</p>`,
      matrix: blankView(M0, {}, "Matrix A (original costs)"),
      graph: graphOf(null),
    });

    const R = rowReduce(M0, all, all);
    const rowMinCls = {};
    R.mins.forEach((k) => (rowMinCls[k] = "min"));
    const rowNotesTxt = {};
    Object.keys(R.notes).forEach((r) => (rowNotesTxt[r] = "−" + R.notes[r]));
    const rowSum = Object.values(R.notes).reduce((a, b) => a + b, 0);
    snap({
      phase: "bound", title: "Find each row's minimum",
      text: `<p>Every tour uses <b>exactly one entry from each row</b>. If we subtract a row's minimum from the whole row, every tour's cost drops by exactly that amount, and the ranking of tours does not change.</p>
             <p>Row minimums: ${Object.values(R.notes).join(", ") || "none"}. Their sum is <b>${rowSum}</b>.</p>`,
      matrix: blankView(M0, { cls: rowMinCls, rowNotes: rowNotesTxt }, "Matrix A: row minimums highlighted"),
      graph: graphOf(null),
    });
    snap({
      phase: "bound", title: "Subtract the row minimums",
      text: `<p>After subtracting, every row contains at least one 0. We have taken <b>${rowSum}</b> out of every tour's cost so far.</p>`,
      matrix: blankView(R.m, { rowNotes: rowNotesTxt, flash: R.changed }, "After row reduction"),
      graph: graphOf(null),
    });

    const Cr = colReduce(R.m, all, all);
    const colNotesTxt = {};
    Object.keys(Cr.notes).forEach((c) => (colNotesTxt[c] = "−" + Cr.notes[c]));
    const rootRed = { rowNotes: R.notes, colNotes: Cr.notes, total: R.total + Cr.total };
    const root = addNode(null, null, null, Cr.m, all.slice(), all.slice(), rootRed, [], []);
    live.push(root.id);
    const colList = Object.keys(Cr.notes).map((c) => "column " + city(+c) + " (−" + Cr.notes[c] + ")");
    const colCls = {};
    Cr.mins.forEach((k) => (colCls[k] = "min"));
    snap({
      phase: "bound", title: `Reduce the columns: root ${root.label} has bound ${root.bound}`,
      text: (colList.length
        ? `<p>The same argument works for columns: every tour uses one entry per column. ${colList.join(", ")} still had no 0, so we subtract ${colList.length > 1 ? "their minimums" : "its minimum"}.</p>`
        : `<p>Every column already contains a 0, so no column reduction is needed.</p>`) +
        `<div class="formula">lower bound = Σ row reductions + Σ column reductions = ${rowSum} + ${Cr.total} = <b>${root.bound}</b></div>
         <p>No tour can cost less than ${root.bound}. The reduced matrix becomes the root <b>${root.label}</b> of the search tree, our first live node.</p>`,
      matrix: blankView(Cr.m, { rowNotes: rowNotesTxt, colNotes: colNotesTxt, flash: Cr.changed, cls: colCls }, `Node ${root.label}: reduced matrix`),
      graph: graphOf(null),
      newNodes: [root.id],
    });

    const stratName = { LC: "Least-cost (LC) search", FIFO: "FIFO search", LIFO: "LIFO search" }[strategy];

    let guard = 0;
    while (live.length && guard++ < 400) {
      // ---------- select the E-node ----------
      const order = liveOrder();
      const x = nodes[order[0]];
      const listTxt = order.map((id) => nodes[id].label + " (" + fmt(nodes[id].bound) + ")").join(", ");
      live.splice(live.indexOf(x.id), 1);

      if (x.bound >= U) {
        x.status = "pruned"; prunedCount++;
        snap({
          phase: "prune", title: `Prune ${x.label}`,
          text: `<p>${x.label} has bound ${fmt(x.bound)} ≥ U = ${fmt(U)}. It cannot lead to a cheaper tour, so it is discarded without being expanded.</p>`,
          matrix: mview(x, {}, `Node ${x.label}`), graph: graphOf(x), enode: null,
        });
        continue;
      }

      x.status = "enode";
      const why = strategy === "LC"
        ? `takes the one with the <b>smallest bound</b>`
        : strategy === "FIFO" ? `takes the <b>oldest</b> one (a queue)` : `takes the <b>newest, deepest</b> one (a stack)`;
      snap({
        phase: "select", title: `Select ${x.label} as the next E-node`,
        text: `<p>Live nodes: ${listTxt}. ${stratName} ${why}: <b>${x.label}</b>, with bound ${fmt(x.bound)}.</p>
               <p>${x.label} becomes the <b>E-node</b>: we will generate all of its children now.</p>` +
          (x.included.length ? `<p>Edges already fixed in this subtree: ${x.included.map(edgeTxt).join(", ")}.</p>` : ""),
        matrix: mview(x, {}, `Node ${x.label}: E-node`), graph: graphOf(x), enode: x.id,
      });

      // ---------- choose the split edge ----------
      const P = penalties(x.m, x.rows, x.cols);
      const penal = {};
      P.forEach((p) => (penal[key(p.r, p.c)] = p.p));
      let best = P[0];
      for (const p of P) if (p.p > best.p) best = p;
      let chosen = [best.r, best.c];
      let ruleTxt = `<p>Each 0 is a candidate edge. Its <b>penalty</b> = smallest other entry in its row + smallest other entry in its column: how much the bound would rise if we <i>excluded</i> that edge.</p>
                     <p>The largest penalty is ${edgeTxt(chosen)}: ${fmt(best.rmin)} + ${fmt(best.cmin)} = <b>${fmt(best.p)}</b>, so we split on ${edgeTxt(chosen)}.</p>`;
      const dk = decKey(x.decisions);
      if (script && script[dk]) {
        const sc = script[dk];
        if (x.m[sc[0]][sc[1]] === 0 && x.rows.includes(sc[0]) && x.cols.includes(sc[1])) {
          const sameAsMax = sc[0] === chosen[0] && sc[1] === chosen[1];
          const scp = P.find((p) => p.r === sc[0] && p.c === sc[1]);
          chosen = sc;
          ruleTxt = `<p>Each 0 is a candidate edge. Its <b>penalty</b> (row minimum + column minimum, ignoring the 0 itself) is how much the bound would rise if that edge were excluded.</p>` +
            (sameAsMax
              ? `<p>The book splits on ${edgeTxt(chosen)}, which has the largest penalty: ${fmt(scp.rmin)} + ${fmt(scp.cmin)} = <b>${fmt(scp.p)}</b>.</p>`
              : `<p>The book splits on <b>${edgeTxt(chosen)}</b> here (penalty ${fmt(scp.p)}), even though ${edgeTxt([best.r, best.c])} has the largest penalty (${fmt(best.p)}). Exercise 12.16 asks you to do better: switch the split rule to <i>Max penalty</i> and compare the trees.</p>`);
        }
      }
      const [ci, cj] = chosen;
      snap({
        phase: "branch", title: `Choose the edge to branch on: ${edgeTxt(chosen)}`,
        text: ruleTxt + `<p>${x.label} will get two children: one for tours that <b>use</b> ${edgeTxt(chosen)} and one for tours that <b>avoid</b> it. Together they cover every tour in ${x.label}'s subtree.</p>`,
        matrix: mview(x, { penal, cls: { [key(ci, cj)]: "chosen" } }, `Node ${x.label}: penalty of each 0`),
        graph: graphOf(x, { tentative: chosen }), enode: x.id,
      });

      // ---------- include child ----------
      snap({
        phase: "branch", title: `Left child: include ${edgeTxt(chosen)}`,
        text: `<p>In tours that use ${edgeTxt(chosen)}, we leave city ${city(ci)} exactly once (on this edge) and enter city ${city(cj)} exactly once. So <b>row ${city(ci)}</b> and <b>column ${city(cj)}</b> can never be used again: delete them.</p>`,
        matrix: mview(x, { delRows: [ci], delCols: [cj], cls: { [key(ci, cj)]: "chosen" } }, `Node ${x.label}: deleting row ${city(ci)} and column ${city(cj)}`),
        graph: graphOf(x, { tentative: chosen }), enode: x.id,
      });

      const incRows = x.rows.filter((r) => r !== ci);
      const incCols = x.cols.filter((c) => c !== cj);
      const mInc = clone2(x.m);
      const incIncluded = x.included.concat([chosen]);
      const pt = pathThrough(incIncluded, ci, cj);
      let blocked = null;
      if (incRows.includes(pt.t) && incCols.includes(pt.s) && mInc[pt.t][pt.s] !== INF) {
        mInc[pt.t][pt.s] = INF;
        blocked = [pt.t, pt.s];
      }
      const redI = reduce(mInc, incRows, incCols);
      const L = addNode(x, chosen, true, redI.m, incRows, incCols, redI, incIncluded, x.decisions.concat([{ edge: chosen, inc: true }]));
      const pathStr = pt.path.map(city).join("→");
      const blockTxt = blocked
        ? `<p>The fixed edges now form the path <b>${pathStr}</b>. Using ${edgeTxt(blocked)} would close a cycle that skips other cities, so we set ${edgeTxt(blocked)} = ∞ to block that <b>sub-tour</b>.</p>`
        : `<p>The fixed edges form the path ${pathStr}; its closing edge is already unavailable, so nothing else needs blocking.</p>`;
      const redTxtI = notesTxt(redI.rowNotes, redI.colNotes);
      const rnI = {}, cnI = {};
      Object.keys(redI.rowNotes).forEach((r) => (rnI[r] = "−" + redI.rowNotes[r]));
      Object.keys(redI.colNotes).forEach((c) => (cnI[c] = "−" + redI.colNotes[c]));
      const clsI = {};
      if (blocked) clsI[key(blocked[0], blocked[1])] = "blocked";
      let outcomeI = handleChild(L);
      const boundTxtI = L.bound === INF
        ? `<p>Some ${redI.dead} has no finite entry left: no tour exists here. ${L.label} is <b>infeasible</b>.</p>`
        : `<p>${redTxtI.length ? "Reduce: " + redTxtI.join(", ") + "." : "Every row and column still has a 0, so no reduction is needed."}</p>
           <div class="formula">bound(${L.label}) = ${x.bound} + ${L.reduction} = <b>${L.bound}</b></div>`;
      snap({
        phase: "bound", title: `Node ${L.label}: block sub-tours and reduce`,
        text: blockTxt + boundTxtI + outcomeI.text,
        matrix: mview(L, { cls: clsI, rowNotes: rnI, colNotes: cnI, flash: redI.changed }, `Node ${L.label}: include ${edgeTxt(chosen)}`),
        graph: graphOf(L, { blocked }), enode: x.id, newNodes: [L.id],
      });
      if (outcomeI.complete) {
        snap(outcomeI.complete);
      }

      // ---------- exclude child ----------
      const mExc = clone2(x.m);
      mExc[ci][cj] = INF;
      const redE = reduce(mExc, x.rows, x.cols);
      const Rt = addNode(x, chosen, false, redE.m, x.rows.slice(), x.cols.slice(), redE, x.included.slice(), x.decisions.concat([{ edge: chosen, inc: false }]));
      const redTxtE = notesTxt(redE.rowNotes, redE.colNotes);
      const rnE = {}, cnE = {};
      Object.keys(redE.rowNotes).forEach((r) => (rnE[r] = "−" + redE.rowNotes[r]));
      Object.keys(redE.colNotes).forEach((c) => (cnE[c] = "−" + redE.colNotes[c]));
      const outcomeE = handleChild(Rt);
      const bk = bookNotes && bookNotes[decKey(Rt.decisions)];
      snap({
        phase: "bound", title: `Right child ${Rt.label}: exclude ${edgeTxt(chosen)}`,
        text: `<p>Tours that avoid ${edgeTxt(chosen)}: set ${edgeTxt(chosen)} = ∞ in a copy of ${x.label}'s matrix.</p>` +
          (Rt.bound === INF
            ? `<p>A ${redE.dead} is left with no finite entry, so no tour avoids this edge. ${Rt.label} is <b>infeasible</b>.</p>`
            : `<p>${redTxtE.length ? "Reduce: " + redTxtE.join(", ") + "." : "No reduction is needed."}</p>
               <div class="formula">bound(${Rt.label}) = ${x.bound} + ${Rt.reduction} = <b>${Rt.bound}</b></div>`) +
          (bk ? `<p class="aside">${bk}</p>` : "") + outcomeE.text,
        matrix: mview(Rt, { cls: { [key(ci, cj)]: "blocked" }, rowNotes: rnE, colNotes: cnE, flash: redE.changed }, `Node ${Rt.label}: exclude ${edgeTxt(chosen)}`),
        graph: graphOf(Rt, { tentative: null }), enode: x.id, newNodes: [Rt.id],
      });
      if (outcomeE.complete) snap(outcomeE.complete);

      x.status = "expanded";
      expanded++;

      // ---------- prune after a new best ----------
      if (outcomeI.improved || outcomeE.improved) {
        const toPrune = live.filter((id) => nodes[id].bound >= U);
        if (toPrune.length) {
          const names = toPrune.map((id) => nodes[id].label + " (" + fmt(nodes[id].bound) + ")").join(", ");
          toPrune.forEach((id) => { nodes[id].status = "pruned"; prunedCount++; live.splice(live.indexOf(id), 1); });
          snap({
            phase: "prune", title: `Prune every live node with bound ≥ ${U}`,
            text: `<p>We now have a tour of cost U = <b>${U}</b>. Live nodes ${names} all have bound ≥ ${U}: none of their tours can be cheaper, so they are <b>pruned</b> without being expanded.</p>` +
              (live.length ? `<p>Still live: ${live.map((id) => nodes[id].label + " (" + nodes[id].bound + ")").join(", ")}.</p>` : `<p>No live nodes remain.</p>`),
            matrix: mview(nodes[bestId], { cls: tourCls(nodes[bestId]) }, `Node ${nodes[bestId].label}: best tour so far`),
            graph: graphOf(nodes[bestId], { tour: nodes[bestId].tour }), prunedNow: toPrune,
          });
        }
      }
    }

    // ---------- done ----------
    const bestNode = bestId !== null ? nodes[bestId] : null;
    const fact = (k) => (k <= 1 ? 1 : k * fact(k - 1));
    const pathIds = [];
    if (bestNode) { let p = bestNode; while (p) { pathIds.unshift(p.id); p = p.parent !== null ? nodes[p.parent] : null; } }
    snap({
      phase: "done", title: bestNode ? `Optimal tour found: cost ${U}` : "No tour exists",
      text: bestNode
        ? `<p>No live nodes remain, so the best tour found is <b>optimal</b>:</p>
           <div class="formula">${tourTxt(bestNode)}</div>
           <p>The search generated <b>${generated}</b> nodes, expanded ${expanded}, and pruned ${prunedCount}. At most ${maxLive} live nodes were stored at once. Brute force would examine all (n − 1)! = ${fact(n - 1)} tours.</p>`
        : `<p>Every branch turned out infeasible: this matrix has no tour with finite cost.</p>`,
      matrix: bestNode ? mview(bestNode, { cls: tourCls(bestNode) }, `Node ${bestNode.label}: optimal tour`) : blankView(M0, {}, "Matrix A"),
      graph: graphOf(bestNode, { tour: bestNode ? bestNode.tour : null }),
      path: pathIds,
    });

    return { n, A: M0, steps, nodes, U, bestId, strategy };

    // ---------- helpers that need closure state ----------
    function tourCls(x) {
      const c = {};
      if (x && x.finalEdges) x.finalEdges.forEach((e) => { if (x.rows.includes(e[0]) && x.cols.includes(e[1])) c[key(e[0], e[1])] = "tour"; });
      return c;
    }

    function tourTxt(x) {
      const order = x.tour.concat([x.tour[0]]);
      const parts = [];
      for (let k = 0; k < order.length - 1; k++) parts.push(A[order[k]][order[k + 1]]);
      return order.map(city).join(" → ") + "&nbsp;&nbsp;cost " + parts.join(" + ") + " = <b>" + x.tourCost + "</b>";
    }

    function handleChild(y) {
      const res = { text: "", improved: false, complete: null };
      if (y.bound === INF) { y.status = "infeasible"; return res; }
      if (y.rows.length === 2) {
        const [r1, r2] = y.rows, [c1, c2] = y.cols;
        const options = [[[r1, c1], [r2, c2]], [[r1, c2], [r2, c1]]];
        let bestOpt = null;
        for (const opt of options) {
          if (opt.some((e) => y.m[e[0]][e[1]] === INF)) continue;
          const edges = y.included.concat(opt);
          const order = tourFrom(edges, n);
          if (!order) continue;
          const c = edges.reduce((s, e) => s + cost(e), 0);
          if (!bestOpt || c < bestOpt.c) bestOpt = { opt, order, c, edges };
        }
        if (!bestOpt) {
          y.status = "infeasible";
          res.text = `<p>The last two edges cannot complete a tour here, so ${y.label} is <b>infeasible</b>.</p>`;
          return res;
        }
        y.finalEdges = bestOpt.opt;
        y.tour = bestOpt.order;
        y.tourCost = bestOpt.c;
        const better = bestOpt.c < U;
        const oldU = U;
        if (better) {
          if (bestId !== null) nodes[bestId].status = "replaced";
          U = bestOpt.c; bestId = y.id; y.status = "solution"; res.improved = true;
        } else { y.status = "pruned"; prunedCount++; }
        const cls = {};
        bestOpt.opt.forEach((e) => (cls[key(e[0], e[1])] = "tour"));
        res.text = `<p>Only a 2 × 2 matrix is left, so the last two edges are forced. See the next step.</p>`;
        res.complete = {
          phase: better ? "solution" : "prune",
          title: better ? `Complete tour at ${y.label}: new best U = ${U}` : `Complete tour at ${y.label}: not better`,
          text: `<p>With two rows and two columns left, the remaining edges are forced: ${bestOpt.opt.map(edgeTxt).join(" and ")}. Together with ${y.included.map(edgeTxt).join(", ")}, they form a complete tour:</p>
                 <div class="formula">${tourTxt(y)}</div>` +
            (better
              ? `<p>${oldU === INF ? "This is the first tour we have found" : "It beats the previous best (" + oldU + ")"}, so it becomes the best solution: <b>U = ${U}</b>. From now on, any node with bound ≥ ${U} can be pruned.</p>`
              : `<p>Its cost is not below U = ${oldU}, so it is discarded.</p>`),
          matrix: mview(y, { cls }, `Node ${y.label}: the last two edges are forced`),
          graph: graphOf(y, { tour: bestOpt.order }),
          enode: null,
        };
        return res;
      }
      if (y.bound >= U) {
        y.status = "pruned"; prunedCount++;
        res.text = `<p>Its bound ${y.bound} is already ≥ U = ${U}, so ${y.label} is <b>pruned</b> immediately.</p>`;
        return res;
      }
      live.push(y.id);
      res.text = `<p>${y.label} joins the live nodes.</p>`;
      return res;
    }
  }

  // ---------- presets ----------
  const BOOK = [
    [INF, 17, 7, 35, 18],
    [9, INF, 5, 14, 19],
    [29, 24, INF, 30, 12],
    [27, 21, 25, INF, 48],
    [15, 16, 28, 18, INF],
  ];
  // The book's split edges, keyed by the decisions made on the path from the root.
  const BOOK_SCRIPT = { "": [2, 4], "+35": [1, 2], "+35-23": [0, 2], "+35-23+13": [3, 1] };
  const BOOK_NOTES = {
    "-35": "The book shows bound 75 for this node because it reduces row 3 only. Column 5 then still has no 0; reducing it by 11 as well gives the tighter bound 86. Both are valid lower bounds, and D is never expanded either way.",
    "+35-23-13": "The book shows 77 here (row 1 reduced by 10 only). Reducing column 3 by 4 as well gives the tighter bound 81.",
  };

  function randomInstance(n, seed) {
    let s = seed >>> 0 || 1;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const A = [];
    for (let i = 0; i < n; i++) {
      A.push([]);
      for (let j = 0; j < n; j++) A[i].push(i === j ? INF : 3 + Math.floor(rnd() * 46));
    }
    return A;
  }

  const api = { solveTSP, BOOK, BOOK_SCRIPT, BOOK_NOTES, randomInstance, INF, penalties, reduce };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.BBEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
