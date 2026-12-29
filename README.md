# The Deckhouse

A small web platform for building and playing deckbuilder games. Everything is static HTML,
CSS and JavaScript modules: no build step, no framework. The site is deployed to GitHub Pages
by the workflow in `.github/workflows/deploy.yml` on every push to `main`.

## Layout

```
index.html            The hub: lists every game from games/registry.js
platform/             Shared code (seeded RNG, base styles)
games/registry.js     The list of games shown on the hub
games/<slug>/         One folder per game, self-contained
```

### Adding a game

1. Create `games/<slug>/index.html` (plus whatever JS and CSS it needs).
2. Link the shared styles with `../../platform/platform.css` and, if you want seeded play,
   import `makeRng` from `../../platform/rng.js`.
3. Add an entry to `games/registry.js`. The hub picks it up automatically.

## Games

### Ashfall

A 15-day solo deckbuilder. Dominion-style Actions, Buys and Coins with a market of guild cards,
plus Innovation-style Ages: every five days the market is replaced and whatever you did not buy
is gone. Works are island buildings that never enter your deck. A daily Omen strikes each day
and tomorrow's is always forecast. Every seed is also played by three bot captains; the best of
them sets par, and your rating is relative to it.

- `engine.js`: all game rules, no DOM. Importable from Node.
- `cards.js`: card, Work and Omen definitions.
- `bots.js`: the rival strategies used for par.
- `sim.mjs`: headless simulation for balancing. `node games/ashfall/sim.mjs 2000` prints score
  distributions; `--trace <seed>` logs one bot game; `--quick` is what CI runs.

### Tenure

A 2-4 player deckbuilder about academic life, playable hot-seat or against bots. Four scoring
tracks (Research, Teaching, Service, Prestige), Innovation-style first-come Honors, and a CV:
publish a played card to remove it from your deck and keep its icons as seniority, which decides
whom your demand and share effects reach. Eight asymmetric roles.

- `engine.js`: multi-player rules, no DOM.
- `cards.js`: cards, roles and honors.
- `bots.js`: AI opponents (six strategies).
- `sim.mjs`: balance simulation. `node games/tenure/sim.mjs 1000 3` reports win rate by role,
  strategy and seat for 1000 three-player games; `--quick` is what CI runs.

### Pips

A deckbuilder for 2-4 players with two ordinary packs of playing cards, about 20 minutes. Suit is
the job (Diamonds money, Clubs draw, Spades trash, Hearts points), rank is the size. `rules.html`
is the printable rules sheet for playing with real cards; `index.html` plays it in the browser
against bots or hot-seat. `node games/pips/sim.mjs 2000` checks pace and seat balance.

### Spite and Malice

The classic two-player competitive patience (Cat and Mouse), to the common two-deck rules:
20-card pay-off piles, three center piles built Ace to Queen, Kings wild, four side stacks.
Against a bot or hot-seat. `node games/spite/sim.mjs` checks that bot games terminate and that
the starting player has no edge.

### Bit Flip

An original design workshopped in this repo: a bag of white and black blocks, registers of 2, 3
and 4 bits per player, public goal cards that are voted on with blocks, instant scoring with goal
refresh, a finite goal deck as the clock, secret patterns, jackpot votes and interference (a flip
erases old-colour blocks in unfinished rows; the flipper keeps one). 2-5 players.
`rules.html` is the physical rules sheet. `node games/bitflip/sim.mjs 1000 4 [key=value ...]`
reports strategy and seat win rates and game length; options include `overwrite`, `columns`,
`p4`, `goalDeck`, `flipLead` and `endMode`.

### Euchre

Standard four-player Euchre (24-card deck, bowers, order up and name trump, going alone, stick the
dealer optional, game to 10). You play South with a bot partner against two bots. The coach
(`bots.js`) is the same logic the bots use, so every suggestion comes with its reason. `rules.html`
is a printable cheat sheet. `node games/euchre/sim.mjs 2000` reports bidding and scoring rates.

### Take 5

The classic simultaneous-play card game (6 nimmt! by Wolfgang Kramer): 104 cards with bullhead
penalties, four rows, the sixth card takes the row, game to 66 (or 33). 2-10 players, hot-seat or
bots. Easy bots play at random; normal and hard estimate each card's penalty by sampling what the
other players might play. `node games/take5/sim.mjs 400` compares the bot levels.

### Fox in the Forest

The two-player trick-taking game by Joshua Buergel: 33 cards in three suits, a decree card for
trump, powers on the odd cards, and scoring bands that reward 0-3 or 7-9 tricks and punish greed.
Play against an easy, normal or hard bot (hard samples the hidden cards and plays out the round for
each option), or hot-seat. `rules.html` is a printable cheat sheet. `node games/fox/sim.mjs 200`
compares the bot levels.

### Fox in the Forest: Party (experimental)

