/* Tác s barevnou rýží v sekci Smyslohraní.
   Když tác přijede na obrazovku, rýže se sama nasype a nakreslí se v ní spirála ulity. Stránka se přitom
   normálně posouvá, nic se nepřipíná. Potom si do rýže může kreslit návštěvník.
   Vše se kreslí přímo v prohlížeči: žádná knihovna, žádné obrázky, nic se nikam neposílá. */
(function () {
  var miska = document.querySelector("[data-miska]");
  if (!miska) return;
  var tac = miska.querySelector(".miska-tac"), platno = tac.querySelector("canvas");
  var kroky = miska.querySelectorAll(".miska-kroky li"), napoveda = miska.querySelector(".miska-napoveda");
  // Kreslí grafická karta (WebGL). Kde není, kreslí se stejná rýže obyčejně ve 2D.
  var gl = platno.getContext("webgl", { alpha: true, antialias: false }), g = gl ? null : platno.getContext("2d");
  if (!gl && !g) return;
  var klid = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Úseky animace (0 = začátek, 1 = konec) a její celková délka v milisekundách
  var SYPE = [0, 0.54], KRESLI = [0.57, 1], DELKA = 4600;
  var BARVY = [[131, 146, 104], [240, 226, 200], [198, 122, 88], [233, 176, 156], [92, 106, 74]];
  var UHLU = 32;

  var W = 0, H = 0, dpr = 1, L, S, n = 0, r, atlas, bunka;
  var hx, hy, sx, sy, t0, dx, dy, ts, ux, uy, sp, smer; // vše po zrnech
  var p = klid ? 1 : 0, zacalo = klid, minulyCas = 0, bezi = false, spinave = true, vraci = false;

  // Opakovatelná náhoda, aby rýže po změně velikosti okna vypadala stejně
  var semeno = 7;
  function nah() { semeno = (semeno * 16807) % 2147483647; return semeno / 2147483647; }
  function mez(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function usek(v, a, b) { return mez((v - a) / (b - a)); }
  function dojezd(t) { return 1 - Math.pow(1 - t, 3); }

  /* Předkreslená zrnka: každá barva v 32 natočeních, světlo vždy zleva shora */
  function nakresliAtlas() {
    bunka = Math.ceil((L + 8) * dpr);
    atlas = document.createElement("canvas");
    atlas.width = bunka * UHLU; atlas.height = bunka * BARVY.length;
    var a = atlas.getContext("2d");
    BARVY.forEach(function (b, j) {
      function rgb(k) { return "rgb(" + b.map(function (c) { return Math.min(255, Math.round(c * k)); }).join(",") + ")"; }
      for (var i = 0; i < UHLU; i++) {
        var u = i / UHLU * Math.PI;
        a.save();
        a.translate((i + .5) * bunka, (j + .5) * bunka); a.scale(dpr, dpr);
        a.fillStyle = "rgba(60,36,20,.34)";
        a.beginPath(); a.ellipse(1.3, 1.9, L / 2 + .6, S / 2 + .7, u, 0, 7); a.fill();
        var px = -Math.sin(u), py = Math.cos(u); if (py < 0) { px = -px; py = -py; }
        var sv = a.createLinearGradient(-px * S / 2, -py * S / 2, px * S / 2, py * S / 2);
        sv.addColorStop(0, rgb(1.13)); sv.addColorStop(.5, rgb(1)); sv.addColorStop(1, rgb(.77));
        a.fillStyle = sv;
        a.beginPath(); a.ellipse(0, 0, L / 2, S / 2, u, 0, 7); a.fill();
        a.restore();
      }
    });
  }

  function priprav() {
    W = tac.clientWidth; H = tac.clientHeight;
    if (!W || !H) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    platno.width = Math.round(W * dpr); platno.height = Math.round(H * dpr);
    var velke = W > 600;
    L = velke ? 19 : 14; S = velke ? 7.6 : 5.8;
    var roztec = velke ? 8.6 : 6.6;
    var mensi = Math.min(W, H), R = mensi * .43, otacek = 2.6;
    r = Math.max(9, R / otacek * .23);
    nakresliAtlas();
    if (gl) nahrajAtlas();

    // Spirála ulity, kreslí se od středu ven
    var bodu = 520, bx = new Float32Array(bodu), by = new Float32Array(bodu);
    for (var k = 0; k < bodu; k++) {
      var q = Math.sqrt(k / (bodu - 1)), uh = q * otacek * 2 * Math.PI - .5;
      bx[k] = W * .5 + Math.cos(uh) * R * q; by[k] = H * .5 + Math.sin(uh) * R * q;
    }

    semeno = 7;
    var sl = Math.ceil(W / roztec) + 1, rd = Math.ceil(H / roztec) + 1;
    n = sl * rd; data = new Float32Array(n * 5);
    hx = new Float32Array(n); hy = new Float32Array(n); sx = new Float32Array(n); sy = new Float32Array(n);
    t0 = new Float32Array(n); dx = new Float32Array(n); dy = new Float32Array(n); ts = new Float32Array(n);
    ux = new Float32Array(n); uy = new Float32Array(n); sp = new Uint8Array(n); smer = new Uint8Array(n);
    var dlouha = Math.hypot(W, H) * .62, poradi = [];
    for (var i = 0; i < n; i++) poradi.push(i);
    for (i = n - 1; i > 0; i--) { var z = Math.floor(nah() * (i + 1)), o = poradi[i]; poradi[i] = poradi[z]; poradi[z] = o; }
    for (i = 0; i < n; i++) {
      var m = poradi[i];
      var x = (m % sl + (nah() - .5) * .95) * roztec, y = (Math.floor(m / sl) + (nah() - .5) * .95) * roztec;
      hx[i] = x; hy[i] = y;
      // Čtyři hromádky barev, které se na krajích promíchají
      var f = (W > H ? x / W + (y / H - .5) * .22 : y / H + (x / W - .5) * .22) + .05 * Math.sin(x / 47) + .05 * Math.sin(y / 39) + (nah() - .5) * .1;
      var b = Math.min(3, Math.floor(mez(f) * 4));
      var stred = (b + .5) / 4;
      sx[i] = W > H ? W * stred : W * (b % 2 ? .62 : .38); sy[i] = W > H ? H * (b % 2 ? .62 : .38) : H * stred;
      t0[i] = b * .16 + Math.min(1, Math.hypot(x - sx[i], y - sy[i]) / dlouha) * .4 + nah() * .16;
      var ruzne = nah();
      sp[i] = ruzne < .05 ? 4 : ruzne < .11 ? Math.floor(nah() * 4) : b;
      smer[i] = Math.floor(nah() * UHLU);
      // Kdy a kam zrnko odhrne prst kreslící spirálu
      var min = 1e9, kde = 0;
      for (k = 0; k < bodu; k++) { var ax = x - bx[k], ay = y - by[k], v = ax * ax + ay * ay; if (v < min) { min = v; kde = k; } }
      min = Math.sqrt(min); ts[i] = 2;
      if (min < r * 1.8) {
        var dal = r + min * .5 + nah() * 3 - min, jm = min || 1;
        dx[i] = (x - bx[kde]) / jm * dal; dy[i] = (y - by[kde]) / jm * dal; ts[i] = kde / bodu;
      }
    }
    spinave = true;
  }

  var prog, data;
  function pripravGL() {
    function sh(typ, kod) { var o = gl.createShader(typ); gl.shaderSource(o, kod); gl.compileShader(o); return o; }
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER,
      "attribute vec3 a; attribute vec2 b; uniform vec2 o; varying vec2 v;" +
      "void main(){ gl_Position = vec4(a.x/o.x*2.-1., 1.-a.y/o.y*2., 0., 1.); gl_PointSize = a.z; v = b; }"));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER,
      "precision mediump float; uniform sampler2D t; varying vec2 v;" +
      "void main(){ gl_FragColor = texture2D(t, (floor(v+.5) + gl_PointCoord) / vec2(" + UHLU + "., " + BARVY.length + ".)); }"));
    gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    var la = gl.getAttribLocation(prog, "a"), lb = gl.getAttribLocation(prog, "b");
    gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(lb); gl.vertexAttribPointer(lb, 2, gl.FLOAT, false, 20, 12);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]
      .forEach(function (x) { gl.texParameteri(gl.TEXTURE_2D, x[0], x[1]); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  function nahrajAtlas() {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.viewport(0, 0, platno.width, platno.height);
    gl.uniform2f(gl.getUniformLocation(prog, "o"), platno.width, platno.height);
  }
  if (gl) {
    pripravGL();
    platno.addEventListener("webglcontextlost", function (e) { e.preventDefault(); });
    platno.addEventListener("webglcontextrestored", function () { pripravGL(); nahrajAtlas(); spinave = true; spust(); });
  }

  var letici = [], pocet = 0;
  function zrno(x, y, v, uhel, barva) {
    if (gl) {
      data[pocet++] = x; data[pocet++] = y; data[pocet++] = v; data[pocet++] = uhel; data[pocet++] = barva;
    } else g.drawImage(atlas, uhel * bunka, barva * bunka, bunka, bunka, x - v / 2, y - v / 2, v, v);
  }
  function kresli() {
    if (g) g.clearRect(0, 0, platno.width, platno.height);
    var q = usek(p, SYPE[0], SYPE[1]) * 1.26, s = usek(p, KRESLI[0], KRESLI[1]) * 1.03, pad = .2;
    letici.length = 0; pocet = 0;
    for (var i = 0; i < n; i++) {
      var t = (q - t0[i]) / pad;
      if (t <= 0) continue;
      if (t < 1) { letici.push(i, t); continue; }
      var o = ts[i] < s ? dojezd(mez((s - ts[i]) / .03)) : 0;
      zrno((hx[i] + dx[i] * o + ux[i]) * dpr, (hy[i] + dy[i] * o + uy[i]) * dpr, bunka, smer[i], sp[i]);
    }
    for (var j = 0; j < letici.length; j += 2) { // zrnka ve vzduchu jsou blíž oku, proto větší
      i = letici[j]; t = letici[j + 1];
      var e = dojezd(t);
      zrno((sx[i] + (hx[i] - sx[i]) * e) * dpr, (sy[i] + (hy[i] - sy[i]) * e) * dpr, bunka * (1.6 - .6 * dojezd(t)), (smer[i] + Math.floor(t * 9)) % UHLU, sp[i]);
    }
    if (gl) {
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, pocet), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.POINTS, 0, pocet / 5);
    }
  }

  /* Prst návštěvníka: odhrne zrnka na obě strany a kousek je vezme s sebou */
  function odhrn(ax, ay, bx, by) {
    var vx = bx - ax, vy = by - ay, d2 = vx * vx + vy * vy, rp = r * 1.25;
    var s = usek(p, KRESLI[0], KRESLI[1]) * 1.03;
    for (var i = 0; i < n; i++) {
      var o = ts[i] < s ? 1 : 0, x = hx[i] + dx[i] * o + ux[i], y = hy[i] + dy[i] * o + uy[i];
      var k = d2 ? mez(((x - ax) * vx + (y - ay) * vy) / d2) : 0;
      var ex = x - ax - vx * k, ey = y - ay - vy * k, d = Math.hypot(ex, ey);
      if (d > rp * 1.7) continue;
      if (d < .01) { ex = -vy || 1; ey = vx; d = Math.hypot(ex, ey); }
      var posun = Math.max(0, rp + Math.min(d, rp * 1.7) * .42 - d) / d;
      ux[i] += Math.max(-4 - x, Math.min(W + 4 - x, ex * posun + vx * .12));
      uy[i] += Math.max(-4 - y, Math.min(H + 4 - y, ey * posun + vy * .12));
    }
    spinave = true; vraci = false; napoveda.hidden = false; spust();
  }
  var minule = null;
  function bod(e) { var o = platno.getBoundingClientRect(); return [e.clientX - o.left, e.clientY - o.top]; }
  platno.addEventListener("pointerdown", function (e) {
    if (e.button || p < SYPE[1]) return;
    platno.setPointerCapture(e.pointerId); minule = bod(e);
    if (e.pointerType !== "touch") odhrn(minule[0], minule[1], minule[0], minule[1]);
  });
  platno.addEventListener("pointermove", function (e) {
    if (!minule) return;
    var b = bod(e); odhrn(minule[0], minule[1], b[0], b[1]); minule = b;
  });
  ["pointerup", "pointercancel"].forEach(function (u) { platno.addEventListener(u, function () { minule = null; }); });
  napoveda.querySelector("button").addEventListener("click", function () {
    vraci = true; napoveda.hidden = true; spust();
  });

  var krok = -1;
  function smycka(cas) {
    var o = tac.getBoundingClientRect(), vh = window.innerHeight, videt = o.bottom > 0 && o.top < vh;
    var dt = Math.min(50, Math.max(0, cas - minulyCas)); minulyCas = cas; // po návratu na kartu animace nepřeskočí
    // Začne, jakmile je vidět třetina tácu. Mimo obrazovku počká.
    if (!zacalo && videt && Math.min(o.bottom, vh) - Math.max(o.top, 0) > Math.min(o.height, vh) / 3) zacalo = true;
    if (zacalo && videt && p < 1) { p = Math.min(1, p + dt / DELKA); spinave = true; }
    if (vraci) {
      var zbyva = 0, brzda = klid ? 0 : .82;
      for (var i = 0; i < n; i++) { ux[i] *= brzda; uy[i] *= brzda; zbyva = Math.max(zbyva, Math.abs(ux[i]), Math.abs(uy[i])); }
      if (zbyva < .3) { ux.fill(0); uy.fill(0); vraci = false; }
      spinave = true;
    }
    var ted = p < KRESLI[0] ? 0 : p < 1 ? 1 : 2;
    if (ted !== krok) { krok = ted; kroky.forEach(function (li, i) { li.className = i === ted ? "ted" : ""; }); }
    if (spinave && videt && n) { kresli(); spinave = false; }
    if (videt && ((zacalo && p < 1) || vraci)) requestAnimationFrame(smycka); else bezi = false;
  }
  function spust() { if (!bezi) { bezi = true; minulyCas = performance.now(); requestAnimationFrame(smycka); } }

  window.addEventListener("scroll", spust, { passive: true });
  new ResizeObserver(function () {
    if (tac.clientWidth === W && tac.clientHeight === H) return;
    napoveda.hidden = true; priprav(); spust();
  }).observe(tac);
})();
