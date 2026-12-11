# Holonet Command

Eine Studien-Kommandozentrale im Star-Wars-Stil. Studienaufgaben abhaken, dafür Ressourcen sammeln, Schiffe bauen und Planeten einnehmen.

Die App ist eine **Progressive Web App (PWA)**: Sie läuft im Browser, lässt sich auf Handy und Desktop installieren und funktioniert offline. Es gibt keinen Account und keinen Server, alle Daten bleiben auf dem Gerät.

> Installation und Updates: siehe **[DEPLOY.md](DEPLOY.md)**.

## Prinzip

| Studium | In der App |
|---|---|
| Modul | **Planet** auf der Galaxiekarte. Der Ring zeigt die Kampfbereitschaft (Anteil erledigter Missionen, gewichtet nach Aufwand). |
| Aufgabe, Übungsblatt | **Mission** mit Typ (Mission, Lernen, Abgabe, Klausur), Aufwand (klein, mittel, groß), Datum und Teilzielen |
| Lernzeit | **Hyperraumsprung**: Fokus-Timer mit 25, 50 oder 90 Minuten |
| Klausur | **Entscheidungsschlacht**. Bestanden heißt: Planet gesichert, Baupläne freigeschaltet, ECTS gutgeschrieben. |
| Alltag (Haushalt, Sport, Privat) | **Nebenmissionen** in eigenen Sektoren. Sie bringen weniger als Studienmissionen. |

## Funktionen

- **Fraktion wählen:** Rebellen, Imperium, Jedi oder Sith. Die Wahl bestimmt Farben, Ränge, Schiffsnamen und Absender der Funksprüche. Sie lässt sich jederzeit im ☰-Menü oben rechts ändern.
- **Brücke:** Rang und XP, aktueller Funkspruch, Fokus-Timer, **☀ Für heute** (selbst ausgesucht, geplant oder fällig), „Gib mir eine Mission“, einklappbar **Wichtig** und **Demnächst geplant**, dazu das **Deadline-Radar**.
- **Missionen:** eine Karte pro Fach und Sektor, **Suche** über Titel, Teilziele und Notizen, **⏸ Wartet auf etwas** mit Nachschau-Datum, **📋 Vorlagen** mit Teilzielen.
- **Ankunft:** Nach einem fertigen Hyperraumsprung kommt das Schiff beim Zielplaneten an, dazu die Belohnung.
- **Sprung vom Planeten:** In der Galaxie einen Planeten antippen, Dauer und Schiff wählen und direkt dorthin springen. Am Ende kommt das Schiff beim Planeten an.
- **Werft:** Ressourcen → Bauteile (Rumpf, Triebwerk, Laser, Schild, Hyperantrieb, Navcomputer) → Schiffe. Pro Fraktion gibt es sechs Schiffsklassen vom Sternjäger bis zum Großkampfschiff. Die ersten drei werden über Ränge freigeschaltet, die großen über bestandene Klausuren.
- **Galaxie:** Mit der Flotte freie Systeme einnehmen (braucht Flottenstärke und Tibanna-Gas). Eroberte Systeme und bestandene Module zahlen täglich **Tribut**, höchstens 7 Tage rückwirkend. Ein dort stationiertes Schiff verdoppelt ihn.
- **Logbuch:** Kennzahlen, Fokus-Stunden und Missionen pro Woche, Fokus je Modul und Kapitänslog.
- **☰-Menü:** Rufname, Fraktion, Sektoren, Vorlagen, Aufräumen, Tutorial, Backup und der Schalter für **⚔ Gegenangriffe**: Bleibt ein Fach 14 Tage liegen, greift der Feind den Planeten an. Eine Mission oder ein Sprung dafür wehrt ihn ab und bringt einen Bonus. Verlieren kann man nichts. Standardmäßig aus.
- Wiederkehrende Missionen (täglich, wöchentlich, monatlich), Rückgängig nach dem Abhaken, Backup als JSON-Datei.

## Ressourcen

| Ressource | Woher |
|---|---|
| ◈ Credits | Missionen, Fokus, Tribut |
| ▣ Durastahl | Missionen, Tribut |
| ◍ Tibanna-Gas | Hyperraumsprünge (Fokus) |
| ◆ Kyberkristall | pünktliche Abgaben, Beförderungen, bestandene Klausuren |

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Gerüst |
| `app.js` | Logik und Ansichten |
| `data.js` | Fraktionen, Ränge, Schiffe, Bauteile, Planeten, Funksprüche (alle Werte zum Ausbalancieren stehen hier) |
| `graphics.js` | eigene SVG-Grafiken: Planeten, Schiffs-Silhouetten, Droide N3-RD, Abzeichen |
| `styles.css` | HUD-Design |
| `sw.js` | Offline-Cache (Version bei jedem Update erhöhen) |
| `tools/make-icons.js` | erzeugt die App-Icons (`node tools/make-icons.js`) |

## Hinweis

Privates Fanprojekt ohne Verbindung zu Lucasfilm oder Disney. Star Wars und alle zugehörigen Namen sind Marken ihrer Inhaber. Die App verwendet nur Namen. Alle Grafiken (Planeten, Schiffs-Silhouetten, Abzeichen, der Droide N3-RD) und Texte sind selbst erstellt.
