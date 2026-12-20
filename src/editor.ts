import { forecastRow } from './bossUI'
import { chart, mapView, seconds } from './chart'
import type { Fact } from './feedback'
import type { Mission } from './simulation'
import { compare, invalid } from './rewrite'
import type { Text } from './text'
import { clampTick } from './timeline'
import { el, put, setText } from './ui'

type Comparison = ReturnType<typeof compare>
export class Editor {
  session: Mission | null = null
  confirm: 'replace' | 'restore' | null = null
  cursor = 0
  private diff?: Comparison
  private error: ReturnType<typeof invalid> = null

  constructor(
    private main: Mission,
    private emit: (s: Fact) => void,
  ) {}

  get comparing() {
    return this.session?.phase === 'compare'
  }

  begin(slot: number, now: number) {
    if (!this.main.canEdit(slot)) return
    this.clear()
    this.session = this.main.practice(slot, now, this.emit)
  }
  clear() {
    this.session = null
    this.diff = undefined
    this.confirm = this.error = null
    this.cursor = 0
  }
  finish() {
    const p = this.session
    if (!p || !this.comparing) return
    this.error = invalid(p.recording, p.cross, p.walls, !!p.boss)
    if (!this.error)
      this.diff = compare(
        this.main.recordings,
        p.practiceSlot,
        p.recording,
        p.cross,
        p.walls,
        !!p.boss,
      )
  }
  commit(now: number) {
    const action = this.confirm
    this.confirm = null
    if (action === 'restore' && !this.session && this.main.undo(now)) this.clear()
    if (action === 'replace' && this.comparing && this.session) {
      this.error = invalid(
        this.session.recording,
        this.main.cross,
        this.main.walls,
        !!this.main.boss,
      )
      if (!this.error && this.main.replace(this.session.practiceSlot, this.session.recording, now))
        this.clear()
    }
  }
  seek(tick: number, t: Text) {
    if (!this.comparing || this.confirm || !this.diff) return
    this.cursor = clampTick(tick)
    const { rows } = this.diff
    const names = [t.original, t.candidate.toUpperCase()]
    chart(el('scrub'), t, rows, {
      cursor: this.cursor,
      names,
      cross: this.main.cross,
      sync: !!this.main.strike,
      bossPreviews: this.diff.metrics.map((r) => r.boss),
      previews: this.diff.metrics.map((m) => m.relay),
      walls: this.main.walls,
    })
    mapView(
      el('map'),
      this.cursor,
      [{ poses: rows[0].poses, dashed: true, echo: true }, { poses: rows[1].poses }],
      this.main.cross ? true : undefined,
      this.main.walls,
      undefined,
      this.diff.metrics[1].relay,
      this.diff.metrics[1].boss,
    )
    setText(
      el('compareTime'),
      seconds(this.cursor) +
        ' · ' +
        t.tick +
        ' ' +
        this.cursor +
        (rows[0].poses[this.cursor] ? '' : ' · ' + t.original + ' ' + t.unrecorded),
    )
  }
  render(t: Text) {
    const p = this.session
    const slot = p?.practiceSlot ?? this.main.undoId
    const title = t.recording.replace('{n}', String(slot))
    if (this.confirm) {
      const message = t[this.confirm]
        .replace('{n}', String(slot))
        .replace('{r}', String(this.main.round))
      put(
        el('menu'),
        `<article><div class="kicker">E${slot} / ${t.loop} 0${this.main.round}</div>
        <p class="warning">${message}</p>
        <div class="buttons"><button data-act="decline">${t.decline}</button>
        <button class="primary" data-act="confirm">${t.confirm}</button></div></article>`,
      )
      return
    }
    if (!p) return
    if (p.paused) {
      put(
        el('menu'),
        `<article><div class="kicker">${title}</div><h2>${t.stopped}</h2><div class="buttons">
        <button data-act="resume" class="primary">${t.continue}</button>
        <button data-act="again">${t.again}</button>
        <button data-act="cancel">${t.cancel}</button></div></article>`,
      )
      return
    }
    if (!this.comparing) return
    const names = [t.original, t.candidate.toUpperCase()]
    const table = this.diff
      ? `<table id="metrics">
      <thead><tr>${(p.boss ? ['', t.breach, t.exposedCore, t.secondAttack, t.won] : p.relay ? ['', 'A ⚡', 'B ⚡', t.gate + ' 1', t.gate + ' 2', t.routeBlock] : p.strike ? ['', t.syncHit + ' ①', t.syncHit + ' ②', t.shots, t.contribution] : p.cross ? ['', t.firstShot, t.shots, t.contacts, t.last, ...(p.walls.length ? [t.coverTime, t.wall] : [])] : ['', 'A', 'B', t.firstShot, t.shots, t.both]).map((s) => '<th>' + s + '</th>').join('')}</tr></thead><tbody>
      ${this.diff.metrics
        .map((r, i) =>
          r.boss
            ? forecastRow(r.boss, names[i])
            : r.relay
              ? '<tr><td>' +
                names[i] +
                '</td><td>' +
                [...r.relay.powered, ...r.relay.opened].map((s) => seconds(s)).join('</td><td>') +
                '</td><td>' +
                (Object.values(r.relay.blocks)
                  .map(
                    (b) =>
                      'E' +
                      b.id +
                      ' · ' +
                      t.gate +
                      ' ' +
                      (b.door + 1) +
                      ' · ' +
                      seconds(b.tick) +
                      ' (' +
                      b.tick +
                      ')',
                  )
                  .join('<br>') || '—') +
                '</td></tr>'
              : r.sync
                ? '<tr><td>' +
                  names[i] +
                  '</td><td>' +
                  r.sync.counts.join('</td><td>') +
                  '</td><td>' +
                  r.count +
                  '</td><td>' +
                  seconds(r.sync.tick) +
                  '</td></tr>'
                : `<tr><td>${i ? '━' : '┄'} ${names[i]}</td>${
                    p.cross
                      ? ''
                      : `<td>${seconds(r.a)}</td>
        <td>${seconds(r.b)}</td>`
                  }<td>${seconds(r.first)}</td><td>${r.count}</td><td>${p.cross ? r.contacts : seconds(r.both)}</td>${p.cross ? '<td>' + seconds(this.diff!.rows[i].poses.length - 1) + '</td>' : ''}${p.walls.length ? '<td>' + seconds(r.cover) + '</td><td>' + r.blocked + '</td>' : ''}</tr>`,
        )
        .join('')}
      </tbody></table>`
      : ''
    put(
      el('menu'),
      `<article class="wide compare">
      <div class="bar"><h2><span class="target">E${slot}</span> ${t.compare}</h2><strong id="compareTime"></strong></div>
      <div class="bar">${t.scrub}</div>
      <canvas id="scrub"></canvas>
      <div class="details"><canvas id="map"></canvas><div class="readout">${table}
      <p>${this.error ? t[this.error] : p.boss ? t.bossPrediction + ' · ' + t.virtualWin + ' ' + seconds(p.boss.winTick) : p.relay ? t.relayForecast : p.strike ? t.estimateStrike : p.cross ? t.estimate : t.coordination}</p></div></div>
      <div class="buttons"><button class="primary" data-act="apply" ${this.error ? 'disabled' : ''}>${t.apply}</button>
       <button data-act="again">${t.again}</button><button data-act="cancel">${t.decline}</button></div>
    </article>`,
    )
    this.seek(this.cursor, t)
  }
}
