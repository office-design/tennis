// --- Simple browser app (no frameworks) ---
const PLAYERS = ["AI","AT","BR","FW","HA","HU","LA","LE","LI","MA","ME","ML","MP","MU","PE","RA","RE","SP","TM","WE"];
const STORAGE_KEY = "spielplan_app_results_v1_plain";

// State
let schedule = []; // array of rows
let results = {};  // { matchId: { sets: [{a,b},...], notes? } }
let selectedPlayer = "";
let pointsPerWin = 2;
let pointsPerLoss = 0;

// DOM
const csvInput = document.getElementById("csvInput");
const exportBtn = document.getElementById("exportBtn");
const playerSelect = document.getElementById("playerSelect");
const matchesArea = document.getElementById("matchesArea");
const leaderBox = document.getElementById("leaderBox");
const tableBody = document.querySelector("#tableStats tbody");
const pointsWinInput = document.getElementById("pointsWin");
const pointsLossInput = document.getElementById("pointsLoss");

// Load/save results
try {
  const raw = localStorage.getItem(STORAGE_KEY);
  results = raw ? JSON.parse(raw) : {};
} catch { results = {}; }

function saveResults() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(results));
}

// Utils
function parseTeam(s) { return s.split("&").map(x => x.trim()); }
function makeMatchId(r) { return `${r.Datum}|${r.Spiel}|${r["Team 1"]}vs${r["Team 2"]}`; }

function isValidSet(a, b) {
  if (a === b) return false;
  const hi = Math.max(a, b), lo = Math.min(a, b);
  if (hi === 6 && lo <= 4) return true;
  if (hi === 7 && (lo === 5 || lo === 6)) return true;
  if (hi >= 8 && hi - lo === 2) return true;
  return false;
}
function setWinner(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  if (a === b) return 0;
  return a > b ? 1 : 2;
}
function computeMatchWinner(res) {
  if (!res) return 0;
  let w1 = 0, w2 = 0;
  for (const s of res.sets || []) {
    if (s.a === "" || s.b === "") continue;
    const a = Number(s.a), b = Number(s.b);
    if (!isValidSet(a,b)) continue;
    const w = setWinner(a,b);
    if (w === 1) w1++; else if (w === 2) w2++;
  }
  if (w1 === 0 && w2 === 0) return 0;
  if (w1 > w2) return 1;
  if (w2 > w1) return 2;
  return 0;
}

function formatOpponents(t1, t2, player) {
  const inT1 = t1.includes(player), inT2 = t2.includes(player);
  if (!inT1 && !inT2) return { teammate:"–", opponents:"–" };
  const same = inT1 ? t1 : t2;
  const other = inT1 ? t2 : t1;
  const teammate = same.find(p => p !== player) || "–";
  return { teammate, opponents: other.join(" & ") };
}

// CSV parser (simple): assumes comma-separated without embedded commas
function parseCSV(text) {
  const lines = text.replace(/\r/g, "").split("\n").filter(Boolean);
  const header = lines[0].split(",").map(s => s.trim());
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map(s => s.trim());
    if (cols.length !== header.length) continue;
    const row = {};
    header.forEach((h, idx) => row[h] = cols[idx]);
    out.push(row);
  }
  return out;
}

// Renderers
function renderPlayers() {
  const set = new Set();
  schedule.forEach(r => { parseTeam(r["Team 1"]).forEach(p => set.add(p)); parseTeam(r["Team 2"]).forEach(p => set.add(p)); });
  const arr = Array.from(set.size ? set : new Set(PLAYERS)).sort();
  playerSelect.innerHTML = '<option value="">– Spieler –</option>' + arr.map(p => `<option value="${p}">${p}</option>`).join("");
  if (arr.includes(selectedPlayer)) playerSelect.value = selectedPlayer;
}

