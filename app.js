// ==========================================================
// Hearth — app logic
// Uses the Firebase compat SDK loaded in index.html + the
// config from firebase-config.js
// ==========================================================

const auth = firebase.auth();
const db = firebase.firestore();

let currentUser = null;      // { uid, username, bio, email }
let activeChatUid = null;    // uid of the friend currently open in chat
let activeChatUnsub = null;  // unsubscribe fn for the current chat listener
let friendsCache = {};       // uid -> { uid, username }

// ---------- small helpers ----------

function initials(name) {
  return (name || "?").trim().slice(0, 2).toUpperCase();
}

function colorFor(str) {
  const palette = ["#ff6b4a", "#6c4ba6", "#2fbf8f", "#e0a72e", "#3f8ee0"];
  let hash = 0;
  for (const ch of (str || "")) hash = (hash * 31 + ch.charCodeAt(0)) % 997;
  return palette[hash % palette.length];
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { el.hidden = true; }, 3200);
}

function convIdFor(a, b) { return [a, b].sort().join("_"); }

// ---------- auth screen wiring ----------

document.querySelectorAll(".auth-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".auth-tab").forEach(t => t.classList.remove("is-active"));
    document.querySelectorAll(".auth-form").forEach(f => f.classList.remove("is-active"));
    tab.classList.add("is-active");
    document.getElementById(tab.dataset.form + "Form").classList.add("is-active");
  });
});

document.getElementById("signinForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("signinEmail").value.trim();
  const password = document.getElementById("signinPassword").value;
  const errEl = document.getElementById("signinError");
  errEl.textContent = "";
  try {
    await auth.signInWithEmailAndPassword(email, password);
  } catch (err) {
    errEl.textContent = friendlyAuthError(err);
  }
});

document.getElementById("signupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const username = document.getElementById("signupUsername").value.trim();
  const email = document.getElementById("signupEmail").value.trim();
  const password = document.getElementById("signupPassword").value;
  const errEl = document.getElementById("signupError");
  errEl.textContent = "";

  try {
    const existing = await db.collection("users")
      .where("usernameLower", "==", username.toLowerCase())
      .limit(1).get();
    if (!existing.empty) {
      errEl.textContent = "That username is taken — try another.";
      return;
    }

    const cred = await auth.createUserWithEmailAndPassword(email, password);
    await db.collection("users").doc(cred.user.uid).set({
      username,
      usernameLower: username.toLowerCase(),
      bio: "",
      email,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  } catch (err) {
    errEl.textContent = friendlyAuthError(err);
  }
});

function friendlyAuthError(err) {
  const map = {
    "auth/email-already-in-use": "That email already has an account — try signing in.",
    "auth/invalid-email": "That email doesn't look right.",
    "auth/weak-password": "Password should be at least 6 characters.",
    "auth/user-not-found": "No account with that email.",
    "auth/wrong-password": "Wrong password — try again.",
    "auth/invalid-credential": "Email or password is incorrect."
  };
  return map[err.code] || err.message;
}

document.getElementById("signOutBtn").addEventListener("click", () => auth.signOut());

// ---------- auth state ----------

auth.onAuthStateChanged(async (user) => {
  if (!user) {
    currentUser = null;
    document.getElementById("authScreen").hidden = false;
    document.getElementById("appShell").hidden = true;
    return;
  }
  const doc = await db.collection("users").doc(user.uid).get();
  const data = doc.data() || {};
  currentUser = { uid: user.uid, email: user.email, username: data.username || "", bio: data.bio || "" };

  document.getElementById("authScreen").hidden = true;
  document.getElementById("appShell").hidden = false;

  renderNavAvatar();
  renderProfileTab();
  listenForRequests();
  listenForFriends();
  listenForMyGames();
  listenForPublicGames();
});

function renderNavAvatar() {
  const el = document.getElementById("navAvatar");
  el.textContent = initials(currentUser.username);
  el.style.background = colorFor(currentUser.username);
}

// ---------- tab switching ----------

document.querySelectorAll(".app-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".app-tab").forEach(t => t.classList.remove("is-active"));
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("is-active"));
    tab.classList.add("is-active");
    document.getElementById("tab-" + tab.dataset.tab).classList.add("is-active");
  });
});

// ---------- profile tab ----------

