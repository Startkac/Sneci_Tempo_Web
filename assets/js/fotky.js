/* Fotky na hlavní stránce: rozkliknutí fotky a blok s tématem měsíce.
   Bez knihovny a bez cizích serverů. Když se skript nenačte, odkaz otevře fotku přímo. */
(function () {
  var okno = document.getElementById("fotka-okno");
  if (!okno || !okno.showModal) return;
  var velka = okno.querySelector("img"), pocitadlo = okno.querySelector(".okno-pocet"), sada = [], ktera = 0, zacatek = null;
  function ukaz(n) {
    ktera = (n + sada.length) % sada.length;
    var nahled = sada[ktera].querySelector("img");
    velka.src = sada[ktera].getAttribute("href"); velka.alt = nahled.alt;
    pocitadlo.textContent = (ktera + 1) + " / " + sada.length;
  }
  document.addEventListener("click", function (e) {
    var odkaz = e.target.closest && e.target.closest("a.fotka");
    if (!odkaz || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    sada = Array.prototype.slice.call(odkaz.closest("[data-fotky]").querySelectorAll("a.fotka"));
    okno.classList.toggle("jedna", sada.length < 2);
    ukaz(sada.indexOf(odkaz)); okno.showModal();
  });
  okno.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (b && b.hasAttribute("data-krok")) ukaz(ktera + Number(b.getAttribute("data-krok")));
    else if (b || e.target === okno) okno.close();
  });
  okno.addEventListener("keydown", function (e) {
    if (sada.length > 1 && (e.key === "ArrowRight" || e.key === "ArrowLeft")) ukaz(ktera + (e.key === "ArrowRight" ? 1 : -1));
  });
  okno.addEventListener("touchstart", function (e) { zacatek = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  okno.addEventListener("touchend", function (e) {
    if (zacatek === null || sada.length < 2) return;
    var posun = e.changedTouches[0].clientX - zacatek; zacatek = null;
    if (Math.abs(posun) > 45) ukaz(ktera + (posun < 0 ? 1 : -1));
  });
  okno.addEventListener("close", function () { if (sada[ktera]) sada[ktera].focus(); velka.removeAttribute("src"); });
})();
