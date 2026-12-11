import type { LoadedPdfSource } from '../utils/pdfLoader';

export interface BrochureSpecRow {
  label: string;
  modelA: string;
  modelB: string;
  modelC: string;
}

export interface BrochureHighlight {
  metric: string;
  unit: string;
  caption: string;
}

export interface BrochurePageContent {
  pageNumber: number;
  kind: 'cover' | 'editorial' | 'features' | 'acoustics' | 'specs' | 'installation' | 'pricing' | 'back';
  kicker: string;
  title: string;
  subtitle: string;
  body: string[];
  highlights?: BrochureHighlight[];
  specs?: BrochureSpecRow[];
  specHeaders?: [string, string, string, string];
  callout?: {
    label: string;
    value: string;
    note: string;
  };
  bullets?: string[];
}

export interface FolderDocument {
  id: string;
  anchor: number;
  title: string;
  shortLabel: string;
  edition: string;
  category: string;
  pageCount: number;
  pageAspectRatio?: number;
  accentColor: string;
  coverBg: string;
  coverSecondary: string;
  coverInk: string;
  coverSubInk: string;
  coverTagline: string;
  coverEnergyClass: string;
  coverIllustrationStyle: 'daikin-sleek' | 'mitsubishi-titanium' | 'heatpump-villa';
  summary: string;
  pages: BrochurePageContent[];
  pdfSource?: LoadedPdfSource;
}

