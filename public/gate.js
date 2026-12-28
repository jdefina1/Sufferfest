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
