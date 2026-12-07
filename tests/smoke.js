// Visit every view on a phone and a desktop; fail on any script error. Screenshots go to tests/shots/.
const {open, ORIGIN} = require('./harness');
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, 'shots'); fs.mkdirSync(out, {recursive: true});
(async () => {
  for (const phone of [true, false]) {
    const {browser, page, errors} = await open({phone});
    const tag = phone ? 'phone' : 'desktop';
    await page.screenshot({path: path.join(out, `${tag}-onboarding.png`)});
    await page.click('#mcancel');
    for (const r of ['race', 'budget', 'athletes', 'plan', 'log', 'compare', 'setup']) {
      await page.goto(ORIGIN + 'index.html#' + r); await page.waitForTimeout(250);
      await page.screenshot({path: path.join(out, `${tag}-${r}.png`), fullPage: r !== 'race'});
    }
    console.log(tag, errors.length ? errors.join('\n') : 'no script errors');
    await browser.close();
    if (errors.length) process.exitCode = 1;
  }
})();
