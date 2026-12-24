// PoolnSnooker – catalogue data shared by the screens and the renderer.
// The server has the same ids (internal/game/catalog.go); a test checks them.

import { N_ } from './i18n.js';

export const DIFFICULTIES = [
  { id: 'superEasy', name: N_('Super Easy'), short: N_('S.Easy'), desc: N_('A friendly beginner who misses a lot. Full aiming guide with both ball paths.') },
  { id: 'easy', name: N_('Easy'), short: N_('Easy'), desc: N_('Pots the easy ones. Long aiming guide with the object ball path.') },
  { id: 'normal', name: N_('Normal'), short: N_('Normal'), desc: N_('A solid club player who plays some position and safeties.') },
  { id: 'hard', name: N_('Hard'), short: N_('Hard'), desc: N_('Strong potter with real position play. Guide shows the first contact only.') },
  { id: 'superHard', name: N_('Super Hard'), short: N_('S.Hard'), desc: N_('Rarely misses, plans ahead, plays tight safeties. Short guide.') },
  { id: 'insane', name: N_('Insane'), short: N_('Insane'), desc: N_('A machine. Break-and-runs and century breaks. Barely any guide.') },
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
  { id: 'pub', name: N_('The Red Lion'), place: N_('An English pub'), music: 'saloon', cloth: '#1f6b3f', wood: 'oak', pockets: 'leather', opponent: 'reg', light: '#ffd9a0',
    desc: N_('Pints, a crackling fire and a coin-op table in the back room of a London local.') },
  { id: 'cellar', name: N_('The Cellar'), place: N_('Under the old town'), music: 'cellar', cloth: '#7a1d2b', wood: 'walnut', pockets: 'brass', opponent: 'vik', light: '#ffb867',
    desc: N_('Stone vaults, oak barrels and candlelight. Mind your head on the way down.') },
  { id: 'poolhall', name: N_('Downtown Pool Hall'), place: N_('A smoky city hall'), music: 'speakeasy', cloth: '#1c5a8c', wood: 'mahogany', pockets: 'chrome', opponent: 'zara', light: '#f4f0ff',
    desc: N_('Rows of tables under green shades, neon in the windows and a jukebox that never sleeps.') },
  { id: 'beach', name: N_('Tiki Beach Bar'), place: N_('On the sand at sunset'), music: 'menu', cloth: '#1aa39a', wood: 'bamboo', pockets: 'rattan', opponent: 'ollie', light: '#ffe0b0',
    desc: N_('Bamboo, tiki torches and the surf rolling in under a tangerine sky.') },
  { id: 'riverboat', name: N_('Mississippi Riverboat'), place: N_('A paddle steamer salon'), music: 'riverboat', cloth: '#2b7a4b', wood: 'cherry', pockets: 'brass', opponent: 'doc', light: '#ffd49a',
    desc: N_('Brass lamps, teak decks and the moonlit river sliding past the portholes.') },
  { id: 'club', name: N_('The Crucible Club'), place: N_('A gentlemen\'s snooker club'), music: 'montecarlo', cloth: '#1a7a3c', wood: 'mahogany', pockets: 'leather', opponent: 'duke', light: '#fff3dc',
    desc: N_('Oak panelling, leather armchairs and a hush you could cut with a cue.') },
  { id: 'vegas', name: N_('Las Vegas'), place: N_('A casino on the Strip'), music: 'vegas', cloth: '#8c1a2a', wood: 'ebony', pockets: 'gold', opponent: 'lou', light: '#ffe6b0',
    desc: N_('Slot machines, neon and a high-stakes table in the middle of the casino floor.') },
  { id: 'penthouse', name: N_('Skyline Penthouse'), place: N_('Sixty floors up'), music: 'penthouse', cloth: '#3a3550', wood: 'white', pockets: 'chrome', opponent: 'ice', light: '#e8f2ff',
    desc: N_('Floor-to-ceiling glass, marble and the city glittering all the way to the horizon.') },
];

export function venue(id) { return VENUES.find((v) => v.id === id) || VENUES[0]; }