function renderMatches() {
  matchesArea.innerHTML = "";
  if (!selectedPlayer) {
    matchesArea.innerHTML = '<div class="card"><div>Bitte oben einen Spieler wählen.</div></div>';
    return;
  }
  const entries = schedule.map(r => {
    const t1 = parseTeam(r["Team 1"]), t2 = parseTeam(r["Team 2"]);
    if (![...t1, ...t2].includes(selectedPlayer)) return null;
    const { teammate, opponents } = formatOpponents(t1, t2, selectedPlayer);
    return { r, teammate, opponents, id: makeMatchId(r), isTeam1: t1.includes(selectedPlayer) };
  }).filter(Boolean);

  if (!entries.length) {
    matchesArea.innerHTML = '<div class="card"><div>Keine Spiele gefunden. CSV schon importiert?</div></div>';
    return;
  }

  for (const { r, teammate, opponents, id, isTeam1 } of entries) {
    const res = results[id] || { sets: [{ a: "", b: "" }] };
    const winner = computeMatchWinner(res);
    const badge = winner === 0 ? '<span class="badge pending">Ausstehend</span>' :
      ((winner === 1 && isTeam1) || (winner === 2 && !isTeam1)) ? '<span class="badge win">Gewonnen</span>' : '<span class="badge lose">Verloren</span>';

    const card = document.createElement("div");
    card.className = "match-card";
    card.innerHTML = `
      <div class="match-head">
        <div>
          <div class="muted">${r.Wochentag}, ${r.Datum} · ${r.Uhrzeit}</div>
          <div><strong>${r.Spiel}</strong> · Team-Mate: <span>${teammate}</span> · Gegner: <span>${opponents}</span></div>
          <div class="muted small">${r["Team 1"]} vs ${r["Team 2"]}</div>
        </div>
        <div>${badge}</div>
      </div>
      <div class="sets"></div>
      <button class="btn secondary add-set">Satz hinzufügen</button>
    `;
    const setsEl = card.querySelector(".sets");
    const addBtn = card.querySelector(".add-set");
    function renderSets() {
      setsEl.innerHTML = "";
      (res.sets || []).forEach((s, idx) => {
        const a = s.a === "" ? "" : String(s.a);
        const b = s.b === "" ? "" : String(s.b);
        const na = Number(a), nb = Number(b);
        const valid = a !== "" && b !== "" && isValidSet(na, nb);
        const row = document.createElement("div");
        row.className = "set-row";
        row.innerHTML = `
          <label style="width:52px;text-align:right;">Satz ${idx+1}</label>
          <input type="number" min="0" value="${a}">
          <span>–</span>
          <input type="number" min="0" value="${b}">
          <span class="${a===""||b===""?"muted":(valid?"":"badge lose")}">${a===""||b===""?"":(valid?"ok":"ungültig")}</span>
          <button class="btn" title="entfernen">×</button>
        `;
        const [inA, , inB, , status, delBtn] = row.querySelectorAll("input, span, button");
        inA.addEventListener("input", e => { s.a = e.target.value === "" ? "" : Number(e.target.value); saveResults(); renderSets(); renderTable(); });
        inB.addEventListener("input", e => { s.b = e.target.value === "" ? "" : Number(e.target.value); saveResults(); renderSets(); renderTable(); });
        delBtn.addEventListener("click", () => { res.sets.splice(idx,1); if(!res.sets.length) res.sets.push({a:"",b:""}); results[id]=res; saveResults(); renderSets(); renderTable(); });
        setsEl.appendChild(row);
      });
    }
    addBtn.addEventListener("click", () => { res.sets.push({ a: "", b: "" }); results[id]=res; saveResults(); renderSets(); });
    results[id] = res; // ensure persistence
    renderSets();
    matchesArea.appendChild(card);
  }
}

