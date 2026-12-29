// Runs before the page draws. No login: the app's pages send you to the welcome screen, and the
// public ones (join, info) just hide the tabs. The server checks every request too, so this is
// only about what you see first, not what keeps the data private.
(function () {
  var known = /^#[0-9a-f]{40}$/.test(location.hash);
  try { known = known || !!localStorage.getItem("suffer-token"); } catch (e) {}
  if (known) return;
  if (document.currentScript.hasAttribute("data-public")) document.documentElement.classList.add("out");
  else location.replace("/welcome");
})();
// Where the highlight in the bar slides from. Set here, before anything draws, so it never shows in the wrong place first.
(function () {
  try {
    var was = JSON.parse(sessionStorage.getItem("suffer-tab")), root = document.documentElement;
    if (was && was[0] !== null && Date.now() - was[1] < 4000) { root.style.setProperty("--from", was[0]); root.classList.add("slid"); }
  } catch (e) {}
})();
