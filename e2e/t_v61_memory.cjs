// Version 6.1: opening and closing the 3D view again and again leaves nothing behind: no elements of the page, no
// listeners, and no memory (the target computer shares 8 GB with its graphics).
const { check, start, openProject, done } = require('./lib.cjs');
const { atLevel, to3d, calm } = require('./view_lib.cjs');

(async () => {
  const { browser, page, errors } = await start({ width: 1100, height: 700 });
  page.setDefaultTimeout(15000);
  const cdp = await page.context().newCDPSession(page);
  const now = async () => {
    await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
    const u = await cdp.send('Runtime.getHeapUsage'), d = await cdp.send('Memory.getDOMCounters');
    return { mb: (u.usedSize + (u.backingStorageSize ?? 0)) / 1048576, nodes: d.nodes, listeners: d.jsEventListeners };
  };
  const turn = async (ms) => {
    await to3d(page); await calm(page); await page.waitForTimeout(ms);
    await page.getByRole('tab', { name: 'תוכנית', exact: true }).first().click();
    await page.waitForTimeout(800);
    return now();
  };
  for (const name of ['הדגמה: בית פרטי דו־קומתי', 'הדגמה: פארק ציבורי לדוגמה']) {
    await atLevel(page);
    await openProject(page, name);
    // (The first times bring surfaces and models, which stay ready for the next.)
    await turn(5000); const a = await turn(1500);
    let b = a;
    for (let i = 0; i < 4; i++) b = await turn(300);
    check(b.nodes - a.nodes < 60 && b.listeners - a.listeners < 8, `${name}: four more times leave no elements behind (${a.nodes} → ${b.nodes}, listeners ${a.listeners} → ${b.listeners})`);
    check(b.mb - a.mb < 9, `and no memory (${a.mb.toFixed(1)} → ${b.mb.toFixed(1)} MB)`);
    await page.goto((process.env.BASE || 'http://localhost:4173/') + '#/');
    await page.waitForTimeout(600);
  }
  await done(errors);
  await browser.close();
})().catch((e) => { console.error(String(e).slice(0, 900)); process.exit(1); });
