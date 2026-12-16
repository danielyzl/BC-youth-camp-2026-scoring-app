# Page notes

- Welcome.dc.html: Welcome
- Main.dc.html: Scores: award a segment
- MainAdjust.dc.html: Scores: adjust points
- Gate.dc.html: Sign in
- GateExpired.dc.html: Sign in: session expired
- GateLocked.dc.html: Sign in: account locked
- Cards.dc.html: Cards: play (phone)
- CardsDesktop.dc.html: Cards: play (desktop, card chosen)
- CardsSelected.dc.html: Cards: play, card chosen (phone)
- CardsResponse.dc.html: Cards: response to an attack (phone)
- CardsFruit.dc.html: Cards: fruit card, Fruitful Exchange (phone)
- Tally.dc.html: Tally: seed totals and activity
- Fruits.dc.html: Fruits: award fruit
- Board.dc.html: Board: projector view
- BoardOverlay.dc.html: Board: card played overlay (projector)
- BoardPhone.dc.html: Board: phone view
- BoardPhoneMenu.dc.html: Board: phone, menu open
- BoardPhoneOverlay.dc.html: Board: card played overlay (phone)
- CardStyles.dc.html: Card style options
- CardSheet1.dc.html: Card sheet for printing, page 1 of 2 (A4, one of each card)
- CardSheet2.dc.html: Card sheet for printing, page 2 of 2 (A4, one of each card)

## n-scores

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
- Amazing Race shows the sum of the scored stations per tribe.
Still open: which games are group-scored, real group names.

ADJUST POINTS (new): the game dropdown at the top has an Other group with Adjust points. It is for one-off additions or subtractions outside a game. Choose a tribe, Add seeds or Take away seeds, enter how many seeds, and write a reason (required). A preview shows the tribe's seed total before and after. Apply adjustment saves it. Recent adjustments list who, when and why, with Undo last adjustment. Adjustments count in the tribe's seed total (before the fruit bonus) and appear in Tally as an Adjustment. Tribe only for now (not groups).
Backend: an Adjustments record (day, tribe, signed amount, reason, who, time) and an adjustPoints action.
Open: a limit on the size of one adjustment? Do adjustments count before the fruit bonus (now: yes)?

## n-gate

SIGN IN
For: game masters.

Username plus a 4-digit PIN. Usernames are a list kept in a Users tab of the backend sheet (username, display name). For testing every game master shares one common PIN; each game master gets their own later, kept in the same tab.

The username and PIN are checked on the server, not just on the screen. The username is stamped on every score or card change.

Wrong PIN: the dots turn red with a message; the Sign in button stays off until the PIN matches.

The projector Board also needs a sign in now. A game master signs in on the projector device. The token lasts 5 days, so one sign in covers the whole camp, projector included.

DECIDED: the server gives a token valid for 5 days (120 hours) from sign in, for everyone. A lost phone stays signed in for those 5 days, so an organizer must be able to switch a user off (an inactive user is refused at once). Wrong PIN shows the tries left (10 in all). After 10 wrong PINs the account is locked until an organizer clears it in the sheet (no timer), and the screen shows: This account is locked. Ask an organizer to unlock it. Locked and expired states are the two extra artboards below.
SESSION EXPIRED: if a save fails because the token has run out, go back to Sign in with a notice and keep whatever the game master was entering, so an award is not lost. After signing in they return to where they were.

How the app calls the backend: writes are a POST to the Apps Script address with Content-Type text/plain and a JSON text body (action, token and the data). No custom headers; the token goes in the body. The Board read also needs the token now. Replies are JSON text that the app parses.

## n-cards

CARDS: turn-based play
For: game masters, on a phone or a computer.

NEW GAMEPLAY (replaces hands, draws and rounds submitted together): the cards are physical. Tribes draw and hold them by hand. The app does not know who holds what, so there is no draw button, no hand and no change cards. At the end of each day the tribes play their cards in up to 3 rounds. The turn order is NOT fixed and there is NO pass. The game master sets the round by hand, taps which tribe is playing, enters the play and sends it straight away.

