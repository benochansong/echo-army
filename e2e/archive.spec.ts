import { test, expect, chromium, type Page } from '@playwright/test'
const url = 'http://127.0.0.1:5299/'
async function setup(p: Page) {
  await p.clock.install({ time: new Date('2025-02-01T00:00:00Z') })
  await p.clock.pauseAt(new Date('2025-02-01T00:01:00Z'))
  await p.goto(url)
  await expect(p.locator('#start')).toBeEnabled()
}
async function saved(p: Page) {
  await expect(p.locator('#commitState')).toHaveText(/Saved on|저장됨/)
}
async function move(p: Page, k: string, ms: number) {
  await p.keyboard.down(k)
  await p.clock.fastForward(ms)
  await p.keyboard.up(k)
}
async function capture(p: Page, name: string) {
  if (process.env.ECHO_SHOTS) await p.screenshot({ path: '.tmp/store-' + name + '.png' })
}
async function resume(p: Page) {
  await p.click('#continue')
  await p.click('#resumeLoop')
  await expect(p.locator('#time strong')).toHaveText('15.00')
}
test('Twin Lock after refresh, backup twice in a second profile and delete only replay', async ({
  page: p,
  browser,
}) => {
  await setup(p)
  await expect(p.locator('#continue')).toHaveCount(0)
  await p.click('#start')
  await move(p, 'a', 1200)
  await move(p, 'w', 1600)
  const box = (await p.locator('.shield').boundingBox())!
  await p.mouse.move(box.x + box.width / 2, box.y - 43)
  await p.clock.fastForward(1200)
  await p.mouse.down()
  await p.clock.fastForward(4000)
  await p.mouse.up()
  await p.clock.fastForward(8800)
  await saved(p)
  await p.reload()
  await resume(p)
  await move(p, 'd', 1200)
  await move(p, 'w', 1600)
  await p.clock.fastForward(3200)
  await expect(p.locator('#results tbody tr').last()).toContainText('5.80s')
  await saved(p)
  await p.click('[data-act=change]')
  await p.click('#options')
  await p.click('#manage')
  await p.check('#includeFilms')
  const pending = p.waitForEvent('download')
  await p.click('#exportBackup')
  const file = await (await pending).path()
  const dest = await browser.newPage({ viewport: { width: 1024, height: 768 } })
  await setup(dest)
  for (let n = 0; n < 2; n++) {
    await dest.click('#options')
    await dest.click('#manage')
    await dest.setInputFiles('#backupFile', file)
    await expect(dest.locator('#confirmImport')).toBeVisible()
    await capture(dest, 'preview')
    await Promise.all([dest.waitForEvent('load'), dest.click('#confirmImport')])
    await expect(dest.locator('#openArchive')).toContainText('1')
  }
  await dest.click('#openArchive')
  await expect(dest.locator('.record')).toHaveCount(1)
  await dest.click('.record button:first-of-type')
  await dest.keyboard.press('End')
  await expect(dest.locator('#stamp')).toContainText('5.80s')
  await dest.keyboard.press('Escape')
  dest.once('dialog', (d) => d.accept())
  await dest.click('.record button:last-child')
  await expect(dest.locator('.record')).toHaveCount(0)
  await dest.keyboard.press('Escape')
  await expect(dest.locator('#twin')).toHaveAttribute('data-score', /1 Wins/)
  await dest.close()
})
test('Chronos close and reopen isolated Chrome profile, restore and favorite', async ({}, info) => {
  const open = () =>
    chromium.launchPersistentContext(info.outputPath('echo-profile'), {
      channel: 'chrome',
      headless: true,
      args: ['--enable-unsafe-swiftshader'],
      viewport: { width: 1280, height: 720 },
    })
  let ctx = await open()
  try {
    let p = ctx.pages()[0]
    await setup(p)
    await p.click('#chronos')
    await p.click('#lang')
    await p.click('#start')
    async function burst(i: number, ms: number) {
      const strip = (await p.locator('#strip').boundingBox())!,
        u = (strip.y - 77) / 20.3,
        y = (strip.y + 73) / 2 + u * 0.87
      await p.mouse.move(640 + i * 6 * u, y - ((i ? 5.1 : 7.65) * u) / Math.SQRT2)
      await p.mouse.down()
      await p.clock.fastForward(ms)
      await p.mouse.up()
    }
    for (const i of [-1, 1]) {
      await move(p, i < 0 ? 'a' : 'd', 1200)
      await p.clock.fastForward(800)
      await burst(i, 800)
      await p.clock.fastForward(3200)
      await burst(i, 800)
      await p.clock.fastForward(8800)
    }
    await saved(p)
    await ctx.close()
    ctx = await open()
    p = ctx.pages()[0]
    await setup(p)
    await expect(p.locator('#continue')).toContainText('에코 2')
    await capture(p, 'continue')
    await resume(p)
    await p.clock.fastForward(2800)
    await burst(0, 1200)
    await p.clock.fastForward(2800)
    await burst(0, 1200)
    await p.click('#skip')
    await p.click('#pinResult')
    await saved(p)
    await p.reload()
    await p.click('#openArchive')
    await p.check('#stars')
    await expect(p.locator('.record')).toContainText('7.80s')
    await capture(p, 'archive')
    await p.click('.record button:first-of-type')
    for (const t of [156, 228, 349, 396, 468]) {
      await p.selectOption('#events', String(t))
      await expect(p.locator('#filmTime')).toHaveValue(String(t))
    }
    await p.keyboard.press('Escape')
    await expect(p.locator('#stars')).toBeChecked()
    await p.keyboard.press('Escape')
    await expect(p.locator('#chronos')).toHaveAttribute('data-score', /1 승리/)
  } finally {
    await ctx.close()
  }
})
test('two tabs reject stale writes', async ({ page: p, context }) => {
  await setup(p)
  const second = await context.newPage()
  await setup(second)
  await p.click('#start')
  await saved(p)
  await second.click('#start')
  await expect(second.locator('#commitState')).toContainText('Another tab')
  await second.click('#memoryOnly')
  await expect(second.locator('#commitState')).toContainText('session only')
  await p.reload()
  await expect(p.locator('#continue')).toContainText('Loop 1')
})
test('quota failure falls back, retry saves a six-loop failure once', async ({ page: p }) => {
  await p.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'replayRounds' && !sessionStorage.getItem('room'))
        throw new DOMException('quota', 'QuotaExceededError')
      return put.call(this, value, key!)
    }
  })
  await setup(p)
  await p.click('#start')
  await p.clock.fastForward(93000)
  await expect(p.locator('#commitState')).toContainText('Replay not saved')
  await p.evaluate(() => sessionStorage.setItem('room', '1'))
  await p.click('#retrySave')
  await saved(p)
  await p.reload()
  await expect(p.locator('#continue')).toHaveCount(0)
  await p.click('#openArchive')
  await expect(p.locator('.record')).toHaveCount(1)
  await p.click('.record button:first-of-type')
  await expect(p.locator('#loops option')).toHaveCount(7)
})
test('storage denied keeps session playable', async ({ page: p }) => {
  await p.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('denied', 'SecurityError')
    }
  })
  await setup(p)
  await expect(p.locator('#commitState')).toContainText('unavailable')
  await p.click('#memoryOnly')
  await p.click('#start')
  await p.clock.fastForward(15600)
  await expect(p.locator('#counts')).toContainText('02')
})

