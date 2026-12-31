/* Šnečí tempo – chování stránek: menu na mobilu, výpis termínů, přihláška. */
(function () {
  var D = window.SNECI_DATA || { mista: [], terminy: [] };
  // „8:30“ musí být před „10:00“, proto se hodina doplní nulou
  function podleCasu(a, b) { return (a.datum + ("0" + a.od).slice(-5)).localeCompare(b.datum + ("0" + b.od).slice(-5)); }
  var DNY = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function misto(id) { return D.mista.find(function (m) { return m.id === id; }) || { nazev: id, misto: "", adresa: "" }; }
  function datumText(iso) {
    var d = new Date(iso + "T12:00:00");
    return DNY[d.getDay()] + " " + d.getDate() + ". " + (d.getMonth() + 1) + ". " + d.getFullYear();
  }
  var DNY_4P = ["v neděli", "v pondělí", "v úterý", "ve středu", "ve čtvrtek", "v pátek", "v sobotu"];
  var MESICE_2P = ["ledna", "února", "března", "dubna", "května", "června", "července", "srpna", "září", "října", "listopadu", "prosince"];
  function denSPredlozkou(iso) { var d = new Date(iso + "T12:00:00"); return DNY_4P[d.getDay()] + " " + d.getDate() + ". " + MESICE_2P[d.getMonth()]; }
  /* Soubor .ics pro kalendář v telefonu nebo počítači (Google, Apple, Outlook). */
  function stahniKalendar(v) {
    function mistni(iso, hm) { var p = hm.split(":"); return iso.replace(/-/g, "") + "T" + ("0" + p[0]).slice(-2) + ("0" + (p[1] || "0")).slice(-2) + "00"; }
    function utc(dt) { return dt.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); }
    function esc(t) { return String(t || "").replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n"); }
    var ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Sneci tempo//CS", "BEGIN:VEVENT",
      "UID:" + (v.vs || Date.now()) + "@sneci-tempo.cz", "DTSTAMP:" + utc(new Date()),
      "DTSTART;TZID=Europe/Prague:" + mistni(v.den, v.od), "DTEND;TZID=Europe/Prague:" + mistni(v.den, v["do"]),
      "SUMMARY:" + esc("Smyslohraní – " + (v.tema || "Šnečí tempo")),
      "LOCATION:" + esc(v.misto), "DESCRIPTION:" + esc("Pohodlné oblečení, které se může ušpinit, a náhradní oblečení na převlečení. Místo je potvrzené po připsání platby."),
      "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    a.download = "sneci-tempo-lekce.ics"; document.body.appendChild(a); a.click(); a.remove();
  }
  function volno(t) { return Math.max(0, t.kapacita - t.obsazeno); }
  function deti(n) { return n === 1 ? "dítě" : (n >= 2 && n <= 4 ? "děti" : "dětí"); }

  var poObnoveni = null; // přihláška: přepočítá výběr termínů, když na pozadí dorazí čerstvá data

  function init() {
  /* Menu na mobilu */
  var toggle = document.querySelector(".menu-toggle");
  var nav = document.getElementById("hlavni-menu");
  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    nav.addEventListener("click", function (e) {
      if (e.target.tagName === "A") { nav.classList.remove("open"); toggle.setAttribute("aria-expanded", "false"); }
    });
  }

  /* Cena z dat */
  var c = D.ceny || {};
  var maCenu = typeof c.dite === "number";
  var cenaText = maCenu ? c.dite + " Kč" : D.cena;
  var cenaPozn = maCenu ? "za jedno dítě s dospělým doprovodem" : D.cenaPoznamka;
  var maDalsi = maCenu && typeof c.dalsiDite === "number" && c.dalsiDite !== c.dite;
  document.querySelectorAll("[data-cena]").forEach(function (e) { e.textContent = cenaText; if (maCenu) e.classList.remove("ph"); });
  document.querySelectorAll("[data-cena-pozn]").forEach(function (e) { e.textContent = cenaPozn; if (maCenu) e.classList.remove("ph"); });
  document.querySelectorAll("[data-cena-dalsi]").forEach(function (e) { e.hidden = !maDalsi; if (maDalsi) e.textContent = c.dalsiDite + " Kč za každé další dítě"; });
  document.querySelectorAll("[data-lhuta]").forEach(function (e) { e.textContent = D.lhutaPlatbyHodin; });
  document.querySelectorAll("[data-vek]").forEach(function (e) { if (D.vekDeti) e.textContent = D.vekDeti; });
  document.querySelectorAll("[data-kontakt]").forEach(function (e) { if (D.kontaktEmail) e.textContent = D.kontaktEmail; });
  var legenda = document.querySelector("[data-legenda]");
  // Když se nepodaří načíst tabulku, web neukáže žádné termíny, jen tuto zprávu.
  var NENACTENO = D.apiUrl && !D.zTabulky ? "Termíny se teď nepodařilo načíst. Zkuste prosím stránku obnovit." : "";
  if (legenda && NENACTENO) { legenda.textContent = NENACTENO; legenda.hidden = false; }

  /* Přihlášky (i náhradníků) se uzavírají 2 hodiny před začátkem lekce. Stejnou hranici hlídá skript (PRIHLASKY_NEJPOZDEJI_H). */
  function uzavreno(t) {
    var z = new Date(t.datum + "T" + ("0" + t.od).slice(-5) + ":00");
    return z - new Date() < 2 * 3600000;
  }

  /* ---------- Výpis termínů na hlavní stránce ---------- */
  var vypis = document.getElementById("vypis-terminu");
  if (vypis) {
    var filtry = document.getElementById("filtry-mest");
    var aktivni = "vse";
    var mestaSTerminy = D.mista.filter(function (m) { return D.terminy.some(function (t) { return t.mesto === m.id; }); });

    function tlacitko(id, text) {
      var b = el("button", { type: "button", "class": "filtr", "aria-pressed": id === aktivni ? "true" : "false" }, text);
      b.addEventListener("click", function () { aktivni = id; vykresli(); filtry.querySelector('[aria-pressed="true"]').focus({ preventScroll: true }); });
      return b;
    }
    function vykresli() {
      var posun = filtry.scrollLeft; // na mobilu je řádek posuvný; po kliknutí nesmí skočit na začátek
      filtry.innerHTML = "";
      if (mestaSTerminy.length) filtry.appendChild(tlacitko("vse", "Všechna města"));
      mestaSTerminy.forEach(function (m) { filtry.appendChild(tlacitko(m.id, m.nazev)); });
      filtry.scrollLeft = posun;

      vypis.innerHTML = "";
      mestaSTerminy.filter(function (m) { return aktivni === "vse" || m.id === aktivni; }).forEach(function (m) {
        var blok = el("div", { "class": "mesto-blok" });
        var h = el("h3", null, m.nazev);
        h.appendChild(el("small", null, m.misto));
        blok.appendChild(h);
        var seznam = el("div", { "class": "terminy" });
        D.terminy.filter(function (t) { return t.mesto === m.id; })
          .sort(podleCasu)
          .forEach(function (t) {
            var v = volno(t);
            var karta = el("article", { "class": "termin" + (v === 0 ? " plno" : (v <= 3 ? " skoro" : "")) });
            // Datum je to, podle čeho rodič vybírá, proto je nahoře a výrazné; téma je pod ním.
            var den = new Date(t.datum + "T12:00:00");
            karta.appendChild(el("div", { "class": "datum" }, den.getDate() + ". " + (den.getMonth() + 1) + "."));
            var kdy = el("div", { "class": "kdy" }, DNY[den.getDay()] + " ");
            kdy.appendChild(el("span", { "class": "cas" }, t.od + "–" + t.do)); // čas se nikdy nerozdělí na dva řádky
            // Štítek (Plno / Poslední místa): na počítači a tabletu hned za datem, na telefonu u obsazenosti.
            // Vykreslí se dvakrát a CSS ukáže jen jeden (skrytý přes display:none čtečka nečte).
            var stitekText = v === 0 ? "Plno" : (v <= 3 ? (v === 1 ? "Poslední místo" : "Poslední " + v + " místa") : "");
            if (stitekText) { kdy.appendChild(document.createTextNode(" ")); kdy.appendChild(el("span", { "class": "stitek stitek-u-data" }, stitekText)); }
            karta.appendChild(kdy);
            karta.appendChild(el("div", { "class": "tema" }, t.tema));
            var obs = el("div", { "class": "obsazenost" });
            obs.appendChild(document.createTextNode("Obsazeno " + t.obsazeno + " z " + t.kapacita + " dětí "));
            if (stitekText) obs.appendChild(el("span", { "class": "stitek stitek-u-obsazenosti" }, stitekText));
            // Jedna kulička = jedno místo pro dítě (plná = obsazeno, prázdná = volno)
            var kulicky = el("div", { "class": "kulicky", "aria-hidden": "true" });
            for (var k = 0; k < t.kapacita; k++) kulicky.appendChild(el("i", k < t.obsazeno ? { "class": "obs" } : null));
            obs.appendChild(kulicky);
            karta.appendChild(obs);
            var popis = ", " + DNY[den.getDay()] + " " + den.getDate() + ". " + (den.getMonth() + 1) + ". " + t.od + ", " + m.nazev; // pro čtečky: ke kterému termínu tlačítko patří
            if (uzavreno(t)) {
              karta.appendChild(el("p", { "class": "uzavreno" }, "Přihlášky už jsou uzavřené."));
            } else if (v > 0) {
              karta.appendChild(el("a", { "class": "btn btn-primary btn-sm", "aria-label": "Přihlásit" + popis, href: "prihlaska.html?termin=" + encodeURIComponent(t.id) }, "Přihlásit"));
            } else { // plná lekce: přihláška na seznam náhradníků (stejný formulář, bez platby)
              karta.appendChild(el("a", { "class": "btn btn-secondary btn-sm", "aria-label": "Chci být náhradník" + popis, href: "prihlaska.html?termin=" + encodeURIComponent(t.id) }, "Chci být náhradník"));
            }
            seznam.appendChild(karta);
          });
        blok.appendChild(seznam);
        vypis.appendChild(blok);
      });
    }
    vykresli();
  }

  /* Témata nad termíny: každé je vidět jen do začátku své poslední lekce v daném měsíci, pak zmizí samo.
     Když se dva měsíce překrývají, ukážou se obě zmenšená (třída „vic“) a na telefonu se text rozbalí tlačítkem. */
  function ukazTemata() {
    var obal = document.querySelector(".temata"), videt = 0;
    if (!obal) return;
    obal.querySelectorAll(".tema-mesice").forEach(function (b) {
      b.hidden = !D.terminy.some(function (t) {
        return t.tema.trim().toLowerCase() === b.dataset.tema.toLowerCase() && t.datum.slice(0, 7) === b.dataset.mesic && new Date(t.datum + "T" + ("0" + t.od).slice(-5) + ":00") > new Date();
      });
      if (!b.hidden) videt++;
      if (!b.querySelector(".tema-vic")) {
        var v = el("button", { type: "button", "class": "tema-vic", "aria-expanded": "false" }, "O tématu");
        v.addEventListener("click", function () { v.setAttribute("aria-expanded", b.classList.toggle("otevreno") ? "true" : "false"); });
        b.querySelector("h3").after(v);
      }
    });
    obal.classList.toggle("vic", videt > 1);
  }
  ukazTemata();

  /* Seznam míst */
  var mistaEl = document.getElementById("seznam-mist");
  if (mistaEl) {
    if (NENACTENO) document.querySelectorAll('#mista, a[href="#mista"]').forEach(function (e) { e.hidden = true; }); // bez dat by zůstal jen prázdný nadpis
    D.mista.forEach(function (m) {
      var c = el("div", { "class": "card" });
      c.appendChild(el("h3", null, m.nazev));
      var a = el("address");
      a.appendChild(el("strong", null, m.misto)); a.appendChild(el("br")); a.appendChild(document.createTextNode(m.adresa));
      c.appendChild(a);
      if (m.mapa) c.appendChild(el("a", { href: m.mapa, target: "_blank", rel: "noopener" }, "Ukázat na mapě"));
      mistaEl.appendChild(c);
    });
  }

  /* ---------- Přihláška ---------- */
  var form = document.getElementById("prihlaska");
  if (form) {
    var sel = document.getElementById("termin");
    var pocet = document.getElementById("pocet-deti");
    var detiBox = document.getElementById("deti");
    var kapacitaInfo = document.getElementById("kapacita-info");
    var detail = document.getElementById("termin-detail");
    var souhrn = document.getElementById("souhrn");
    var chybyBox = document.getElementById("chyby");
    var tlacitkoOdeslat = document.getElementById("odeslat");
    var MESICE = ["leden", "únor", "březen", "duben", "květen", "červen", "červenec", "srpen", "září", "říjen", "listopad", "prosinec"];

    var rezim = document.getElementById("rezim");
    if (D.apiUrl) rezim.hidden = true;
    else rezim.textContent = "Ukázkový režim: přihláška se nikam neodesílá.";

    /* Nápovědy pod poli propojit s polem, aby je přečetla i čtečka obrazovky. */
    function propojNapovedy(koren) {
      koren.querySelectorAll(".field").forEach(function (f, n) {
        var hint = f.querySelector(":scope > .hint");
        var pole = f.matches("[role=radiogroup]") ? f : f.querySelector("input, select, textarea");
        if (!hint || !pole || pole.hasAttribute("aria-describedby")) return;
        if (!hint.id) hint.id = "napoveda-" + Math.random().toString(36).slice(2, 8);
        pole.setAttribute("aria-describedby", hint.id);
      });
    }
    propojNapovedy(form);
    new MutationObserver(function () { propojNapovedy(form); }).observe(form, { childList: true, subtree: true });

    for (var i = 1; i <= (D.maxDeti || 4); i++) pocet.appendChild(el("option", { value: String(i) }, String(i)));

    function vybranyTermin() { return D.terminy.find(function (x) { return x.id === sel.value; }); }
    /* Plný termín = přihláška na seznam náhradníků: nic se neplatí, místo nezabírá. */
    function jeNahradnik() { var t = vybranyTermin(); return !!t && volno(t) === 0; }
    function textTlacitka() { return jeNahradnik() ? "Přihlásit se jako náhradník" : "Odeslat přihlášku zavazující k platbě"; }

    function naplnTerminy() {
      var drive = sel.value;
      sel.querySelectorAll("optgroup").forEach(function (g) { g.remove(); });
      D.mista.forEach(function (m) {
        var tt = D.terminy.filter(function (t) { return t.mesto === m.id && !uzavreno(t); }).sort(podleCasu);
        if (!tt.length) return;
        var g = el("optgroup", { label: m.nazev });
        tt.forEach(function (t) {
          var v = volno(t);
          var o = el("option", { value: t.id }, datumText(t.datum).replace(/ \d{4}$/, "") + ", " + t.od + (v === 0 ? ", plno" : ", volno " + v) + " – " + t.tema);
          g.appendChild(o);
        });
        sel.appendChild(g);
      });
      if (drive && D.terminy.some(function (t) { return t.id === drive && !uzavreno(t); })) sel.value = drive;
    }
    naplnTerminy();
    var zUrl = new URLSearchParams(location.search).get("termin");
    if (zUrl && D.terminy.some(function (t) { return t.id === zUrl && !uzavreno(t); })) sel.value = zUrl;

    function poleDitete(i) {
      var box = el("div", { "class": "dite" });
      box.appendChild(el("div", { "class": "dite-title" }, i + ". dítě"));
      var r = el("div", { "class": "row-2" });
      var f1 = el("div", { "class": "field" });
      f1.appendChild(el("label", { "for": "dite" + i + "-jmeno" }, "Jméno dítěte *"));
      f1.appendChild(el("input", { type: "text", id: "dite" + i + "-jmeno", "data-dite-jmeno": "", maxlength: "80", required: "", autocomplete: "off" }));
      var f2 = el("div", { "class": "field" });
      f2.appendChild(el("label", { "for": "dite" + i + "-mesic" }, "Měsíc a rok narození *"));
      var dn = el("div", { "class": "datum-narozeni" });
      var sm = el("select", { id: "dite" + i + "-mesic", "data-dite-mesic": "", "aria-label": "Měsíc narození" });
      sm.appendChild(el("option", { value: "" }, "Měsíc…"));
      MESICE.forEach(function (n, k) { sm.appendChild(el("option", { value: ("0" + (k + 1)).slice(-2) }, n)); });
      var sr = el("select", { "data-dite-rok": "", "aria-label": "Rok narození" });
      sr.appendChild(el("option", { value: "" }, "Rok…"));
      var letos = new Date().getFullYear();
      for (var y = letos; y >= letos - 8; y--) sr.appendChild(el("option", { value: String(y) }, String(y)));
      dn.appendChild(sm); dn.appendChild(sr); f2.appendChild(dn);
      f2.appendChild(el("p", { "class": "hint", "data-vek-info": "" }));
      sm.addEventListener("change", aktualizuj); sr.addEventListener("change", aktualizuj);
      r.appendChild(f1); r.appendChild(f2); box.appendChild(r);
      return box;
    }
    function prekresliDeti() {
      var n = parseInt(pocet.value, 10) || 1;
      var stavajici = detiBox.querySelectorAll(".dite").length;
      while (stavajici < n) { detiBox.appendChild(poleDitete(++stavajici)); }
      while (stavajici > n) { detiBox.removeChild(detiBox.lastElementChild); stavajici--; }
      aktualizuj();
    }
    function cenaCelkem(n) {
      var c = D.ceny || {};
      if (typeof c.dite !== "number") return null;
      var dalsi = typeof c.dalsiDite === "number" ? c.dalsiDite : c.dite;
      return c.dite + (n - 1) * dalsi;
    }
    function vekMesice(rok, mesic, iso) {
      var b = iso.split("-");
      return (+b[0] - +rok) * 12 + (+b[1] - +mesic);
    }
    function aktualizuj() {
      var t = vybranyTermin();
      var n = parseInt(pocet.value, 10) || 1;
      detail.innerHTML = ""; kapacitaInfo.innerHTML = "";
      if (NENACTENO && !D.zTabulky) { // bez termínů není co odeslat ani co počítat
        detail.appendChild(el("p", { "class": "upozorneni" }, NENACTENO));
        souhrn.innerHTML = ""; tlacitkoOdeslat.disabled = true;
        return;
      }
      if (t) {
        var m = misto(t.mesto);
        var p = el("p", { "class": "info" });
        p.appendChild(el("strong", null, datumText(t.datum) + ", " + t.od + "–" + t["do"]));
        p.appendChild(el("br")); p.appendChild(document.createTextNode([m.nazev, m.misto, m.adresa].filter(Boolean).join(", ")));
        p.appendChild(el("br")); p.appendChild(document.createTextNode("Téma: " + t.tema));
        detail.appendChild(p);
        var v = volno(t);
        if (v === 0) {
          detail.appendChild(el("p", { "class": "info" }, "Tento termín je plný. Můžete se přihlásit jako náhradník: když se místo uvolní, dáme vědět e-mailem všem náhradníkům a platební údaje pošleme tomu, kdo si ho vezme. Teď nic neplaťte."));
        } else {
          var k = el("p", { "class": n > v ? "upozorneni" : "info" });
          k.textContent = n > v
            ? "Na tento termín zbývá jen " + v + " " + (v === 1 ? "místo" : (v >= 2 && v <= 4 ? "místa" : "míst")) + ". Vyberte prosím jiný termín, nebo snižte počet dětí."
            : "Volno: " + v + " " + (v === 1 ? "místo" : (v >= 2 && v <= 4 ? "místa" : "míst")) + " z " + t.kapacita + ".";
          kapacitaInfo.appendChild(k);
        }
      }
      // věk dětí: jen upozornění, nic neblokuje
      detiBox.querySelectorAll(".dite").forEach(function (box) {
        var info = box.querySelector("[data-vek-info]");
        var ms = box.querySelector("[data-dite-mesic]").value, rk = box.querySelector("[data-dite-rok]").value;
        info.textContent = "";
        if (t && ms && rk) {
          var vek = vekMesice(rk, ms, t.datum);
          if (vek < 18 || vek >= 84) info.textContent = "V den lekce bude dítěti " + (vek < 24 ? vek + " měsíců" : Math.floor(vek / 12) + " let") + ". Lekce je určená pro děti " + (D.vekDeti || "18 měsíců až 6 let") + ".";
        }
      });
      var c = cenaCelkem(n);
      souhrn.innerHTML = "";
      tlacitkoOdeslat.textContent = textTlacitka();
      if (jeNahradnik()) { souhrn.appendChild(document.createTextNode("Jako náhradník teď nic neplatíte.")); return; }
      souhrn.appendChild(document.createTextNode("Celkem k úhradě: "));
      souhrn.appendChild(c == null ? el("span", { "class": "ph" }, "cena se doplní") : el("strong", null, c + " Kč"));
      souhrn.appendChild(document.createTextNode(" (" + n + " " + deti(n) + ")"));
    }
    pocet.addEventListener("change", prekresliDeti);
    sel.addEventListener("change", aktualizuj);
    prekresliDeti();
    poObnoveni = function () {
      naplnTerminy();
      if (!sel.value && zUrl && D.terminy.some(function (t) { return t.id === zUrl; })) sel.value = zUrl;
      aktualizuj();
    };

    function sesbirej() {
      var f = form.elements;
      var fotoEl = form.querySelector("input[name=foto]:checked");
      return {
        termin: sel.value,
        rodic_jmeno: f.rodic_jmeno.value.trim(),
        rodic_email: f.rodic_email.value.trim(),
        rodic_tel: f.rodic_tel.value.trim(),
        deti: Array.prototype.map.call(detiBox.querySelectorAll(".dite"), function (box) {
          var ms = box.querySelector("[data-dite-mesic]").value, rk = box.querySelector("[data-dite-rok]").value;
          return { jmeno: box.querySelector("[data-dite-jmeno]").value.trim(), narozen: rk && ms ? rk + "-" + ms : "" };
        }),
        poznamka: f.poznamka.value.trim(),
        souhlas_podminky: f.souhlas_podminky.checked,
        gdpr_vedomi: f.gdpr_vedomi.checked,
        foto: fotoEl && fotoEl.value === "ano" ? "ano" : "ne", // nezaškrtnuto = nesouhlasí
        novinky: f.novinky.checked,
        nechci_dotaznik: f.nechci_dotaznik ? f.nechci_dotaznik.checked : false,
        nahradnik: jeNahradnik(),
        web: f.web.value
      };
    }
    function zkontroluj(d) {
      form.querySelectorAll(".chyba-pole, .chyba-volba").forEach(function (x) { x.classList.remove("chyba-pole", "chyba-volba"); x.removeAttribute("aria-invalid"); });
      form.querySelectorAll(".chyba-text").forEach(function (x) {
        form.querySelectorAll('[aria-describedby~="' + x.id + '"]').forEach(function (p) {
          var zbyle = p.getAttribute("aria-describedby").split(" ").filter(function (i) { return i !== x.id; }).join(" ");
          if (zbyle) p.setAttribute("aria-describedby", zbyle); else p.removeAttribute("aria-describedby");
        });
        x.remove();
      });
      form.querySelectorAll(".souhlas.chyba").forEach(function (x) { x.classList.remove("chyba"); });
      var ch = [], prvni = null;
      function hlaska(kam, text) {
        var id = "chyba-" + Math.random().toString(36).slice(2, 8);
        var p = el("p", { "class": "chyba-text", id: id }, text);
        kam.parentNode.insertBefore(p, kam.nextSibling);
        return id;
      }
      function spatne(text, prvek, zprava) {
        ch.push(text);
        if (!prvek) return;
        if (prvek.type === "checkbox" || prvek.type === "radio") {
          var lab = prvek.closest(".volba") || prvek.closest(".souhlas");
          lab.classList.add("chyba");
          if (!(lab.nextElementSibling && lab.nextElementSibling.classList.contains("chyba-text"))) prvek.setAttribute("aria-describedby", hlaska(lab, zprava || "Toto je potřeba potvrdit."));
          prvek.setAttribute("aria-invalid", "true"); prvek.classList.add("chyba-volba");
        } else {
          prvek.classList.add("chyba-pole"); prvek.setAttribute("aria-invalid", "true");
          var id = hlaska(prvek.closest(".field") ? prvek.closest(".field").querySelector(".hint") || prvek : prvek, zprava || "Vyplňte prosím " + text + ".");
          prvek.setAttribute("aria-describedby", ((prvek.getAttribute("aria-describedby") || "") + " " + id).trim());
        }
        if (!prvni) prvni = prvek;
      }
      var t = vybranyTermin();
      if (!t) spatne("vyberte termín", sel);
      else if (volno(t) > 0 && d.deti.length > volno(t)) spatne("na termínu není dost volných míst", pocet);
      if (!d.rodic_jmeno) spatne("jméno a příjmení", form.elements.rodic_jmeno);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.rodic_email)) spatne("e-mail", form.elements.rodic_email, "Zadejte e-mail ve tvaru jmeno@domena.cz.");
      if (d.rodic_tel.replace(/\D/g, "").length < 9) spatne("telefon", form.elements.rodic_tel, "Zadejte telefon, aspoň 9 číslic.");
      detiBox.querySelectorAll(".dite").forEach(function (box, i) {
        if (!d.deti[i].jmeno) spatne("jméno " + (i + 1) + ". dítěte", box.querySelector("[data-dite-jmeno]"));
        if (!d.deti[i].narozen) { spatne("měsíc a rok narození " + (i + 1) + ". dítěte", box.querySelector("[data-dite-mesic]")); var rokEl = box.querySelector("[data-dite-rok]"); rokEl.classList.add("chyba-pole"); rokEl.setAttribute("aria-invalid", "true"); }
      });
      if (!d.souhlas_podminky) spatne("souhlas s provozním řádem a storno podmínkami", form.elements.souhlas_podminky);
      if (!d.gdpr_vedomi) spatne("potvrzení informací o osobních údajích", form.elements.gdpr_vedomi);
      if (prvni) { prvni.focus({ preventScroll: true }); prvni.scrollIntoView({ block: "center" }); }
      return ch;
    }
    function ukazChybu(text, bezPosunu) {
      chybyBox.innerHTML = "";
      if (!text) return;
      var p = el("p", { "class": "upozorneni" }, text);
      chybyBox.appendChild(p);
      if (!bezPosunu) p.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    function ukazNahradnika(v) {
      var out = document.getElementById("vysledek");
      out.innerHTML = "";
      var box = el("div", { "class": "platba" });
      box.appendChild(el("h2", null, "Jste na seznamu náhradníků"));
      box.appendChild(el("p", null, "Jste náhradník na termín " + v.termin + "."));
      box.appendChild(el("p", null, "Když se místo uvolní, dáme vám vědět e-mailem, společně s ostatními náhradníky. Pokud o místo budete stát, stačí kliknout na odkaz v e-mailu a pošleme vám platební údaje k dokončení přihlášky. Teď nic neplaťte."));
      box.appendChild(el("p", null, v.emailOdeslan
        ? "Potvrzení jsme vám poslali e-mailem. Pokud nedorazí, podívejte se do spamu."
        : (v.demo ? "Ukázkový režim: nic se neuložilo a e-mail neodešel." : "Potvrzovací e-mail se nepodařilo odeslat, na seznamu ale jste.")));
      box.appendChild(el("p", { "class": "dekujeme" }, "Děkujeme za zájem!"));
      box.appendChild(el("p", { "class": "podpis" }, "Kája a Eliška"));
      out.appendChild(box);
      form.hidden = true;
      var nadpis = box.querySelector("h2"); nadpis.tabIndex = -1; nadpis.focus({ preventScroll: true }); // čtečka i klávesnice pokračují potvrzením
      box.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    function ukazPlatbu(v) {
      var out = document.getElementById("vysledek");
      out.innerHTML = "";
      var box = el("div", { "class": "platba" });
      box.appendChild(el("h2", null, "Přihláška je odeslaná"));
      box.appendChild(el("p", null, "Místo vám držíme do " + v.zaplatitDo + ". Rezervace je závazná po připsání platby."));
      var dl = el("dl");
      function radek(k, h, cls) { dl.appendChild(el("dt", null, k)); dl.appendChild(el("dd", cls ? { "class": cls } : null, h)); }
      radek("Číslo účtu", v.ucet);
      radek("Částka", v.castka == null ? "doplní se" : v.castka + " Kč");
      radek("Variabilní symbol", v.vs, "vs");
      radek("Zpráva pro příjemce", v.zprava);
      radek("Termín", v.termin);
      radek("Místo", v.misto);
      box.appendChild(dl);
      if (v.spd && window.qrcode) {
        try {
          var qr = qrcode(0, "M"); qr.addData(v.spd); qr.make();
          var qrBox = el("div", { "class": "qr" });
          qrBox.innerHTML = qr.createSvgTag(4, 2);
          qrBox.appendChild(el("p", null, "QR platba: naskenujte v aplikaci své banky."));
          box.appendChild(qrBox);
        } catch (err) { console.warn("QR kód se nepodařilo vytvořit", err); }
      }
      if (v.den && v.od) {
        var kal = el("a", { "class": "btn btn-secondary btn-sm kalendar", href: "#" }, "Přidat do kalendáře");
        kal.addEventListener("click", function (e) { e.preventDefault(); stahniKalendar(v); });
        box.appendChild(kal);
      }
      box.appendChild(el("p", null, v.emailOdeslan
        ? "Stejné údaje jsme vám poslali e-mailem. Pokud nedorazí, podívejte se do spamu."
        : (v.demo ? "Ukázkový režim: nic se neuložilo a e-mail neodešel." : "E-mail s údaji se nepodařilo odeslat. Údaje si prosím opište, nebo nám napište.")));
      box.appendChild(el("p", { "class": "dekujeme" }, v.den ? "Děkujeme, těšíme se na vás " + denSPredlozkou(v.den) + "!" : "Děkujeme!"));
      if (v.den) box.appendChild(el("p", { "class": "podpis" }, "Kája a Eliška"));
      out.appendChild(box);
      form.hidden = true;
      var nadpis = box.querySelector("h2"); nadpis.tabIndex = -1; nadpis.focus({ preventScroll: true }); // čtečka i klávesnice pokračují potvrzením
      box.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = sesbirej();
      var ch = zkontroluj(d);
      if (ch.length) { ukazChybu("Zkontrolujte prosím označená pole (" + ch.length + "): " + ch.join(", ") + ".", true); return; }
      ukazChybu("");
      var t = vybranyTermin(), m = misto(t.mesto);
      var terminText = datumText(t.datum) + ", " + t.od + "–" + t["do"];
      var mistoText = [m.nazev, m.misto, m.adresa].filter(Boolean).join(", ");

      if (!D.apiUrl && d.nahradnik) { ukazNahradnika({ demo: true, poradi: 1, termin: terminText }); return; }
      if (!D.apiUrl) {
        ukazPlatbu({ demo: true, spd: "SPD*1.0*ACC:CZ1801000000000123456789*AM:" + (cenaCelkem(d.deti.length) || 1).toFixed(2) + "*CC:CZK*X-VS:260001*MSG:UKAZKA", vs: "260001", castka: cenaCelkem(d.deti.length), ucet: "123456789/0100 (ukázka)", zaplatitDo: (function () { var t = new Date(Date.now() + D.lhutaPlatbyHodin * 3600000); return t.getDate() + ". " + (t.getMonth() + 1) + ". " + t.getFullYear() + " " + t.getHours() + ":" + String(t.getMinutes()).padStart(2, "0"); })(),
          termin: terminText, misto: mistoText, zprava: d.rodic_jmeno, emailOdeslan: false, den: t.datum, od: t.od, "do": t["do"], tema: t.tema });
        return;
      }
      tlacitkoOdeslat.disabled = true; tlacitkoOdeslat.textContent = "Odesíláme…";
      form.classList.add("odesilani");
      var stav = document.getElementById("stav-odeslani");
      stav.textContent = "Ukládáme přihlášku a posíláme vám e-mail. Může to trvat několik sekund, nezavírejte prosím stránku.";
      stav.hidden = false;
      // text/plain = "jednoduchý" požadavek, který Google Apps Script přijme bez CORS předletu
      fetch(D.apiUrl, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(d) })
        .then(function (r) { return r.json(); })
        .then(function (v) {
          if (v.ok && v.nahradnik) { v.termin = v.termin || terminText; ukazNahradnika(v); return; }
          if (v.ok) { v.zprava = d.rodic_jmeno; v.den = t.datum; v.od = t.od; v["do"] = t["do"]; v.tema = t.tema; v.misto = v.misto || mistoText; ukazPlatbu(v); return; }
          if (typeof v.volno === "number") { t.obsazeno = t.kapacita - v.volno; naplnTerminy(); aktualizuj(); }
          ukazChybu(v.chyba || "Přihlášku se nepodařilo odeslat.");
        })
        .catch(function () { ukazChybu("Přihlášku se nepodařilo odeslat. Zkontrolujte připojení a zkuste to znovu, případně nám napište na " + (D.kontaktEmail || "e-mail") + "."); })
        .then(function () { tlacitkoOdeslat.disabled = false; tlacitkoOdeslat.textContent = textTlacitka(); form.classList.remove("odesilani"); stav.hidden = true; });
    });
  }
  } // konec init()

  /* Když je vyplněná adresa skriptu, načti termíny, obsazenost a ceny z Google Tabulky.
     Hlavní stránka si odpověď na 10 minut uloží do prohlížeče (sessionStorage, zmizí po zavření karty).
     Přihláška ji pak ukáže hned a čerstvou obsazenost si dotáhne na pozadí. Kapacitu stejně hlídá server. */
  if (D.apiUrl) {
    var KLIC = "sneci-terminy", PLATNOST_MS = 10 * 60 * 1000;
    var prevezmi = function (v) {
      D.mista = v.mista; D.terminy = v.terminy; D.ceny = v.ceny; D.zTabulky = true;
      if (v.lhutaPlatbyHodin) D.lhutaPlatbyHodin = v.lhutaPlatbyHodin;
      if (v.maxDeti) D.maxDeti = v.maxDeti;
    };
    var ulozeno = null;
    try {
      var zaznam = JSON.parse(sessionStorage.getItem(KLIC) || "null");
      if (zaznam && zaznam.data && Date.now() - zaznam.cas < PLATNOST_MS) ulozeno = zaznam.data;
    } catch (e) { /* prohlížeč úložiště nepovolil, načte se normálně */ }
    /* s = která stránka termíny načítá (hlavní / přihláška), t = termín z odkazu. Skript z toho jen počítá
       návštěvy za den, nic o návštěvníkovi neukládá (viz Ochrana osobních údajů). */
    var strana = document.getElementById("prihlaska") ? "prihlaska" : "web";
    var terminZOdkazu = strana === "prihlaska" ? (new URLSearchParams(location.search).get("termin") || "") : "";
    var nacteni = fetch(D.apiUrl + (D.apiUrl.indexOf("?") === -1 ? "?" : "&") + "akce=terminy&s=" + strana +
      (terminZOdkazu ? "&t=" + encodeURIComponent(terminZOdkazu) : ""))
      .then(function (r) { return r.json(); })
      .then(function (v) {
        if (!v.ok) throw new Error(v.chyba);
        try { sessionStorage.setItem(KLIC, JSON.stringify({ cas: Date.now(), data: v })); } catch (e) { /* nevadí */ }
        return v;
      });
    if (ulozeno && document.getElementById("prihlaska")) {
      prevezmi(ulozeno);
      init();
      nacteni.then(function (v) { prevezmi(v); if (poObnoveni) poObnoveni(); })
        .catch(function (e) { console.warn("Čerstvé termíny se nenačetly, zůstávají uložené", e); });
    } else {
      var cekani = document.getElementById("vypis-terminu") || document.getElementById("termin-detail");
      if (cekani) cekani.appendChild(el("p", { "class": "nacitani" }, "Načítáme termíny, šnečím tempem…"));
      nacteni.then(prevezmi)
        .catch(function (e) { console.warn("Termíny z tabulky se nenačetly", e); })
        .then(init);
    }
  } else {
    init();
  }
})();

