import { chrono, schedule, type Chronos } from './chronos'
import { drawPower, drawOccupancy } from './relayChart'
import { type Relay, stations, gates, stationRadius, chargeTime } from './relay'
import { shutters, windows, directions, circles, isOpen, type Direction } from './sync'
import { covered, type Wall } from './walls'
import { extend } from './timeline'
const coverCache = new WeakMap<
  Recording,
  { count: number; walls: readonly Wall[]; spans: Span[] }
>()
function coverage(poses: Recording, walls: readonly Wall[]) {
  let entry = coverCache.get(poses)
  if (!entry || entry.walls !== walls) {
    entry = { count: 0, walls, spans: [] }
    coverCache.set(poses, entry)
  }
  while (entry.count < poses.length) {
    const i = entry.count++
    if (covered(walls, poses[i])) extend(entry.spans, i)
  }
  return entry.spans
}
import { forward, beamLength, type Sentinel } from './sentinel'
import { CORE, type Point, HZ, DURATION, PADS, type Recording } from './rules'
import { clampTick, type Track, type Span } from './timeline'
import type { Text } from './text'

export const seconds = (tick?: number) => (tick === undefined ? '—' : (tick / HZ).toFixed(2) + 's')
const aqua = '#49e9dc',
  yellow = '#ffda59',
  dim = '#a6bacf'
const inset = 92,
  margin = 19,
  scaleHeight = 22
