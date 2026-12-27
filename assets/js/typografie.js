/* Česká typografie: jednopísmenné předložky a spojky (v, s, z, k, o, u, a, i) nezůstanou na konci řádku
   a číslo se neoddělí od jednotky ("18 měsíců", "48 hodin"). Funguje i pro texty doplněné později
   (termíny z tabulky, platební údaje), protože hlídá změny stránky. */
(function () {
  var predlozka = /(^|[\s(„])([vszkouaiVSZKOUAI])\s+/g, cislo = /(\d)\s+(?=[^\s\d])/g;
  function oprav(uzel) {
    var w = document.createTreeWalker(uzel, NodeFilter.SHOW_TEXT, null), n;
    while ((n = w.nextNode())) {
      if (/^(SCRIPT|STYLE|TEXTAREA|OPTION)$/.test(n.parentNode.nodeName)) continue;
      var t = n.nodeValue.replace(predlozka, "$1$2 ").replace(predlozka, "$1$2 ").replace(/\b([eE])-(?=mail)/g, "$1-\u2060").replace(cislo, "$1 ");
      if (t !== n.nodeValue) n.nodeValue = t;
    }
  }
  oprav(document.body);
  new MutationObserver(function (zmeny) {
    zmeny.forEach(function (z) { z.addedNodes.forEach(function (n) { if (n.nodeType === 1) oprav(n); else if (n.nodeType === 3 && n.parentNode) oprav(n.parentNode); }); });
  }).observe(document.body, { childList: true, subtree: true });
})();
