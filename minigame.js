import Solver from './vendor/pokersolver.js';

const Hand = Solver.Hand;
const SUITS = { s: '♠', h: '♥', d: '♦', c: '♣' };
const RED = new Set(['h', 'd']);
const HIGH = new Set(['J', 'Q', 'K', 'A']);
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

function makeDeck() {
  const d = [];
  for (const r of RANKS) for (const s of Object.keys(SUITS)) d.push(r + s);
  for (let i = d.length - 1; i > 0; i--) {
    const j = 0 | (Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

function score(cards) {
  const h = Hand.solve(cards);
  if (h.descr === 'Royal Flush')       return { key: 'royal',  label: 'Royal Flush',     pay: 800 };
  if (h.name === 'Straight Flush')     return { key: 'sf',     label: 'Straight Flush',  pay: 50  };
  if (h.name === 'Four of a Kind')     return { key: 'four',   label: 'Four of a Kind',  pay: 25  };
  if (h.name === 'Full House')         return { key: 'fh',     label: 'Full House',      pay: 9   };
  if (h.name === 'Flush')              return { key: 'flush',  label: 'Flush',           pay: 6   };
  if (h.name === 'Straight')           return { key: 'str',    label: 'Straight',        pay: 4   };
  if (h.name === 'Three of a Kind')    return { key: 'three',  label: 'Three of a Kind', pay: 3   };
  if (h.name === 'Two Pair')           return { key: 'two',    label: 'Two Pair',        pay: 2   };
  if (h.name === 'Pair' && HIGH.has(h.cards[0].value))
    return { key: 'jacks', label: 'Jacks or Better', pay: 1 };
  return { key: null, label: '', pay: 0 };
}

// ── State ─────────────────────────────────────────────────────────────────────
let credits = 100;
let bet = 1;
let deck = [];
let hand = Array(5).fill(null);
let held = Array(5).fill(false);
let phase = 'betting'; // betting | holding | result | over
let result = null;

const $ = id => document.getElementById(id);

// ── Render ────────────────────────────────────────────────────────────────────
function renderCard(c, isHeld) {
  if (!c) return `<div class="card back"></div>`;
  const r = c[0], s = c[1];
  const rank = r === 'T' ? '10' : r;
  const style = isHeld
    ? 'style="transform:translateY(-9px);box-shadow:0 0 0 2px var(--accent),0 10px 22px rgba(61,220,151,.35)"'
    : '';
  return `<div class="card ${RED.has(s) ? 'red' : 'black'}" ${style}>
    <span class="rank">${rank}</span>
    <span class="suit">${SUITS[s]}</span>
  </div>`;
}

function render() {
  // paytable highlights
  document.querySelectorAll('[data-key]').forEach(el => {
    el.classList.toggle('pt-win', result?.key === el.dataset.key);
  });

  // credits + bet
  $('credits').textContent = credits;
  $('bet-val').textContent = bet;
  $('bet-minus').disabled = bet <= 1 || phase !== 'betting';
  $('bet-plus').disabled  = bet >= 5 || phase !== 'betting';

  // result message
  const rEl = $('result');
  if (phase === 'over') {
    rEl.textContent = 'Game Over – keine Credits mehr';
    rEl.className = 'vp-result';
  } else if (result) {
    rEl.textContent = result.pay > 0 ? `${result.label}  +${bet * result.pay}` : 'Kein Gewinn';
    rEl.className = 'vp-result' + (result.pay > 0 ? ' win' : '');
  } else {
    rEl.textContent = '';
    rEl.className = 'vp-result';
  }

  // cards
  const area = $('cards');
  area.innerHTML = '';
  for (let i = 0; i < 5; i++) {
    const slot = document.createElement('div');
    slot.className = 'vp-slot';
    slot.innerHTML = renderCard(hand[i], held[i])
      + `<span class="hold-badge">${held[i] ? 'HOLD' : ''}</span>`;
    if (phase === 'holding') slot.onclick = () => { held[i] = !held[i]; render(); };
    area.appendChild(slot);
  }

  // deal button
  const btn = $('deal');
  const labels = {
    betting: 'Karten geben',
    holding: 'Karten ziehen',
    result:  'Nochmal',
    over:    'Neustart  (100 Credits)',
  };
  btn.textContent = labels[phase];
  btn.disabled = phase === 'betting' && credits < bet;
}

// ── Actions ───────────────────────────────────────────────────────────────────
function onDeal() {
  if (phase === 'betting') {
    credits -= bet;
    deck = makeDeck();
    hand = [deck.pop(), deck.pop(), deck.pop(), deck.pop(), deck.pop()];
    held.fill(false);
    result = null;
    phase = 'holding';
  } else if (phase === 'holding') {
    for (let i = 0; i < 5; i++) if (!held[i]) hand[i] = deck.pop();
    result = score(hand);
    if (result.pay > 0) credits += bet * result.pay;
    phase = credits > 0 ? 'result' : 'over';
  } else if (phase === 'result') {
    phase = 'betting';
    hand.fill(null);
    held.fill(false);
    result = null;
  } else if (phase === 'over') {
    credits = 100; bet = 1;
    phase = 'betting';
    hand.fill(null);
    held.fill(false);
    result = null;
  }
  render();
}

document.addEventListener('DOMContentLoaded', () => {
  $('bet-minus').onclick = () => { if (bet > 1) { bet--; render(); } };
  $('bet-plus').onclick  = () => { if (bet < 5) { bet++; render(); } };
  $('deal').onclick = onDeal;
  render();
});