export const laneHeight = 26
export function pick(canvas: HTMLCanvasElement, clientX: number, clientY: number) {
  const r = canvas.getBoundingClientRect()
  const ratio = (clientX - r.left - inset) / (r.width - inset - margin)
  return {
    tick: clampTick(Math.round(Number(canvas.dataset.start) + ratio * Number(canvas.dataset.span))),
    row: Math.floor((clientY - r.top - scaleHeight) / laneHeight),
  }
}
function surface(canvas: HTMLCanvasElement, h: number) {
  const w = canvas.clientWidth,
    dpr = devicePixelRatio
  const pixels = Math.round(w * dpr),
    lines = Math.round(h * dpr)
  if (canvas.width !== pixels || canvas.height !== lines) {
    canvas.width = pixels
    canvas.height = lines
    canvas.style.height = h + 'px'
  }
  const c = canvas.getContext('2d')!
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, w, h)
  c.textBaseline = 'middle'
  c.font = '600 11px Inter, sans-serif'
  return { c, w }
}
type Options = {
  boss?: Chronos
  bossPreviews?: (Chronos | undefined)[]
  relay?: Relay
  previews?: (Relay | undefined)[]
  sync?: boolean
  zoom?: number
  drone?: Sentinel
  walls?: readonly Wall[]
  cross?: boolean
  now?: number
  selected?: number
  cursor?: number
  folded?: boolean
  exposed?: Span[]
  names?: string[]
  limit?: number
  practice?: number
}
export function chart(canvas: HTMLCanvasElement, t: Text, rows: Track[], opts: Options) {
  const { now, cursor, folded, exposed, limit = DURATION } = opts
  const lane = cursor === undefined ? 17 : laneHeight
  const h =
    scaleHeight +
    (folded
      ? 0
      : rows.length * lane +
        (opts.boss ? 48 : opts.sync || opts.relay ? 36 : opts.drone ? 21 : exposed ? 17 : 3))
  const { c, w } = surface(canvas, h)
  const zoom = opts.sync ? windows[opts.zoom ?? -1] : undefined
  const start = zoom ? zoom.start - 15 : 0,
    span = zoom ? 60 : DURATION
  canvas.dataset.start = String(start)
  canvas.dataset.span = String(span)
  const width = w - inset - margin,
    pos = (tick: number) => inset + (width * (tick - start)) / span
  c.fillStyle = dim
  c.fillText((zoom ? t.tick : t.elapsed).toUpperCase(), 7, 11)
  c.save()
  c.beginPath()
  c.rect(inset - 12, 0, w - inset + 12, h)
  c.clip()
  if (zoom) {
    for (let j = 0; j <= span; j++) {
      const x = pos(j + start)
      c.fillStyle = j % 5 ? '#1f3447' : '#546376'
      c.fillRect(x, 17, 1, h - 17)
      if (j % 5 === 0) {
        c.fillStyle = dim
        c.fillText(String(start + j), x - 2, 10)
      }
    }
  } else
    for (let sec = 0; sec <= 15; sec++) {
      const x = pos(sec * HZ)
      c.fillStyle = sec % 3 === 0 ? '#324a60' : '#172b3c'
      c.fillRect(x, 17, 1, h - 17)
      if (sec % 3 === 0) {
        c.textAlign = 'center'
        c.fillStyle = dim
        c.fillText(sec + 's', x, 10)
      }
    }
  c.restore()
  c.textAlign = 'left'
  if (!folded) {
    rows.forEach(({ id, actions, actual, poses }, i) => {
      const actor = id || opts.practice || 0
      const boss = opts.bossPreviews?.[i] ?? opts.boss
      const vitality = boss ?? opts.drone
      const death = vitality?.deaths[actor]
      const stop = death === undefined ? DURATION : death + 1
      const relay = opts.previews?.[i] ?? opts.relay
      const end = Math.min(limit, stop, relay?.blocks[actor]?.tick ?? Infinity)
      const y = scaleHeight + i * lane,
        center = y + lane / 2
      const color = opts.names ? (i ? yellow : aqua) : id ? aqua : yellow
      c.fillStyle = i === opts.selected ? '#294459' : i % 2 ? '#0c20316e' : '#1c344a77'
      c.fillRect(0, y, w, lane - 1)
      c.fillStyle = color
      c.fillText(
        opts.names?.[i] ??
          (id ? 'E' + id : '▼ ' + (opts.practice ? 'E' + opts.practice : t.you.toUpperCase())),
        8,
        center,
      )
      if (vitality && !opts.names) {
        const hp = vitality.health[actor]
        const flash = vitality.impacts.some(
          (h) => h.targetId === actor && vitality.history.length - h.tick <= 10,
        )
        if (flash) {
          c.fillStyle = '#ff624756'
          c.fillRect(0, y, w, lane - 1)
        }
        c.fillStyle = hp <= 25 ? '#ff9279' : dim
        c.fillText(
          vitality.ended[actor] !== undefined ? '∅' : hp === 0 ? '†' : (hp === 25 ? '! ' : '') + hp,
          52,
          center,
        )
      }
      c.save()
      c.beginPath()
      c.rect(inset, y, width + 1, lane)
      c.clip()
      const walls = relay || opts.sync ? undefined : (opts.walls ?? opts.drone?.walls)
      if (walls?.length) {
        for (const span of coverage(poses, walls)) {
          if (span.start >= end) break
          const x = pos(span.start),
            right = pos(Math.min(span.end, end))
          c.save()
          c.beginPath()
          c.rect(x, y + 1, right - x, lane - 3)
          c.clip()
          c.fillStyle = '#10535d'
          c.fillRect(x, y, right - x, lane)
          c.beginPath()
          c.lineWidth = 1
          c.strokeStyle = '#23c6bc'
          for (let j = x - lane; j < right; j += 7) {
            c.moveTo(j, y)
            c.lineTo(j + lane, y + lane)
          }
          c.stroke()
          c.restore()
        }
      }
      const sourceEnd = poses.endReason === 'DEATH' ? poses.length : DURATION
      const cut = Math.min(stop, sourceEnd)
      if (cut < DURATION) {
        c.save()
        c.beginPath()
        c.rect(pos(cut), y, pos(DURATION) - pos(cut), lane - 1)
        c.clip()
        c.strokeStyle = '#43617a88'
        c.lineWidth = 1
        c.beginPath()
        for (let x = pos(cut); x < w + lane; x += 8) {
          c.moveTo(x, y)
          c.lineTo(x - lane, y + lane)
        }
        c.stroke()
        c.restore()
      }
      const bars = (spans: Span[], top: number, size: number, fill: string, label?: string) => {
        for (const span of spans) {
          if (span.start >= end) break
          const x = pos(span.start),
            length = Math.max(1, pos(Math.min(span.end, end)) - x)
          c.fillStyle = fill
          c.fillRect(x, top, length, size)
          if (label && length >= 9) {
            c.fillStyle = '#03101d'
            c.fillText(label, x + Math.min(4, (length - 8) / 2), top + size / 2)
          }
        }
      }
      if (relay) drawOccupancy(c, pos, relay, actor, poses, center, end, color)
      else if (!boss && !opts.sync && !opts.drone && !opts.cross)
        actions.pads.forEach((spans, j) => bars(spans, center - 6, 12, color, j ? 'B' : 'A'))
      bars(actions.moving, y + lane - 3, 2, '#d5efff')
      for (const tick of actions.shots) {
        if (tick >= end) break
        c.fillStyle = '#061b27'
        c.fillRect(pos(tick) - 1, y + 1, 3, lane - 6)
        c.fillStyle = '#fff'
        c.fillRect(pos(tick), y + 1, 1.5, lane - 6)
      }
      for (const hit of vitality?.impacts ?? [])
        if (hit.targetId === (id || opts.practice || 0)) {
          c.fillStyle = '#ff385e'
          c.fillText('×', pos(hit.tick) - 3, center)
        }
      for (const shot of boss && opts.names
        ? boss.shots.filter((s) => s.actor === actor)
        : actual) {
        if (boss && shot.damage && shot.part !== 1) {
          c.fillStyle = yellow
          c.fillText(chrono.parts[shot.part!].id, pos(shot.tick) - 3, center)
          continue
        }
        if (opts.sync) {
          const mark = {
            outside: '×',
            readyHit: '○',
            syncHit: '●',
            contribution: '★',
            miss: '·',
            wall: '◇',
          } as Record<string, string>
          c.fillStyle =
            shot.result === 'contribution' ? yellow : shot.result === 'syncHit' ? aqua : '#eff7ff'
          c.strokeStyle = '#081424'
          c.lineWidth = 2
          c.strokeText(mark[shot.result], pos(shot.tick) - 4, center)
          c.fillText(mark[shot.result], pos(shot.tick) - 4, center)
          continue
        }
        if (shot.result === 'wall') {
          c.fillStyle = '#fff'
          c.fillText('◇', pos(shot.tick) - 4, center)
        }
        if (shot.result === 'armor') {
          c.fillStyle = '#55baff'
          c.fillRect(pos(shot.tick) - 3, center - 3, 6, 6)
        }
        if (shot.result === 'weak' && !shot.damage) {
          c.fillStyle = '#ff9752'
          c.fillText('●', pos(shot.tick) - 3, center)
        }
        if (!shot.damage) continue
        const x = pos(shot.tick)
        if (shot.result === 'kill') {
          c.font = 'bold 17px sans-serif'
          c.lineWidth = 3
          c.strokeStyle = '#041421'
          c.strokeText('★', x - 8, center)
          c.fillStyle = yellow
          c.fillText('★', x - 8, center)
          c.font = '600 11px Inter, sans-serif'
        } else {
          c.fillStyle = '#ff7751'
          c.beginPath()
          c.arc(x, center, 3.6, 0, Math.PI * 2)
          c.fill()
        }
      }
      if (poses.endReason === 'DEATH') {
        c.fillStyle = aqua
        c.fillRect(pos(poses.length) - 1, y, 2, lane)
      }
      if (death !== undefined) {
        c.fillStyle = '#ff655e'
        c.fillRect(pos(death) - 1, y, 2, lane)
        c.fillText('†', pos(death) + 3, center)
      }
      c.restore()
    })
    if (opts.boss) {
      const b = opts.boss
      ;[b.disabled[0], b.exposures, b.disabled[2], b.repairs].forEach((spans, i) => {
        const y = h - 42 + 12 * i
        c.fillStyle = [aqua, '#ff8554', aqua, yellow][i]
        c.fillText(['L', 'C', 'R', t.repairing][i], 8, y)
        for (const s of spans) c.fillRect(pos(s.start), y - 3, pos(s.end) - pos(s.start), 6)
      })
      for (const e of schedule) {
        const a = b.attacks.find((a) => a.tick === e.tick)
        if (!a && b.winTick !== undefined) continue
        const x = pos(e.tick),
          y = h - 42 + 12 * e.i
        c.fillStyle = a?.canceled ? '#fff' : a ? '#ff5062' : dim
        c.strokeStyle = '#09131d'
        c.lineWidth = 2
        const mark = a?.canceled ? '×' : a ? '▲' : '△'
        c.strokeText(mark, x - 4, y)
        c.fillText(mark, x - 4, y)
      }
    }
    if (opts.relay) drawPower(c, pos, opts.relay, h)
    if (opts.sync) {
      directions.forEach((d, i) => {
        c.fillStyle = dim
        c.fillText(t[d], 8, h - 30 + i * 11)
      })
      c.save()
      c.beginPath()
      c.rect(inset, 0, width, h)
      c.clip()
      for (const win of windows) {
        c.fillStyle = '#ffd35b26'
        c.fillRect(pos(win.start), scaleHeight, pos(win.end) - pos(win.start), h - scaleHeight)
        win.gates.forEach((g, i) => {
          c.fillStyle = ['#4cceee', '#62edbe', '#efab61'][i]
          c.fillRect(pos(g.start), h - 33 + i * 11, pos(g.end) - pos(g.start), 6)
          c.fillStyle = '#ffef9e'
          c.fillRect(pos(win.start), h - 33 + i * 11, pos(win.end) - pos(win.start), 6)
        })
      }
      c.restore()
    }
    if (opts.drone) {
      c.fillStyle = '#ff8377'
      c.fillText(t.drone, 8, h - 10)
      for (const s of opts.drone.spans) {
        const x = pos(s.start),
          size = pos(s.end) - x
        c.fillStyle =
          s.state === 'LOCK'
            ? '#a43341'
            : s.state === 'FIRE'
              ? '#fff'
              : s.state === 'DESTROYED'
                ? yellow
                : '#364a65'
        c.fillRect(x, h - 19, Math.max(3, size - 1), 17)
        c.fillStyle = 'white'
        if (size > 19)
          c.fillText(s.target < 0 ? '—' : s.target ? 'E' + s.target : t.you, x + 2, h - 10)
        if (s.state === 'DESTROYED') c.fillText('★', x - 5, h - 10)
      }
    }
    if (exposed) {
      c.fillStyle = dim
      c.fillText(t.open, 8, h - 8)
      c.fillStyle = '#2c3d50'
      c.fillRect(inset, h - 11, width, 6)
      c.fillStyle = '#ff7957'
      for (const s of exposed)
        c.fillRect(pos(s.start), h - 11, Math.max(1, pos(s.end) - pos(s.start)), 6)
    }
  }
  c.save()
  c.beginPath()
  c.rect(inset - 4, 0, width + 8, h)
  c.clip()
  if (now !== undefined) {
    c.fillStyle = '#06102155'
    c.fillRect(pos(now), scaleHeight, pos(DURATION) - pos(now), h - scaleHeight)
    c.fillStyle = 'white'
    c.fillRect(pos(now) - 0.9, 15, 1.8, h - 15)
    c.beginPath()
    c.moveTo(pos(now) - 4, 14)
    c.lineTo(pos(now) + 4, 14)
    c.lineTo(pos(now), 20)
    c.fill()
  }
  if (cursor !== undefined) {
    c.strokeStyle = yellow
    c.lineWidth = 2
    c.setLineDash([3, 3])
    c.beginPath()
    c.moveTo(pos(cursor), 14)
    c.lineTo(pos(cursor), h)
    c.stroke()
    c.setLineDash([])
  }
  c.restore()
}

