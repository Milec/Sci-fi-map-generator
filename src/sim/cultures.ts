import type { CultureId, GovernmentSubType, TongueStyle, WayKey } from '../types/galaxy';

/**
 * Cultures inspired by those of Earth. Each supplies real root words and personal names with their meanings,
 * and its own titles, kinds of nation, landmarks, and customs. None of them says anything about what a people
 * values or how strong it is: that comes from how the species evolved and what happens to it.
 *
 * Words are written `meaning:word`, or `meaning:word|stem` when the word changes inside a compound.
 */

/** Kinds of government that have titles of their own. Unions, companies, and shared minds use the plain ones. */
export type Role = 'crown' | 'state' | 'arms' | 'faith' | 'trade';
export const ROLE_OF: Partial<Record<GovernmentSubType, Role>> = {
  'Absolute Autocracy': 'crown', 'Electoral Empire': 'crown', 'Celestial Sultanate': 'crown',
  'Constitutional Republic': 'state', 'Elite Democracy': 'state', 'Executive Directorate': 'state',
  'Military Junta': 'arms', 'Theocratic Conclave': 'faith', 'Divine Mandate': 'faith', 'Plutocratic Council': 'trade',
};
/** What the title of a ruler comes to in English */
const RULER_RANK: Record<Role, [string, string]> = {
  crown: ['emperor', 'empress'], state: ['president', 'president'], arms: ['commander-in-chief', 'commander-in-chief'], faith: ['high priest', 'high priest'], trade: ['merchant prince', 'merchant princess'],
};

interface Source {
  label: string;
  /** Sounds for the words that are not listed */
  style: TongueStyle;
  words: string;
  /** Whether "red river" is said "river red" */
  after?: true;
  /** Vowel that joins the two halves of a compound, and the endings dropped to make room for it */
  link?: string;
  drop?: RegExp;
  /** `name=meaning`, separated by commas */
  men: string;
  women: string;
  family: {
    list?: string;
    /** Ending that turns the name of a parent into a family name */
    child?: string;
    /** Endings that turn a word into a family name */
    ends?: string;
    /** Family names made of two words, like the names of places */
    pair?: true;
  };
  /** Endings that turn a word into the name of a people */
  people: string;
  /** Titles of rulers, for each role; two forms are separated by a slash */
  rulers: Record<Role, string>;
  /** Titles from the largest division down to a single world */
  ranks: Record<Exclude<Role, 'trade'>, string>;
  nations: Record<Role, string>;
  /** Market, civic hall, palace, and fort */
  places: string;
  /** What a city has in place of an ordinary park, and what it is for */
  sight: [name: string, note: string];
  /** What years are counted from */
  eras: string[];
  /** One custom of each kind, by its position in the shared list */
  ways: Record<WayKey, number>;
}

const ways = (law: number, inheritance: number, marriage: number, dead: number, strangers: number, work: number) => ({ law, inheritance, marriage, dead, strangers, work });

