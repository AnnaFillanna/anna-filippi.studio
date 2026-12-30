import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import vm from 'node:vm';
import { transformWithEsbuild } from 'vite';

async function loadRoutes(window) {
  const data = await transformWithEsbuild(await readFile('src/data/insights.ts', 'utf8'), 'insights.ts', { loader: 'ts', format: 'cjs' });
  const dataContext = { module: { exports: {} } };
  vm.runInNewContext(data.code, dataContext);
  const routes = await transformWithEsbuild(await readFile('src/routes.ts', 'utf8'), 'routes.ts', { loader: 'ts', format: 'cjs' });
  const context = { module: { exports: {} }, window, require: () => dataContext.module.exports };
  vm.runInNewContext(routes.code, context);
  return context.module.exports;
}

const origin = 'https://annafilippi.studio';
const examples = [
  ['/kontakt', 'Erzähl mir von deiner Idee.', 'Projektanfrage'],
  ['/impressum', 'Impressum', 'Rechtstext wird geladen'],
  ['/datenschutz', 'Datenschutzerklärung', 'Rechtstext wird geladen'],
  ['/dana-tattoo-studio', 'Kunst auf der Haut.', 'Dana Tattoo Studio'],
  ['/softwareentwicklung', 'Softwareentwicklung', 'FilliCat'],
  ['/', 'Deine Vision. Meine Kreativität.', 'Meine Leistungen'],
  ['/ueber-mich', 'Über mich', 'Hallo, ich bin Anna.'],
  ['/projekte', 'Ideen, die', 'Dana Tattoo Studio'],
  ['/insights', 'Wissen &amp; Insights', 'Digitale Lösungen verstehen.'],
  ['/preise', 'Preise: Klar geplant. Persönlich umgesetzt.', 'Was kostet deine Website?'],
];
for (const [path, heading, content] of examples) {
  test(`${path}: prerendered content, metadata and internal links`, async () => {
    const html = await readFile(`dist${path === '/' ? '' : path}/index.html`, 'utf8');
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.ok(html.includes(heading));
    assert.ok(html.includes(content));
    assert.ok(html.includes(`<link rel="canonical" href="${origin}${path}"`));
    assert.ok(html.includes(`<meta property="og:url" content="${origin}${path}"`));
    assert.ok(html.includes('<noscript><style>'));
    assert.ok(!/content="noindex/.test(html));
    assert.ok(!/href="#(?:projekte|fotografie)"/.test(html));
    assert.ok(html.includes('href="/projekte"'));
    assert.ok(!html.includes('href="/fotografie"'));
    assert.ok(html.includes('href="/ueber-mich"'));
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) {
      assert.ok(html.includes(`id="${id}"`), `Missing local anchor: ${id}`);
    }
    for (const [, src] of html.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)) {
      await access(`dist${src}`);
    }
    JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  });
}

test('pricing starts with the overview rather than the removed introduction', async () => {
  const html = await readFile('dist/preise/index.html', 'utf8');
  assert.match(html, /<h1[^>]*id="preise-title"[^>]*>Preise: Klar geplant\. Persönlich umgesetzt\.<\/h1>/);
  assert.ok(html.includes('Auf einen Blick'));
  assert.ok(!html.includes('Professionelle Websites mit transparenten Preisen.'));
  assert.ok(!html.includes('Pakete entdecken'));
});

test('legacy hashes migrate with query strings intact', async () => {
  for (const hash of ['#projekte', '#fotografie', '#kontakt', '#ueber-mich', '#leistungen', '#inhalt']) {
    const calls = [];
    const routes = await loadRoutes({ location: { pathname: '/', hash, search: '?ref=old' }, history: { state: null, replaceState: (...args) => calls.push(args) } });
    routes.migrateLegacyLink();
    if (hash === '#projekte' || hash === '#ueber-mich') assert.equal(calls[0][2], `/${hash.slice(1)}?ref=old`);
    else if (hash === '#fotografie') assert.equal(calls[0][2], '/projekte?ref=old');
    else assert.equal(calls.length, 0, `Anchor must be retained: ${hash}`);
  }
});