function renderTable() {
  const stats = new Map(); // player -> {mp,w,l,setsWon,setsLost,gamesWon,gamesLost,pts}
  const ensure = p => { if (!stats.has(p)) stats.set(p, { player:p, mp:0, w:0, l:0, setsWon:0, setsLost:0, gamesWon:0, gamesLost:0, pts:0 }); return stats.get(p); };

  for (const r of schedule) {
    const id = makeMatchId(r);
    const res = results[id];
    const t1 = parseTeam(r["Team 1"]), t2 = parseTeam(r["Team 2"]);
    const sets = (res?.sets || []).filter(s => s.a !== "" && s.b !== "").map(s => ({a:Number(s.a), b:Number(s.b)})).filter(s => isValidSet(s.a, s.b));
    const setsWon1 = sets.filter(s => setWinner(s.a,s.b) === 1).length;
    const setsWon2 = sets.filter(s => setWinner(s.a,s.b) === 2).length;
    const games1 = sets.reduce((acc,s) => acc+s.a, 0);
    const games2 = sets.reduce((acc,s) => acc+s.b, 0);
    const winner = computeMatchWinner(res);

    for (const p of t1) {
      const st = ensure(p);
      st.setsWon += setsWon1; st.setsLost += setsWon2;
      st.gamesWon += games1; st.gamesLost += games2;
      if (winner) st.mp += 1;
      if (winner === 1) { st.w += 1; st.pts += pointsPerWin; }
      else if (winner === 2) { st.l += 1; st.pts += pointsPerLoss; }
    }
    for (const p of t2) {
      const st = ensure(p);
      st.setsWon += setsWon2; st.setsLost += setsWon1;
      st.gamesWon += games2; st.gamesLost += games1;
      if (winner) st.mp += 1;
      if (winner === 2) { st.w += 1; st.pts += pointsPerWin; }
      else if (winner === 1) { st.l += 1; st.pts += pointsPerLoss; }
    }
  }

  // ensure all PLAYERS exist
  PLAYERS.forEach(p => ensure(p));
  const arr = Array.from(stats.values());
  arr.sort((a,b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    const sdA = a.setsWon - a.setsLost, sdB = b.setsWon - b.setsLost;
    if (sdB !== sdA) return sdB - sdA;
    const gdA = a.gamesWon - a.gamesLost, gdB = b.gamesWon - b.gamesLost;
    if (gdB !== gdA) return gdB - gdA;
    if (b.w !== a.w) return b.w - a.w;
    return a.player.localeCompare(b.player);
  });

  // leader
  if (arr.length) {
    const L = arr[0];
    leaderBox.textContent = `Aktueller Leader: ${L.player} mit ${L.pts} Punkten (Sätze ${L.setsWon}:${L.setsLost}, Spiele ${L.gamesWon}:${L.gamesLost}).`;
  } else {
    leaderBox.textContent = "";
  }

  // table
  tableBody.innerHTML = arr.map((s,i) => `
    <tr>
      <td>${i+1}</td>
      <td style="text-align:left">${s.player}</td>
      <td>${s.mp}</td>
      <td>${s.w}</td>
      <td>${s.l}</td>
      <td>${s.setsWon}:${s.setsLost}</td>
      <td>${s.gamesWon}:${s.gamesLost}</td>
      <td><strong>${s.pts}</strong></td>
    </tr>
  `).join("");
}

// Events
csvInput.addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result);
    const rows = parseCSV(text);
    const required = ["Spieltag","Datum","Wochentag","Uhrzeit","Spiel","Team 1","Team 2"];
    if (!rows.length || !required.every(k => k in rows[0])) {
      alert("CSV-Format unerwartet – nimm die von mir erzeugte CSV.");
      return;
    }
    schedule = rows;
    renderPlayers();
    renderMatches();
    renderTable();
  };
  reader.readAsText(file, "utf-8");
});

playerSelect.addEventListener("change", (e) => {
  selectedPlayer = e.target.value;
  renderMatches();
});

exportBtn.addEventListener("click", () => {
  if (!schedule.length) { alert("Bitte zuerst eine CSV laden."); return; }
  const out = schedule.map(r => {
    const id = makeMatchId(r);
    const res = results[id];
    const sets = (res?.sets || []).filter(s => s.a !== "" && s.b !== "").map(s => `${s.a}-${s.b}`).join(", ");
    const w = computeMatchWinner(res);
    const sieger = w === 1 ? r["Team 1"] : (w === 2 ? r["Team 2"] : "");
    return { Datum: r.Datum, Uhrzeit: r.Uhrzeit, Spiel: r.Spiel, Team1: r["Team 1"], Team2: r["Team 2"], Sets: sets, Sieger: sieger };
  });
  const header = Object.keys(out[0] || { Datum:"",Uhrzeit:"",Spiel:"",Team1:"",Team2:"",Sets:"",Sieger:"" }).join(",");
  const body = out.map(o => [o.Datum,o.Uhrzeit,o.Spiel,o.Team1,o.Team2,o.Sets,o.Sieger].join(",")).join("\n");
  const csv = header + "\n" + body;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = "spielergebnisse.csv"; a.click(); URL.revokeObjectURL(url);
});

pointsWinInput.addEventListener("input", e => { pointsPerWin = Number(e.target.value || 0); renderTable(); });
pointsLossInput.addEventListener("input", e => { pointsPerLoss = Number(e.target.value || 0); renderTable(); });

// Initial render
renderPlayers();
renderMatches();
renderTable();
