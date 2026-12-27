/*
  NASTAVENÍ WEBU

  Místa, termíny, obsazenost a ceny si web načítá z Google Tabulky (apiUrl níže).
  Seznamy míst a termínů jsou tu záměrně prázdné: když se tabulka nenačte,
  web neukáže žádné termíny, jen zprávu, že se je nepodařilo načíst.
*/
window.SNECI_DATA = {
  /* Adresa Google Apps Scriptu (webová aplikace, končí na /exec).
     Bez ní se žádné termíny neukážou a přihlášky se neodesílají. */
  apiUrl: "https://script.google.com/macros/s/AKfycbxGjzgyUGk8sryAANu1JzMSWp1-qSqyMX9WpLvyMNxvWJRU5lt4KDAeqL2b2ErJM4Ep/exec",

  cena: "250 Kč",            // text ceny, když nejsou vyplněná čísla níže
  cenaPoznamka: "za jedno dítě s dospělým doprovodem, každé další dítě 200 Kč",
  ceny: { dite: 250, dalsiDite: 200 }, // čísla v Kč; v ostrém režimu přijdou z tabulky (list Nastavení)
  lhutaPlatbyHodin: 48,
  maxDeti: 4,
  vekDeti: "18 měsíců až 6 let",
  kontaktEmail: "info@sneci-tempo.cz",

  mista: [],
  terminy: []
};
