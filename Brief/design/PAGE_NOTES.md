# Page notes (copied from the design canvas)

These are the notes written under each page in the design. They hold purpose, data, behaviour and open questions.

## Scores

SCORES: award a segment
For: game masters.

Who/what: 4 tribes, each with 2 groups. A game is scored by tribe (4 placings) or by group (8 placings); the game master picks with the toggle.

Flow: pick the game, choose 4 tribes or 8 groups with the toggle at the top (a game may be scored either way), tap in finishing order, seeds fill in from the preset, tap Award seeds.

The rows under the tiles stay in the same fixed order as the tiles; only the placing number and seeds change.

Backend: a Presets tab holds game, mode (tribe or group), place and seeds. Edited seeds are written with the award, with the game master's name.

Ties: if two numbers are edited to match, they share a placing (2nd, 2nd, then 4th).

Open: real group names; whether a tied pair splits the two places' seeds or keeps the typed number (now: the typed number).

AMAZING RACE: choosing Amazing Race shows a station strip (1 to 9). Each station is scored like a game: tap the finishing order, check seeds, Award seeds. Scored stations are shaded. The race total is the sum of its stations (the sheet keeps a parent row with the 9 stations under it).

RANKING IS NOT STORED: placings are worked out from the seeds each time. Only the seeds are saved, so ties and edits always give the right placing.

BACKEND NEEDS: a Presets tab (game or station, mode tribe/group, place, seeds). Points rows need a mode (tribe or group) and, for group-scored games, one value per group (8). The data now follows tribes with 2 groups each, not 4 groups.

UPDATES FROM THE BACKEND
- Games open in tribe mode by default (every game is tribe-scored for now). Group mode is still there for games set to group.
- Group mode shows 'Tribe totals from this game' under the rows: each tribe's two groups added together.
- Each game shows a status: Scored, Partly scored (e.g. 3 of 9 stations) or Not scored yet. A scored game shows a note: undo the last award before scoring it again.
- Undo last award adds a reversing entry; nothing is overwritten.
- Rocky Ground: a tribe with an active flag shows a banner here and its preset seeds are already halved (factor 0.5; rounding rule open). Seeds stay editable.
- Amazing Race shows the sum of the scored stations per tribe.
Still open: which games are group-scored, Rocky Ground rounding, real group names, percentage-card base.

## Sign in

SIGN IN
For: game masters.

Username plus a 4-digit PIN. Usernames are a list kept in a Users tab of the backend sheet (username, display name). For testing every game master shares one common PIN; each game master gets their own later, kept in the same tab.

The username and PIN are checked on the server, not just on the screen. The username is stamped on every score or card change.

Wrong PIN: the dots turn red with a message; the Sign in button stays off until the PIN matches.

The projector board stays open and read-only (no sign in).

DECIDED: the server gives a token valid for 24 hours from sign in. Wrong PIN shows the tries left (10 in all). After 10 wrong PINs the account is locked until an organizer clears it in the sheet (no timer), and the screen shows: This account is locked. Ask an organizer to unlock it. Locked and expired states are the two extra artboards below.
SESSION EXPIRED: if a save fails because the token has run out, go back to Sign in with a notice and keep whatever the game master was entering, so an award is not lost. After signing in they return to where they were.

How the app calls the backend: writes are a POST to the Apps Script address with Content-Type text/plain and a JSON text body (action, token and the data). No custom headers; the token goes in the body. Public reads (the Board) are a GET with no token. Replies are JSON text that the app parses.

## Cards

CARDS: hands and plays
For: game masters, on a phone or a computer.

Each tribe is drawn 3 cards once at the start of the day (Draw button). After that it is locked: the button turns into "Drawn for Day 2". A game master can still overwrite the cards with "Change cards", which shows a replace menu under each card and marks the hand "changed by a game master".

Phone: the hand is a row of full card faces you swipe sideways. Computer: the same cards sit side by side, no swiping.

Play: tap Play this card, pick a target if the card needs one (another tribe, a chosen tribe, or all other tribes for Storms), tap Log play. Played cards are greyed. Undo takes back the last play.

Backend: a Hands tab (day, tribe, slot 1-3, card, changed by) and a Plays tab (tribe, card, target, time, entered by). A tribe can have only one set of hands per day.

Card wording is copied from the printed cards but says tribe instead of team. Thorn Trap's effect is still to be decided.

Open: which deck is drawn from (any 3 of the 16, or a fixed mix of power and attack)? Can a drawn card be played on a later day (carry over 1)? Is the 3-actions-a-day limit still needed now that a hand is 3 cards?

DECIDED: Storms and Bird Is Hungry take seeds directly from the other tribes (the target loses seeds, the player gains them).
DECISION POINT: are the Soil cards (+5%, +10%, +15%) and Bird Is Hungry's 5% worked out on the tribe's total seeds, or on that day's seeds only? Not decided yet.

ROUND FLOW (replaces logging plays one by one): each tribe chooses ONE card to play this round, or passes. A tribe chip shows Ready, Passing, Needs a play or Not drawn yet. Review round only turns on when all 4 tribes are ready (waiting names are listed). Review shows every play with its seed change per tribe, editable, and shows plays blocked by a Shield of Faith or Living Water. Submit round applies all plays at once. Cards can depend on each other (a shield cancels an attack), which is why plays are not applied one by one.
Backend: CardPlays holds status Pending until the round is submitted, then Applied (with the final delta_self and delta_target and who submitted). Declined is not used for now.
Placeholders: the seed rules in Review (5% steals, soil %, storms -5) work on the tribe total. Thorn Trap, Busy Minds and Small Wither are logged only until their wording is rewritten for the new fruit rules.

