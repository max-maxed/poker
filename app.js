import { PokerGame } from './engine.js';

const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SUIT_COLOR = { s: 'black', c: 'black', h: 'red', d: 'red' };
const BOT_NAMES = ['Mia', 'Leo', 'Ada', 'Sam', 'Nora'];
const BOT_FACES = ['🧑‍🦱', '🧔', '👩', '🧑‍🦰', '👱'];

let game = null;
let config = { bots: 3, stack: 1000 };
const el = (id) => document.getElementById(id);

// --- Karten -----------------------------------------------------------------
function cardEl(str, { small = false, faceDown = false } = {}) {
  const d = document.createElement('div');
  d.className = 'card' + (small ? ' small' : '') + (faceDown ? ' back' : '');
  if (faceDown) return d;
  const value = str[0] === 'T' ? '10' : str[0];
  const suit = str[1];
  d.classList.add(SUIT_COLOR[suit]);
  const rank = document.createElement('span'); rank.className = 'rank'; rank.textContent = value;
  const s = document.createElement('span'); s.className = 'suit'; s.textContent = SUIT_SYMBOL[suit];
  d.append(rank, s);
  return d;
}

// --- Aufbau -----------------------------------------------------------------
function buildPlayers() {
  const opp = el('opponents'); opp.innerHTML = '';
  for (let i = 1; i < game.n; i++) {
    const p = game.players[i];
    const div = document.createElement('div');
    div.className = 'opp'; div.id = 'seat-' + i;
    div.innerHTML = `
      <div class="bet" id="bet-${i}"></div>
      <div class="avatar">${BOT_FACES[(i - 1) % BOT_FACES.length]}<span class="dealer" id="dealer-${i}" hidden>D</span></div>
      <div class="oname">${p.name}</div>
      <div class="ochips" id="chips-${i}">${p.chips}</div>
      <div class="oact" id="act-${i}"></div>
      <div class="mini-cards" id="cards-${i}"></div>`;
    opp.appendChild(div);
  }

  const you = el('you');
  you.id = 'seat-0';
  you.className = 'you';
  you.innerHTML = `
    <div class="bet" id="bet-0"></div>
    <div class="your-cards" id="cards-0"></div>
    <div class="you-info">
      <div class="avatar">🙂<span class="dealer" id="dealer-0" hidden>D</span></div>
      <div class="you-meta">
        <span class="yname">${game.players[0].name}</span>
        <span class="ychips" id="chips-0">${game.players[0].chips}</span>
      </div>
      <span class="yact" id="act-0"></span>
    </div>`;
}

// --- Zeichnen ---------------------------------------------------------------
function render() {
  el('blinds').textContent = `Blinds ${game.smallBlind} / ${game.bigBlind}`;
  el('pot').textContent = game.pot + roundBets();

  const comm = el('community'); comm.innerHTML = '';
  for (let k = 0; k < 5; k++) {
    if (game.community[k]) comm.appendChild(cardEl(game.community[k]));
    else comm.appendChild(cardEl(null, { faceDown: true }));
  }

  const showdown = game.street === 'showdown';
  const winners = new Set((game.winnersInfo || []).map((w) => w.player));

  game.players.forEach((p, i) => {
    const seat = el('seat-' + i);
    seat.classList.toggle('folded', p.folded);
    seat.classList.toggle('active', i === game.toAct && !showdown && game.contenders().length > 1);
    seat.classList.toggle('winner', winners.has(p));
    el('chips-' + i).textContent = p.chips;
    el('dealer-' + i).hidden = i !== game.button;
    el('bet-' + i).textContent = p.betThisRound > 0 ? p.betThisRound : '';
    el('act-' + i).textContent = p.lastAction || '';

    const cards = el('cards-' + i); cards.innerHTML = '';
    if (!p.inHand) return;
    const reveal = p.isHuman || (showdown && !p.folded && winners.size > 0);
    p.hole.forEach((c) => cards.appendChild(cardEl(c, { small: !p.isHuman, faceDown: !reveal })));
  });

  renderActions();
}

function roundBets() { return game.players.reduce((s, p) => s + p.betThisRound, 0); }

