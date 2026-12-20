import type { Mission } from './simulation'
import { windows } from './sync'
import type { Text } from './text'
import { seconds } from './chart'

export function summarySync(m: Mission, t: Text) {
  const strike = m.strike!
  const win = strike.winner
  const header =
    '<div class="stats"><div>' +
    t.loop +
    '<b>0' +
    m.round +
    ' / 06</b></div><div>' +
    t.elapsed +
    '<b>' +
    seconds(m.elapsedTicks) +
    '</b></div>' +
    (win
      ? '<div>' +
        t.chance +
        '<b>0' +
        win.chance +
        '</b></div><div>' +
        t.spread +
        '<b>' +
        win.spread +
        ' ' +
        t.tick +
        '</b></div>'
      : '') +
    '</div>'
  if (win)
    return (
      header +
      '<table id="results" class="strikeTable"><thead><tr>' +
      [t.shooter, t.pad, t.tick, t.contribution].map((x) => '<th>' + x + '</th>').join('') +
      '</tr></thead><tbody>' +
      win.hits
        .map(
          (h) =>
            '<tr class="' +
            (h.actor ? 'echoRow' : 'playerRow') +
            '"><td>' +
            (h.actor ? 'E' + h.actor : t.you) +
            '</td><td>' +
            t[h.dir] +
            '</td><td>' +
            h.tick +
            '</td><td>★ ' +
            seconds(h.tick) +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table>'
    )
  return (
    header +
    '<div class="syncReport"><strong>' +
    t.holdFire +
    '</strong>' +
    windows
      .map((_, i) => {
        const { missing, near, tick } = strike.diagnosis(i)
        let out =
          '<p>' +
          t.chance +
          ' ' +
          (i + 1) +
          ' · ' +
          seconds(tick) +
          ' · ' +
          (3 - missing.length) +
          '/3　' +
          t.missing +
          '　' +
          missing.map((d) => t[d]).join(' / ') +
          '</p>'
        if (near) {
          const sorted = near.hits.slice().sort((a, b) => a.tick - b.tick)
          const delta = near.spread - 11
          const changes = []
          if (sorted[1].tick - sorted[0].tick <= 11)
            changes.push(t[sorted[2].dir] + ' ' + delta + ' ' + t.tick + ' ' + t.earlier)
          if (sorted[2].tick - sorted[1].tick <= 11)
            changes.push(t[sorted[0].dir] + ' ' + delta + ' ' + t.tick + ' ' + t.later)
          out +=
            '<strong>' +
            t.spread +
            ' ' +
            near.spread +
            ' ' +
            t.tick +
            ' · ' +
            (changes.join(' ' + t.or + ' ') || '−' + delta + ' ' + t.tick) +
            '</strong>'
        }
        return out
      })
      .join('') +
    '</div>'
  )
}