function renderProfileTab() {
  document.getElementById("profileUsername").textContent = currentUser.username;
  document.getElementById("profileEmail").textContent = currentUser.email;
  document.getElementById("profileBio").value = currentUser.bio || "";
  const av = document.getElementById("profileAvatar");
  av.textContent = initials(currentUser.username);
  av.style.background = colorFor(currentUser.username);
}

document.getElementById("saveProfileBtn").addEventListener("click", async () => {
  const bio = document.getElementById("profileBio").value.trim();
  await db.collection("users").doc(currentUser.uid).update({ bio });
  currentUser.bio = bio;
  const note = document.getElementById("profileSaved");
  note.hidden = false;
  setTimeout(() => { note.hidden = true; }, 2000);
});

// ---------- search + friend requests ----------

document.getElementById("searchBtn").addEventListener("click", runSearch);
document.getElementById("searchInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") runSearch();
});

async function runSearch() {
  const raw = document.getElementById("searchInput").value.trim().toLowerCase();
  const list = document.getElementById("searchResults");
  list.innerHTML = "";
  if (!raw) return;

  const snap = await db.collection("users")
    .where("usernameLower", ">=", raw)
    .where("usernameLower", "<=", raw + "\uf8ff")
    .limit(10).get();

  if (snap.empty) {
    list.innerHTML = `<li class="empty-note">No one found with that username</li>`;
    return;
  }

  snap.forEach(doc => {
    if (doc.id === currentUser.uid) return;
    const u = doc.data();
    const row = document.createElement("li");
    row.className = "user-row";
    row.innerHTML = `
      <span class="avatar-badge" style="background:${colorFor(u.username)}">${initials(u.username)}</span>
      <span class="u-name">${escapeHtml(u.username)}</span>
      <button class="btn btn-primary btn-sm">Add</button>
    `;
    row.querySelector("button").addEventListener("click", () => sendFriendRequest(doc.id, u.username));
    list.appendChild(row);
  });
}