How it works: the top shows the round (1 to 3, tap a pill to change it) and four tribe tiles showing what each has played this round. Tap the tribe that is playing, then tap the card from the list of 13 (filter All, Power, Attack), pick a target if the card needs one, check the seed changes (every number is editable), tap Send this play. A tribe that does not play just has no play that round. After sending, the next tribe that has not played is selected. Undo last play takes back the most recent play.

Defence: Shield of Faith and Reap What You Sow are the defensive cards (Reap also asks which team gets the same attack). When one is chosen, the panel asks "Which attack is it answering?" and lists the attacks that hit that tribe and have not been answered yet (the latest is already selected). The suggested seeds give back what the attack took (and take it off the attacker). It does not count as that tribe's play for the round. If nothing has hit the tribe, the play is recorded with no seed change.

Cards earned from games: tribes can hold more than 3 cards by the end of the day. This does not change this page because the app does not track what tribes hold. It only records what is played. Normally a tribe plays one card per round.

Backend: one row per play (day, round, tribe, card, target, the attack it answers if any, who entered it, time) and one effect row per affected tribe. Plays take effect when sent. No Hands or draw. Undo voids the last play.

Placeholders: seed rules are suggestions, every number is editable. Bird Is Hungry 5% of the target's seeds (before fruit bonus). Soil 5/10/15% and Small Wither 10% use the seeds earned TODAY. Storms 15 from each other tribe. Rains of Blessings +8 each. Living Waters gives back 50% of seeds lost to attacks today. Photosynthesis -20 seeds.

Fruit cards: Photosynthesis takes 20 seeds and adds 1 grape (the highest fruit, fixed for now); it is blocked if the tribe has under 20 seeds. Thorn Trap: the player picks which of the target's fruits to steal. Fruitful Exchange: the player picks the fruit to take and the fruit to give. If a needed fruit does not exist, the play is blocked with a message. The changes feed the Fruits tally, so the bonus changes. See the board "Cards: fruit card, Fruitful Exchange".

Wording: all 13 cards are final (from the print PDF). The card text says team; the app screens say tribe.

OPEN: Can a game master change a play already sent, or only undo the last one?
DECIDED: Bird Is Hungry uses the tribe's current seeds excluding fruits; Soil cards and Small Wither use the seeds earned that day. Fruits are an overall multiplier on the final total. Rocky Ground is removed. No fixed order, no pass, rounds set by hand. Storms and Bird Is Hungry take seeds directly from the other tribes.

## n-welcome

WELCOME (before sign in)
For: anyone who opens the app link.

Shows the camp logo and the theme verse, Mark 4:20 (World English Bible, public domain), and one button to sign in as a game master. No scores or other data are visible here.