export const CULTURES: Record<CultureId, Source> = {
  roman: {
    label: 'Roman', style: 'flowing', link: 'i', drop: /(ius|us|um|is|a|e)$/,
    words: 'red:rubrus white:albus golden:aurum green:viridis silver:argentum bright:clarus dark:obscurus cold:gelidus swift:celer deep:profundus high:altus long:longus old:vetus first:primus last:ultimus lone:solus great:magnus gentle:lenis strong:fortis wise:sagus true:verus free:liber sharp:acutus sweet:dulcis bitter:amarus new:novus holy:sanctus royal:regius star:stella river:fluvius hand:manus eye:oculus voice:vox|voc heart:cor|cord blade:gladius flame:flamma wind:ventus dream:somnium moon:luna sun:sol dawn:aurora rain:pluvia shadow:umbra root:radix|radic tree:arbor flower:flos|flor wing:ala horn:cornu|corn friend:amicus gift:donum path:semita gate:porta mountain:mons|mont home:domus water:aqua shore:ripa hill:collis valley:vallis lake:lacus harbor:portus road:via field:campus garden:hortus forest:silva island:insula bay:sinus bridge:pons|pont well:puteus market:forum tower:turris wall:murus stone:petra hearth:focus light:lux|luc sky:caelum edge:finis cliff:rupes city:urbs|urb fort:castrum forge:fabrica ship:navis sea:mare|mar law:lex|leg house:casa salt:sal harvest:messis book:codex|codic bell:campana anchor:ancora lamp:lucerna wheel:rota spring:fons|font plow:aratrum net:rete mine:metallum orchard:pomum loom:tela speech:sermo|sermon tongue:lingua word:verbum war:bellum stranger:advena death:mors|mort child:proles',
    men: 'Marcus=Of Mars,Lucius=Light,Gaius=Rejoicing,Quintus=Fifth,Sextus=Sixth,Decimus=Tenth,Septimus=Seventh,Maximus=Greatest,Valerius=Strong,Aurelius=Golden,Cassius=Hollow,Flavius=Yellow-Haired,Severus=Stern,Felix=Fortunate,Magnus=Great,Rufus=Red-Haired,Victor=Conqueror,Constantius=Steadfast,Silvanus=Of the Forest,Marinus=Of the Sea,Hilarius=Cheerful,Vitalis=Full of Life,Crispus=Curly-Haired,Priscus=Ancient,Adrianus=From Hadria,Clemens=Merciful',
    women: 'Livia=Bluish,Aurelia=Golden,Claudia=Limping,Valeria=Strong,Flavia=Yellow-Haired,Lucia=Light,Marcella=Little Warrior,Octavia=Eighth,Septima=Seventh,Silvia=Of the Forest,Marina=Of the Sea,Claria=Bright,Felicia=Fortunate,Vera=True,Serena=Calm,Augusta=Majestic,Domitia=Tamed,Paulina=Small,Prisca=Ancient,Victoria=Victory,Beata=Blessed,Sabina=Of the Sabines',
    family: { list: 'Fabius=Bean Grower,Porcius=Swineherd,Agricola=Farmer,Cicero=Chickpea,Naso=Large Nose,Varro=Bow-Legged,Corvinus=Raven,Lupinus=Wolf,Aquila=Eagle,Leontius=Lion,Asinius=Donkey Driver,Pictor=Painter,Faber=Smith,Scipio=Staff,Crassus=Stout,Longinus=Tall', ends: 'ius anus inus' },
    people: 'ani ini enses',
    rulers: { crown: 'Imperator/Imperatrix', state: 'Consul', arms: 'Dictator', faith: 'Pontifex', trade: 'Princeps' },
    ranks: { crown: 'Dux/Ducissa,Comes/Comitissa,Praefectus,Procurator', state: 'Proconsul,Praetor,Aedile,Duumvir', arms: 'Legatus,Tribunus,Centurion,Decurion', faith: 'Flamen,Augur,Haruspex,Aedituus' },
    nations: { crown: 'Imperium,Principate,Dominate', state: 'Republic,Senate,Civitas', arms: 'Legion,Dictatorship,Imperium', faith: 'Pontificate,Collegium,Sacred College', trade: 'Patriciate,Mercantile Senate,Societas' },
    places: 'Forum,Basilica,Palatium,Castra', sight: ['Baths', 'Public bathhouses with heated, tepid, and cold halls used for both bathing and civic meetings'],
    eras: ['the founding of the city', 'the expulsion of the kings'], ways: ways(6, 7, 0, 0, 2, 6),
  },
  greek: {
    label: 'Greek', style: 'flowing', link: 'o', drop: /(os|on|as|a|e|is|es|ys)$/,
    words: 'red:erythros white:leukos black:melas|melan golden:chrysos green:chloros blue:kyanos silver:argyros bright:phaidros dark:skotos cold:psychros burning:pyros quiet:galenos swift:tachys deep:bathys high:akros long:makros old:palaios young:neos first:protos last:eschatos lone:monos great:megalos strong:kratos wise:sophos true:alethes hidden:kryptos free:eleutheros sharp:oxys sweet:glykys bitter:pikros twin:didymos holy:hieros royal:basilikos beautiful:kalos star:aster river:potamos hand:cheir|cheir eye:omma|ommat voice:phone heart:kardia|kardi blade:xiphos flame:phlox|phlog wind:anemos song:ode dream:oneiros moon:selene sun:helios|heli winter:cheimon rain:ombros thunder:bronte shadow:skia|ski root:rhiza tree:dendron flower:anthos seed:sperma|sporo wing:pteron horn:keras|kerat hunter:kynegos friend:philos gift:doron oath:horkos path:hodos gate:pyle mountain:oros home:oikos water:hydor|hydr shore:akte hill:lophos valley:koilada lake:limne harbor:limen road:dromos field:agros garden:kepos forest:hyle island:nesos bridge:gephyra market:agora tower:pyrgos wall:teichos stone:petra hearth:hestia|hesti light:phos|phot sky:ouranos edge:telos cliff:kremnos city:polis fort:phrourion ship:naus|nav sea:thalassa law:nomos house:doma|domat salt:hals|hal harvest:theros book:biblos bell:kodon anchor:ankyra lamp:lychnos wheel:trochos spring:krene plow:arotron net:diktyon mine:metallon speech:logos tongue:glossa word:lexis war:polemos stranger:xenos death:thanatos child:teknon',
    men: 'Alexandros=Defender of People,Andreas=Brave,Demetrios=Of the Earth Mother,Dionysios=Of the Vine God,Eugenios=Well Born,Georgios=Farmer,Gregorios=Watchful,Hektor=Holding Fast,Iason=Healer,Kleon=Glory,Kosmas=Order,Kyros=Lord,Leandros=Lion Man,Leonidas=Child of the Lion,Lysandros=Freer of People,Nikolaos=Victory of the People,Nikephoros=Bringer of Victory,Orestes=Of the Mountain,Perikles=Far-Famed,Philippos=Friend of Horses,Sokrates=Safe Power,Stephanos=Crowned,Theron=Hunter,Timon=Honored,Xanthos=Fair-Haired,Zenon=Of Zeus',
    women: 'Agathe=Good,Aspasia=Welcome,Chloe=Green Shoot,Daphne=Laurel,Eirene=Peace,Eleni=Torch,Eudokia=Good Repute,Euphemia=Well Spoken,Galene=Calm Sea,Ianthe=Violet Flower,Iris=Rainbow,Kalliope=Beautiful Voice,Kassandra=Shining Over People,Melina=Honey,Melissa=Bee,Nike=Victory,Olympia=Of Olympus,Penelope=Weaver,Phoebe=Bright,Sofia=Wisdom,Thaleia=Blooming,Theodora=Gift of God,Xenia=Hospitality,Zoe=Life',
    family: { list: 'Raptis=Tailor,Samaras=Saddler,Psaras=Fisher,Mylonas=Miller,Ganas=Coppersmith,Kritikos=From Crete,Makris=Tall,Kontos=Short,Mavros=Black,Spanos=Beardless,Vasilakis=Little King,Xenakis=Little Stranger', child: 'ides', ends: 'ides akis iadis' },
    people: 'ioi itai eis',
    rulers: { crown: 'Basileus/Basilissa', state: 'Archon', arms: 'Strategos Autokrator', faith: 'Hierophant', trade: 'Prytanis' },
    ranks: { crown: 'Despotes/Despoina,Exarchos,Katepano,Eparchos', state: 'Nomarch,Bouleutes,Demarch,Epistates', arms: 'Strategos,Taxiarch,Lochagos,Phrourarch', faith: 'Hierarch,Hierophylax,Mystagogue,Neokoros' },
    nations: { crown: 'Basileia,Despotate,Autokratoria', state: 'Politeia,Koinon,Boule', arms: 'Strategia,Phalanx,Syntagma', faith: 'Amphictyony,Hierarchy,Mysteria', trade: 'Oligarchy,Emporion,Symmachy' },
    places: 'Agora,Bouleuterion,Basileion,Akropolis', sight: ['Theater', 'Open-air amphitheater used for dramatic festivals and public assemblies'],
    eras: ['the first games', 'the fall of the great citadel'], ways: ways(7, 1, 0, 0, 6, 6),
  },
  russian: {
    label: 'Russian', style: 'harsh', link: 'o', drop: /(y|a|o|ie|e)$/,
    words: 'red:krasny white:bely black:cherny golden:zloty green:zeleny blue:siny silver:serebro grey:sery bright:svetly dark:temny cold:kholodny quiet:tikhy loud:gromky swift:bystry deep:gluboky high:vysoky long:dolgy old:stary young:molody first:pervy great:veliky strong:silny iron:zhelezo wise:mudry brave:khrabry true:pravy free:volny sharp:ostry sweet:sladky bitter:gorky new:novy holy:svyaty royal:tsarsky|tsar star:zvezda river:reka hand:ruka eye:oko voice:golos heart:serdtse blade:klinok flame:plamya|plamen storm:burya|bur wind:veter|vetr song:pesnya|pesn dream:son moon:luna sun:solntse|solnts dawn:zarya|zar winter:zima rain:dozhd thunder:grom shadow:ten root:koren tree:drevo flower:tsvet seed:semya|semen wing:krylo claw:kogot horn:rog bone:kost friend:drug gift:dar oath:klyatva path:put gate:vorota mountain:gora home:dom water:voda shore:bereg hill:kholm valley:dol lake:ozero harbor:gavan road:doroga field:pole garden:sad forest:les island:ostrov bay:zaliv bridge:most well:kolodets market:torg tower:bashnya|bashn wall:stena stone:kamen hearth:ochag light:svet sky:nebo edge:kray cliff:utyos city:gorod|grad fort:krepost forge:kuznya|kuzn ship:korabl sea:more law:zakon house:khata salt:sol harvest:zhatva book:kniga bell:kolokol anchor:yakor lamp:lampada wheel:koleso spring:rodnik plow:plug net:nevod mine:rudnik speech:rech tongue:yazyk word:slovo war:voyna|voyn stranger:gost death:smert child:chado',
    men: 'Vladimir=Ruler of Peace,Yaroslav=Fierce Glory,Svyatoslav=Holy Glory,Mstislav=Vengeful Glory,Vsevolod=Ruler of All,Boris=Short,Gleb=Heir of God,Oleg=Holy,Igor=Bow Warrior,Dmitri=Of the Earth Mother,Ivan=God Is Gracious,Mikhail=Who Is Like God,Nikolai=Victory of the People,Pavel=Small,Andrei=Brave,Sergei=Servant,Aleksei=Defender,Konstantin=Steadfast,Maksim=Greatest,Lev=Lion,Bogdan=Given by God,Ruslan=Lion,Timofei=Honoring God,Fyodor=Gift of God,Yuri=Farmer,Grigori=Watchful',
    women: 'Anastasia=Rising Again,Ekaterina=Pure,Elizaveta=Oath of God,Galina=Calm Sea,Irina=Peace,Ksenia=Hospitality,Lada=Harmony,Larisa=Citadel,Lyudmila=Dear to People,Lyubov=Love,Marina=Of the Sea,Militsa=Dear,Mila=Dear,Nadezhda=Hope,Natalia=Birthday,Oksana=Hospitality,Olga=Holy,Polina=Small,Raisa=Easygoing,Rada=Glad,Snezhana=Snowy,Sofia=Wisdom,Svetlana=Light,Tatiana=Of Tatius,Vera=Faith,Zoya=Life,Yelena=Torch',
    family: { list: 'Kuznetsov=Son of the Smith,Volkov=Wolf,Medvedev=Bear,Sokolov=Falcon,Orlov=Eagle,Lebedev=Swan,Voronin=Crow,Zaytsev=Hare,Popov=Son of the Priest,Melnikov=Son of the Miller,Goncharov=Son of the Potter,Morozov=Frost,Tolstoy=Stout,Smirnov=Quiet,Romanov=Son of Roman,Kozlov=Goat', child: 'ov', ends: 'ov sky in' },
    people: 'ane ichi yaki',
    rulers: { crown: 'Tsar/Tsaritsa', state: 'Posadnik/Posadnitsa', arms: 'Ataman', faith: 'Predstoyatel', trade: 'Tysyatsky' },
    ranks: { crown: 'Knyaz/Knyaginya,Boyar/Boyarynya,Voivode,Namestnik', state: 'Gubernator,Deputat,Upravitel,Starosta', arms: 'Voivode,Polkovnik,Yesaul,Sotnik', faith: 'Vladyka,Igumen/Igumenya,Starets,Ponomar' },
    nations: { crown: 'Tsardom,Grand Principality,Imperiya', state: 'Veche Republic,Federatsiya,Zemsky Sobor', arms: 'Host,Hetmanate,Druzhina', faith: 'Holy Synod,Lavra,Eparchy', trade: 'Merchant Republic,Torgovy Dom,Posad' },
    places: 'Torg,Prikaz,Kremlin,Ostrog', sight: ['Banya', 'Steam baths beside the river, open through the coldest months'],
    eras: ['the creation of the world', 'the calling of the princes'], ways: ways(5, 1, 7, 1, 7, 10),
  },
  norse: {
    label: 'Norse', style: 'harsh',
    words: 'red:raud white:hvit black:svart golden:gull green:gron blue:bla silver:silfr grey:gra bright:bjart dark:myrk cold:kald burning:brenn quiet:kyrr swift:skjot deep:djup high:ha long:lang old:forn young:ung lone:ein great:stor strong:sterk iron:jarn wise:vis brave:frokn true:sann hidden:leyn free:frjals sharp:hvass sweet:sot bitter:beisk twin:tvi hollow:hol new:ny holy:helg royal:konung star:stjarna river:elf hand:hond eye:auga heart:hjarta blade:sverd flame:logi storm:hrid wind:vind song:sang dream:draum moon:mani sun:sol dawn:dagan winter:vetr rain:regn thunder:thor shadow:skugg root:rot tree:vid flower:blom wing:vaeng claw:klo horn:horn bone:bein child:barn friend:vin gift:gjaf oath:eid path:stig gate:hlid mountain:fjall ember:glod home:heim water:vatn shore:strond hill:holt valley:dal lake:tjorn harbor:hofn road:veg field:vang garden:gard forest:skog island:ey bay:vik bridge:bru well:brunn market:kaupang tower:turn wall:vegg stone:stein hearth:arin crossing:vad light:ljos sky:himin edge:kant cliff:berg city:borg fort:virki forge:smidja ship:skip sea:haf law:log house:hus salt:salt loom:vef harvest:haust book:bok bell:klukka anchor:akkeri lamp:lampi wheel:hjol spring:kelda plow:plog net:net mine:grof speech:mal tongue:tunga word:ord voice:rodd war:vig stranger:gest death:daud',
    men: 'Arne=Eagle,Asmund=Protected by Gods,Bjorn=Bear,Egil=Edge,Eirik=Ever Ruler,Finn=Wanderer,Frode=Wise,Gunnar=War Fighter,Hakon=High Son,Halfdan=Half Dane,Harald=Army Ruler,Ivar=Bow Warrior,Ketil=Cauldron,Knut=Knot,Leif=Heir,Olaf=Relic of Ancestors,Orm=Serpent,Ragnar=Army Judge,Rolf=Famous Wolf,Sigurd=Guardian of Victory,Skarde=Cleft,Snorri=Storm,Sten=Stone,Svein=Young Man,Torstein=Stone of Thor,Ulf=Wolf,Vidar=Forest Warrior',
    women: 'Astrid=Divine Beauty,Alfhild=Elf Battle,Bergljot=Rescuing Light,Bodil=Remedy of Battle,Dagny=New Day,Eir=Mercy,Frida=Peace,Freydis=Lady of Freyr,Gudrun=Secret of Gods,Gunnhild=War Battle,Helga=Holy,Hilda=Battle,Ingrid=Beautiful,Liv=Life,Ragnhild=Battle Counsel,Runa=Secret,Saga=Story,Sigrid=Beautiful Victory,Signy=New Victory,Solveig=Path of the Sun,Svanhild=Swan Battle,Thora=Of Thor,Tove=Peace of Thor,Unn=Wave,Yrsa=She-Bear',
    family: { child: 'sson', pair: true },
    people: 'ingar verjar menn',
    rulers: { crown: 'Konungr/Drottning', state: 'Lawspeaker', arms: 'Hersir', faith: 'Allsherjargodi', trade: 'Styrmadr' },
    ranks: { crown: 'Jarl,Lendmann,Hauld,Styreman', state: 'Lagman,Thingman,Sysselmann,Hreppstjori', arms: 'Stallari,Hersir,Merkismadr,Husbondi', faith: 'Hofgodi/Hofgydja,Godi/Gydja,Volva,Blotmann' },
    nations: { crown: 'Kingdom,High Jarldom,Rike', state: 'Althing,Free State,Thing', arms: 'Great Host,Leidang,Hird', faith: 'Sanctuary,Hof,Godord', trade: 'Felag,Kaupang League,Guild' },
    places: 'Kaupang,Thing-Hall,Kongsgard,Virki', sight: ['Mounds', 'Grass-covered mounds of the first settlers, where children sled in winter'],
    eras: ['the settlement', 'the great winter'], ways: ways(10, 1, 0, 7, 0, 2),
  },
  german: {
    label: 'German', style: 'harsh',
    words: 'red:rot white:weiss black:schwarz golden:gold green:grun blue:blau silver:silber grey:grau bright:hell dark:dunkel cold:kalt burning:brand quiet:still swift:schnell deep:tief high:hoch long:lang old:alt young:jung lone:allein great:gross gentle:sanft strong:stark iron:eisen wise:klug brave:kuhn proud:stolz true:wahr free:frei sharp:scharf sweet:suss bitter:bitter hollow:hohl new:neu holy:heilig royal:konig star:stern river:fluss hand:hand eye:auge voice:stimme heart:herz blade:klinge flame:flamme storm:sturm wind:wind song:lied dream:traum moon:mond sun:sonne winter:winter rain:regen thunder:donner shadow:schatten root:wurzel tree:baum flower:blume seed:saat wing:flugel claw:klaue horn:horn hunter:jager walker:wanderer keeper:hirt friend:freund gift:gabe oath:eid path:pfad gate:tor mountain:berg ember:glut home:heim water:wasser shore:ufer hill:hugel valley:tal lake:see harbor:hafen road:weg field:feld garden:garten forest:wald island:insel bay:bucht bridge:brucke|bruck well:brunn market:markt tower:turm wall:mauer stone:stein hearth:herd crossing:furt rest:ruh light:licht sky:himmel edge:rand cliff:fels city:stadt fort:burg forge:schmiede ship:schiff sea:meer law:recht house:haus salt:salz harvest:ernte book:buch bell:glocke anchor:anker lamp:lampe wheel:rad spring:quell plow:pflug net:netz mine:grube speech:sprache tongue:zunge word:wort war:krieg stranger:fremd death:tod child:kind',
    men: 'Albrecht=Noble and Bright,Arnold=Eagle Power,Bernhard=Strong Bear,Dietrich=Ruler of the People,Eberhard=Strong Boar,Ernst=Earnest,Friedrich=Peaceful Ruler,Gerhard=Strong Spear,Gottfried=Peace of God,Gunther=Battle Army,Heinrich=Ruler of the Home,Hermann=Army Man,Karl=Free Man,Konrad=Bold Counsel,Leopold=Bold People,Lothar=Famous Army,Ludwig=Famous Fighter,Manfred=Man of Peace,Otto=Wealth,Reinhard=Strong Counsel,Rudolf=Famous Wolf,Siegfried=Peace Through Victory,Ulrich=Rich Heritage,Walther=Army Ruler,Wilhelm=Resolute Protector,Wolfram=Wolf and Raven',
    women: 'Adelheid=Of Noble Kind,Almut=Noble Spirit,Annelie=Gracious,Bertha=Bright,Brunhilde=Armored for Battle,Clothilde=Famous in Battle,Edda=Wealth,Elfriede=Noble Peace,Erika=Ever Ruler,Friederike=Peaceful Ruler,Gerda=Enclosure,Gertrud=Spear of Strength,Gisela=Pledge,Heidrun=Bright Secret,Hedwig=Fighter in Battle,Helga=Holy,Hildegard=Battle Enclosure,Irmgard=Great Enclosure,Kunigunde=Fighter for the Clan,Lieselotte=Oath of God,Mathilde=Strong in Battle,Roswitha=Strong in Fame,Sieglinde=Gentle Victory,Theda=People,Ute=Heritage,Waltraud=Strong Ruler',
    family: { list: 'Schmidt=Smith,Muller=Miller,Schneider=Tailor,Fischer=Fisher,Weber=Weaver,Wagner=Wagon Maker,Becker=Baker,Zimmermann=Carpenter,Schafer=Shepherd,Vogt=Steward,Kohler=Charcoal Burner,Ziegler=Brick Maker,Lang=Tall,Fuchs=Fox,Adler=Eagle,Falk=Falcon', ends: 'er mann', pair: true },
    people: 'er en inger',
    rulers: { crown: 'Kaiser/Kaiserin', state: 'Kanzler', arms: 'Feldmarschall', faith: 'Hochmeister', trade: 'Altermann' },
    ranks: { crown: 'Herzog/Herzogin,Graf/Grafin,Freiherr/Freifrau,Vogt', state: 'Statthalter,Landrat,Amtmann,Schultheiss', arms: 'General,Oberst,Hauptmann,Wachtmeister', faith: 'Komtur,Domherr,Abt/Abtissin,Pfarrer' },
    nations: { crown: 'Reich,Kaisertum,Grand Duchy', state: 'Bund,Eidgenossenschaft,Landtag', arms: 'Heerbann,Landwehr,Marschallat', faith: 'Ordensstaat,Hochstift,Stift', trade: 'Hansa,Handelsbund,Zunft' },
    places: 'Markt,Rathaus,Residenz,Burg', sight: ['Biergarten', 'Long tables under chestnut trees, full from the first warm evening'],
    eras: ['the coronation', 'the great league'], ways: ways(1, 0, 0, 1, 2, 2),
  },
  welsh: {
    label: 'Welsh', style: 'resonant', after: true,
    words: 'red:goch white:gwyn black:du golden:aur green:glas silver:arian grey:llwyd bright:gloyw dark:tywyll cold:oer burning:tan quiet:tawel swift:cyflym deep:dwfn high:uchel long:hir old:hen young:ifanc first:cyntaf last:olaf great:mawr gentle:mwyn strong:cryf iron:haearn wise:doeth brave:dewr proud:balch true:gwir hidden:cudd free:rhydd sharp:llym sweet:melys bitter:chwerw new:newydd holy:gwen star:seren river:afon hand:llaw eye:llygad voice:llais heart:calon blade:llafn flame:fflam storm:storm wind:gwynt song:can dream:breuddwyd moon:lleuad sun:haul dawn:gwawr winter:gaeaf rain:glaw thunder:taran shadow:cysgod root:gwraidd tree:coed flower:blodyn seed:had wing:adain horn:corn bone:asgwrn child:plentyn friend:cyfaill gift:rhodd oath:llw path:llwybr gate:porth mountain:mynydd home:cartref water:dwr shore:traeth hill:bryn valley:cwm lake:llyn harbor:aber road:ffordd field:maes garden:gardd forest:gelli island:ynys bridge:pont well:ffynnon market:marchnad tower:twr wall:mur stone:maen hearth:aelwyd crossing:rhyd light:golau sky:nef edge:ymyl cliff:craig city:tref fort:caer forge:gefail ship:llong sea:mor law:cyfraith house:ty salt:halen harvest:medi book:llyfr bell:cloch anchor:angor lamp:lamp wheel:olwyn spring:tarddle plow:aradr net:rhwyd mine:mwyn orchard:perllan speech:iaith tongue:tafod word:gair war:rhyfel stranger:estron death:angau',
    men: 'Aneurin=Honor,Bedwyr=Birch Lord,Bleddyn=Wolf Cub,Bran=Raven,Cadfael=Battle Prince,Cadwaladr=Battle Leader,Caradog=Beloved,Cynan=Chief,Dafydd=Beloved,Dewi=Beloved,Dylan=Great Tide,Emrys=Immortal,Gareth=Gentle,Gethin=Swarthy,Glyndwr=Valley of Water,Gruffydd=Strong Lord,Gwilym=Resolute Protector,Hywel=Eminent,Idris=Ardent Lord,Iorwerth=Handsome Lord,Llewelyn=Lion-Like,Macsen=Greatest,Meurig=Dark,Owain=Young Warrior,Rhodri=Ruler of the Wheel,Rhys=Ardor,Taliesin=Shining Brow',
    women: 'Angharad=Much Loved,Arianwen=White Silver,Blodwen=White Flower,Branwen=Blessed Raven,Bronwen=White Breast,Carys=Love,Catrin=Pure,Ceridwen=Blessed Poetry,Eira=Snow,Eleri=Bright Water,Eluned=Idol,Ffion=Foxglove,Gwen=White,Gwenllian=Fair Flood,Gwyneth=Happiness,Heledd=Salt Spring,Mair=Beloved,Mared=Pearl,Megan=Pearl,Morwenna=Maiden,Nerys=Lady,Nest=Pure,Olwen=White Footprint,Rhiannon=Great Queen,Seren=Star,Sian=God Is Gracious,Tegan=Fair',
    family: { list: 'Gough=Red,Lloyd=Grey,Vaughan=Younger,Gwynne=White,Sayce=Foreigner,Teague=Handsome,Anwyl=Beloved,Bevan=Son of Evan,Bowen=Son of Owen,Powell=Son of Hywel,Price=Son of Rhys,Pritchard=Son of Richard,Parry=Son of Harry,Pugh=Son of Hugh,Probert=Son of Robert,Penry=Son of Henry,Blayney=Wolf,Craddock=Beloved', pair: true },
    people: 'wyr iaid ion',
    rulers: { crown: 'Brenin/Brenhines', state: 'Prif Weinidog', arms: 'Gwledig', faith: 'Archdderwydd', trade: 'Meistr' },
    ranks: { crown: 'Tywysog/Tywysoges,Arglwydd/Arglwyddes,Uchelwr,Maer', state: 'Llywydd,Aelod,Rhaglaw,Rhingyll', arms: 'Penteulu,Cadlywydd,Cadben,Ceidwad', faith: 'Derwydd,Bardd,Abad/Abades,Offeiriad' },
    nations: { crown: 'Kingdom,Tywysogaeth,High Kingship', state: 'Cymanfa,Senedd,Commonwealth', arms: 'Teulu,Warband,Gwledigaeth', faith: 'Clas,Gorsedd,Derwyddiaeth', trade: 'Cwmni,Urdd,Guild' },
    places: 'Marchnad,Neuadd,Llys,Caer', sight: ['Eisteddfod Field', 'Meadow for contests in verse and song; the winner is given a chair'],
    eras: ['the last high king', 'the drowning of the coast'], ways: ways(2, 1, 1, 1, 6, 10),
  },
  egyptian: {
    label: 'Egyptian', style: 'resonant', after: true,
    words: 'red:desher white:hedj black:kem golden:nub green:wadj silver:hedju bright:akh dark:kek quiet:ger swift:sin high:qa old:is young:ren great:wer strong:nakht wise:sai true:maa hidden:amun sharp:seped sweet:nedjem bitter:dehar twin:heter new:mau holy:djeser royal:nesut beautiful:nefer living:ankh star:seba river:iteru hand:djeret eye:iret voice:kheru heart:ib flame:neser storm:neshen wind:tjau song:hes dream:resut moon:iah sun:ra dawn:dua shadow:shut tree:nehet flower:seshen seed:peret wing:djeneh horn:ab bone:qes child:mes friend:khenem gift:hetep path:wat mountain:djew home:per water:mu shore:mer hill:iat valley:inet lake:she harbor:meryt gate:sba road:mit field:sekhet garden:hesep island:iu well:khenmet tower:mekhet wall:ineb stone:inr hearth:akhut light:shu sky:pet edge:djer city:niut fort:menu ship:depet sea:wadjwer law:hep house:hut salt:hemat harvest:shemu book:medjat lamp:tekau plow:heb net:iadet mine:bia speech:medu tongue:nes word:djed war:aha stranger:shemau death:mut',
    men: 'Ahmose=Born of the Moon,Amenhotep=Amun Is Satisfied,Amenemhat=Amun Is Foremost,Ankhaf=He Lives,Djedi=Enduring,Djoser=Holy,Harkhuf=Horus Protects Him,Hori=Of Horus,Horemheb=Horus Is in Festival,Imhotep=He Comes in Peace,Intef=He Brings His Father,Kawab=Purest of Spirits,Khaemwaset=Appearing in Thebes,Khufu=Protected,Menkaure=Lasting Are the Souls of Ra,Mentuhotep=Montu Is Satisfied,Nakht=Strong,Nebamun=Amun Is Lord,Paser=The Prince,Pepi=Two Souls,Ramose=Born of Ra,Senusret=Man of Wosret,Thutmose=Born of Thoth,Unas=He Exists,Userkaf=His Soul Is Strong',
    women: 'Ankhesen=She Lives,Hatshepsut=Foremost of Noble Ladies,Henut=Mistress,Heqet=Frog Goddess,Hetepheres=Her Face Is Satisfied,Isetnofret=Beautiful Isis,Itet=Sovereign,Khentkaus=Foremost of Her Souls,Kiya=Joyful,Meresankh=She Loves Life,Meritaten=Beloved of the Sun,Meryt=Beloved,Mutnofret=Beautiful Mother,Nebet=Lady,Nefertari=Most Beautiful,Nefertiti=The Beautiful One Has Come,Neferure=Beauty of Ra,Neith=Weaver,Nitocris=Neith Is Excellent,Renenet=Nurse,Sitre=Daughter of Ra,Sobekneferu=Beauty of Sobek,Tiye=Crown,Tawaret=The Great One',
    family: { list: 'Seneb=Healthy,Meryre=Beloved of Ra,Nebi=Goldsmith,Sennedjem=Sweet Brother,Wah=Enduring,Useramun=Amun Is Strong,Mereruka=Whom His Soul Loves,Ankhtifi=He Who Shall Live,Rekhmire=Wise Like Ra', pair: true },
    people: 'tiu iu etiu',
    rulers: { crown: 'Pharaoh', state: 'Vizier', arms: 'Imyr Mesha', faith: 'Hem Netjer Tepy', trade: 'Imyr Pernub' },
    ranks: { crown: 'Iry Pat,Nomarch,Haty,Imyr Per', state: 'Imyr Shema,Qenbeti,Sab,Heqa Hut', arms: 'Imyr Mesha Wer,Heri Pedjet,Tjay Seryt,Idenu', faith: 'Hem Netjer,Kheri Heb,Wab,Sem' },
    nations: { crown: 'Two Lands,Great House,Pharaonic Kingdom', state: 'Qenbet,Vizierate,Council of Nomes', arms: 'Mesha,Division,Garrison State', faith: 'Temple Estate,House of Life,God’s Domain', trade: 'White House,Treasury,Golden House' },
    places: 'Meryt,Qenbet,Per-Aa,Menu', sight: ['Sacred Lake', 'Stone-lined lake where the barges of the festival are launched'],
    eras: ['the union of the two lands', 'the first counting of cattle'], ways: ways(1, 0, 3, 8, 1, 3),
  },
  persian: {
    label: 'Persian', style: 'flowing',
    words: 'red:sorkh white:sefid black:siah golden:zar green:sabz blue:nil silver:sim bright:roshan dark:tar cold:sard burning:suz quiet:aram swift:tiz deep:zharf high:boland long:deraz old:kohan young:javan first:nokhost great:bozorg gentle:narm strong:niru iron:ahan wise:dana brave:delir true:rast hidden:nahan free:azad laughing:khandan bitter:talkh sweet:shirin new:now holy:pak royal:shah star:setareh river:rud hand:dast eye:cheshm voice:avaz heart:del blade:tigh flame:shoeleh storm:tufan wind:bad song:sorud dream:roya moon:mah sun:khorshid dawn:sepideh winter:zemestan rain:baran thunder:tondar shadow:sayeh root:risheh tree:derakht flower:gol wing:par claw:changal horn:shakh bone:ostokhan child:farzand friend:yar gift:dad oath:sogand path:rah gate:dar mountain:kuh ember:akhgar home:khaneh water:ab shore:kenar hill:tappeh valley:darreh lake:daryacheh harbor:bandar road:jadeh field:dasht garden:bagh forest:jangal bridge:pol well:chah market:bazar tower:borj wall:divar stone:sang hearth:atash light:nur sky:aseman edge:marz city:shahr fort:dezh forge:kureh ship:nav sea:darya law:dad house:sara salt:namak harvest:kharman book:ketab bell:zang anchor:langar lamp:cheragh wheel:charkh spring:chashmeh plow:gav net:dam mine:kan orchard:bustan speech:goftar tongue:zaban word:sokhan war:jang stranger:gharib death:marg',
    men: 'Arash=Bright,Ardeshir=Righteous Rule,Arman=Ideal,Babak=Little Father,Bahram=Victory,Behzad=Well Born,Bizhan=Hero,Cyrus=Sun,Dariush=Holder of Good,Esfandiar=Holy Creation,Farhad=Helper,Faridun=Third,Hormoz=Lord of Wisdom,Hushang=Good Homes,Jamshid=Shining Twin,Kaveh=Kingly,Khosrow=Good Renown,Kourosh=Sun,Mehrdad=Gift of the Sun,Navid=Good News,Omid=Hope,Parviz=Victorious,Ramin=Joyful,Rostam=Tall and Strong,Shahin=Falcon,Siavash=With Black Horses,Sohrab=Bright Water',
    women: 'Afsaneh=Legend,Anahita=Immaculate,Arezu=Wish,Atefeh=Affection,Azar=Fire,Banu=Lady,Bahar=Spring,Darya=Sea,Delara=Adorning the Heart,Farzaneh=Wise,Golnar=Pomegranate Flower,Homa=Phoenix,Jaleh=Dew,Katayun=Lady of the House,Laleh=Tulip,Mahin=Like the Moon,Mitra=Sun,Nasrin=Wild Rose,Niloufar=Water Lily,Parisa=Like a Fairy,Parvaneh=Butterfly,Roxana=Dawn,Shirin=Sweet,Simin=Silvery,Tahmineh=Strong,Yasaman=Jasmine,Ziba=Beautiful',
    family: { list: 'Zargar=Goldsmith,Ahangar=Smith,Najjar=Carpenter,Javaheri=Jeweler,Kermani=From Kerman,Shirazi=From Shiraz,Dehqan=Farmer,Dabir=Scribe,Attar=Perfumer,Shahbaz=Royal Falcon,Pahlavan=Champion,Mehregan=Autumn Festival', child: 'zadeh', ends: 'ian pour ban' },
    people: 'ian an ani',
    rulers: { crown: 'Shahanshah/Shahbanu', state: 'Sadr', arms: 'Eran-Spahbod', faith: 'Mobadan Mobad', trade: 'Bazarpat' },
    ranks: { crown: 'Satrap,Marzban,Dehgan,Kadkhoda', state: 'Ostandar,Namayandeh,Farmandar,Dehdar', arms: 'Spahbod,Hazarapat,Argbed,Dezhban', faith: 'Mobad,Herbad,Dastur,Atashban' },
    nations: { crown: 'Shahdom,Padishahi,Throne', state: 'Anjoman,Mehestan,Diwan', arms: 'Spah,Immortals,Savaran', faith: 'Fire Temple,Mobadan,Sacred Flame', trade: 'Bazarate,Caravan League,Karvan' },
    places: 'Bazaar,Divan,Apadana,Dezh', sight: ['Paradise Garden', 'Walled garden in four quarters, divided by running water'],
    eras: ['the first crowned king', 'the lighting of the great fire'], ways: ways(1, 1, 0, 3, 6, 5),
  },
  arabic: {
    label: 'Arabic', style: 'open', after: true,
    words: 'red:ahmar white:abyad black:aswad golden:dhahab green:akhdar blue:azraq silver:fidda bright:munir dark:muzlim cold:barid quiet:hadi swift:sari deep:amiq high:ali long:tawil old:qadim young:fati first:awwal last:akhir lone:wahid great:kabir gentle:latif strong:qawi iron:hadid wise:hakim brave:shuja proud:aziz true:sadiq hidden:khafi free:hurr patient:sabir bitter:murr sweet:hulw new:jadid holy:haram star:najm river:nahr hand:yad eye:ayn voice:sawt heart:qalb blade:sayf flame:lahab storm:asifa wind:rih song:nashid dream:hulm moon:qamar sun:shams dawn:fajr dusk:shafaq winter:shita rain:matar thunder:rad shadow:zill root:jidhr tree:shajar flower:zahra seed:bidhr wing:janah horn:qarn bone:azm child:walad friend:sadiq gift:hiba oath:qasam path:tariq gate:bab mountain:jabal ember:jamr home:dar water:ma shore:shati hill:tall valley:wadi lake:buhayra harbor:marsa road:darb field:haql garden:rawda forest:ghaba island:jazira bay:khalij bridge:jisr well:bir market:suq tower:burj wall:sur stone:hajar hearth:mawqid light:nur sky:sama edge:hafa cliff:jurf city:madina fort:qasr ship:safina sea:bahr law:qanun house:bayt salt:milh harvest:hasad book:kitab bell:jaras anchor:mirsa lamp:siraj wheel:ajala spring:nab plow:mihrath net:shabaka mine:manjam orchard:bustan speech:kalam tongue:lisan word:kalima war:harb stranger:gharib death:mawt',
    men: 'Adil=Just,Amir=Commander,Anwar=Brighter,Asad=Lion,Badr=Full Moon,Bashir=Bringer of Good News,Faisal=Judge,Faris=Knight,Ghazi=Raider,Habib=Beloved,Hamza=Steadfast,Harith=Plowman,Hasan=Good,Jalal=Majesty,Karim=Generous,Khalid=Eternal,Majid=Glorious,Malik=King,Nadir=Rare,Nasir=Helper,Qasim=One Who Shares,Rashid=Rightly Guided,Salim=Safe,Samir=Evening Companion,Tariq=Morning Star,Yusuf=He Will Add,Zahir=Shining,Ziyad=Abundance',
    women: 'Aisha=Living,Amal=Hope,Amina=Trustworthy,Aziza=Beloved,Basma=Smile,Dalal=Grace,Dunya=World,Farida=Unique,Fawzia=Victorious,Hanan=Tenderness,Hind=Herd of Camels,Jamila=Beautiful,Karima=Generous,Khadija=Early Born,Layla=Night,Lubna=Storax Tree,Maha=Oryx,Munira=Luminous,Nadia=Caller,Najwa=Whispered Secret,Nura=Light,Rania=Gazing,Safiya=Pure,Salma=Safe,Samira=Evening Companion,Thurayya=The Pleiades,Yasmin=Jasmine,Zahra=Flower,Zaynab=Fragrant Tree',
    family: { list: 'Haddad=Smith,Najjar=Carpenter,Khayyat=Tailor,Attar=Perfumer,Khabbaz=Baker,Sayyad=Hunter,Bahri=Of the Sea,Jabari=Of the Mountains,Khatib=Preacher,Katib=Scribe,Mallah=Sailor,Nahhas=Coppersmith,Sabbagh=Dyer,Tahhan=Miller,Qadi=Judge,Shami=From Damascus,Masri=From Egypt,Fares=Knight', ends: 'i awi ani' },
    people: 'iyun i awi',
    rulers: { crown: 'Sultan/Sultana', state: 'Rais', arms: 'Qaid', faith: 'Imam', trade: 'Shahbandar' },
    ranks: { crown: 'Emir/Emira,Wali,Naqib,Amil', state: 'Muhafiz,Naib,Qadi,Mukhtar', arms: 'Amid,Aqid,Naqib,Arif', faith: 'Shaykh/Shaykha,Mufti,Faqih,Khatib' },
    nations: { crown: 'Sultanate,Emirate,Malikate', state: 'Shura,Jumhuriya,Majlis', arms: 'Jund,Qaidate,Ribat', faith: 'Imamate,Caliphate,Zawiya', trade: 'Diwan of Merchants,Suq League,Funduq' },
    places: 'Souk,Majlis,Qasr,Ribat', sight: ['Fountain Court', 'Tiled courtyards and water channels that cool the whole quarter'],
    eras: ['the great migration', 'the year of the flood'], ways: ways(1, 1, 0, 1, 0, 8),
  },
  turkish: {
    label: 'Turkish', style: 'clipped',
    words: 'red:kizil white:ak black:kara golden:altin green:yesil blue:gok silver:gumus grey:boz bright:parlak dark:koyu cold:soguk burning:yanar quiet:sessiz swift:hizli deep:derin high:yuksek long:uzun old:eski young:genc first:ilk last:son lone:tek great:ulu gentle:nazik strong:guclu iron:demir wise:bilge brave:alp true:oz hidden:gizli free:ozgur sharp:keskin sweet:tatli bitter:aci twin:ikiz new:yeni holy:kutlu star:yildiz river:irmak hand:el eye:goz voice:ses heart:yurek blade:bicak flame:alev storm:firtina wind:ruzgar song:turku dream:dus moon:ay sun:gun dawn:safak dusk:aksam winter:kis rain:yagmur shadow:golge root:kok tree:agac flower:cicek seed:tohum wing:kanat claw:pence horn:boynuz bone:kemik hunter:avci child:cocuk friend:dost gift:armagan oath:ant path:iz gate:kapi mountain:dag ember:kor home:yurt water:su shore:kiyi hill:tepe valley:vadi lake:gol harbor:liman road:yol field:tarla garden:bahce forest:orman island:ada bay:koy bridge:kopru well:kuyu market:pazar tower:kule wall:duvar stone:tas hearth:ocak crossing:gecit light:isik sky:gokyuzu edge:kenar cliff:kaya city:kent fort:hisar forge:demirci ship:gemi sea:deniz law:tore house:ev salt:tuz harvest:hasat book:kitap bell:can anchor:capa lamp:lamba wheel:teker spring:pinar plow:saban net:ag speech:soz tongue:dil word:kelime war:savas stranger:yabanci death:olum',
    men: 'Alp=Brave,Alparslan=Brave Lion,Arslan=Lion,Aydin=Enlightened,Baris=Peace,Bora=Storm Wind,Cengiz=Ocean,Demir=Iron,Deniz=Sea,Emre=Friend,Ertugrul=Falcon Hero,Gokhan=Khan of the Sky,Ilker=First Man,Kaan=Ruler,Kaya=Rock,Kilic=Sword,Mert=Brave,Orhan=Khan of the City,Osman=Young Bustard,Ozan=Bard,Serkan=Chief,Sahin=Falcon,Tarkan=Lord,Timur=Iron,Toprak=Earth,Tuncay=Bronze Moon,Ulas=Attain,Yavuz=Resolute,Yildirim=Lightning',
    women: 'Aylin=Halo of the Moon,Ayla=Halo of the Moon,Aysel=Flood of Moonlight,Bahar=Spring,Banu=Lady,Berna=Young,Burcu=Sweet Scent,Ceren=Young Gazelle,Defne=Laurel,Dilara=Beloved,Ebru=Marbled Paper,Elif=Slender,Esen=Breeze,Feride=Unique,Gonca=Rosebud,Gul=Rose,Gunes=Sun,Irmak=River,Kader=Fate,Leyla=Night,Nilufer=Water Lily,Pinar=Spring Water,Selin=Flowing Water,Sevgi=Love,Tulay=Moonlight Veil,Umay=Guardian Spirit,Yagmur=Rain,Yildiz=Star,Zeynep=Fragrant Tree',
    family: { list: 'Demirci=Smith,Degirmenci=Miller,Kaptan=Captain,Avci=Hunter,Balci=Honey Seller,Terzi=Tailor,Coban=Shepherd,Aslan=Lion,Dogan=Falcon,Kurt=Wolf,Celik=Steel,Yilmaz=Undaunted,Korkmaz=Fearless,Ozturk=True Turk,Tekin=Prince,Erdem=Virtue', child: 'oglu', pair: true },
    people: 'lar lilar li',
    rulers: { crown: 'Hakan/Hatun', state: 'Baskan', arms: 'Serasker', faith: 'Kam', trade: 'Bezirgan' },
    ranks: { crown: 'Beylerbey,Sanjakbey,Bey/Hatun,Agha', state: 'Vali,Mebus,Kaymakam,Muhtar', arms: 'Pasha,Alaybey,Dizdar,Chavush', faith: 'Dede,Baba/Ana,Dervish,Hodja' },
    nations: { crown: 'Beylik,Khaganate,Sublime Porte', state: 'Kurultai,Cumhuriyet,Meclis', arms: 'Ordu,Akinji Host,Sanjak', faith: 'Ocak,Tekke,Dergah', trade: 'Bedesten,Lonca,Han League' },
    places: 'Pazar,Konak,Saray,Hisar', sight: ['Hammam', 'Domed bathhouse and tea garden, open from before dawn'],
    eras: ['the march out of the valley', 'the founding of the first khanate'], ways: ways(3, 2, 7, 7, 9, 7),
  },
  mongol: {
    label: 'Mongolian', style: 'harsh',
    words: 'red:ulaan white:tsagaan black:khar golden:altan green:nogoon blue:khokh silver:mongon grey:saaral bright:gegeen dark:kharankh cold:khuiten quiet:nam swift:khurdan deep:gun high:ondor long:urt old:khuuchin young:zaluu first:ankh last:suul lone:gants great:ikh gentle:zoolon strong:khuchit iron:tomor wise:tsetsen brave:bator true:unen hidden:nuuts free:cholo sharp:khurts sweet:amt bitter:gashuun new:shine holy:bogd star:od river:gol hand:gar eye:nud voice:duu heart:zurkh blade:ild flame:dol storm:shuurga wind:salkhi song:duun dream:zuud moon:sar sun:nar dawn:uur winter:ovol rain:boroo thunder:ayanga shadow:suuder root:undes tree:mod flower:tsetseg seed:ur wing:jigur claw:savar horn:ever bone:yas hunter:anchin child:khuu friend:nokhor gift:beleg oath:tangarag path:mor gate:khaalga mountain:uul home:ger water:us shore:ereg hill:tolgoi valley:khondii lake:nuur harbor:boomt road:zam field:tal garden:tsetserleg forest:oi island:aral bridge:guur well:khudag market:zakh tower:tsamkhag wall:kherem stone:chuluu hearth:golomt light:gerel sky:tenger edge:zakhad cliff:khad city:khot fort:balgas ship:ongots sea:dalai law:zasag house:baishin salt:davs harvest:namar book:nom bell:khonkh lamp:denluu wheel:dugui spring:bulag net:tor mine:uurkhai speech:khel word:ug war:dain stranger:khari death:ukhel',
    men: 'Altan=Golden,Arban=Ten,Bataar=Hero,Batbayar=Firm Joy,Batu=Firm,Bold=Steel,Bayan=Rich,Chagatai=White Child,Chuluun=Stone,Erdene=Jewel,Gan=Steel,Ganbaatar=Steel Hero,Ganzorig=Steel Courage,Jochi=Guest,Kublai=Slender,Monkh=Eternal,Nergui=No Name,Ogedei=Generous,Subutai=Pearl,Sukh=Axe,Temujin=Of Iron,Temur=Iron,Tolui=Mirror,Toghrul=Falcon,Tumen=Ten Thousand,Zorig=Courage',
    women: 'Altantsetseg=Golden Flower,Bolormaa=Crystal Lady,Checheg=Flower,Delger=Abundant,Enkhjin=Peace,Gerel=Light,Khulan=Wild Horse,Mandukhai=Rising,Monkhtuya=Eternal Ray,Naran=Sun,Narantuya=Sunbeam,Nomin=Turquoise,Odval=Chrysanthemum,Oyun=Wisdom,Oyuunchimeg=Ornament of Wisdom,Saran=Moon,Sarangerel=Moonlight,Solongo=Rainbow,Tsetseg=Flower,Tuya=Ray of Light,Uyanga=Melody,Yisui=Ninth,Zaya=Destiny',
    family: { list: 'Borjigin=Grey-Eyed,Barlas=Tiger,Merkit=Sharpshooters,Tatar=Speakers of Another Tongue,Jalair=Of the River,Kerait=Ravens,Oirat=Forest People,Naiman=Eight,Uriankhai=Of the Woods,Manghud=Pug-Nosed,Khongirad=Black Ravens,Dorben=Four,Besud=Nine,Olkhonud=Of the Island', ends: 'ud chin tan' },
    people: 'chuud ud tan',
    rulers: { crown: 'Khagan/Khatun', state: 'Yerunkhiilogch', arms: 'Orlok', faith: 'Zaarin/Udgan', trade: 'Ortogh' },
    ranks: { crown: 'Khan/Khatun,Noyan,Darkhan,Darughachi', state: 'Zasag Darga,Gishuun,Zangi,Bagiin Darga', arms: 'Tumenbashi,Mingghan,Jaghun,Arban', faith: 'Ikh Bagshi,Bagshi,Khuvraga,Takhilch' },
    nations: { crown: 'Khaganate,Khanate,Ulus', state: 'Khural,Kurultai,Aimag Union', arms: 'Horde,Tumen,Keshig', faith: 'Tengriin Ulus,Sky Mandate,Ovoo', trade: 'Ortogh,Caravan Ulus,Yam League' },
    places: 'Zakh,Yamen,Ordo,Kheshig', sight: ['Naadam Field', 'Open ground kept for wrestling, archery, and races in midsummer'],
    eras: ['the great assembly', 'the first oath of the tribes'], ways: ways(0, 2, 0, 3, 6, 6),
  },
  indian: {
    label: 'Indian', style: 'open',
    words: 'red:rakta white:shveta black:krishna golden:hema green:harita blue:nila silver:rajata bright:tejas dark:tama cold:shita burning:jvala quiet:shanta swift:shighra deep:gahana high:uccha long:dirgha old:purana young:yuva first:adi last:anta lone:eka great:maha gentle:mridu strong:bala iron:loha wise:vidya brave:vira proud:mana true:satya hidden:gupta free:mukta sharp:tikshna sweet:madhu new:nava holy:deva royal:raja beautiful:sundara star:tara river:nadi hand:hasta eye:netra voice:vani heart:hridaya blade:khadga flame:agni storm:jhanjha wind:vayu song:gita dream:svapna moon:chandra sun:surya dawn:usha winter:hemanta rain:varsha thunder:megha shadow:chhaya root:mula tree:vriksha flower:pushpa seed:bija wing:paksha claw:nakha horn:shringa bone:asthi child:putra friend:mitra gift:datta path:marga gate:dvara mountain:giri home:nivasa water:jala shore:tira hill:shaila valley:kandara lake:saras harbor:pattana road:patha field:kshetra garden:vatika forest:vana island:dvipa bridge:setu well:kupa market:hatta tower:shikhara wall:prakara stone:shila hearth:kunda crossing:tirtha light:jyoti sky:vyoma edge:koti cliff:kuta city:pura fort:durga ship:nauka sea:sagara law:dharma house:griha salt:lavana harvest:shasya book:grantha bell:ghanta lamp:dipa wheel:chakra spring:vasanta plow:hala net:jala mine:khani speech:bhasha tongue:jihva word:shabda war:yuddha stranger:videshi death:mrityu',
    men: 'Ajay=Unconquered,Amar=Immortal,Anand=Joy,Arjun=Bright,Ashok=Without Sorrow,Bharat=Upheld,Chandra=Moon,Deepak=Lamp,Dev=Divine,Govind=Finder of Cows,Harsha=Joy,Indra=Lord of Rain,Jayant=Victorious,Karan=Skilled,Kiran=Ray of Light,Mahesh=Great Ruler,Mohan=Enchanting,Nikhil=Whole,Pranav=Sacred Syllable,Rajan=King,Ranjit=Victor in Battle,Rohan=Rising,Samudra=Ocean,Sanjay=Triumphant,Siddharth=Goal Achieved,Surya=Sun,Varun=Lord of the Waters,Vijay=Victory,Vikram=Valor',
    women: 'Aditi=Boundless,Amrita=Nectar of Life,Ananya=Matchless,Anjali=Offering,Asha=Hope,Chitra=Picture,Devi=Goddess,Gauri=Fair,Gita=Song,Indira=Splendor,Jaya=Victory,Jyoti=Light,Kamala=Lotus,Kavita=Poem,Lakshmi=Good Fortune,Lalita=Playful,Leela=Play,Maya=Illusion,Meera=Ocean,Nalini=Lotus Pond,Padma=Lotus,Priya=Beloved,Radha=Success,Rani=Queen,Savitri=Of the Sun,Shanti=Peace,Sita=Furrow,Tara=Star,Uma=Tranquility,Usha=Dawn',
    family: { list: 'Acharya=Teacher,Bhatt=Scholar,Chaudhary=Holder of Four,Desai=Landlord,Joshi=Astronomer,Kumar=Prince,Lohar=Smith,Mehta=Accountant,Nair=Leader,Pandit=Learned,Patel=Village Head,Rao=King,Sharma=Shelter,Singh=Lion,Sonar=Goldsmith,Thakur=Lord,Trivedi=Knower of Three Books,Varma=Armor,Vaidya=Physician' },
    people: 'vasi ika eya',
    rulers: { crown: 'Maharaja/Maharani', state: 'Rashtrapati', arms: 'Mahasenapati', faith: 'Mahant', trade: 'Shreshthi' },
    ranks: { crown: 'Raja/Rani,Mahasamanta,Samanta,Bhogapati', state: 'Rajyapal,Sabhasad,Adhyaksha,Sarpanch', arms: 'Senapati,Nayaka,Durgapala,Gulmapati', faith: 'Acharya,Purohit,Swami,Pujari' },
    nations: { crown: 'Samrajya,Raj,Maharajya', state: 'Ganarajya,Sabha,Mahajanapada', arms: 'Sena,Nayakate,Chakravyuha', faith: 'Matha,Sangha,Dharmarajya', trade: 'Shreni,Nigam,Merchant Mandala' },
    places: 'Bazaar,Sabha,Mahal,Durg', sight: ['Stepwell', 'Deep terraced stone stairs descending several stories to a shaded groundwater basin'],
    eras: ['the great coronation', 'the turning of the age'], ways: ways(3, 0, 8, 0, 6, 2),
  },
  chinese: {
    label: 'Chinese', style: 'clipped',
    words: 'red:hong white:bai black:hei golden:jin green:lu blue:lan silver:yin grey:hui bright:ming dark:an cold:han burning:ran quiet:jing swift:kuai deep:shen high:gao long:chang old:gu young:shao first:chu last:mo lone:du great:da gentle:rou strong:qiang iron:tie wise:zhi brave:yong proud:ao true:zhen hidden:yin free:you sharp:rui sweet:tian bitter:ku twin:shuang hollow:kong new:xin holy:sheng royal:wang star:xing river:he hand:shou eye:mu voice:sheng heart:xin blade:dao flame:yan storm:bao wind:feng song:ge dream:meng moon:yue sun:ri dawn:xiao dusk:mu winter:dong rain:yu thunder:lei shadow:ying root:gen tree:shu flower:hua seed:zhong wing:yi claw:zhua horn:jiao bone:gu child:zi friend:you gift:li oath:shi path:jing gate:men mountain:shan home:jia water:shui shore:an hill:ling valley:gu lake:hu harbor:gang road:lu field:tian garden:yuan forest:lin island:dao bay:wan bridge:qiao well:jing market:shi tower:ta wall:qiang stone:shi hearth:zao crossing:du light:guang sky:tian edge:bian cliff:ya city:zhou fort:cheng forge:lian ship:chuan sea:hai law:fa house:fang salt:yan harvest:qiu book:shu bell:zhong anchor:mao lamp:deng wheel:lun spring:quan plow:li net:wang mine:kuang speech:hua tongue:she word:yu war:zhan stranger:ke death:si',
    men: 'An=Peace,Bo=Eldest,Chen=Morning,Cheng=Accomplished,De=Virtue,Fei=Soaring,Feng=Wind,Gang=Steel,Guang=Light,Haoran=Vast,Hong=Wild Swan,Jian=Build,Jianguo=Build the Nation,Jun=Handsome,Kun=Earth,Long=Dragon,Ming=Bright,Ning=Tranquil,Peng=Giant Bird,Qiang=Strong,Rong=Glory,Shun=Smooth,Tao=Great Waves,Wei=Mighty,Wen=Cultured,Xiong=Hero,Yang=Sunlight,Yi=Resolute,Yong=Brave,Zhen=Shake,Zihan=Learned',
    women: 'Ai=Love,Chunhua=Spring Flower,Dai=Dark Brow,Fang=Fragrant,Hui=Bright,Jiayi=Joyful,Jing=Quiet,Juan=Graceful,Lan=Orchid,Lanfen=Scent of Orchids,Lian=Lotus,Lihua=Pear Blossom,Lin=Fine Jade,Ling=Clever,Mei=Beautiful,Meiling=Beautiful Chime,Meng=Dream,Ping=Peaceful,Qing=Clear,Qiu=Autumn,Rui=Lucky,Shu=Gentle,Xia=Rosy Cloud,Xiaoyan=Little Swallow,Xiu=Elegant,Xue=Snow,Yan=Swallow,Ying=Petal,Yue=Moon,Yulan=Jade Orchid,Zhenzhen=Precious',
    family: { list: 'Wang=King,Li=Plum,Zhang=Bow Maker,Liu=Battle Axe,Chen=Morning,Yang=Poplar,Huang=Yellow,Zhou=Circle,Wu=Of Wu,Xu=Slow,Sun=Grandchild,Ma=Horse,Zhu=Vermilion,Lin=Forest,Guo=Outer Wall,Luo=Net,Shi=Stone,Jin=Gold,Lei=Thunder,Bai=White,Tao=Potter,Shen=Deep,Jiang=River,Sima=Master of Horses,Ouyang=South of Mount Ou,Zhuge=Of the Ge Clan,Shangguan=High Official,Situ=Master of Works' },
    people: 'ren min zu',
    rulers: { crown: 'Huangdi/Nuhuang', state: 'Zongtong', arms: 'Dajiangjun', faith: 'Tianshi', trade: 'Huizhang' },
    ranks: { crown: 'Gong,Hou,Bo,Taishou', state: 'Zongdu,Yiyuan,Zhifu,Xianling', arms: 'Dudu,Jiangjun,Duwei,Xiaowei', faith: 'Guoshi,Fangzhang,Zhuchi,Daoshi' },
    nations: { crown: 'Dynasty,Celestial Court,Tianxia', state: 'Minguo,Gonghe,Yamen', arms: 'Banner Army,Protectorate,Warlordate', faith: 'Mandate of Heaven,Taiping,Celestial Way', trade: 'Gongsi,Hang,Huiguan' },
    places: 'Shichang,Yamen,Gong,Guan', sight: ['Scholar’s Garden', 'Ponds, rocks, and pavilions, arranged so that no two views are alike'],
    eras: ['the yellow ancestor', 'the unification of the kingdoms'], ways: ways(8, 1, 6, 9, 9, 9),
  },
  japanese: {
    label: 'Japanese', style: 'open',
    words: 'red:aka white:shiro black:kuro golden:kana green:midori blue:ao silver:gin grey:hai bright:aki dark:kura cold:samu quiet:shizu swift:haya deep:fuka high:taka long:naga old:furu young:waka first:hatsu last:sue lone:hito great:o gentle:yasu strong:tsuyo iron:tetsu wise:sato brave:isa true:ma hidden:kakure sharp:toga sweet:ama bitter:niga twin:futa new:ara holy:kami royal:miya star:hoshi river:kawa hand:te eye:me voice:koe heart:kokoro blade:katana flame:honoo storm:arashi wind:kaze song:uta dream:yume moon:tsuki sun:hi dawn:asa dusk:yu winter:fuyu rain:ame thunder:kaminari shadow:kage root:ne tree:ki flower:hana seed:tane wing:hane claw:tsume horn:tsuno bone:hone child:ko friend:tomo gift:okuri oath:chikai path:michi gate:mon mountain:yama ember:oki home:ie water:mizu shore:hama hill:oka valley:tani lake:mizuumi harbor:minato road:ji field:no garden:sono forest:mori island:shima bay:ura bridge:hashi well:i market:ichi tower:to wall:kabe stone:ishi hearth:kama light:hikari sky:sora edge:hata cliff:saki city:machi fort:shiro forge:kaji ship:fune sea:umi law:nori house:ya salt:shio loom:hata harvest:minori book:fumi bell:kane anchor:ikari lamp:akari wheel:kuruma spring:izumi plow:suki net:ami speech:kotoba tongue:shita word:koto war:ikusa stranger:tabi death:shi',
    men: 'Akira=Bright,Daichi=Great Earth,Daisuke=Great Help,Goro=Fifth Son,Hajime=Beginning,Haruto=Soaring Sunlight,Hayato=Falcon Person,Hideo=Excellent Man,Hiroshi=Generous,Isamu=Courage,Jiro=Second Son,Katsu=Victory,Kazuo=First Man,Kenji=Strong Second Son,Kiyoshi=Pure,Makoto=Sincerity,Mamoru=Protector,Masao=Righteous Man,Minoru=Bear Fruit,Nobu=Trust,Osamu=Disciplined,Ren=Lotus,Ryu=Dragon,Saburo=Third Son,Shigeru=Luxuriant,Takeshi=Warrior,Taro=Eldest Son,Tsuyoshi=Strong,Yoshio=Good Man,Yutaka=Abundant',
    women: 'Aiko=Beloved Child,Akemi=Bright Beauty,Asami=Morning Beauty,Ayame=Iris,Chiyo=Thousand Generations,Emi=Beautiful Blessing,Fumiko=Child of Letters,Hana=Flower,Haruka=Distant,Hikari=Light,Hoshiko=Child of the Stars,Izumi=Spring Water,Kaede=Maple,Kazumi=Harmonious Beauty,Keiko=Blessed Child,Kiku=Chrysanthemum,Mai=Dance,Mariko=Child of True Reason,Masako=Proper Child,Michiko=Child of Beauty and Wisdom,Midori=Green,Naomi=Honest Beauty,Natsuki=Summer Hope,Rin=Dignified,Sachiko=Child of Joy,Sakura=Cherry Blossom,Setsuko=Child of Seasons,Shizuka=Quiet,Tomoe=Friend and Blessing,Umeko=Child of the Plum,Yuki=Snow,Yumi=Archery Bow',
    family: { list: 'Suzuki=Bell Tree,Takahashi=High Bridge,Tanaka=Middle of the Field,Watanabe=By the Crossing,Yamamoto=Foot of the Mountain,Nakamura=Middle Village,Kobayashi=Small Forest,Inoue=Above the Well,Kimura=Tree Village,Matsumoto=Foot of the Pine,Shimizu=Clear Water,Ishikawa=Stone River,Fujita=Wisteria Field,Okada=Hill Field,Hasegawa=Long Valley River,Miyamoto=Foot of the Shrine,Kurosawa=Black Marsh,Oda=Weaving Field,Mori=Forest,Shimazu=Island Harbor', pair: true },
    people: 'jin bito min',
    rulers: { crown: 'Tenno', state: 'Soridaijin', arms: 'Shogun', faith: 'Kannushi', trade: 'Otona' },
    ranks: { crown: 'Kokushi,Daimyo,Jito,Daikan', state: 'Chiji,Giin,Gunji,Soncho', arms: 'Taisho,Hatamoto,Karo,Bugyo', faith: 'Guji,Negi,Miyazukasa,Hafuri' },
    nations: { crown: 'Chrysanthemum Court,Kokutei,Imperial Dynasty', state: 'Kokkai,Renmei,Kyowakoku', arms: 'Shogunate,Bakufu,Domain', faith: 'Jingu,Great Shrine,Honzan', trade: 'Zaibatsu,Za,Shokai' },
    places: 'Ichiba,Yakusho,Gosho,Shiro', sight: ['Hot Springs', 'Bathhouses along a steaming stream, each with its own paper lanterns'],
    eras: ['the first enthronement', 'the great peace'], ways: ways(5, 7, 6, 9, 6, 7),
  },
  maori: {
    label: 'Māori', style: 'open', after: true,
    words: 'red:kura white:ma black:pango golden:koura green:kakariki blue:kahurangi silver:hiriwa bright:marama dark:pouri cold:makariri burning:wera quiet:marino swift:tere deep:hohonu high:teitei long:roa old:tawhito young:hou first:tuatahi last:mutunga lone:tahi great:nui gentle:ngawari strong:kaha iron:rino wise:mohio brave:toa proud:whakahi true:pono hidden:ngaro free:watea sharp:koi bitter:kawa sweet:reka twin:mahanga new:hou holy:tapu star:whetu river:awa hand:ringa eye:karu voice:reo heart:manawa blade:mata flame:mura storm:tupuhi wind:hau song:waiata dream:moe moon:marama sun:ra dawn:ata winter:takurua rain:ua thunder:whatitiri shadow:atarangi root:paiaka tree:rakau flower:putiputi seed:kakano wing:parirau horn:haona bone:iwi child:tama friend:hoa gift:koha oath:oati path:ara gate:keti mountain:maunga home:kainga water:wai shore:tahatai hill:puke valley:awaawa lake:roto harbor:whanga road:huarahi field:mara garden:maara forest:ngahere island:motu bay:kokoru bridge:piriti well:poka market:makete tower:pourewa wall:patu stone:kohatu hearth:takuahi light:ao sky:rangi edge:taha cliff:pari city:taone fort:pa ship:waka sea:moana law:ture house:whare salt:tote harvest:hauhake book:pukapuka bell:pere anchor:punga lamp:rama wheel:wira spring:puna plow:parau net:kupenga mine:keri speech:korero tongue:arero word:kupu war:pakanga stranger:manuhiri death:mate',
    men: 'Anaru=Brave,Ariki=Chief,Hemi=Supplanter,Hoani=God Is Gracious,Hohepa=He Will Add,Ihaia=Salvation,Kahu=Hawk,Kauri=Great Tree,Kiwa=Guardian of the Sea,Kupe=Navigator,Maui=Trickster Hero,Mikaere=Who Is Like God,Nikau=Palm Tree,Paora=Small,Rangi=Sky,Rawiri=Beloved,Rewi=Heard,Tama=Son,Tamati=Twin,Tane=Man,Tangaroa=Lord of the Sea,Tawhiri=Lord of the Winds,Tiaki=Guard,Toa=Warrior,Turi=Knee,Wiremu=Resolute Protector',
    women: 'Ahorangi=Teacher,Anahera=Angel,Aroha=Love,Awhina=Help,Hana=Glow,Hinemoa=Maiden of the Moa,Huia=Prized Bird,Kahurangi=Precious,Kaia=Food Gatherer,Kiri=Skin,Kora=Spark,Kura=Treasure,Mahina=Moon,Maia=Brave,Manaia=Guardian Figure,Marama=Moon,Mere=Beloved,Moana=Ocean,Ngaio=Small Tree,Ngaire=Silver Fern,Pania=Of the Reef,Roimata=Tears,Tui=Songbird,Wairere=Waterfall,Whetu=Star,Wikitoria=Victory',
    family: { list: 'Parata=Of the Great Tide,Tamihana=Son of Thomas,Heke=Descend,Waititi=Little Water', pair: true },
    people: 'hau tini kai',
    rulers: { crown: 'Ariki Nui', state: 'Pirimia', arms: 'Rangatira Toa', faith: 'Tohunga Nui', trade: 'Kaihoko Matua' },
    ranks: { crown: 'Ariki,Rangatira,Kaumatua,Kaitiaki', state: 'Kawana,Mangai,Tumuaki,Kaiwhakahaere', arms: 'Tianara,Kaihautu,Kapene,Kaitiaki Pa', faith: 'Tohunga,Ahorangi,Kaikarakia,Tuahu' },
    nations: { crown: 'Kingitanga,Rangatiratanga,High Mana', state: 'Kotahitanga,Runanga,Paremata', arms: 'Taua,Ope,Tauwhainga', faith: 'Wananga,Tapu Lands,Atua Realm', trade: 'Hokohoko,Waka League,Kamupene' },
    places: 'Makete,Wharenui,Pa Ariki,Pa', sight: ['Marae', 'Carved meeting house and lawn, where visitors are called in one group at a time'],
    eras: ['the landing of the first canoe', 'the fishing up of the land'], ways: ways(3, 4, 1, 4, 6, 10),
  },
  nahua: {
    label: 'Aztec', style: 'clicking', drop: /(tl|tli|li|in)$/,
    words: 'red:chichil white:iztac black:tlil golden:teocuitl|coz green:xox blue:texoh cold:itztic burning:tlatla high:huecapan|huecap old:huehue first:ce last:tlami great:huey strong:chicahua wise:tlamat true:nelli new:yancuic holy:teo star:citlalin river:atoyatl hand:maitl|ma eye:ixtli voice:tozquitl heart:yollotl flame:tletl wind:ehecatl song:cuicatl dream:temictli moon:metztli sun:tonatiuh dawn:tlahuizcal|tlahuiz rain:quiahuitl shadow:cehualli root:nelhuatl tree:cuahuitl flower:xochitl seed:achtli wing:atlapalli bone:omitl child:conetl friend:icniuhtli|icniuh path:ohtli mountain:tepetl home:chantli water:atl shore:atentli hill:tepetontli|tepeton lake:amanalli road:ohtli field:milli garden:xochimilli|xochimil forest:cuauhtla island:tlalhuactli|tlalhuac market:tianquiztli|tianquiz wall:tenamitl stone:tetl hearth:tlecuilli light:tlanextli sky:ilhuicatl edge:tentli cliff:texcalli city:altepetl|altepe fort:tlatzin ship:acalli sea:hueyatl law:nahuatilli house:calli salt:iztatl harvest:pixquitl book:amoxtli spring:ameyalli net:matlatl mine:tlallan speech:tlahtolli tongue:nenepilli word:tlahtoa war:yaotl stranger:chontalli|chontal death:miquiztli|miquiz',
    men: 'Acatl=Reed,Ahuitzotl=Water Beast,Axayacatl=Water Mask,Chimalli=Shield,Coatl=Serpent,Cuauhtemoc=Descending Eagle,Cuauhtli=Eagle,Cuetlachtli=Wolf,Itzcoatl=Obsidian Serpent,Itztli=Obsidian,Matlal=Dark Green,Mazatl=Deer,Moctezuma=Frowning Lord,Necalli=Battle,Ocelotl=Jaguar,Ohtli=Road,Ollin=Movement,Tecpatl=Flint,Tenoch=Stone Cactus,Tepiltzin=Honored Son,Tezcatl=Mirror,Tlacaelel=Noble Heart,Tochtli=Rabbit,Tonatiuh=Sun,Xicotl=Bee,Xiuhtecuhtli=Lord of the Year,Yaotl=Warrior,Yolotl=Heart',
    women: 'Ameyalli=Spring Water,Centehua=Only One,Chalchiuh=Jade,Citlali=Star,Coszcatl=Necklace,Ehecatl=Wind,Eztli=Blood,Huitzilin=Hummingbird,Ixchel=Rainbow Lady,Izel=Unique,Malinalli=Twisted Grass,Metztli=Moon,Nelli=Truth,Nenetl=Doll,Papalotl=Butterfly,Quetzalli=Precious Feather,Teicuih=Younger Sister,Tepin=Little One,Tlalli=Earth,Tonalnan=Mother of Light,Xilonen=Young Maize,Xochitl=Flower,Xoco=Youngest Sister,Yaretzi=Forever Loved,Yoltzin=Little Heart',
    family: { list: 'Tecuhtli=Lord,Amantecatl=Feather Worker,Pochtecatl=Merchant,Tlacuilo=Scribe,Tolteca=Artisan,Tepaneca=Of the Stone Bridge,Michhua=Fisher,Tlamatini=Philosopher,Cuicani=Singer,Calpixqui=Steward,Temilotzin=Little Stone Column,Tlahuicole=He of the Red Clay,Xiconoc=At the Bee Hill', ends: 'catl tzin huaca', pair: true },
    people: 'teca eca meca',
    rulers: { crown: 'Huey Tlatoani/Cihuatlatoani', state: 'Cihuacoatl', arms: 'Tlacochcalcatl', faith: 'Teotecuhtli', trade: 'Pochtecatlatoque' },
    ranks: { crown: 'Tlatoani,Tecuhtli,Pilli,Calpixqui', state: 'Tecuhtlatoque,Tlatocan,Calpullec,Teachcauh', arms: 'Tlacateccatl,Cuauhtlato,Otomitl,Tequihua', faith: 'Quetzalcoatl,Tlamacazqui,Tlenamacac,Calmecac' },
    nations: { crown: 'Tlatocayotl,Excan Tlatoloyan,Great Altepetl', state: 'Altepetl,Calpulli League,Tecpan', arms: 'Eagle Order,Jaguar Order,Flower War Host', faith: 'Teocalli,Fifth Sun,Calmecac', trade: 'Pochteca,Tianquiztli,Feather Road' },
    places: 'Tianguis,Tecpan,Tecalli,Tenamitl', sight: ['Floating Gardens', 'Flower beds built out over the water and poled from place to place'],
    eras: ['the fifth sun', 'the eagle on the cactus'], ways: ways(8, 1, 6, 0, 1, 3),
  },
  andean: {
    label: 'Inca', style: 'clicking',
    words: 'red:puka white:yurak black:yana golden:qori green:qomer blue:anqas silver:qolqe grey:oqe bright:kanchi dark:tuta cold:chiri burning:rauraq quiet:chin swift:utqa deep:ukhu high:hanaq long:suni old:machu young:wayna first:nawpa last:qhipa lone:sapa great:hatun gentle:llamp strong:sinchi iron:qillay wise:amauta brave:auqa true:cheqaq hidden:pakasqa free:qispi sharp:thupa sweet:miski bitter:hayaq new:musoq holy:willka royal:qhapaq beautiful:sumaq star:chaska river:mayu hand:maki eye:nawi voice:kunka heart:sonqo blade:tumi flame:nina storm:tamya wind:wayra song:taki dream:mosqoy moon:killa sun:inti dawn:illari winter:chirau rain:para thunder:illapa shadow:llantu root:saphi tree:sacha flower:tika seed:muhu wing:rapra claw:sillu horn:waqra bone:tullu child:churi friend:kawsa gift:sunay path:nan gate:punku mountain:orqo home:llaqta water:yaku shore:pata hill:moqo valley:qhichwa lake:qocha road:naan field:pampa garden:muya forest:yunka island:wata bridge:chaka well:pukyu market:qhatu tower:sayaq wall:pirqa stone:rumi hearth:qoncha crossing:chimpa light:achki sky:pacha edge:kantu cliff:qaqa city:marka fort:pukara ship:wampu sea:mama law:kamachi house:wasi salt:kachi loom:away harvest:aymuray book:khipu bell:saqra lamp:kancha spring:paqcha plow:taklla net:lika mine:qoya speech:simi tongue:qallu word:rimay war:awqay stranger:runa death:wanuy',
    men: 'Amaru=Great Serpent,Anka=Eagle,Apu=Mountain Lord,Asiri=Smiling,Atahualpa=Fortunate in War,Atoq=Fox,Chaska=Star,Haylli=Song of Triumph,Huascar=Chain,Illapa=Lightning,Inti=Sun,Kuntur=Condor,Kusi=Happy,Manco=Foundation,Ollanta=Warrior,Pachakuti=World Turner,Pariwana=Flamingo,Puma=Mountain Lion,Qhawa=Watcher,Rimaq=Speaker,Rumi=Stone,Sayri=Tobacco,Sinchi=Strong,Tupaq=Royal,Titu=Generous,Urqu=Mountain,Waman=Hawk,Wayra=Wind,Yupanqui=Honored',
    women: 'Achiq=Bright,Anahi=Ceibo Flower,Chami=Small,Chimpu=Halo,Cusi=Joyful,Illari=Daybreak,Illika=Light,Killa=Moon,Koya=Queen,Kukuli=White Dove,Llika=Lace,Nayaraq=Of Many Wishes,Nina=Fire,Ocllo=Pure,Phuyu=Cloud,Qori=Gold,Quyllur=Bright Star,Raymi=Festival,Sami=Fortune,Samin=Blessed,Sisa=Flower,Sumaq=Beautiful,Suyana=Hope,Tamya=Rain,Tika=Blossom,Urpi=Dove,Wara=Night Star,Yma=Beauty',
    family: { list: 'Mamani=Falcon,Quispe=Free,Condori=Condor,Huaman=Hawk,Choque=Gold,Yupanqui=Honored,Apaza=Carrier,Colque=Silver,Cusi=Joy,Huanca=Great Stone,Inca=Ruler,Paucar=Many-Colored,Poma=Mountain Lion,Sulca=Youngest,Tupac=Royal,Vilca=Sacred', pair: true },
    people: 'kuna runa yoq',
    rulers: { crown: 'Sapa Inka/Qoya', state: 'Inkap Rantin', arms: 'Apusquipay', faith: 'Willaq Umu', trade: 'Mindala' },
    ranks: { crown: 'Suyuyuq Apu,Tukuy Rikuq,Kuraka,Michuq', state: 'Apukuna,Kamayuq,Llaqta Kamayuq,Varayuq', arms: 'Hatun Apu,Waranqa Kamayuq,Pachaka Kamayuq,Pukara Kamayuq', faith: 'Hatun Willaq,Yana Willaq,Umu,Mamakuna' },
    nations: { crown: 'Suyu,Four Quarters,Qhapaq Realm', state: 'Ayllu League,Kamachiq,Minka', arms: 'Awqa,Sinchi Host,Pukara Realm', faith: 'Willka Suyu,Inti Realm,Coricancha', trade: 'Qhatu League,Llama Road,Mindala' },
    places: 'Qhatu,Kallanka,Kancha,Pukara', sight: ['Terraces', 'Planted terraces stepping down the hill, each a little warmer than the last'],
    eras: ['the emergence from the caves', 'the turning over of the world'], ways: ways(0, 4, 0, 8, 1, 3),
  },
  swahili: {
    label: 'Swahili', style: 'open', after: true,
    words: 'red:ekundu white:eupe black:eusi golden:dhahabu green:kijani blue:buluu silver:fedha bright:angavu dark:giza cold:baridi burning:moto quiet:kimya swift:haraka deep:kina high:juu long:refu old:kongwe young:changa first:kwanza last:mwisho lone:peke great:kuu gentle:pole strong:imara iron:chuma wise:busara brave:shujaa true:kweli hidden:siri free:huru sharp:kali patient:subira bitter:chungu sweet:tamu twin:pacha new:mpya holy:takatifu star:nyota river:mto hand:mkono eye:jicho voice:sauti heart:moyo blade:upanga flame:mwali storm:dhoruba wind:upepo song:wimbo dream:ndoto moon:mwezi sun:jua dawn:alfajiri dusk:machweo rain:mvua thunder:radi shadow:kivuli root:mzizi tree:mti flower:ua seed:mbegu wing:bawa horn:pembe bone:mfupa hunter:mwinda child:mtoto friend:rafiki gift:zawadi oath:kiapo path:njia gate:lango mountain:mlima ember:kaa home:nyumbani water:maji shore:pwani hill:kilima valley:bonde lake:ziwa harbor:bandari road:barabara field:shamba garden:bustani forest:msitu island:kisiwa bay:ghuba bridge:daraja well:kisima market:soko tower:mnara wall:ukuta stone:jiwe hearth:jiko light:nuru sky:anga edge:ukingo cliff:jabali city:mji fort:ngome ship:jahazi sea:bahari law:sheria house:nyumba salt:chumvi harvest:mavuno book:kitabu bell:kengele anchor:nanga lamp:taa wheel:gurudumu spring:chemchemi plow:plau net:wavu mine:mgodi speech:usemi tongue:ulimi word:neno war:vita stranger:mgeni death:kifo',
    men: 'Abasi=Stern,Azizi=Precious,Baraka=Blessing,Bakari=Promising,Chane=Dependable,Faraji=Consolation,Hamisi=Born on Thursday,Imara=Firm,Jabari=Brave,Jahi=Dignity,Jasiri=Bold,Jelani=Mighty,Juma=Born on Friday,Kamau=Quiet Warrior,Khamisi=Born on Thursday,Kito=Jewel,Kondo=War,Mosi=Firstborn,Nuru=Light,Rafiki=Friend,Rashidi=Rightly Guided,Safari=Journey,Sefu=Sword,Simba=Lion,Sudi=Luck,Tembo=Elephant,Zuberi=Strong',
    women: 'Adia=Gift,Aisha=Living,Amani=Peace,Asha=Life,Asani=Rebellious,Bahati=Luck,Dalia=Gentle,Eshe=Life,Furaha=Joy,Imani=Faith,Jamila=Beautiful,Kamaria=Like the Moon,Kesi=Born in Hard Times,Lulu=Pearl,Malaika=Angel,Marjani=Coral,Mwanaidi=Born at the Festival,Neema=Grace,Nia=Purpose,Nyota=Star,Paka=Cat,Pendo=Love,Rehema=Mercy,Saida=Happy,Sanaa=Art,Shani=Marvelous,Subira=Patience,Tumaini=Hope,Zahra=Flower,Zawadi=Gift,Zuri=Beautiful',
    family: { list: 'Mfinyanzi=Potter,Mhunzi=Smith,Mvuvi=Fisher,Mkulima=Farmer,Mwalimu=Teacher,Mwinda=Hunter,Mfalme=King,Mganga=Healer,Nahodha=Captain,Seremala=Carpenter,Mshairi=Poet,Chui=Leopard,Kipanga=Falcon,Kiboko=Hippopotamus,Mchungaji=Shepherd,Mjenzi=Builder,Mwandishi=Writer', pair: true },
    people: 'ni wa ani',
    rulers: { crown: 'Mfalme/Malkia', state: 'Rais', arms: 'Amiri Jeshi', faith: 'Kuhani Mkuu', trade: 'Tajiri Mkuu' },
    ranks: { crown: 'Mtemi,Jumbe,Liwali,Akida', state: 'Gavana,Mbunge,Diwani,Balozi', arms: 'Jemadari,Kanali,Kapteni,Askari Mkuu', faith: 'Kuhani,Mwalimu,Mzee,Mlinzi' },
    nations: { crown: 'Ufalme,Himaya,Great Throne', state: 'Jamhuri,Baraza,Umoja', arms: 'Jeshi,Ngome,Majeshi', faith: 'Hekalu,Ukuhani,Sacred Shore', trade: 'Dhow League,Biashara,Monsoon League' },
    places: 'Soko,Baraza,Ikulu,Ngome', sight: ['Baraza Benches', 'Stone benches along the walls, where the news of the day is argued over coffee'],
    eras: ['the first monsoon voyage', 'the building of the coral town'], ways: ways(3, 5, 0, 4, 9, 8),
  },
};