test('sitemap and Vercel rules cover all portfolio pages', async () => {
  const sitemap = await readFile('dist/sitemap.xml', 'utf8');
  const sourceSitemap = await readFile('public/sitemap.xml', 'utf8');
  for (const [, url] of sourceSitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) assert.ok(sitemap.includes(`<loc>${url}</loc>`));
  const routes = await loadRoutes();
  assert.equal((sitemap.match(/<loc>/g) || []).length, Object.keys(routes.pages).length);
  for (const [path] of examples) assert.ok(sitemap.includes(`<loc>${origin}${path}</loc>`));
  const config = JSON.parse(await readFile('vercel.json', 'utf8'));
  assert.equal(config.trailingSlash, false);
  assert.equal(config.proxy.entrypoint, 'proxy.ts');
  assert.deepEqual(config.proxy.matcher, ['/admin/:path*', '/admin.html']);
  const adminRules = config.rewrites.filter(rule => rule.source.startsWith('/admin/'));
  assert.deepEqual(adminRules.map(rule => rule.source), [
    '/admin/login',
    '/admin/analytics',
    '/admin/analytics/integrations',
    '/admin/analytics/settings',
  ]);
  assert.ok(adminRules.every(rule => rule.destination === '/admin.html'));
  const fixedRules = config.rewrites.filter(rule => !rule.source.includes(':') && !rule.source.startsWith('/admin/'));
  assert.equal(fixedRules.length, examples.length - 1);
  for (const [path] of examples.filter(([path]) => path !== '/')) {
    assert.ok(fixedRules.some(rule => rule.source === path && rule.destination === `${path}/index.html`), path);
  }
  for (const rule of fixedRules) await access(`dist${rule.destination}`);
  const adminHtml = await readFile('dist/admin.html', 'utf8');
  assert.match(adminHtml, /<meta name="robots" content="noindex, nofollow, noarchive"/);
  assert.ok(!sitemap.includes('/admin'));
  const adminScript = adminHtml.match(/<script type="module" crossorigin src="([^"]+)"/)?.[1];
  const publicHtml = await readFile('dist/index.html', 'utf8');
  const publicScript = publicHtml.match(/<script type="module" crossorigin src="([^"]+)"/)?.[1];
  assert.ok(adminScript);
  assert.ok(publicScript);
  assert.notEqual(adminScript, publicScript);
  assert.ok(!publicHtml.includes('admin-'));
  assert.ok(config.rewrites.some(rule => rule.source === '/insights/:slug' && rule.destination === '/insights/:slug/index.html'));
  assert.ok(!config.rewrites.some(rule => rule.source.includes('(.*)')));
  const photographyRedirect = config.redirects.find(rule => rule.source === '/fotografie');
  assert.equal(photographyRedirect?.destination, `${origin}/projekte`);
  assert.equal(photographyRedirect?.permanent, true);
  assert.equal(config.redirects.find(rule => rule.source === '/fotografie/index.html')?.destination, `${origin}/projekte`);
  assert.ok(!config.rewrites.some(rule => rule.source === '/fotografie'));
});

