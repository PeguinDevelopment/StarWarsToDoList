/* Spieldaten: Fraktionen, Ränge, Ressourcen, Bauteile, Schiffe, Planeten, Funksprüche.
   Alles hängt an festen IDs – Namen und Werte dürfen sich ändern, IDs nie (sonst passen Backups nicht mehr).
   Schiffe und Planeten werden als eigene, schlichte Bauplan-Grafiken gezeichnet (keine Film-Bilder). */
(() => {
  'use strict';

  const RESOURCES = {
    credits:   { name: 'Credits',      short: 'CR',  icon: '◈', color: '#f2c14e' },
    durastahl: { name: 'Durastahl',    short: 'DS',  icon: '▣', color: '#9fb3c8' },
    tibanna:   { name: 'Tibanna-Gas',  short: 'TG',  icon: '◍', color: '#5fd3c6' },
    kyber:     { name: 'Kyberkristall', short: 'KY', icon: '◆', color: '#c58bff' },
  };

  // Belohnungen. size: 1 = klein, 2 = mittel, 3 = groß
  const REWARD = {
    study:  size => ({ credits: 10 * size, durastahl: 3 * size }),
    side:   size => ({ credits: 6 * size, durastahl: 1 * size }),
    focusPerMin: { tibanna: 0.2, credits: 0.2 },   // 25 Min. → 5 Tibanna, 5 Credits
    abgabeOnTime: { kyber: 1 },
    examPassed: ects => ({ credits: 50 + 10 * ects, kyber: 5 }),
    rankUp: { kyber: 2 },
  };
  const XP = { study: 10, side: 4, focusPerMin: 0.4, ects: 15 };   // pro Größe / Minute / ECTS

  const SIZES = { 1: 'klein', 2: 'mittel', 3: 'groß' };
  const KINDS = {
    mission: { name: 'Mission', icon: '◉' },
    lernen:  { name: 'Lernen',  icon: '✦' },
    abgabe:  { name: 'Abgabe',  icon: '⚑' },
    klausur: { name: 'Klausur', icon: '☄' },
  };

  const FACTIONS = {
    rebellen: {
      name: 'Rebellen-Allianz', short: 'Rebellen', accent: '#ff8a2a', accent2: '#ffd29a', glow: 'rgba(255,138,42,.35)',
      bg: '#0c1220', blurb: 'Freiheit für die Galaxis. Orange Staffelfarben, Funk von der Flottenführung.',
      ranks: ['Rekrut', 'Pilot', 'Leutnant', 'Commander', 'Captain', 'General', 'Admiral'],
      senders: ['Leia Organa', 'Admiral Ackbar', 'Mon Mothma', 'General Dodonna'],
      win: 'befreit', winNoun: 'Befreiung', enemy: 'Imperium',
    },
    imperium: {
      name: 'Galaktisches Imperium', short: 'Imperium', accent: '#e8eef5', accent2: '#ff4b4b', glow: 'rgba(255,75,75,.3)',
      bg: '#0d0f13', blurb: 'Ordnung und Disziplin. Stahlgrau mit roten Warnsignalen.',
      ranks: ['Kadett', 'Fähnrich', 'Leutnant', 'Commander', 'Captain', 'Admiral', 'Großmoff'],
      senders: ['Großmoff Tarkin', 'Admiral Piett', 'Direktor Krennic', 'Großadmiral Thrawn'],
      win: 'unterworfen', winNoun: 'Unterwerfung', enemy: 'Rebellen',
    },
    jedi: {
      name: 'Jedi-Orden', short: 'Jedi', accent: '#58b4ff', accent2: '#e9dcc0', glow: 'rgba(88,180,255,.35)',
      bg: '#0b1424', blurb: 'Wissen und Geduld. Blau wie ein Lichtschwert, Sandtöne wie eine Jedi-Robe.',
      ranks: ['Jüngling', 'Padawan', 'Jedi-Ritter', 'Jedi-Meister', 'Ratsmitglied', 'Meister des Ordens', 'Großmeister'],
      senders: ['Meister Yoda', 'Obi-Wan Kenobi', 'Mace Windu', 'Ahsoka Tano'],
      win: 'geschützt', winNoun: 'Schutz', enemy: 'Separatisten',
    },
    sith: {
      name: 'Orden der Sith', short: 'Sith', accent: '#ff3340', accent2: '#ffb3b8', glow: 'rgba(255,51,64,.35)',
      bg: '#100809', blurb: 'Macht durch Stärke. Tiefes Schwarz, rotes Glühen.',
      ranks: ['Akolyth', 'Adept', 'Sith-Krieger', 'Sith-Lord', 'Darth', 'Dunkler Lord', 'Sith-Imperator'],
      senders: ['Darth Sidious', 'Darth Vader', 'Count Dooku', 'Darth Maul'],
      win: 'beherrscht', winNoun: 'Herrschaft', enemy: 'Jedi',
    },
  };
  const RANK_XP = [0, 120, 300, 600, 1000, 1600, 2400];

  // Bauteile: Werkbank-Rezepte aus Ressourcen
  const PARTS = {
    rumpf:     { name: 'Rumpfsegment',     icon: '⬢', cost: { credits: 15, durastahl: 6 } },
    triebwerk: { name: 'Ionentriebwerk',   icon: '⟫', cost: { credits: 20, tibanna: 8 } },
    laser:     { name: 'Laserkanone',      icon: '⌁', cost: { credits: 25, durastahl: 4 } },
    schild:    { name: 'Deflektorschild',  icon: '◎', cost: { credits: 30, durastahl: 5, kyber: 1 } },
    hyper:     { name: 'Hyperantrieb',     icon: '✷', cost: { credits: 40, durastahl: 10, tibanna: 15 } },
    computer:  { name: 'Navcomputer',      icon: '⌬', cost: { credits: 30, kyber: 1 } },
  };

  /* Schiffsklassen (Bauteile + Kampfkraft). unlock: rank = ab Rang-Index, exams = ab so vielen bestandenen Klausuren */
  const CLASSES = {
    jaeger:     { name: 'Sternjäger',        parts: { rumpf: 2, triebwerk: 1, laser: 1 }, power: 2, unlock: { rank: 0 } },
    abfang:     { name: 'Abfangjäger',       parts: { rumpf: 2, triebwerk: 2, laser: 2, computer: 1 }, power: 3, unlock: { rank: 1 } },
    bomber:     { name: 'Schwerer Jäger',    parts: { rumpf: 3, triebwerk: 2, laser: 2, schild: 1 }, power: 4, unlock: { rank: 2 } },
    frachter:   { name: 'Leichter Frachter', parts: { rumpf: 4, triebwerk: 2, hyper: 1, schild: 1, computer: 1 }, power: 5, unlock: { exams: 1 } },
    korvette:   { name: 'Korvette',          parts: { rumpf: 6, triebwerk: 3, hyper: 1, schild: 2, laser: 3, computer: 1 }, power: 8, unlock: { exams: 2 } },
    grosskampf: { name: 'Großkampfschiff',   parts: { rumpf: 10, triebwerk: 4, hyper: 2, schild: 4, laser: 6, computer: 2 }, power: 15, unlock: { exams: 3 } },
  };
  const CLASS_ORDER = ['jaeger', 'abfang', 'bomber', 'frachter', 'korvette', 'grosskampf'];

  // Schiffe je Fraktion (ID = fraktion:klasse)
  const SHIP_NAMES = {
    rebellen: { jaeger: 'X-Wing', abfang: 'A-Wing', bomber: 'Y-Wing', frachter: 'Millennium Falcon', korvette: 'Corellianische Korvette', grosskampf: 'Mon-Calamari-Sternkreuzer' },
    imperium: { jaeger: 'TIE-Jäger', abfang: 'TIE-Abfangjäger', bomber: 'TIE-Bomber', frachter: 'Lambda-Raumfähre', korvette: 'Arquitens-Kreuzer', grosskampf: 'Sternzerstörer (Imperium-Klasse)' },
    jedi:     { jaeger: 'Delta-7 Jedi-Sternjäger', abfang: 'Eta-2 Abfangjäger', bomber: 'ARC-170', frachter: 'Jedi-Konsularkreuzer', korvette: 'Acclamator-Angriffsschiff', grosskampf: 'Venator-Sternzerstörer' },
    sith:     { jaeger: 'TIE Advanced x1', abfang: 'TIE-Silencer', bomber: 'TIE-Defender', frachter: 'Sith-Infiltrator', korvette: 'Raider-Korvette', grosskampf: 'Sternenschlachtschiff (Executor-Klasse)' },
  };
  const shipName = id => { const [f, c] = String(id).split(':'); return (SHIP_NAMES[f] || {})[c] || 'Unbekanntes Schiff'; };
  const shipClass = id => String(id).split(':')[1];

  /* Planeten. x/y = Position auf der Galaxiekarte (0–1000 × 0–700).
     power/cost = was es braucht, um ein freies System zu erobern; yield = Tribut pro Tag. */
  const PLANETS = [
    { id: 'tatooine',  name: 'Tatooine',  c1: '#f0c879', c2: '#a8732e', x: 760, y: 470, power: 2,  cost: { tibanna: 10 }, yield: { credits: 6 } },
    { id: 'hoth',      name: 'Hoth',      c1: '#f4fbff', c2: '#8fb3cc', x: 880, y: 160, power: 4,  cost: { tibanna: 12 }, yield: { durastahl: 3 } },
    { id: 'dagobah',   name: 'Dagobah',   c1: '#7f9a5b', c2: '#2f4426', x: 690, y: 610, power: 3,  cost: { tibanna: 12 }, yield: { tibanna: 3 } },
    { id: 'endor',     name: 'Endor',     c1: '#5fa25c', c2: '#1f4e2d', x: 920, y: 330, power: 6,  cost: { tibanna: 18 }, yield: { credits: 8, durastahl: 2 } },
    { id: 'naboo',     name: 'Naboo',     c1: '#9fe0a0', c2: '#2d7fb0', x: 600, y: 520, power: 5,  cost: { tibanna: 15 }, yield: { credits: 10 } },
    { id: 'coruscant', name: 'Coruscant', c1: '#ffd27a', c2: '#3b3f57', x: 470, y: 330, power: 20, cost: { tibanna: 40 }, yield: { credits: 25, kyber: 0.2 } },
    { id: 'bespin',    name: 'Bespin',    c1: '#ffcf9e', c2: '#d9733a', x: 820, y: 560, power: 7,  cost: { tibanna: 18 }, yield: { tibanna: 6 }, gas: true },
    { id: 'mustafar',  name: 'Mustafar',  c1: '#ff6a2b', c2: '#2a0c08', x: 560, y: 640, power: 10, cost: { tibanna: 25 }, yield: { durastahl: 6 } },
    { id: 'kashyyyk',  name: 'Kashyyyk',  c1: '#6cbf6a', c2: '#2a5a35', x: 650, y: 260, power: 6,  cost: { tibanna: 16 }, yield: { durastahl: 4 } },
    { id: 'jakku',     name: 'Jakku',     c1: '#e9c68f', c2: '#9b6b3a', x: 180, y: 470, power: 2,  cost: { tibanna: 10 }, yield: { durastahl: 2 } },
    { id: 'scarif',    name: 'Scarif',    c1: '#7fe3f0', c2: '#1867a6', x: 950, y: 620, power: 12, cost: { tibanna: 30 }, yield: { kyber: 0.25 } },
    { id: 'yavin4',    name: 'Yavin 4',   c1: '#7cc46a', c2: '#2f6a3a', x: 160, y: 240, power: 5,  cost: { tibanna: 15 }, yield: { credits: 8 } },
    { id: 'alderaan',  name: 'Alderaan',  c1: '#a8d8ff', c2: '#3f7a4e', x: 420, y: 200, power: 8,  cost: { tibanna: 20 }, yield: { credits: 12 } },
    { id: 'kamino',    name: 'Kamino',    c1: '#a9c4d6', c2: '#2a4a63', x: 990, y: 470, power: 9,  cost: { tibanna: 22 }, yield: { durastahl: 5 } },
    { id: 'geonosis',  name: 'Geonosis',  c1: '#e48b57', c2: '#7a2f1c', x: 690, y: 420, power: 7,  cost: { tibanna: 18 }, yield: { durastahl: 5 } },
    { id: 'lothal',    name: 'Lothal',    c1: '#cfe39a', c2: '#6a8f4a', x: 300, y: 580, power: 4,  cost: { tibanna: 12 }, yield: { credits: 7 } },
    { id: 'mandalore', name: 'Mandalore', c1: '#d8c9a3', c2: '#6c5a3c', x: 290, y: 380, power: 11, cost: { tibanna: 26 }, yield: { durastahl: 6, credits: 4 } },
    { id: 'ahchto',    name: 'Ahch-To',   c1: '#7fd0e6', c2: '#2f6b5a', x: 60,  y: 110, power: 9,  cost: { tibanna: 24 }, yield: { kyber: 0.2 } },
    { id: 'exegol',    name: 'Exegol',    c1: '#5a5f7a', c2: '#0b0c14', x: 60,  y: 640, power: 25, cost: { tibanna: 50 }, yield: { kyber: 0.5, credits: 10 } },
    { id: 'felucia',   name: 'Felucia',   c1: '#ff9ccf', c2: '#4ea05a', x: 830, y: 260, power: 6,  cost: { tibanna: 16 }, yield: { tibanna: 4 } },
    { id: 'crait',     name: 'Crait',     c1: '#ffffff', c2: '#c0392b', x: 200, y: 110, power: 8,  cost: { tibanna: 20 }, yield: { durastahl: 4 } },
    { id: 'jedha',     name: 'Jedha',     c1: '#e3d2b0', c2: '#8b7355', x: 560, y: 120, power: 10, cost: { tibanna: 24 }, yield: { kyber: 0.3 } },
    { id: 'corellia',  name: 'Corellia',  c1: '#b7c7d9', c2: '#4b6a8a', x: 360, y: 470, power: 12, cost: { tibanna: 28 }, yield: { credits: 14, durastahl: 3 } },
    { id: 'utapau',    name: 'Utapau',    c1: '#d6c59a', c2: '#7d6a45', x: 470, y: 600, power: 7,  cost: { tibanna: 18 }, yield: { tibanna: 4, credits: 3 } },
  ];

  /* Funksprüche: eigene Texte, keine Filmzitate. {rank} {planet} {name} werden ersetzt.
     Pro Anlass gibt es neutrale Texte und optional fraktionsspezifische. */
  const MESSAGES = {
    mission: {
      all: ['Ziel erledigt, {rank}. Weiter so.', 'Bestätigt. Der Einsatz war sauber.', 'Gute Arbeit. Ein Schritt näher an {planet}.',
        'Meldung erhalten. Das Kommando ist zufrieden.', 'Präzise ausgeführt. Nächstes Ziel?', 'Einsatz abgeschlossen. Ressourcen sind eingelagert.'],
      rebellen: ['Jeder Treffer zählt. Die Allianz dankt dir, {rank}.', 'Das hat dem Imperium wehgetan. Weiter so!'],
      imperium: ['Effizient. Genau das erwarte ich von einem {rank}.', 'Ihre Leistung wurde vermerkt, {rank}.'],
      jedi: ['Geduld und Übung – so wächst Wissen, junger {rank}.', 'Ein klarer Geist erledigt eine Aufgabe nach der anderen.'],
      sith: ['Gut. Deine Stärke wächst, {rank}.', 'Jede besiegte Aufgabe macht dich mächtiger.'],
    },
    abgabe: {
      all: ['Abgabe pünktlich übermittelt. Bonus-Kyberkristall gesichert.', 'Termin gehalten, {rank}. Genau so gewinnt man Feldzüge.'],
    },
    focus: {
      all: ['Sprung abgeschlossen. {min} Minuten volle Konzentration.', 'Zurück aus dem Hyperraum. Tibanna-Tanks aufgefüllt.',
        'Saubere Navigation, {rank}. {min} Minuten ohne Abweichung.'],
      jedi: ['Konzentration ist die Grundlage jeder Fähigkeit. {min} Minuten – gut gemacht.'],
      sith: ['Fokus ist Macht. {min} Minuten – nicht schlecht.'],
    },
    abort: { all: ['Aus dem Hyperraum gefallen. Kein Problem – neu berechnen und nochmal springen.'] },
    exam_set: {
      all: ['Entscheidungsschlacht um {planet} ist angesetzt. Jetzt einen Angriffsplan erstellen.', 'Ziel {planet} erfasst. Die Vorbereitung beginnt.'],
    },
    exam_passed: {
      all: ['{planet} ist {win}! Hervorragende Leistung, {rank}.', 'Sieg auf {planet}. Neue Baupläne wurden freigegeben.'],
    },
    rank: { all: ['Beförderung bestätigt: Ab sofort {rank}. Zwei Kyberkristalle als Prämie.'] },
    build: { all: ['Die {name} hat die Werft verlassen und meldet sich einsatzbereit.', 'Neues Schiff im Hangar: {name}. Die Crew ist an Bord.'] },
    conquer: { all: ['{planet} gehört jetzt zu deinem Einflussgebiet. Der Tribut fließt ab morgen.', 'Flotte über {planet} in Position. Das System ist {win}.'] },
    briefing: {
      all: ['Lagebesprechung: Such dir die erste Mission aus und leg los.', 'Heute zählt jede erledigte Mission. Fang mit einer kleinen an.',
        'Ein Hyperraumsprung (Fokus-Timer) ist der schnellste Weg, Tibanna zu sammeln.', 'Prüf das Deadline-Radar: Was brennt als Nächstes?'],
    },
  };

  // Eigener Droiden-Begleiter (eigene Figur, nicht aus den Filmen)
  const DROID = {
    name: 'N3-RD',
    lines: ['Bip-bup. Analyse: Kleine Missionen zuerst erhöhen die Erfolgsquote um 73,6 Prozent.',
      'Erinnerung: Auch ein Ingenieur braucht Wasser. Bip.', 'Mein Vorschlag: 25 Minuten Hyperraum, dann 5 Minuten Pause.',
      'Statusbericht: Alle Systeme bereit. Wartet auf Befehle.', 'Hinweis: Die nächste Deadline kommt bestimmt. Besser jetzt als später.',
      'Berechnung abgeschlossen: Du schaffst das. Wahrscheinlichkeit hoch.', 'Bip! Ich habe die Werft poliert. Bereit für neue Schiffe.'],
  };

  const DEFAULT_SECTORS = [
    { id: 'haushalt', name: 'Basis & Haushalt', color: '#9fb3c8' },
    { id: 'training', name: 'Training & Sport', color: '#5fd3c6' },
    { id: 'privat', name: 'Privat', color: '#f2c14e' },
  ];

  window.SW = { RESOURCES, REWARD, XP, SIZES, KINDS, FACTIONS, RANK_XP, PARTS, CLASSES, CLASS_ORDER, SHIP_NAMES, shipName, shipClass,
    PLANETS, MESSAGES, DROID, DEFAULT_SECTORS };
})();