export const CULTURE_IDS = Object.keys(CULTURES) as CultureId[];

const split = (list: string) => list.split(',').map((x) => x.split('=') as [string, string]);

export interface Culture extends Omit<Source, 'words' | 'men' | 'women' | 'family' | 'people' | 'places'> {
  words: Map<string, string>;
  /** The form of a word that something can be added to */
  stems: Map<string, string>;
  men: [string, string][];
  women: [string, string][];
  family: { list: [string, string][]; child?: string; ends: string[]; pair: boolean };
  people: string[];
  places: { market: string; hall: string; palace: string; fort: string };
}

const ready = new Map<CultureId, Culture>();
export function cultureOf(id: CultureId | undefined): Culture | undefined {
  if (!id || !Object.hasOwn(CULTURES, id)) return undefined;
  let made = ready.get(id);
  if (made) return made;
  const c = CULTURES[id], words = new Map<string, string>(), stems = new Map<string, string>();
  for (const entry of c.words.split(' ')) {
    const [meaning, forms] = entry.split(':'), [word, stem] = forms.split('|');
    words.set(meaning, word);
    stems.set(meaning, stem ?? (c.drop ? word.replace(c.drop, '') : word));
  }
  const [market, hall, palace, fort] = c.places.split(',');
  made = {
    ...c, words, stems, men: split(c.men), women: split(c.women), people: c.people.split(' '), places: { market, hall, palace, fort },
    family: { list: c.family.list ? split(c.family.list) : [], child: c.family.child, ends: c.family.ends?.split(' ') ?? [], pair: !!c.family.pair },
  };
  ready.set(id, made);
  return made;
}