export const OPPONENTS = {
  reg: { name: 'Reg Pottinger', avatar: 'prof', aggression: 0.35, flair: 0.3, bio: N_('Retired schoolmaster. Has played the same table since 1974.'),
    quips: { pot: [N_('Splendid.'), N_('Down she goes.'), N_('Textbook, that.')], miss: [N_('Oh, bother.'), N_('Rather unlucky.'), N_('Dear me.')], foul: [N_('How careless of me.')], win: [N_('Another pint?')], lose: [N_('Well played, young one.')], player: [N_('Good shot!'), N_('Not bad at all.')] } },
  vik: { name: 'Viktor "The Bear"', avatar: 'vik', aggression: 0.75, flair: 0.4, bio: N_('Hits the balls like they owe him money.'),
    quips: { pot: [N_('Hah!'), N_('Like that.'), N_('Easy.')], miss: [N_('Pfff.'), N_('Table is crooked.')], foul: [N_('Bah!')], win: [N_('Again. Now.')], lose: [N_('Next time, I win.')], player: [N_('Lucky.'), N_('Hm. Good.')] } },
  zara: { name: 'Zara Quick', avatar: 'zara', aggression: 0.8, flair: 0.8, bio: N_('Hustles the downtown halls. Plays fast, talks faster.'),
    quips: { pot: [N_('Too easy.'), N_('Watch and learn.'), N_('Boom.')], miss: [N_('Whatever.'), N_('Meant that.')], foul: [N_('Ugh, seriously?')], win: [N_('Pay up.')], lose: [N_('Rematch. Double or nothing.')], player: [N_('Okay, okay.'), N_('Not bad, rookie.')] } },
  ollie: { name: 'Surfer Ollie', avatar: 'ollie', aggression: 0.6, flair: 0.9, bio: N_('Plays between waves. Never wears shoes.'),
    quips: { pot: [N_('Gnarly!'), N_('Sweet as.'), N_('Ride the wave!')], miss: [N_('Wipeout…'), N_('Bummer.')], foul: [N_('Oops, dude.')], win: [N_('Stoked!')], lose: [N_('Respect, bro.')], player: [N_('Rad shot!'), N_('Whoa, nice.')] } },
  doc: { name: 'Doc Holloway', avatar: 'doc', aggression: 0.45, flair: 0.5, bio: N_('River gambler. Never plays without a wager.'),
    quips: { pot: [N_('I\'m your huckleberry.'), N_('Right on the money.')], miss: [N_('Shame.'), N_('The river giveth…')], foul: [N_('My mistake.')], win: [N_('Pleasure doing business.')], lose: [N_('A fine game, friend.')], player: [N_('Fine shooting.'), N_('You play like a riverboat man.')] } },
  duke: { name: 'The Duke', avatar: 'duke', aggression: 0.25, flair: 0.35, bio: N_('Club president. Safety first, safety second.'),
    quips: { pot: [N_('Quite.'), N_('As intended.'), N_('Splendid.')], miss: [N_('How vexing.'), N_('Unfortunate.')], foul: [N_('I do apologise.')], win: [N_('Good game, old sport.')], lose: [N_('Jolly well played.')], player: [N_('Bravo.'), N_('Well struck.')] } },
  lou: { name: 'Lucky Lou', avatar: 'lou', aggression: 0.7, flair: 0.7, bio: N_('Lives on luck and free buffets.'),
    quips: { pot: [N_('Jackpot!'), N_('Lady luck!'), N_('Ka-ching!')], miss: [N_('Snake eyes…'), N_('House always wins, huh?')], foul: [N_('Aw, nuts.')], win: [N_('Drinks are on you!')], lose: [N_('Luck ran out.')], player: [N_('Nice roll!'), N_('You\'re on a streak!')] } },
  ice: { name: 'The Ice Queen', avatar: 'ice', aggression: 0.5, flair: 0.2, bio: N_('Has never been seen to smile. Or to miss.'),
    quips: { pot: ['…', N_('Naturally.'), N_('Precise.')], miss: [N_('Interesting.'), '…'], foul: [N_('Hm.')], win: [N_('Predictable.')], lose: [N_('Impressive.')], player: [N_('Adequate.'), N_('Hm. Good.')] } },
  rouge: { name: 'Madame Rouge', avatar: 'rouge', aggression: 0.55, flair: 0.8, bio: N_('Plays in evening gloves.'), quips: { pot: [N_('Magnifique.'), N_('Voilà.')], miss: [N_('Quel dommage.')], foul: [N_('Pardon.')], win: [N_('Merci, chéri.')], lose: [N_('Bravo.')], player: [N_('Très bien!')] } },
  tony: { name: 'Big Tony', avatar: 'tony', aggression: 0.85, flair: 0.4, bio: N_('Owns the place. And possibly you.'), quips: { pot: [N_('Fuggedaboutit.'), N_('That\'s how it\'s done.')], miss: [N_('Who moved the table?')], foul: [N_('That didn\'t happen.')], win: [N_('You owe me.')], lose: [N_('We\'ll talk later.')], player: [N_('Nice. Too nice.')] } },
  jake: { name: 'Cowboy Jake', avatar: 'jake', aggression: 0.7, flair: 0.6, bio: N_('Plays with his hat on. Always.'), quips: { pot: [N_('Yee-haw!'), N_('Bullseye.')], miss: [N_('Dagnabbit.')], foul: [N_('Well, shoot.')], win: [N_('Saddle up.')], lose: [N_('Good game, partner.')], player: [N_('Mighty fine.')] } },
  rose: { name: 'Grandma Rose', avatar: 'rose', aggression: 0.3, flair: 0.5, bio: N_('Sixty years at the table and sharp as a tack.'), quips: { pot: [N_('There we go, dear.'), N_('Lovely.')], miss: [N_('My glasses…')], foul: [N_('Silly me.')], win: [N_('Tea, anyone?')], lose: [N_('Well done, sweetie.')], player: [N_('What a clever shot!')] } },
  mei: { name: 'Mei Lin', avatar: 'mei', aggression: 0.6, flair: 0.6, bio: N_('National champion. Twice.'), quips: { pot: [N_('Good.'), N_('Next.')], miss: [N_('Hmm.')], foul: [N_('Careless.')], win: [N_('Thank you for the game.')], lose: [N_('You played very well.')], player: [N_('Nice shot.')] } },
  sal: { name: 'Sal the Chef', avatar: 'sal', aggression: 0.65, flair: 0.75, bio: N_('Plays with a towel over the shoulder.'), quips: { pot: [N_('Perfetto!'), N_('Mamma mia!')], miss: [N_('Overcooked.')], foul: [N_('Ay!')], win: [N_('Mangia!')], lose: [N_('Bravissimo.')], player: [N_('Bellissimo!')] } },
  hank: { name: 'Hank the Tank', avatar: 'hank', aggression: 0.95, flair: 0.3, bio: N_('Break speed: yes.'), quips: { pot: [N_('BOOM!'), N_('Smashed it.')], miss: [N_('Argh.')], foul: [N_('Whatever.')], win: [N_('Too strong.')], lose: [N_('Good game.')], player: [N_('Huh. Nice.')] } },
  nina: { name: 'Nina Nines', avatar: 'nina', aggression: 0.55, flair: 0.65, bio: N_('Lives and breathes 9-ball.'), quips: { pot: [N_('Nine lives.'), N_('Smooth.')], miss: [N_('Close.')], foul: [N_('Hmph.')], win: [N_('Rack \'em.')], lose: [N_('Well earned.')], player: [N_('Sweet shot.')] } },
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
  { id: 'venue', name: N_('Venue default') },
  { id: 'green', name: N_('Tournament green'), color: '#1d6e3c' },
  { id: 'blue', name: N_('Electric blue'), color: '#1d5fa8' },
  { id: 'red', name: N_('Burgundy'), color: '#86202f' },
  { id: 'teal', name: N_('Teal'), color: '#127a78' },
  { id: 'purple', name: N_('Royal purple'), color: '#4f2a86' },
  { id: 'black', name: N_('Black'), color: '#24262b' },
  { id: 'tan', name: N_('Camel'), color: '#a7824c' },
  { id: 'pink', name: N_('Hot pink'), color: '#c2337a' },
  { id: 'grey', name: N_('Slate grey'), color: '#4b5866' },
  { id: 'custom', name: N_('Custom colour') },
];

