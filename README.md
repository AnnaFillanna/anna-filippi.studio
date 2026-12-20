# Anna Filippi Studio

**Webdesign, Entwicklung und digitale Ideen – persönlich und individuell.**

Ich bin Anna Filippi und unterstütze Selbstständige und Unternehmen dabei, ihren digitalen Auftritt und ihre Prozesse weiterzuentwickeln. Diese Website stellt meine Leistungen und Projekte vor und bietet Raum für Wissen, Inspiration und neue Projektideen.

**[Website entdecken](https://annafilippi.studio/)** · [Projekte](https://annafilippi.studio/projekte) · [Preise](https://annafilippi.studio/preise) · [Kontakt](https://annafilippi.studio/kontakt)

## Was dich erwartet

- **Leistungen:** Webdesign und Websites, Software und Web-Apps, E-Commerce, SEO/AEO/GEO, KI-Integration, Automatisierung und digitale Marktanalyse.
- **Projekte:** Einblicke in Kundenprojekte, eigene Produkte und interaktive Demos.
- **Preise:** Website-Pakete und Zusatzleistungen vergleichen und mit dem Kalkulator eine unverbindliche Kostenschätzung erstellen.
- **[Wissen & Insights](https://annafilippi.studio/insights):** Artikel rund um Webdesign, Sichtbarkeit und digitale Themen.
- **[Über mich](https://annafilippi.studio/ueber-mich) & Kontakt:** Mehr über meinen Weg erfahren und eine Projektidee besprechen.

Das responsive Design ist für Smartphone, Tablet und Desktop gestaltet und unterstützt Tastaturbedienung sowie reduzierte Animationen.

## Technische Entscheidungen

- **Vorgerenderte Seiten:** Der Build rendert die React-Komponenten für jede Route als HTML, ergänzt Metadaten und erstellt die Sitemap. Inhalte stehen dadurch schon vor dem Start von JavaScript bereit. → [Build-Skript](scripts/build.mjs)
- **Kontaktanfragen:** Eine wiederholte Anfrage verwendet denselben Idempotenzschlüssel. Resend übernimmt den E-Mail-Versand, Redis schützt Wiederholungen. Kontaktanfragen werden nicht mehr in Supabase gespeichert; ein pausiertes Supabase-Projekt blockiert den Versand nicht. → [Kontaktverarbeitung](server/contact-delivery.js)
- **Projektbewertungen:** Ein gemeinsamer Store bündelt Leseanfragen und aktualisiert mehrere Ansichten desselben Projekts. Fehlgeschlagene Antworten werden als Fehler angezeigt. → [ratingsStore.ts](src/components/ProjectRating/ratingsStore.ts)

## Tech Stack

React · TypeScript · React Router · SCSS Modules · Vite · Motion · Supabase · Redis · Resend

Schriftarten werden lokal ausgeliefert. Bildquellen und Generierungsbriefings stehen in [ASSETS.md](ASSETS.md).

## Lokal starten

Node.js 22.12 oder neuer. Im Projektverzeichnis:

```bash
npm ci
npm run dev
```

Die Oberfläche läuft lokal ohne Produktionszugänge. Kontaktversand, Bewertungen und Rechtstext-Schnittstelle benötigen eigene Serverkonfiguration; Vite allein stellt diese APIs nicht bereit. Zugangsdaten gehören ausschließlich in Umgebungsvariablen.

## Prüfungen

```bash
npm run typecheck
npm run lint
npm test
```

`npm test` erstellt zuerst den TypeScript- und Produktionsbuild und führt anschließend die Node-Test-Suite aus. Geprüft werden unter anderem gerenderte Routen, Kontaktverarbeitung, Fehlerfälle und Bewertungen. API-Tests verwenden simulierte Dienste.

Die browserbasierte Datenschutz- und Bedienungsprüfung der Preisseite benötigt lokal installiertes Chrome. Nach dem Build ausführen:

```bash
RUN_PRICING_BROWSER_TESTS=1 node --test tests/pricing-browser.integration.test.mjs
```

Unter Linux wird `/usr/bin/google-chrome` verwendet; ein anderer Chrome-Pfad kann über `CHROME_BIN` angegeben werden. Der Test verwendet nur einen lokalen Testserver mit simuliertem Kontaktversand.

Weitere Details: [Kontakt-Setup](docs/KONTAKT-RESEND.md) · [Supabase](docs/SUPABASE.md) · [Projektbewertungen](docs/PROJECT-RATINGS.md)

Die erforderlichen Kontakt-Variablen und Hinweise zur Umstellung stehen im [aktuellen Kontakt-Setup](docs/KONTAKT-RESEND.md). Der vorhandene allgemeine Supabase-Client bleibt unverändert; der Kontaktprozess verwendet ihn nicht.