Colours: the cream (#ECE5D4) is taken from the logo image so the logo blends in; the same cream is used on the sign in screen. The working screens use the off-white.

The Board is not public: it needs a sign in like every other page.

Open: exact translation of the verse; logo may need a transparent-background version.

## n-tally

TALLY: seed totals and activity
For: game masters.

Two views, switched at the top.
Seed totals: ranked list with a bar per row. Tribes or Groups chip. Tap a row to open where its seeds came from, game by game. Tribe total = tribe-scored games + both of its groups. Group view counts group-scored games only. Equal totals share a place (3rd, tied).

Activity: newest first, filter All / Seeds / Fruits / Cards. Every award and card play shows time and the game master who entered it. The full card history that the Cards page links to lives here.

Backend: totals are summed from the awards log (Plays tab for cards). Nothing is typed here; this page is read-only.

Open: do seeds convert into fruits and should a fruit count show here? Can a game master correct an old award from Activity, or only the latest one from Scores (Undo last)?

CARDS AND SEEDS (planned, not yet designed): a card play can change seeds. When a game master logs a play, the panel will show the seed change per tribe (editable before confirming, e.g. Storms: Living Water -5, Spiritual Fervour +15). Tally breakdown gets a Cards line beside the games, so total = games + card changes. Activity shows each card play with its +/- seeds.  Shield plays cancel an attack. Fruit cards (Photosynthesis, Thorn Trap, Fruitful Exchange) change the fruit counts.
Percentage bases are decided, see the Cards note.

FRUITS: a tribe total = games + daily points + card changes, then the fruit bonus (grapes, apples, watermelons are additive percentages of that subtotal), then finale. Rows show the fruits a tribe holds. Bonus percentages are the sheet's placeholders (grape 5%, apple 3%, watermelon 1%). Group view shows group-scored games only. Ranking is worked out from totals, never stored. Not designed yet: a screen to award fruits per game.

UPDATE: Activity merges game awards, fruit awards and card plays. Totals and the sorted leaderboard come from the same Standings numbers that the Board reads; tied tribes share a rank.

UPDATE: the tribe breakdown has a new line, Adjustments (one-off additions or subtractions from Scores > Adjust points), counted before the fruit bonus. Activity has a new filter, Adjust, with who and why. Card changes now come from plays that have been sent (turn-based play).

## n-board

BOARD: projector and phone
For: game masters. Everyone signs in now, so the Board is no longer a public page. The projector device is signed in by a game master.

Bars show seeds per tribe, ranked left to right, with the seed number large above each bar. Equal totals share a place. A strip at the bottom shows the latest event of any kind: a game award, a fruit award, an adjustment or a card play. Each tribe shows its fruits and the bonus in brackets. Same page, two layouts by width: wide (projector) and narrow (phone). Nothing smaller than 20px at 1280 x 720 on the projector.

REFRESH: the Refresh button updates the numbers when tapped.
LIVE MODE (new): a Live toggle next to Refresh. When on, the Board checks every 6 seconds for new events and updates by itself. It is meant for the card turns at the end of the day, then switched off. It switches itself off after 45 minutes. When off, only the Refresh button updates the Board.

CARD PLAYED OVERLAY (new): when a card play arrives in live mode, the screen darkens and the card swipes in from the right, slowing to rest in the middle. "Round 2 of 3" shows small at the top. The tribe's name and colour appear above the card ("Living Water plays"), the target and seed changes below. It stays for about 10 seconds (decided), or until tapped, then fades. There is no pass, so nothing shows for a tribe that does not play. Several plays arriving together are shown one after another. Reduced motion: the card appears without the swipe. Only plays that happen while Live is on are shown, never old ones when the page loads.

MENU (new): a small pull tab sits at the bottom centre. Tap it to slide up the menu bar (Scores, Cards, Games, Tally, Board). It closes by itself after a few seconds or when the tab is tapped again. The tab is white with a thin border so it joins the bar. On the projector it is a little fainter.

Open: show standings live all the time, or let game masters hide them for a final-night reveal? Show groups on the board too? 

## n-expired

SIGN IN: session expired
Shown when a save fails because the 5 day token has run out. The notice at the top says what happened and that nothing entered is lost. Username is filled in. After signing in the game master returns to the screen they were on, with their entries intact.

## n-locked

SIGN IN: account locked
Shown after 10 wrong PINs. The keypad is off and the message says to ask an organizer. An organizer clears the lock in the sheet; there is no timer.

## n-fruits

FRUITS: award fruit
For: game masters. Reached from Scores (Award fruit for this game). Back link returns to Scores.

Two ways to award:
1. One award: pick the game, the tribe, the fruit (grape, apple, watermelon) and how many. A line shows the tribe's fruit bonus before and after, and the new total, so the game master sees the effect before confirming. Award fruit saves it.
2. Day 4 categories: pick a category (Spiritual Engagement, Cheers & Energy, Discipline), tap the tribes from best to worst. 1st gets a grape, 2nd an apple, 3rd a watermelon, last gets none. Award fruits saves the three awards at once.

Recent fruit awards list the latest, with time and who entered them. Undo last fruit award adds a reversing entry; nothing is overwritten.

Fruits belong to a tribe. They are percentage bonuses on the tribe's total, no seeds. Bonuses shown are placeholders (grape 5%, apple 3%, watermelon 1%).

Backend: one row per award in the Fruits log (time, day, game, tribe, fruit, count, entered by, note). Day 4 writes three rows. Tally, Board and Standings read these rows.

Open: which games besides Day 4 give fruit and by what rule; a cap per tribe or per day; ties in a Day 4 category (equal placings share a fruit or not); whether the game master can change the fruit given for a place.
