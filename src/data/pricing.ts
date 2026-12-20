export const VAT_PERCENT = 19;

export type Price =
  | { kind: 'fixed'; netCents: number }
  | { kind: 'from'; netCents: number }
  | { kind: 'hourly'; netCents: number }
  | { kind: 'quote' };

export type FeatureId =
  | 'pages' | 'responsive' | 'design' | 'contact' | 'form' | 'cms'
  | 'seoBasic' | 'technicalSeo' | 'seoAdvanced' | 'geo' | 'sitemap'
  | 'structuredData' | 'performance' | 'analytics' | 'commerce' | 'api'
  | 'ai' | 'revisions' | 'maintenance';

type FeatureValue = 'Ja' | 'Nein' | 'Optional' | 'Individuell' | 'Basis' | 'Erweitert'
  | '1' | 'bis 5' | 'bis 10' | '2' | '3' | 'Nach Vereinbarung';

export const featureLabels: { id: FeatureId; label: string }[] = [
  { id: 'pages', label: 'Inhaltsseiten' },
  { id: 'responsive', label: 'Responsive Design' },
  { id: 'design', label: 'Individuelles Webdesign' },
  { id: 'contact', label: 'Kontaktmöglichkeiten' },
  { id: 'form', label: 'Kontaktformular' },
  { id: 'cms', label: 'CMS' },
  { id: 'seoBasic', label: 'SEO-Basis' },
  { id: 'technicalSeo', label: 'Technisches SEO' },
  { id: 'seoAdvanced', label: 'Erweitertes SEO' },
  { id: 'geo', label: 'GEO-Optimierung' },
  { id: 'sitemap', label: 'Sitemap' },
  { id: 'structuredData', label: 'Strukturierte Daten' },
  { id: 'performance', label: 'Performance-Optimierung' },
  { id: 'analytics', label: 'Analytics-Integration' },
  { id: 'commerce', label: 'E-Commerce' },
  { id: 'api', label: 'API-Integration' },
  { id: 'ai', label: 'KI-Integration' },
  { id: 'revisions', label: 'Korrekturschleifen' },
  { id: 'maintenance', label: 'Laufende Betreuung' },
];

export type PackageId = 'mini' | 'start' | 'business' | 'plus' | 'premium';
export type WebsitePackage = {
  id: PackageId;
  name: string;
  description: string;
  price: Extract<Price, { kind: 'fixed' | 'from' }>;
  features: Record<FeatureId, FeatureValue>;
  recommended?: boolean;
};

const common = {
  responsive: 'Ja', design: 'Ja', contact: 'Ja', seoBasic: 'Ja',
  sitemap: 'Ja', performance: 'Ja', maintenance: 'Optional',
} as const;

export const packages: WebsitePackage[] = [
  {
    id: 'mini', name: 'Mini', description: 'Für einen kompakten und persönlichen Webauftritt.',
    price: { kind: 'fixed', netCents: 30000 },
    features: { ...common, pages: '1', form: 'Nein', cms: 'Nein', technicalSeo: 'Basis',
      seoAdvanced: 'Nein', geo: 'Nein', structuredData: 'Basis', analytics: 'Nein',
      commerce: 'Nein', api: 'Nein', ai: 'Nein', revisions: '1' },
  },
  {
    id: 'start', name: 'Start', description: 'Für deinen Einstieg mit redaktioneller Bearbeitung.',
    price: { kind: 'fixed', netCents: 44900 },
    features: { ...common, pages: '1', form: 'Ja', cms: 'Ja', technicalSeo: 'Basis',
      seoAdvanced: 'Nein', geo: 'Nein', structuredData: 'Basis', analytics: 'Optional',
      commerce: 'Nein', api: 'Nein', ai: 'Nein', revisions: '1' },
  },
  {
    id: 'business', name: 'Business', description: 'Für Unternehmen, die ihr Angebot ausführlich vorstellen möchten.',
    price: { kind: 'fixed', netCents: 89000 }, recommended: true,
    features: { ...common, pages: 'bis 5', form: 'Ja', cms: 'Ja', technicalSeo: 'Erweitert',
      seoAdvanced: 'Nein', geo: 'Nein', structuredData: 'Ja', analytics: 'Optional',
      commerce: 'Nein', api: 'Optional', ai: 'Optional', revisions: '2' },
  },
  {
    id: 'plus', name: 'Business Plus', description: 'Für einen umfangreicheren Auftritt mit erweiterten Optimierungen.',
    price: { kind: 'fixed', netCents: 139000 },
    features: { ...common, pages: 'bis 10', form: 'Ja', cms: 'Ja', technicalSeo: 'Erweitert',
      seoAdvanced: 'Ja', geo: 'Ja', structuredData: 'Ja', analytics: 'Ja',
      commerce: 'Optional', api: 'Optional', ai: 'Optional', revisions: '3' },
  },
  {
    id: 'premium', name: 'Premium', description: 'Für Projekte mit individuell vereinbartem Umfang.',
    price: { kind: 'from', netCents: 199000 },
    features: { ...common, pages: 'Individuell', form: 'Ja', cms: 'Ja', technicalSeo: 'Erweitert',
      seoAdvanced: 'Ja', geo: 'Ja', structuredData: 'Ja', analytics: 'Ja',
      commerce: 'Individuell', api: 'Individuell', ai: 'Individuell', revisions: 'Nach Vereinbarung' },
  },
];

