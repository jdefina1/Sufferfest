import { $, api, logIn, say, token } from "./common.js";
if (token()) location.replace("/");
if (new URLSearchParams(location.search).has("expired")) say($("#msg"), "That login doesn’t work anymore. Ask the organizer for a new link.", true);
$("#form").onsubmit = async (e) => {
  e.preventDefault();
  // Takes the whole link or just the key at the end of it
  const key = /(?:^|[^0-9a-f])([0-9a-f]{40})(?![0-9a-f])/i.exec($("#key").value.trim())?.[1]?.toLowerCase();
  if (!key) return say($("#msg"), "That isn’t a personal link or key. It’s the link you saved when you joined, and it ends in a long string of letters and numbers.", true);
  $("#go").disabled = true; say($("#msg"), "Logging in");
  try { await api("me", { auth: key }); logIn(key); location.replace("/"); }
  catch (err) { say($("#msg"), err.status === 401 ? "That key doesn’t work. Check that you copied all of it, or ask the organizer for a new one." : err.message, true); $("#go").disabled = false; }
};