/** Rail woods: base, dark, light and grain contrast. */
export const WOODS = {
  oak: { name: N_('Golden oak'), base: '#a8743c', dark: '#6b431d', light: '#d6a565', grain: 0.5 },
  walnut: { name: N_('Walnut'), base: '#5a3a22', dark: '#2e1c0f', light: '#86603e', grain: 0.55 },
  mahogany: { name: N_('Mahogany'), base: '#6d2a18', dark: '#3a120a', light: '#a14a2c', grain: 0.45 },
  cherry: { name: N_('Cherry'), base: '#8a3a22', dark: '#4e1c0e', light: '#bd6a45', grain: 0.45 },
  ebony: { name: N_('Ebony'), base: '#1c1716', dark: '#070505', light: '#3a302c', grain: 0.6 },
  bamboo: { name: N_('Bamboo'), base: '#c9a466', dark: '#8a6a34', light: '#ead095', grain: 0.35, bamboo: true },
  white: { name: N_('White lacquer'), base: '#e9e7e2', dark: '#b9b6ae', light: '#ffffff', grain: 0.04, lacquer: true },
  carbon: { name: N_('Carbon fibre'), base: '#26282c', dark: '#101114', light: '#4a4f57', grain: 0, carbon: true },
};

export const RAILS = [{ id: 'venue', name: N_('Venue default') }, ...Object.entries(WOODS).map(([id, w]) => ({ id, name: w.name }))];

