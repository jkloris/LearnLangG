import type { CastlePackInput } from '@sprachzoo/core';

/**
 * What the land offers without a fight: conversations that open a village's
 * trade, what villages swap, and the old texts found in ruins.
 */

type World = CastlePackInput['world'];

const line = (de: string, en: string, ...replies: string[]) => ({ says: { de, en }, replies });
const opt = (en: string, de: string) => ({ en, de });

/** The fitting reply stands first; the game shuffles them. */
export const talks: World['talks'] = [
  {
    id: 'a2-who',
    level: 'A2',
    items: ['ware', 'strasse'],
    lines: [
      line(
        'Guten Tag! Woher kommt ihr?',
        'Good day! Where do you come from?',
        'Wir kommen aus der Burg im Tal.',
        'Wir gehen morgen nach Hause.',
        'Ja, das Wetter ist schön.',
      ),
      line(
        'Und was wollt ihr von uns?',
        'And what do you want from us?',
        'Wir möchten Waren mit euch tauschen.',
        'Das Dorf ist sehr klein.',
        'Nein danke, ich bin satt.',
      ),
      line(
        'Wann kommt euer Wagen?',
        'When does your cart come?',
        'Er kommt jeden Tag über die Straße.',
        'Er ist aus Holz.',
        'Er kommt aus dem Norden.',
      ),
    ],
  },
  {
    id: 'a2-help',
    level: 'A2',
    items: ['handel', 'strasse'],
    lines: [
      line(
        'Willkommen in unserem Dorf! Wie können wir euch helfen?',
        'Welcome to our village! How can we help you?',
        'Wir möchten gern mit euch handeln.',
        'Wir haben gestern geholfen.',
        'Danke, es geht ihm gut.',
      ),
      line(
        'Ist die Straße sicher?',
        'Is the road safe?',
        'Ja, unsere Soldaten schützen sie.',
        'Ja, sie hat keinen Namen.',
        'Nein, wir haben keinen Hunger.',
      ),
      line(
        'Gut! Sollen wir heute anfangen?',
        'Good! Shall we start today?',
        'Ja, gern! Wir schicken gleich einen Wagen.',
        'Ja, der Anfang war sehr lang.',
        'Nein, wir haben schon gegessen.',
      ),
    ],
  },
  {
    id: 'b1-free',
    level: 'B1',
    items: ['handel', 'raeuber'],
    lines: [
      line(
        'Man sagt, dass eure Burg jedes Jahr größer wird. Wollt ihr auch unser Dorf haben?',
        'They say your castle gets bigger every year. Do you want our village too?',
        'Nein, wir wollen nur handeln. Euer Dorf bleibt frei.',
        'Ja, das Dorf haben wir gestern verkauft.',
        'Nein, jedes Jahr ist der Winter kalt.',
      ),
      line(
        'Im Winter haben wir oft zu wenig. Was passiert, wenn wir einmal nichts liefern können?',
        'In winter we often have too little. What happens if we can’t deliver anything one day?',
        'Dann warten wir, bis ihr wieder genug habt.',
        'Dann war der Sommer leider zu kurz.',
        'Weil wir auch im Winter liefern.',
      ),
      line(
        'Und wer bezahlt, wenn Räuber den Wagen überfallen?',
        'And who pays if robbers attack the cart?',
        'Auf der Straße sind wir verantwortlich, also bezahlen wir.',
        'Die Räuber haben den Wagen noch nie gesehen.',
        'Der Wagen fährt schneller, wenn er leer ist.',
      ),
    ],
  },
  {
    id: 'b1-trust',
    level: 'B1',
    items: ['haendler', 'ware'],
    lines: [
      line(
        'Der letzte Händler hat uns schlechte Ware verkauft. Warum sollten wir euch glauben?',
        'The last merchant sold us bad goods. Why should we believe you?',
        'Das tut uns leid. Bei uns dürft ihr die Ware vorher prüfen.',
        'Weil der Händler so gern reist.',
        'Ihr solltet morgens früher aufstehen.',
      ),
      line(
        'Das klingt gut. Worüber möchtet ihr noch sprechen?',
        'That sounds good. What else would you like to talk about?',
        'Über die Menge: Wie viel könnt ihr uns jeden Tag geben?',
        'Auf die Straße, die zum Dorf führt.',
        'Mit dem Bauern, der dort drüben wohnt.',
      ),
      line(
        'So viel, wie auf einen Wagen passt. Seid ihr einverstanden?',
        'As much as fits on one cart. Do you agree?',
        'Ja, damit sind wir einverstanden.',
        'Ja, der Wagen passt durch das Tor.',
        'Nein, wir haben euch gut verstanden.',
      ),
    ],
  },
  {
    id: 'b2-other',
    level: 'B2',
    items: ['graf', 'strasse', 'handel'],
    lines: [
      line(
        'Angenommen, ein anderer Graf böte uns mehr. Was würdet ihr dann tun?',
        'Suppose another count offered us more. What would you do then?',
        'Wir würden unser Angebot verbessern, statt euch zu drohen.',
        'Wir hätten mehr geboten, wenn es geregnet hätte.',
        'Der andere Graf ist bereits abgereist.',
      ),
      line(
        'Das höre ich gern. Allerdings müsste sich jemand um die Straße kümmern.',
        'I am glad to hear that. Someone would have to look after the road, though.',
        'Das übernehmen unsere Leute, darauf könnt ihr euch verlassen.',
        'Die Straße hat sich nie um uns gekümmert.',
        'Darüber haben wir uns damals sehr gefreut.',
      ),
      line(
        'Dann steht dem Handel wohl nichts mehr im Weg.',
        'Then nothing seems to stand in the way of our trade any more.',
        'Das freut uns. Auf gute Zusammenarbeit!',
        'Doch, im Winter ist der Weg besonders lang.',
        'Dann nehmen wir eben einen anderen Weg.',
      ),
    ],
  },
  {
    id: 'b2-war',
    level: 'B2',
    items: ['soldat', 'handel'],
    lines: [
      line(
        'Seit dem Krieg trauen wir niemandem, der bewaffnet kommt.',
        'Since the war we have trusted nobody who comes armed.',
        'Das verstehen wir. Deshalb bleiben unsere Soldaten vor dem Dorf.',
        'Unsere Soldaten haben damals niemanden getroffen.',
        'Wir trauen uns nicht, den Krieg zu vergessen.',
      ),
      line(
        'Und was hätten wir davon, wenn wir mit euch handelten?',
        'And what would we get out of it if we traded with you?',
        'Ihr bekämt, was euch fehlt, und würdet los, was ihr zu viel habt.',
        'Davon hätten wir schon vor Jahren hören müssen.',
        'Ihr hättet besser geschwiegen.',
      ),
      line(
        'Einverstanden, sofern ihr euch an die Abmachung haltet.',
        'Agreed, provided you keep to the agreement.',
        'Selbstverständlich, wir halten unser Wort.',
        'Wir halten erst an der nächsten Brücke.',
        'Die Abmachung ist leider nicht haltbar genug.',
      ),
    ],
  },
];

