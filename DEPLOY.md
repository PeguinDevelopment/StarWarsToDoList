# Installation & Updates

Die App liegt nach dem Einrichten von GitHub Pages hier:

**<https://peguindevelopment.github.io/StarWarsToDoList/>**

## GitHub Pages einmalig einrichten

1. Auf GitHub das Repo **StarWarsToDoList** öffnen → **Settings → Pages**.
2. Unter „Build and deployment“ **Deploy from a branch** wählen, Branch **main**, Ordner **/ (root)**.
3. Nach ein bis zwei Minuten ist die App unter der Adresse oben erreichbar.

## Auf dem Gerät installieren

**iPhone / iPad:** In **Safari** öffnen → **Teilen** (□↑) → **„Zum Home-Bildschirm“**. Es muss Safari sein. Bitte installieren und nicht nur im Browser nutzen, sonst kann Safari die Daten nach einigen Tagen löschen.

**Android:** In **Chrome** öffnen → Menü **⋮** → **„App installieren“**. Wichtig ist die Adresse mit `github.io`, nicht `github.com`.

**Desktop (Chrome/Edge):** Adresse öffnen → Installieren-Symbol rechts in der Adressleiste.

## Updates veröffentlichen

1. Code ändern.
2. In `sw.js` die Version erhöhen, z. B. `holonet-v1` → `holonet-v2`.
3. Auf `main` pushen. Spätestens beim zweiten Öffnen läuft auf den Geräten die neue Version.

## Daten sichern

Alle Daten liegen nur im Browser des Geräts. Unter **Logbuch → Backup speichern** entsteht eine JSON-Datei, die sich auf jedem Gerät über **Backup laden** wieder einspielen lässt.
