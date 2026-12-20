import { test, expect } from '@playwright/test'
for (const at of [6000, 11000])
  test('manual Sync Strike at ' + at, async ({ page: p, context }) => {
    const errors: string[] = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
    const jump = (ms: number) => p.clock.fastForward(ms)
    const capture = async (name: string) => {
      if (process.env.ECHO_SHOTS && at === 6000)
        await p.screenshot({ path: '.tmp/sync-' + name + '.png' })
    }
    const action = (name: string) => p.click('[data-act=' + name + ']')
    await p.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
    await p.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
    await p.goto('/')
    await p.click('#sync')
    await p.click('#guide summary')
    await capture('home')
    await p.click('#start')
    await expect(p.locator('#training')).toBeHidden()
    for (const key of ['a', 'd']) {
      for (const k of [key, 'w']) {
        await p.keyboard.down(k)
        await jump(1600)
        await p.keyboard.up(k)
      }
      await jump(1800)
      await p.mouse.move(640, 350)
      await p.mouse.down()
      await jump(1050)
      await capture(key)
      await jump(9550)
      await p.mouse.up()
      await expect(p.locator('#time strong')).toHaveText('15.00')
    }
    for (const [width, height] of [
      [1024, 768],
      [1920, 1080],
      [1280, 720],
    ]) {
      await p.setViewportSize({ width, height })
      await expect(p.locator('#next')).toContainText('11–11.5s')
      const bottom = await p.locator('#strip').boundingBox()
      for (const n of await p.locator('.compass').all()) {
        const box = await n.boundingBox()
        expect(box!.y + box!.height).toBeLessThan(bottom!.y)
      }
    }
    await jump(at)
    if (at === 11000) {
      await jump(50)
      const client = await context.newCDPSession(p)
      await client.send('Emulation.setFocusEmulationEnabled', { enabled: false })
      const second = await context.newPage()
      await second.bringToFront()
      await expect(p.locator('h2')).toHaveText('Mission paused')
      await p.bringToFront()
      await second.close()
      await action('inspect')
      await p.click('[data-row="1"]')
      await p.click('[data-zoom="1"]')
      await expect(p.locator('#details')).toContainText('Window hit')
      await p.keyboard.press('ArrowRight')
      await expect(p.locator('#details')).toContainText('661')
      await action('edit')
      await jump(18000)
      await expect(p.locator('#metrics')).toContainText('Window hit')
      await action('cancel')
      await action('back')
      await p.click('#lang')
      await action('resume')
    }
    await p.mouse.click(640, 335)
    await jump(100)
    await capture('beams')
    await jump(1000)
    await expect(p.locator('#results tbody tr')).toHaveCount(3, { timeout: 2500 })
    await expect(p.locator('.stats b').nth(1)).toHaveText(at === 6000 ? '6.00s' : '11.05s')
    await capture('won')
    await action('inspect')
    await p.click('[data-zoom="0"]')
    await capture('zoom')
    await action('back')
    await action('next')
    await expect(p.locator('.meter')).toHaveCount(3)
    expect(errors).toEqual([])
  })