async function sendFriendRequest(toUid, toUsername) {
  if (friendsCache[toUid]) { showToast("Already friends with " + toUsername); return; }
  await db.collection("friendRequests").add({
    from: currentUser.uid,
    to: toUid,
    fromUsername: currentUser.username,
    status: "pending",
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  showToast("Friend request sent to " + toUsername);
}

function listenForRequests() {
  db.collection("friendRequests")
    .where("to", "==", currentUser.uid)
    .where("status", "==", "pending")
    .onSnapshot(snap => {
      const list = document.getElementById("requestList");
      if (snap.empty) {
        list.innerHTML = `<li class="empty-note">No pending requests</li>`;
        return;
      }
      list.innerHTML = "";
      snap.forEach(doc => {
        const r = doc.data();
        const row = document.createElement("li");
        row.className = "user-row";
        row.innerHTML = `
          <span class="avatar-badge" style="background:${colorFor(r.fromUsername)}">${initials(r.fromUsername)}</span>
          <span class="u-name">${escapeHtml(r.fromUsername)}</span>
          <button class="btn btn-primary btn-sm" data-action="accept">Accept</button>
          <button class="btn btn-ghost btn-sm" data-action="decline">Decline</button>
        `;
        row.querySelector('[data-action="accept"]').addEventListener("click", () => acceptRequest(doc.id, r));
        row.querySelector('[data-action="decline"]').addEventListener("click", () => declineRequest(doc.id));
        list.appendChild(row);
      });
    });
}

async function acceptRequest(reqId, req) {
  const batch = db.batch();
  batch.update(db.collection("friendRequests").doc(reqId), { status: "accepted" });
  batch.set(db.collection("users").doc(currentUser.uid).collection("friends").doc(req.from),
    { uid: req.from, username: req.fromUsername });
  batch.set(db.collection("users").doc(req.from).collection("friends").doc(currentUser.uid),
    { uid: currentUser.uid, username: currentUser.username });
  await batch.commit();
  showToast("You're now friends with " + req.fromUsername);
}

async function declineRequest(reqId) {
  await db.collection("friendRequests").doc(reqId).update({ status: "declined" });
}

function listenForFriends() {
  db.collection("users").doc(currentUser.uid).collection("friends")
    .onSnapshot(snap => {
      friendsCache = {};
      snap.forEach(doc => { friendsCache[doc.id] = doc.data(); });
      renderFriendList();
      renderChatFriendList();
    });
}

function renderFriendList() {
  const list = document.getElementById("friendList");
  const uids = Object.keys(friendsCache);
  if (uids.length === 0) {
    list.innerHTML = `<li class="empty-note">No friends yet — search above to find people</li>`;
    return;
  }
  list.innerHTML = "";
  uids.forEach(uid => {
    const f = friendsCache[uid];
    const row = document.createElement("li");
    row.className = "user-row";
    row.innerHTML = `
      <span class="avatar-badge" style="background:${colorFor(f.username)}">${initials(f.username)}</span>
      <span class="u-name">${escapeHtml(f.username)}</span>
      <button class="btn btn-ghost btn-sm">Message</button>
    `;
    row.querySelector("button").addEventListener("click", () => {
      document.querySelector('.app-tab[data-tab="chat"]').click();
      openChat(uid);
    });
    list.appendChild(row);
  });
}

// ---------- chat ----------

function renderChatFriendList() {
  const list = document.getElementById("chatFriendList");
  const uids = Object.keys(friendsCache);
  if (uids.length === 0) {
    list.innerHTML = `<li class="empty-note">Add friends first to start chatting</li>`;
    return;
  }
  list.innerHTML = "";
  uids.forEach(uid => {
    const f = friendsCache[uid];
    const row = document.createElement("li");
    row.className = "user-row is-selectable" + (uid === activeChatUid ? " is-active" : "");
    row.innerHTML = `
      <span class="avatar-badge" style="background:${colorFor(f.username)}">${initials(f.username)}</span>
      <span class="u-name">${escapeHtml(f.username)}</span>
    `;
    row.addEventListener("click", () => openChat(uid));
    list.appendChild(row);
  });
}

async function openChat(friendUid) {
  activeChatUid = friendUid;
  renderChatFriendList();

  document.getElementById("chatEmpty").hidden = true;
  const win = document.getElementById("chatWindow");
  win.hidden = false;
  document.getElementById("chatWithName").textContent = friendsCache[friendUid].username;

  const convId = convIdFor(currentUser.uid, friendUid);
  const chatRef = db.collection("chats").doc(convId);

  await chatRef.set({
    participants: [currentUser.uid, friendUid]
  }, { merge: true });

  if (activeChatUnsub) activeChatUnsub();
  const messagesEl = document.getElementById("chatMessages");
  messagesEl.innerHTML = "";

  activeChatUnsub = chatRef.collection("messages")
    .orderBy("createdAt", "asc")
    .onSnapshot(snap => {
      messagesEl.innerHTML = "";
      snap.forEach(doc => {
        const m = doc.data();
        const bubble = document.createElement("div");
        bubble.className = "bubble " + (m.senderId === currentUser.uid ? "mine" : "theirs");
        bubble.textContent = m.text;
        messagesEl.appendChild(bubble);
      });
      messagesEl.scrollTop = messagesEl.scrollHeight;
    });
}

document.getElementById("chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeChatUid) return;
  const input = document.getElementById("chatInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";

  const convId = convIdFor(currentUser.uid, activeChatUid);
  await db.collection("chats").doc(convId).collection("messages").add({
    senderId: currentUser.uid,
    text,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
});

document.getElementById("reportBtn").addEventListener("click", async () => {
  if (!activeChatUid) return;
  const ok = confirm("Report " + friendsCache[activeChatUid].username + " for this conversation? This flags it for manual review.");
  if (!ok) return;
  await db.collection("reports").add({
    reporterId: currentUser.uid,
    reportedId: activeChatUid,
    chatId: convIdFor(currentUser.uid, activeChatUid),
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  showToast("Reported. Thanks — this will be reviewed.");
});

// ---------- create / games ----------
//
// Safety note: user code is only ever rendered inside
// <iframe sandbox="allow-scripts allow-pointer-lock"> via .srcdoc.
// Without "allow-same-origin" in that sandbox list, the browser treats
// the iframe as a unique, opaque origin — it CANNOT read Hearth's
// cookies/localStorage, call your Firebase project with the player's
// session, or reach into the parent page's DOM. Don't add
// "allow-same-origin" to these iframes; doing so would let a game
// steal a player's account. It's still ordinary web content though,
// so it can call out to other websites — that's why published games
// need the same "report for review" safety net as chat.

const DEFAULT_GAME_CODE = `<!DOCTYPE html>
<html>
<head>
<style>
  html, body { margin:0; height:100%; background:#141221; overflow:hidden; }
  canvas { display:block; }
  #score { position:absolute; top:10px; left:10px; color:#fff; font-family:sans-serif; font-size:20px; }
</style>
</head>
<body>
<div id="score">Score: 0</div>
<canvas id="c"></canvas>
<script>
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  function resize(){ canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
  window.addEventListener('resize', resize);
  resize();

  let score = 0;
  let dot = { x: 100, y: 100, r: 20 };

  function moveDot() {
    dot.x = Math.random() * (canvas.width - 40) + 20;
    dot.y = Math.random() * (canvas.height - 40) + 20;
  }
  moveDot();

  canvas.addEventListener('click', (e) => {
    const dx = e.clientX - dot.x;
    const dy = e.clientY - dot.y;
    if (Math.sqrt(dx * dx + dy * dy) < dot.r) {
      score++;
      document.getElementById('score').textContent = 'Score: ' + score;
      moveDot();
    }
  });

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
    ctx.fillStyle = '#ff6b4a';
    ctx.fill();
    requestAnimationFrame(draw);
  }
  draw();
<\/script>
</body>
</html>`;

let myGamesCache = {};       // gameId -> data, for the current user's own games
let editingGameId = null;    // null while the editor holds an unsaved new game
let activePlayGame = null;   // { id, ownerId } of the game currently open in Play view
let previewDebounce = null;

document.querySelectorAll(".sub-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".sub-tab").forEach(t => t.classList.remove("is-active"));
    tab.classList.add("is-active");
    showSubPanel(tab.dataset.sub);
  });
});

function showSubPanel(name) {
  document.querySelectorAll("#tab-create .sub-panel").forEach(p => p.classList.remove("is-active"));
  document.getElementById("sub-" + name).classList.add("is-active");
}

function wrapGameCode(code) {
  // Lets a crashing game report an error without freezing the tab or
  // needing any access outside its own sandboxed iframe.
  return code + '\n<script>window.onerror=function(m){try{parent.postMessage({type:"hearthGameError",msg:String(m)},"*")}catch(e){}};<\/script>';
}

function listenForMyGames() {
  db.collection("games").where("ownerId", "==", currentUser.uid)
    .onSnapshot(snap => {
      myGamesCache = {};
      snap.forEach(doc => { myGamesCache[doc.id] = doc.data(); });
      renderMyGames();
    });
}

function renderMyGames() {
  const list = document.getElementById("myGamesList");
  const ids = Object.keys(myGamesCache);
  if (ids.length === 0) {
    list.innerHTML = `<li class="empty-note">No games yet — click "New game" to start one</li>`;
    return;
  }
  list.innerHTML = "";
  ids.forEach(id => {
    const g = myGamesCache[id];
    const card = document.createElement("li");
    card.className = "game-card";
    card.innerHTML = `
      <span class="g-title">${escapeHtml(g.title || "Untitled game")}</span>
      <span class="g-status ${g.public ? "public" : "private"}">${g.public ? "Published" : "Private"}</span>
      <div class="g-actions">
        <button class="btn btn-ghost btn-sm" data-action="edit">Edit</button>
      </div>
    `;
    card.querySelector('[data-action="edit"]').addEventListener("click", () => openEditorForGame(id, g));
    list.appendChild(card);
  });
}

function listenForPublicGames() {
  db.collection("games").where("public", "==", true)
    .orderBy("updatedAt", "desc")
    .limit(30)
    .onSnapshot(snap => {
      const list = document.getElementById("browseGamesList");
      if (snap.empty) {
        list.innerHTML = `<li class="empty-note">No public games yet</li>`;
        return;
      }
      list.innerHTML = "";
      snap.forEach(doc => {
        const g = doc.data();
        const card = document.createElement("li");
        card.className = "game-card";
        card.innerHTML = `
          <span class="g-title">${escapeHtml(g.title || "Untitled game")}</span>
          <span class="g-meta">by ${escapeHtml(g.ownerUsername || "someone")}</span>
          <div class="g-actions">
            <button class="btn btn-primary btn-sm" data-action="play">Play</button>
          </div>
        `;
        card.querySelector('[data-action="play"]').addEventListener("click", () => openPlayGame(doc.id, g));
        list.appendChild(card);
      });
    }, err => {
      // First run often needs a composite index — Firestore's error in
      // the browser console includes a link that creates it for you.
      console.error(err);
    });
}

document.getElementById("newGameBtn").addEventListener("click", () => {
  editingGameId = null;
  document.getElementById("gameTitleInput").value = "";
  document.getElementById("gamePublicToggle").checked = false;
  document.getElementById("gameCodeInput").value = DEFAULT_GAME_CODE;
  document.getElementById("deleteGameBtn").hidden = true;
  document.getElementById("editorStatus").textContent = "";
  updatePreview();
  showSubPanel("editor");
});

function openEditorForGame(id, g) {
  editingGameId = id;
  document.getElementById("gameTitleInput").value = g.title || "";
  document.getElementById("gamePublicToggle").checked = !!g.public;
  document.getElementById("gameCodeInput").value = g.code || "";
  document.getElementById("deleteGameBtn").hidden = false;
  document.getElementById("editorStatus").textContent = "";
  updatePreview();
  showSubPanel("editor");
}

document.getElementById("backToMyGamesBtn").addEventListener("click", () => {
  document.getElementById("editorPreview").srcdoc = "";
  document.querySelectorAll(".sub-tab").forEach(t => t.classList.remove("is-active"));
  document.querySelector('.sub-tab[data-sub="mygames"]').classList.add("is-active");
  showSubPanel("mygames");
});

document.getElementById("gameCodeInput").addEventListener("input", () => {
  clearTimeout(previewDebounce);
  previewDebounce = setTimeout(updatePreview, 400);
});

function updatePreview() {
  const code = document.getElementById("gameCodeInput").value;
  document.getElementById("editorPreview").srcdoc = wrapGameCode(code);
}

document.getElementById("saveGameBtn").addEventListener("click", async () => {
  const title = document.getElementById("gameTitleInput").value.trim() || "Untitled game";
  const code = document.getElementById("gameCodeInput").value;
  const isPublic = document.getElementById("gamePublicToggle").checked;
  const statusEl = document.getElementById("editorStatus");

  const payload = {
    ownerId: currentUser.uid,
    ownerUsername: currentUser.username,
    title,
    code,
    public: isPublic,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  try {
    if (editingGameId) {
      await db.collection("games").doc(editingGameId).update(payload);
    } else {
      payload.createdAt = firebase.firestore.FieldValue.serverTimestamp();
      const ref = await db.collection("games").add(payload);
      editingGameId = ref.id;
      document.getElementById("deleteGameBtn").hidden = false;
    }
    statusEl.textContent = "Saved.";
    setTimeout(() => { statusEl.textContent = ""; }, 2000);
  } catch (err) {
    statusEl.textContent = "Couldn't save: " + err.message;
  }
});

document.getElementById("deleteGameBtn").addEventListener("click", async () => {
  if (!editingGameId) return;
  const ok = confirm("Delete this game for good?");
  if (!ok) return;
  await db.collection("games").doc(editingGameId).delete();
  document.getElementById("backToMyGamesBtn").click();
});

function openPlayGame(id, g) {
  activePlayGame = { id, ownerId: g.ownerId };
  document.getElementById("playTitle").textContent = g.title || "Untitled game";
  document.getElementById("playAuthor").textContent = "by " + (g.ownerUsername || "someone");
  document.getElementById("playFrame").srcdoc = wrapGameCode(g.code || "");
  showSubPanel("play");
}

document.getElementById("backFromPlayBtn").addEventListener("click", () => {
  document.getElementById("playFrame").srcdoc = "";
  showSubPanel("browse");
});

document.getElementById("reportGameBtn").addEventListener("click", async () => {
  if (!activePlayGame) return;
  const ok = confirm("Report this game for review?");
  if (!ok) return;
  await db.collection("reports").add({
    reporterId: currentUser.uid,
    reportedId: activePlayGame.ownerId,
    gameId: activePlayGame.id,
    context: "game",
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  showToast("Reported. Thanks — this will be reviewed.");
});

window.addEventListener("message", (e) => {
  if (e.data && e.data.type === "hearthGameError") {
    console.warn("A published game hit a script error:", e.data.msg);
  }
});

// ---------- misc ----------

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}