/** Kinds of nation in the culture, such as "Tsardom", or none when it has no word for the government. */
export const nationNouns = (id: CultureId | undefined, type: GovernmentSubType) => {
  const role = ROLE_OF[type], c = cultureOf(id);
  return c && role ? c.nations[role].split(',') : undefined;
};
export const rulerTitles = (id: CultureId | undefined, type: GovernmentSubType | undefined) => {
  const role = type && ROLE_OF[type], c = cultureOf(id);
  return c && role ? c.rulers[role].split('/') : undefined;
};
/** `level` runs from 0, the largest division, to 3, a single world. */
export const officeTitles = (id: CultureId | undefined, type: GovernmentSubType, level: number) => {
  const role = ROLE_OF[type], c = cultureOf(id);
  return c && role && role !== 'trade' ? c.ranks[role].split(',')[level]?.split('/') : undefined;
};

let ranks: Map<string, string> | undefined;
/** What the foreign title of a ruler comes to in English, or nothing for an English one. */
export function rulerRank(title: string): string | undefined {
  ranks ??= new Map(CULTURE_IDS.flatMap((id) => (Object.keys(CULTURES[id].rulers) as Role[]).flatMap((role) =>
    CULTURES[id].rulers[role].split('/').map((t, i): [string, string] => [t, RULER_RANK[role][i]]))));
  return ranks.get(title);
}
