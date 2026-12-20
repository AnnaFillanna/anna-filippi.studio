import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

const source = await readFile('src/data/pricing.ts', 'utf8');
const { code } = await transformWithEsbuild(source, 'pricing.ts', { loader: 'ts', format: 'esm' });
const {
  VAT_PERCENT, packages, extras, maintenancePlans, taxCents, formatPrice,
  extraAvailability, compatibleExtras, calculate, selectionSummary,
} = await import(`data:text/javascript,${encodeURIComponent(code)}`);

const selection = (overrides = {}) => ({
  packageId: 'business', extraIds: [], additionalPages: 0,
  maintenanceId: 'none', requirements: '', ...overrides,
});

test('package and maintenance gross prices use normal cent rounding', () => {
  assert.equal(VAT_PERCENT, 19);
  assert.deepEqual(packages.map(item => item.price.netCents + taxCents(item.price.netCents)), [35700, 53431, 105910, 165410, 236810]);
  assert.deepEqual(maintenancePlans.slice(0, 2).map(item => item.price.netCents + taxCents(item.price.netCents)), [3451, 5831]);
  assert.equal(taxCents(2), 0);
  assert.equal(taxCents(3), 1);
  assert.throws(() => taxCents(-1), RangeError);
  assert.throws(() => taxCents(NaN), RangeError);
  assert.throws(() => taxCents(Number.MAX_SAFE_INTEGER), RangeError);
});

test('one-off totals, from-prices and monthly costs remain separate', () => {
  const result = calculate(selection({ extraIds: ['logo', 'texts'], additionalPages: 2, maintenanceId: 'plus' }));
  assert.equal(result.netCents, 128500);
  assert.equal(result.taxCents, 24415);
  assert.equal(result.grossCents, 152915);
  assert.equal(result.from, true);
  assert.equal(result.monthlyNet, 4900);
  assert.equal(result.monthlyTax, 931);
  assert.equal(calculate(selection({ packageId: 'premium' })).from, true);
  assert.equal(calculate(selection()).from, false);
});

test('included and mutually exclusive SEO, GEO and analytics selections are removed on package change', () => {
  const plus = packages.find(item => item.id === 'plus');
  const seo = extras.find(item => item.id === 'seo');
  const seoGeo = extras.find(item => item.id === 'seoGeo');
  assert.ok(extraAvailability(seo, plus, []));
  assert.ok(extraAvailability(seoGeo, plus, []));
  assert.ok(extraAvailability(seoGeo, packages[0], ['geo']));
  assert.deepEqual(compatibleExtras('plus', ['seo', 'geo', 'analytics', 'logo']), ['logo']);
  assert.deepEqual(compatibleExtras('business', ['seoGeo', 'seo', 'geo']), ['seoGeo']);
  assert.deepEqual(compatibleExtras('business', ['seo', 'geo', 'seoGeo']), ['seo', 'geo']);
  assert.deepEqual(compatibleExtras('mini', ['analytics']), ['analytics']);
  assert.throws(() => calculate(selection({ extraIds: ['seo', 'seoGeo'] })), RangeError);
});

test('requests and open hourly work are disclosed rather than treated as free', () => {
  const selected = selection({
    extraIds: ['api', 'development'], maintenanceId: 'individual', requirements: 'Besondere Buchung',
  });
  const result = calculate(selected);
  assert.equal(result.netCents, 89000);
  assert.equal(result.monthlyNet, undefined);
  assert.equal(result.individual.length, 4);
  const summary = selectionSummary(selected);
  assert.match(summary, /API-Integration \(auf Anfrage\)/);
  assert.match(summary, /80,00 € \/ Std\. netto, Stundenumfang offen/);
  assert.match(summary, /monatlich auf Anfrage/);
  assert.match(summary, /Besondere Buchung/);
  assert.equal(formatPrice(extras.find(extra => extra.id === 'api').price), 'Auf Anfrage');
});

test('invalid page quantities cannot silently become a price', () => {
  for (const count of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => calculate(selection({ additionalPages: count })), RangeError);
  }
});

test('Anfrage trennt Einzelpreise, Betreuung und einmalige Bruttosumme', () => {
  const lines = selectionSummary(selection({
    packageId: 'start', extraIds: ['logo', 'texts'], additionalPages: 2, maintenanceId: 'basic',
  })).replaceAll('\u00a0', ' ').split('\n');
  for (const line of [
    'Website-Paket: Start – 449,00 €',
    'Zusätzliche Inhaltsseiten: 2 × 80,00 € = 160,00 €',
    'Logo-Design – 135,00 €',
    'Website-Texte – ab 100,00 €',
    'Monatlich brutto – 34,51 €',
  ]) assert.ok(lines.includes(line), line);
  assert.deepEqual(lines.slice(-3), [
    'Summe netto – ab 844,00 €',
    'MwSt. (19 %) – ab 160,36 €',
    'Gesamt inkl. MwSt. – ab 1.004,36 €',
  ]);
});
