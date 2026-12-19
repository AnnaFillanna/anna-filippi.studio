import { type Dispatch, type SetStateAction } from 'react';
import {
  VAT_PERCENT, packages, featureLabels, extras, extraPagePrice, maintenancePlans,
  formatMoney, formatPrice, extraAvailability, compatibleExtras, calculate, selectionSummary,
  type PackageId, type Selection,
} from '../../data/pricing';
import styles from './Pricing.module.scss';

const disclaimer = 'Die angezeigten Preise dienen als unverbindliche Kostenschätzung. Der endgültige Preis richtet sich nach dem vereinbarten Leistungsumfang. Hosting, Domains, Lizenzen und externe Dienstleistungen werden gegebenenfalls separat berechnet.';
const individualNotice = 'Weitere individuell zu kalkulierende Leistungen sind nicht in der angezeigten Summe enthalten.';

export type PricingDraft = Omit<Selection, 'additionalPages' | 'packageId'> & {
  packageId: PackageId | null;
  pagesInput: string;
};

export function initialPricingDraft(): PricingDraft {
  return { packageId: 'business', extraIds: [], pagesInput: '0', maintenanceId: 'none', requirements: '' };
}

export default function Pricing({ draft, setDraft, onRequest }: {
  draft: PricingDraft;
  setDraft: Dispatch<SetStateAction<PricingDraft>>;
  onRequest: (summary: string) => void;
}) {
  const { packageId, extraIds, pagesInput, maintenanceId, requirements } = draft;
  const selectedPackage = packages.find(item => item.id === packageId);
  if (packageId !== null && !selectedPackage) throw new RangeError('Unbekanntes Website-Paket.');
  const additionalPages = /^(0|[1-9]\d*)$/.test(pagesInput) ? Number(pagesInput) : NaN;
  const selection: Selection | null = packageId === null
    ? null : { packageId, extraIds, additionalPages, maintenanceId, requirements };
  let result: ReturnType<typeof calculate> | undefined;
  let error = '';
  if (selection) {
    try {
      result = calculate(selection);
    } catch (cause) {
      if (!(cause instanceof RangeError)) throw cause;
      error = cause.message;
    }
  }

  function choosePackage(id: PackageId) {
    setDraft(current => ({ ...current, packageId: id, extraIds: compatibleExtras(id, current.extraIds) }));
  }

  const announcement = result
    ? `Einmalig ${result.from ? 'ab ' : ''}${formatMoney(result.grossCents)} brutto. Monatlich ${
      result.monthlyNet !== undefined && result.monthlyTax !== undefined
        ? `${formatMoney(result.monthlyNet + result.monthlyTax)} brutto`
        : result.maintenance ? 'auf Anfrage' : 'keine Betreuung ausgewählt'
    }.${result.individual.length > 0 ? ` ${individualNotice}` : ''}`
    : selectedPackage ? '' : 'Kein Website-Paket ausgewählt. Bitte wähle ein Paket für die Kostenschätzung.';

  return (
    <div className={styles.page}>
      <section className={styles.hero} aria-labelledby="preise-title">
        <p className={styles.eyebrow}>Webdesign · transparent & persönlich</p>
        <h1 id="preise-title" tabIndex={-1}>Professionelle Websites mit transparenten Preisen.</h1>
        <p>Von der ersten Idee bis zum individuellen Auftritt: Finde den passenden Rahmen für dein Projekt und stelle dir deine unverbindliche Kostenschätzung zusammen.</p>
        <a className={styles.primary} href="#pakete">Pakete entdecken</a>
      </section>

      <section className={styles.overview} aria-labelledby="overview-title">
        <div><p className={styles.eyebrow}>Auf einen Blick</p><h2 id="overview-title">Klar geplant. Persönlich umgesetzt.</h2></div>
        <ul>
          <li><strong>Fünf Website-Pakete</strong><span>Vom kompakten Einstieg bis zum individuellen Projekt.</span></li>
          <li><strong>Transparente Kalkulation</strong><span>Einmalige Leistungen und monatliche Betreuung getrennt dargestellt.</span></li>
          <li><strong>Raum für deine Ideen</strong><span>Zusätzliche Anforderungen besprechen wir persönlich.</span></li>
        </ul>
      </section>

      <section id="pakete" className={styles.section} aria-labelledby="packages-title">
        <p className={styles.eyebrow}>Dein Webauftritt</p>
        <h2 id="packages-title">Das passende Paket für deine Website.</h2>
        <p className={styles.intro}>Die Preise gelten für den beschriebenen Standardumfang. Abweichende Anforderungen werden individuell angeboten.</p>
        <fieldset className={styles.packageGrid} aria-label="Website-Paket auswählen">
          {packages.map(item => (
            <article key={item.id} className={`${styles.card} ${packageId === item.id ? styles.selectedCard : ''}`}>
              <input className={styles.cardRadio} type="radio" name="package-card" id={`package-card-${item.id}`}
                value={item.id} checked={packageId === item.id} onChange={() => choosePackage(item.id)}
                aria-label={`${item.name} auswählen`} />
              <label className={styles.cardHitArea} htmlFor={`package-card-${item.id}`} aria-hidden="true" />
              {item.recommended && <span className={styles.badge}>Meine Empfehlung</span>}
              {packageId === item.id && <span className={styles.selectedLabel}>Ausgewählt</span>}
              <h3>{item.name}</h3>
              <p>{item.description}</p>
              <p className={styles.cardPrice}>{formatPrice(item.price, true)} <small>brutto</small></p>
              <p className={styles.netPrice}>{formatPrice(item.price)} netto</p>
              <ul>
                <li>{item.features.pages === 'Individuell' ? 'Inhaltsseiten nach Vereinbarung' : `${item.features.pages} Inhaltsseite${item.features.pages === '1' ? '' : 'n'}`}</li>
                <li>Individuelles, responsives Webdesign</li>
                <li>{item.features.cms === 'Ja' ? 'CMS für vereinbarte Inhalte' : 'Ohne CMS'}</li>
                <li>{item.features.seoAdvanced === 'Ja' ? 'Erweitertes SEO & GEO' : 'SEO-Basis'}</li>
                <li>{item.features.revisions === 'Nach Vereinbarung' ? 'Korrekturen nach Vereinbarung' : `${item.features.revisions} Korrekturschleife${item.features.revisions === '1' ? '' : 'n'}`}</li>
              </ul>
              <a className={styles.secondary} href="#rechner" onClick={event => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                choosePackage(item.id);
              }}>Im Rechner auswählen</a>
            </article>
          ))}
        </fieldset>
      </section>

      <section className={`${styles.section} ${styles.alternate}`} aria-labelledby="comparison-title">
        <p className={styles.eyebrow}>Leistungen im Vergleich</p>
        <h2 id="comparison-title">Was ist in welchem Paket enthalten?</h2>
        <p className={styles.intro} id="comparison-note">„Nein“ bedeutet nicht enthalten. Geeignete Zusatzleistungen können trotzdem angefragt oder hinzugebucht werden. Auf kleinen Bildschirmen kannst du die Tabelle seitlich bewegen.</p>
        <div className={styles.tableScroll} role="region" aria-label="Paketvergleich, horizontal scrollbar" aria-describedby="comparison-note" tabIndex={0}>
          <table>
            <caption>Leistungsumfang der Website-Pakete</caption>
            <thead><tr><th scope="col">Leistung</th>{packages.map(item => <th key={item.id} scope="col">{item.name}</th>)}</tr></thead>
            <tbody>{featureLabels.map(feature => (
              <tr key={feature.id}><th scope="row">{feature.label}</th>{packages.map(item => <td key={item.id}>{item.features[feature.id]}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
        <div className={styles.notes}>
          <p>Impressum und Datenschutz zählen nicht zu den Inhaltsseiten. Die Rechtstexte stellst du selbst bereit oder beziehst sie von geeigneten externen Anbietern.</p>
          <p>Das CMS umfasst die vereinbarten redaktionellen Funktionen, kein individuell entwickeltes Admin-System. Individuelle Leistungen bei Premium sind nicht automatisch im Einstiegspreis enthalten. SEO- und GEO-Maßnahmen beinhalten keine Erfolgsgarantie.</p>
        </div>
      </section>

      <section id="rechner" className={styles.section} aria-labelledby="calculator-title">
        <p className={styles.eyebrow}>Deine Kostenschätzung</p>
        <h2 id="calculator-title" className={styles.calculatorHeading} tabIndex={-1}>Was kostet deine Website?</h2>
        <p className={styles.intro}>Wähle ein Paket und ergänze die Leistungen, die zu deinem Vorhaben passen. Deine Auswahl wird erst beim anschließenden Absenden des Kontaktformulars übermittelt.</p>
        <div className={styles.calculator}>
          <div className={styles.controls}>
            <fieldset>
              <legend>1. Website-Paket wählen</legend>
              <div className={styles.radioGrid}>
                {packages.map(item => <label className={styles.choice} key={item.id}><input type="radio" name="website-package" value={item.id} checked={packageId === item.id} onChange={() => choosePackage(item.id)} /><span><strong>{item.name}</strong><small>{formatPrice(item.price)} netto</small></span></label>)}
              </div>
              <button type="button" className={`${styles.secondary} ${styles.reset}`}
                onClick={() => setDraft(current => ({ ...current, packageId: null }))}>
                Auswahl zurücksetzen
              </button>
            </fieldset>
            <fieldset disabled={!selectedPackage}>
              <legend>2. Zusatzleistungen wählen</legend>
              {!selectedPackage && <p>Bitte wähle zuerst ein Website-Paket. Deine bisherige Auswahl bleibt erhalten.</p>}
              <label className={styles.numberLabel}>Zusätzliche Inhaltsseiten <span>{formatPrice(extraPagePrice)} netto pro Seite</span>
                <input type="number" min="0" step="1" inputMode="numeric" value={pagesInput} onChange={event => {
                  const value = event.currentTarget.value;
                  setDraft(current => ({ ...current, pagesInput: value }));
                }} aria-invalid={Boolean(error)} aria-describedby={error ? 'calculator-error' : undefined} />
              </label>
              <div className={styles.extraGrid}>
                {extras.map(extra => {
                  const reason = selectedPackage ? extraAvailability(extra, selectedPackage, extraIds.filter(id => id !== extra.id)) : null;
                  return <label className={styles.choice} key={extra.id}>
                    <input type="checkbox" checked={extraIds.includes(extra.id)} disabled={Boolean(reason)} onChange={event => {
                      const checked = event.currentTarget.checked;
                      setDraft(current => ({ ...current, extraIds: checked ? [...current.extraIds, extra.id] : current.extraIds.filter(id => id !== extra.id) }));
                    }} />
                    <span><strong>{extra.label}</strong><small>{formatPrice(extra.price)}{extra.price.kind !== 'quote' ? ' netto' : ''}</small>{extra.note && <small>{extra.note}</small>}{reason && <small>{reason}</small>}</span>
                  </label>;
                })}
              </div>
            </fieldset>
            <fieldset>
              <legend>3. Monatliche Betreuung wählen</legend>
              <div className={styles.radioGrid}>
                <label className={styles.choice}><input type="radio" name="maintenance" checked={maintenanceId === 'none'} onChange={() => setDraft(current => ({ ...current, maintenanceId: 'none' }))} /><span><strong>Keine Betreuung</strong><small>Optional hinzubuchbar</small></span></label>
                {maintenancePlans.map(plan => <label className={styles.choice} key={plan.id}><input type="radio" name="maintenance" checked={maintenanceId === plan.id} onChange={() => setDraft(current => ({ ...current, maintenanceId: plan.id }))} /><span><strong>{plan.name}</strong><small>{formatPrice(plan.price)}{plan.price.kind === 'quote' ? '' : ' netto / Monat'}</small></span></label>)}
              </div>
            </fieldset>
            <label className={styles.requirements}>Weitere Anforderungen <span>Optional, z. B. besondere Funktionen oder Umfang.</span>
              <textarea rows={3} maxLength={1000} autoComplete="off" value={requirements} onChange={event => {
                const value = event.currentTarget.value;
                setDraft(current => ({ ...current, requirements: value }));
              }} />
            </label>
          </div>
          <aside className={styles.summary} aria-labelledby="summary-title">
            <h3 id="summary-title">Deine Auswahl</h3>
            <p>{selectedPackage?.name ?? 'Kein Website-Paket ausgewählt'}{extraIds.length > 0 ? ` · ${extraIds.length} Zusatzleistung${extraIds.length === 1 ? '' : 'en'}` : ''}</p>
            <p className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">{announcement}</p>
            {!selectedPackage && <p>Wähle ein Website-Paket, um deine Kostenschätzung zu sehen.</p>}
            {error ? <p id="calculator-error" role="alert">{error}</p> : result && selection && <>
              <div className={styles.total}><h4>Einmalig</h4>
                <strong>{result.from ? 'ab ' : ''}{formatMoney(result.grossCents)} <small>brutto</small></strong>
                <span>{result.from ? 'ab ' : ''}{formatMoney(result.netCents)} netto</span>
                <span>{result.from ? 'ab ' : ''}{formatMoney(result.taxCents)} MwSt. ({VAT_PERCENT} %)</span>
              </div>
              <div className={styles.total}><h4>Monatliche Betreuung</h4>
                {result.monthlyNet !== undefined && result.monthlyTax !== undefined
                  ? <><strong>{formatMoney(result.monthlyNet + result.monthlyTax)} <small>brutto / Monat</small></strong><span>{formatMoney(result.monthlyNet)} netto</span><span>{formatMoney(result.monthlyTax)} MwSt. ({VAT_PERCENT} %)</span></>
                  : <strong>{result.maintenance ? 'Auf Anfrage' : 'Nicht ausgewählt'}</strong>}
              </div>
              {result.individual.length > 0 && <p className={styles.individual}>{individualNotice} {result.individual.join('; ')}.</p>}
              <button type="button" className={styles.primary} onClick={() => onRequest(selectionSummary(selection))}>Unverbindliches Angebot anfragen</button>
            </>}
            <p className={styles.disclaimer}>{disclaimer}</p>
          </aside>
        </div>
      </section>

      <section className={`${styles.section} ${styles.alternate}`} aria-labelledby="extras-title">
        <p className={styles.eyebrow}>Flexibel ergänzen</p>
        <h2 id="extras-title">Zusatzleistungen für dein Vorhaben.</h2>
        <p className={styles.intro}>Von zusätzlichen Seiten bis zur individuellen Entwicklung: Der Umfang wird passend zu deinem Projekt vereinbart.</p>
        <div className={styles.serviceList}>
          <div><strong>Zusätzliche Inhaltsseite</strong><span>{formatPrice(extraPagePrice)} netto / Seite</span></div>
          {extras.map(extra => <div key={extra.id}><strong>{extra.label}</strong><span>{formatPrice(extra.price)}{extra.price.kind === 'quote' ? '' : ' netto'}</span></div>)}
        </div>
        <p className={styles.notes}>Express-Service nach Verfügbarkeit und Vereinbarung. Individuelle Webentwicklung wird nach vereinbartem Stundenumfang berechnet.</p>
      </section>

      <section className={styles.section} aria-labelledby="care-title">
        <p className={styles.eyebrow}>Auch nach dem Launch</p>
        <h2 id="care-title">Website-Wartung & Betreuung.</h2>
        <p className={styles.intro}>Für Standard-Websites kannst du eine monatliche Betreuung ergänzen. Der konkrete Umfang wird vertraglich vereinbart.</p>
        <div className={styles.careGrid}>
          {maintenancePlans.map(plan => <article className={styles.card} key={plan.id}><h3>{plan.name}</h3><p className={styles.cardPrice}>{formatPrice(plan.price, true)}{plan.price.kind !== 'quote' && <small> brutto / Monat</small>}</p>{plan.price.kind !== 'quote' && <p className={styles.netPrice}>{formatPrice(plan.price)} netto / Monat</p>}<ul>{plan.features.map(feature => <li key={feature}>{feature}</li>)}</ul></article>)}
        </div>
        <p className={styles.notes}>Nicht genutzte Zeit für Inhaltsänderungen wird nicht übertragen. Kein unbegrenzter Service und kein garantierter 24/7-Support oder feste Reaktionszeiten.</p>
      </section>

      <section className={`${styles.section} ${styles.alternate}`} aria-labelledby="industries-title">
        <p className={styles.eyebrow}>Für unterschiedliche Ideen</p>
        <h2 id="industries-title">Eine Website, die zu deinem Business passt.</h2>
        <div className={styles.industryGrid}>
          <article><h3>Selbstständige & Beratung</h3><p>Deine Leistungen und Persönlichkeit klar präsentieren.</p></article>
          <article><h3>Studios & Kreative</h3><p>Arbeiten, Angebote und Kontaktmöglichkeiten ansprechend verbinden.</p></article>
          <article><h3>Kleine Unternehmen</h3><p>Produkte und Dienstleistungen übersichtlich online vorstellen.</p></article>
          <article><h3>Shops & E-Commerce</h3><p>Ein Shop-Konzept und passende Funktionen nach Vereinbarung ergänzen.</p></article>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="faq-title">
        <p className={styles.eyebrow}>Gut zu wissen</p>
        <h2 id="faq-title">Häufige Fragen.</h2>
        <div className={styles.faq}>
          <details><summary>Was ist in den Paketpreisen enthalten?</summary><p>Der jeweils beschriebene Standardumfang. Zusätzliche oder abweichende Anforderungen werden separat vereinbart.</p></details>
          <details><summary>Sind Hosting und Domain enthalten?</summary><p>Nein. Hosting, Domains, Lizenzen und Kosten externer Dienstleister werden gegebenenfalls separat berechnet.</p></details>
          <details><summary>Zählen Impressum und Datenschutz als Inhaltsseiten?</summary><p>Nein. Die Rechtstexte stellst du selbst bereit oder beziehst sie von geeigneten externen Anbietern.</p></details>
          <details><summary>Kann ich meine Website später selbst bearbeiten?</summary><p>Ab dem Start-Paket ist ein CMS für die vereinbarten redaktionellen Funktionen vorgesehen. Ein individuell entwickeltes Admin-System ist nicht pauschal enthalten.</p></details>
          <details><summary>Ist eine Betreuung nach dem Launch verpflichtend?</summary><p>Nein. Die Betreuung ist optional und wird separat monatlich vereinbart.</p></details>
          <details><summary>Garantieren SEO und GEO bestimmte Ergebnisse?</summary><p>Nein. Maßnahmen werden passend zum Projekt umgesetzt; bestimmte Platzierungen oder Ergebnisse können nicht garantiert werden.</p></details>
        </div>
      </section>
      <section className={styles.closing} aria-labelledby="closing-title"><p className={styles.eyebrow}>Deine Idee. Dein nächster Schritt.</p><h2 id="closing-title">Lass uns über dein Projekt sprechen.</h2><p>Ob konkrete Vorstellung oder erste Fragen: Ich freue mich darauf, von dir zu hören.</p><a className={styles.primary} href="/kontakt">Kontakt aufnehmen</a></section>
    </div>
  );
}
