import { arms, chrono as c, onBattery, schedule, type Chronos } from './chronos'
import type { Text } from './text'
import type { Mission } from './simulation'
import { icon } from './ui'
import { seconds } from './chart'
import type { Track } from './timeline'
const name = (id: number | undefined, t: Text) => (id === undefined ? '—' : id ? 'E' + id : t.you)
const partNames = (t: Text) => [t.armL, t.core, t.armR]
export function bossMeters(b: Chronos, tick: number, t: Text) {
  const bar = (n: number, max: number) =>
    '<div class="health"><i style="width:' + (100 * n) / max + '%"></i></div>'
  const state =
    b.winTick !== undefined
      ? t.won
      : b.rebuilding
        ? t.repairing + ' ' + seconds(b.repairUntil - tick)
        : b.open
          ? t.exposedCore + ' ' + seconds(b.openUntil - tick)
          : t.locked
  return (
    '<div class="bossParts">' +
    b.hp
      .map((hp, i) => {
        if (i === 1)
          return (
            '<div class="' +
            (b.open ? 'on' : '') +
            '">' +
            icon(b.open ? 'open' : 'locked') +
            ' ' +
            t.stage +
            ' ' +
            b.stage +
            ' · ' +
            hp +
            ' / ' +
            c.core +
            '<div class="split">' +
            bar(Math.min(hp, c.floor), c.floor) +
            bar(Math.max(0, hp - c.floor), c.floor) +
            '</div>' +
            state +
            '</div>'
          )
        return (
          '<div class="' +
          (hp ? '' : 'on') +
          '">' +
          partNames(t)[i] +
          ' ' +
          hp +
          bar(hp, c.arm) +
          (b.rebuilding
            ? t.repairing
            : hp
              ? c.parts[i].id
              : '✓ ' + t.disabledArm + ' ' + (b.until[i] ? seconds(b.until[i] - tick) : '')) +
          '</div>'
        )
      })
      .join('') +
    '</div>'
  )
}
export function bossHint(m: Mission, t: Text) {
  const b = m.boss!
  if (b.winTick !== undefined) return m.practiceSlot ? t.virtualWin : t.won
  const warning = b.history[m.displayTick]?.warnings.find(
    (i) => i === 1 || onBattery(m.actors[0]) === i,
  )
  if (warning !== undefined)
    return '⚠ ' + (warning === 1 ? t.wave : c.parts[warning].id + ' · ' + t.pound)
  if (b.open) return t.exposedCore + ' · ' + t.thirdRole
  if (b.stage === 2) {
    for (const row of m.timeline.rows.slice(1)) {
      const last = row.actions.shots.at(-1)
      if (
        last !== undefined &&
        last <= b.phaseTick! + c.repair &&
        b.breaks.some((h) => h.actor === row.id)
      )
        return (
          'E' +
          row.id +
          ' · ' +
          t.lastVolley +
          ' ' +
          seconds(last) +
          ' · ' +
          t.secondVolley +
          ' · ' +
          t.reshoot
        )
    }
    return t.againBoss
  }
  if (b.breaks.length && m.round === 1) return t.oppositeArm + ' · ' + t.secondVolley
  return m.round === 1 ? t.bossTip : t.disable
}
export const intervals = (b: Chronos) =>
  b.exposures.map((s) => seconds(s.start) + '–' + seconds(s.end)).join('<br>') || '—'
export function forecastRow(b: Chronos, label: string) {
  const repeated = b.shots.filter(
    (s) => s.tick > (b.phaseTick ?? Infinity) + c.repair && s.damage && s.part !== 1,
  )
  return (
    '<tr><td>' +
    label +
    '</td><td>' +
    seconds(b.exposures[0]?.start) +
    '</td><td>' +
    intervals(b) +
    '</td><td>' +
    (b.stage === 1
      ? '—'
      : arms
          .map((i) => c.parts[i].id + (repeated.some((h) => h.part === i) ? ' ✓' : ' ×'))
          .join(' ')) +
    '</td><td>' +
    seconds(b.winTick) +
    '</td></tr>'
  )
}
export function bossResults(m: Mission, t: Text) {
  const b = m.boss!
  const summary = [
    [t.loop, m.round],
    [t.breach, seconds(b.exposures[0]?.start)],
    [t.coreDamage, c.core - b.hp[1]],
    [t.kill, name(b.finalActor, t)],
    [t.elapsed, seconds(m.elapsedTicks)],
  ]
  return (
    '<div class="stats">' +
    summary.map(([k, v]) => '<div>' + k + '<b>' + v + '</b></div>').join('') +
    '</div><table id="results"><thead><tr>' +
    [t.shooter, t.shots, t.armL, t.armR, t.coreDamage, t.brokenBy, t.hp]
      .map((k) => '<th>' + k + '</th>')
      .join('') +
    '</tr></thead><tbody>' +
    m.timeline.rows
      .map((r) => {
        const damage = (i: number) =>
          r.actual.reduce((n, h) => n + (h.part === i ? h.damage : 0), 0)
        const breaks = b.breaks
          .filter((h) => h.actor === r.id)
          .map((h) => c.parts[h.part].id + ' ' + seconds(h.tick))
          .join(' · ')
        return (
          '<tr><td>' +
          [
            name(r.id, t),
            r.actual.length,
            damage(0),
            damage(2),
            damage(1),
            breaks || '—',
            b.health[r.id],
          ].join('</td><td>') +
          '</td></tr>'
        )
      })
      .join('') +
    '</tbody></table>'
  )
}
export function bossDetails(b: Chronos, row: Track, tick: number, t: Text) {
  const h = b.history[tick],
    pose = row.poses[tick],
    shot = row.actual.find((s) => s.tick === tick)
  const active = tick <= (b.deaths[row.id] ?? b.ended[row.id] ?? Infinity)
  const line = (label: string, value: string) => '<div>' + label + ' <b>' + value + '</b></div>'
  const battery =
    pose && active
      ? (c.parts[onBattery(pose)]?.id ?? '—') + ' · ' + pose.x.toFixed(2) + ', ' + pose.z.toFixed(2)
      : !active
        ? b.deaths[row.id] !== undefined
          ? t.dead
          : t.ended
        : t.unrecorded
  const upcoming = schedule.find((s) => s.tick >= tick)
  const event = b.attacks.find((e) => e.tick === tick)
  const hit = b.impacts.find((e) => e.targetId === row.id && e.tick === tick)
  return (
    line(t.firingPad, battery) +
    line(
      t.shot,
      shot
        ? (c.parts[shot.part!]?.id ?? '—') + ' ' + t[shot.result] + ' ' + shot.damage
        : active && pose?.fired
          ? t.pending
          : '—',
    ) +
    line(
      t.hp,
      h ? b.healthAt(row.id, tick) + ' · ' + t.taken + ' ' + (hit?.damage ?? 0) : t.pending,
    ) +
    line(
      'CHRONOS',
      h
        ? h.hp.map((v, i) => c.parts[i].id + ' ' + v).join(' · ') +
            ' / ' +
            (h.rebuilding ? t.repairing : h.open ? t.exposedCore : t.locked)
        : t.pending,
    ) +
    line(t.warningArea, h ? h.warnings.map((i) => c.parts[i].id).join(' ') || '—' : t.pending) +
    line(
      t.attackTime,
      event
        ? c.parts[event.i].id + ' ' + (event.canceled ? t.cancelled : t.strikeAt)
        : upcoming && b.winTick === undefined
          ? c.parts[upcoming.i].id + ' ' + seconds(upcoming.tick) + ' · ' + t.pending
          : '—',
    )
  )
}