/* Nápověda pro mobil: řádek filtrů měst jednou krátce popojede, aby bylo vidět, že jde posouvat.
   Jen když se řádek opravdu nevejde, jen jednou a ne pro lidi s vypnutými animacemi. */
(function () {
  var radek = document.getElementById("filtry-mest");
  if (!radek || !("IntersectionObserver" in window)) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var hotovo = false;
  var io = new IntersectionObserver(function (zaznamy) {
    if (hotovo || !zaznamy[0].isIntersecting) return;
    if (radek.scrollWidth <= radek.clientWidth + 4 || radek.scrollLeft > 0) return;
    hotovo = true; io.disconnect();
    setTimeout(function () {
      radek.style.scrollSnapType = "none"; // jinak by přichycení vrátilo řádek hned zpátky
      radek.scrollTo({ left: 72, behavior: "smooth" });
      setTimeout(function () {
        if (radek.scrollLeft <= 80) radek.scrollTo({ left: 0, behavior: "smooth" });
        setTimeout(function () { radek.style.scrollSnapType = ""; }, 600);
      }, 650);
    }, 400);
  }, { threshold: 0.6 });
  io.observe(radek);
})();

/* Formulář pro spolupráci (jen na hlavní stránce) */
(function () {
  var D = window.SNECI_DATA || {}, fs = document.getElementById("form-spoluprace");
  if (!fs) return;
  var stav = document.getElementById("sp-stav"), tlacitko = fs.querySelector("button");
  function ukaz(text, chyba) { stav.textContent = text; stav.className = "sp-stav" + (chyba ? " chyba" : ""); }
  fs.addEventListener("submit", function (e) {
    e.preventDefault();
    if (tlacitko.disabled) return;
    var d = { typ: "spoluprace" }, spatne = null;
    ["jmeno", "email", "zprava", "web"].forEach(function (n) { d[n] = fs.elements[n].value.trim(); });
    [["jmeno", !!d.jmeno], ["email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)], ["zprava", !!d.zprava]].forEach(function (x) {
      var pole = fs.elements[x[0]];
      pole.classList.toggle("chyba-pole", !x[1]); pole.setAttribute("aria-invalid", String(!x[1]));
      if (!x[1] && !spatne) spatne = pole;
    });
    if (spatne) { ukaz("Vyplňte prosím jméno, platný e-mail a zprávu.", true); spatne.focus(); return; }
    function hotovo() { fs.hidden = true; ukaz("Děkujeme, zpráva je u nás. Ozveme se vám na " + d.email + "."); stav.focus(); }
    if (!D.apiUrl) { hotovo(); return; }
    tlacitko.disabled = true; tlacitko.textContent = "Odesíláme…"; ukaz("");
    fetch(D.apiUrl, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(d) })
      .then(function (r) { return r.json(); })
      .then(function (v) { if (v.ok) hotovo(); else ukaz(v.chyba || "Zprávu se nepodařilo odeslat.", true); })
      .catch(function () { ukaz("Zprávu se nepodařilo odeslat. Napište nám prosím na " + (D.kontaktEmail || "info@sneci-tempo.cz") + ".", true); })
      .then(function () { tlacitko.disabled = false; tlacitko.textContent = "Odeslat zprávu"; });
  });
})();