test('two checkpoints coexist, short Cross Fire death survives, damaged backup does not replace it', async ({
  page: p,
}) => {
  await setup(p)
  await p.click('#cross')
  await p.click('#start')
  await p.mouse.move(640, 337)
  await p.mouse.down()
  await p.clock.fastForward(8500)
  await p.mouse.up()
  await saved(p)
  await p.reload()
  await p.click('#continue')
  await expect(p.locator('#locker')).toContainText('7.80s')
  await p.keyboard.press('Escape')
  await p.click('#twin')
  await p.click('#start')
  await p.clock.fastForward(15600)
  await saved(p)
  await p.reload()
  await expect(p.locator('#continue')).toContainText('TWIN LOCK')
  await p.click('#cross')
  await expect(p.locator('#continue')).toContainText('CROSS FIRE')
  await p.click('#options')
  await p.click('#manage')
  for (const data of [
    '{"app":',
    '{"app":"ECHO_ARMY","catalog":{"format":99},"include":true,"films":[]}',
  ]) {
    await p.setInputFiles('#backupFile', {
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(data),
    })
    await expect(p.locator('#issue')).not.toBeEmpty()
    await expect(p.locator('#confirmImport')).toHaveCount(0)
  }
  await p.keyboard.press('Escape')
  await p.reload()
  await resume(p)
  await move(p, 'd', 7850)
  await expect(p.locator('.echo:visible')).toHaveCount(0)
})
test('missing body leaves scores and remaining loops readable without loading bodies on menu entry', async ({
  page: p,
}) => {
  await setup(p)
  await p.click('#start')
  await p.clock.fastForward(93000)
  await saved(p)
  await p.addInitScript(() => {
    const get = IDBObjectStore.prototype.get
    IDBObjectStore.prototype.get = function (k) {
      if (this.name === 'replayRounds') {
        sessionStorage.setItem('reads', String(Number(sessionStorage.getItem('reads')) + 1))
        if (String(k).endsWith('/2')) return get.call(this, 'absent')
      }
      return get.call(this, k)
    }
  })
  await p.reload()
  await p.click('#openArchive')
  expect(await p.evaluate(() => sessionStorage.getItem('reads'))).toBeNull()
  p.once('dialog', async (d) => {
    expect(d.message()).toContain('Missing loops · 2')
    await d.accept()
  })
  await p.click('.record button:first-of-type')
  await expect(p.locator('#loops option')).toHaveCount(6)
  await p.keyboard.press('Escape')
  await expect(p.locator('.record')).toHaveCount(1)
})
test('restore abort rolls back all stores and cancellation leaves original checkpoint', async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === 'replayRounds' && sessionStorage.getItem('fail'))
        throw new DOMException('quota', 'QuotaExceededError')
      return put.call(this, value, key!)
    }
  })
  await setup(p)
  await p.click('#start')
  await p.clock.fastForward(15600)
  await saved(p)
  await p.reload()
  await p.click('#options')
  await p.click('#manage')
  const pending = p.waitForEvent('download')
  await p.click('#exportBackup')
  const file = await (await pending).path()
  await p.keyboard.press('Escape')
  await p.click('#continue')
  p.once('dialog', (d) => d.accept())
  await p.click('#abandon')
  await expect(p.locator('#continue')).toHaveCount(0)
  await p.click('#relay')
  await p.click('#start')
  await saved(p)
  await p.reload()
  await p.click('#options')
  await p.click('#manage')
  await p.setInputFiles('#backupFile', file)
  await p.click('#cancelImport')
  await expect(p.locator('#confirmImport')).toHaveCount(0)
  await p.setInputFiles('#backupFile', file)
  await p.evaluate(() => sessionStorage.setItem('fail', '1'))
  await p.click('#confirmImport')
  await expect(p.locator('#issue')).toContainText('Storage full')
  await p.reload()
  await expect(p.locator('#continue')).toContainText('RELAY')
  await p.click('#twin')
  await expect(p.locator('#continue')).toHaveCount(0)
})
