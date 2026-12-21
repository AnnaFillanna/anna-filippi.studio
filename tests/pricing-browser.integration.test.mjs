import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const enabled = process.env.RUN_PRICING_BROWSER_TESTS === '1';
const chrome = process.env.CHROME_BIN || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : '/usr/bin/google-chrome');

test('pricing navigation, privacy, accessibility and touch interaction', { skip: !enabled, timeout: 90000 }, async t => {
  const root = resolve('dist');
  const profile = await mkdtemp(join(tmpdir(), 'anna-pricing-browser-'));
  let submissions = 0;
  let rejectSubmission = false;
  const idempotencyKeys = [];
  const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
    '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.webp': 'image/webp',
    '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
  const server = createServer(async (req, res) => {
    if (req.url === '/api/contact' && req.method === 'POST') {
      submissions++;
      idempotencyKeys.push(req.headers['idempotency-key']);
      for await (const _chunk of req) { /* Consume the local test request. */ }
      res.writeHead(rejectSubmission ? 503 : 200, { 'Content-Type': 'application/json' })
        .end(rejectSubmission ? '{"ok":false,"message":"Testfehler"}' : '{"ok":true}');
      return;
    }
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    const file = resolve(root, `.${path === '/' ? '/index.html' : extname(path) ? path : `${path}/index.html`}`);
    if (!file.startsWith(`${root}${sep}`)) {
      res.writeHead(400).end();
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(body);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      res.writeHead(404).end();
    }
  });
  let browser;
  let socket;
  try {
    await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
    const origin = `http://127.0.0.1:${server.address().port}`;
    browser = spawn(chrome, [
      '--headless', '--disable-gpu', '--disable-background-networking', '--no-first-run',
      '--no-default-browser-check', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
    ], { stdio: 'ignore' });
    const browserError = new Promise((_, reject) => browser.once('error', reject));
    let port;
    for (let attempt = 0; attempt < 100; attempt++) {
      try { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await Promise.race([delay(100), browserError]);
      }
    }
    assert.ok(port, 'Chrome did not start');
    const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
    assert.equal(response.status, 200);
    const target = await response.json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolveOpen, reject) => {
      socket.addEventListener('open', resolveOpen, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let nextId = 0;
    const pending = new Map();
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      const task = pending.get(message.id);
      if (!task) return;
      pending.delete(message.id);
      if (message.error) task.reject(new Error(message.error.message));
      else task.resolve(message.result);
    });
    const send = (method, params = {}) => new Promise((resolveSend, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve: resolveSend, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    };
    const element = (selector, code) => evaluate(`(() => {
      const el = ${selector};
      if (!el) throw new Error('Element not found');
      ${code}
    })()`);
    const labelInput = text => `Array.from(document.querySelectorAll('label')).find(el => el.textContent.trim().startsWith(${JSON.stringify(text)}))?.querySelector('input')`;
    const waitFor = async expression => {
      for (let attempt = 0; attempt < 80; attempt++) {
        if (await evaluate(expression)) return;
        await delay(100);
      }
      throw new Error(`Timed out waiting for ${expression}`);
    };
    const navigate = async path => {
      await send('Page.navigate', { url: `${origin}${path}` });
      await waitFor(`location.pathname === ${JSON.stringify(path)} && document.readyState === 'complete'`);
      await delay(200);
    };
    const click = async (selector, touch = false) => {
      await element(selector, "el.scrollIntoView({block:'center', inline:'nearest', behavior:'instant'});");
      await delay(100);
      const point = await element(selector, `
        const rect = el.getBoundingClientRect();
        const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
        const hit = document.elementFromPoint(x, y);
        return { x, y, receivesPointer: hit === el || el.contains(hit) || (el.tagName === 'INPUT' && el.closest('label')?.contains(hit)) };
      `);
      assert.ok(point.receivesPointer, `Pointer is intercepted at ${selector}`);
      if (touch) {
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.y }] });
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
      }
      await delay(100);
    };
    const key = async (name, code, windowsVirtualKeyCode) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode });
    };
    const back = async () => {
      const history = await send('Page.getNavigationHistory');
      await send('Page.navigateToHistoryEntry', { entryId: history.entries[history.currentIndex - 1].id });
      await waitFor("location.pathname === '/preise' && !!document.querySelector('input[name=website-package]')");
    };
    const enterText = async (selector, text) => {
      await click(selector);
      await send('Input.insertText', { text });
    };
    const sentinel = 'PRIVACY_TEST_REQUIREMENTS_123';
    const noBrowserStorage = async () => {
      const state = await evaluate('JSON.stringify({ history: history.state, local: {...localStorage}, session: {...sessionStorage}, url: location.href })');
      assert.ok(!state.includes(sentinel), 'Contact text must not be stored in browser history, storage or URL');
    };
    const requestQuote = async () => {
      await click("Array.from(document.querySelectorAll('button')).find(el => el.textContent.includes('Unverbindliches Angebot anfragen'))");
      await waitFor("location.pathname === '/kontakt' && !!document.querySelector('textarea[name=message]')");
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

    await t.test('service navigation reaches the calculator with keyboard focus', async () => {
      await navigate('/');
      assert.equal(await evaluate("!!document.querySelector('#buchungsdemo')"), false);
      await navigate('/softwareentwicklung');
      assert.notEqual(await evaluate("getComputedStyle(document.querySelector('#buchungsdemo')).display"), 'none');
      await navigate('/');
      const menu = "document.querySelector('nav[aria-label=\"Hauptnavigation\"] details')";
      const summary = `${menu}.querySelector('summary')`;
      await click(summary);
      assert.equal(await element(menu, 'return el.open;'), true);
      await key('Escape', 'Escape', 27);
      assert.equal(await element(menu, 'return el.open;'), false);
      assert.equal(await evaluate(`document.activeElement === ${summary}`), true);
      await click(summary);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 2, y: 200, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 2, y: 200, button: 'left', clickCount: 1 });
      assert.equal(await element(menu, 'return el.open;'), false);
      await click(summary);
      await click(`${menu}.querySelector('a[href="/preise#rechner"]')`);
      await waitFor("location.pathname === '/preise' && location.hash === '#rechner' && document.activeElement?.id === 'calculator-title'");
    });

    await t.test('compact navigation closes outside without closing on inside clicks', async () => {
      for (const width of [1024, 390]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
        await navigate('/');
        const toggle = "document.querySelector('[data-menu-toggle]')";
        const menu = "document.querySelector('nav[aria-label=\"Hauptnavigation\"] details')";
        await click(toggle);
        assert.equal(await element(toggle, "return el.getAttribute('aria-expanded');"), 'true');
        await click(`${menu}.querySelector('summary')`);
        assert.equal(await element(menu, 'return el.open;'), true);
        assert.equal(await element(toggle, "return el.getAttribute('aria-expanded');"), 'true');
        const size = await element(`${menu}.querySelector('summary')`, 'return parseFloat(getComputedStyle(el).fontSize);');
        assert.ok(size <= 20, `Menu text is too large at ${width}px`);
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 2, y: 200, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 2, y: 200, button: 'left', clickCount: 1 });
        assert.equal(await element(toggle, "return el.getAttribute('aria-expanded');"), 'false');
        assert.equal(await element(menu, 'return el.open;'), false);
        await click(toggle);
        await key('Escape', 'Escape', 27);
        assert.equal(await element(toggle, "return el.getAttribute('aria-expanded');"), 'false');
        assert.equal(await evaluate(`document.activeElement === ${toggle}`), true);
      }
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    });

    await t.test('package cards select and reflect the calculator choice', async () => {
      await navigate('/preise');
      const card = id => `document.querySelector('input[name="package-card"][value="${id}"]')`;
      const cardBackground = id => element(card(id), 'return getComputedStyle(el.closest("article")).backgroundColor;');
      const unselectedColor = await cardBackground('mini');
      await click("document.querySelector('label[for=package-card-mini]')");
      assert.equal(await element(card('mini'), 'return el.checked;'), true);
      assert.equal(await element("document.querySelector('input[name=website-package][value=mini]')", 'return el.checked;'), true);
      assert.notEqual(await cardBackground('mini'), unselectedColor);
      assert.equal(await element(card('mini'), `const article = el.closest('article');
        const label = Array.from(article.querySelectorAll('span')).find(item => item.textContent === 'Ausgewählt');
        return label.getBoundingClientRect().bottom < article.getBoundingClientRect().top;`), true);
      await key('ArrowRight', 'ArrowRight', 39);
      assert.equal(await element(card('start'), 'return el.checked;'), true);
      await click("document.querySelector('input[name=website-package][value=business]')");
      assert.equal(await element(card('business'), 'return el.checked;'), true);
      assert.equal(await cardBackground('mini'), unselectedColor);
    });

    await t.test('reset clears only the package and preserves the remaining choices', async () => {
      await navigate('/preise');
      await click(labelInput('Logo-Design'));
      await click(labelInput('SEO-Optimierung'));
      await click(labelInput('Plus49'));
      const pages = "document.querySelector('input[type=number]')";
      await click(pages);
      await key('End', 'End', 35);
      await key('Backspace', 'Backspace', 8);
      await send('Input.insertText', { text: '2' });
      assert.equal(await evaluate("document.querySelector('#rechner textarea') === null"), true);
      await click("document.querySelector('fieldset button')");
      assert.equal(await evaluate("document.querySelectorAll('input[name=website-package]:checked, input[name=package-card]:checked').length"), 0);
      assert.equal(await element(labelInput('Logo-Design'), 'return el.checked && !el.matches(\":disabled\");'), true);
      assert.equal(await element(labelInput('SEO-Optimierung'), 'return el.checked && !el.matches(\":disabled\");'), true);
      assert.equal(await element(labelInput('Plus49'), 'return el.checked;'), true);
      assert.equal(await element(pages, 'return el.value;'), '2');
      assert.equal(await evaluate("document.querySelector('#rechner textarea') === null"), true);
      await click(labelInput('Logo-Design'));
      assert.equal(await element(labelInput('Logo-Design'), 'return el.checked;'), false);
      await click(labelInput('Logo-Design'));
      await click(pages);
      await send('Input.insertText', { text: '4' });
      assert.equal(await element(pages, 'return el.value;'), '4');
      await click(pages);
      await send('Input.insertText', { text: '2' });
      assert.match(await evaluate("document.querySelector('aside').innerText"), /Kein Website-Paket ausgewählt/);
      assert.equal(await evaluate("!!document.querySelector('aside h4')"), false);
      assert.equal(await evaluate("!!Array.from(document.querySelectorAll('button')).find(el => el.textContent.includes('Unverbindliches Angebot anfragen'))"), false);
      await click("document.querySelector('input[name=website-package][value=start]')");
      assert.equal(await element(labelInput('Logo-Design'), 'return el.checked && !el.disabled;'), true);
      assert.equal(await element(labelInput('SEO-Optimierung'), 'return el.checked && !el.disabled;'), true);
      assert.match(await evaluate("document.querySelector('aside').innerText"), /58,31/);
      await click("document.querySelector('input[name=website-package][value=plus]')");
      assert.equal(await element(labelInput('SEO-Optimierung'), 'return !el.checked && el.disabled;'), true);
      assert.equal(await element(labelInput('Logo-Design'), 'return el.checked;'), true);
    });

    await t.test('keyboard focus moves from a package to the calculator', async () => {
      await navigate('/preise');
      let found = false;
      for (let attempt = 0; attempt < 80; attempt++) {
        await key('Tab', 'Tab', 9);
        if (await evaluate("document.activeElement?.textContent.trim() === 'Paket wählen'")) { found = true; break; }
      }
      assert.ok(found);
      await key('Enter', 'Enter', 13);
      await waitFor("location.hash === '#rechner' && document.activeElement?.id === 'calculator-title'");
      await key('Tab', 'Tab', 9);
      assert.equal(await evaluate("document.activeElement?.getAttribute('name')"), 'website-package');
      await key('Tab', 'Tab', 9);
      assert.equal(await evaluate("document.activeElement?.textContent.trim()"), 'Paketauswahl aufheben');
      await key('Tab', 'Tab', 9);
      assert.equal(await evaluate("document.activeElement?.getAttribute('type')"), 'number');
      await key('Tab', 'Tab', 9);
      assert.equal(await evaluate("document.activeElement?.closest('label')?.textContent.trim().startsWith('Logo-Design')"), true);
      await key(' ', 'Space', 32);
      assert.equal(await element(labelInput('Logo-Design'), 'return el.checked;'), true);
      await key(' ', 'Space', 32);
      assert.equal(await element(labelInput('Logo-Design'), 'return el.checked;'), false);
    });

    await t.test('mouse selections update live prices and survive back navigation without storage', async () => {
      await click("document.querySelector('input[name=website-package][value=business]')");
      const status = "document.querySelector('aside [role=status]')";
      const before = await element(status, 'return el.textContent;');
      await click(labelInput('SEO-Optimierung'));
      assert.equal(await element(labelInput('SEO & GEO Komplettpaket'), 'return el.disabled;'), true);
      assert.notEqual(await element(status, 'return el.textContent;'), before);
      await click("document.querySelector('input[name=website-package][value=plus]')");
      assert.equal(await element(labelInput('SEO-Optimierung'), 'return el.disabled && !el.checked;'), true);
      await click("document.querySelector('fieldset button')");
      assert.equal(await evaluate("!!document.querySelector('input[name=website-package]:checked')"), false);
      await click("document.querySelector('input[name=website-package][value=business]')");
      assert.equal(await element(status, 'return el.textContent;'), before);
      await click(labelInput('Website-Texte'));
      await click(labelInput('API-Integration'));
      await click(labelInput('Plus49'));
      const pages = "document.querySelector('input[type=number]')";
      await click(pages);
      await key('End', 'End', 35);
      await key('Backspace', 'Backspace', 8);
      await send('Input.insertText', { text: '2' });
      assert.equal(await evaluate("document.querySelector('#rechner textarea') === null"), true);
      assert.match(await element(status, 'return el.textContent;'), /1\.368,50/);
      assert.match(await element(status, 'return el.textContent;'), /58,31/);
      await requestQuote();
      assert.equal(await evaluate("document.querySelectorAll('form select').length"), 0);
      assert.match(await evaluate("document.querySelector('textarea[name=message]').value"), /Website-Paket/);
      await enterText("document.querySelector('textarea[name=message]')", sentinel);
      assert.match(await evaluate("document.querySelector('textarea[name=message]').value"), new RegExp(sentinel));
      assert.equal(submissions, 0);
      await noBrowserStorage();
      await back();
      assert.equal(await evaluate("document.querySelector('#rechner textarea') === null"), true);
      assert.equal(await element(labelInput('Website-Texte'), 'return el.checked;'), true);
      await requestQuote();
      await send('Page.reload');
      await waitFor("document.readyState === 'complete' && !!document.querySelector('textarea[name=message]')");
      await delay(200);
      assert.equal(await evaluate("document.querySelector('textarea[name=message]').value"), '');
      await noBrowserStorage();
      assert.equal(submissions, 0);
    });

    await t.test('successful local test submission clears transferred data', async () => {
      await navigate('/preise');
      assert.equal(await evaluate("document.querySelector('#rechner textarea') === null"), true);
      await requestQuote();
      await enterText("document.querySelector('textarea[name=message]')", sentinel);
      await enterText("document.querySelector('input[name=name]')", 'Testperson');
      await enterText("document.querySelector('input[name=email]')", 'test@example.invalid');
      rejectSubmission = true;
      await click("document.querySelector('button[type=submit]')");
      await waitFor("document.querySelector('[role=status]')?.textContent.includes('Testfehler')");
      assert.match(await evaluate("document.querySelector('textarea[name=message]').value"), new RegExp(sentinel));
      rejectSubmission = false;
      await click("document.querySelector('button[type=submit]')");
      await waitFor("document.querySelector('[role=status]')?.textContent.includes('erfolgreich gesendet')");
      assert.equal(submissions, 2);
      assert.ok(idempotencyKeys[0]);
      assert.equal(idempotencyKeys[0], idempotencyKeys[1]);
      assert.equal(await evaluate("document.querySelector('textarea[name=message]').value"), '');
      await noBrowserStorage();
      await back();
      assert.equal(await evaluate("document.querySelector('#rechner textarea') === null"), true);
      await navigate('/kontakt');
      await send('Page.reload');
      await waitFor("document.readyState === 'complete' && !!document.querySelector('textarea[name=message]')");
      assert.equal(await evaluate("document.querySelector('textarea[name=message]').value"), '');
      await noBrowserStorage();
    });

    await t.test('mobile touch controls and table scrolling remain usable', async () => {
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      await navigate('/');
      assert.equal(await evaluate("!!document.querySelector('#buchungsdemo')"), false);
      await navigate('/softwareentwicklung');
      assert.equal(await evaluate("getComputedStyle(document.querySelector('#buchungsdemo')).display"), 'none');
      assert.equal(await evaluate("getComputedStyle(document.querySelector('a[href=\"#buchungsdemo\"]')).display"), 'none');
      await navigate('/preise');
      await click("document.querySelector('label[for=package-card-mini]')", true);
      assert.equal(await element("document.querySelector('input[name=website-package][value=mini]')", 'return el.checked;'), true);
      assert.equal(await element("document.querySelector('input[name=package-card][value=mini]')", `const article = el.closest('article');
        const label = Array.from(article.querySelectorAll('span')).find(item => item.textContent === 'Ausgewählt');
        return label.getBoundingClientRect().bottom < article.getBoundingClientRect().top;`), true);
      await click("document.querySelector('input[name=website-package][value=business]')", true);
      const dimensions = await evaluate(`(() => { const table = document.querySelector('[aria-label="Paketvergleich, horizontal scrollbar"]');
        return { width: innerWidth, scroll: document.documentElement.scrollWidth, tableWidth: table.clientWidth, tableScroll: table.scrollWidth }; })()`);
      assert.equal(dimensions.width, dimensions.scroll);
      assert.ok(dimensions.tableScroll > dimensions.tableWidth);
      const table = "document.querySelector('[aria-label=\"Paketvergleich, horizontal scrollbar\"]')";
      await element(table, "el.scrollIntoView({block:'center', behavior:'instant'});");
      const point = await element(table, `const rect = el.getBoundingClientRect();
        return { x: rect.x + rect.width * .8, y: Math.min(innerHeight - 50, Math.max(50, rect.top + 120)) };`);
      await send('Input.synthesizeScrollGesture', { x: point.x, y: point.y, xDistance: -180, yDistance: 0, speed: 500, gestureSourceType: 'touch' });
      await delay(200);
      assert.ok(await element(table, 'return el.scrollLeft;') > 0);
      await click(labelInput('SEO-Optimierung'), true);
      assert.equal(await element(labelInput('SEO-Optimierung'), 'return el.checked;'), true);
      await click("document.querySelector('input[name=website-package][value=plus]')", true);
      assert.equal(await element(labelInput('SEO-Optimierung'), 'return el.disabled && !el.checked;'), true);
      await click(labelInput('Basic29'), true);
      assert.match(await evaluate("document.querySelector('aside').innerText"), /34,51/);
    });
  } finally {
    socket?.close();
    if (browser?.pid && browser.exitCode === null && browser.signalCode === null) {
      browser.kill('SIGTERM');
      await new Promise(resolveExit => browser.once('exit', resolveExit));
    }
    await new Promise(resolveClose => server.close(resolveClose));
    await rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 });
  }
});
