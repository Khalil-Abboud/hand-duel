// The secret is local to the browser session and is never announced in the UI.
function readSecretView() {
  try {
    if (location.protocol === "file:") return sessionStorage.getItem("duelSecretView") === "1";
    return document.cookie.split("; ").includes("duelSecretView=1");
  } catch (_) {
    return false;
  }
}
let secretViewEnabled = readSecretView();
let guestSecretView = false;
let secretCycles = 0;
let secretMuted = false;
const secretMusicToggle = document.getElementById("musicEnabled");
const secretMusicPanel = secretMusicToggle.closest("details");

function resetSecretSequence() {
  secretCycles = 0;
  secretMuted = false;
}

secretMusicToggle.addEventListener("change", () => {
  if (secretViewEnabled) return;
  if (!secretMusicToggle.checked) {
    secretMuted = true;
    return;
  }
  if (!secretMuted) {
    resetSecretSequence();
    return;
  }
  secretMuted = false;
  secretCycles += 1;
  if (secretCycles !== 8) return;
  secretViewEnabled = true;
  try {
    if (location.protocol === "file:") sessionStorage.setItem("duelSecretView", "1");
    else document.cookie = "duelSecretView=1; Path=/; SameSite=Lax";
  } catch (_) {}
  if (mode === "online" && side === "guest" && connection?.open) {
    connection.send({ type: "secretView" });
  }
  if (!document.getElementById("gameScreen").classList.contains("hidden")) render();
});
secretMusicPanel.addEventListener("toggle", () => {
  if (!secretMusicPanel.open) resetSecretSequence();
});
document.getElementById("musicVolume").addEventListener("input", resetSecretSequence);

function opponentHandImage(type) {
  // Guest cards stay hidden until the host supplies the real hand.
  const canReveal = secretViewEnabled && (side !== "guest" || mode !== "online" || game.secretHandReady);
  return CARD_IMAGES[canReveal ? type : "back"];
}