export function mapView(
  canvas: HTMLCanvasElement,
  tick: number,
  paths: { poses: Recording; dashed?: boolean; echo?: boolean }[],
  drone?: Sentinel | true,
  walls: readonly Wall[] = drone && drone !== true ? drone.walls : [],
  block?: Point,
  relay?: Relay,
  boss?: Chronos,
) {
  const { c, w } = surface(canvas, canvas.clientWidth)
  const u = w / 24,
    pos = (v: number) => (v + 12) * u
  c.fillStyle = '#081424'
  c.fillRect(0, 0, w, w)
  for (let i = 0; i < 24; i += 3) {
    c.fillStyle = '#1a3146'
    c.fillRect(i * u, 0, 1, w)
    c.fillRect(0, i * u, w, 1)
  }
  c.textAlign = 'center'
  const frame = relay?.history[tick]
  for (const b of walls) {
    const gate = gates.findIndex((g) => g === b)
    if (relay && gate >= 0) {
      if ((relay.opened[gate] ?? Infinity) <= tick) continue
      if (!frame) {
        c.fillStyle = yellow
        c.fillText('?', w / 2, pos(b.z0))
        continue
      }
    }
    c.fillStyle = walls === shutters && isOpen(b.id as Direction, tick) ? '#118a87' : '#6f7e91'
    c.fillRect(pos(b.x0), pos(b.z0), (b.x1 - b.x0) * u, (b.z1 - b.z0) * u)
    c.fillStyle = 'white'
    if (!relay) c.fillText(b.id, pos((b.x0 + b.x1) / 2), pos((b.z0 + b.z1) / 2))
  }
  if (boss) {
    const frame = boss.history[tick]
    chrono.parts.forEach((a, i) => {
      const warn =
        frame?.warnings.includes(i) ||
        boss.attacks.some((e) => e.i === i && e.tick === tick && !e.canceled)
      if (warn) {
        c.fillStyle = '#ff4c5a88'
        if (i === 1) c.fillRect(pos(-chrono.wave), pos(0), 2 * chrono.wave * u, 12 * u)
        else {
          c.beginPath()
          c.arc(pos(a.x), pos(a.pad.z), chrono.slam * u, 0, Math.PI * 2)
          c.fill()
        }
      }
      for (const p of [a.pad, a]) {
        c.fillStyle = p === a ? (frame?.hp[i] === 0 ? '#344159' : '#e6444d') : '#27536d'
        c.beginPath()
        c.arc(pos(p.x), pos(p.z), (p === a ? a.r : chrono.pad) * u, 0, Math.PI * 2)
        c.fill()
        c.fillStyle = 'white'
        c.fillText(a.id, pos(p.x), pos(p.z))
      }
    })
  } else if (relay) {
    stations.forEach((p, i) => {
      const n = frame?.charge[i] ?? 0
      c.fillStyle = n === chargeTime ? aqua : '#334966'
      c.beginPath()
      c.arc(pos(p.x), pos(p.z), u * stationRadius, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = 'white'
      c.fillText(p.id, pos(p.x), pos(p.z) - u * 1.6)
      if (n) {
        c.beginPath()
        c.strokeStyle = yellow
        c.arc(pos(p.x), pos(p.z), u * 1.15, 0, (2 * Math.PI * n) / chargeTime)
        c.stroke()
      }
    })
  } else if (walls === shutters) {
    ;[...Object.values(circles), { x: 0, z: 0 }].forEach((p, i) => {
      c.fillStyle = i === 3 ? '#e42b54' : '#325574'
      c.beginPath()
      c.arc(pos(p.x), pos(p.z), u * (i === 3 ? 1.4 : 1.25), 0, Math.PI * 2)
      c.fill()
      c.fillStyle = 'white'
      c.fillText(directions[i] ?? '◆', pos(p.x), pos(p.z))
    })
  } else if (drone) {
    c.fillStyle = '#6b3845'
    c.beginPath()
    c.arc(w / 2, w / 2, 1.5 * u, 0, Math.PI * 2)
    c.fill()
    const snap = drone !== true && drone.history[tick]
    if (snap) {
      const f = forward(snap.angle)
      const length = ['LOCK', 'FIRE'].includes(snap.state) ? beamLength(walls, f) : 2
      c.strokeStyle = '#ff455d'
      c.lineWidth = 3
      c.beginPath()
      c.moveTo(w / 2, w / 2)
      c.lineTo(pos(f.x * length), pos(f.z * length))
      c.stroke()
      c.fillStyle = '#ff941f'
      c.beginPath()
      c.arc(pos(-f.x), pos(-f.z), 4, 0, Math.PI * 2)
      c.fill()
    }
  } else
    [...PADS, CORE].forEach(({ x, z }, i) => {
      c.fillStyle = i === 2 ? '#cc2343' : '#355370'
      c.beginPath()
      c.arc(pos(x), pos(z), u * (i === 2 ? 1.4 : 1.5), 0, Math.PI * 2)
      c.fill()
      c.fillStyle = 'white'
      c.fillText(['A', 'B', '◆'][i], pos(x), pos(z))
    })
  for (const { poses, dashed, echo } of paths) {
    c.strokeStyle = c.fillStyle = echo ? aqua : yellow
    c.lineWidth = 2
    c.setLineDash(dashed ? [4, 4] : [])
    c.beginPath()
    c.moveTo(pos(0), pos(8))
    for (const [i, p] of poses.entries()) {
      if (relay && i === relay.history.length) {
        c.stroke()
        c.setLineDash([3, 5])
        c.beginPath()
        const prev = poses[i - 1] ?? { x: 0, z: 8 }
        c.moveTo(pos(prev.x), pos(prev.z))
      }
      c.lineTo(pos(p.x), pos(p.z))
    }
    c.stroke()
    c.setLineDash([])
    const p = poses[tick]
    if (!p) continue
    c.save()
    c.translate(pos(p.x), pos(p.z))
    c.rotate(Math.atan2(p.dz, p.dx))
    c.beginPath()
    c.arc(0, 0, dashed ? 6 : 4, 0, Math.PI * 2)
    if (dashed) c.stroke()
    else c.fill()
    const arrow = dashed ? 25 : 19
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(arrow, 0)
    c.lineTo(arrow - 6, -4)
    c.moveTo(arrow, 0)
    c.lineTo(arrow - 6, 4)
    c.stroke()
    c.restore()
  }
  if (block) {
    c.fillStyle = 'white'
    c.beginPath()
    c.arc(pos(block.x), pos(block.z), 4, 0, Math.PI * 2)
    c.fill()
  }
}
