/* Šnečí tempo – stránka k odkazům z e-mailů: změna a zrušení přihlášky, „Beru místo“, přesun po zrušené lekci,
   dotazník po lekci a odhlášení. Obsah připravuje Google Apps Script, tady se jen zobrazí v podobě webu.
   Údaje z odkazu jsou v adrese až za znakem #, takže je prohlížeč neposílá provozovateli webu (GitHub).
   Otevření stránky nic nemění, změna se provede až po kliknutí na tlačítko. */
(function () {
  var D = window.SNECI_DATA || {};
  var nadpis = document.getElementById("nadpis"), box = document.getElementById("obsah");
  var KONTAKT = D.kontaktEmail || "info@sneci-tempo.cz";

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }

  /* Z obsahu ze skriptu projdou jen tyhle prvky a atributy, nic jiného se do stránky nedostane. */
  var PRVKY = /^(P|B|H2|DIV|SPAN|BR|A|FORM|FIELDSET|LEGEND|LABEL|INPUT|SELECT|OPTION|TEXTAREA|BUTTON)$/;
  var ATRIBUTY = /^(class|id|for|name|value|type|checked|required|selected|rows|maxlength|placeholder|inputmode|autocomplete|title)$/;
  function vycisti(html) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    Array.prototype.slice.call(doc.body.querySelectorAll("*")).forEach(function (e) {
      if (!PRVKY.test(e.nodeName)) { e.remove(); return; }
      Array.prototype.slice.call(e.attributes).forEach(function (a) {
        if (ATRIBUTY.test(a.name) || (a.name === "href" && /^(mailto:|https:\/\/)/i.test(a.value))) return;
        e.removeAttribute(a.name);
      });
    });
    var f = document.createDocumentFragment();
    while (doc.body.firstChild) f.appendChild(document.adoptNode(doc.body.firstChild));
    return f;
  }

  function ukaz(titul, obsah, kontakt, fokus) {
    nadpis.textContent = titul;
    document.title = titul + " – Šnečí tempo";
    box.textContent = "";
    box.appendChild(obsah);
    box.querySelectorAll("button").forEach(function (b) {
      b.className = "btn " + (b.classList.contains("sek") ? "btn-secondary" : "btn-primary");
    });
    box.querySelectorAll(".hvezdy label").forEach(function (l) { // čtečka přečte „4 z 5“ místo „hvězda“
      var vstup = document.getElementById(l.getAttribute("for"));
      if (vstup) vstup.setAttribute("aria-label", l.title);
    });
    box.querySelectorAll("form").forEach(function (f) { f.addEventListener("submit", odesli); });
    var p = el("p", { "class": "mala" }, "Dotazy: ");
    p.appendChild(el("a", { href: "mailto:" + (kontakt || KONTAKT) }, kontakt || KONTAKT));
    box.appendChild(p);
    box.setAttribute("aria-busy", "false");
    if (fokus) { window.scrollTo({ top: 0, behavior: "instant" }); nadpis.focus({ preventScroll: true }); }
  }
  function zprava(titul, text) { var f = document.createDocumentFragment(); f.appendChild(el("p", null, text)); ukaz(titul, f); }

  /* text/plain = „jednoduchý“ požadavek, který Google Apps Script přijme bez CORS předletu. Bez přihlášení
     k účtu Google, takže nevadí, když je rodič v prohlížeči přihlášený k více účtům. */
  function zavolej(data) {
    return fetch(D.apiUrl, { method: "POST", credentials: "omit", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(data) })
      .then(function (r) { return r.json(); })
      .then(function (v) { if (!v || !v.ok || typeof v.obsah !== "string") throw new Error("neplatná odpověď"); return v; });
  }

  function zOdkazu() {
    var o = {};
    new URLSearchParams(location.hash.slice(1)).forEach(function (v, k) { if (/^(p|vs|k|co|e)$/.test(k)) o[k] = v; });
    return o;
  }

  var kolo = 0; // odpověď na starší odkaz se už nezobrazí
  function nacti() {
    var d = zOdkazu(), moje = ++kolo;
    if (!d.p || !d.k) { zprava("Odkaz nefunguje", "Odkaz je neúplný. Zkuste ho prosím otevřít znovu přímo z e-mailu, případně nám napište."); return; }
    if (!D.apiUrl) { zprava("Ukázkový režim", "Tady se rodičům otevře jejich přihláška z odkazu v e-mailu."); return; }
    nadpis.textContent = d.p === "dotaznik" ? "Dotazník" : (d.p === "odhlasit" ? "Odhlásit se" : "Vaše přihláška");
    box.setAttribute("aria-busy", "true");
    box.textContent = "";
    box.appendChild(el("p", { "class": "nacitani" }, "Načítáme, šnečím tempem…"));
    zavolej(d)
      .then(function (v) { if (moje === kolo) ukaz(v.nadpis, vycisti(v.obsah), v.kontakt); })
      .catch(function (e) {
        console.warn("Stránku se nepodařilo načíst", e);
        if (moje !== kolo) return;
        zprava("Něco se pokazilo", "Stránku se nepodařilo načíst. Zkontrolujte prosím připojení a zkuste to znovu, nebo nám napište.");
        var b = el("button", { type: "button", "class": "btn btn-primary" }, "Zkusit znovu");
        b.addEventListener("click", nacti);
        box.insertBefore(b, box.lastChild);
      });
  }

  function odesli(ev) {
    ev.preventDefault();
    var form = ev.target, data = {}, moje = kolo;
    new FormData(form).forEach(function (v, k) { data[k] = String(v); });
    var tlacitka = box.querySelectorAll("button"), tl = form.querySelector("button"), text = tl.textContent;
    var stara = box.querySelector("[data-chyba]"); if (stara) stara.remove();
    tlacitka.forEach(function (b) { b.disabled = true; });
    tl.textContent = "Odesíláme…";
    zavolej(data)
      .then(function (v) { if (moje === kolo) ukaz(v.nadpis, vycisti(v.obsah), v.kontakt, true); })
      .catch(function (e) {
        console.warn("Odeslání se nepodařilo", e);
        if (moje !== kolo) return;
        tlacitka.forEach(function (b) { b.disabled = false; });
        tl.textContent = text;
        var ch = el("div", { "class": "karta chyba", "data-chyba": "", role: "alert" });
        ch.appendChild(el("p", null, "Nevíme jistě, jestli se to povedlo. Obnovte prosím stránku a podívejte se na aktuální stav, případně nám napište."));
        form.appendChild(ch);
      });
  }

  window.addEventListener("hashchange", nacti);
  nacti();
})();