function renderActions() {
  const buttons = el('action-buttons');
  buttons.hidden = false;
  const info = el('action-info');
  el('raise-row').hidden = true;
  buttons.innerHTML = '';

  if (game.street === 'idle') {
    info.textContent = '';
    buttons.appendChild(mkBtn('Start', 'start', () => game.startHand()));
    return;
  }

  if (game.street === 'showdown') {
    const human = game.players[0];
    const alive = game.players.filter((p) => p.chips > 0).length;
    if (human.chips <= 0) info.textContent = 'Keine Chips mehr – neues Spiel über ☰.';
    else if (alive < 2) info.textContent = '🏆 Du hast alle Chips gewonnen! Neues Spiel über ☰.';
    else info.textContent = bannerText();
    buttons.appendChild(mkBtn('Neue Hand', 'primary', () => game.startHand()));
    return;
  }

  if (!game.awaitingHuman) {
    const nm = game.players[game.toAct];
    info.textContent = nm ? `${nm.name} ist am Zug …` : '';
    return;
  }

  const la = game.legalActions();
  info.textContent = 'Du bist am Zug';
  buttons.appendChild(mkBtn('Fold', 'danger', () => game.act('fold')));
  if (la.canCheck) buttons.appendChild(mkBtn('Check', '', () => game.act('check')));
  else buttons.appendChild(mkBtn(`Call ${la.callAmount}`, '', () => game.act('call')));
  const raiseBtn = mkBtn(la.canCheck ? 'Bet' : 'Raise', 'primary', () => openRaise(la));
  raiseBtn.disabled = !la.canRaise;
  buttons.appendChild(raiseBtn);
}

function mkBtn(label, cls, onClick) {
  const b = document.createElement('button');
  b.className = 'btn' + (cls ? ' ' + cls : '');
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

function bannerText() {
  const w = game.winnersInfo;
  if (!w || w.length === 0) return '';
  if (w.length === 1) {
    return `${w[0].player.name} gewinnt ${w[0].amount}${w[0].descr ? ' – ' + w[0].descr : ''}`;
  }
  // Mehrere Gewinner = geteilter Pot
  const total = w.reduce((s, x) => s + x.amount, 0);
  const names = w.map((x) => x.player.name).join(' & ');
  const each = w.map((x) => x.amount);
  const equal = each.every((a) => a === each[0]);
  const split = equal ? `je ${each[0]}` : w.map((x) => `${x.player.name}: ${x.amount}`).join(', ');
  return `Geteilter Pot – ${names} teilen sich ${total} (${split})${w[0].descr ? ' · ' + w[0].descr : ''}`;
}

// --- Erhöhen ----------------------------------------------------------------
function openRaise(la) {
  const row = el('raise-row');
  const slider = el('raise-slider');
  row.hidden = false;
  el('action-buttons').hidden = true;
  slider.min = la.minRaiseTo;
  slider.max = la.maxRaiseTo;
  slider.step = Math.max(1, game.smallBlind);
  slider.value = la.minRaiseTo;
  el('raise-amount').textContent = la.minRaiseTo;
  slider.oninput = () => { el('raise-amount').textContent = slider.value; };

  const pot = game.pot + roundBets();
  row.querySelectorAll('.chip-btn').forEach((b) => {
    b.onclick = () => {
      let v = b.dataset.frac === 'max' ? la.maxRaiseTo : Math.round(game.currentBet + pot * Number(b.dataset.frac));
      v = Math.max(la.minRaiseTo, Math.min(la.maxRaiseTo, v));
      slider.value = v; el('raise-amount').textContent = v;
    };
  });
  el('raise-cancel').onclick = () => { row.hidden = true; el('action-buttons').hidden = false; };
  el('raise-ok').onclick = () => { row.hidden = true; game.act('raise', Number(slider.value)); };
}

// --- Setup ------------------------------------------------------------------
function newGame() {
  const names = ['Du', ...BOT_NAMES.slice(0, config.bots)];
  game = new PokerGame({
    names,
    startingStack: config.stack,
    smallBlind: 10,
    bigBlind: 20,
    onUpdate: render,
    onMessage: (m) => { el('banner').textContent = m; },
    onHandEnd: () => { el('banner').textContent = bannerText() || el('banner').textContent; render(); },
  });
  window.__poker = game;
  buildPlayers();
  render();
}

function wireSettings() {
  el('settings-btn').onclick = () => { el('settings-modal').hidden = false; };
  el('settings-close').onclick = () => { el('settings-modal').hidden = true; };
  el('settings-start').onclick = () => { el('settings-modal').hidden = true; newGame(); };
  wireSeg('bots-seg', 'bots', (v) => { config.bots = Number(v); });
  wireSeg('stack-seg', 'stack', (v) => { config.stack = Number(v); });
}
function wireSeg(id, key, onPick) {
  const group = el(id);
  group.querySelectorAll('.seg').forEach((btn) => {
    btn.onclick = () => {
      group.querySelectorAll('.seg').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      onPick(btn.dataset[key]);
    };
  });
}

wireSettings();
newGame();