A 4-5 player variant of Fox in the Forest: one suit per player (adding Acorns and Stars), ten
cards each, multiplayer wordings for the Swan and Monarch, everyone deals once, and scoring bands
chosen by simulation (`node games/foxparty/sim.mjs 200 4`, optionally with a bands JSON as the
third argument to test alternatives).

### Pax Pamir

The Pax Pamir (Second Edition) rules by Cole Wehrle, played with an original set of 96 court
cards generated to the same structure (suits, ranks, regions, impact icons, card actions,
patriots and prizes), six original events and four Dominance Checks. You play against 1-4 bots
that look one action ahead. Teaching mode (switchable, remembered between visits) gives a guided
tour, per-turn guidance, a suggested move with reasons, notes on rules as they come up, a
dominance meter and a glossary. `node games/pamir/sim.mjs 60 3` checks that games end and seats
are fair. The rules modal lists the points that could not be verified and the one house rule.

### Go Fish

The classic: 2-6 players, standard rules (7 cards each for 2-3 players, 5 for 4-6; a fished-up
match earns another turn; books of four; most books wins). Play together on one device with pass
screens, with bots that forget (easy), remember recent asks (normal) or remember everything
(hard). `node games/gofish/sim.mjs 2000` checks every game ends with all 13 books.

### Blackjack

Casino blackjack for up to five seats against the dealer: a 6-deck shoe (1, 2 or 8 also
available), dealer stands or hits soft 17, blackjack pays 3 to 2, double on any two cards and
after splits, split up to four hands, late surrender, insurance, and a cut card at 75%.
`strategy.js` holds basic strategy with a reason for every play; it drives the bots, the hints
and the chart in the rules. `node games/blackjack/sim.mjs 600000` plays basic strategy and
reports the house edge (about 0.3% for the default rules).

### War

The classic for 2-4 players (people or computer). Each person flips with a button or their own
key, so several can race at one keyboard; auto-play flips for everyone. Classic wars (3 down,
1 up) or short wars (1 down), and a quick mode that ends after 100 or 250 battles. Won cards
are shuffled under the winner's pile by default: `node games/war/sim.mjs 3000` shows why (in
fixed order, 44% of two-player games never finish).

### Hearts

Standard four-player Hearts: pass three cards left, right, across, then hold; the 2♣ leads; no
points on the first trick; hearts must be broken before they are led; hearts are 1 point and the
Q♠ 13; shooting the moon gives everyone else 26; game to 100 (or 50), lowest wins. Optional
J♦ -10 variant. Seats are people (with pass screens) or bots: easy plays any legal card, normal
plays sound habits, hard samples the hidden hands and plays them out. `node games/hearts/sim.mjs 200`
checks every hand's points add up and compares the levels.

### Potluck

An original bluffing warm-up for 3 to 6 players, about five minutes. Everyone holds Treats 1 to 5
and one Mystery Casserole, and starts with 30 chips. Each of five rounds, everyone secretly serves
one dish and refuses one other player's dish. Refusing a Treat costs its number. A lone Casserole
takes 3 from every eater who had more chips than its cook; two or more in one round backfire and
each cook pays 1 to their eaters. The last round counts double. `rules.html` is a printable sheet,
including how to play with ordinary cards.

The numbers were chosen by simulation. `node games/potluck/sim.mjs eq` searches for Casserole
timing at which no round is better than another (that table drives the bots), and
`node games/potluck/sim.mjs report` prints how often each kind of round happens, how often the
leader holds on, and how a player who refuses at random or mistimes the Casserole fares.

### Texas Hold'em

No-limit Hold'em for one person against one to five bots. The engine handles blinds, heads-up
button rules, minimum raises, all-ins and side pots, and names every hand. Bots estimate their
chance of winning by dealing out random futures and compare it with the price of the call. This
game has no `sim.mjs` and is not part of the deploy sanity check.

### Mexican Train

Dominoes for one person against one to five bots, with a double-nine or double-twelve set and a
choice of how many rounds to play. One tile per turn; a player who cannot play draws one, and if
still stuck their train opens to everyone. Doubles play again and must be covered before any
other play. The house rules used are listed in the in-game rules. No `sim.mjs`; not part of the
deploy sanity check.

### Weathervane

An original shedding game for 2 to 6 in the Crazy Eights family. Match the weather (Sun, Rain, Snow,
Wind) or the number; after playing a number you may lay all your others of that number as a front,
and the last one sets the weather. Each weather has its own special card, and Forecasts are wild.
One point per card left in hand, fewest points wins. Seats are people (with pass screens) or bots.
`node games/weathervane/sim.mjs` checks no card is lost and prints round length and starter advantage.

## Local development

Any static server works:

```
python3 -m http.server 8000
```

then open http://localhost:8000/.

## Deployment

Push to `main`. The workflow runs the Ashfall simulation as a sanity check, then publishes the
repository root to GitHub Pages. The repository's Pages source must be set to "GitHub Actions"
(Settings → Pages → Build and deployment → Source).
