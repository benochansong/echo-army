import { type Relay, stations, station } from './relay'
import { extend, type Span } from './timeline'
import type { Recording } from './rules'
type Axis = (tick: number) => number
const cache = new WeakMap<Recording, Span[][]>()
function planned(poses: Recording) {
  let spans = cache.get(poses)
  if (spans) return spans
  spans = [[], [], []]
  for (const [tick, p] of poses.entries()) {
    const at = station(p)
    if (at >= 0) extend(spans[at], tick)
  }
  cache.set(poses, spans)
  return spans
}
export function drawOccupancy(
  c: CanvasRenderingContext2D,
  pos: Axis,
  r: Relay,
  id: number,
  poses: Recording,
  y: number,
  end: number,
  color: string,
) {
  const stop = r.blocks[id]?.tick
  c.save()
  c.lineWidth = 1
  function band(span: Span, i: number, future: boolean) {
    const start = Math.max(span.start, future ? r.history.length : 0),
      finish = Math.min(end, span.end)
    if (start >= finish) return
    const x = pos(start),
      len = pos(finish) - x
    c.strokeStyle = c.fillStyle = color
    c.setLineDash(future ? [4, 4] : [])
    c.strokeRect(x, y - 5, len, 10)
    if (!future)
      for (const s of r.supply[i]) {
        const a = Math.max(start, s.start),
          b = Math.min(finish, s.end)
        if (b <= a) continue
        c.fillRect(pos(a), y - 5, pos(b) - pos(a), 10)
      }
    if (len > 28) {
      c.lineWidth = 3
      c.strokeStyle = '#051426'
      c.strokeText(stations[i].id, x + 4, y)
      c.fillStyle = '#fff'
      c.fillText(stations[i].id, x + 4, y)
      c.lineWidth = 1
    }
  }
  r.occupied[id]?.forEach((spans, i) => spans.forEach((s) => band(s, i, false)))
  if (poses.length > r.history.length && stop === undefined && Object.isFrozen(poses))
    planned(poses).forEach((spans, i) => spans.forEach((s) => band(s, i, true)))
  if (stop !== undefined) {
    c.fillStyle = '#ff866a'
    c.fillText('× ' + (r.blocks[id].door + 1) + '  ·  ' + stop, pos(stop) - 4, y)
  } else if (r.ended[id] !== undefined) {
    c.fillStyle = '#bbb'
    c.fillText('∅', pos(r.ended[id]), y)
  }
  c.restore()
}
export function drawPower(c: CanvasRenderingContext2D, pos: Axis, r: Relay, h: number) {
  r.supply.forEach((spans, i) => {
    const y = h - 30 + i * 11
    c.fillStyle = i === 2 ? '#ffd365' : '#69f7df'
    c.fillText(stations[i].id + (i < 2 ? '  ⚡' : ' +'), 8, y)
    for (const s of spans) c.fillRect(pos(s.start), y - 3, pos(s.end) - pos(s.start), 6)
    const tick = r.opened[i]
    if (tick !== undefined) {
      c.fillStyle = '#fff'
      c.fillRect(pos(tick), y - 5, 2, 10)
      c.fillText('◆', pos(tick) - 12, y)
    }
  })
  for (const { tick, index } of r.outages) {
    c.fillStyle = '#ff806f'
    c.fillText('×', pos(tick), h - 30 + index * 11)
  }
}
