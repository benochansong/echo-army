import { bossDetails } from './bossUI'
import { blockText } from './relayUI'
import { station, stations } from './relay'
import { windows, directions, direction, isOpen } from './sync'
import { covered } from './walls'
import type { Mission } from './simulation'
import { chart, mapView, seconds } from './chart'
import type { Text } from './text'
import { inspect, stats } from './timeline'
import { el, put } from './ui'

export const legend = (t: Text) =>
  `<div class="legend">━ ${t.move}　 [A/B] ${t.pad}　 │ ${t.shot}　 ● ${t.hit}　 ★ ${t.kill}</div>`
export function results(m: Mission, t: Text) {
  const drone = m.drone
  if (drone)
    return `<table id="results" class="survival"><thead><tr>${[t.shooter, t.armor, t.weak, t.damage, t.attention, t.laser, t.kill, t.taken, t.hp, t.last, ...(m.walls.length ? [t.coverTime, t.wall] : []), t.reason].map((x) => '<th>' + x + '</th>').join('')}</tr></thead><tbody>${m.timeline.rows
      .map((r) => {
        const a = stats(r)
        const death = drone.deaths[r.id],
          ended = drone.ended[r.id]
        const reason =
          death !== undefined
            ? t.dead
            : ended !== undefined
              ? t.ended
              : m.phase === 'won'
                ? t.won
                : m.endReason === 'TIMEOUT'
                  ? t.timeout
                  : t.stoppedLoop
        return (
          '<tr>' +
          [
            r.id ? 'E' + r.id : t.you,
            r.actual.filter((h) => h.result === 'armor').length,
            a.hits,
            a.damage,
            seconds(drone.attention[r.id] ?? 0),
            drone.impacts.filter((h) => h.targetId === r.id).length,
            seconds(a.kill),
            100 - drone.health[r.id],
            drone.health[r.id],
            seconds(death ?? ended ?? m.tick - 1),
            ...(m.walls.length
              ? [
                  seconds(drone.coverTicks[r.id]),
                  r.actual.filter((h) => h.result === 'wall').length,
                ]
              : []),
            reason,
          ]
            .map((v) => '<td>' + v + '</td>')
            .join('') +
          '</tr>'
        )
      })
      .join('')}</tbody></table>`
  return `<table id="results"><thead><tr>${[t.shooter, t.shots, t.hits, t.damage, t.first, t.kill].map((s) => '<th>' + s + '</th>').join('')}</tr></thead>
    <tbody>${m.timeline.rows
      .map((r) => {
        const s = stats(r)
        return `<tr><td>${r.id ? 'E' + r.id : t.you}</td><td>${s.fired}</td><td>${s.hits}</td><td>${s.damage}</td>
        <td>${seconds(s.first)}</td><td>${s.kill !== undefined ? '★ ' : ''}${seconds(s.kill)}</td></tr>`
      })
      .join('')}</tbody></table>`
}
export class Inspector {
  zoom = -1
  opened = false
  row = 0
  cursor = 0
  open(m: Mission) {
    this.zoom = -1
    this.opened = true
    this.cursor = Math.max(0, m.tick - 1)
  }
  render(m: Mission, t: Text) {
    const rows = m.timeline.rows
    put(
      el('menu'),
      `<article class="wide">
      <div class="bar"><h2>${t.inspect}</h2><button data-act="back">← ${t.back}</button></div>
      <div class="bar"><span>${t.browse}</span><span>┃ ${t.now}　┊ ${t.cursor}</span></div>
      <canvas id="scrub"></canvas>${m.boss ? `<div class="legend">L / R ${t.disabledArm}　● ${t.coreDamage}　▲ ${t.strikeAt}　× ${t.cancelled}　△ ${t.attackTime}</div>` : m.relay ? `<div class="legend">□ ${t.pad}　⚡ ${t.power}　◆ ${t.gate} ${t.gateOpen}　× ${t.routeBlock}　┄ ${t.recordedRoute}</div>` : m.strike ? `<div class="legend zoom">${t.zoom} ${[t.full, ...windows.map((w) => seconds(w.start))].map((name, i) => `<button data-act="zoom" data-zoom="${i - 1}" aria-pressed="${this.zoom === i - 1}">${name}</button>`).join(' ')}　◇ ${t.wall}　○ ${t.readyHit}　● ${t.syncHit}　★ ${t.contribution}</div>` : m.cross ? `<div class="legend">${m.walls.length ? `▨ ${t.safe}　◇ ${t.wall}　` : ''}■ ${t.armor}　● ${t.weak}　★ ${t.kill}　× ${t.laser}　† ${t.dead}　┃ ${t.ended}　▰ ${t.LOCK}　│ ${t.FIRE}</div>` : legend(t)}
      <div class="details">
        <canvas id="map"></canvas>
        <div class="readout"><div id="actors">${rows.map((r, i) => `<button data-row="${i}">${r.id ? 'E' + r.id : t.you}</button>`).join('')}</div>
          <div id="details"></div>
          ${m.paused && m.phase === 'running' ? '<div id="editSlot"></div>' : ''}
        </div>
      </div>
    </article>`,
    )
    const selected = rows[this.row]
    const death = m.vitality?.deaths[selected.id],
      ended = m.vitality?.ended[selected.id]
    const blocked = m.relay?.blocks[selected.id]
    const last = death ?? ended ?? (blocked ? blocked.tick - 1 : Infinity)
    chart(el('scrub'), t, rows, {
      now: m.boss || m.strike || m.relay ? m.displayTick : m.elapsedTicks,
      sync: !!m.strike,
      relay: m.relay,
      boss: m.boss,
      zoom: this.zoom,
      selected: this.row,
      cursor: this.cursor,
      drone: m.drone,
      exposed: m.boss || m.drone || m.strike || m.relay ? undefined : m.timeline.exposed,
      limit: m.paused ? undefined : m.tick,
    })
    mapView(
      el('map'),
      this.cursor,
      [
        {
          poses: selected.poses.slice(0, Math.min(last + 1, m.paused ? 900 : m.tick)),
          echo: !!selected.id,
        },
      ],
      m.drone,
      m.walls,
      blocked && this.cursor >= blocked.tick
        ? blocked.pose
        : selected.actual.find((h) => h.tick === this.cursor)?.wall,
      m.relay,
      m.boss,
    )
    el('actors')
      .querySelectorAll('button')
      .forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === this.row)))
    if (el('editSlot')) {
      const id = selected.id
      const reason = m.round === 1 ? t.none : !id ? t.select : t.warning
      put(
        el('editSlot'),
        `<span>${reason}</span><button data-act="edit" ${id ? '' : 'disabled'}>${id ? t.edit.replace('{n}', String(id)) : t.again}</button>`,
      )
    }
    const data = this.cursor > last ? null : inspect(selected, this.cursor)
    let text = `<strong>${seconds(this.cursor)} · ${t.tick} ${this.cursor}</strong>`
    if (m.boss) text += bossDetails(m.boss, selected, this.cursor, t)
    else if (m.relay) {
      const r = m.relay,
        frame = r.history[this.cursor]
      if (blocked && this.cursor >= blocked.tick) text += '<div>' + blockText(blocked, t) + '</div>'
      else if (data) {
        const p = data.pose
        text +=
          '<div>' +
          t.position +
          ' <b>' +
          p.x.toFixed(2) +
          ', ' +
          p.z.toFixed(2) +
          ' · ' +
          (stations[station(p)]?.id ?? '—') +
          '</b></div>'
      } else
        text += '<div>' + (r.ended[selected.id] <= this.cursor ? t.ended : t.unrecorded) + '</div>'
      if (frame) {
        text +=
          '<div>' +
          t.charge +
          ' <b>' +
          frame.charge.map((n, i) => stations[i].id + ' ' + n + '/30').join('　') +
          '</b></div><div>' +
          t.gate +
          ' <b>' +
          r.opened
            .map(
              (at, i) =>
                stations[i].id + ' ' + ((at ?? Infinity) <= this.cursor ? t.gateOpen : t.locked),
            )
            .join('　') +
          '</b></div>'
        if (r.outages.some((o) => o.tick === this.cursor)) text += '<div>' + t.unpowered + '</div>'
      } else
        text +=
          '<div>' + t.recordedRoute + ' · ' + t.gate + ' / ' + t.power + ' ' + t.pending + '</div>'
    } else if (data) {
      const { pose: p, pad, result } = data
      text += `<div>${t.position} (X, Z) <b>${p.x.toFixed(2)}, ${p.z.toFixed(2)}</b></div>
      <div>${t.direction} (X, Z) <b>${p.dx.toFixed(2)}, ${p.dz.toFixed(2)}</b></div>
      <div>${m.strike ? t.pad : m.walls.length ? t.coverTime : m.cross ? t.move : t.pad} <b>${m.strike ? (direction(p) ? t[direction(p)!] : '—') : m.walls.length ? (covered(m.walls, p) ? t.safe : t.visible) : m.cross ? '' : pad}${data.moving ? ' · ' + t.move : ''}</b></div>
      <div>${t.shot} <b>${result ? t[result] : '—'}</b></div>`
    } else text += '<p>' + t.unrecorded + '</p>'
    if (m.strike)
      text +=
        '<div>' +
        t.gates +
        ' <b>' +
        (directions
          .filter((d) => isOpen(d, this.cursor))
          .map((d) => t[d])
          .join(' · ') || '—') +
        '</b></div>'
    if (m.drone) {
      const health = m.drone.healthAt(selected.id, this.cursor)
      const reason =
        this.cursor >= last
          ? death !== undefined
            ? t.dead
            : t.ended
          : selected.poses.endReason === 'DEATH'
            ? t.signal.replace('{s}', ((selected.poses.length - 1) / 60).toFixed(2))
            : ''
      text += `<div class="vitals">${t.hp} <b>${reason}　${this.cursor > last ? '—' : (health ?? t.unknown)}</b></div>`
      const snap = m.drone.history[this.cursor]
      const hit = m.drone.impacts.some((e) => e.tick === this.cursor && e.targetId === selected.id)
      text += `<div>SENTINEL <b>${snap ? [t[snap.state], snap.target < 0 ? '—' : snap.target ? 'E' + snap.target : t.you, snap.hp, hit ? '× ' + t.laser : ''].join('　') : t.unknown}</b></div>`
    }
    put(el('details'), text)
  }
}