test('home presents six services and introduces the personal collaboration approach', async () => {
  const html = await readFile('dist/index.html', 'utf8');
  for (const id of ['start', 'leistungen', 'kontakt']) assert.ok(html.includes(`id="${id}"`));
  for (const title of ['Webdesign &amp; Redesign', 'Webentwicklung &amp; Web-Apps', 'E-Commerce &amp; Shopify', 'Online-Sichtbarkeit – SEO, AEO &amp; GEO', 'KI &amp; Automatisierung', 'Digitale Markt- &amp; Wettbewerbsanalyse']) {
    assert.ok(html.replaceAll('\u00ad', '').includes(title), `Missing service: ${title}`);
  }
  assert.ok(!html.includes('id="ueber-mich"'));
  assert.ok(!html.includes('04 / KONTAKT'));
  assert.ok(!/<span[^>]*>0[1-6] —<\/span>/.test(html));
  assert.ok(html.includes('Meine Leistungen'));
  assert.ok(html.includes('Bei komplexen KI-Lösungen klären wir Umfang und technische Machbarkeit gemeinsam.'));
  assert.equal((html.match(/<summary>Leistungsumfang<\/summary>/g) ?? []).length, 6);
  assert.ok(html.includes('Softwarelösungen entdecken'));
  assert.ok(!html.includes('Produktfotografie'));
  assert.ok(!html.includes('VISUAL'));
  assert.ok(!html.includes('href="/fotografie"'));
  assert.ok(html.includes('Warum mit mir arbeiten?'));
  assert.match(html, /<h2[^>]*id="services-title"[^>]*>Meine Leistungen<\/h2>/);
  for (const benefit of ['Deine Idee steht im Mittelpunkt', 'Transparente Kosten', 'Direkter Kontakt']) assert.ok(html.includes(benefit));
  assert.ok(html.includes('Mit Kreativität, Technologie und einem Blick fürs Detail entwickle ich digitale Lösungen für dein Business.'));
  const footer = html.match(/<footer\b[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer);
  assert.ok(!footer.includes('Cookies'));
  assert.ok(html.includes('Online-Terminbuchung'));
  for (const label of ['Impressum', 'Datenschutz']) assert.ok(html.includes(label));
});

test('homepage conversion links preserve portfolio ratings elsewhere and show the entry price', async () => {
  const home = await readFile('dist/index.html', 'utf8');
  const projects = await readFile('dist/projekte/index.html', 'utf8');
  const contact = await readFile('dist/kontakt/index.html', 'utf8');
  assert.match(home, /<h1[^>]*>Moderne Websites für dein Business\.<\/h1>/);
  assert.ok(home.includes('Deine Vision. Meine Kreativität.'));
  assert.ok(home.replaceAll(/<!--.*?-->/g, '').includes('Websites ab 300,00 € netto / 357,00 € inkl. MwSt.'));
  assert.ok(!home.includes('Projekt bewerten'));
  assert.ok(projects.includes('Projekt bewerten'));
  assert.ok(contact.includes('https://wa.me/4917662310068'));
  assert.ok(home.includes('https://de.trustpilot.com/review/annafilippi.studio'));
});

test('about page includes the requested personal text and original portrait', async () => {
  const html = await readFile('dist/ueber-mich/index.html', 'utf8');
  for (const text of [
    '<strong>Technologie, Business und Kreativität</strong> – drei Bereiche, die mich begeistern und die ich bei Anna Filippi Studio miteinander verbinde.',
    'Durch mein <strong>eigenes E-Commerce-Projekt</strong>',
    '<strong>Gestaltung, Technik und Marketing zusammenpassen</strong>',
    '<strong>Webentwicklung, E-Commerce und digitales Marketing</strong>',
    '<strong>KI und Automatisierung</strong>',
    '<strong>durchdachte digitale Lösungen</strong>',
    'die gut aussehen, im Alltag funktionieren und zu den Zielen eines Unternehmens passen.',
    'IHK-Zertifikat',
    'Digitales Marketing, SEO, GEO und AEO',
    'SEO, GEO und AEO',
  ]) assert.ok(html.includes(text), text);
  assert.ok(!html.includes('So arbeite ich'));
  assert.ok(!html.includes('Mir ist der <strong>persönliche Kontakt</strong> wichtig.'));
  assert.ok(!html.includes('Du musst dich dabei nicht mit technischen Details auskennen.'));
  for (const removed of [
    '<h2>Persönlich</h2>',
    '<p>Direkter Kontakt</p>',
    '<h2>Individuell</h2>',
    '<p>Passende Lösungen</p>',
    '<h2>Mit Liebe</h2>',
    '<p>Zum Detail</p>',
  ]) assert.ok(!html.includes(removed), removed);
  for (const heading of ['Ausbildung &amp; Qualifikationen', 'Ausbildung &amp; praktische Erfahrung', 'Aktuelle Weiterbildungen', 'Zusätzliche Zertifikate']) assert.ok(html.includes(`<h2>${heading}</h2>`) || html.includes(`<h3>${heading}</h3>`), heading);
  const experienceList = html.split('<h3>Ausbildung &amp; praktische Erfahrung</h3>')[1].split('</ul>')[0];
  assert.deepEqual([...experienceList.matchAll(/<li>(.*?)<\/li>/g)].map((match) => match[1]), [
    'Abgeschlossene Berufsausbildung zur Verkäuferin (IHK)',
    'Fachoberschule – Schwerpunkt Technik und Elektronik',
    'Sechsmonatiges Praktikum im Bereich E-Commerce &amp; Fulfillment',
    'Eigenes E-Commerce-Projekt FILLANNA – aktuell im Relaunch',
  ]);
  const training = html.split('<h3>Aktuelle Weiterbildungen</h3>')[1].split('</section>')[0];
  for (const item of ['<h4>Full-Stack-Webentwicklung</h4>', 'Yandex Practicum – Extended Program', 'Februar 2026 – Oktober 2027', '1.016 akademische Unterrichtsstunden', '<strong>Frontend-Module erfolgreich abgeschlossen</strong>', 'Backend-Entwicklung: laufende Weiterbildung', 'Abschlusszertifikat voraussichtlich im Oktober 2027', '<h4>E-Commerce Management</h4>', '10-monatige Weiterbildung', 'Angestrebter Abschluss: IHK-Zertifikat']) assert.ok(training.includes(item), item);
  assert.ok(!training.includes('In Weiterbildung'));
  assert.ok(!html.includes('Zukünftige Spezialisierung'));
  assert.ok(!html.includes('In Zukunft'));
  assert.ok(!html.includes('Market Intelligence'));
  assert.ok(!html.includes('<li>Erworbene Zertifikate der HubSpot Academy</li>'));
  assert.ok(!html.includes('Bereits erworben: Zertifikate der HubSpot Academy.'));
  assert.ok(!/<p\b[^>]*>Ergänzende Kenntnisse<\/p>/.test(html));
  assert.ok(!html.includes('IHK-Zertifikat erworben'));
  assert.ok(html.includes('Lass uns über deine Idee sprechen.'));
  assert.ok(html.includes('/images/about-anna-red.jpg'));
  assert.ok(html.includes('width="993" height="1600"'));
  assert.ok(html.includes('href="/#start"'));
  assert.ok(html.includes('href="https://github.com/AnnaFillanna"'));
  assert.ok(html.includes('href="https://www.linkedin.com/in/anna-filippi-studio/"'));
  assert.ok(!html.includes('ausgebildete Berufsfotografin'));
  assert.match(html.split('<main')[1].split('</main>')[0], /<a\b[^>]*href="\/kontakt"[^>]*>Projekt besprechen<\/a>/);
});

test('about page presents the professional focus areas as accessible text', async () => {
  const html = await readFile('dist/ueber-mich/index.html', 'utf8');
  const portrait = html.indexOf('alt="Anna Filippi in einem roten Kleid vor einer hellen Wand"');
  const heading = html.indexOf('Meine fachlichen Schwerpunkte');
  assert.ok(portrait >= 0 && heading > portrait);
  const map = html.slice(html.lastIndexOf('<section', heading), html.indexOf('</section>', heading));
  for (const text of ['Fachliche Ausrichtung und Weiterentwicklungsbereiche', 'Full-Stack Webentwicklung', 'Technical SEO', 'AEO &amp; GEO', 'Web Analytics', 'Automation', 'E-Commerce', 'KI-Integration']) assert.ok(map.includes(text), text);
  assert.match(map, /<svg[^>]*aria-hidden="true"[^>]*>/);
  assert.equal((map.match(/<line\b/g) ?? []).length, 7);
});

test('software page contains only the software project, without the general portfolio introduction', async () => {
  const html = await readFile('dist/softwareentwicklung/index.html', 'utf8');
  assert.ok(!html.includes('Ideen werden digital.'));
  assert.ok(!html.includes('Meine Arbeiten.'));
  assert.ok(!html.includes('Dana Tattoo Studio'));
  assert.ok(!html.includes('RUJOLY'));
  assert.ok(!html.includes('Eine Idee. <em>Auf allen Geräten.'));
  assert.equal((html.match(/Startseite von FilliCat/g) || []).length, 1);
});

 test('footer links point to the implemented legal pages', async () => {
  const html = await readFile('dist/index.html', 'utf8');
  const aboutHtml = await readFile('dist/ueber-mich/index.html', 'utf8');
  assert.ok(html.includes('href="/impressum"'));
  assert.ok(html.includes('href="/datenschutz"'));
  const profiles = [
    ['https://github.com/AnnaFillanna', 'GitHub-Profil von Anna Filippi (öffnet in neuem Tab)'],
    ['https://www.linkedin.com/in/anna-filippi-studio/', 'LinkedIn-Profil von Anna Filippi (öffnet in neuem Tab)'],
    ['https://www.xing.com/profile/Anna_Filippi085827', 'XING-Profil von Anna Filippi (öffnet in neuem Tab)'],
    ['https://www.instagram.com/_fillanna_/', 'Instagram-Profil von Anna Filippi (öffnet in neuem Tab)'],
  ];
  for (const [url, label] of profiles) {
    const link = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)]
      .map(([markup]) => markup)
      .find((markup) => markup.includes(`href="${url}"`));
    assert.ok(link);
    assert.ok(link.includes(`aria-label="${label}"`));
    assert.ok(link.includes('target="_blank"'));
    assert.ok(link.includes('rel="noopener noreferrer"'));
    assert.ok(aboutHtml.includes(`href="${url}"`));
  }
 });

