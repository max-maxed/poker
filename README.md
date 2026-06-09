# Poker

Ein modernes Texas-Hold'em-Pokerspiel (Spielgeld) für den Browser – im minimalistischen Stil der Offsuit-App. Aktuell: **du gegen Bots**, lokal.

## Spielen

Da die App ES-Module nutzt, braucht sie einen kleinen lokalen Webserver (direktes Öffnen der Datei funktioniert nicht):

```bash
python -m http.server 8000
```

Dann im Browser `http://localhost:8000` öffnen.

## Bedienung

- Klicke **Fold / Check / Call / Raise**, wenn du am Zug bist (dein Platz leuchtet).
- Bei **Raise** erscheint ein Schieberegler mit ½ Pot / Pot / All-in.
- Über **☰** lassen sich Anzahl der Bots (1/3/5) und die Start-Chips einstellen.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `index.html` | Grundgerüst |
| `style.css` | Design (dunkel, minimalistisch) |
| `engine.js` | Spiel-Logik: Geben, Blinds, Setzrunden, Side-Pots, Showdown |
| `bots.js` | Bot-Entscheidungen (Blattstärke + Pot-Odds) |
| `app.js` | Oberfläche & Steuerung |
| `vendor/pokersolver.js` | Bibliothek zur Bewertung der Pokerblätter |

## Status

- ✅ Phase 1: vollständige Hold'em-Runde gegen Bots (lokal)
- ⬜ Phase 2: online mit Freunden (braucht einen Server + Hosting)
