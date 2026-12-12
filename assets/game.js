const TYPES = ["rock", "paper", "scissors"];
const ROYAL_TYPES = ["king", "citizen", "slave"];
const CARD_COUNTS = [6, 9, 12];
const LABELS = { rock: "ROCK", paper: "PAPER", scissors: "SCISSORS", king: "KING", citizen: "CITIZEN", slave: "SLAVE" };
const CARD_IMAGES = {
  back: "assets/card_back.webp",
  rock: "assets/card_rock.webp", paper: "assets/card_paper.webp", scissors: "assets/card_scissors.webp",
  king: "assets/card_king.webp", citizen: "assets/card_citizen.webp", slave: "assets/card_slave.webp"
};
const BEATS = { rock: "scissors", paper: "rock", scissors: "paper" };
const ROYAL_BEATS = { citizen: "slave", king: "citizen", slave: "king" };
const $ = (id) => document.getElementById(id);
let mode = "computer";
let side = "host";
let connection = null;
let pendingChoice = null;
let advanceTimer = null;
let computerTimer = null;
let networkTimer = null;
const flightOrigins = {};
let selectedMatchType = "computer";
let selectedCardCount = 6;
let dealStyle = "classic", chosenHand = null, guestBuilding = false;
let playerName = location.protocol==="file:" ? sessionStorage.getItem("duelName") || "" : decodeURIComponent(document.cookie.match(/(?:^|; )duelName=([^;]*)/)?.[1] || "");
let game = createGame(selectedCardCount);

function activeTypes() { return ["royal","death"].includes(dealStyle) ? ROYAL_TYPES : TYPES; }
function activeBeats() { return ["royal","death"].includes(dealStyle) ? ROYAL_BEATS : BEATS; }

function deckFor(cardCount) {
  if (dealStyle === "royal") return ["king", "citizen", "citizen", "slave", "citizen", "citizen"];
  if (dealStyle === "death") return ["citizen","citizen","citizen","citizen","king"];
  const copies = cardCount / TYPES.length;
  return TYPES.flatMap((type) => Array(copies).fill(type));
}

