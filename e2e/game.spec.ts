import { expect, test, type Page } from '@playwright/test'

const errors: string[] = []
test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.clock.install({ time: new Date('2025-02-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2025-02-01T00:01:00Z'))
  await page.goto('/')
  await page.locator('#start').click()
})
test.afterEach(() => expect(errors).toEqual([]))

async function walk(page: Page, side: 'a' | 'd') {
  await page.keyboard.down(side)
  await page.clock.fastForward(1200)
  await page.keyboard.up(side)
  await page.keyboard.down('w')
  await page.clock.fastForward(1600)
  await page.keyboard.up('w')
}
async function aim(page: Page) {
  const box = await page.locator('.shield').boundingBox()
  await page.mouse.move(box!.x + box!.width / 2, box!.y - 43)
}

test('A held by E1, player fires from B', async ({ page }) => {
  await walk(page, 'a')
  await expect(page.locator('.pad.on')).toHaveText('A')
  await page.clock.fastForward(12800)
  await walk(page, 'd')
  await expect(page.locator('.shield')).toHaveText('Exposed')
  await aim(page)
  await page.mouse.down()
  await page.clock.fastForward(1900)
  await page.mouse.up()
  await expect(page.locator('h2')).toHaveText('Mission complete')
  await expect(page.locator('.stats b').nth(2)).toHaveText('100')
})

test('E1 wins alone, pause, localize, resize and restart', async ({ page }) => {
  await walk(page, 'a')
  await aim(page)
  await page.clock.fastForward(1200)
  await page.mouse.down()
  await page.clock.fastForward(4000)
  await page.mouse.up()
  await expect(page.locator('#core small b')).toHaveText('100')
  await page.clock.fastForward(7600)
  await walk(page, 'd')
  await page.clock.fastForward(200)
  await page.keyboard.press('Escape')
  await page.locator('[data-act=inspect]').click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#details')).toContainText('Pending')
  await expect(page.locator('#details')).toContainText('4.00s')
  await page.locator('#lang').click()
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.clock.fastForward(30000)
  await expect(page.locator('#time strong')).toHaveText('12.00')
  await expect(page.locator('#details')).toContainText('판정 전')
  await page.locator('[data-row="0"]').click()
  await expect(page.locator('#details')).toContainText('기록 없음')
  await page.locator('[data-act=back]').click()
  await page.getByText('계속하기').click()
  await page.clock.fastForward(3000)
  await expect(page.locator('h2')).toHaveText('임무 성공')
  await expect(page.locator('.stats b').nth(2)).toHaveText('0')
  await expect(page.locator('.stats b').nth(3)).toHaveText('100')
  await expect(page.locator('#results tbody tr').last()).toContainText('5.80s')
  await page.locator('[data-act=inspect]').click()
  await page.locator('[data-row="1"]').click()
  await page.keyboard.press('Shift+ArrowRight')
  await expect(page.locator('#details')).toContainText('결정타')
  await page.locator('[data-act=back]').click()
  for (let i = 0; i < 3; i++) {
    if (i) page.once('dialog', (d) => d.accept())
    await page.getByRole('button', { name: '처음부터 다시 시작' }).click()
    await expect(page.locator('#time strong')).toHaveText('15.00')
    await page.keyboard.press('Escape')
  }
})

test('six tracks, folding and all viewport sizes', async ({ page }) => {
  await page.clock.fastForward(78000)
  for (const [width, height] of [
    [1024, 768],
    [1920, 1080],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height })
    await page.clock.fastForward(100)
    await expect(page.locator('.echo:visible')).toHaveCount(5)
    const strip = await page.locator('#strip').boundingBox()
    const player = await page.locator('.player').boundingBox()
    expect(strip!.y - player!.y).toBeGreaterThan(60)
  }
  await page.keyboard.press('t')
  await page.mouse.click(530, 705)
  await page.clock.fastForward(14700)
  await expect(page.locator('h2')).toHaveText('Mission failed')
  await expect(page.locator('#results tbody tr')).toHaveCount(6)
  await expect(page.locator('#results tbody tr').first().locator('td').nth(1)).toHaveText('1')
  await page.locator('[data-act=restart]').click()
  await expect(page.locator('.echo:visible')).toHaveCount(0)
})

const action = (page: Page, name: string) => page.locator('[data-act="' + name + '"]').click()
async function openEdit(page: Page, slot = 1) {
  await page.keyboard.press('Escape')
  await action(page, 'inspect')
  await page.locator('[data-row="' + slot + '"]').click()
  await action(page, 'edit')
}
async function capture(page: Page, name: string) {
  if (process.env.ECHO_SHOTS) await page.screenshot({ path: '.tmp/' + name + '.png' })
}

