/* fx.js: moving background, scroll reveal, card tilt, and the "cooling speed" demo.
   Everything switches itself off when the visitor has "reduce motion" turned on. Nothing secret here. */
(function () {
  var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (id) { return document.getElementById(id); };
  if (still) { var ob = document.querySelector(".orbits"); if (ob && ob.pauseAnimations) ob.pauseAnimations(); }  // freeze the logo electrons

  /* ---- 1. Moving network background (dots drift, lines join near dots, dots lean toward the pointer) ---- */
  var cv = $("bg-canvas"), ctx = cv.getContext("2d"), W, H, pts = [], mouse = { x: -999, y: -999 }, raf = 0;
  function size() {
    var d = Math.min(window.devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
    cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
    var n = Math.round(Math.min(70, W * H / 22000)); pts = [];
    for (var i = 0; i < n; i++) pts.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35, r: 1.5 + Math.random() * 2, c: Math.random() < .3 ? "203,104,204" : "134,199,237" });
    draw(false);
  }
  function draw(move) {
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i];
      if (move) {
        var dx = mouse.x - p.x, dy = mouse.y - p.y, dd = dx * dx + dy * dy;
        if (dd < 22500) { p.vx += dx * 0.000025; p.vy += dy * 0.000025; }
        p.vx *= .995; p.vy *= .995; p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1; if (p.y < 0 || p.y > H) p.vy *= -1;
      }
      for (var j = i + 1; j < pts.length; j++) {
        var q = pts[j], ax = p.x - q.x, ay = p.y - q.y, d2 = ax * ax + ay * ay;
        if (d2 < 19600) { ctx.strokeStyle = "rgba(134,199,237," + (0.22 * (1 - d2 / 19600)).toFixed(3) + ")"; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); }
      }
      ctx.fillStyle = "rgba(" + p.c + ",.55)"; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
    }
  }
  function loop() { draw(true); raf = requestAnimationFrame(loop); }
  window.addEventListener("resize", function () { size(); });
  window.addEventListener("pointermove", function (e) { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  document.addEventListener("visibilitychange", function () { cancelAnimationFrame(raf); if (!document.hidden && !still) loop(); });
  size(); if (!still) loop();

  /* ---- 2. Scroll reveal: cards and headings fade up as they come into view ---- */
  var io = "IntersectionObserver" in window && !still ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { threshold: .12 }) : null;

  /* ---- 3. Card tilt that follows the pointer (mouse only) ---- */
  function tilt(el) {
    if (still || el.dataset.tilt) return; el.dataset.tilt = "1";
    el.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      el.style.transform = "perspective(700px) rotateX(" + (-y * 6).toFixed(2) + "deg) rotateY(" + (x * 8).toFixed(2) + "deg) translateY(-3px)";
    });
    el.addEventListener("pointerleave", function () { el.style.transform = ""; });
  }

  /* ---- 4. Cooling-speed demo: more seeds = more, smaller grains (simplified Voronoi picture) ---- */
  var g = $("grain") || document.createElement("canvas"), gx = g.getContext("2d"), seeds = [], seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (var s = 0; s < 140; s++) seeds.push({ x: rnd() * g.width, y: rnd() * g.height, h: Math.floor(rnd() * 5) });
  var tone = ["#5a00ab", "#7c3fb4", "#683794", "#1836b2", "#b0a7f1"];
  var shown = -1, cool = $("cool"), out = $("cool-out");
  function grains(n) {
    var img = gx.createImageData(g.width, g.height), d = img.data, cols = tone.map(function (t) { return [parseInt(t.substr(1, 2), 16), parseInt(t.substr(3, 2), 16), parseInt(t.substr(5, 2), 16)]; });
    for (var y = 0; y < g.height; y++) for (var x = 0; x < g.width; x++) {
      var best = 1e9, b2 = 1e9, bi = 0;
      for (var i = 0; i < n; i++) { var dx = x - seeds[i].x, dy = y - seeds[i].y, dd = dx * dx + dy * dy; if (dd < best) { b2 = best; best = dd; bi = i; } else if (dd < b2) b2 = dd; }
      var c = cols[seeds[bi].h], edge = Math.sqrt(b2) - Math.sqrt(best) < 1.6, k = (y * g.width + x) * 4;
      d[k] = edge ? 244 : c[0]; d[k + 1] = edge ? 240 : c[1]; d[k + 2] = edge ? 255 : c[2]; d[k + 3] = 255;
    }
    gx.putImageData(img, 0, 0);
  }
  function update() {
    var v = +cool.value, n = Math.round(4 + v * v / 100 * 1.3 + v * .3); n = Math.max(4, Math.min(140, n));
    if (n !== shown) { shown = n; grains(n); }
    out.textContent = (v < 34 ? "Slow cooling: " : v < 67 ? "Medium cooling: " : "Fast cooling: ") + n + " grains, " + (v < 34 ? "coarse structure, usually softer." : v < 67 ? "mixed structure." : "fine structure, usually stronger.");
  }
  if (cool) { cool.addEventListener("input", update); update(); }   // only on the page that has the demo

  var ideas = [["Processing", "How it is made: melting, casting, rolling, heating and cooling."],
    ["Structure", "What the inside looks like: grains, phases, defects, bonds."],
    ["Properties", "How it behaves: strength, hardness, conductivity, corrosion resistance."],
    ["Performance", "How it does in a real part: does the bridge, battery or implant last?"]];
  var box = $("idea-btns"), txt = $("idea-text");
  if (box && txt) ideas.forEach(function (a, i) {
    var b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = a[0];
    b.addEventListener("click", function () { txt.textContent = a[0] + ": " + a[1] + (i < 3 ? " This decides the next idea in the chain." : " This feeds back into how we process it."); Array.prototype.forEach.call(box.children, function (x) { x.setAttribute("aria-pressed", x === b); }); });
    b.setAttribute("aria-pressed", "false"); box.appendChild(b);
  });
  if (txt) txt.textContent = "Tap an idea to see how the four connect.";

  /* ---- called by app.js after every page change ---- */
  window.MSE_FX = { refresh: function () {
    Array.prototype.forEach.call(document.querySelectorAll(".page:not([hidden]) .card, .page:not([hidden]) h1, .page:not([hidden]) h2, .page:not([hidden]) .shot, .page:not([hidden]) .hero img"), function (el) {
      if (!io) return; if (!el.classList.contains("reveal")) { el.classList.add("reveal"); io.observe(el); }
    });
    Array.prototype.forEach.call(document.querySelectorAll(".card"), tilt);
  } };
  window.MSE_FX.refresh();
})();
