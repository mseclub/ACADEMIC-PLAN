/* planner.js: the interactive Study Plan page (data in plan-data.js).
   - Roadmap: the official plan. Tap a course to see its details, what it needs and what it unlocks.
   - My plan: move courses between terms (drag, or the "Move to" buttons). Only moves that keep every
     prerequisite in an earlier term are allowed. Saved in this browser only.
   - Finished: tap a course, then "Mark as finished"; the bar above the board shows credit hours finished.
   - Credit load per term: 12 to 19 is normal; under 12 is an underload, over 19 an overload. Summer is exempt.
   - Critical chain: the longest run of courses that each need the one before. Normally no need to edit. */
(function () {
  var P = window.MSE_PLAN, root = document.getElementById("planner");
  if (!P || !root) return;
  var KEY = "mse-planner-v1", MAX_ADDED = 6;
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var byCode = {}, elByCode = {};
  P.courses.forEach(function (c) { byCode[c.code] = c; });
  P.electives.forEach(function (e) { elByCode[e.code] = e; });
  var isSlot = function (c) { return /^MSE 4XX/.test(c.code); };
  var STANDING = /standing/i;

  /* ---------- State: the default plan, plus the visitor's own plan saved in this browser ---------- */
  function defaults() {
    var p = {}; P.courses.forEach(function (c) { p[c.code] = c.term; });
    return { place: p, chosen: {}, done: {}, added: [], order: P.terms.map(function (t) { return t.id; }) };   // done: courses the student has finished   // added: terms the student created (any position)
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (!s || !s.place) return defaults();
      var d = defaults(); Object.keys(d.place).forEach(function (k) { if (!s.place[k]) s.place[k] = d.place[k]; });   // courses added to the plan later
      s.chosen = s.chosen || {}; s.done = s.done || {};
      if (!s.order) {                                            // plans saved by the first version: extra terms went at the end
        s.added = []; s.order = d.order.slice();
        for (var i = 1; i <= (s.extra || 0); i++) { s.added.push({ id: "x" + i, kind: "regular" }); s.order.push("x" + i); }
        delete s.extra;
      }
      return s;
    } catch (e) { return defaults(); }
  }
  /* Every change goes through save(), which also keeps the undo / redo history (last 50 steps, this visit only). */
  var past = [], future = [], last = "";
  function store() { try { localStorage.setItem(KEY, last); } catch (e) {} }
  function save() {
    var now = JSON.stringify(mine);
    if (now === last) return;
    past.push(last); if (past.length > 50) past.shift(); future = [];
    last = now; store(); undoState();
  }
  function step(back) {                                          // back = true: undo, false: redo
    var from = back ? past : future, to = back ? future : past;
    if (!from.length) return;
    to.push(last); last = from.pop(); mine = JSON.parse(last); store();
    draw(); if (selected) showPanel(); undoState();
    $("pl-total").textContent = back ? "Undone." : "Redone.";
  }
  function undoState() {
    var u = $("pl-undo"), r = $("pl-redo"); if (!u) return;
    u.disabled = !past.length; r.disabled = !future.length;
  }
  var mine = load(), official = defaults(), mode = "road", selected = null, filter = "all", crit = false;
  last = JSON.stringify(mine);                                   // starting point for undo
  var plan = function () { return mode === "plan" ? mine : official; };

  function terms() {                                            // the terms in order, including any the student added
    var pl = plan(), n = { summer: 0, regular: 0 };
    return pl.order.map(function (id) {
      var off = P.terms.filter(function (t) { return t.id === id; })[0]; if (off) return off;
      var a = pl.added.filter(function (x) { return x.id === id; })[0]; if (!a) return null;
      var k = a.kind === "summer"; n[a.kind]++;
      return { id: id, year: k ? "Added summer term" : "Added term", label: (k ? "Summer term " : "Extra term ") + n[a.kind], summer: k, extra: true };
    }).filter(Boolean);
  }
  var order = function (id) { var t = terms(); for (var i = 0; i < t.length; i++) if (t[i].id === id) return i; return -1; };
  var termOf = function (id) { return terms().filter(function (t) { return t.id === id; })[0]; };
  var termName = function (id) { var t = termOf(id); return t ? (t.extra ? t.label : t.summer ? "Summer" : t.year + " · " + t.label) : ""; };

  /* ---------- Rules ---------- */
  function chosenOf(c) { var e = plan().chosen[c.code]; return e ? elByCode[e] : null; }
  function pre(c) { var e = chosenOf(c); return e ? c.pre.concat(e.pre) : c.pre; }       // a chosen elective brings its own prerequisites
  function dependents(code) { return P.courses.filter(function (c) { return pre(c).indexOf(code) !== -1; }); }
  function coDependents(code) { return P.courses.filter(function (c) { return c.co.indexOf(code) !== -1; }); }
  function check(code, termId) {                                // reasons why a course cannot be in this term (empty = fine)
    var c = byCode[code], o = order(termId), place = plan().place, why = [], t = termOf(termId);
    if (c.noSummer && t && t.summer) why.push("not offered in summer");
    pre(c).forEach(function (p) {
      if (STANDING.test(p)) { if (o < order(P.standing[p])) why.push(p + " needed (" + termName(P.standing[p]) + " or later)"); }
      else if (byCode[p] && order(place[p]) >= o) why.push(p + " must be passed in an earlier term");
    });
    c.co.forEach(function (p) { if (byCode[p] && order(place[p]) > o) why.push("take with or after " + p); });
    dependents(code).forEach(function (d) { if (d.code !== code && order(place[d.code]) <= o) why.push(d.code + " needs this first"); });
    coDependents(code).forEach(function (d) { if (order(place[d.code]) < o) why.push(d.code + " is taken with this"); });
    return why;
  }
  function credits(termId) { return P.courses.reduce(function (s, c) { return s + (plan().place[c.code] === termId ? c.cr : 0); }, 0); }
  function load_(t) {
    var n = credits(t.id);
    if (t.summer) return { k: "exempt", t: n + " cr · exempt" };
    if (t.extra && n === 0) return { k: "empty", t: "empty" };
    return n < P.load.min ? { k: "under", t: n + " cr · underload" } : n > P.load.max ? { k: "over", t: n + " cr · overload" } : { k: "ok", t: n + " cr" };
  }

  /* ---------- Longest prerequisite chain (fixed, from the course list) ---------- */
  var chain = (function () {
    var hard = function (c) { return c.pre.filter(function (p) { return byCode[p]; }); };
    var depth = {}, height = {};
    function D(c) { if (depth[c.code] == null) depth[c.code] = 1 + Math.max.apply(null, [0].concat(hard(c).map(function (p) { return D(byCode[p]); }))); return depth[c.code]; }
    function Hh(c) { if (height[c.code] == null) height[c.code] = 1 + Math.max.apply(null, [0].concat(P.courses.filter(function (x) { return hard(x).indexOf(c.code) !== -1; }).map(Hh))); return height[c.code]; }
    P.courses.forEach(function (c) { D(c); Hh(c); });
    var L = Math.max.apply(null, P.courses.map(function (c) { return depth[c.code]; })), on = {};
    P.courses.forEach(function (c) { if (depth[c.code] + height[c.code] - 1 === L) on[c.code] = true; });
    var path = [], cur = P.courses.filter(function (c) { return on[c.code] && depth[c.code] === 1; })[0];
    while (cur) { path.push(cur.code); cur = P.courses.filter(function (x) { return on[x.code] && hard(x).indexOf(cur.code) !== -1 && depth[x.code] === depth[cur.code] + 1; })[0]; }
    return { on: on, path: path, L: L };
  })();
  function related(code) {                                       // every course needed before the selected one (all the way back)
    var before = {};
    (function up(c) { pre(byCode[c]).concat(byCode[c].co).forEach(function (p) { if (byCode[p] && !before[p] && p !== code) { before[p] = 1; up(p); } }); })(code);
    return { before: before };
  }

  /* ---------- Page structure ---------- */
  root.innerHTML =
    '<div class="pl-bar">' +
      '<div class="pl-seg" role="group" aria-label="View"><button type="button" data-mode="road" aria-pressed="true">Official roadmap</button><button type="button" data-mode="plan" aria-pressed="false">My plan</button></div>' +
      '<button type="button" class="pl-switch" id="pl-crit" aria-pressed="false"><span class="pl-knob" aria-hidden="true"></span>Critical chain</button>' +
      '<span class="pl-spacer"></span>' +
      '<span class="pl-addwrap pl-planonly"><button type="button" class="btn btn-ghost" id="pl-add" aria-expanded="false" aria-controls="pl-addmenu">Add a term</button>' +
        '<span class="pl-addmenu" id="pl-addmenu" hidden><button type="button" data-add="summer">Summer term</button><button type="button" data-add="regular">Regular term</button></span></span>' +
      '<span class="pl-undo pl-planonly" role="group" aria-label="History"><button type="button" class="btn btn-ghost" id="pl-undo" title="Undo (Ctrl+Z)" disabled><span aria-hidden="true">↶</span> Undo</button>' +
        '<button type="button" class="btn btn-ghost" id="pl-redo" title="Redo (Ctrl+Shift+Z)" disabled>Redo <span aria-hidden="true">↷</span></button></span>' +
      '<button type="button" class="btn btn-ghost pl-planonly" id="pl-reset">Reset</button>' +
      '<button type="button" class="btn" id="pl-pdf">Download PDF</button>' +
    '</div>' +
    '<div class="filters" id="pl-filters" role="group" aria-label="Highlight a group of courses"></div>' +
    '<p class="meta pl-hint" id="pl-hint"></p>' +
    '<div class="pl-crit-note" id="pl-crit-note" hidden></div>' +
    '<div class="pl-legend" aria-hidden="true"><span><i class="ld ok"></i>12–19 credits</span><span><i class="ld under"></i>under 12</span><span><i class="ld over"></i>over 19</span><span><i class="ld exempt"></i>summer: exempt</span><span><i class="ld rel-b"></i>needed first</span></div>' +
    '<div class="pl-prog" id="pl-prog"><div class="pl-prog-text" id="pl-prog-text"></div><div class="pl-prog-bar" aria-hidden="true"><span id="pl-prog-fill"></span></div></div>' +
    '<div class="pl-layout"><div class="pl-board" id="pl-board"></div>' +
    '<aside class="pl-panel" id="pl-panel" aria-label="Course details"><div class="pl-empty"><p class="lead">Tap any course</p><p class="meta">See what it covers and everything you need to pass before it.</p></div></aside></div>' +
    '<p class="meta pl-total" id="pl-total" role="status" aria-live="polite"></p>';
  var $ = function (id) { return document.getElementById(id); };
  var board = $("pl-board"), panel = $("pl-panel");
  var cats = Object.keys(P.categories);
  $("pl-filters").innerHTML = '<button type="button" data-f="all" aria-pressed="true">All</button>' +
    cats.map(function (k) { return '<button type="button" data-f="' + k + '" aria-pressed="false"><i class="pl-dot" data-cat="' + k + '"></i>' + esc(P.categories[k].label) + '</button>'; }).join("");
  function paintCats(scope) { Array.prototype.forEach.call(scope.querySelectorAll("[data-cat]"), function (el) { el.style.setProperty("--c", P.categories[el.getAttribute("data-cat")].color); }); }
  paintCats($("pl-filters"));
  $("pl-crit-note").innerHTML = '<strong>Longest chain: ' + chain.L + ' courses in a row.</strong> Each needs the one before it, so failing or delaying one can delay graduation:<br>' + chain.path.map(esc).join(' <span aria-hidden="true">→</span> ');

  /* ---------- Draw the board ---------- */
  function chip(c) {
    var e = chosenOf(c), code = e ? e.code : c.code.replace(/-\d$/, ""), title = e ? e.title : c.title;
    var bad = mode === "plan" && check(c.code, plan().place[c.code]).length, fin = !!mine.done[c.code];
    return '<button type="button" class="pl-c" data-code="' + esc(c.code) + '" data-cat="' + c.cat + '" aria-label="' + esc(code + ", " + title + ", " + c.cr + " credits" + (fin ? ", finished" : "")) + '">' +
      '<span class="pl-code">' + (fin ? '<span class="pl-tick" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M3.2 6.3l1.9 1.9 3.8-4.3"/></svg></span>' : "") + esc(code) + (bad ? ' <span class="pl-warn" title="Check prerequisites">!</span>' : "") + '</span>' +
      '<span class="pl-title">' + esc(title) + (e ? ' <span class="pl-slot">' + esc(c.title) + '</span>' : "") + '</span><span class="pl-cr">' + c.cr + '</span></button>';
  }
  function draw() {
    var t = terms(), groups = [], seen = {};
    t.forEach(function (x) { if (!seen[x.year]) { seen[x.year] = { year: x.year, list: [] }; groups.push(seen[x.year]); } seen[x.year].list.push(x); });
    board.innerHTML = groups.map(function (g) {
      return '<section class="pl-year' + (g.list[0].summer ? " pl-summer" : "") + '"><h2 class="pl-yh">' + esc(g.year) + '</h2><div class="pl-terms">' + g.list.map(function (x) {
        var l = load_(x), list = P.courses.filter(function (c) { return plan().place[c.code] === x.id; });
        var tools = x.extra && mode === "plan" ?
          '<button type="button" class="pl-grip" data-grip="' + x.id + '" aria-label="Drag to move ' + esc(x.label) + '" title="Drag to move this term"><span aria-hidden="true">⠿</span></button>' : "";
        var tools2 = x.extra && mode === "plan" ?
          '<span class="pl-tmove"><button type="button" data-tmove="-1" data-t="' + x.id + '" aria-label="Move ' + esc(x.label) + ' earlier">◀</button><button type="button" data-tmove="1" data-t="' + x.id + '" aria-label="Move ' + esc(x.label) + ' later">▶</button>' +
          (!list.length ? '<button type="button" data-rm="' + x.id + '" aria-label="Remove ' + esc(x.label) + '">×</button>' : "") + '</span>' : "";
        return '<div class="pl-term' + (x.summer ? " summer" : "") + (x.extra ? " added" : "") + '" data-term="' + x.id + '"><div class="pl-th">' + tools + '<span>' + esc(x.label) + '</span>' +
          '<span class="pl-load ' + l.k + '">' + l.t + '</span>' + tools2 + '</div>' +
          '<div class="pl-list">' + (list.length ? list.map(chip).join("") : '<p class="pl-none">' + (mode === "plan" ? "Drop courses here" : "") + '</p>') + '</div></div>';
      }).join("") + '</div></section>';
    }).join("");
    paintCats(board);
    // highlights
    var rel = selected ? related(selected) : null;
    Array.prototype.forEach.call(board.querySelectorAll(".pl-c"), function (b) {
      var code = b.getAttribute("data-code"), c = byCode[code];
      b.classList.toggle("is-sel", code === selected);
      b.classList.toggle("is-done", !!mine.done[code]);
      b.classList.toggle("is-before", !!(rel && rel.before[code]));
      b.classList.toggle("is-crit", crit && !!chain.on[code]);
      b.classList.toggle("is-off", (filter !== "all" && c.cat !== filter) || (crit && !chain.on[code]) || (!!rel && code !== selected && !rel.before[code]));
    });
    var total = P.courses.reduce(function (s, c) { return s + c.cr; }, 0), heavy = 0, light = 0;
    t.forEach(function (x) { var l = load_(x); if (l.k === "over") heavy++; if (l.k === "under") light++; });
    $("pl-total").textContent = total + " of " + P.totalCredits + " credit hours planned" + (mode === "plan" ? " · " + (heavy ? heavy + " overloaded term" + (heavy > 1 ? "s" : "") : "no overloads") + " · " + (light ? light + " light term" + (light > 1 ? "s" : "") : "no underloads") : "");
    var fin = P.courses.filter(function (c) { return mine.done[c.code]; }), finCr = fin.reduce(function (s, c) { return s + c.cr; }, 0);
    var pct = Math.min(100, Math.round(finCr / P.totalCredits * 100));
    $("pl-prog-text").innerHTML = fin.length ? '<strong>' + finCr + ' of ' + P.totalCredits + ' credit hours finished</strong> (' + pct + '%) · ' + fin.length + ' course' + (fin.length > 1 ? "s" : "") :
      'Tap a course and press <strong>Mark as finished</strong> to track your progress.';
    $("pl-prog-fill").style.width = pct + "%";
    $("pl-hint").textContent = mode === "plan" ? "Drag a course to another term (on a phone: press and hold, then drag), or tap it and use “Move to”. Your plan is saved in this browser." :
      "This is the official plan. Tap a course to see everything you need to pass before it. Switch to “My plan” to arrange your own.";
    root.classList.toggle("pl-planning", mode === "plan");
  }

  /* ---------- Details panel ---------- */
  function link(code) { return byCode[code] ? '<button type="button" class="pl-link" data-go="' + esc(code) + '">' + esc(code) + '</button>' : '<span class="pl-link plain">' + esc(code) + '</span>'; }
  function list(a) { return a.length ? a.map(link).join(" ") : '<span class="meta">None</span>'; }
  var areaPick = "all";
  function showPanel(focus) {
    if (!selected) { panel.classList.remove("open"); panel.innerHTML = '<div class="pl-empty"><p class="lead">Tap any course</p><p class="meta">See what it covers and everything you need to pass before it.</p></div>'; return; }
    var c = byCode[selected], e = chosenOf(c), cat = P.categories[c.cat], here = plan().place[c.code];
    var h = '<div class="pl-ph"><p class="tag"><i class="pl-dot" data-cat="' + c.cat + '"></i>' + esc(cat.label) + '</p><button type="button" class="pl-x" id="pl-close" aria-label="Close details">×</button></div>' +
      '<h2 tabindex="-1" id="pl-ptitle">' + esc(e ? e.code + " " + e.title : c.code.replace(/-\d$/, "") + " " + c.title) + '</h2>' +
      '<p class="meta">' + c.cr + ' credit' + (c.cr === 1 ? "" : "s") + ' · ' + c.lt + ' lecture h · ' + c.lb + ' lab h · ' + esc(termName(here)) + '</p>';
    var fin = !!mine.done[c.code];
    h += '<p><button type="button" class="btn ' + (fin ? "btn-ghost " : "") + 'pl-donebtn' + (fin ? " is-done" : "") + '" data-done="' + esc(c.code) + '" aria-pressed="' + fin + '">' +
      (fin ? '<span aria-hidden="true">✓</span> Finished · tap to unmark' : 'Mark as finished') + '</button></p>';
    var d = e ? e.desc : c.desc;
    var real = e ? e.code : (/XX/.test(c.code) ? "" : c.code);   // no bulletin link for placeholder slots
    h += d ? '<p>' + esc(d) + '</p>' : "";
    var tg = (window.MSE_CONFIG && window.MSE_CONFIG.telegram || []).filter(function (g) { return real && g.codes.indexOf(real) !== -1; })[0];
    if (tg && /^https:\/\/t\.me\//.test(tg.url)) h += '<p class="meta"><a href="' + esc(tg.url) + '" target="_blank" rel="noopener noreferrer">Join the ' + esc(tg.label || tg.codes.join(" & ")) + ' Telegram group ↗</a></p>';
    if (real) h += '<p class="meta"><a href="https://bulletin.kfupm.edu.sa/course-detail?course_code=' + encodeURIComponent(real.replace(" ", "")) + '" target="_blank" rel="noopener">View ' + esc(real) + ' in the KFUPM Bulletin</a></p>';
    var all = Object.keys(related(c.code).before).filter(function (k) { return pre(c).indexOf(k) === -1 && c.co.indexOf(k) === -1; });
    h += '<dl class="pl-facts"><div><dt>Needs first</dt><dd>' + list(pre(c)) + '</dd></div>' + (c.co.length ? '<div><dt>Taken in the same term (or before)</dt><dd>' + list(c.co) + '</dd></div>' : "") +
      (all.length ? '<div><dt>Which in turn need</dt><dd>' + list(all.sort(function (a, b) { return order(plan().place[a]) - order(plan().place[b]); })) + '</dd></div>' : "") + '</dl>';
    if (c.noSummer) h += '<p class="pl-flag pl-nosum">Not offered in the summer term.</p>';
    if (chain.on[c.code]) h += '<p class="pl-flag">On the critical chain: delaying this course can delay graduation.</p>';
    if (mode === "plan") {
      var why = check(c.code, here);
      if (why.length) h += '<p class="msg error">' + why.map(esc).join("<br>") + '</p>';
      h += '<h3>Move to</h3><div class="pl-move">' + terms().map(function (t) {
        var w = check(c.code, t.id), cur = t.id === here;
        return '<button type="button" data-move="' + t.id + '"' + (cur ? ' aria-current="true" disabled' : w.length ? ' class="is-blocked" aria-disabled="true" title="' + esc(w[0]) + '"' : "") + '>' + esc(t.extra ? t.label : t.summer ? "Summer" : t.year.replace("Year ", "Y") + " " + t.label) + '</button>';
      }).join("") + '</div>';
    }
    if (isSlot(c)) {
      var other = Object.keys(plan().chosen).filter(function (k) { return k !== c.code; }).map(function (k) { return plan().chosen[k]; });
      h += '<h3>Choose an MSE elective</h3><p class="meta">Pick 2 electives in total. The areas are the department’s five elective areas.</p>' +
        '<div class="filters pl-areas"><button type="button" data-area="all" aria-pressed="' + (areaPick === "all") + '">All</button>' +
        Object.keys(P.areas).map(function (k) { return '<button type="button" data-area="' + k + '" aria-pressed="' + (areaPick === k) + '">' + esc(P.areas[k]) + '</button>'; }).join("") + '</div><ul class="pl-elist">' +
        P.electives.filter(function (x) { return areaPick === "all" || x.area === areaPick; }).map(function (x) {
          var taken = other.indexOf(x.code) !== -1, mineE = e && e.code === x.code;
          return '<li class="' + (mineE ? "chosen" : "") + '"><div><strong>' + esc(x.code) + '</strong> ' + esc(x.title) + '<br><span class="meta">' + esc(P.areas[x.area]) + ' · needs: ' + esc(x.preText || "none") + '</span></div>' +
            (mode === "plan" ? (mineE ? '<button type="button" class="btn btn-ghost" data-pick="">Remove</button>' : '<button type="button" class="btn" data-pick="' + esc(x.code) + '"' + (taken ? " disabled" : "") + '>' + (taken ? "Chosen" : "Choose") + '</button>') : "") + '</li>';
        }).join("") + '</ul>' + (mode === "plan" ? "" : '<p class="meta">Switch to “My plan” to choose your electives.</p>');
    } else if (/XXX/.test(c.code)) {
      h += '<p class="note">Choose from the courses approved for this slot. Check the KFUPM Undergraduate Bulletin or ask your advisor.</p>';
    }
    panel.innerHTML = h; paintCats(panel); panel.classList.add("open");
    if (focus) $("pl-ptitle").focus();
  }
  function select(code, focus) { selected = code; areaPick = "all"; draw(); showPanel(focus); }

  /* ---------- Changes ---------- */
  function move(code, termId) {
    if (check(code, termId).length) { explain(code, termId); return false; }
    mine.place[code] = termId; save(); draw(); if (selected) showPanel(); return true;
  }
  root.addEventListener("click", function (ev) {
    var t = ev.target.closest("button"); if (!t || !root.contains(t)) return;
    if (t.hasAttribute("data-mode")) { mode = t.getAttribute("data-mode"); Array.prototype.forEach.call(t.parentNode.children, function (b) { b.setAttribute("aria-pressed", String(b === t)); }); draw(); showPanel(); }
    else if (t.id === "pl-crit") { crit = !crit; t.setAttribute("aria-pressed", String(crit)); $("pl-crit-note").hidden = !crit; draw(); }
    else if (t.hasAttribute("data-f")) { filter = t.getAttribute("data-f"); Array.prototype.forEach.call(t.parentNode.children, function (b) { b.setAttribute("aria-pressed", String(b === t)); }); draw(); }
    else if (t.id === "pl-add") { var m = $("pl-addmenu"), open = m.hidden; m.hidden = !open; t.setAttribute("aria-expanded", String(open)); }
    else if (t.hasAttribute("data-add")) { addTerm(t.getAttribute("data-add")); $("pl-addmenu").hidden = true; $("pl-add").setAttribute("aria-expanded", "false"); }
    else if (t.hasAttribute("data-rm")) { removeTerm(t.getAttribute("data-rm")); }
    else if (t.hasAttribute("data-tmove")) { var id = t.getAttribute("data-t"), i = mine.order.indexOf(id), j = i + +t.getAttribute("data-tmove"); if (j >= 0 && j < mine.order.length) moveTerm(id, mine.order[j], j > i ? "after" : "before", t.getAttribute("data-tmove")); }
    else if (t.id === "pl-pdf") { if (mode === "plan") exportPDF(); else officialPDF(); }
    else if (t.id === "pl-undo" || t.id === "pl-redo") { step(t.id === "pl-undo"); }
    else if (t.hasAttribute("data-done")) { toggleDone(t.getAttribute("data-done")); }
    else if (t.id === "pl-reset") { var keep = mine.done; mine = defaults(); mine.done = keep; save(); draw(); if (selected) showPanel(); $("pl-total").textContent = "Plan reset. Press Undo to bring it back."; }
    else if (t.classList.contains("pl-grip")) { /* the handle only drags */ }
    else if (t.classList.contains("pl-c")) { if (dragJustEnded && (dragJustEnded === t || dragJustEnded.contains(t))) return; var code = t.getAttribute("data-code"); select(selected === code ? null : code, ev.detail === 0); }
    else if (t.hasAttribute("data-go")) select(t.getAttribute("data-go"), true);
    else if (t.id === "pl-close") { var was = selected; select(null); var b = board.querySelector('[data-code="' + was + '"]'); if (b) b.focus(); }
    else if (t.hasAttribute("data-move")) move(selected, t.getAttribute("data-move"));
    else if (t.hasAttribute("data-area")) { areaPick = t.getAttribute("data-area"); showPanel(); }
    else if (t.hasAttribute("data-pick")) { var v = t.getAttribute("data-pick"); if (v) mine.chosen[selected] = v; else delete mine.chosen[selected]; save(); draw(); showPanel(); }
  });
  document.addEventListener("keydown", function (e) {             // Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo, on the Study Plan page in My plan
    if (!(e.ctrlKey || e.metaKey) || mode !== "plan" || !root.offsetParent || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    var k = e.key.toLowerCase();
    if (k === "z" || k === "y") { e.preventDefault(); step(k === "z" && !e.shiftKey); }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && selected && !document.querySelector(".pl-ghost")) { var was = selected; select(null); var b = board.querySelector('[data-code="' + was + '"]'); if (b) b.focus(); } });

  /* ---------- Added terms: create, remove, move anywhere ---------- */
  function addTerm(kind) {
    if (mine.added.length >= MAX_ADDED) { $("pl-total").textContent = "You can add up to " + MAX_ADDED + " terms."; return; }
    var n = 1; while (mine.order.indexOf("x" + n) !== -1) n++;
    mine.added.push({ id: "x" + n, kind: kind }); mine.order.push("x" + n); save(); draw();
    $("pl-total").textContent = (kind === "summer" ? "Summer" : "Extra") + " term added at the end. Drag it by its ⠿ handle (or use ◀ ▶) to put it where you want.";
    var el = board.querySelector('[data-term="x' + n + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }
  function removeTerm(id) {
    if (P.courses.some(function (c) { return mine.place[c.code] === id; })) return;
    mine.added = mine.added.filter(function (a) { return a.id !== id; }); mine.order = mine.order.filter(function (x) { return x !== id; }); save(); draw();
  }
  function moveTerm(id, target, where, focusDir) {                // puts term "id" before or after "target"; refused if it would break a prerequisite
    if (id === target) return;
    var old = mine.order.slice(), o = old.filter(function (x) { return x !== id; }), k = o.indexOf(target);
    o.splice(where === "after" ? k + 1 : k, 0, id); mine.order = o;
    var bad = null;
    P.courses.forEach(function (c) { if (!bad) { var w = check(c.code, mine.place[c.code]); if (w.length) bad = c.code.replace(/-\d$/, "") + ": " + w[0]; } });
    if (bad) { mine.order = old; popup("Can't move the term there", [bad.charAt(0).toUpperCase() + bad.slice(1) + "."]); return; }
    save(); draw(); if (selected) showPanel();
    if (focusDir) { var b = board.querySelector('[data-t="' + id + '"][data-tmove="' + focusDir + '"]'); if (b) b.focus(); }
  }

  /* ---------- Drag and drop (mouse: drag; touch: press and hold, then drag) ---------- */
  var drag = null, dragJustEnded = false, holdTimer = 0;
  function startTermDrag(id, el, x, y) {
    var box = el.closest(".pl-term"), r = box.getBoundingClientRect();
    drag = { term: id, el: box, over: null, dx: Math.min(x - r.left, 120), dy: 18 };
    var g = document.createElement("div"); g.className = "pl-ghost pl-tghost"; g.textContent = termName(id); document.body.appendChild(g); drag.ghost = g;
    box.classList.add("is-drag"); document.documentElement.classList.add("pl-dragging");
    moveGhost(x, y); scrollLoop();
  }
  function startDrag(code, el, x, y) {
    var r = el.getBoundingClientRect();
    drag = { code: code, el: el, over: null, dx: Math.min(Math.max(x - r.left, 0), r.width), dy: Math.min(Math.max(y - r.top, 0), r.height) };   // keep the card where it was grabbed
    var g = el.cloneNode(true); g.className = "pl-c pl-ghost"; g.removeAttribute("data-code"); g.style.width = el.offsetWidth + "px";
    g.style.setProperty("--c", P.categories[byCode[code].cat].color); document.body.appendChild(g); drag.ghost = g;
    el.classList.add("is-drag"); document.documentElement.classList.add("pl-dragging");
    Array.prototype.forEach.call(board.querySelectorAll(".pl-term"), function (t) { t.classList.add(check(code, t.getAttribute("data-term")).length ? "drop-no" : "drop-ok"); });
    moveGhost(x, y); scrollLoop();
  }
  function moveGhost(x, y) {
    drag.x = x; drag.y = y; drag.ghost.style.transform = "translate(" + (x - drag.dx) + "px," + (y - drag.dy) + "px) rotate(-1.5deg)";
    var under = document.elementFromPoint(x, y), t = under && under.closest ? under.closest(".pl-term") : null;
    if (drag.term) {                                             // moving a whole term: show where it will land
      if (drag.over) drag.over.classList.remove("ins-before", "ins-after");
      drag.over = t && t !== drag.el ? t : null;
      if (drag.over) {
        var r = drag.over.getBoundingClientRect(), side = r.width < board.clientWidth * 0.75 ? (x - r.left < r.width / 2) : (y - r.top < r.height / 2);
        drag.where = side ? "before" : "after"; drag.over.classList.add(side ? "ins-before" : "ins-after");
      }
      return;
    }
    if (drag.over && drag.over !== t) drag.over.classList.remove("drop-here");
    drag.over = t; if (t) t.classList.add("drop-here");
  }
  function scrollLoop() {                                        // scrolls the page while the card is held near the top or bottom edge
    if (!drag) return;
    var h = window.visualViewport ? window.visualViewport.height : innerHeight, m = Math.max(70, h * 0.15), y = drag.y, s = 0;
    if (y < m) s = -Math.ceil(4 + 22 * (m - y) / m);              // the closer to the edge, the faster it scrolls
    else if (y > h - m) s = Math.ceil(4 + 22 * (y - (h - m)) / m);
    if (s) {
      var before = window.pageYOffset;
      window.scrollTo(0, before + s);                            // instant: the page's smooth scrolling is switched off while dragging
      if (window.pageYOffset !== before) moveGhost(drag.x, drag.y);
    }
    requestAnimationFrame(scrollLoop);
  }
  function endDrag(drop) {
    if (!drag) return;
    var d = drag; drag = null; d.ghost.remove(); d.el.classList.remove("is-drag");
    if (d.term) {
      document.documentElement.classList.remove("pl-dragging");
      if (d.over) { d.over.classList.remove("ins-before", "ins-after"); if (drop) moveTerm(d.term, d.over.getAttribute("data-term"), d.where); }
      dragJustEnded = d.el; setTimeout(function () { dragJustEnded = false; }, 400);   // ignore only the click that ends this drag
      return;
    }
    Array.prototype.forEach.call(board.querySelectorAll(".pl-term"), function (t) { t.classList.remove("drop-ok", "drop-no", "drop-here"); });
    if (drop && d.over && d.over.classList) {
      var to = d.over.getAttribute("data-term");
      if (to !== mine.place[d.code]) move(d.code, to);           // if it can't go there, move() pops up the reason
    }
    document.documentElement.classList.remove("pl-dragging");
    dragJustEnded = d.el; setTimeout(function () { dragJustEnded = false; }, 400);   // ignore only the click that ends this drag
  }
  /* ---------- Finished courses ---------- */
  function toggleDone(code) {
    var c = byCode[code], name = code.replace(/-\d$/, "");
    if (mine.done[code]) { delete mine.done[code]; save(); draw(); showPanel(); $("pl-total").textContent = name + " is no longer marked as finished."; return; }
    mine.done[code] = true; save(); draw(); showPanel();
    var missing = pre(c).filter(function (p) { return byCode[p] && !mine.done[p]; });
    $("pl-total").textContent = name + " marked as finished.";
    if (missing.length) popup("Marked " + name + " as finished", ["Heads up: " + missing.map(function (p) { return p.replace(/-\d$/, ""); }).join(", ") + (missing.length > 1 ? " are" : " is") + " not marked as finished yet."]);
  }

  /* ---------- Pop-up that says why a course can't go where it was dropped ---------- */
  var toast = null, toastTimer = 0;
  function where(code) { return termName(mine.place[code]) || "your plan"; }
  function nice(code) { return code.replace(/-\d$/, ""); }
  function explain(code, termId) {                               // the same rules as check(), written out for a person
    var c = byCode[code], o = order(termId), place = mine.place, why = [], t = termOf(termId);
    if (c.noSummer && t && t.summer) why.push(nice(code) + " is not offered in the summer term. Put it in a Fall or Spring term.");
    pre(c).forEach(function (p) {
      if (STANDING.test(p)) { if (o < order(P.standing[p])) why.push("It needs " + p + ", which starts in " + termName(P.standing[p]) + "."); }
      else if (byCode[p] && order(place[p]) >= o) why.push("You must pass " + nice(p) + " first, and it's in " + where(p) + ".");
    });
    c.co.forEach(function (p) { if (byCode[p] && order(place[p]) > o) why.push("It has to be taken with or after " + nice(p) + ", which is in " + where(p) + "."); });
    dependents(code).forEach(function (d) { if (d.code !== code && order(place[d.code]) <= o) why.push(nice(d.code) + " needs this course first, and " + nice(d.code) + " is in " + where(d.code) + "."); });
    coDependents(code).forEach(function (d) { if (order(place[d.code]) < o) why.push(nice(d.code) + " is taken with or after this course, and it's in " + where(d.code) + "."); });
    popup("Can't move " + nice(code) + " to " + termName(termId), why);
  }
  function popup(title, lines) {
    if (!toast) {
      toast = document.createElement("div"); toast.className = "pl-toast"; toast.setAttribute("role", "alert");
      toast.addEventListener("click", hideToast); document.body.appendChild(toast);
    }
    toast.innerHTML = '<button type="button" class="pl-toast-x" aria-label="Close">×</button><strong>' + esc(title) + '</strong>' +
      (lines.length ? '<ul>' + lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join("") + '</ul>' : "");
    toast.classList.remove("is-on"); void toast.offsetWidth; toast.classList.add("is-on");
    clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 4000 + 2000 * lines.length);
  }
  function hideToast() { clearTimeout(toastTimer); if (toast) toast.classList.remove("is-on"); }
  /* Mouse: drag straight away. */
  var press = null;
  board.addEventListener("pointerdown", function (e) {
    if (mode !== "plan" || e.pointerType !== "mouse" || e.button > 0) return;
    var grip = e.target.closest(".pl-grip");
    if (grip) { e.preventDefault(); press = { term: grip.getAttribute("data-grip"), el: grip, x: e.clientX, y: e.clientY }; return; }
    var el = e.target.closest(".pl-c"); if (!el) return;
    e.preventDefault();                                          // no text selection while dragging with a mouse
    press = { code: el.getAttribute("data-code"), el: el, x: e.clientX, y: e.clientY };
  });
  window.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse") return;
    if (drag) { moveGhost(e.clientX, e.clientY); return; }
    if (press && Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y) > 6) { if (press.term) startTermDrag(press.term, press.el, e.clientX, e.clientY); else startDrag(press.code, press.el, e.clientX, e.clientY); press = null; }
  });
  window.addEventListener("pointerup", function (e) { if (e.pointerType !== "mouse") return; press = null; endDrag(true); });

  /* Touch (phones, iPad, Apple Pencil): press and hold for a moment, then drag. Built on touch events, because Safari
     cancels pointer events as soon as it thinks the finger wants to scroll; here the page is held still while dragging. */
  var touch = null;
  board.addEventListener("touchstart", function (e) {
    if (mode !== "plan" || e.touches.length !== 1) return;
    var t = e.touches[0], grip = e.target.closest(".pl-grip");
    if (grip) { startTermDrag(grip.getAttribute("data-grip"), grip, t.clientX, t.clientY); return; }   // the ⠿ handle drags at once
    var el = e.target.closest(".pl-c"); if (!el) return;
    touch = { code: el.getAttribute("data-code"), el: el, x: t.clientX, y: t.clientY };
    el.classList.add("is-press");
    holdTimer = setTimeout(function () {
      if (!touch) return;
      touch.el.classList.remove("is-press");
      if (navigator.vibrate) try { navigator.vibrate(15); } catch (x) {}
      startDrag(touch.code, touch.el, touch.x, touch.y);
    }, 260);
  }, { passive: true });
  board.addEventListener("touchmove", function (e) {
    var t = e.touches[0];
    if (drag) { e.preventDefault(); moveGhost(t.clientX, t.clientY); return; }   // holding the page still while a card is dragged
    if (touch && Math.abs(t.clientX - touch.x) + Math.abs(t.clientY - touch.y) > 10) { clearTimeout(holdTimer); touch.el.classList.remove("is-press"); touch = null; }   // finger moved early: it's a scroll
  }, { passive: false });
  function touchEnd(e) {
    clearTimeout(holdTimer);
    if (touch) { touch.el.classList.remove("is-press"); touch = null; }
    if (drag) { if (e.cancelable) e.preventDefault(); endDrag(e.type === "touchend"); }
  }
  board.addEventListener("touchend", touchEnd); board.addEventListener("touchcancel", touchEnd);
  board.addEventListener("contextmenu", function (e) { if (mode === "plan" && e.target.closest(".pl-c")) e.preventDefault(); });

  /* ---------- Download as PDF: a prerequisite flow chart (one column per term, lines from each prerequisite
     to the course that needs it). Built as a real PDF file in the browser: no library, no server. ---------- */
  function exportPDF() {
    var WIN = { "·": "\\267", "–": "\\226", "—": "\\227", "’": "\\222", "“": "\\223", "”": "\\224", "é": "\\351" };
    function str(t) { return "(" + String(t).replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g, function (ch) { return WIN[ch] || (ch === "→" ? "->" : "?"); }) + ")"; }
    function rgb(hex) { var n = parseInt(hex.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(function (v) { return v.toFixed(3); }).join(" "); }
    function cw(ch, bold) {                                      // width of one Helvetica character, in 1/1000 of the font size
      if (ch === " ") return 278; if ("iljI.,:;'|!".indexOf(ch) > -1) return 240; if ("ftr()-/".indexOf(ch) > -1) return 330;
      if ("mwMW".indexOf(ch) > -1) return 860; if (/[A-Z&]/.test(ch)) return bold ? 720 : 680; if (/[0-9]/.test(ch)) return 556; return bold ? 590 : 540;
    }
    function width(t, size, bold) { var w = 0; for (var i = 0; i < t.length; i++) w += cw(t[i], bold); return w * size / 1000; }
    function fit(t, size, maxW, bold) { if (width(t, size, bold) <= maxW) return t; while (t.length > 1 && width(t + "...", size, bold) > maxW) t = t.slice(0, -1); return t.replace(/\s+$/, "") + "..."; }
    function wrap2(t, size, maxW) {                              // up to two lines
      if (width(t, size) <= maxW) return [t];
      var words = t.split(" "), a = "";
      while (words.length && width((a ? a + " " : "") + words[0], size) <= maxW) a = (a ? a + " " : "") + words.shift();
      if (!a) return [fit(t, size, maxW)];
      return [a, fit(words.join(" "), size, maxW)];
    }
    var CAT = {                                                  // fill, border/text colour for each category (print friendly)
      core: ["#d6eaf8", "#1f6fa8"], math: ["#e3dff9", "#5b4bbf"], general: ["#f4dcf4", "#a23aa5"],
      digital: ["#fbe3cf", "#c0611a"], elective: ["#d3f0ec", "#13877a"], training: ["#fff0c4", "#a87a00"]
    };
    var all = terms(), place = plan().place;
    // ---- layout: one column per term; rows chosen so that chains of courses line up across ----
    var cols = all.map(function (t) { return { t: t, list: P.courses.filter(function (c) { return place[c.code] === t.id; }) }; });
    var colIndex = {}; cols.forEach(function (c, i) { colIndex[c.t.id] = i; });
    var NR = Math.max(7, Math.max.apply(null, cols.map(function (c) { return c.list.length; }))) + 1, rowOf = {};
    var hardPre = function (c) { return pre(c).filter(function (p) { return byCode[p]; }); };
    cols.forEach(function (col, ci) {
      var used = {}, wants = col.list.map(function (c) {
        var best = null;
        hardPre(c).concat(c.co).forEach(function (p) { if (byCode[p] && rowOf[p] != null && colIndex[place[p]] < ci && (best === null || colIndex[place[p]] > colIndex[place[best]])) best = p; });
        return { c: c, want: best ? rowOf[best] : null };
      });
      wants.sort(function (a, b) { return (a.want === null) - (b.want === null) || (a.want || 0) - (b.want || 0); });
      wants.forEach(function (w) {
        var r = w.want;
        if (r === null) { r = 0; while (used[r]) r++; }
        else { for (var d = 0; d < NR; d++) { if (r + d < NR && !used[r + d]) { r = r + d; break; } if (r - d >= 0 && !used[r - d]) { r = r - d; break; } } }
        used[r] = 1; rowOf[w.c.code] = r;
      });
    });
    // ---- page size grows with the number of terms and rows ----
    var M = 26, colW = 86, boxW = 66, pitch = 42, boxH = 30, top = 118;
    var W = Math.max(842, 2 * M + cols.length * colW), H = Math.max(595, top + NR * pitch + 92);
    var ops = [];
    function T(x, y, t, size, bold, col) { ops.push("BT /" + (bold ? "F2" : "F1") + " " + size + " Tf " + rgb(col || "#1a1030") + " rg " + x.toFixed(1) + " " + (H - y).toFixed(1) + " Td " + str(t) + " Tj ET"); }
    function TC(cx, y, t, size, bold, col) { T(cx - width(t, size, bold) / 2, y, t, size, bold, col); }
    function R(x, y, w, h, fill, stroke, lw) { ops.push((fill ? rgb(fill) + " rg " : "") + (stroke ? rgb(stroke) + " RG " + (lw || 0.8) + " w " : "") + x.toFixed(1) + " " + (H - y - h).toFixed(1) + " " + w.toFixed(1) + " " + h.toFixed(1) + " re " + (fill && stroke ? "B" : fill ? "f" : "S")); }
    function RR(x, y, w, h, r, fill, stroke) {                   // rounded box
      var k = r * 0.552, X = x, Y = H - y - h, p = [];
      p.push((X + r) + " " + Y + " m", (X + w - r) + " " + Y + " l", (X + w - r + k) + " " + Y + " " + (X + w) + " " + (Y + r - k) + " " + (X + w) + " " + (Y + r) + " c",
        (X + w) + " " + (Y + h - r) + " l", (X + w) + " " + (Y + h - r + k) + " " + (X + w - r + k) + " " + (Y + h) + " " + (X + w - r) + " " + (Y + h) + " c",
        (X + r) + " " + (Y + h) + " l", (X + r - k) + " " + (Y + h) + " " + X + " " + (Y + h - r + k) + " " + X + " " + (Y + h - r) + " c",
        X + " " + (Y + r) + " l", X + " " + (Y + r - k) + " " + (X + r - k) + " " + Y + " " + (X + r) + " " + Y + " c");
      ops.push(rgb(fill) + " rg " + rgb(stroke) + " RG 0.9 w " + p.join(" ") + " h B");
    }
    function PL(pts, col, dash) {                               // a connector line through several points
      ops.push((dash ? "[2.2 1.8] 0 d " : "[] 0 d ") + rgb(col) + " RG 0.75 w 1 J 1 j " + pts.map(function (p, i) { return p[0].toFixed(1) + " " + (H - p[1]).toFixed(1) + (i ? " l" : " m"); }).join(" ") + " S [] 0 d");
    }
    function ARROW(x, y, col) { ops.push(rgb(col) + " rg " + x.toFixed(1) + " " + (H - y).toFixed(1) + " m " + (x - 4).toFixed(1) + " " + (H - y + 2.2).toFixed(1) + " l " + (x - 4).toFixed(1) + " " + (H - y - 2.2).toFixed(1) + " l h f"); }
    var colX = function (ci) { return M + ci * colW + (colW - boxW) / 2; };
    var rowY = function (r) { return top + r * pitch; };
    // ---- title band and term headers ----
    R(0, 0, W, 6, "#5a00ab");
    R(M, 16, W - 2 * M, 30, "#5a00ab");
    TC(W / 2, 36, "Materials Science & Engineering (MSE) Pre-Requisites Chart (" + P.totalCredits + " Credit-Hours)", 14, true, "#ffffff");
    T(M, 60, "MSE Digital Hub · " + (mode === "plan" ? "My plan · " + new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "Official roadmap"), 8.5, false, "#4b3d7a");
    T(W - M - 330, 60, "Name: ________________________     ID: ______________", 8.5, false, "#1a1030");
    var NAME = { "Year 1": "Freshman", "Year 2": "Sophomore", "Year 3": "Junior", "Year 4": "Senior", "Summer": "Summer" };
    var groups = []; cols.forEach(function (c, ci) { var g = c.t.extra ? c.t.label : (NAME[c.t.year] || c.t.year), last = groups[groups.length - 1]; if (last && last.name === g && !c.t.extra) last.n++; else groups.push({ name: g, start: ci, n: 1, summer: c.t.summer }); });
    groups.forEach(function (g, gi) {
      var x = M + g.start * colW, w = g.n * colW;
      R(x, 70, w, top - 74 + NR * pitch + 4, g.summer ? "#fff8e6" : gi % 2 ? "#f7f5fd" : "#efebfb", "#c9bff0", 0.6);   // column band
      R(x, 70, w, 18, g.summer ? "#ffe9b0" : "#ddd5f7", "#c9bff0", 0.6);
      TC(x + w / 2, 82.5, g.name, 9, true, "#2a0a5e");
    });
    cols.forEach(function (c, ci) { if (!c.t.extra && !c.t.summer) TC(M + ci * colW + colW / 2, 100, c.t.label, 7.5, false, "#4b3d7a"); });
    // ---- connectors (drawn first, so the boxes sit on top) ----
    var chan = {}, lane = {};
    function slot(map, key) { map[key] = (map[key] || 0) + 1; return map[key] - 1; }
    P.courses.forEach(function (c) {
      var bc = colIndex[place[c.code]], br = rowOf[c.code]; if (bc == null) return;
      var bx1 = colX(bc), by = rowY(br) + boxH / 2;
      hardPre(c).forEach(function (p) {
        var ac = colIndex[place[p]], ar = rowOf[p]; if (ac == null || ac >= bc) return;
        var col = CAT[byCode[p].cat][1], ax2 = colX(ac) + boxW, ay = rowY(ar) + boxH / 2;
        var g1 = ax2 + 4 + 3 * (slot(chan, ac) % 4), g2 = bx1 - 4 - 3 * (slot(chan, "in" + bc) % 4);
        if (bc === ac + 1) { var gx = (g1 + g2) / 2; PL([[ax2, ay], [gx, ay], [gx, by], [bx1 - 1, by]], col); }
        else { var ly = rowY(ar) + boxH + 4 + 2.5 * (slot(lane, ar) % 3); PL([[ax2, ay], [g1, ay], [g1, ly], [g2, ly], [g2, by], [bx1 - 1, by]], col); }
        ARROW(bx1, by, col);
      });
      c.co.forEach(function (p) {                                // co-requisites: dashed line
        if (!byCode[p] || (byCode[p].co.indexOf(c.code) !== -1 && p < c.code)) return;   // mutual pairs: draw once
        var ac = colIndex[place[p]], ar = rowOf[p]; if (ac == null) return;
        var ay = rowY(ar) + boxH / 2, x = Math.min(colX(ac), bx1) - 5;
        if (ac === bc) PL([[colX(ac), ay], [x, ay], [x, by], [bx1, by]], "#7a6a9a", true);
        else PL([[colX(Math.min(ac, bc)) + boxW, ac < bc ? ay : by], [colX(Math.max(ac, bc)), ac < bc ? by : ay]], "#7a6a9a", true);
      });
    });
    // ---- course boxes ----
    cols.forEach(function (col, ci) {
      col.list.forEach(function (c) {
        var x = colX(ci), y = rowY(rowOf[c.code]), k = CAT[c.cat], e = chosenOf(c);
        var code = e ? e.code : c.code.replace(/-\d$/, ""), title = e ? e.title : c.title;
        RR(x, y, boxW, boxH, 4, k[0], k[1]);
        T(x + 4, y + 10, fit(code, 7.6, boxW - 14, true), 7.6, true, k[1]);
        T(x + boxW - 4 - width(String(c.cr), 6.5, true), y + 8.5, String(c.cr), 6.5, true, "#1a1030");
        wrap2(title, 5.4, boxW - 8).forEach(function (line, i) { T(x + 4, y + 18 + i * 6.3, line, 5.4, false, "#2b2340"); });
        var mark = [];
        pre(c).forEach(function (p) { if (/junior/i.test(p)) mark.push("J"); if (/senior/i.test(p)) mark.push("S"); });
        if (c.lb > 0) mark.push("L");
        if (mode === "plan" && mine.done[c.code]) {               // finished: green tick before the credits
          var tx = x + boxW - 4 - width(String(c.cr), 6.5, true) - 9;
          PL([[tx, y + 5.6], [tx + 2.2, y + 8], [tx + 6.4, y + 2.8]], "#1d8a4a"); PL([[tx + 0.4, y + 5.6], [tx + 2.2, y + 7.4], [tx + 6, y + 3]], "#1d8a4a");
        }
        mark.forEach(function (m, i) { var mx = x + boxW - 7 - i * 7.5, my = y + boxH - 7; R(mx - 2.6, my - 2.4, 6.2, 6.2, "#ffffff", k[1], 0.5); T(mx - 1.4, my + 2.6, m, 4.6, true, k[1]); });
      });
    });
    // ---- credit totals under each column ----
    var ty = top + NR * pitch + 8;
    cols.forEach(function (c, ci) {
      var l = load_(c.t), n = credits(c.t.id), x = M + ci * colW + colW / 2 - 13;
      R(x, ty, 26, 14, "#ffffff", { ok: "#1d8a4a", under: "#b07800", over: "#c0283f" }[l.k] || "#9a8cc8", 0.9);
      TC(x + 13, ty + 10, String(n), 8, true, "#1a1030");
    });
    // ---- key and notes ----
    var ky = ty + 38, kx = M;
    T(kx, ky, "Key:", 8, true, "#2a0a5e"); kx += 24;
    Object.keys(P.categories).forEach(function (k) { RR(kx, ky - 7.5, 12, 9, 2, CAT[k][0], CAT[k][1]); T(kx + 15, ky, P.categories[k].label, 7.2, false, "#2b2340"); kx += 26 + width(P.categories[k].label, 7.2); });
    PL([[kx, ky - 3], [kx + 18, ky - 3]], "#1f6fa8"); ARROW(kx + 20, ky - 3, "#1f6fa8"); T(kx + 24, ky, "prerequisite", 7.2, false, "#2b2340"); kx += 74;
    PL([[kx, ky - 3], [kx + 18, ky - 3]], "#7a6a9a", true); T(kx + 22, ky, "co-requisite", 7.2, false, "#2b2340"); kx += 70;
    T(kx, ky, "J junior standing  ·  S senior standing  ·  L includes lab work", 7.2, false, "#2b2340");
    var nDone = mode === "plan" ? P.courses.filter(function (c) { return mine.done[c.code]; }) : [];
    if (nDone.length) {                                          // second key line, after the credit-box note
      var fx = M + 24 + width("Boxed numbers under each term = credits that term: green 12-19, amber under 12, red over 19 (summer is exempt).", 7.2) + 16, fy = ky + 13;
      PL([[fx, fy - 3.4], [fx + 2.4, fy - 0.8], [fx + 7, fy - 6.6]], "#1d8a4a"); T(fx + 10, fy, "finished (" + nDone.reduce(function (s, c) { return s + c.cr; }, 0) + " of " + P.totalCredits + " credit hours)", 7.2, false, "#2b2340");
    }
    T(M + 24, ky + 13, "Boxed numbers under each term = credits that term: green 12-19, amber under 12, red over 19 (summer is exempt).", 7.2, false, "#2b2340");
    var total = P.courses.reduce(function (s2, c) { return s2 + c.cr; }, 0);
    T(M, ky + 30, total + " of " + P.totalCredits + " credit hours planned. Unofficial planning tool: check courses and prerequisites with the KFUPM Undergraduate Bulletin and your academic advisor.", 7.2, false, "#4b3d7a");
    // ---- assemble the PDF file ----
    var body = ops.join("\n"), objs = [];
    objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objs[2] = "<< /Type /Pages /Kids [5 0 R] /Count 1 >>";
    objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objs[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    objs[5] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents 6 0 R >>";
    objs[6] = "<< /Length " + body.length + " >>\nstream\n" + body + "\nendstream";
    var out = "%PDF-1.4\n", offs = [];
    for (var n = 1; n < objs.length; n++) { offs[n] = out.length; out += n + " 0 obj\n" + objs[n] + "\nendobj\n"; }
    var xref = out.length; out += "xref\n0 " + objs.length + "\n0000000000 65535 f \n";
    for (n = 1; n < objs.length; n++) out += ("000000000" + offs[n]).slice(-10) + " 00000 n \n";
    out += "trailer\n<< /Size " + objs.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF";
    var bytes = new Uint8Array(out.length); for (n = 0; n < out.length; n++) bytes[n] = out.charCodeAt(n) & 255;
    var blob = new Blob([bytes], { type: "application/pdf" }), name = "MSE-my-study-plan.pdf";
    if (appleTouch() && window.File && navigator.canShare) {     // iPad / iPhone: the share sheet has "Save to Files"
      try {
        var file = new File([blob], name, { type: "application/pdf" });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: "My MSE study plan" }).catch(function () {});
          $("pl-total").textContent = "Choose \u201cSave to Files\u201d to keep your PDF.";
          return;
        }
      } catch (e) {}
    }
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    $("pl-total").textContent = "PDF downloaded (" + name + ").";
    return out;
  }
  function appleTouch() { return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function officialPDF() {                                       // the official roadmap never changes, so it is a ready-made file
    var a = document.createElement("a");
    a.href = (window.MSE_CONFIG && window.MSE_CONFIG.officialPdf) || "assets/MSE-official-roadmap.pdf"; a.download = "MSE-official-roadmap.pdf";
    document.body.appendChild(a); a.click(); a.remove();
    $("pl-total").textContent = "PDF downloaded (MSE-official-roadmap.pdf).";
  }
  window.MSE_PLANNER_PDF = exportPDF;                            // used by the automated tests only

  draw();
})();
