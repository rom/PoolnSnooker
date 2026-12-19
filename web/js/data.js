// PoolnSnooker – catalogue data shared by the screens and the renderer.
// The server has the same ids (internal/game/catalog.go); a test checks them.

export const DIFFICULTIES = [
  { id: 'superEasy', name: 'Super Easy', short: 'S.Easy', desc: 'A friendly beginner who misses a lot. Full aiming guide with both ball paths.' },
  { id: 'easy', name: 'Easy', short: 'Easy', desc: 'Pots the easy ones. Long aiming guide with the object ball path.' },
  { id: 'normal', name: 'Normal', short: 'Normal', desc: 'A solid club player who plays some position and safeties.' },
  { id: 'hard', name: 'Hard', short: 'Hard', desc: 'Strong potter with real position play. Guide shows the first contact only.' },
  { id: 'superHard', name: 'Super Hard', short: 'S.Hard', desc: 'Rarely misses, plans ahead, plays tight safeties. Short guide.' },
  { id: 'insane', name: 'Insane', short: 'Insane', desc: 'A machine. Break-and-runs and century breaks. Barely any guide.' },
];

/** How much aiming help the player gets at each difficulty (setting "auto"). */
export const GUIDES = {
  superEasy: { length: 1, ghost: true, objectPath: 1, cuePath: 0.6, bounce: true },
  easy: { length: 1, ghost: true, objectPath: 0.6, cuePath: 0.3, bounce: false },
  normal: { length: 1, ghost: true, objectPath: 0.25, cuePath: 0.12, bounce: false },
  hard: { length: 1, ghost: true, objectPath: 0, cuePath: 0, bounce: false },
  superHard: { length: 0.45, ghost: false, objectPath: 0, cuePath: 0, bounce: false },
  insane: { length: 0.18, ghost: false, objectPath: 0, cuePath: 0, bounce: false },
};

export const VENUES = [
  { id: 'pub', name: 'The Red Lion', place: 'An English pub', music: 'saloon', cloth: '#1f6b3f', wood: 'oak', pockets: 'leather', opponent: 'reg', light: '#ffd9a0',
    desc: 'Pints, a crackling fire and a coin-op table in the back room of a London local.' },
  { id: 'cellar', name: 'The Cellar', place: 'Under the old town', music: 'cellar', cloth: '#7a1d2b', wood: 'walnut', pockets: 'brass', opponent: 'vik', light: '#ffb867',
    desc: 'Stone vaults, oak barrels and candlelight. Mind your head on the way down.' },
  { id: 'poolhall', name: 'Downtown Pool Hall', place: 'A smoky city hall', music: 'speakeasy', cloth: '#1c5a8c', wood: 'mahogany', pockets: 'chrome', opponent: 'zara', light: '#f4f0ff',
    desc: 'Rows of tables under green shades, neon in the windows and a jukebox that never sleeps.' },
  { id: 'beach', name: 'Tiki Beach Bar', place: 'On the sand at sunset', music: 'menu', cloth: '#1aa39a', wood: 'bamboo', pockets: 'rattan', opponent: 'ollie', light: '#ffe0b0',
    desc: 'Bamboo, tiki torches and the surf rolling in under a tangerine sky.' },
  { id: 'riverboat', name: 'Mississippi Riverboat', place: 'A paddle steamer salon', music: 'riverboat', cloth: '#2b7a4b', wood: 'cherry', pockets: 'brass', opponent: 'doc', light: '#ffd49a',
    desc: 'Brass lamps, teak decks and the moonlit river sliding past the portholes.' },
  { id: 'club', name: 'The Crucible Club', place: 'A gentlemen\'s snooker club', music: 'montecarlo', cloth: '#1a7a3c', wood: 'mahogany', pockets: 'leather', opponent: 'duke', light: '#fff3dc',
    desc: 'Oak panelling, leather armchairs and a hush you could cut with a cue.' },
  { id: 'vegas', name: 'Las Vegas', place: 'A casino on the Strip', music: 'vegas', cloth: '#8c1a2a', wood: 'ebony', pockets: 'gold', opponent: 'lou', light: '#ffe6b0',
    desc: 'Slot machines, neon and a high-stakes table in the middle of the casino floor.' },
  { id: 'penthouse', name: 'Skyline Penthouse', place: 'Sixty floors up', music: 'penthouse', cloth: '#3a3550', wood: 'white', pockets: 'chrome', opponent: 'ice', light: '#e8f2ff',
    desc: 'Floor-to-ceiling glass, marble and the city glittering all the way to the horizon.' },
];

