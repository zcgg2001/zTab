// With a local preview open in Playwright CLI, run
// playwright-cli run-code --filename=scripts/check-todo-tabs.js
async page => {
  const url = page.url();
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/$/.test(url)) throw Error('请先打开本地预览首页');
  const context = await page.context().browser().newContext({ reducedMotion: 'reduce' });
  try {
    await context.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
    const pages = await Promise.all(Array.from({ length: 3 }, () => context.newPage()));
    const all = fn => Promise.all(pages.map(fn));
    const errors = [];
    const expected = [];
    const openTodos = async tab => {
      await tab.locator('.bookmark-group').first().locator('article[data-name="待办事项"] button').first().click();
      await tab.getByLabel('新的待办事项').waitFor();
    };
    const check = async step => {
      await page.waitForTimeout(600);
      const states = await all(tab => tab.evaluate(() => ({
        saved: JSON.parse(localStorage.getItem('academic-navigation:v1'))?.todos ?? [],
        visible: Array.from(document.querySelectorAll('.todo-list label'), label =>
          [label.textContent.trim(), label.querySelector('input').checked]),
      })));
      const reference = states[0].saved;
      const rows = reference.map(item => [item.text, item.done]);
      if (new Set(reference.map(item => item.id)).size !== expected.length ||
          JSON.stringify(rows.slice().sort()) !== JSON.stringify(expected.slice().sort()) ||
          states.some(state => JSON.stringify(state.saved) !== JSON.stringify(reference) ||
            JSON.stringify(state.visible) !== JSON.stringify(rows))) {
        throw Error(`${step} 数据不同步，预期 ${expected.length} 条，各页实际保存 ${states.map(s => s.saved.length)} 条`);
      }
    };
    await all(async tab => {
      tab.on('pageerror', error => errors.push(String(error)));
      await tab.goto(url, { waitUntil: 'domcontentloaded' });
      await openTodos(tab);
    });
    const rounds = 12;
    for (let i = 0; i < rounds; i++) {
      const names = pages.map((_, j) => i === 0 ? '同名待办' : `第${i}轮-${j}`);
      await all((tab, j) => tab.getByLabel('新的待办事项').fill(names[j]));
      await all(tab => tab.getByRole('button', { name: '添加待办' }).click());
      expected.push(...names.map(name => [name, false]));
      await check(`第 ${i + 1} 轮`);
    }
    await pages[2].getByLabel('新的待办事项').fill('混合新增');
    await Promise.all([
      pages[0].getByRole('checkbox', { name: '第1轮-0', exact: true }).check(),
      pages[1].getByRole('button', { name: '删除待办：第1轮-1', exact: true }).click(),
      pages[2].getByRole('button', { name: '添加待办' }).click(),
    ]);
    expected.find(row => row[0] === '第1轮-0')[1] = true;
    expected.splice(expected.findIndex(row => row[0] === '第1轮-1'), 1);
    expected.push(['混合新增', false]);
    await check('同时勾选、删除和新增');
    await all(async tab => {
      await tab.reload({ waitUntil: 'domcontentloaded' });
      await openTodos(tab);
    });
    await check('全部刷新');
    if (errors.length) throw Error(errors.join('\n'));
    return { tabs: pages.length, rounds, retained: expected.length, mixedEdits: true, reload: true };
  } finally {
    await context.close();
  }
}
