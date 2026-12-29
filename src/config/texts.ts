/** All visible text. Czech first, English second. Placeholders: {name}. */
export type Lang = 'cs' | 'en';
type T = Record<Lang, string>;
type L = Record<Lang, string[]>;

export const texts = {
  tagline: { cs: 'Kupuj jen to, co zvládneš.', en: 'Buy only what you can manage.' },
  loading: { cs: 'Leštím kočičí hlavy…', en: 'Polishing the cobbles…' },
  loadError: { cs: 'Hru se nepodařilo načíst. Zkus stránku obnovit.', en: 'The game could not load. Please refresh the page.' },
  gfxError: { cs: 'Tohle zařízení hru nezobrazí. Zavři ostatní aplikace a zkus to znovu.', en: 'This device cannot show the game. Close other apps and try again.' },
  gfxSaved: { cs: 'Obraz vypadl. Jedeme dál s lehčí grafikou.', en: 'The picture went out. Now with lighter graphics.' },
  retry: { cs: 'Zkusit znovu', en: 'Try again' },
  nick: { cs: 'Přezdívka', en: 'Nickname' },
  nickHint: { cs: 'Jak ti říkají?', en: 'What do they call you?' },
  driver: { cs: 'Kdo pojede', en: 'Who is driving' },
  rival: { cs: 'Soupeři', en: 'Rivals' },
  rivalAuto: { cs: 'Nejlepších pět', en: 'Top five' },
  rivalOff: { cs: 'Bez soupeřů', en: 'Ride alone' },
  start: { cs: 'Jedem!', en: "Let's roll!" },
  again: { cs: 'Závodit znovu', en: 'Race again' },
  menu: { cs: 'Menu', en: 'Menu' },
  board: { cs: 'Žebříček', en: 'Leaderboard' },
  boardEmpty: { cs: 'Zatím nikdo. Ideální chvíle.', en: 'Nobody yet. Perfect timing.' },
  boardLocal: { cs: 'Tvoje výsledky zůstávají jen v tomhle zařízení.', en: 'Your results stay on this device only.' },
  boardOffline: { cs: 'Bez připojení. Výsledek odešlu, až to půjde.', en: 'Offline. I will send your result later.' },
  bot: { cs: 'robot', en: 'bot' },
  you: { cs: 'ty', en: 'you' },
  challenge: { cs: 'Vyzvat kolegu', en: 'Challenge a colleague' },
  challengeText: { cs: 'Naskenuj kód nebo pošli odkaz. Soupeřem bude přesně tahle jízda.', en: 'Scan the code or send the link. The rival will be exactly this run.' },
  challengeWait: { cs: 'Jízda ještě není na serveru. Výzva půjde poslat, až se odešle.', en: 'This run is not on the server yet. You can send the challenge once it is uploaded.' },
  challenged: { cs: 'Výzva! Soupeř: {name}. Poraz tuhle jízdu.', en: 'Challenge! Rival: {name}. Beat this run.' },
  copy: { cs: 'Zkopírovat odkaz', en: 'Copy link' },
  copied: { cs: 'Zkopírováno', en: 'Copied' },
  close: { cs: 'Zavřít', en: 'Close' },
  replay: { cs: 'Přehrát největší karambol', en: 'Replay the biggest crash' },
  noCrash: { cs: 'Žádný karambol. Nuda, ale hezká.', en: 'No crash at all. Boring, but lovely.' },
  skip: { cs: 'Přeskočit', en: 'Skip' },
  settings: { cs: 'Nastavení', en: 'Settings' },
  quality: { cs: 'Kvalita obrazu', en: 'Picture quality' },
  qUltra: { cs: 'Ultra', en: 'Ultra' }, qHigh: { cs: 'Vysoká', en: 'High' }, qLight: { cs: 'Lehká', en: 'Light' }, qDev: { cs: 'Vývojová', en: 'Dev' },
  tilt: { cs: 'Zatáčet nakláněním telefonu', en: 'Steer by tilting the phone' },
  tiltDenied: { cs: 'Telefon nakláněním řídit nejde. Zkontroluj povolení pohybu v nastavení prohlížeče.', en: 'Tilt is not available. Check the motion permission in your browser settings.' },
  sound: { cs: 'Zvuk', en: 'Sound' }, mute: { cs: 'Vypnout zvuk', en: 'Mute' }, unmute: { cs: 'Zapnout zvuk', en: 'Unmute' },
  language: { cs: 'Jazyk', en: 'Language' },
  brake: { cs: 'Brzda', en: 'Brake' }, pan: { cs: 'Pánev', en: 'Pan' },
  quit: { cs: 'Ukončit jízdu', en: 'Quit race' },
  rotate: { cs: 'Otoč telefon na šířku', en: 'Turn your phone sideways' },
  helpKeys: { cs: 'Šipky nebo A/D zatáčí, mezerník brzdí, F máchne pánví', en: 'Arrows or A/D steer, Space brakes, F swings the pan' },
  helpTouch: { cs: 'Levým palcem zatáčej, pravým brzdi a mávej pánví', en: 'Left thumb steers, right thumb brakes and swings the pan' },
  helpPad: { cs: 'Páčka zatáčí, B brzdí, A máchne pánví', en: 'Stick steers, B brakes, A swings the pan' },
  cargo: { cs: 'Náklad', en: 'Cargo' }, kg: { cs: 'kg', en: 'kg' }, points: { cs: 'bodů', en: 'points' }, kmh: { cs: 'km/h', en: 'km/h' },
  stable: { cs: 'Drží', en: 'Steady' }, wobbly: { cs: 'Kymácí se', en: 'Wobbly' }, falling: { cs: 'Padá!', en: 'Falling!' },
  go: { cs: 'JEĎ!', en: 'GO!' },
  finish: { cs: 'CÍL', en: 'FINISH' },
  sGoods: { cs: 'Dovezené zboží', en: 'Goods delivered' }, sLate: { cs: 'Pozdní dodávka', en: 'Late delivery' }, sTime: { cs: 'Čas', en: 'Time' }, sHits: { cs: 'Zásahy pánví', en: 'Pan hits' }, sAir: { cs: 'Ve vzduchu', en: 'Air time' }, sPerfect: { cs: 'Nic neupadlo', en: 'Nothing dropped' }, sTotal: { cs: 'Celkem', en: 'Total' },
  rank: { cs: 'místo', en: 'place' }, newBest: { cs: 'Osobní rekord', en: 'Personal best' },
  gapAhead: { cs: '{t} s za: {name}', en: '{t} s behind {name}' }, gapLead: { cs: '{t} s před: {name}', en: '{t} s ahead of {name}' },
  dnf: { cs: 'Do cíle dojel jen vozík', en: 'Only the cart made it' },
  screenTitle: { cs: 'Naskenuj a jeď', en: 'Scan and ride' }, screenSub: { cs: 'Bez instalace. Stačí přezdívka.', en: 'No install. Just a nickname.' }, screenBest: { cs: 'Nejlepší jízda', en: 'Best run' }, screenCrash: { cs: 'Karambol dne', en: 'Crash of the day' }, screenPodium: { cs: 'Stupně vítězů', en: 'Podium' },
  photoAvatar: { cs: 'podle fotky', en: 'from photo' },
  av_player: { cs: 'Hlavní řidič', en: 'Lead driver' }, av_default_m1: { cs: 'Karel', en: 'Karel' }, av_default_m2: { cs: 'Minh', en: 'Minh' }, av_default_m3: { cs: 'Děda Josef', en: 'Grandpa Josef' }, av_default_w1: { cs: 'Bára', en: 'Bára' }, av_default_w2: { cs: 'Amina', en: 'Amina' }, av_default_w3: { cs: 'Babi Jarmila', en: 'Granny Jarmila' },
  i_treadmill: { cs: 'Běžecký pás', en: 'Treadmill' }, i_teddy: { cs: 'Obří medvěd', en: 'Giant teddy' }, i_coffee: { cs: 'Kávovar', en: 'Coffee maker' }, i_vacuum: { cs: 'Vysavač', en: 'Vacuum cleaner' }, i_mower: { cs: 'Sekačka', en: 'Lawn mower' }, i_mixer: { cs: 'Kuchyňský robot', en: 'Stand mixer' }, i_grill: { cs: 'Gril', en: 'Grill' }, i_suitcase: { cs: 'Kufr', en: 'Suitcase' }, i_aircon: { cs: 'Klimatizace', en: 'Air conditioner' }, i_cooler: { cs: 'Chladicí box', en: 'Cool box' }, i_pc: { cs: 'Herní počítač', en: 'Gaming PC' }, i_chair: { cs: 'Herní křeslo', en: 'Gaming chair' }, i_gift: { cs: 'Obří dárek', en: 'Huge present' }, i_minitree: { cs: 'Stromeček', en: 'Christmas tree' },
  i_microwave: { cs: 'Mikrovlnka', en: 'Microwave' }, i_crt: { cs: 'Televize po babičce', en: "Grandma's TV" }, i_tv: { cs: 'Televize', en: 'TV' }, i_washer: { cs: 'Pračka', en: 'Washing machine' }, i_fridge: { cs: 'Lednice', en: 'Fridge' }, i_fridge2: { cs: 'Americká lednice', en: 'Double fridge' }, i_sofa: { cs: 'Gauč', en: 'Sofa' }, i_chesterfield: { cs: 'Kožená pohovka', en: 'Leather sofa' }, i_gramophone: { cs: 'Gramofon', en: 'Gramophone' },
} satisfies Record<string, T>;