export function venue(id) { return VENUES.find((v) => v.id === id) || VENUES[0]; }

export const OPPONENTS = {
  reg: { name: 'Reg Pottinger', avatar: 'prof', aggression: 0.35, flair: 0.3, bio: 'Retired schoolmaster. Has played the same table since 1974.',
    quips: { pot: ['Splendid.', 'Down she goes.', 'Textbook, that.'], miss: ['Oh, bother.', 'Rather unlucky.', 'Dear me.'], foul: ['How careless of me.'], win: ['Another pint?'], lose: ['Well played, young one.'], player: ['Good shot!', 'Not bad at all.'] } },
  vik: { name: 'Viktor "The Bear"', avatar: 'vik', aggression: 0.75, flair: 0.4, bio: 'Hits the balls like they owe him money.',
    quips: { pot: ['Hah!', 'Like that.', 'Easy.'], miss: ['Pfff.', 'Table is crooked.'], foul: ['Bah!'], win: ['Again. Now.'], lose: ['Next time, I win.'], player: ['Lucky.', 'Hm. Good.'] } },
  zara: { name: 'Zara Quick', avatar: 'zara', aggression: 0.8, flair: 0.8, bio: 'Hustles the downtown halls. Plays fast, talks faster.',
    quips: { pot: ['Too easy.', 'Watch and learn.', 'Boom.'], miss: ['Whatever.', 'Meant that.'], foul: ['Ugh, seriously?'], win: ['Pay up.'], lose: ['Rematch. Double or nothing.'], player: ['Okay, okay.', 'Not bad, rookie.'] } },
  ollie: { name: 'Surfer Ollie', avatar: 'ollie', aggression: 0.6, flair: 0.9, bio: 'Plays between waves. Never wears shoes.',
    quips: { pot: ['Gnarly!', 'Sweet as.', 'Ride the wave!'], miss: ['Wipeout…', 'Bummer.'], foul: ['Oops, dude.'], win: ['Stoked!'], lose: ['Respect, bro.'], player: ['Rad shot!', 'Whoa, nice.'] } },
  doc: { name: 'Doc Holloway', avatar: 'doc', aggression: 0.45, flair: 0.5, bio: 'River gambler. Never plays without a wager.',
    quips: { pot: ['I\'m your huckleberry.', 'Right on the money.'], miss: ['Shame.', 'The river giveth…'], foul: ['My mistake.'], win: ['Pleasure doing business.'], lose: ['A fine game, friend.'], player: ['Fine shooting.', 'You play like a riverboat man.'] } },
  duke: { name: 'The Duke', avatar: 'duke', aggression: 0.25, flair: 0.35, bio: 'Club president. Safety first, safety second.',
    quips: { pot: ['Quite.', 'As intended.', 'Splendid.'], miss: ['How vexing.', 'Unfortunate.'], foul: ['I do apologise.'], win: ['Good game, old sport.'], lose: ['Jolly well played.'], player: ['Bravo.', 'Well struck.'] } },
  lou: { name: 'Lucky Lou', avatar: 'lou', aggression: 0.7, flair: 0.7, bio: 'Lives on luck and free buffets.',
    quips: { pot: ['Jackpot!', 'Lady luck!', 'Ka-ching!'], miss: ['Snake eyes…', 'House always wins, huh?'], foul: ['Aw, nuts.'], win: ['Drinks are on you!'], lose: ['Luck ran out.'], player: ['Nice roll!', 'You\'re on a streak!'] } },
  ice: { name: 'The Ice Queen', avatar: 'ice', aggression: 0.5, flair: 0.2, bio: 'Has never been seen to smile. Or to miss.',
    quips: { pot: ['…', 'Naturally.', 'Precise.'], miss: ['Interesting.', '…'], foul: ['Hm.'], win: ['Predictable.'], lose: ['Impressive.'], player: ['Adequate.', 'Hm. Good.'] } },
  rouge: { name: 'Madame Rouge', avatar: 'rouge', aggression: 0.55, flair: 0.8, bio: 'Plays in evening gloves.', quips: { pot: ['Magnifique.', 'Voilà.'], miss: ['Quel dommage.'], foul: ['Pardon.'], win: ['Merci, chéri.'], lose: ['Bravo.'], player: ['Très bien!'] } },
  tony: { name: 'Big Tony', avatar: 'tony', aggression: 0.85, flair: 0.4, bio: 'Owns the place. And possibly you.', quips: { pot: ['Fuggedaboutit.', 'That\'s how it\'s done.'], miss: ['Who moved the table?'], foul: ['That didn\'t happen.'], win: ['You owe me.'], lose: ['We\'ll talk later.'], player: ['Nice. Too nice.'] } },
  jake: { name: 'Cowboy Jake', avatar: 'jake', aggression: 0.7, flair: 0.6, bio: 'Plays with his hat on. Always.', quips: { pot: ['Yee-haw!', 'Bullseye.'], miss: ['Dagnabbit.'], foul: ['Well, shoot.'], win: ['Saddle up.'], lose: ['Good game, partner.'], player: ['Mighty fine.'] } },
  rose: { name: 'Grandma Rose', avatar: 'rose', aggression: 0.3, flair: 0.5, bio: 'Sixty years at the table and sharp as a tack.', quips: { pot: ['There we go, dear.', 'Lovely.'], miss: ['My glasses…'], foul: ['Silly me.'], win: ['Tea, anyone?'], lose: ['Well done, sweetie.'], player: ['What a clever shot!'] } },
  mei: { name: 'Mei Lin', avatar: 'mei', aggression: 0.6, flair: 0.6, bio: 'National champion. Twice.', quips: { pot: ['Good.', 'Next.'], miss: ['Hmm.'], foul: ['Careless.'], win: ['Thank you for the game.'], lose: ['You played very well.'], player: ['Nice shot.'] } },
  sal: { name: 'Sal the Chef', avatar: 'sal', aggression: 0.65, flair: 0.75, bio: 'Plays with a towel over the shoulder.', quips: { pot: ['Perfetto!', 'Mamma mia!'], miss: ['Overcooked.'], foul: ['Ay!'], win: ['Mangia!'], lose: ['Bravissimo.'], player: ['Bellissimo!'] } },
  hank: { name: 'Hank the Tank', avatar: 'hank', aggression: 0.95, flair: 0.3, bio: 'Break speed: yes.', quips: { pot: ['BOOM!', 'Smashed it.'], miss: ['Argh.'], foul: ['Whatever.'], win: ['Too strong.'], lose: ['Good game.'], player: ['Huh. Nice.'] } },
  nina: { name: 'Nina Nines', avatar: 'nina', aggression: 0.55, flair: 0.65, bio: 'Lives and breathes 9-ball.', quips: { pot: ['Nine lives.', 'Smooth.'], miss: ['Close.'], foul: ['Hmph.'], win: ['Rack \'em.'], lose: ['Well earned.'], player: ['Sweet shot.'] } },
};

