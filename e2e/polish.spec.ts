import { test, expect } from '@playwright/test'
test('ten Legion 50 sorties and replays release resources', async ({ page: p }) => {
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.clock.install({ time: new Date('2025-02-01T00:00:00Z') })
  await p.clock.pauseAt(new Date('2025-02-01T00:01:00Z'))
  await p.addInitScript(() => {
    let subscriptions = 0
    const raf = window.requestAnimationFrame.bind(window),
      interval = window.setInterval.bind(window)
    let pending = 0,
      timers = 0
    window.requestAnimationFrame = (cb) => {
      pending++
      return raf((now) => {
        pending--
        cb(now)
      })
    }
    Object.assign(window, {
      setInterval(handler: TimerHandler, ms?: number, ...args: unknown[]) {
        timers++
        return interval(handler, ms, ...args)
      },
    })
    for (const target of [document, window] as EventTarget[]) {
      const add = target.addEventListener.bind(target)
      target.addEventListener = (...args: Parameters<EventTarget['addEventListener']>) => {
        subscriptions++
        add(...args)
      }
    }
    Object.assign(window, { subscriptions: () => [subscriptions, pending, timers] })
  })
  const jump = (n: number) => p.clock.fastForward(n)
  await p.goto('/')
  await p.click('#options')
  await p.check('#autoPerformance')
  await p.selectOption('#quality', '2')
  await p.click('#prefs .primary')
  await expect(p.locator('#commitState')).toContainText('Saved')
  await p.reload()
  await p.click('#options')
  await expect(p.locator('#autoPerformance')).toBeChecked()
  await expect(p.locator('#quality')).toHaveValue('2')
  await p.uncheck('#autoPerformance')
  await p.click('#prefs .primary')
  await p.click('#lgLegion')
  await p.click('#lg50')
  await p.click('#lgTrain')
  await p.mouse.move(640, 230)
  await jump(5000)
  for (const rest of [3400, 6400]) {
    await p.mouse.down()
    await jump(1600)
    await p.mouse.up()
    await jump(rest)
  }
  await p.click('#lgApply')
  const samples = []
  for (let i = 0; i < 10; i++) {
    await p.click('#lgLaunch')
    await p.mouse.move(640, 185)
    await jump(10000)
    await p.mouse.down()
    await jump(800)
    await p.keyboard.down('d')
    await jump(400)
    await p.keyboard.up('d')
    await jump(800)
    await p.mouse.up()
    await expect(p.locator('.lgResult')).toContainText('708 / 11.80s')
    await p.click('#lgWatch')
    await p.selectOption('#events', '504')
    await jump(20)
    await p.keyboard.press('Escape')
    await p.click('#lgEdit')
    await jump(40)
    samples.push(
      await p.evaluate(() => {
        const w = window as unknown as {
          echoDiagnostics: () => Record<string, number>
          subscriptions: () => number
        }
        const { geometry, textures, voices, particles } = w.echoDiagnostics()
        return { geometry, textures, voices, particles, subscriptions: w.subscriptions() }
      }),
    )
  }
  console.log(samples[0], samples[9])
  expect(samples[9].voices).toBe(0)
  expect(samples.slice(1)).toEqual(Array(9).fill(samples[0]))
  expect(errors).toEqual([])
})