UPDATES FROM THE BACKEND
- Cards whose wording is not final carry a tag: Sunlight, Deep Roots and Reap What You Sow say Wording to confirm; Thorn Trap, Small Wither and Busy Minds say Rewrite needed. No new wording was invented.
- Fruitful Exchange is in the backend card list but is not one of the 16 cards on these screens. Need its card text or image before it can be added.
- Card details (kind, target type, timing, effect text) will be read from the CardDefs list. Timing values: start of day, before a segment, reactive, end of day. The footer lines on the cards are placeholders until then.
- Submitting a round records who submitted it and the time. All plays in the round become Applied together; Declined is not used.
- A play has one seed-change row per affected tribe (Storms: one for each other tribe).

## Welcome

WELCOME (before sign in)
For: anyone who opens the app link.

Shows the camp logo and the theme verse, Mark 4:20 (World English Bible, public domain), and one button to sign in as a game master. No scores or other data are visible here.

Colours: the cream (#ECE5D4) is taken from the logo image so the logo blends in; the same cream is used on the sign in screen. The working screens use the off-white.

The projector board has its own link and does not need this page.

Open: exact translation of the verse; logo may need a transparent-background version.

## Tally

TALLY: seed totals and activity
For: game masters.

Two views, switched at the top.
Seed totals: ranked list with a bar per row. Tribes or Groups chip. Tap a row to open where its seeds came from, game by game. Tribe total = tribe-scored games + both of its groups. Group view counts group-scored games only. Equal totals share a place (3rd, tied).

Activity: newest first, filter All / Seeds / Fruits / Cards. Every award and card play shows time and the game master who entered it. The full card history that the Cards page links to lives here.

Backend: totals are summed from the awards log (Plays tab for cards). Nothing is typed here; this page is read-only.

Open: do seeds convert into fruits and should a fruit count show here? Can a game master correct an old award from Activity, or only the latest one from Scores (Undo last)?

CARDS AND SEEDS (planned, not yet designed): a card play can change seeds. When a game master logs a play, the panel will show the seed change per tribe (editable before confirming, e.g. Storms: Living Water -5, Spiritual Fervour +15). Tally breakdown gets a Cards line beside the games, so total = games + card changes. Activity shows each card play with its +/- seeds. Rocky Ground flags the target's next award on Scores. Shield plays cancel an attack. Fruit-only cards (Small Wither, Busy Minds) just log.
DECISION POINT: base for percentage cards (tribe total or that day's seeds) is open, see the Cards note.

FRUITS: a tribe total = games + daily points + card changes, then the fruit bonus (grapes, apples, watermelons are additive percentages of that subtotal), then finale. Rows show the fruits a tribe holds. Bonus percentages are the sheet's placeholders (grape 5%, apple 3%, watermelon 1%). Group view shows group-scored games only. Ranking is worked out from totals, never stored. Not designed yet: a screen to award fruits per game.

UPDATE: Activity merges game awards, fruit awards and card plays. Totals and the sorted leaderboard come from the same Standings numbers that the Board reads; tied tribes share a rank.

## Board

BOARD: projector view
For: everyone in the hall. Open link, no sign in, read-only apart from one Refresh button.

Bars show seeds per tribe, ranked left to right, with the seed number large above each bar. Equal totals share a place. A strip at the bottom shows the latest event of any kind: a game award, a fruit award or a submitted card round. Each tribe shows the fruits it holds and the fruit bonus in brackets. Refreshes only when someone taps Refresh, and shows the time of the last update.

Same page, two layouts by screen width: wide (projector, bars side by side) and narrow (phone, one row per tribe with a horizontal bar, ranked top to bottom).

Projector layout: built for a projector: big type, strong colour, nothing smaller than 20px at 1280 x 720.

Backend: reads the same totals as Tally.

Open: show the standings live all the time, or let game masters hide them for a final-night reveal? Show groups on the board too, or tribes only?

Data: the Board is a public GET with no token. Refresh is manual only, to protect the Apps Script daily limits, and the page shows when it was last refreshed.

## Sign in: session expired

SIGN IN: session expired
Shown when a save fails because the 24 hour token has run out. The notice at the top says what happened and that nothing entered is lost. Username is filled in. After signing in the game master returns to the screen they were on, with their entries intact.

## Sign in: account locked

SIGN IN: account locked
Shown after 10 wrong PINs. The keypad is off and the message says to ask an organizer. An organizer clears the lock in the sheet; there is no timer.

## Fruits

FRUITS: award fruit
For: game masters. Reached from Scores (Award fruit for this game). Back link returns to Scores.

Two ways to award:
1. One award: pick the game, the tribe, the fruit (grape, apple, watermelon) and how many. A line shows the tribe's fruit bonus before and after, and the new total, so the game master sees the effect before confirming. Award fruit saves it.
2. Day 4 categories: pick a category (Spiritual Engagement, Cheers & Energy, Discipline), tap the tribes from best to worst. 1st gets a grape, 2nd an apple, 3rd a watermelon, last gets none. Award fruits saves the three awards at once.

Recent fruit awards list the latest, with time and who entered them. Undo last fruit award adds a reversing entry; nothing is overwritten.

Fruits belong to a tribe. They are percentage bonuses on the tribe's total, no seeds. Bonuses shown are placeholders (grape 5%, apple 3%, watermelon 1%).

Backend: one row per award in the Fruits log (time, day, game, tribe, fruit, count, entered by, note). Day 4 writes three rows. Tally, Board and Standings read these rows.

Open: which games besides Day 4 give fruit and by what rule; a cap per tribe or per day; ties in a Day 4 category (equal placings share a fruit or not); whether the game master can change the fruit given for a place.