export const FOLDERS: FolderDocument[] = [
  {
    id: 'daikin-perfera-2026',
    anchor: 1,
    title: 'Daikin Perfera 2026',
    shortLabel: 'Daikin Perfera',
    edition: 'Voorjaar / Zomer 2026',
    category: 'Airconditioning & Luchtzuivering',
    pageCount: 8,
    accentColor: '#c6a064',
    coverBg: '#062119',
    coverSecondary: '#0f382c',
    coverInk: '#f7f2e8',
    coverSubInk: '#d4b072',
    coverTagline: 'Fluisterstil koelen, verwarmen en lucht zuiveren met Flash Streamer.',
    coverEnergyClass: 'A+++',
    coverIllustrationStyle: 'daikin-sleek',
    summary: 'All-season wandmodel met A+++ rendement, 19 dB(A) stille werking en geïntegreerde luchtreiniging.',
    pages: [
      {
        pageNumber: 1,
        kind: 'cover',
        kicker: 'COLLECTIE 2026 · KLIMAATCOMFORT',
        title: 'Daikin Perfera 2026',
        subtitle: 'Europees topdesign voor fluisterstil koelen & gasloos verwarmen',
        body: [
          'Ontworpen voor het Nederlandse klimaat met A+++ seizoensrendement en ingebouwde Flash Streamer luchtreiniging.',
        ],
        highlights: [
          { metric: 'A+++', unit: 'SEER 8.65', caption: 'Koelen & verwarmen' },
          { metric: '19', unit: 'dB(A)', caption: 'Fluisterstille nachtstand' },
          { metric: 'R-32', unit: 'Koudemiddel', caption: '68% lagere CO₂-impact' },
        ],
      },
      {
        pageNumber: 2,
        kind: 'editorial',
        kicker: '01 · HET NIEUWE BINNENKLIMAAT',
        title: 'Vier seizoenen lang de perfecte temperatuur',
        subtitle: 'Meer dan een airconditioner: een volwaardige lucht-lucht warmtepomp',
        body: [
          'De vernieuwde Daikin Perfera 2026 brengt Scandinavische rust en Japanse precisie samen in een slank mat-wit wandmodel. Waar conventionele systemen alleen koelen in juli, verwarmt de Perfera efficiënt tot een buitentemperatuur van -20 °C.',
          'Dankzij de slimme 2-zone bewegingssensor richt het toestel de luchtstroom automatisch weg van personen in de ruimte, waardoor tocht verleden tijd is. Verlaat iedereen de kamer, dan schakelt het systeem na 20 minuten over op energiebesparing.',
        ],
        highlights: [
          { metric: '80%', unit: 'Hernieuwbaar', caption: 'Warmte direct uit buitenlucht' },
          { metric: '-20°C', unit: 'Buitentemp.', caption: 'Betrouwbare winterverwarming' },
          { metric: '5 jr', unit: 'Garantie', caption: 'Inclusief F-gassen oplevering' },
        ],
      },
      {
        pageNumber: 3,
        kind: 'features',
        kicker: '02 · LUCHTZUIVERING & HYGIËNE',
        title: 'Flash Streamer technologie voor merkbaar schonere lucht',
        subtitle: 'Actieve afbraak van pollen, fijnstof en ongewenste geurtjes',
        body: [
          'Met behulp van snelle elektronen breekt de gepatenteerde Daikin Flash Streamer allergenen, schimmelsporen en vluchtige stoffen af op moleculair niveau—nog voordat de lucht de ruimte opnieuw instroomt.',
          'Het zilver-allergeenfilter en het deodoriserend titanium-apatietfilter werken continu samen zonder dure vervangingscartridges.',
        ],
        bullets: [
          '3D-luchtstroom combineert verticale en horizontale auto-swing tot in elke hoek',
          'Heat Boost warmt de woonkamer 14% sneller op na thuiskomst',
          'Onecta app met spraaksturing (Apple Home, Google Home & Alexa)',
          'Mat-witte behuizing met verborgen status-LED die dimt in het donker',
        ],
        callout: {
          label: 'Allergie-vriendelijk',
          value: '99,6%',
          note: 'Reductie van zwevende pollen en huisstofmijt-allergenen in laboratoriumtest.',
        },
      },
      {
        pageNumber: 4,
        kind: 'acoustics',
        kicker: '03 · AKOESTISCHE PRECISIE',
        title: 'Stiller dan ritselende bladeren in de nacht',
        subtitle: 'Ontwikkeld voor slaapkamers, thuiskantoren en rustige woonwijken',
        body: [
          'Met een geluidsdruk van slechts 19 dB(A) op de binnenunit hoor je de Perfera nauwelijks werken. Ook aan de buren is gedacht: de buitenunit beschikt over een stille nachtmodus die het geluidsniveau automatisch verlaagt.',
          'Elke installatie door onze STEK-gecertificeerde monteurs wordt trillingsvrij gemonteerd op rubberen dempingsbalken of muurbeugels met akoestische ontkoppeling.',
        ],
        highlights: [
          { metric: '19', unit: 'dB(A)', caption: 'Binnenunit fluisterstand' },
          { metric: '42', unit: 'dB(A)', caption: 'Buitenunit nachtmodus' },
          { metric: '0', unit: 'Tocht', caption: 'Comfortabele Coanda-luchtstroom' },
        ],
      },
      {
        pageNumber: 5,
        kind: 'specs',
        kicker: '04 · TECHNISCHE SPECIFICATIES',
        title: 'Kies het juiste vermogen per ruimte',
        subtitle: 'Overzicht van de drie meest gekozen Daikin Perfera 2026 uitvoeringen',
        body: [
          'Een exacte capaciteitsberekening voorkomt pendelen en maximaliseert het rendement. Tijdens ons vrijblijvende adviesbezoek meten wij de isolatiewaarde, glasoppervlakte en zonligging exact in.',
        ],
        specHeaders: ['Specificatie', 'FTXM25A (2,5 kW)', 'FTXM35A (3,5 kW)', 'FTXM50A (5,0 kW)'],
        specs: [
          { label: 'Geschikt voor ruimte', modelA: 'tot 28 m²', modelB: 'tot 42 m²', modelC: 'tot 60 m²' },
          { label: 'Energielabel Koelen', modelA: 'A+++ (SEER 8,65)', modelB: 'A+++ (SEER 8,65)', modelC: 'A++ (SEER 7,41)' },
          { label: 'Energielabel Verwarmen', modelA: 'A+++ (SCOP 5,10)', modelB: 'A+++ (SCOP 5,10)', modelC: 'A++ (SCOP 4,60)' },
          { label: 'Geluidsdruk binnen (laag)', modelA: '19 dB(A)', modelB: '19 dB(A)', modelC: '27 dB(A)' },
          { label: 'Afmeting H × B × D (mm)', modelA: '298 × 804 × 252', modelB: '298 × 804 × 252', modelC: '299 × 998 × 292' },
          { label: 'Standaard Wi-Fi module', modelA: 'Ja (Onecta)', modelB: 'Ja (Onecta)', modelC: 'Ja (Onecta)' },
        ],
      },
      {
        pageNumber: 6,
        kind: 'installation',
        kicker: '05 · VAKKUNDIGE MONTAGE IN ÉÉN DAG',
        title: 'Strak weggewerkt zonder zichtbare leidingen',
        subtitle: 'Van eerste inmeting tot inbedrijfstelling door eigen monteurs',
        body: [
          'Onze installatie begint met een schone werkplek en een vooraf besproken leidingtracé. Leidinggoten worden op kleur van de gevel gekozen en netjes afgekit voor een architectonisch eindresultaat.',
          'Na het vacumeren en druktesten nemen we de app-bediening en onderhoudsfilters rustig samen door.',
        ],
        bullets: [
          'Inclusief tot 4 meter koelleiding, luxe leidinggoot en condensafvoer',
          'Volledige F-gassen BRL100 certificering en druktestrapport',
          'Keuze uit opstellingsbalken op plat dak of trillingsvrije wandbeugel',
          'Optioneel jaarlijks onderhoudsplan met 5 jaar all-in garantie',
        ],
      },
      {
        pageNumber: 7,
        kind: 'pricing',
        kicker: '06 · VOORJAARSACTIE 2026',
        title: 'Compleet geïnstalleerd tegen vaste pakketprijzen',
        subtitle: 'Transparant, inclusief standaard montage, btw en inbedrijfstelling',
        body: [
          'Profiteer deze maand van onze directe voorraadlevering zonder wachttijd in het hoogseizoen. Multi-split combinaties (2 of 3 binnenunits op één buitenunit) zijn leverbaar met 10% pakketvoordeel.',
        ],
        specHeaders: ['Pakket', '2,5 kW Slaapkamer', '3,5 kW Woonkamer', '5,0 kW Loft / Zolder'],
        specs: [
          { label: 'All-in actieprijs', modelA: '€ 2.195', modelB: '€ 2.495', modelC: '€ 2.995' },
          { label: 'Standaard montage', modelA: 'Inbegrepen', modelB: 'Inbegrepen', modelC: 'Inbegrepen' },
          { label: 'Onecta Wi-Fi & App', modelA: 'Inbegrepen', modelB: 'Inbegrepen', modelC: 'Inbegrepen' },
          { label: 'Levertijd', modelA: 'Binnen 10 dagen', modelB: 'Binnen 10 dagen', modelC: 'Binnen 14 dagen' },
        ],
        callout: {
          label: 'Actievoordeel',
          value: '€ 250 korting',
          note: 'Bij opdracht voor 30 juni 2026 inclusief gratis trillingsdemperset t.w.v. € 85.',
        },
      },
      {
        pageNumber: 8,
        kind: 'back',
        kicker: 'PERSOONLIJK ADVIES & SHOWROOM',
        title: 'Klaar voor een aangenaam binnenklimaat?',
        subtitle: 'Plan vrijblijvend een adviesgesprek aan huis of bezoek onze showroom',
        body: [
          'Twijfel je tussen een enkele split-unit of een multi-split systeem voor boven- en benedenverdieping? Onze klimaatspecialisten rekenen het verschil in aanschaf en energieverbruik helder voor je uit.',
        ],
        callout: {
          label: 'Direct contact',
          value: '085 – 401 2026',
          note: 'advies@vlkt.nl · Maandag t/m zaterdag 08:30 – 17:30 · BRL100 gecertificeerd',
        },
      },
    ],
  },
  {
    id: 'mitsubishi-zsx-2026',
    anchor: 2,
    title: 'Mitsubishi Heavy ZSX 2026',
    shortLabel: 'Mitsubishi ZSX',
    edition: 'Design Editie 2026',
    category: 'Fluisterstille Klimaattechniek',
    pageCount: 8,
    accentColor: '#c6a064',
    coverBg: '#121920',
    coverSecondary: '#1f2b36',
    coverInk: '#f5f2eb',
    coverSubInk: '#d6b57c',
    coverTagline: 'Italiaans industrieel lijnenspel met krachtige dubbele luchtklep.',
    coverEnergyClass: 'A+++',
    coverIllustrationStyle: 'mitsubishi-titanium',
    summary: 'Diamond-serie met tijdloos geborsteld titaan, dubbele uitblaaslamel en 19 dB(A) stille werking.',
    pages: [
      {
        pageNumber: 1,
        kind: 'cover',
        kicker: 'DESIGN EDITIE 2026 · DIAMOND SERIE',
        title: 'Mitsubishi Heavy ZSX 2026',
        subtitle: 'Milaans industrieel ontwerp ontmoet Japanse warmtepomptechniek',
        body: [
          'Verkrijgbaar in Pure White, Titanium en Contrast Black-White met dubbele onafhankelijke luchtkleppen.',
        ],
        highlights: [
          { metric: 'A+++', unit: 'SEER 10.3', caption: 'Topklasse rendement' },
          { metric: '19', unit: 'dB(A)', caption: 'Ongehoord stil' },
          { metric: '3', unit: 'Kleuren', caption: 'Wit, Titaan & Zwart' },
        ],
      },
      {
        pageNumber: 2,
        kind: 'editorial',
        kicker: '01 · ITALIAANS DESIGN',
        title: 'Zachte rondingen die opgaan in het interieur',
        subtitle: 'Ontworpen door Tensa srl in Milaan voor eigentijdse woonruimtes',
        body: [
          'De SRK-ZSX Diamond-serie onderscheidt zich door een naadloze voorzijde zonder storende naden. De subtiel afgeronde zijkanten weerkaatsen natuurlijk daglicht waardoor de unit slanker oogt aan de wand.',
          'Wanneer het toestel uitschakelt, sluit de dubbele uitblaasklep volledig vlak, zodat alleen een rustige architectonische vorm overblijft.',
        ],
        highlights: [
          { metric: '10.3', unit: 'SEER', caption: 'Hoogste klasse koelrendement' },
          { metric: '5.2', unit: 'SCOP', caption: 'Hoog rendement verwarmen' },
          { metric: '3D', unit: 'Auto-Air', caption: 'Gelijkmatige temperatuur' },
        ],
      },
      {
        pageNumber: 3,
        kind: 'features',
        kicker: '02 · DUBBELE LUCHTSTROOM',
        title: 'Warmte langs de vloer, koelte langs het plafond',
        subtitle: 'Onafhankelijke dual-flap aerodynamica',
        body: [
          'In de verwarmingsstand stuurt de dubbele lamel de warme lucht zacht richting de vloer zodat koude voeten verdwijnen. Tijdens warme zomerdagen zweeft koele lucht hoog langs het plafond naar beneden.',
        ],
        bullets: [
          'Allergeen-Clear systeem neutraliseert pollen en bacteriën automatisch',
          'Zelfreinigingsprogramma droogt de warmtewisselaar na gebruik',
          'Eco-bewegingssensor detecteert zowel aanwezigheid als activiteitsniveau',
          'Standaard voorbereid op slimme Wi-Fi bediening en weekklok',
        ],
        callout: {
          label: 'Hoogste rendement',
          value: 'SEER 10,3',
          note: 'Tot 38% lager stroomverbruik ten opzichte van oudere A+ installaties.',
        },
      },
      {
        pageNumber: 4,
        kind: 'acoustics',
        kicker: '03 · SILENT ENGINEERING',
        title: 'Jet-Air technologie zonder luchtwerveling',
        subtitle: 'Geïnspireerd op aerodynamica uit de luchtvaart',
        body: [
          'Door gebruik van CFD-stromingsanalyse uit de lucht- en ruimtevaart verplaatst de ZSX grote volumes lucht met een opmerkelijk laag toerental en zonder fluitende wervelingen.',
        ],
        highlights: [
          { metric: '19', unit: 'dB(A)', caption: 'Fluisterstille binnenunit' },
          { metric: '17m', unit: 'Worp', caption: 'Bereik in lange woonkamers' },
          { metric: '40', unit: 'dB(A)', caption: 'Stille nachtstand buiten' },
        ],
      },
      {
        pageNumber: 5,
        kind: 'specs',
        kicker: '04 · TECHNISCHE DATA',
        title: 'Diamond ZSX modellen in één overzicht',
        subtitle: 'Beschikbaar in Pure White, Titanium en Black-White',
        body: [
          'Alle modellen werken met duurzaam R-32 koudemiddel en zijn geschikt voor zowel single-split als multi-split opstellingen.',
        ],
        specHeaders: ['Kenmerk', 'SRK20ZSX (2,0 kW)', 'SRK25ZSX (2,5 kW)', 'SRK35ZSX (3,5 kW)'],
        specs: [
          { label: 'Aanbevolen ruimte', modelA: 'tot 22 m²', modelB: 'tot 30 m²', modelC: 'tot 45 m²' },
          { label: 'SEER (Koelen)', modelA: '10,30 (A+++)', modelB: '10,00 (A+++)', modelC: '9,50 (A+++)' },
          { label: 'SCOP (Verwarmen)', modelA: '5,20 (A+++)', modelB: '5,20 (A+++)', modelC: '5,10 (A+++)' },
          { label: 'Geluidsdruk laag', modelA: '19 dB(A)', modelB: '19 dB(A)', modelC: '19 dB(A)' },
          { label: 'Kleuren', modelA: 'Wit / Titaan / Zwart', modelB: 'Wit / Titaan / Zwart', modelC: 'Wit / Titaan / Zwart' },
        ],
      },
      {
        pageNumber: 6,
        kind: 'installation',
        kicker: '05 · ARCHITECTONISCHE AFWERKING',
        title: 'Oog voor detail tot op de millimeter',
        subtitle: 'Kleurgecoördineerde goten en onzichtbare condensafvoer',
        body: [
          'Een design-airco verdient een even strakke montage. Wij werken standaard met mat-antraciet, wit of op RAL-kleur gespoten leidinggoten en trillingsarme buitenopstellingen.',
        ],
        bullets: [
          'Persoonlijke voorinspectie voor het beste wand- en buitendeel-tracé',
          'Volledig stofvrij boren met afzuigsysteem',
          '5 jaar fabrieksgarantie bij geregistreerd onderhoud',
        ],
      },
      {
        pageNumber: 7,
        kind: 'pricing',
        kicker: '06 · DESIGN PAKKETTEN',
        title: 'Vaste all-in prijzen inclusief montage',
        subtitle: 'Direct uit Nederlandse voorraad leverbaar',
        body: [
          'Kies je gewenste afwerking (Pure White standaard; Titanium of Black-White tegen kleine meerprijs van € 125).',
        ],
        specHeaders: ['Uitvoering', '2,0 kW', '2,5 kW', '3,5 kW'],
        specs: [
          { label: 'Pure White all-in', modelA: '€ 2.295', modelB: '€ 2.445', modelC: '€ 2.695' },
          { label: 'Titanium / Zwart', modelA: '€ 2.420', modelB: '€ 2.570', modelC: '€ 2.820' },
          { label: 'Montage & BTW', modelA: 'Inbegrepen', modelB: 'Inbegrepen', modelC: 'Inbegrepen' },
        ],
        callout: {
          label: 'Gratis upgrade',
          value: 'Wi-Fi Module',
          note: 'Tijdelijk kosteloos gemonteerd t.w.v. € 149 bij elke Diamond ZSX.',
        },
      },
      {
        pageNumber: 8,
        kind: 'back',
        kicker: 'SHOWROOM & OFFERTE',
        title: 'Ervaar de Diamond ZSX in het echt',
        subtitle: 'Vergelijk de kleuren Pure White, Titanium en Zwart in onze showroom',
        body: [
          'Maak een afspraak voor een persoonlijke demonstratie of vraag binnen 24 uur een maatwerkofferte aan voor jouw woning.',
        ],
        callout: {
          label: 'Advieslijn',
          value: '085 – 401 2026',
          note: 'advies@vlkt.nl · Landelijke installatie door eigen specialisten',
        },
      },
    ],
  },
  {
    id: 'warmtepomp-zomeractie-2026',
    anchor: 3,
    title: 'Warmtepomp & Zomeractie 2026',
    shortLabel: 'Zomeractie (Liggend)',
    edition: 'Liggende Spread · Editie 03',
    category: 'Subsidie, Besparing & Installatie',
    pageCount: 8,
    pageAspectRatio: 297 / 210,
    accentColor: '#c6a064',
    coverBg: '#22150e',
    coverSecondary: '#382419',
    coverInk: '#fbf5eb',
    coverSubInk: '#dcb574',
    coverTagline: 'Horizontale spread-editie: blader omhoog door ISDE-subsidie en zomervoordelen.',
    coverEnergyClass: 'A+++',
    coverIllustrationStyle: 'heatpump-villa',
    summary: 'Horizontale (liggende) spread-folder over hybride & all-electric warmtepompen — blader vloeiend naar boven.',
    pages: [
      {
        pageNumber: 1,
        kind: 'cover',
        kicker: 'ACTIEFOLDER 2026 · DUURZAAM WONEN',
        title: 'Warmtepomp & Zomeractie 2026',
        subtitle: 'Hybride & all-electric oplossingen met gegarandeerde ISDE-subsidie',
        body: [
          'Ontdek hoeveel je dit jaar bespaart op gas en hoe wij de volledige subsidie-aanvraag voor je verzorgen.',
        ],
        highlights: [
          { metric: '€3.100', unit: 'ISDE 2026', caption: 'Subsidie op warmtepompen' },
          { metric: '-70%', unit: 'Gasverbruik', caption: 'Direct lagere maandlasten' },
          { metric: '100%', unit: 'Ontzorgd', caption: 'Advies, montage & subsidie' },
        ],
      },
      {
        pageNumber: 2,
        kind: 'editorial',
        kicker: '01 · SLIM VERDUURZAMEN',
        title: 'Van gasrekening naar duurzaam wooncomfort',
        subtitle: 'De ideale stap voor woningen met radiatoren én vloerverwarming',
        body: [
          'Met een moderne hybride of all-electric warmtepomp verlaag je jouw gasverbruik direct met 65% tot 100%, zonder ingrijpende verbouwing. Op koude piekdagen springt een hybride opstelling naadloos bij, terwijl de warmtepomp de rest van het jaar stil en zuinig het werk doet.',
          'In combinatie met zonnepanelen en dynamische energietarieven wordt elektrisch verwarmen bovendien elk jaar aantrekkelijker.',
        ],
        highlights: [
          { metric: '4,8', unit: 'COP gem.', caption: '1 kWh stroom = 4,8 kWh warmte' },
          { metric: '4-6 jr', unit: 'Terugverdien', caption: 'Inclusief ISDE-subsidie' },
          { metric: 'R-290', unit: 'Propaan', caption: 'Hoge aanvoertemperatuur tot 70°C' },
        ],
      },
      {
        pageNumber: 3,
        kind: 'features',
        kicker: '02 · PROPAAN R-290 TECHNOLOGIE',
        title: 'Ook geschikt voor bestaande radiatoren',
        subtitle: 'Hoge aanvoertemperatuur zonder alles te hoeven verbouwen',
        body: [
          'De nieuwste generatie monoblock warmtepompen werkt op natuurlijk R-290 koudemiddel. Daardoor bereiken zij moeiteloos 65 tot 70 °C watertemperatuur—ideaal voor oudere woningen met bestaande radiatoren.',
        ],
        bullets: [
          'Natuurlijk koudemiddel met een GWP-waarde van slechts 3',
          'Compact monoblock ontwerp: geen koeltechnische leidingen binnenshuis',
          'Ingebouwde fluisterstand voldoet ruim aan de 40 dB(A) erfgrensnorm',
          'Slimme sturing op uurprijzen en overschot van eigen zonnepanelen',
        ],
        callout: {
          label: 'Gegarandeerde subsidie',
          value: 'Tot € 3.100',
          note: 'Wij leveren de officiële meldcode, factuur en fotodossier direct bij oplevering.',
        },
      },
      {
        pageNumber: 4,
        kind: 'acoustics',
        kicker: '03 · ZONDER ZORGEN VOOR DE BUREN',
        title: 'Ruim binnen de Nederlandse geluidsnormen',
        subtitle: 'Geluidsberekening op de erfgrens standaard inbegrepen',
        body: [
          'Voor elke offerte maken wij een officiële geluidscalculatie volgens de RVO-rekenmethode. Zo weet je vooraf 100% zeker dat de opstelling fluisterstil blijft en voldoet aan alle bouwbesluit-eisen.',
        ],
        highlights: [
          { metric: '<38', unit: 'dB(A)', caption: 'Gemeten op 3 meter erfgrens' },
          { metric: 'RVO', unit: 'Rapport', caption: 'Gratis bij elke opname' },
          { metric: '70°C', unit: 'Aanvoer', caption: 'Geschikt voor tapwater' },
        ],
      },
      {
        pageNumber: 5,
        kind: 'specs',
        kicker: '04 · VERGELIJKING & SUBSIDIE 2026',
        title: 'Welk systeem past bij jouw woning?',
        subtitle: 'Richtwaarden inclusief montage en na aftrek van ISDE-subsidie',
        body: [
          'De exacte subsidie hangt af van het thermisch vermogen en het A+++ energielabel. Hieronder vind je onze drie populairste complete pakketten.',
        ],
        specHeaders: ['Pakket', 'Hybride 5 kW', 'Hybride Pro 7 kW', 'All-Electric 9 kW'],
        specs: [
          { label: 'Woningtype', modelA: 'Tussenwoning', modelB: 'Hoek / 2-onder-1-kap', modelC: 'Vrijstaand / Villa' },
          { label: 'Bruto pakketprijs', modelA: '€ 5.950', modelB: '€ 6.850', modelC: '€ 11.900' },
          { label: 'ISDE-subsidie 2026', modelA: '- € 2.150', modelB: '- € 2.525', modelC: '- € 3.100' },
          { label: 'Netto investering', modelA: '€ 3.800', modelB: '€ 4.325', modelC: '€ 8.800' },
          { label: 'Jaarlijkse besparing', modelA: '± € 950 / jr', modelB: '± € 1.250 / jr', modelC: '± € 1.850 / jr' },
        ],
      },
      {
        pageNumber: 6,
        kind: 'installation',
        kicker: '05 · STAPPENPLAN IN 3 WEKEN',
        title: 'Van warmteverliesberekening tot warme woning',
        subtitle: 'Één vast aanspreekpunt van begin tot eind',
        body: [
          'Geen gedoe met losse elektriciens of subsidieformulieren: ons eigen team verzorgt de volledige technische voorbereiding, montage en waterzijdige inregeling.',
        ],
        bullets: [
          'Stap 1: Gratis technische schouw & warmteverliesberekening aan huis',
          'Stap 2: Transparante vaste prijsopgave inclusief ISDE-berekening',
          'Stap 3: Vakkundige montage en waterzijdig inregelen in 1 tot 2 dagen',
          'Stap 4: Complete oplevermap voor directe subsidie-uitbetaling',
        ],
      },
      {
        pageNumber: 7,
        kind: 'pricing',
        kicker: '06 · COMBI-ACTIE ZOMER 2026',
        title: 'Combineer met airco en pak extra voordeel',
        subtitle: 'Koelen in de zomer, gasloos verwarmen in de winter',
        body: [
          'Bestel je deze zomer zowel een warmtepomp als een Daikin of Mitsubishi airconditioner voor de slaapkamer, dan profiteer je van één montagedag en € 400 extra combinatiekorting.',
        ],
        specHeaders: ['Combinatievoordeel', 'Losse bestelling', 'Zomer-Combi', 'Jouw besparing'],
        specs: [
          { label: 'Installatiekosten', modelA: '2× voorrijkosten', modelB: '1× gecombineerd', modelC: '€ 175 voordeel' },
          { label: 'Combi-korting', modelA: '—', modelB: 'Direct verrekend', modelC: '€ 400 korting' },
          { label: 'Eerste onderhoudsbeurt', modelA: '€ 145', modelB: 'Gratis inbegrepen', modelC: '€ 145 voordeel' },
        ],
        callout: {
          label: 'Totaal zomervoordeel',
          value: 'Tot € 720',
          note: 'Geldig op alle getekende offertes t/m 31 augustus 2026.',
        },
      },
      {
        pageNumber: 8,
        kind: 'back',
        kicker: 'VRIJBLIJVENDE BESPAARCHECK',
        title: 'Ontdek binnen 48 uur jouw besparing',
        subtitle: 'Plan een kosteloze schouw aan huis met onze energie-adviseur',
        body: [
          'Wij meten jouw woning nauwkeurig in en geven een eerlijk, onderbouwd advies zonder verplichtingen.',
        ],
        callout: {
          label: 'Direct inplannen',
          value: '085 – 401 2026',
          note: 'advies@vlkt.nl · Erkend installateur · 5 jaar installatiegarantie',
        },
      },
    ],
  },
  {
    id: 'voorjaars-actieflyer-2026',
    anchor: 4,
    title: 'Voorjaars Actieflyer 2026',
    shortLabel: 'Actieflyer (1 pag.)',
    edition: 'Losse Flyer · 2026',
    category: 'Directe Korting & Onderhoud',
    pageCount: 1,
    pageAspectRatio: 210 / 297,
    accentColor: '#c6a064',
    coverBg: '#1c2b24',
    coverSecondary: '#2c4237',
    coverInk: '#faf6ec',
    coverSubInk: '#e0bd7f',
    coverTagline: 'Enkelbladige actieflyer: direct € 250 combikorting + gratis voorjaarscheck.',
    coverEnergyClass: 'A+++',
    coverIllustrationStyle: 'daikin-sleek',
    summary: 'Enkelbladige actieflyer (1 pagina) met snelle voorjaarscheck en directe installatiekorting.',
    pages: [
      {
        pageNumber: 1,
        kind: 'cover',
        kicker: 'LOSSE ACTIEFLYER · VOORJAAR 2026',
        title: 'Voorjaars Actieflyer 2026',
        subtitle: 'Direct € 250 korting + gratis filter- en rendementscheck aan huis',
        body: [
          'Klaar voor een koel voorjaar en een zuinige winter: plan deze maand je montage of onderhoudsbeurt zonder wachttijd.',
        ],
        highlights: [
          { metric: '€250', unit: 'Korting', caption: 'Direct verrekend op offerte' },
          { metric: '10 dgn', unit: 'Levertijd', caption: 'Montage uit eigen voorraad' },
          { metric: '5 jr', unit: 'Garantie', caption: 'All-in op toestel & montage' },
        ],
      },
    ],
  },
];