const swap = (wants: string, n: number, gives: string, m: number): World['offers'][number] => ({
  id: `${wants}-${gives}`,
  wants: { good: wants, amount: n },
  gives: { good: gives, amount: m },
});

export const offers: World['offers'] = [
  swap('brot', 6, 'eisen', 4),
  swap('holz', 8, 'eisen', 4),
  swap('stein', 6, 'bogen', 3),
  swap('getreide', 8, 'schwert', 2),
  swap('brot', 5, 'gold', 6),
  swap('getreide', 6, 'wissen', 1),
  swap('eisen', 3, 'brot', 8),
];

export const scrolls: World['scrolls'] = [
  {
    id: 'a2-gold',
    level: 'A2',
    text: {
      de: 'Ich habe unser Gold im Keller unter dem Turm versteckt. Nur mein Sohn weiß es.',
      en: 'I have hidden our gold in the cellar under the tower. Only my son knows.',
    },
    items: ['gold', 'turm'],
    question: { de: 'Wo ist das Gold?', en: 'Where is the gold?' },
    options: [
      opt('On the roof of the tower', 'Auf dem Dach des Turms'),
      opt('In the cellar under the tower', 'Im Keller unter dem Turm'),
      opt('In the son’s house', 'Im Haus des Sohnes'),
    ],
    answer: 1,
    gives: { gold: 12 },
  },
  {
    id: 'a2-year',
    level: 'A2',
    text: {
      de: 'Im Frühling arbeiten wir auf dem Feld, und im Sommer ernten wir. Im Herbst bringen wir das Getreide zur Mühle. Im Winter ruhen wir.',
      en: 'In spring we work in the field, and in summer we harvest. In autumn we bring the grain to the mill. In winter we rest.',
    },
    items: ['getreide', 'muehle', 'ernten'],
    question: { de: 'Was machen die Leute im Herbst?', en: 'What do the people do in autumn?' },
    options: [
      opt('They harvest', 'Sie ernten'),
      opt('They rest', 'Sie ruhen'),
      opt('They bring the grain to the mill', 'Sie bringen das Getreide zur Mühle'),
    ],
    answer: 2,
    gives: { wissen: 4 },
  },
  {
    id: 'a2-way',
    level: 'A2',
    text: {
      de: 'Der Weg ist weit. Geh zuerst durch den Wald und dann immer am Wasser entlang. Dort steht eine andere Burg.',
      en: 'It is a long way. First go through the forest and then always along the water. Another castle stands there.',
    },
    items: ['weg', 'wald', 'burg'],
    question: { de: 'Was findet man am Wasser?', en: 'What do you find by the water?' },
    options: [
      opt('Another castle', 'Eine andere Burg'),
      opt('A forest', 'Einen Wald'),
      opt('A mill', 'Eine Mühle'),
    ],
    answer: 0,
    clue: true,
  },
  {
    id: 'b1-well',
    level: 'B1',
    text: {
      de: 'Als die Räuber kamen, haben wir das Eisen in den Brunnen geworfen, damit sie es nicht finden. Seitdem hat niemand danach gesucht.',
      en: 'When the robbers came, we threw the iron into the well so that they would not find it. Nobody has looked for it since.',
    },
    items: ['raeuber', 'eisen'],
    question: { de: 'Warum liegt das Eisen im Brunnen?', en: 'Why is the iron in the well?' },
    options: [
      opt('The robbers threw it in', 'Die Räuber haben es hineingeworfen'),
      opt('Nobody needed it any more', 'Niemand brauchte es mehr'),
      opt('It was hidden from the robbers', 'Es wurde vor den Räubern versteckt'),
    ],
    answer: 2,
    gives: { eisen: 10 },
  },
  {
    id: 'b1-ground',
    level: 'B1',
    text: {
      de: 'Wer eine Mauer bauen will, soll zuerst den Boden prüfen. Auf nassem Boden hält auch der beste Stein nicht lange.',
      en: 'Whoever wants to build a wall should check the ground first. On wet ground even the best stone does not last long.',
    },
    items: ['mauer', 'stein', 'bauen'],
    question: { de: 'Worauf kommt es zuerst an?', en: 'What matters first?' },
    options: [
      opt('On firm ground', 'Auf festen Boden'),
      opt('On the best stone', 'Auf den besten Stein'),
      opt('On enough water', 'Auf genug Wasser'),
    ],
    answer: 0,
    gives: { wissen: 6 },
  },
  {
    id: 'b1-letter',
    level: 'B1',
    text: {
      de: 'Liebe Mutter, morgen ziehen wir weiter. Hinter den Hügeln soll es eine Burg geben, in der man noch Arbeit findet. Ich schreibe dir, sobald wir dort sind.',
      en: 'Dear mother, tomorrow we move on. Behind the hills there is said to be a castle where one can still find work. I will write to you as soon as we are there.',
    },
    items: ['huegel', 'burg', 'brief'],
    question: { de: 'Warum geht der Schreiber zu der Burg?', en: 'Why does the writer go there?' },
    options: [
      opt('The mother lives there', 'Die Mutter wohnt dort'),
      opt('To look for work', 'Um Arbeit zu suchen'),
      opt('To fight for it', 'Um für sie zu kämpfen'),
    ],
    answer: 1,
    clue: true,
  },
  {
    id: 'b2-treasure',
    level: 'B2',
    text: {
      de: 'Sollte dieser Brief je gefunden werden, so wisse der Leser: Der Schatz wurde nicht, wie alle glauben, geraubt, sondern von mir selbst hinter dem Altar verborgen.',
      en: 'Should this letter ever be found, let the reader know: the treasure was not stolen, as everyone believes, but hidden behind the altar by myself.',
    },
    items: ['brief', 'kirche', 'gold'],
    question: { de: 'Was ist mit dem Schatz geschehen?', en: 'What happened to the treasure?' },
    options: [
      opt('Robbers took it', 'Räuber haben ihn mitgenommen'),
      opt('It was sold', 'Er wurde verkauft'),
      opt('The writer hid it', 'Der Schreiber hat ihn versteckt'),
    ],
    answer: 2,
    gives: { gold: 28 },
  },
  {
    id: 'b2-fall',
    level: 'B2',
    text: {
      de: 'Nicht an der Stärke der Feinde ging unsere Burg zugrunde, sondern daran, dass jeder auf den anderen wartete, statt selbst zu handeln.',
      en: 'It was not the strength of the enemies that ruined our castle, but that everyone waited for the others instead of acting themselves.',
    },
    items: ['feind', 'burg'],
    question: { de: 'Woran ging die Burg zugrunde?', en: 'What ruined the castle?' },
    options: [
      opt('Nobody acted', 'Niemand hat gehandelt'),
      opt('The enemies were too strong', 'Die Feinde waren zu stark'),
      opt('Trade stopped', 'Der Handel hörte auf'),
    ],
    answer: 0,
    gives: { wissen: 9 },
  },
  {
    id: 'b2-whisper',
    level: 'B2',
    text: {
      de: 'Obwohl man mir davon abgeraten hat, breche ich noch heute zu jener Burg auf, von der die Händler nur flüsternd sprechen.',
      en: 'Although I was advised against it, I am setting out this very day for that castle of which the merchants speak only in whispers.',
    },
    items: ['burg', 'haendler'],
    question: { de: 'Was hat der Schreiber vor?', en: 'What does the writer intend to do?' },
    options: [
      opt('To follow the merchants’ advice', 'Dem Rat der Händler zu folgen'),
      opt('To go to the castle in spite of the warnings', 'Trotz der Warnungen zur Burg zu gehen'),
      opt('To stay at home today', 'Heute zu Hause zu bleiben'),
    ],
    answer: 1,
    clue: true,
  },
];