function shuffled(cards) {
  const result = [...cards];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function dealHands(deck) {
  if (dealStyle === "death") return {host:deck.slice(), guest:deck.slice()};
  if (dealStyle === "royal") return {host:shuffled(deck), guest:shuffled(deck)};
  if (dealStyle === "random") {
    const pool = [...deck, ...deck];
    for (let i = pool.length-1; i > 0; i--) {
      const j = Math.floor(Math.random()*(i+1));
      [pool[i],pool[j]] = [pool[j],pool[i]];
    }
    return {host:pool.slice(0,deck.length), guest:pool.slice(deck.length)};
  }
  if (dealStyle === "custom" && chosenHand?.length === deck.length) {
    return {host:[...chosenHand], guest:deck.map(()=>TYPES[Math.floor(Math.random()*3)])};
  }
  return {host:[...deck], guest:[...deck]};
}

function createGame(cardCount = selectedCardCount) {
  const deck = deckFor(cardCount);
  return {
    cardCount,
    death:dealStyle==="death"?{levels:{host:0,guest:0},roles:null,event:null}:null,
    names:{host:playerName,guest:"COMPUTER"},
    hands: dealHands(deck),
    powers: {host:{}, guest:{}},
    picking: null, offerIndex: null, aidPending: false,
    awaitingBuild: false,
    round: 1,
    hostScore: 0,
    guestScore: 0,
    hostUsed: Array(cardCount).fill(false),
    guestUsed: Array(cardCount).fill(false),
    hostChoice: null,
    guestChoice: null,
    reveal: null,
    history: [],
    phase: "choose",
    opponentReady: false,
    revealAt: null,
    cardAnimations: { host: false, guest: false }
  };
}

function mySide() { return mode === "computer" ? "host" : side; }
function opponentSide() { return mySide() === "host" ? "guest" : "host"; }
function myUsed() { return game[mySide() + "Used"]; }
function opponentUsed() { return game[opponentSide() + "Used"]; }
function myChoice() { return game[mySide() + "Choice"]; }
function opponentChoice() { return game[opponentSide() + "Choice"]; }
function setMyChoice(value) { game[mySide() + "Choice"] = value; }
function scoreFor(player) { return player === "host" ? game.hostScore : game.guestScore; }
function typeOf(index, player) { return game.hands[player][index]; }

function show(id) { $(id).classList.remove("hidden"); }
function hide(id) { $(id).classList.add("hidden"); }
function setStatus(text, online = false) {
  $("connectionStatus").textContent = text;
  $("connectionStatus").classList.toggle("online", online);
}

function revealSound() { if(!game.death) window.DuelAudio.reveal(); }
function cardImpactSound() { window.DuelAudio.impact(); }
function resultSound(winner) { if(!game.death) window.DuelAudio.result(winner === "draw" ? "draw" : winner === mySide() ? "win" : "lose"); }

function updateTimer() {
  const timer = $("timer");
  if (game.revealAt && game.phase === "waiting") {
    const seconds = Math.max(0, Math.ceil((game.revealAt - Date.now()) / 1000));
    timer.textContent = String(seconds);
    timer.classList.toggle("urgent", seconds <= 1);
  } else {
    timer.classList.remove("urgent");
  }
}

function showHome() {
  hide("formatScreen"); hide("roomScreen"); hide("gameScreen"); show("homeScreen");
  setStatus("LOCAL MATCH");
  cleanupNetwork();
}

function chooseMatchType(type) {
  selectedMatchType = type; chosenHand = null; guestBuilding = false;
  hide("homeScreen"); hide("formatScreen"); hide("roomScreen"); show("styleScreen");
}

function chooseStyle(style) {
  dealStyle = style; hide("styleScreen");
  if(style==="death"){ selectedCardCount=5; launchMatch(); return; }
  if (dealStyle === "royal") {
    selectedCardCount = 6;
    chosenHand = null;
    launchMatch();
    return;
  }
  const type = selectedMatchType;
  hide("homeScreen"); hide("roomScreen"); hide("gameScreen"); show("formatScreen");
  $("formatDescription").textContent = type === "computer"
    ? "Choose how many cards you and the computer will have."
    : "Choose how many cards each player will have. Your friend will receive the host's format automatically.";
}

function chooseCardCount(count) {
  selectedCardCount = count;
  if (dealStyle === "custom") { showBuilder(false); return; }
  launchMatch();
}
function launchMatch() {
  hide("builder");
  if (selectedMatchType === "computer") startComputer(selectedCardCount);
  else openCreateRoom();
}

function showBuilder(guest) {
  guestBuilding = guest;
  hide("roomScreen"); hide("formatScreen"); show("builder");
  const counts = [0,0,0];
  function draw() {
    const total = counts.reduce((a,b)=>a+b,0);
    $("buildCount").textContent = total + " / " + selectedCardCount + " cards selected";
    $("buildConfirm").disabled = total !== selectedCardCount;
    $("buildRows").replaceChildren(...TYPES.map((type,i) => {
      const row = document.createElement("div");
      const img = document.createElement("img"); img.src = CARD_IMAGES[type]; img.alt = LABELS[type];
      img.style.cssText = "width:min(16vw,84px);display:block;margin:0 auto 8px";
      row.append(img);
      for (const delta of [-1,1]) {
        const button = document.createElement("button"); button.className = "secondary";
        button.textContent = delta < 0 ? "−" : "+";
        button.setAttribute("aria-label",(delta < 0 ? "Remove " : "Add ") + LABELS[type]);
        button.disabled = delta < 0 ? counts[i] === 0 : total === selectedCardCount;
        button.onclick = () => { counts[i] += delta; draw(); };
        if (delta > 0) row.append(" " + counts[i] + " ");
        row.append(button);
      }
      return row;
    }));
  }
  draw();
  $("buildConfirm").onclick = () => {
    chosenHand = TYPES.flatMap((type,i)=>Array(counts[i]).fill(type));
    if (chosenHand.length !== selectedCardCount) return;
    if (guest) {
      $("buildRows").querySelectorAll("button").forEach(b=>b.disabled=true);
      $("buildConfirm").disabled = true;
      connection.send({type:"hand", hand:chosenHand});
    } else launchMatch();
  };
}

function showRoom(create) {
  hide("homeScreen"); hide("formatScreen"); hide("gameScreen"); show("roomScreen");
  $("hostRoomContent").classList.toggle("hidden", !create);
  $("joinRoomContent").classList.toggle("hidden", create);
  $("roomTitle").textContent = create ? "Create a room" : "Join a room";
  $("roomDescription").textContent = create
    ? "Create a room and send the invite link to one friend. No account is needed."
    : "Paste the invite link or room code your friend sent you.";
  setStatus("ONLINE SETUP", true);
}

function startComputer(cardCount = selectedCardCount) {
  cleanupNetwork();
  selectedCardCount = cardCount;
  mode = "computer"; side = "host"; game = createGame(cardCount); pendingChoice = null;
  show("gameScreen"); hide("homeScreen"); hide("formatScreen"); hide("roomScreen");
  $("myName").textContent = playerName;
  $("opponentName").textContent = "COMPUTER";
  setStatus("VS COMPUTER");
  render();
  scheduleComputerChoice();
}

function openCreateRoom() {
  cleanupNetwork();
  game = createGame(selectedCardCount);
  showRoom(true);
  $("hostFormat").textContent = dealStyle === "death" ? "DEATH MODE · HOST" :
    dealStyle === "royal" ? "KING · CITIZEN · SLAVE · 6-CARD MATCH · HOST" : `${selectedCardCount}-CARD MATCH · HOST`;
  $("roomState").textContent = "Creating a private room…";
  $("roomCode").textContent = "Connecting…";
  $("shareLink").value = "";
  $("retryHostButton").classList.add("hidden");
  startConnection();
  connection.onRoom = id => {
    const localFile = location.protocol === "file:";
    const link = localFile ? id : location.origin + location.pathname + "?room=" + encodeURIComponent(id);
    $("copyButton").textContent = localFile ? "COPY CODE" : "COPY LINK";
    $("roomCode").textContent = id;
    $("shareLink").value = link;
    $("roomState").textContent = "Waiting for your friend to join…";
    startNetworkTimeout("waiting");
  };
  connection.start(null, selectedCardCount);
}

function openJoinRoom() {
  cleanupNetwork();
  guestBuilding = false; $("joinButton").disabled = false; $("joinButton").textContent = "JOIN ROOM";
  showRoom(false);
  const roomFromUrl = new URLSearchParams(location.search).get("room");
  if (roomFromUrl) $("roomInput").value = roomFromUrl;
  $("joinState").textContent = roomFromUrl ? "Invite detected. Press JOIN ROOM." : "";
}

function joinRoom() {
  cleanupNetwork();
  let value = $("roomInput").value.trim();
  if (!value) { $("joinState").textContent = "Paste an invite link or room code first."; return; }
  try { if (value.includes("?")) value = new URL(value).searchParams.get("room") || value; } catch (_) {}
  if (!value) { $("joinState").textContent = "This invite link is not valid."; return; }
  $("joinState").textContent = "Connecting to your friend…";
  $("joinButton").disabled = true;
  $("joinButton").textContent = "CONNECTING…";
  startConnection(value);
  connection.start(value);
}

function startConnection(room) {
  side = room ? "guest" : "host";
  mode = "online";
  pendingChoice = null;
  if (room) game = createGame(6);
  else game.awaitingBuild = dealStyle === "custom";
  startNetworkTimeout(room ? "join" : "host");
  connection = new RoomConnection();
  connection.onOpen = () => {
    clearTimeout(networkTimer);
    if (room) {
      sendHello();
    } else {
      $("roomState").textContent = "Friend connected. Starting match…";
      sendState();
      enterOnlineGame();
    }
  };
  connection.onMessage = handleNetworkMessage;
  connection.onInterrupted = () => setStatus("RECONNECTING…");
  connection.onRecovered = () => {
    if (!connection.open) return;
    setStatus("CONNECTED", true);
    if (room) sendHello();
    else sendState();
  };
  connection.onError = error => {
    clearTimeout(networkTimer);
    if (!$("gameScreen").classList.contains("hidden") || !$("builder").classList.contains("hidden")) {
      hide("builder");
      openJoinRoom();
      $("joinState").textContent = "Connection lost. Create a new room to play again.";
    } else if (room) {
      failJoin(error.status === 404 ? "Room not found. Check the code." : "Could not join. Please try again.");
    } else {
      $("roomState").textContent = "Could not connect. Create a new room.";
      $("retryHostButton").classList.remove("hidden");
    }
  };
}

function sendHello() {
  connection.send({ type: "hello", name: playerName, secretView: secretViewEnabled });
}

function startNetworkTimeout(stage) {
  clearTimeout(networkTimer);
  const delay = stage === "waiting" ? 90000 : 20000;
  networkTimer = setTimeout(() => {
    if (connection?.open) return;
    if (stage === "join") {
      failJoin("The connection took too long. Check the code and try again.");
    } else if (stage === "host") {
      $("roomState").textContent = "The room service took too long. Try again.";
      $("retryHostButton").classList.remove("hidden");
    } else {
      $("roomState").textContent = "Still waiting. Ask your friend to enter the code, or create a new room.";
      $("retryHostButton").classList.remove("hidden");
    }
  }, delay);
}

function failJoin(message) {
  clearTimeout(networkTimer);
  $("joinState").textContent = message;
  $("joinButton").disabled = false;
  $("joinButton").textContent = "TRY AGAIN";
  connection?.close();
  connection = null;
}

function enterOnlineGame() {
  if (game.awaitingBuild) { $("roomState").textContent = "Your friend is building their hand…"; return; }
  hide("builder");
  hide("homeScreen"); hide("roomScreen"); show("gameScreen");
  $("myName").textContent = game.names[mySide()];
  $("opponentName").textContent = game.names[opponentSide()];
  if (!connection.interruptions.size) setStatus("CONNECTED", true);
  render();
}

function handleNetworkMessage(message) {
  if (!message || typeof message !== "object") return;
  if (message.type === "secretView" && side === "host") {
    guestSecretView = true;
    sendState();
    return;
  }
  if (message.type === "hello" && side === "host") guestSecretView = message.secretView === true;
  if (message.type === "power" && side === "host") {
    const applied = applyPower("guest",message);
    sendState(); connection.send({type:"powerAck",applied}); render(); return;
  }
  if (message.type === "powerAck" && side === "guest") {
    game.aidPending = false; render();
    if (!message.applied) $("aidHint").textContent = "That card is no longer available. Your power is still unused.";
    return;
  }
  if(handleDeathMessage(message)) return;
  if (message.type === "hello" && side === "host") { game.names.guest=String(message.name||"PLAYER 2").slice(0,32); sendState(); enterOnlineGame(); return; }
  if (message.type === "hand" && side === "host" && game.awaitingBuild) {
    if (!Array.isArray(message.hand) || message.hand.length !== game.cardCount || !message.hand.every(type=>TYPES.includes(type))) return;
    game.hands.guest = [...message.hand]; game.awaitingBuild = false;
    sendState(); enterOnlineGame(); return;
  }
  if (message.type === "choice" && side === "host" && !game.awaitingBuild) {
    if (message.round !== undefined && message.round !== game.round) return;
    if (!["choose", "waiting"].includes(game.phase) || game.guestChoice !== null || !Number.isInteger(message.index) || message.index < 0 || message.index >= game.cardCount || game.guestUsed[message.index]) return;
    game.guestChoice = message.index;
    game.guestUsed[message.index] = true;
    if (game.hostChoice !== null) resolveOnlineRound(); else sendState();
    render();
    return;
  }
  if (message.type === "state" && side === "guest") {
    const validStyles = ["classic", "random", "custom", "royal","death"];
    const incomingStyle = validStyles.includes(message.style) ? message.style : "classic";
    const styleChanged = incomingStyle !== dealStyle;
    dealStyle = incomingStyle;
    if ((CARD_COUNTS.includes(message.cardCount) || incomingStyle==="death" && message.cardCount===5) && (message.cardCount !== game.cardCount || styleChanged)) {
      selectedCardCount = message.cardCount;
      game = createGame(message.cardCount);
    }
    selectedCardCount = message.cardCount;
    if (message.awaitingBuild) {
      if (!guestBuilding) showBuilder(true);
      return;
    }
    if(message.names) game.names=message.names;
    game.death=message.death || null;
    if (message.guestHand) game.hands.guest = message.guestHand;
    if (secretViewEnabled && Array.isArray(message.secretHand) && message.secretHand.length === message.cardCount) {
      game.hands.host = message.secretHand;
      game.secretHandReady = true;
    }
    if (message.powers) game.powers = message.powers;
    if (Number.isInteger(message.ownChoice)) game.guestChoice = message.ownChoice;
    if (message.reveal && message.hostType) game.hands.host[message.reveal.hostIndex] = message.hostType;
    const hadReveal = Boolean(game.reveal);
    const previousRound = game.round;
    game.round = message.round;
    if (game.round !== previousRound) game.cardAnimations = { host: false, guest: false };
    game.hostScore = message.hostScore;
    game.guestScore = message.guestScore;
    game.hostUsed = message.hostUsed;
    game.guestUsed = message.guestUsed;
    game.history = message.history || [];
    game.revealAt = message.revealAt || null;
    // A snapshot sent before the host received our choice must not unlock a second pick.
    if (game.round !== previousRound || message.ready.guest) pendingChoice = null;
    if (pendingChoice !== null) game.guestUsed[pendingChoice] = true;
    const guestReady = message.ready.guest || pendingChoice !== null;
    game.opponentReady = Boolean(message.ready && message.ready.host);
    // The host may already be waiting while the guest still needs to choose.
    // Keep the guest in the choose phase until the guest locks a card too.
    game.phase = ["choose","waiting"].includes(message.phase) ? (guestReady ? "waiting" : "choose") : message.phase;
    game.reveal = message.reveal || null;
    if (game.phase === "choose") {
      if (!message.ready.guest) game.guestChoice = null;
      if (!message.ready.host) game.hostChoice = null;
    }
    if (message.reveal) {
      game.hostChoice = message.reveal.hostIndex;
      game.guestChoice = message.reveal.guestIndex;
      if (!hadReveal) {
        revealSound();
        resultSound(message.reveal.winner);
      }
    }
    enterOnlineGame();
  }
}

function sendState() {
  if (!connection || !connection.open || side !== "host") return;
  connection.send({
    type: "state", style: dealStyle, awaitingBuild: game.awaitingBuild,
    death:game.death,names:game.names,powers:game.powers, ownChoice:game.guestChoice,
    guestHand: game.awaitingBuild ? null : game.hands.guest,
    secretHand: guestSecretView && !game.awaitingBuild ? game.hands.host : null,
    hostType: game.reveal ? typeOf(game.hostChoice,"host") : null,
    cardCount: game.cardCount,
    round: game.round,
    hostScore: game.hostScore,
    guestScore: game.guestScore,
    hostUsed: game.hostUsed,
    guestUsed: game.guestUsed,
    history: game.history,
    phase: game.phase,
    revealAt: game.revealAt,
    ready: { host: game.hostChoice !== null, guest: game.guestChoice !== null },
    reveal: game.reveal
      ? { hostIndex: game.hostChoice, guestIndex: game.guestChoice, winner: game.reveal.winner }
      : null
  });
}

const aidTips = {
  swap:"Card swap · Choose one of your cards, then a face-down opponent card to exchange. Once per match.",
  pact:"Devil’s bargain · Choose one of your cards to reroll it into one of the three card types with equal odds. Once per match.",
  force:"Forced play · Pick an opponent card to make them play it immediately, before they choose. Once per match."
};

function powerAvailable(player,power) {
  if (game.death || !Object.hasOwn(aidTips,power) || game.powers[player][power] || game.awaitingBuild ||
      !["choose","waiting"].includes(game.phase) || game.revealAt) return false;
  const other = player === "host" ? "guest" : "host";
  if (power === "force") return game[other+"Choice"] === null && !(mode === "online" && side === "guest" && game.opponentReady);
  return game[player+"Choice"] === null && (power !== "swap" || game[other+"Used"].includes(false));
}

function applyPower(player,{power,own,target,round}) {
  if (round !== game.round || !powerAvailable(player,power)) return false;
  const other = player === "host" ? "guest" : "host";
  const available = (owner,i) => Number.isInteger(i) && i >= 0 && i < game.cardCount && !game[owner+"Used"][i];
  if (power !== "force" && !available(player,own)) return false;
  if (power !== "pact" && !available(other,target)) return false;
  if (power === "swap") {
    const offered = game.hands[player][own];
    game.hands[player][own] = game.hands[other][target]; game.hands[other][target] = offered;
  } else if (power === "pact") {
    const types = activeTypes();
    game.hands[player][own] = types[Math.floor(Math.random()*types.length)];
  } else {
    game[other+"Choice"] = target; game[other+"Used"][target] = true;
    if (other === "host" || game[player+"Choice"] !== null) game.phase = "waiting";
  }
  game.powers[player][power] = true;
  if (power === "force" && game.hostChoice !== null && game.guestChoice !== null) {
    if (mode === "computer") resolveLocalRound(); else resolveOnlineRound();
  }
  return true;
}

function usePower(own,target) {
  const request = {type:"power",power:game.picking,own,target,round:game.round};
  game.picking=null; game.offerIndex=null;
  if (mode === "online" && side === "guest") {
    game.aidPending=true; connection.send(request);
  } else {
    applyPower(mySide(),request); if (mode === "online") sendState();
  }
  render();
}

function renderPowers() {
  if (game.picking && !powerAvailable(mySide(),game.picking)) { game.picking=null; game.offerIndex=null; }
  document.querySelectorAll("[data-aid]").forEach(button => {
    const key=button.dataset.aid;
    button.removeAttribute("title");
    const tooltipStatus=button.querySelector(".aid-tooltip em");
    if (tooltipStatus) tooltipStatus.textContent=game.powers[mySide()][key] ? "USED IN THIS MATCH" : "ONE USE PER MATCH";
    button.setAttribute("aria-pressed",String(game.picking===key));
    button.setAttribute("aria-disabled",String(game.aidPending || !powerAvailable(mySide(),key)));
    button.onclick=() => {
      if (button.getAttribute("aria-disabled")==="true") return;
      game.picking=game.picking===key ? null : key; game.offerIndex=null; render();
    };
  });
  $("aidHint").textContent = game.aidPending ? "Applying power…" : game.picking === "pact" ? "Pick your card to reroll." :
    game.picking === "force" || (game.picking === "swap" && game.offerIndex !== null) ? "Pick a face-down opponent card." :
    game.picking === "swap" ? "Pick the card you want to trade." : "";
}

function selectCard(index) {
  if (game.aidPending) return;
  if (game.picking === "pact") { usePower(index,null); return; }
  if (game.picking === "swap") { game.offerIndex=index; render(); return; }
  if (game.picking) return;
  if (!Number.isInteger(index) || index < 0 || index >= game.cardCount || game.phase !== "choose" || myUsed()[index]) return;
  flightOrigins[mySide()] = document.querySelector(`#cardsRow [data-index="${index}"]`)?.getBoundingClientRect();
  setMyChoice(index);
  myUsed()[index] = true;
  game.phase = "waiting";
  if (mode === "computer") {
    render();
    resolveLocalRound();
  } else if (side === "guest") {
    pendingChoice = index;
    connection.send({ type: "choice", index, round: game.round });
    render();
  } else if (game.guestChoice !== null) {
    resolveOnlineRound();
  } else {
    sendState();
    render();
  }
}

function scheduleComputerChoice() {
  clearTimeout(computerTimer);
  const currentGame = game;
  computerTimer = setTimeout(() => {
    if (game !== currentGame || mode !== "computer" || game.guestChoice !== null || !["choose", "waiting"].includes(game.phase)) return;
    flightOrigins.guest = $("opponentCardsRow").children[Math.floor($("opponentCardsRow").children.length / 2)]?.getBoundingClientRect();
    game.guestChoice = chooseComputerCard();
    game.guestUsed[game.guestChoice] = true;
    render();
    resolveLocalRound();
  }, 700 + Math.random() * 1500);
}

function chooseComputerCard() {
  const available = game.guestUsed.map((used, index) => used ? null : index).filter((index) => index !== null);
  const last = game.history[game.history.length - 1];
  if (last && Math.random() < .55) {
    const counter = activeTypes().find((type) => activeBeats()[type] === last.hostType);
    const counters = available.filter((index) => typeOf(index,"guest") === counter);
    if (counters.length) return counters[Math.floor(Math.random() * counters.length)];
  }
  return available[Math.floor(Math.random() * available.length)];
}

function resolveLocalRound() {
  if (game.hostChoice === null || game.guestChoice === null || game.revealAt) return;
  game.revealAt = Date.now() + 3000;
  updateTimer();
  renderMessage();
  advanceTimer = setTimeout(() => {
    showReveal();
    afterReveal(advanceRound);
  }, 3000);
}

function resolveOnlineRound() {
  if (side !== "host" || game.hostChoice === null || game.guestChoice === null) return;
  game.revealAt = Date.now() + 3000;
  sendState();
  render();
  clearTimeout(advanceTimer);
  advanceTimer = setTimeout(() => {
    showReveal();
    sendState();
    afterReveal(() => { advanceRound(); sendState(); });
  }, 3000);
}

function showReveal() {
  const hostType = typeOf(game.hostChoice,"host");
  const guestType = typeOf(game.guestChoice,"guest");
  const winner = hostType === guestType ? "draw" : activeBeats()[hostType] === guestType ? "host" : "guest";
  game.reveal = { hostType, guestType, winner };
  game.revealAt = null;
  revealSound();
  resultSound(winner);
  if (winner === "host") game.hostScore += 1;
  if (winner === "guest") game.guestScore += 1;
  game.history.push({ hostType, guestType, winner });
  game.phase = "reveal";
  if(game.death) recordPenalty(winner);
  render();
}

function advanceRound() {
  if(game.death){ advanceDeathRound(); return; }
  const hostIndex = game.hostChoice;
  const guestIndex = game.guestChoice;
  if (hostIndex !== null) game.hostUsed[hostIndex] = true;
  if (guestIndex !== null) game.guestUsed[guestIndex] = true;
  if (game.round >= game.cardCount) {
    game.phase = "finished";
    pendingChoice = null;
    render();
    return;
  }
  game.round += 1;
  game.hostChoice = null;
  game.guestChoice = null;
  game.reveal = null;
  game.revealAt = null;
  game.cardAnimations = { host: false, guest: false };
  game.phase = "choose";
  pendingChoice = null;
  render();
  if (mode === "computer") scheduleComputerChoice();
}

function render() {
  renderDeath();
  renderPowers();
  const mine = mySide();
  const opponent = opponentSide();
  const mineUsed = myUsed();
  const oppUsed = opponentUsed();
  const finished = game.phase === "finished";
  $("myScore").textContent = scoreFor(mine);
  $("opponentScore").textContent = scoreFor(opponent);
  $("roundLabel").textContent = finished ? "MATCH COMPLETE" : `ROUND ${game.round} / ${game.cardCount}`;
  $("cardsRow").innerHTML = game.hands[mySide()].map((type, index) => mineUsed[index] ? "" : `
    <button class="hand-card ${pendingChoice === index ? "selected" : ""}" data-index="${index}" aria-label="Select ${LABELS[type]}" title="${LABELS[type]}" ${game.phase !== "choose" ? "disabled" : ""}>
      <img class="card-art" src="${CARD_IMAGES[type]}" alt="" draggable="false">
    </button>`).join("");
  const targeting = game.picking === "force" || (game.picking === "swap" && game.offerIndex !== null);
  $("opponentCardsRow").innerHTML = game.hands[opponentSide()].map((type, index) => oppUsed[index] ? "" : targeting ?
    `<button class="hand-card card-back aid-target" data-target="${index}" aria-label="Target opponent card ${index+1}"><img class="card-art" src="${opponentHandImage(type)}" alt=""></button>` : `
    <div class="hand-card card-back" aria-label="Opponent card"><img class="card-art" src="${opponentHandImage(type)}" alt="" draggable="false"></div>`).join("");
  // Recenter the fan as cards are spent, including a single remaining card.
  if (game.offerIndex !== null) $("cardsRow").querySelector('[data-index="'+game.offerIndex+'"]')?.classList.add("aid-picked");
  $("opponentCardsRow").querySelectorAll("[data-target]").forEach(b=>b.onclick=()=>usePower(game.offerIndex,Number(b.dataset.target)));
  [$("cardsRow"), $("opponentCardsRow")].forEach((row) => {
    const cards = Array.from(row.children);
    cards.forEach((card, index) => {
      const offset = index - (cards.length - 1) / 2;
      card.style.setProperty("--fan-angle", `${offset * 4.5}deg`);
      card.style.setProperty("--fan-y", `${Math.abs(offset) ** 2 * 1.6}px`);
    });
  });
  document.querySelectorAll("#cardsRow button[data-index]").forEach((button) => button.addEventListener("click", () => selectCard(Number(button.dataset.index))));

  const reveal = game.reveal;
  const myReady = myChoice() !== null;
  const opponentReady = mode === "computer" || side === "host" ? opponentChoice() !== null : game.opponentReady;
  setTableCard($("opponentCard"), reveal ? typeOf(opponent === "host" ? game.hostChoice : game.guestChoice, opponent) : null, opponentReady, opponent, opponentReady || reveal);
  setTableCard($("myCard"), reveal ? typeOf(mine === "host" ? game.hostChoice : game.guestChoice, mine) : null, myReady, mine, myReady || reveal);
  $("timer").textContent = reveal ? "✓" : "—";
  updateTimer();
  renderMessage();
  renderHistory();
}

function setTableCard(element, type, traveling = false, playerSide = null, visible = false) {
  if (!visible && !type) {
    element.className = "play-card empty";
    element.setAttribute("aria-label", "Empty card space");
    element.innerHTML = "";
    delete element.dataset.face;
    element.onanimationend = null;
    return;
  }
  const animateTravel = traveling && playerSide && !game.cardAnimations[playerSide];
  const face = type || "back";
  if (!animateTravel && element.dataset.face === face) return;
  element.dataset.face = face;
  if (animateTravel) game.cardAnimations[playerSide] = true;
  const direction = playerSide === mySide() ? "from-bottom" : "from-top";
  element.className = "play-card" + (type ? ` revealed ${type}` : " back") + (animateTravel ? ` traveling ${direction}` : "");
  element.setAttribute("aria-label", type ? LABELS[type] : "Face-down card");
  element.innerHTML = `<img class="card-art" src="${type ? CARD_IMAGES[type] : CARD_IMAGES.back}" alt="" draggable="false">`;
  if (animateTravel) {
    element.style.animation = "none";
    const target = element.getBoundingClientRect();
    const source = flightOrigins[playerSide] || document.querySelector(playerSide === mySide() ? "#cardsRow .hand-card" : "#opponentCardsRow .hand-card")?.getBoundingClientRect();
    element.style.setProperty("--flight-x", `${source ? source.x + source.width / 2 - target.x - target.width / 2 : 0}px`);
    element.style.setProperty("--flight-y", `${source ? source.y + source.height / 2 - target.y - target.height / 2 : (playerSide === mySide() ? 180 : -180)}px`);
    element.style.setProperty("--flight-scale", source ? Math.max(1.15, source.width / target.width) : 1.7);
    delete flightOrigins[playerSide];
    element.style.removeProperty("animation");
  }
  element.onanimationend = (event) => {
    if (event.animationName !== "card-from-top" && event.animationName !== "card-from-bottom") return;
    element.classList.remove("traveling", "from-top", "from-bottom");
    element.classList.add("landed");
    cardImpactSound();
    const table = element.closest(".game-table");
    if (table) {
      table.classList.remove("impact");
      void table.offsetWidth;
      table.classList.add("impact");
      setTimeout(() => table.classList.remove("impact"), 240);
    }
  };
}

let noticeGame = null;
let noticeKey = "";
function renderMessage() {
  const message = $("message");
  if (noticeGame !== game) { noticeGame = game; noticeKey = ""; }
  let text = "";
  let result = "";
  if (game.phase === "finished") {
    const me = game.death ? -game.death.levels[mySide()] : scoreFor(mySide()); const opp = game.death ? -game.death.levels[opponentSide()] : scoreFor(opponentSide());
    text = me === opp ? "MATCH DRAW" : me > opp ? "VICTORY" : "DEFEAT";
    result = me === opp ? "draw" : me > opp ? "win" : "lose";
  } else if (game.reveal) {
    const winner = game.reveal.winner;
    text = winner === "draw" ? "DRAW" : winner === mySide() ? "YOU WIN" : "YOU LOSE";
    result = winner === "draw" ? "draw" : winner === mySide() ? "win" : "lose";
  }
  if (!text) { message.textContent = ""; message.className = "message"; return; }
  const key = `${game.round}:${game.phase}:${result}`;
  if (noticeKey === key) return;
  noticeKey = key;
  message.className = "message";
  message.textContent = text;
  void message.offsetWidth;
  if (game.phase === "finished") {
    const score = document.createElement("small");
    score.textContent = `MATCH COMPLETE · ${scoreFor(mySide())} — ${scoreFor(opponentSide())}`;
    if(!game.death) message.append(score);
  }
  message.className = `message result-notice ${result}${game.phase === "finished" ? " match-notice" : ""}`;
}

function renderHistory() {
  const mine = mySide();
  document.querySelector(".history-popover").style.setProperty("--round-count", Math.max(1, game.history.length));
  $("historyCount").textContent = game.history.length;
  $("history").innerHTML = game.history.map((item, index) => {
    const own = mine === "host" ? item.hostType : item.guestType;
    const opp = mine === "host" ? item.guestType : item.hostType;
    const result = item.winner === "draw" ? "draw" : item.winner === mine ? "win" : "lose";
    const label = result === "win" ? "WIN" : result === "lose" ? "LOSS" : "DRAW";
    return `<article class="history-item ${result}" aria-label="Round ${index + 1}: You ${LABELS[own]}, opponent ${LABELS[opp]}, ${label}">
      <span class="history-round">R${index + 1}</span>
      <img src="${CARD_IMAGES[opp]}" alt="Opponent: ${LABELS[opp]}" draggable="false">
      <span class="history-result">${label}</span>
      <img src="${CARD_IMAGES[own]}" alt="You: ${LABELS[own]}" draggable="false">
    </article>`;
  }).join("") || '<p class="history-empty">No rounds played yet.</p>';
}

function copyInvite() {
  const value = $("shareLink").value;
  navigator.clipboard?.writeText(value).then(() => { $("copyButton").textContent = "COPIED"; setTimeout(() => $("copyButton").textContent = "COPY LINK", 1200); }).catch(() => { $("shareLink").select(); document.execCommand("copy"); });
}

function cleanupNetwork() {
  guestSecretView = false;
  if(typeof stopDeathEffects==="function") stopDeathEffects();
  clearTimeout(advanceTimer);
  clearTimeout(computerTimer);
  clearTimeout(networkTimer);
  connection?.close();
  connection = null;
}

$("computerButton").addEventListener("click", () => chooseMatchType("computer"));
$("friendButton").addEventListener("click", openJoinRoom);
document.querySelectorAll("[data-card-count]").forEach((button) => button.addEventListener("click", () => chooseCardCount(Number(button.dataset.cardCount))));
document.querySelectorAll("[data-style]").forEach(button=>button.onclick=()=>chooseStyle(button.dataset.style));
$("styleBack").onclick = () => { hide("styleScreen"); selectedMatchType === "online" ? openJoinRoom() : showHome(); };
$("formatBackButton").onclick = () => chooseMatchType(selectedMatchType);
$("buildBack").onclick = () => { hide("builder"); guestBuilding ? openJoinRoom() : chooseStyle(dealStyle); };
$("createRoomButton").addEventListener("click", () => chooseMatchType("online"));
$("retryHostButton").addEventListener("click", openCreateRoom);
$("joinButton").addEventListener("click", joinRoom);
$("copyButton").addEventListener("click", copyInvite);
$("roomBackButton").addEventListener("click", showHome);
$("leaveButton").addEventListener("click", showHome);
const historyMenu = $("historyMenu");
let historyPinned = false;
function closeRoundHistory() { historyPinned = false; historyMenu.open = false; historyMenu.classList.add("dismissed"); }
historyMenu.querySelector("summary").addEventListener("click", (event) => {
  event.preventDefault(); historyPinned = !historyPinned;
  historyMenu.open = historyPinned;
  historyMenu.classList.toggle("dismissed", !historyPinned);
});
historyMenu.addEventListener("mouseenter", () => {
  if (matchMedia("(hover: hover)").matches) { historyMenu.classList.remove("dismissed"); historyMenu.open = true; }
});
historyMenu.addEventListener("mouseleave", () => { historyMenu.classList.remove("dismissed"); if (!historyPinned) historyMenu.open = false; });
$("closeHistory").addEventListener("click", closeRoundHistory);
document.addEventListener("pointerdown", (event) => { if (!historyMenu.contains(event.target)) closeRoundHistory(); });
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeRoundHistory(); });

// Project the slot centers with the same perspective used by the mat artwork.
function fitTableSlots() {
  const table = document.querySelector(".game-table");
  const height = table.clientHeight;
  const width = table.clientWidth;
  if (!height || !width) return;
  const angle = 9 * Math.PI / 180;
  [[".opponent-position", 232 / 941], [".you-position", 691.5 / 941]].forEach(([selector, fraction]) => {
    const y = (fraction - 1) * height;
    const scale = 1100 / (1100 - y * Math.sin(angle));
    const slot = table.querySelector(selector);
    slot.style.top = `${height + y * Math.cos(angle) * scale}px`;
    slot.style.left = "50%";
    slot.style.width = `${width * (168 / 1670) * scale}px`;
    slot.style.height = `${height * (230 / 941) * scale}px`;
  });
}
new ResizeObserver(fitTableSlots).observe(document.querySelector(".game-table"));
setInterval(updateTimer, 100);