export type ExtraId = 'logo' | 'texts' | 'languages' | 'express' | 'seo' | 'geo'
  | 'seoGeo' | 'analytics' | 'shopify' | 'ai' | 'api' | 'development';
type Extra = {
  id: ExtraId;
  label: string;
  price: Price;
  includedFeatures?: FeatureId[];
  conflicts?: ExtraId[];
  note?: string;
};

export const extraPagePrice: Extract<Price, { kind: 'fixed' }> = { kind: 'fixed', netCents: 8000 };
export const extras: Extra[] = [
  { id: 'logo', label: 'Logo-Design', price: { kind: 'fixed', netCents: 13500 } },
  { id: 'texts', label: 'Website-Texte', price: { kind: 'from', netCents: 10000 } },
  { id: 'languages', label: 'Mehrsprachigkeit', price: { kind: 'from', netCents: 15000 } },
  { id: 'express', label: 'Express-Service', price: { kind: 'from', netCents: 15000 }, note: 'Nach Verfügbarkeit und Vereinbarung.' },
  { id: 'seo', label: 'SEO-Optimierung', price: { kind: 'from', netCents: 25000 }, includedFeatures: ['seoAdvanced'], conflicts: ['seoGeo'] },
  { id: 'geo', label: 'GEO-Optimierung', price: { kind: 'from', netCents: 25000 }, includedFeatures: ['geo'], conflicts: ['seoGeo'] },
  { id: 'seoGeo', label: 'SEO & GEO Komplettpaket', price: { kind: 'from', netCents: 45000 }, includedFeatures: ['seoAdvanced', 'geo'], conflicts: ['seo', 'geo'] },
  { id: 'analytics', label: 'Analytics-Integration', price: { kind: 'fixed', netCents: 8000 }, includedFeatures: ['analytics'] },
  { id: 'shopify', label: 'Shopify-Einrichtung', price: { kind: 'from', netCents: 35000 } },
  { id: 'ai', label: 'KI-Integration', price: { kind: 'quote' } },
  { id: 'api', label: 'API-Integration', price: { kind: 'quote' } },
  { id: 'development', label: 'Individuelle Webentwicklung', price: { kind: 'hourly', netCents: 8000 } },
];

export type MaintenanceId = 'none' | 'basic' | 'plus' | 'individual';
export const maintenancePlans: { id: Exclude<MaintenanceId, 'none'>; name: string; price: Price; features: string[] }[] = [
  { id: 'basic', name: 'Basic', price: { kind: 'fixed', netCents: 2900 }, features: [
    'Regelmäßige technische Funktionskontrollen', 'Vereinbarte technische Updates',
    'Regelmäßige Backups, sofern technisch unterstützt', 'Grundlegende Sicherheitschecks', 'Keine Inhaltsänderungen inklusive',
  ] },
  { id: 'plus', name: 'Plus', price: { kind: 'fixed', netCents: 4900 }, features: [
    'Alle Basic-Leistungen', 'Performance-Monitoring', 'Priorisierte Bearbeitung von Supportanfragen',
    'Bis zu 30 Minuten kleinere Inhaltsänderungen pro Monat',
  ] },
  { id: 'individual', name: 'Individuelle Betreuung', price: { kind: 'quote' }, features: [
    'Für umfangreiche Websites, Onlineshops, Web-Anwendungen und individuelle Anforderungen',
  ] },
];

const currency = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function formatMoney(cents: number): string {
  return currency.format(cents / 100);
}

export function taxCents(netCents: number): number {
  if (!Number.isSafeInteger(netCents) || netCents < 0 || !Number.isSafeInteger(netCents * (100 + VAT_PERCENT))) {
    throw new RangeError('Ungültiger Betrag.');
  }
  return Math.round(netCents * VAT_PERCENT / 100);
}

export function formatPrice(price: Price, gross = false): string {
  if (price.kind === 'quote') return 'Auf Anfrage';
  const amount = gross ? price.netCents + taxCents(price.netCents) : price.netCents;
  return `${price.kind === 'from' ? 'ab ' : ''}${formatMoney(amount)}${price.kind === 'hourly' ? ' / Std.' : ''}`;
}

export function extraAvailability(extra: Extra, selectedPackage: WebsitePackage | undefined, selected: ExtraId[]): string | null {
  if (selectedPackage && extra.includedFeatures?.some(feature => selectedPackage.features[feature] === 'Ja')) {
    return extra.includedFeatures.length > 1
      ? 'Ein Bestandteil ist bereits im Paket enthalten.'
      : 'Bereits im Paket enthalten.';
  }
  if (extra.conflicts?.some(id => selected.includes(id))) {
    return 'Nicht mit der gewählten SEO-/GEO-Leistung kombinierbar.';
  }
  return null;
}