export const TOUR = [
  { level: 1, venue: 'pub', rules: 'uk8ball', raceTo: 2 },
  { level: 2, venue: 'cellar', rules: '9ball', raceTo: 2 },
  { level: 3, venue: 'poolhall', rules: '8ball', raceTo: 3 },
  { level: 4, venue: 'beach', rules: '10ball', raceTo: 3 },
  { level: 5, venue: 'riverboat', rules: '8ball', raceTo: 3 },
  { level: 6, venue: 'club', rules: 'snooker6', raceTo: 2 },
  { level: 7, venue: 'vegas', rules: '9ball', raceTo: 4 },
  { level: 8, venue: 'penthouse', rules: 'snooker', raceTo: 1 },
];

/** Cloth colours. 'venue' uses the venue's own. */
export const CLOTHS = [
  { id: 'venue', name: 'Venue default' },
  { id: 'green', name: 'Tournament green', color: '#1d6e3c' },
  { id: 'blue', name: 'Electric blue', color: '#1d5fa8' },
  { id: 'red', name: 'Burgundy', color: '#86202f' },
  { id: 'teal', name: 'Teal', color: '#127a78' },
  { id: 'purple', name: 'Royal purple', color: '#4f2a86' },
  { id: 'black', name: 'Black', color: '#24262b' },
  { id: 'tan', name: 'Camel', color: '#a7824c' },
  { id: 'pink', name: 'Hot pink', color: '#c2337a' },
  { id: 'grey', name: 'Slate grey', color: '#4b5866' },
  { id: 'custom', name: 'Custom colour' },
];