test('SEO metadata stays consistent across prerendered pages and client routes', async () => {
  const routes = await loadRoutes();
  const escape = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
  const titles = new Set();
  for (const [path, meta] of Object.entries(routes.pages)) {
    const html = await readFile(`dist${path === '/' ? '' : path}/index.html`, 'utf8');
    assert.ok(html.includes(`<title>${escape(meta.title)}</title>`));
    assert.ok(html.includes('src="/images/anna-filippi-studio-logo-neu.png"'));
    assert.ok(html.includes(`<meta name="description" content="${escape(meta.description)}"`));
    assert.ok(html.includes(`<meta property="og:title" content="${escape(meta.title)}"`));
    assert.ok(html.includes(`<meta property="og:description" content="${escape(meta.description)}"`));
    assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
    assert.ok(html.includes('href="/favicon.svg"'));
    assert.ok(!html.includes('.vercel.app'));
    assert.ok(!titles.has(meta.title));
    titles.add(meta.title);
    const structuredData = [...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([^<]+)<\/script>/g)];
    assert.equal(structuredData.length, path.startsWith('/insights/') ? 2 : 1, `${path}: JSON-LD blocks`);
    assert.equal((html.match(/<meta name="description"/g) || []).length, 1);
    const data = JSON.parse(structuredData[0][1]);
    assert.equal(data['@context'], 'https://schema.org');
    const websites = data['@graph'].filter(item => item['@type'] === 'WebSite');
    assert.equal(websites.length, 1);
    assert.equal(websites[0].name, 'ANNA FILIPPI Studio');
    assert.equal(websites[0].alternateName, undefined);
    assert.equal(websites[0].sameAs, undefined);
    assert.equal(websites[0].url, `${origin}/`);
    const person = data['@graph'].find(item => item['@type'] === 'Person');
    assert.equal(data['@graph'].filter(item => item['@type'] === 'Person').length, 1);
    assert.equal(person.name, 'Anna Filippi');
    assert.equal(person.url, `${origin}/ueber-mich`);
    assert.equal(person.jobTitle, 'Webentwicklerin (in Weiterbildung)');
    assert.ok(person.knowsAbout.includes('E-Commerce'));
    assert.ok(!person.knowsAbout.includes('Produktfotografie'));
    assert.ok(!person.knowsAbout.includes('KI-Integrationen'));
    assert.equal(person.alternateName, undefined);
    assert.deepEqual(person.sameAs, [
      'https://github.com/AnnaFillanna',
      'https://www.linkedin.com/in/anna-filippi-studio/',
      'https://www.xing.com/profile/Anna_Filippi085827',
    ]);
    assert.equal(websites[0].publisher['@id'], person['@id']);
    assert.equal(person.homeLocation.name, 'Andernach, Deutschland');
  }
  await access('dist/favicon.svg');
  const home = await readFile('dist/index.html', 'utf8');
  assert.ok(!home.includes('id="region-title"'));
  assert.equal((home.match(/id="pricing-title"/g) || []).length, 1);
  assert.ok(home.indexOf('id="services-title"') < home.indexOf('id="pricing-title"'));
  assert.ok(home.includes('deutschlandweit'));
  const robots = await readFile('dist/robots.txt', 'utf8');
  assert.ok(robots.includes(`Sitemap: ${origin}/sitemap.xml`));
  assert.ok(!/Disallow:\s*\//i.test(robots));
});


test('contact form is exclusive to the contact route and navigation stays consistent', async () => {
  for (const [path] of examples) {
    const html = await readFile(`dist${path === '/' ? '' : path}/index.html`, 'utf8');
    const contactForms = (html.match(/<form\b[\s\S]*?<\/form>/g) || []).filter(form => form.includes('name="message"'));
    assert.equal(contactForms.length, path === '/kontakt' ? 1 : 0, path);
    assert.ok(html.includes('href="/kontakt"'), path);
    assert.ok(!html.includes('Jetzt anfragen'), path);
  }
  const contact = await readFile('dist/kontakt/index.html', 'utf8');
  assert.ok(contact.includes('name="website"')); // Existing honeypot remains present.
  assert.ok(contact.includes('name="message"'));
  const home = await readFile('dist/index.html', 'utf8');
  assert.ok(!home.includes('Software<br/>entwicklung'));
});