export function compatibleExtras(packageId: PackageId, selected: ExtraId[]): ExtraId[] {
  const selectedPackage = packages.find(item => item.id === packageId);
  if (!selectedPackage) throw new RangeError('Unbekanntes Website-Paket.');
  const result: ExtraId[] = [];
  for (const id of selected) {
    const extra = extras.find(item => item.id === id);
    if (extra && !result.includes(id) && !extraAvailability(extra, selectedPackage, result)) result.push(id);
  }
  return result;
}

export type Selection = {
  packageId: PackageId;
  extraIds: ExtraId[];
  additionalPages: number;
  maintenanceId: MaintenanceId;
  requirements: string;
};

export function calculate(selection: Selection) {
  const selectedPackage = packages.find(item => item.id === selection.packageId);
  const maintenance = selection.maintenanceId === 'none'
    ? undefined : maintenancePlans.find(item => item.id === selection.maintenanceId);
  if (!selectedPackage || (selection.maintenanceId !== 'none' && !maintenance)) throw new RangeError('Ungültige Auswahl.');
  if (!Number.isSafeInteger(selection.additionalPages) || selection.additionalPages < 0) throw new RangeError('Bitte eine gültige Anzahl zusätzlicher Unterseiten eingeben.');
  const ids = compatibleExtras(selection.packageId, selection.extraIds);
  if (ids.length !== selection.extraIds.length || ids.some((id, index) => id !== selection.extraIds[index])) {
    throw new RangeError('Die Auswahl enthält nicht kombinierbare Leistungen.');
  }
  const chosen = extras.filter(extra => ids.includes(extra.id));
  let netCents = selectedPackage.price.netCents + selection.additionalPages * extraPagePrice.netCents;
  let from = selectedPackage.price.kind === 'from';
  const individual: string[] = [];
  for (const extra of chosen) {
    if (extra.price.kind === 'fixed' || extra.price.kind === 'from') {
      netCents += extra.price.netCents;
      if (extra.price.kind === 'from') from = true;
    } else {
      individual.push(extra.price.kind === 'hourly' ? `${extra.label} (${formatPrice(extra.price)} netto, Stundenumfang offen)` : `${extra.label} (auf Anfrage)`);
    }
  }
  const tax = taxCents(netCents);
  const monthlyNet = maintenance && maintenance.price.kind === 'fixed' ? maintenance.price.netCents : undefined;
  if (maintenance?.price.kind === 'quote') individual.push(`${maintenance.name} (monatlich auf Anfrage)`);
  if (selection.requirements.trim()) individual.push(`Individuelle Anforderungen: ${selection.requirements.trim()}`);
  return { selectedPackage, chosen, maintenance, netCents, taxCents: tax, grossCents: netCents + tax,
    from, monthlyNet, monthlyTax: monthlyNet === undefined ? undefined : taxCents(monthlyNet), individual };
}

export function selectionSummary(selection: Selection): string {
  const result = calculate(selection);
  const prefix = result.from ? 'ab ' : '';
  const pages = selection.additionalPages;
  const lines = [
    'Unverbindliche Website-Kostenschätzung',
    '',
    'Einmalige Leistungen (netto)',
    `Website-Paket: ${result.selectedPackage.name} – ${formatPrice(result.selectedPackage.price)}`,
  ];
  if (pages) {
    const unit = extraPagePrice.netCents;
    lines.push(`Zusätzliche Inhaltsseiten: ${pages} × ${formatMoney(unit)} = ${formatMoney(pages * unit)}`);
  }
  for (const { label, price } of result.chosen) {
    if (price.kind === 'fixed' || price.kind === 'from') {
      lines.push(`${label} – ${formatPrice(price)}`);
    }
  }
  if (result.individual.length) {
    lines.push('', 'Separat zu kalkulieren (nicht im Gesamtpreis enthalten)', ...result.individual);
  }
  if (result.monthlyNet !== undefined && result.monthlyTax !== undefined) {
    lines.push('', 'Monatliche Betreuung',
      `${result.maintenance?.name} – ${formatMoney(result.monthlyNet)} netto`,
      `MwSt. (${VAT_PERCENT} %) – ${formatMoney(result.monthlyTax)}`,
      `Monatlich brutto – ${formatMoney(result.monthlyNet + result.monthlyTax)}`);
  } else if (!result.maintenance) {
    lines.push('', 'Monatliche Betreuung: keine');
  }
  lines.push('', 'Einmalige Gesamtkosten',
    `Summe netto – ${prefix}${formatMoney(result.netCents)}`,
    `MwSt. (${VAT_PERCENT} %) – ${prefix}${formatMoney(result.taxCents)}`,
    `Gesamt inkl. MwSt. – ${prefix}${formatMoney(result.grossCents)}`);
  return lines.join('\n');
}