/** Rail woods: base, dark, light and grain contrast. */
export const WOODS = {
  oak: { name: 'Golden oak', base: '#a8743c', dark: '#6b431d', light: '#d6a565', grain: 0.5 },
  walnut: { name: 'Walnut', base: '#5a3a22', dark: '#2e1c0f', light: '#86603e', grain: 0.55 },
  mahogany: { name: 'Mahogany', base: '#6d2a18', dark: '#3a120a', light: '#a14a2c', grain: 0.45 },
  cherry: { name: 'Cherry', base: '#8a3a22', dark: '#4e1c0e', light: '#bd6a45', grain: 0.45 },
  ebony: { name: 'Ebony', base: '#1c1716', dark: '#070505', light: '#3a302c', grain: 0.6 },
  bamboo: { name: 'Bamboo', base: '#c9a466', dark: '#8a6a34', light: '#ead095', grain: 0.35, bamboo: true },
  white: { name: 'White lacquer', base: '#e9e7e2', dark: '#b9b6ae', light: '#ffffff', grain: 0.04, lacquer: true },
  carbon: { name: 'Carbon fibre', base: '#26282c', dark: '#101114', light: '#4a4f57', grain: 0, carbon: true },
};

export const RAILS = [{ id: 'venue', name: 'Venue default' }, ...Object.entries(WOODS).map(([id, w]) => ({ id, name: w.name }))];

/** Ball sets. Colours for balls 1-8 (stripes reuse 1-7). */
export const BALLSETS = [
  { id: 'classic', name: 'Classic', colors: ['#f3c21c', '#1f4fc0', '#d42a1e', '#5b2c8f', '#f07a1a', '#12804a', '#7a1f1f', '#141414'], white: '#f8f4e8', ink: '#111' },
  { id: 'tv', name: 'TV tournament', colors: ['#ffd21a', '#1959d6', '#e3261b', '#e2509c', '#ff7d12', '#0f9a4f', '#7b4a2a', '#121212'], white: '#fbfbf7', ink: '#111' },
  { id: 'neon', name: 'Neon', colors: ['#ffe600', '#00b3ff', '#ff2d55', '#b84dff', '#ff8a00', '#00e676', '#ff5ec4', '#1a1a1a'], white: '#ffffff', ink: '#111' },
  { id: 'vintage', name: 'Vintage ivory', colors: ['#d9a93a', '#2e4a7a', '#a8362c', '#4e3561', '#c8692e', '#2f6045', '#6a2f2b', '#1c1c1c'], white: '#efe3c8', ink: '#2a1a10' },
];

export const CUEBALLS = [
  { id: 'plain', name: 'Plain' },
  { id: 'dots', name: 'Spotted (shows spin)' },
  { id: 'logo', name: 'Red logo' },
];

export const UK_COLOURS = { red: '#c8202c', yellow: '#f2c21b', black: '#141414' };
export const SNOOKER_BALLS = { red: '#b3141e', 2: '#f1c419', 3: '#1d7a3a', 4: '#6b3a1c', 5: '#1f4fae', 6: '#ec88a8', 7: '#121212' };

export const THEMES = [
  { id: 'classic', name: 'Baize', desc: 'Billiard green and brass' },
  { id: 'neon', name: 'Neon', desc: 'Pool hall after midnight' },
  { id: 'gold', name: 'Gilded', desc: 'Black lacquer and gold' },
  { id: 'ice', name: 'Ice', desc: 'Cool blue glass' },
  { id: 'crimson', name: 'Crimson', desc: 'Red leather and walnut' },
  { id: 'emerald', name: 'Club', desc: 'Leather and cream' },
  { id: 'paper', name: 'Ivory', desc: 'Light and calm' },
  { id: 'contrast', name: 'High contrast', desc: 'Maximum legibility' },
];

export const CUES = [
  { id: 'classic', name: 'Classic maple', shaft: '#e7cf9f', butt: '#3a1f12', inlay: '#e8d9b0', ring: '#c9ced6' },
  { id: 'ebony', name: 'Ebony & silver', shaft: '#efd9a8', butt: '#121010', inlay: '#c9ced6', ring: '#e9edf2' },
  { id: 'redwood', name: 'Red wood', shaft: '#ead09c', butt: '#7a1d12', inlay: '#f3c45c', ring: '#d9b45a' },
  { id: 'carbon', name: 'Carbon pro', shaft: '#2a2d33', butt: '#16181c', inlay: '#3ad0ff', ring: '#9aa3ad' },
  { id: 'ivory', name: 'Ivory inlay', shaft: '#f0dcae', butt: '#4a2a14', inlay: '#f8f0dc', ring: '#d8c08a' },
];

export const AVATARS = ['player', 'nina', 'mei', 'ollie', 'hank', 'jake', 'rose', 'sal', 'rouge', 'tony'];