test('rewrite E2 only, cancel confirmation, apply and win without firing', async ({ page }) => {
  await walk(page, 'a')
  await aim(page)
  await page.clock.fastForward(1200)
  await page.mouse.down()
  await page.clock.fastForward(4000)
  await page.mouse.up()
  await page.clock.fastForward(7600)
  await walk(page, 'a')
  await page.clock.fastForward(12800)
  await page.clock.fastForward(5300)
  await expect(page.locator('#core small b')).toHaveText('100')
  await capture(page, 'third')
  await openEdit(page, 2)
  await expect(page.locator('#prepare')).toContainText('3')
  await page.clock.fastForward(3000)
  await walk(page, 'd')
  await page.clock.fastForward(1250)
  await capture(page, 'practice')
  await expect(page.locator('.echo:visible')).toHaveText('E1')
  await expect(page.locator('#core .target')).toHaveText('Practice')
  await page.clock.fastForward(10950)
  await expect(page.locator('#metrics tbody tr').last().locator('td').nth(4)).toHaveText('0')
  await expect(page.locator('#metrics tbody tr').last().locator('td').last()).not.toHaveText(
    '0.00s',
  )
  await page.keyboard.press('Shift+ArrowRight')
  await page.locator('#lang').click()
  await expect(page.locator('#compareTime')).toContainText('1.00s')
  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await page.clock.fastForward(50)
    await expect(page.locator('[data-act=apply]')).toBeInViewport({ ratio: 1 })
    await capture(page, 'compare' + width)
  }
  const scrub = await page.locator('#scrub').boundingBox()
  await page.mouse.move(scrub!.x + 95, scrub!.y + 10)
  await page.mouse.down()
  await page.mouse.move(scrub!.x + scrub!.width - 1, scrub!.y + 10)
  await page.mouse.up()
  await expect(page.locator('#compareTime')).toContainText('899')
  await action(page, 'apply')
  await expect(page.locator('.warning')).toContainText('E2')
  await action(page, 'decline')
  await expect(page.locator('#compareTime')).toContainText('899')
  await action(page, 'apply')
  await action(page, 'confirm')
  await expect(page.locator('#time strong')).toHaveText('15.00')
  await page.clock.fastForward(4300)
  await capture(page, 'cooperation')
  await page.clock.fastForward(1700)
  await expect(page.locator('h2')).toHaveText('임무 성공')
  await expect(page.locator('.stats b').nth(1)).toHaveText('5.80 s')
  await expect(page.locator('#results tbody tr').nth(1).locator('td')).toHaveText([
    'E1',
    '10',
    '10',
    '100',
    '4.00s',
    '★ 5.80s',
  ])
  await expect(page.locator('#results tbody tr').nth(2).locator('td').nth(3)).toHaveText('0')
  await capture(page, 'result')
})

test('pause preparation and recording, cancel ten times, one click fires once', async ({
  page,
}) => {
  await page.clock.fastForward(20900)
  await openEdit(page)
  for (let i = 0; i < 10; i++) {
    if (i) await action(page, 'edit')
    if (i === 0 || i === 1) {
      await page.clock.fastForward(i === 0 ? 1000 : 4000)
      await page.evaluate(() => window.dispatchEvent(new Event('blur')))
      await expect(page.locator('h2')).toHaveText('Recording paused')
      await page.clock.fastForward(60000)
      await action(page, 'resume')
      if (!i) await expect(page.locator('#prepare')).toContainText('2')
      else await expect(page.locator('#time strong')).toHaveText('14.00')
    }
    if (i % 2) await page.clock.fastForward(18000)
    else await page.keyboard.press('Escape')
    await action(page, 'cancel')
    await expect(page.locator('[data-row="1"]')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#time strong')).toHaveText('09.70')
  }
  await capture(page, 'inspect')
  await action(page, 'back')
  await action(page, 'resume')
  await page.mouse.click(200, 340)
  await page.clock.fastForward(100)
  await page.keyboard.press('Escape')
  await action(page, 'inspect')
  await page.locator('[data-row="0"]').click()
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft')
  await expect(page.locator('#details')).toContainText('Miss')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#details')).not.toContainText('Miss')
})

test('practice retry, one-step undo and selection on loop six', async ({ page }) => {
  await page.clock.fastForward(78000)
  await openEdit(page, 5)
  await page.clock.fastForward(4200)
  await page.keyboard.press('Escape')
  await action(page, 'again')
  await expect(page.locator('#prepare')).toContainText('3')
  await page.clock.fastForward(18000)
  await action(page, 'again')
  await page.clock.fastForward(18000)
  await action(page, 'apply')
  await action(page, 'confirm')
  await page.keyboard.press('Escape')
  await action(page, 'undo')
  await action(page, 'decline')
  await action(page, 'undo')
  await action(page, 'confirm')
  await expect(page.locator('#counts')).toContainText('06 / 06')
  await page.clock.fastForward(5300)
  await page.keyboard.press('Escape')
  await action(page, 'inspect')
  await capture(page, 'inspection6')
  await action(page, 'back')
  await expect(page.locator('[data-act=undo]')).toHaveCount(0)
  await action(page, 'resume')
  await page.clock.fastForward(9700)
  await expect(page.locator('h2')).toHaveText('Mission failed')
})
test('switching Chrome tabs pauses the mission and releases WASD and fire', async ({
  page,
  context,
}) => {
  const client = await context.newCDPSession(page)
  await client.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  await page.keyboard.down('a')
  await page.mouse.move(140, 320)
  await page.mouse.down()
  await page.clock.fastForward(500)
  const second = await context.newPage()
  await second.bringToFront()
  await expect(page.locator('h2')).toHaveText('Mission paused')
  await page.clock.fastForward(30000)
  await page.bringToFront()
  await expect(page.locator('#time strong')).toHaveText('14.50')
  await expect(page.locator('h2')).toHaveText('Mission paused')
  await page.mouse.up()
  await page.keyboard.up('a')
  await action(page, 'resume')
  await page.clock.fastForward(1000)
  await page.keyboard.press('Escape')
  await action(page, 'inspect')
  await expect(page.locator('#details')).toContainText('-2.50, 8.00')
  await second.close()
})
