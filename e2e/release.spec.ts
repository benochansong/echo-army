import { test, expect } from '@playwright/test'

test('every campaign mission pauses on tab switch and returns home after two restarts', async ({
  page, context,
}) => {
  await page.clock.install({ time: new Date('2025-02-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2025-02-01T00:01:00Z'))
  const client = await context.newCDPSession(page)
  page.on('dialog', d => d.accept())
  await page.goto('/')
  for (const id of ['twin', 'cross', 'dead', 'sync', 'relay', 'chronos']) {
    await page.click('#' + id)
    await page.click('#start')
    await expect(page.locator('#pause')).toBeVisible()
    await page.keyboard.down('w')
    await page.clock.fastForward(500)
    await client.send('Emulation.setFocusEmulationEnabled', { enabled: false })
    const away = await context.newPage()
    await away.bringToFront()
    await expect(page.locator('[data-act=resume]')).toBeVisible()
    const time = await page.locator('#time strong').textContent()
    await page.clock.fastForward(10000)
    await page.bringToFront()
    await page.keyboard.up('w')
    await away.close()
    await client.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await expect(page.locator('#time strong')).toHaveText(time!)
    for (let i = 0; i < 2; i++) {
      await page.click('[data-act=restart]')
      await expect(page.locator('#menu')).toBeHidden()
      await expect(page.locator('#time strong')).toHaveText('15.00')
      await page.keyboard.press('Escape')
      await expect(page.locator('[data-act=restart]')).toBeVisible()
    }
    await page.click('[data-act=change]')
    await expect(page.locator('#home')).toBeVisible()
  }
})
