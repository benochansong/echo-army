import { test, expect, type Page } from '@playwright/test'
async function setup(p: Page) {
  await p.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
  await p.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
  await p.goto('/')
}
const stats = (p: Page) =>
  p.evaluate(() =>
    (
      window as unknown as {
        echoDiagnostics: () => {
          particles: number
          cap: number
          tracers: number
          geometry: number
          textures: number
          zoom: number
          elapsed: number
          volume: number
          tick: number
          shots: number[]
          voices: number
        }
      }
    ).echoDiagnostics(),
  )
for (const stop of [0, 950, 2140, -1])
  test('Chronos ending ' + stop, async ({ page: p, context }) => {
    const errors: string[] = []
    p.on('pageerror', (e) => errors.push(e.message))
    await setup(p)
    const jump = (ms: number) => p.clock.fastForward(ms)
    await p.click('#chronos')
    await p.click('#options')
    if (stop === -1) await p.check('#reduced')
    else await p.uncheck('#reduced')
    await p.locator('#volume').press('End')
    await p.click('#prefs button')
    await p.click('#start')
    for (const side of [-1, 1, 0]) {
      if (side) {
        const k = side === 1 ? 'd' : 'a'
        await p.keyboard.down(k)
        await jump(1200)
        await p.keyboard.up(k)
        await jump(800)
      } else await jump(2800)
      const h = (await p.locator('#strip').boundingBox())!.y
      const u = (h - 77) / 20.3
      await p.mouse.move(
        640 + side * 6 * u,
        (h + 73) / 2 + u * 0.87 - ((side ? 5.1 : 7.65) * u) / Math.SQRT2,
      )
      await p.mouse.down()
      await jump(side ? 800 : 1200)
      await p.mouse.up()
      await jump(side ? 3200 : 2800)
      await p.mouse.down()
      await jump(side ? 800 : 1200)
      if (side) {
        await p.mouse.up()
        await jump(8800)
      }
    }
    await expect(p.locator('#skip')).toBeVisible()
    await p.mouse.up()
    if (stop < 0) {
      await jump(395)
      expect((await stats(p)).zoom).toBe(1)
    } else {
      if (stop > 0) await jump(stop)
      if (stop === 950) {
        const before = await stats(p)
        expect(before.zoom).toBeGreaterThan(1)
        const client = await context.newCDPSession(p)
        await client.send('Emulation.setFocusEmulationEnabled', { enabled: false })
        const other = await context.newPage()
        await other.bringToFront()
        await expect(p.locator('#continueFx')).toBeVisible()
        await jump(4500)
        await p.bringToFront()
        await other.close()
        expect((await stats(p)).elapsed).toBe(before.elapsed)
        await p.click('#continueFx')
        await p.click('#skip')
      } else await p.keyboard.press('Enter')
    }
    await expect(p.locator('.stats')).toContainText('7.80s')
    await expect(p.locator('#results')).toHaveCount(1)
    expect((await stats(p)).tick).toBe(469)
    await p.click('[data-act=restart]')
    const reset = await stats(p)
    expect(reset.zoom).toBe(1)
    expect(reset.tick).toBe(0)
    expect(reset.volume).toBe(1)
    expect(reset.tracers).toBe(0)
    expect(errors).toEqual([])
  })
test('six simultaneous shooters on all quality levels and ten restarts', async ({ page: p }) => {
  await setup(p)
  const jump = (ms: number) => p.clock.fastForward(ms)
  await p.click('#start')
  for (let i = 0; i < 5; i++) {
    await p.mouse.move(640, 200)
    await p.mouse.down()
    await jump(15600)
    await p.mouse.up()
  }
  for (let q = 0; q < 3; q++) {
    await p.keyboard.press('Escape')
    await p.click('[data-act=effects]')
    await p.selectOption('#quality', String(q))
    await p.click('#prefs button')
    await p.click('[data-act=resume]')
    await p.mouse.move(640, 200)
    await p.mouse.down()
    await jump(q ? 200 : 20)
    await p.mouse.up()
    const s = await stats(p)
    expect(s.tracers).toBe(6)
    expect(s.cap).toBe([96, 240, 480][q])
    expect(s.particles).toBeLessThanOrEqual(s.cap)
    expect(s.voices).toBeLessThanOrEqual(32)
    expect(new Set(s.shots).size).toBe(1)
  }
  p.on('dialog', (d) => d.accept())
  const first = await stats(p)
  for (let i = 0; i < 10; i++) {
    await p.keyboard.press('Escape')
    await p.click('[data-act=restart]')
    const s = await stats(p)
    expect(s.geometry).toBe(first.geometry)
    expect(s.textures).toBe(first.textures)
    expect(s.tracers + s.particles).toBe(0)
  }
})