export const lines = {
  collapse: { cs: ['Věž se rozhodla jinak.', 'Dobrý den, tady gravitace.', 'Dopravu zdarma máme. Bohužel všemi směry.', 'To byla spíš výstava než náklad.', 'Půlka města je právě zařízená.'], en: ['The tower had other plans.', 'Hello, this is gravity.', 'Free delivery. In every direction.', 'That was more exhibition than cargo.', 'You just furnished half the town.'] },
  crash: { cs: ['Vozík v pořádku. Důstojnost ne.', 'Let bez letenky.', 'Přistání: jedna hvězdička z pěti.', 'Zeď vyhrála na body.'], en: ['Cart fine. Dignity less so.', 'A flight without a ticket.', 'Landing: one star out of five.', 'The wall won on points.'] },
  steal: { cs: ['Hele, to bylo moje!', 'Slevu si vzal i s krabicí.', 'Zboží odešlo bez účtenky.'], en: ['Hey, that was mine!', 'There goes the discount, box included.', 'The goods left without a receipt.'] },
  hit: { cs: ['BONK!', 'Reklamace vyřízena.', 'Nepřilnavý povrch v praxi.', 'Servírováno!'], en: ['BONK!', 'Complaint resolved.', 'Non-stick, as advertised.', 'Served!'] },
  scammer: { cs: ['Pozor, chmaták!', 'Někdo jde pomoct s nákladem. Nechtěně.'], en: ['Watch out, a thief!', 'Someone wants to help with the cargo.'] },
  overtake: { cs: ['Předjíždíš: {name}. Zamávej!', '{name} právě studuje tvoje kolečka.', '{name}? Kdo je {name}?', 'Průjezd kolem: {name}. Účtenku posílám.'], en: ['Passing {name}. Wave!', '{name} can now study your wheels.', '{name}? Who is {name}?', 'Past {name}. Receipt to follow.'] },
  overtaken: { cs: ['{name} jede kolem. Bez blinkru.', '{name} tě právě objíždí, i s gaučem.', 'Kolem jede {name}. A už je pryč.'], en: ['{name} goes past. No indicator.', '{name} just passed you, sofa included.', 'That was {name}. Gone already.'] },
  jump: { cs: ['Vozík má křídla!', 'Pojištění letadla v ceně nemáme.', 'Hezký výhled!'], en: ['The cart has wings!', 'Aircraft insurance not included.', 'Lovely view!'] },
  heavy: { cs: ['Kolečka začínají mluvit sprostě.', 'Ještě gauč a potřebuješ řidičák na kamion.'], en: ['The wheels are starting to swear.', 'One more sofa and you need a truck licence.'] },
  /* one pair of jokes for the start of every month */
  m0: { cs: ['Letos budu cvičit. Pás už mám ve vozíku.', 'Nový rok, nový náklad.'], en: ['This year I will exercise. Treadmill first.', 'New year, new cargo.'] },
  m1: { cs: ['Láska prochází kávovarem.', 'Medvěd je větší než byt. Romantika.'], en: ['The way to the heart is a coffee maker.', 'The bear is bigger than the flat. Romance.'] },
  m2: { cs: ['Jarní úklid. Začneme nákupem.', 'Vysavač uklidí. Snad i sám sebe.'], en: ['Spring cleaning starts with shopping.', 'A vacuum cleaner. Now it only needs a volunteer.'] },
  m3: { cs: ['Pozor na vejce. Jsou v akci.', 'Zajíc má přednost zprava.'], en: ['Mind the eggs. They are on offer.', 'The bunny has right of way.'] },
  m4: { cs: ['Sekačka zdarma nejezdí. Dolů ale ano.', 'Pod rozkvetlou třešní líbat. Ne bourat.'], en: ['A mower does not drive itself. Downhill it does.', 'Kiss under the cherry tree. Do not crash into it.'] },
  m5: { cs: ['Gril, lednice, a kdo to ponese?', 'Léto je tady. Brzdy ne.'], en: ['Grill, fridge, and who carries it?', 'Summer is here. The brakes are not.'] },
  m6: { cs: ['Kufr je sbalený. Hlavně klimatizací.', 'Moře nemáme. Schody ano.'], en: ['The suitcase is packed. Mostly with air con.', 'No sea here. We do have stairs.'] },
  m7: { cs: ['Do stanu se lednice vejde. Lidi už ne.', 'Příroda! A v ní zásuvka.'], en: ['The fridge fits in the tent. People do not.', 'Nature! With a socket.'] },
  m8: { cs: ['Počítač na učení. Jasně.', 'Aktovky ven, autobus vlevo stojí.'], en: ['A computer for homework. Sure.', 'Back to school. Mind the bus.'] },
  m9: { cs: ['Listí klouže. Gauč taky.', 'Dýni nechceš. Gauč chceš.'], en: ['Leaves are slippery. So is the sofa.', 'Skip the pumpkin. Take the sofa.'] },
  m10: { cs: ['Black Friday: sleva na všechno, i na rozum.', 'Druhá televize? Ta první byla letní.'], en: ['Black Friday: big cuts, mostly in common sense.', 'A second TV? The first one was for summer.'] },
  m11: { cs: ['Ježíšek jede. A nebrzdí.', 'Poslední dárky a domů!'], en: ['Santa has no brakes either.', 'Last presents, then home!'] },
  endEmpty: { cs: ['Rychlý jako vítr. A stejně prázdný.', 'Krásná projížďka. A co mělo být ve vozíku?'], en: ['Fast as the wind. And just as empty.', 'Lovely ride. What were you carrying again?'] },
  endLost: { cs: ['Největší nákup dne. Leží u mostu.', 'Všechno bylo tvoje. Skoro až do cíle.', 'Město děkuje za nové vybavení.'], en: ['The biggest haul of the day. It is by the bridge.', 'You had it all. Almost to the finish.', 'The town thanks you for the furniture.'] },
  endGood: { cs: ['Tak akorát. Jako od babičky.', 'Dovezeno, neporušeno, frajersky.', 'Koupil jsi jen to, co zvládneš. Respekt.'], en: ['Just right.', 'Delivered, undamaged, with style.', 'You bought only what you can manage. Respect.'] },
  endSlow: { cs: ['Dojelo všechno. I zpráva, že už je zítra.', 'Zboží dorazilo. Zákazník mezitím odrostl.'], en: ['Everything arrived. So did tomorrow.', 'The goods arrived. The customer has grown up since.'] },
} satisfies Record<string, L>;

export type TextKey = keyof typeof texts;
export type LineKey = keyof typeof lines;
let lang: Lang = 'cs';
export const setLang = (l: Lang) => { lang = l; };
export const getLang = () => lang;
const fill = (s: string, p?: Record<string, string | number>) => (p ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k] ?? '')) : s);
export const t = (k: TextKey, p?: Record<string, string | number>) => fill(texts[k][lang], p);
const lastLine: Partial<Record<LineKey, number>> = {};
/** A random line, never the same twice in a row. */
export function line(k: LineKey, p?: Record<string, string | number>) { const a = lines[k][lang]; let i = Math.floor(Math.random() * a.length); if (a.length > 1 && i === lastLine[k]) i = (i + 1) % a.length; lastLine[k] = i; return fill(a[i], p); }
export const num = (v: number) => new Intl.NumberFormat(lang === 'cs' ? 'cs-CZ' : 'en-GB').format(v);
export const secs = (v: number, d = 1) => new Intl.NumberFormat(lang === 'cs' ? 'cs-CZ' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