/** Ball sets. Colours for balls 1-8 (stripes reuse 1-7). */
export const BALLSETS = [
  { id: 'classic', name: N_('Classic'), colors: ['#f3c21c', '#1f4fc0', '#d42a1e', '#5b2c8f', '#f07a1a', '#12804a', '#7a1f1f', '#141414'], white: '#f8f4e8', ink: '#111' },
  { id: 'tv', name: N_('TV tournament'), colors: ['#ffd21a', '#1959d6', '#e3261b', '#e2509c', '#ff7d12', '#0f9a4f', '#7b4a2a', '#121212'], white: '#fbfbf7', ink: '#111' },
  { id: 'neon', name: N_('Neon'), colors: ['#ffe600', '#00b3ff', '#ff2d55', '#b84dff', '#ff8a00', '#00e676', '#ff5ec4', '#1a1a1a'], white: '#ffffff', ink: '#111' },
  { id: 'vintage', name: N_('Vintage ivory'), colors: ['#d9a93a', '#2e4a7a', '#a8362c', '#4e3561', '#c8692e', '#2f6045', '#6a2f2b', '#1c1c1c'], white: '#efe3c8', ink: '#2a1a10' },
];

export const CUEBALLS = [
  { id: 'plain', name: N_('Plain') },
  { id: 'dots', name: N_('Spotted (shows spin)') },
  { id: 'logo', name: N_('Red logo') },
];

export const UK_COLOURS = { red: '#c8202c', yellow: '#f2c21b', black: '#141414' };
export const SNOOKER_BALLS = { red: '#b3141e', 2: '#f1c419', 3: '#1d7a3a', 4: '#6b3a1c', 5: '#1f4fae', 6: '#ec88a8', 7: '#121212' };

export const THEMES = [
  { id: 'classic', name: N_('Baize'), desc: N_('Billiard green and brass') },
  { id: 'neon', name: N_('Neon'), desc: N_('Pool hall after midnight') },
  { id: 'gold', name: N_('Gilded'), desc: N_('Black lacquer and gold') },
  { id: 'ice', name: N_('Ice'), desc: N_('Cool blue glass') },
  { id: 'crimson', name: N_('Crimson'), desc: N_('Red leather and walnut') },
  { id: 'emerald', name: N_('Club'), desc: N_('Leather and cream') },
  { id: 'paper', name: N_('Ivory'), desc: N_('Light and calm') },
  { id: 'contrast', name: N_('High contrast'), desc: N_('Maximum legibility') },
];

export const CUES = [
  { id: 'classic', name: N_('Classic maple'), shaft: '#e7cf9f', butt: '#3a1f12', inlay: '#e8d9b0', ring: '#c9ced6' },
  { id: 'ebony', name: N_('Ebony & silver'), shaft: '#efd9a8', butt: '#121010', inlay: '#c9ced6', ring: '#e9edf2' },
  { id: 'redwood', name: N_('Red wood'), shaft: '#ead09c', butt: '#7a1d12', inlay: '#f3c45c', ring: '#d9b45a' },
  { id: 'carbon', name: N_('Carbon pro'), shaft: '#2a2d33', butt: '#16181c', inlay: '#3ad0ff', ring: '#9aa3ad' },
  { id: 'ivory', name: N_('Ivory inlay'), shaft: '#f0dcae', butt: '#4a2a14', inlay: '#f8f0dc', ring: '#d8c08a' },
];

export const AVATARS = ['player', 'nina', 'mei', 'ollie', 'hank', 'jake', 'rose', 'sal', 'rouge', 'tony'];
