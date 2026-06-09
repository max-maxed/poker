// Einfache, aber glaubwürdige Bot-Entscheidungen für Texas Hold'em.
import Solver from './vendor/pokersolver.js';
const Hand = Solver.Hand;

const RANK_VALUE = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, T: 10, J: 11, Q: 12, K: 13, A: 14 };

// Schätzt die Stärke des Blatts als Wert zwischen 0 und 1.
export function estimateStrength(player, community) {
  const hole = player.hole;
  if (!hole || hole.length < 2) return 0;

  if (community.length < 3) {
    // Preflop: nur die zwei Startkarten bewerten
    const a = RANK_VALUE[hole[0][0]];
    const b = RANK_VALUE[hole[1][0]];
    const hi = Math.max(a, b), lo = Math.min(a, b);
    const suited = hole[0][1] === hole[1][1];
    const pair = a === b;
    let s;
    if (pair) {
      s = 0.5 + ((hi - 2) / 12) * 0.5; // Paare sind stark
    } else {
      s = ((hi - 2) / 12) * 0.4 + ((lo - 2) / 12) * 0.2;
      if (suited) s += 0.08;
      const gap = hi - lo;
      if (gap === 1) s += 0.07; // Connector
      else if (gap === 2) s += 0.03;
    }
    return Math.max(0, Math.min(1, s));
  }

  // Postflop: bestes Blatt aus Hole + Community bewerten
  const solved = Hand.solve(hole.concat(community));
  const base = { 1: 0.1, 2: 0.3, 3: 0.48, 4: 0.62, 5: 0.72, 6: 0.8, 7: 0.9, 8: 0.96, 9: 0.99 }[solved.rank] ?? 0.1;
  // kleiner Zuschlag je nach höchster Karte des Blatts
  const top = solved.cards[0] ? (RANK_VALUE[solved.cards[0].value] || 8) : 8;
  return Math.max(0, Math.min(1, base + (top - 8) / 100));
}

// Liefert die Bot-Aktion { action, amount }.
export function decideBot(player, view) {
  const toCall = view.currentBet - player.betThisRound;
  const strength = estimateStrength(player, view.community);
  const r = Math.random();
  const pot = Math.max(view.pot, view.bigBlind);

  // Erhöhungsbetrag (Gesamteinsatz dieser Runde), an Pot orientiert
  const raiseChunk = Math.max(view.minRaise, Math.round(pot * (0.5 + r * 0.4)));
  let raiseTo = view.currentBet + raiseChunk;
  const maxTo = player.betThisRound + player.chips;
  if (raiseTo > maxTo) raiseTo = maxTo;

  if (toCall <= 0) {
    // Checken oder selbst setzen
    if (strength > 0.62 && r < 0.7) return { action: 'raise', amount: raiseTo };
    if (strength < 0.3 && r < 0.12) return { action: 'raise', amount: raiseTo }; // gelegentlicher Bluff
    return { action: 'check' };
  }

  const potOdds = toCall / (pot + toCall);

  // Schwache Hand gegen Einsatz -> meist folden
  if (strength < 0.5 && strength < potOdds + 0.03 && r < 0.9) return { action: 'fold' };
  // Sehr großer Einsatz, mittelmäßige Hand -> Druck, eher folden
  if (toCall > player.chips * 0.6 && strength < 0.6 && r < 0.7) return { action: 'fold' };
  // Starke Hand -> erhöhen
  if (strength > 0.78 && r < 0.55 && player.chips > toCall) return { action: 'raise', amount: raiseTo };

  return { action: 'call' };
}
