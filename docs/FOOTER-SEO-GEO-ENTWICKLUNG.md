# Footer, SEO und GEO: lokaler Entwicklungsstand

- Die bestehende Preisseite ist Grundlage dieser separaten Aufgabe; ihr
  urspruenglicher Worktree bleibt unveraendert.
- Der Footer verlinkt nur vorhandene Seiten und tatsaechliche Inhaltsanker.
  Andernach, Koblenz, Neuwied, Mayen, Bonn und Bad Ems sind als Taetigkeitsgebiet
  genannt, nicht als weitere Standorte oder als fiktive Links. Das mobile
  Footer-Blumenbild wurde entfernt; das Desktop-Hintergrundbild bleibt.
- Fuer diese sechs Orte bestehen derzeit keine eigenstaendigen regionalen
  Landingpages. Bedarf, Inhalte und moegliche URLs sind spaeter separat zu
  pruefen; es wurden keine Seiten oder Weiterleitungen angelegt.
- Der bestehende Fachartikel zu Produktbildern bleibt unter seiner bisherigen
  URL erreichbar. Er ist redaktioneller E-Commerce-Inhalt und grenzt das
  eingestellte Fotodienstleistungsangebot ausdruecklich ab. Historische
  Projektreferenzen, Bildbeschreibungen, alte Redirects und historische
  Auditberichte bleiben erhalten.
- Sitemap und robots.txt wurden geprueft: die Preisseite ist bereits enthalten,
  die Sitemap wird beim Build aus den registrierten Seiten generiert. Es gab
  keine llms.txt; eine solche Datei ist keine Voraussetzung fuer GEO und wurde
  nicht zusaetzlich angelegt.
- Open-Graph- und Twitter-Metadaten werden fuer statische Seiten und bei
  clientseitiger Navigation gepflegt. Das bestehende strukturierte Personen-
  und Websiteprofil wurde um das Studio und sein Taetigkeitsgebiet ergaenzt.
- TypeScript, ESLint und Build waren erfolgreich. Die vollstaendige Node-Suite
  bestand vor der abschliessenden mobilen Bildentfernung mit 155 bestandenen
  und vier uebersprungenen Tests. Danach bestanden 40 gezielte Tests sowie
  fuenf isolierte Preisrechner-Browsertests. Die responsive Darstellung wurde
  in Chromium bei 320, 390, 768 und 1440 Pixeln geprueft.
- Die Vorschau unter `http://127.0.0.1:5174/preise` ist ausschliesslich lokal;
  die Kontakt-API ist dort nicht verfuegbar. Keine echten Nachrichten eingeben.
- Die lokale Entwicklung ist kein Staging und keine Produktionsfreigabe. Die
  Isolationsfragen und der ungepruefte Stand des Staging-Empfaengers bleiben
  separate offene Sicherheitsaufgaben.
