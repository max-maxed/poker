// Texas Hold'em No-Limit – Spiel-Engine (lokal, gegen Bots).
import Solver from './vendor/pokersolver.js';
import { decideBot, estimateStrength } from './bots.js';

const Hand = Solver.Hand;
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const SUITS = ['s', 'h', 'd', 'c'];

function freshDeck() {
  const deck = [];
  for (const r of RANKS) for (const s of SUITS) deck.push(r + s);
  return deck;
}
function shuffle(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export class PokerGame {
  constructor(opts = {}) {
    this.startingStack = opts.startingStack ?? 1000;
    this.smallBlind = opts.smallBlind ?? 10;
    this.bigBlind = opts.bigBlind ?? 20;
    this.onUpdate = opts.onUpdate ?? (() => {});
    this.onMessage = opts.onMessage ?? (() => {});
    this.onHandEnd = opts.onHandEnd ?? (() => {});

    const names = opts.names ?? ['Du', 'Mia', 'Leo', 'Ada'];
    this.players = names.map((name, i) => ({
      id: i,
      name,
      isHuman: i === 0,
      chips: this.startingStack,
      hole: [],
      folded: false,
      allIn: false,
      betThisRound: 0,
      totalCommitted: 0,
      hasActed: false,
      lastAction: '',
      inHand: false,
    }));

    this.button = Math.floor(Math.random() * this.players.length);
    this.handNumber = 0;
    this.awaitingHuman = false;

    // sichere Startwerte, damit render() schon vor der ersten Hand funktioniert
    this.community = [];
    this.pot = 0;
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.street = 'idle';
    this.toAct = -1;
    this.winnersInfo = null;
  }

  get n() { return this.players.length; }

  // -- Hilfen ---------------------------------------------------------------
  alivePlayers() { return this.players.filter((p) => p.chips > 0 || p.inHand); }
  contenders() { return this.players.filter((p) => p.inHand && !p.folded); }
  actableContenders() { return this.contenders().filter((p) => !p.allIn); }

  nextActive(from) {
    let i = from;
    for (let k = 0; k < this.n; k++) {
      i = (i + 1) % this.n;
      const p = this.players[i];
      if (p.inHand && !p.folded && !p.allIn) return i;
    }
    return -1;
  }

  // -- Hand starten ---------------------------------------------------------
  startHand() {
    const eligible = this.players.filter((p) => p.chips > 0);
    if (eligible.length < 2) { this.onMessage('Spiel vorbei – zu wenige Spieler mit Chips.'); return; }

    this.handNumber++;
    this.deck = shuffle(freshDeck());
    this.community = [];
    this.pot = 0;
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
    this.street = 'preflop';
    this.pots = [];
    this.winnersInfo = null;

    for (const p of this.players) {
      p.hole = [];
      p.folded = false;
      p.allIn = false;
      p.betThisRound = 0;
      p.totalCommitted = 0;
      p.hasActed = false;
      p.lastAction = '';
      p.inHand = p.chips > 0;
    }

    // Button auf einen Spieler mit Chips setzen
    do { this.button = (this.button + 1) % this.n; } while (!this.players[this.button].inHand);

    // Karten austeilen (2 pro Spieler)
    for (let round = 0; round < 2; round++) {
      for (const p of this.players) if (p.inHand) p.hole.push(this.deck.pop());
    }

    // Blinds setzen
    const inHandIdx = this.players.filter((p) => p.inHand).length;
    let sb, bb;
    if (inHandIdx === 2) { sb = this.button; bb = this.nextActive(this.button); }
    else { sb = this.nextActive(this.button); bb = this.nextActive(sb); }
    this.postBlind(sb, this.smallBlind, 'Small Blind');
    this.postBlind(bb, this.bigBlind, 'Big Blind');
    this.currentBet = this.bigBlind;
    this.minRaise = this.bigBlind;

    // Erster am Zug: links vom Big Blind
    this.toAct = this.nextActive(bb);
    this.onMessage(`Hand #${this.handNumber} – Karten ausgeteilt.`);
    this.onUpdate();
    this._advance(700);
  }

  postBlind(i, amount, label) {
    const p = this.players[i];
    const amt = Math.min(amount, p.chips);
    p.chips -= amt;
    p.betThisRound = amt;
    p.totalCommitted += amt;
    if (p.chips === 0) p.allIn = true;
    p.lastAction = label;
  }

  // -- Was darf der Mensch gerade tun? -------------------------------------
  legalActions() {
    const p = this.players[this.toAct];
    if (!p) return null;
    const toCall = this.currentBet - p.betThisRound;
    const canCheck = toCall === 0;
    const callAmount = Math.min(toCall, p.chips);
    const maxRaiseTo = p.betThisRound + p.chips; // All-in-Betrag (Gesamteinsatz dieser Runde)
    let minRaiseTo = this.currentBet + this.minRaise;
    if (minRaiseTo > maxRaiseTo) minRaiseTo = maxRaiseTo; // nur noch All-in möglich
    const canRaise = p.chips > toCall; // nur wenn mehr als nur Callen möglich
    return { canFold: true, canCheck, canCall: toCall > 0, callAmount, canRaise, minRaiseTo, maxRaiseTo };
  }

  // -- Aktion anwenden (Mensch ruft das über act() auf) --------------------
  act(action, amount) {
    if (!this.awaitingHuman) return;
    this.awaitingHuman = false;
    this._applyAction(this.toAct, action, amount);
    this.toAct = this.nextActive(this.toAct);
    this.onUpdate();
    this._advance(500);
  }

  _applyAction(i, action, amount) {
    const p = this.players[i];
    const toCall = this.currentBet - p.betThisRound;

    if (action === 'fold') {
      p.folded = true;
      p.lastAction = 'Fold';
    } else if (action === 'check') {
      p.lastAction = 'Check';
    } else if (action === 'call') {
      const amt = Math.min(toCall, p.chips);
      p.chips -= amt; p.betThisRound += amt; p.totalCommitted += amt;
      if (p.chips === 0) p.allIn = true;
      p.lastAction = amt > 0 ? `Call ${amt}` : 'Check';
    } else if (action === 'raise') {
      let raiseTo = Math.max(amount, this.currentBet); // Gesamteinsatz dieser Runde
      const maxTo = p.betThisRound + p.chips;
      if (raiseTo > maxTo) raiseTo = maxTo;
      const delta = raiseTo - p.betThisRound;
      const raiseSize = raiseTo - this.currentBet;
      p.chips -= delta; p.betThisRound += delta; p.totalCommitted += delta;
      if (p.chips === 0) p.allIn = true;
      p.lastAction = (this.currentBet === 0 ? 'Bet ' : 'Raise auf ') + raiseTo;
      // Setzen wird nur neu eröffnet, wenn die Erhöhung groß genug war
      if (raiseSize >= this.minRaise) {
        this.minRaise = raiseSize;
        for (const o of this.players) if (o !== p && o.inHand && !o.folded && !o.allIn) o.hasActed = false;
      }
      this.currentBet = Math.max(this.currentBet, raiseTo);
    }
    p.hasActed = true;
  }

  _streetComplete() {
    const c = this.contenders();
    if (c.length <= 1) return true;
    const actable = this.actableContenders();
    if (actable.length === 0) return true; // alle All-in
    return actable.every((p) => p.hasActed && p.betThisRound === this.currentBet);
  }

  // -- Spielablauf vorantreiben --------------------------------------------
  _advance(delay = 400) {
    // Nur noch ein Spieler übrig -> Hand sofort vorbei
    if (this.contenders().length <= 1) { setTimeout(() => this._finishHand(), delay); return; }

    if (this._streetComplete()) {
      setTimeout(() => this._nextStreet(), delay);
      return;
    }

    // Falls aktueller Spieler nicht (mehr) handeln kann, weiterrücken
    const cur = this.players[this.toAct];
    if (!cur || cur.folded || cur.allIn || !cur.inHand) {
      this.toAct = this.nextActive(this.toAct);
      this._advance(delay);
      return;
    }

    if (cur.isHuman) {
      this.awaitingHuman = true;
      this.onUpdate();
      return;
    }

    // Bot ist am Zug
    setTimeout(() => {
      const view = {
        currentBet: this.currentBet, minRaise: this.minRaise, bigBlind: this.bigBlind,
        pot: this.pot + this._roundBets(), community: this.community,
      };
      const { action, amount } = decideBot(cur, view);
      this._applyAction(this.toAct, action, amount);
      this.onUpdate();
      this.toAct = this.nextActive(this.toAct);
      this._advance(delay);
    }, delay);
  }

  _roundBets() { return this.players.reduce((s, p) => s + p.betThisRound, 0); }

  _collectBets() {
    // Einsätze der Runde in den Pot schieben
    this.pot += this._roundBets();
    for (const p of this.players) { p.betThisRound = 0; p.hasActed = false; }
    this.currentBet = 0;
    this.minRaise = this.bigBlind;
  }

  _nextStreet() {
    this._collectBets();

    const order = ['preflop', 'flop', 'turn', 'river'];
    const idx = order.indexOf(this.street);

    if (this.street === 'river') { this._finishHand(); return; }

    this.street = order[idx + 1];
    if (this.street === 'flop') this.community.push(this.deck.pop(), this.deck.pop(), this.deck.pop());
    else this.community.push(this.deck.pop());

    this.onMessage(this._streetLabel());

    // Falls alle (bis auf ggf. einen) All-in sind, einfach weiter aufdecken
    this.toAct = this.nextActive(this.button);
    this.onUpdate();
    this._advance(700);
  }

  _streetLabel() {
    return { flop: 'Flop', turn: 'Turn', river: 'River' }[this.street] || '';
  }

  // -- Showdown & Auszahlung ------------------------------------------------
  _finishHand() {
    this._collectBets();
    const contenders = this.contenders();

    if (contenders.length === 1) {
      const w = contenders[0];
      w.chips += this.pot;
      this.winnersInfo = [{ player: w, amount: this.pot, descr: 'alle anderen ausgestiegen', cards: null }];
      this.onMessage(`${w.name} gewinnt ${this.pot} (alle anderen gefoldet).`);
      this.pot = 0;
      this._endHandUpdate();
      return;
    }

    // Beste Hand jedes verbleibenden Spielers bestimmen
    const solved = new Map();
    for (const p of contenders) {
      const hand = Hand.solve(p.hole.concat(this.community));
      solved.set(p, hand);
    }

    // Side-Pots aus den Gesamteinsätzen bilden
    const pots = this._buildPots();
    const payouts = new Map(); // player -> Betrag
    const descrByPlayer = new Map();

    for (const pot of pots) {
      const eligible = pot.eligible.filter((p) => solved.has(p));
      if (eligible.length === 0) continue;
      const hands = eligible.map((p) => solved.get(p));
      const winningHands = Hand.winners(hands);
      const winners = eligible.filter((p) => winningHands.includes(solved.get(p)));
      const share = Math.floor(pot.amount / winners.length);
      let remainder = pot.amount - share * winners.length;
      // Auszahlung; Restchip(s) an erste Gewinner links vom Button
      const ordered = this._orderFromButton(winners);
      for (const w of ordered) {
        let amt = share;
        if (remainder > 0) { amt += 1; remainder--; }
        payouts.set(w, (payouts.get(w) || 0) + amt);
        descrByPlayer.set(w, solved.get(w).descr);
      }
    }

    this.winnersInfo = [];
    for (const [p, amt] of payouts) {
      p.chips += amt;
      this.winnersInfo.push({ player: p, amount: amt, descr: descrByPlayer.get(p), cards: solved.get(p).cards.map((c) => c.toString()) });
    }
    this.pot = 0;
    const names = this.winnersInfo.map((w) => `${w.player.name} (+${w.amount}, ${w.descr})`).join(', ');
    this.onMessage(`Showdown – ${names}`);
    this._endHandUpdate();
  }

  _orderFromButton(players) {
    const out = [];
    let i = this.button;
    for (let k = 0; k < this.n; k++) {
      i = (i + 1) % this.n;
      const p = this.players[i];
      if (players.includes(p)) out.push(p);
    }
    return out;
  }

  _buildPots() {
    let contribs = this.players
      .filter((p) => p.totalCommitted > 0)
      .map((p) => ({ p, amt: p.totalCommitted }));
    const pots = [];
    while (contribs.length > 0) {
      const min = Math.min(...contribs.map((c) => c.amt));
      let amount = 0;
      for (const c of contribs) { amount += min; c.amt -= min; }
      const eligible = contribs.filter((c) => !c.p.folded).map((c) => c.p);
      if (pots.length > 0 && sameEligible(pots[pots.length - 1].eligible, eligible)) {
        pots[pots.length - 1].amount += amount; // gleiche Berechtigte -> zusammenfassen
      } else {
        pots.push({ amount, eligible });
      }
      contribs = contribs.filter((c) => c.amt > 0);
    }
    return pots;
  }

  _endHandUpdate() {
    this.street = 'showdown';
    this.awaitingHuman = false;
    this.onUpdate();
    this.onHandEnd();
  }

  // Hilfe für die Bot-Stärke (auch in der UI nutzbar)
  handStrength(player) { return estimateStrength(player, this.community); }
}

function sameEligible(a, b) {
  if (a.length !== b.length) return false;
  return a.every((p) => b.includes(p));
}
