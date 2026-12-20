import { stations, chargeTime, station, gates, type Block, type Relay } from './relay'
import type { Mission } from './simulation'
import type { Text } from './text'
import { seconds } from './chart'
import { icon } from './ui'

export const actorName = (id: number, t: Text) => (id ? 'E' + id : t.you)
export const blockText = (b: Block, t: Text) =>
  'E' +
  b.id +
  ' ' +
  t.routeBlock +
  ' · ' +
  t.tick +
  ' ' +
  b.tick +
  ' · ' +
  t.lateGate.replace('{n}', String(b.door + 1)).replace('{p}', gates[b.door].id)
export const relayNames = (t: Text) => [
  'A · ' + t.generator,
  'B · ' + t.relayPower,
  'EXIT · ' + t.exitName,
]
export function meters(r: Relay, t: Text) {
  return relayNames(t)
    .map((s, i) => {
      const n = r.frame.charge[i]
      return (
        '<div class="meter ' +
        (n === chargeTime ? 'on' : '') +
        '"><div>' +
        (i === 2 ? '' : icon(r.opened[i] === undefined ? 'locked' : 'open')) +
        s +
        (n === chargeTime ? ' ⚡' : '') +
        '</div><span>' +
        (r.frame.occupants[i].map((id) => actorName(id, t)).join(' ') || '—') +
        '</span><div class="health"><i style="width:' +
        (n / chargeTime) * 100 +
        '%"></i></div></div>'
      )
    })
    .join('')
}
export function relayHint(m: Mission, t: Text) {
  const r = m.relay!
  const block = Object.values(r.blocks).sort((a, b) => b.tick - a.tick)[0]
  if (block) return blockText(block, t)
  const { charge, occupants } = r.frame
  const here = station(m.actors[0])
  if (occupants[2].length && here !== 2) return t.yourExit
  if (r.won) return t.won
  if (here === 0 && occupants[0].length === 1) return t.holdA
  if (here === 1 && occupants[1].length === 1) return t.holdB
  if (charge[1] === chargeTime) return here === 2 ? t.timedHold : t.yourExit
  if (!occupants[0].length && r.opened[0] !== undefined) return t.lostPower
  if (
    charge[0] === chargeTime ||
    (m.round > 1 && m.recordings.some((r) => r.at(-1) && station(r.at(-1)!) === 0))
  )
    return t.goB
  return t.goA
}
export function nextRole(m: Mission, t: Text) {
  const i = station(m.actors[0])
  if (
    i < 0 ||
    i > 1 ||
    m.recording.length < chargeTime ||
    !m.recording.slice(-chargeTime).every((p) => station(p) === i)
  )
    return t.rewind
  const heldA = m.relay!.frame.charge[0] === chargeTime
  return (
    t.watch.replace('{n}', String(m.round)).replace('{p}', stations[i].id) +
    ' · ' +
    (i === 0 ? t.goB : heldA ? t.yourExit : t.goA)
  )
}
export function relayResults(m: Mission, t: Text) {
  const r = m.relay!
  const values = [
    [t.loop, '0' + m.round + ' / 06'],
    [t.bothPower, seconds(r.powered[1])],
    [t.exitTime, r.won ? seconds(m.elapsedTicks) : '—'],
  ]
  return (
    '<div class="stats">' +
    values.map(([label, v]) => '<div>' + label + '<b>' + v + '</b></div>').join('') +
    '</div><table id="results"><thead><tr>' +
    [t.pad, t.gate + ' · ' + t.gateOpen, t.power, t.heldBy]
      .map((x) => '<th>' + x + '</th>')
      .join('') +
    '</tr></thead><tbody>' +
    relayNames(t)
      .map(
        (s, i) =>
          '<tr><td>' +
          s +
          '</td><td>' +
          seconds(r.opened[i]) +
          '</td><td>' +
          (i === 2 ? r.frame.charge[i] + '/30' : seconds(r.powered[i])) +
          '</td><td>' +
          (r.frame.occupants[i]
            .filter((id) => i !== 2 || id === 0)
            .map((id) => actorName(id, t))
            .join(' · ') || '—') +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table>' +
    Object.values(r.blocks)
      .map((b) => '<div class="syncReport">' + blockText(b, t) + '</div>')
      .join('')
  )
}
