import { adaptive } from './adaptive'
import { install, bossInput, meter } from './profile'
const measuring = import.meta.env.MODE === 'measure'
import { Legion } from './legionUI'
import './legion.css'
import { Locker } from './library'
import { modes } from './records'
import { Player } from './player'
import { settings, Feed, Finale, type Fact } from './feedback'
import { bossResults, bossMeters, bossHint } from './bossUI'
import { chrono, onBattery } from './chronos'
import { stations, gates, chargeTime } from './relay'
import { meters, relayResults, relayHint, nextRole } from './relayUI'
import { directions, circles, windows, isOpen, opportunity } from './sync'
import type { Mode } from './rules'
import { summarySync } from './syncUI'
import { covered } from './walls'
import * as T from 'three'
import '@fontsource/barlow-condensed/latin-700.css'
import './style.css'
import './timeline.css'
import './embed.css'
import { Inspector, results } from './inspect'
import { Editor } from './editor'
import { chart, pick, mapView } from './chart'
import { clampTick } from './timeline'
import { Arena } from './arena'
import { Intro } from './intro'
import { Sound } from './audio'
import { Mission, HZ, DURATION, PADS, CORE, type Input } from './simulation'
import { copy, type Lang } from './text'
import { controls, el, icon, layout, put, setText } from './ui'

el('app').innerHTML = layout
const canvas = el<HTMLCanvasElement>('world')
const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
const intro = new Intro(),
  arena = new Arena(canvas),
  audio = new Sound()
const menu = el('menu'),
  home = el('home'),
  game = el('game')
let lang: Lang = 'en',
  t = copy[lang]
const player = new Player(
  renderer,
  arena,
  audio,
  () => t,
  () => {
    clearInput()
    refresh()
    locker.returnFromReplay()
  },
)
const mission = new Mission(signal, (m) => {
  if (!measuring) void locker.db.save(m)
})
const inspector = new Inspector()
const editor = new Editor(mission, practiceSignal)
const world = () => editor.session ?? mission
let selectedMode: Mode = false
let destroyedAt = -Infinity
const feed = new Feed(),
  practiceFeed = new Feed(),
  finale = new Finale()
const osMotion = matchMedia('(prefers-reduced-motion: reduce)')
settings.reduced = osMotion.matches
let overrideMotion = false
osMotion.onchange = () => {
  if (!overrideMotion) settings.reduced = osMotion.matches
}
const prefs = el<HTMLDialogElement>('prefs')
const locker: Locker = new Locker(
  () => ({
    ...settings,
    lang,
    muted: audio.muted,
    volume: audio.volume,
    selected: modes.indexOf(selectedMode),
  }),
  (s) => {
    lang = s.lang
    audio.muted = s.muted
    audio.setVolume(s.volume)
    settings.shake = s.shake
    settings.reduced = s.reduced
    settings.quality = s.quality
    settings.auto = s.auto ?? false
    overrideMotion = true
    selectedMode = modes[s.selected]
    translate()
    refresh()
  },
  (mode, data) => {
    select(modes[mode])
    clearInput()
    folded = false
    audio.start()
    mission.start(performance.now(), selectedMode, data)
    refresh()
  },
  (films) => player.open(films),
  () => mission.archive.run,
)
const legion = new Legion(
  renderer,
  audio,
  locker.db,
  () => lang === 'ko',
  refresh,
  (f) => player.open([f]),
  options,
)
function options() {
  audio.start()
  prefs.innerHTML =
    '<strong>' +
    t.options +
    '</strong><label>' +
    t.quality +
    '<select id="quality">' +
    [t.lowFx, t.normalFx, t.highFx]
      .map(
        (v, i) =>
          '<option value="' +
          i +
          '" ' +
          (settings.quality === i ? 'selected' : '') +
          '>' +
          v +
          '</option>',
      )
      .join('') +
    '</select></label><label>' +
    t.adaptive +
    '<input type="checkbox" id="autoPerformance" ' +
    (settings.auto ? 'checked' : '') +
    '></label>' +
    '<label>' +
    t.shakeFx +
    '<input id="shake" type="checkbox" ' +
    (settings.shake ? 'checked' : '') +
    '></label>' +
    '<label>' +
    t.reduceFx +
    '<input id="reduced" type="checkbox" ' +
    (settings.reduced ? 'checked' : '') +
    '></label>' +
    '<label>' +
    t.volumeFx +
    '<input id="volume" type="range" min="0" max="100" value="' +
    Math.round(audio.volume * 100) +
    '"></label><button class="primary">' +
    t.doneFx +
    '</button>'
  if (mission.phase === 'ready' && !legion.active) {
    prefs.insertAdjacentHTML(
      'beforeend',
      '<button id="manage">' + locker.t.manage + '</button><small>' + locker.t.risk + '</small>',
    )
    el('manage').onclick = () => {
      prefs.close()
      locker.manage()
    }
  }
  prefs.showModal()
  el('autoPerformance').onchange = () => {
    settings.auto = el<HTMLInputElement>('autoPerformance').checked
    adaptive.reset(true)
    resize()
    locker.savePrefs()
  }
  el('quality').onchange = () => {
    settings.quality = Number(el<HTMLSelectElement>('quality').value)
    locker.savePrefs()
  }
  el('shake').onchange = () => {
    settings.shake = el<HTMLInputElement>('shake').checked
    locker.savePrefs()
  }
  el('reduced').onchange = () => {
    overrideMotion = true
    settings.reduced = el<HTMLInputElement>('reduced').checked
    locker.savePrefs()
  }
  el('volume').oninput = () => audio.setVolume(Number(el<HTMLInputElement>('volume').value) / 100)
  el('volume').onchange = () => locker.savePrefs()
  prefs.querySelector('button')!.onclick = () => prefs.close()
}
prefs.onclose = () => refresh()
el('options').onclick = options
function endFinal() {
  if (!finale.finish()) return
  clearInput()
  audio.clear()
  arena.reset()
  refresh()
}
function pauseFinal(value: boolean) {
  finale.pause(value, performance.now())
  clearInput()
  audio.clear()
  refresh()
}
el('skip').onclick = endFinal
el('continueFx').onclick = () => pauseFinal(false)
Object.defineProperty(window, 'echoDiagnostics', {
  value: () => ({
    ...arena.diagnostics(),
    voices: audio.active,
    army: legion.battle?.tick,
    scale: adaptive.scale,
    buffer: canvas.width,
    volume: audio.volume,
    settings: { ...settings },
    geometry: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    elapsed: finale.elapsed,
    tick: world().tick,
    shots: world().timeline.rows.map((r) => r.actual.length),
  }),
})
function select(mode: Mode) {
  selectedMode = mode
  translate()
  locker.savePrefs()
}
el('twin').onclick = () => select(false)
el('chronos').onclick = () => select('chronos')
el('relay').onclick = () => select('relay')
el('sync').onclick = () => select('sync')
el('dead').onclick = () => select('dead')
el('cross').onclick = () => select(true)
let folded = false
const keys = new Set<string>()
let held = false,
  clicked = false,
  mouse: { x: number; y: number } | null = null
const labels = Array.from({ length: 10 }, () => {
  const label = document.createElement('div')
  el('labels').append(label)
  return label
})

function clearInput() {
  keys.clear()
  held = clicked = false
  mouse = null
}
function sample(): Input {
  if (measuring) return bossInput(mission.tick)
  const result = {
    x: +keys.has('KeyD') - +keys.has('KeyA'),
    z: +keys.has('KeyS') - +keys.has('KeyW'),
    aim: mouse && arena.aim(mouse.x, mouse.y, world().boss),
    fire: held || clicked,
  }
  clicked = false
  return result
}
function signal(event: Fact) {
  if (!feed.accept(event)) return
  if (event.type === 'won' && mission.boss) {
    clearInput()
    audio.clear()
    finale.start(performance.now())
    audio.play({ type: 'finish' })
    return
  }
  if (event.type === 'shot') arena.fire(event.shot, event.tick + 1)
  if (event.type === 'won' && (mission.boss || mission.cross || mission.strike || mission.relay))
    destroyedAt = performance.now()
  if (event.type === 'round') {
    destroyedAt = -Infinity
    finale.finish()
    audio.clear()
    arena.reset()
    inspector.opened = false
    inspector.row = inspector.cursor = 0
  }
  if (['rewind', 'round', 'won', 'lost'].includes(event.type)) clearInput()
  if (event.type === 'won' && mission.strike) return
  if (event.type === 'chord' || event.type === 'won') audio.clear()
  if (event.type !== 'impact' || event.event.targetId === 0) audio.play(event)
}

function practiceSignal(event: Fact) {
  if (!practiceFeed.accept(event)) return
  if (event.type === 'round' || event.type === 'complete') audio.clear()
  if (event.type === 'shot') arena.fire(event.shot, event.tick + 1, true)
  if (event.type === 'round') arena.clearPractice()
  if (event.type === 'record') held = clicked = false
  if (event.type === 'complete') {
    clearInput()
    editor.finish()
  }
  if (event.type === 'shot' && event.shot.personal) audio.play(event)
}
function translate() {
  legion.translate()
  locker.paint()
  t = copy[lang]
  setText(el('options'), '⚙  ' + t.options)
  setText(el('skip'), t.skip + '  ↵')
  setText(el('continueFx'), t.resumeEnd)
  document.documentElement.lang = lang
  const missions = [
    { id: 'twin', mode: false, title: t.mission, name: 'TWIN LOCK', goal: t.goal },
    { id: 'cross', mode: true, title: t.second, name: 'CROSS FIRE', goal: t.goal2 },
    { id: 'dead', mode: 'dead', title: t.third, name: 'DEAD ANGLE', goal: t.goal3 },
    { id: 'sync', mode: 'sync', title: t.advanced, name: 'SYNC STRIKE', goal: t.goalSync },
    { id: 'chronos', mode: 'chronos', title: t.fifth, name: 'CHRONOS', goal: t.goalBoss },
    { id: 'relay', mode: 'relay', title: t.fourth, name: 'RELAY', goal: t.goalRelay },
  ] as const
  for (const entry of missions) {
    const selected = entry.mode === selectedMode
    el(entry.id).setAttribute('aria-pressed', String(selected))
    if (selected) {
      setText(el('mission'), entry.title)
      setText(el('name'), entry.name)
      setText(el('goal'), entry.goal)
    }
  }
  el('guide').hidden = selectedMode !== 'sync'
  el('opportunities').textContent =
    directions.map((d) => t[d]).join(' · ') +
    '　' +
    windows.map((w) => w.start / HZ + '–' + w.end / HZ + 's').join('  /  ')
  el('guide').querySelector('summary')!.textContent = t.guide
  el('guide').querySelector('p')!.textContent = t.route
  el('start').querySelector('span')!.textContent = t.start
  home.querySelector('footer')!.innerHTML = controls(t, selectedMode === 'relay')
  el('lang').innerHTML = icon('globe') + t.language
  el('pause').title = el('pause').ariaLabel = t.pause
  el('rewind').textContent = '◀◀  ' + t.rewind
  el('time').querySelector('small')!.textContent = t.time
  el('audio').innerHTML = icon(audio.muted ? 'muted' : 'volume')
  el('audio').title = el('audio').ariaLabel = audio.muted ? t.sound : t.audio
}
let starting = false
async function start() {
  if (starting) return
  const mode = selectedMode
  starting = true
  const allowed = await locker.allow(modes.indexOf(mode))
  starting = false
  if (mode !== selectedMode) return
  if (!allowed) {
    if (mission.phase !== 'ready') select(mission.mode)
    return
  }
  folded = false
  audio.start()
  mission.start(performance.now(), selectedMode)
  void locker.db.save(mission)
  audio.play({ type: 'ui' })
  refresh()
}
function advance() {
  world().advance(performance.now(), sample)
}
function pause() {
  advance()
  if (finale.running) return pauseFinal(true)
  world().pause()
  audio.clear()
  clearInput()
  refresh()
}
function resume() {
  clearInput()
  world().resume(performance.now())
  refresh()
}
function showMenu(m: Mission) {
  if (editor.session || editor.confirm) return editor.render(t)
  if (inspector.opened) return inspector.render(m, t)
  const result = !m.paused
  const title = m.paused ? t.paused : m.phase === 'won' ? t.won : t.lost
  const stats =
    result && m.boss
      ? bossResults(m, t)
      : result && m.relay
        ? relayResults(m, t)
        : result && m.strike
          ? summarySync(m, t)
          : result
            ? `<div class="stats"><div>${t.loop}<b>0${m.round} / 06</b></div>
    <div>${t.elapsed}<b>${(m.elapsedTicks / HZ).toFixed(2)} s</b></div>
    <div>${t.you} · ${t.damage}<b>${m.damage.player}</b></div>
    <div>${t.echoes} · ${t.damage}<b>${m.damage.echoes}</b></div></div>${results(m, t)}`
            : controls(t, selectedMode === 'relay') +
              '<button class="undo" data-act="effects">⚙ ' +
              t.options +
              '</button>'
  put(
    menu,
    `<article><div class="kicker"><i class="stripes"></i>${m.boss ? t.fifth + ' / CHRONOS' : m.relay ? t.fourth + ' / RELAY' : m.strike ? t.advanced + ' / SYNC STRIKE' : m.walls.length ? t.third + ' / DEAD ANGLE' : m.cross ? t.second + ' / CROSS FIRE' : t.mission + ' / TWIN LOCK'}</div>
    <h2>${title}</h2>${stats}
 ${result ? '' : '<p class="saveNotice">' + locker.t.notice + '</p>'}
    ${m.undoId ? `<button class="undo" data-act="undo">${t.undo} · E${m.undoId}</button>` : ''}
    <div class="buttons">
    ${result ? '' : `<button class="primary" data-act="resume">${t.resume}</button>`}
    ${m.phase === 'rewind' ? '' : `<button data-act="inspect">${t.inspect}</button>`}
    ${result ? '<button data-act="replay" ' + (m.archive.rounds.length ? '>' + t.replay : 'disabled>' + t.noFilm) + '</button>' : ''}
    <button data-act="restart" class="${result ? 'primary' : ''}">${t.retry}</button></div><div class="buttons missionActions">${result ? '<button data-act="favorite" id="pinResult"></button>' : ''}<button data-act="change">${t.switchMission}</button>${!m.boss && m.phase === 'won' ? '<button data-act="next" class="primary">' + t.nextMission + '</button>' : ''}</div></article>`,
  )
}
function coverMessage(m: Mission) {
  if (m.boss) return ''
  const newest = m.recordings.at(-1)
  return newest?.endReason === 'DEATH'
    ? t.cover
        .replace('{n}', String(m.recordings.length))
        .replace('{s}', ((newest.length - 1) / HZ).toFixed(2))
    : ''
}
function hud(m: Mission) {
  const remaining = (DURATION - m.elapsedTicks) / HZ
  setText(el('time').querySelector('strong')!, remaining.toFixed(2).padStart(5, '0'))
  el('time').classList.toggle('urgent', remaining <= 3)
  put(
    el('counts'),
    `<i class="stripes"></i><div><small>${t.loop}</small>0${m.round}<em> / 06</em></div>
    <div><small>${t.echoes}</small>${m.actors.length - 1}</div>`,
  )
  const slot = m.practiceSlot
  el('practice').hidden = !slot
  el('prepare').hidden = m.phase !== 'preparing'
  if (slot) {
    setText(el('practice').querySelector('b')!, t.recording.replace('{n}', String(slot)))
    setText(el('practice').querySelector('small')!, '┄ ' + t.original + '　━ ' + t.candidate)
    setText(el('prepare'), t.prepare + '　' + Math.ceil(m.prepLeft / HZ))
    mapView(
      el('practiceMap'),
      Math.max(0, m.tick - 1),
      [{ poses: mission.recordings[slot - 1], dashed: true, echo: true }, { poses: m.recording }],
      m.drone,
      m.walls,
      undefined,
      m.relay,
      m.boss,
    )
  }
  const d = m.drone
  const status = el('coverState')
  status.hidden = !!m.relay || !!m.strike || !m.walls.length || m.endReason === 'DEATH'
  if (!status.hidden) {
    const safe = covered(m.walls, m.actors[0])
    const key = safe ? 'safe' : 'visible'
    put(status, icon(key) + t[key])
    status.classList.toggle('safe', safe)
    arena.place(status, m.actors[0], m.actors[0].z > 10.7 ? 4 : -0.92)
  }
  el('training').hidden = !m.vitality
  labels.slice(0, 3).forEach((n) => (n.hidden = !!d))
  const recent = m.vitality?.impacts.find((h) => h.targetId === slot && m.tick - h.tick <= 10)
  game.classList.toggle('touched', !!recent)
  if (recent) {
    const p = m.recording[recent.tick]
    const source = m.boss?.attacks.find((a) => a.attackId === recent.attackId)
    const from = source ? chrono.parts[source.i] : { x: 0, z: 0 }
    game.style.setProperty('--bearing', Math.atan2(from.x - p.x, p.z - from.z) + 'rad')
  }
  const cover = coverMessage(m)
  game.classList.toggle('chronos', !!m.boss)
  const relay = m.relay
  game.classList.toggle('relay', !!relay)
  el('gates').hidden = !relay
  if (relay) {
    put(el('core'), meters(relay, t))
    stations.forEach((p, i) => {
      const n = labels[i]
      n.className = 'compass' + (relay.frame.charge[i] === chargeTime ? ' on' : '')
      setText(n, p.id + (relay.frame.charge[i] === chargeTime ? ' ⚡' : ''))
      arena.place(n, i === 2 ? { x: p.x + 3.5, z: p.z } : p, i === 2 ? 0 : -2.3)
    })
    el('gates')
      .querySelectorAll('span')
      .forEach((node, i) => {
        const open = relay.opened[i] !== undefined
        put(node, gates[i].id + ' ' + icon(open ? 'open' : 'locked'))
        node.className = 'compass' + (open ? ' on' : '')
        arena.place(node, { x: -2.7, z: gates[i].z0 + 0.25 }, 2.24)
      })
  } else if (m.strike) {
    const tick = m.displayTick
    const next = windows.find((w) => w.end > tick)
    const active = opportunity(tick) >= 0
    const cue = active
      ? t.nowFire
      : next
        ? t.until + ' ' + (Math.ceil(((next.start - tick) * 10) / HZ) / 10).toFixed(1) + 's'
        : '—'
    put(el('core'), '<span class="syncCue ' + (active ? 'on' : '') + '">' + cue + '</span>')
    directions.forEach((dir, i) => {
      const n = labels[i]
      const open = isOpen(dir, tick)
      n.className = 'compass' + (open ? ' on' : '')
      setText(n, (m.strike!.recent.some((h) => h.dir === dir) ? '◆ ' : open ? '◇ ' : '× ') + t[dir])
      arena.place(n, circles[dir], -2.3)
    })
  } else if (m.vitality) {
    const hp = m.vitality.health[0]
    el('training').classList.toggle('low', !slot && hp <= 25)
    put(
      el('training'),
      slot
        ? t.training
        : `<div><span>${hp === 0 ? t.dead : hp <= 25 ? '⚠ ' + t.critical : t.hp}</span><b>${hp}</b></div><div class="hpCells">${[0, 25, 50, 75].map((v) => '<i class="' + (hp > v ? 'lit' : '') + '"></i>').join('')}</div>`,
    )
    if (m.boss) {
      put(el('core'), bossMeters(m.boss, m.displayTick, t))
      chrono.parts.forEach((a, i) => {
        const node = labels[i]
        node.className = 'compass' + (onBattery(m.actors[0]) === i ? ' on' : '')
        setText(node, a.id)
        arena.place(node, a.pad, -2.42)
      })
    } else if (d) {
      const who = d.target < 0 ? '—' : d.target ? 'E' + d.target : t.you
      put(
        el('core'),
        `<div><small>SENTINEL <b>${slot ? t.practice : m.hp}</b></small><div class="health"><i style="width:${(m.hp / 60) * 100}%"></i></div></div><div class="status">${t.targetName}　${who}<small>${t[d.state]}</small></div>`,
      )
    }
  } else {
    const health = slot
      ? `<span class="target">${t.practice}</span>`
      : `<div><small>${t.core} <b>${m.hp}</b></small>
    <div class="health"><i style="width:${m.hp}%"></i></div></div>`
    put(
      el('core'),
      `${health}
    ${m.pads.map((held, i) => `<b class="${held ? 'on' : ''}">${i ? 'B' : 'A'} ${icon(held ? 'open' : 'locked')}</b>`).join('')}`,
    )
    PADS.forEach((p, i) => {
      const node = labels[i]
      node.className = 'pad' + (m.pads[i] ? ' on' : '')
      setText(node, i ? 'B' : 'A')
      arena.place(node, p, m.pads[i] ? -2.19 : 0.19)
    })
    labels[2].className = 'shield' + (m.unlocked ? ' on' : '')
    put(labels[2], icon(m.unlocked ? 'open' : 'locked') + (m.unlocked ? t.open : t.locked))
    arena.place(labels[2], CORE, -1.58)
  }
  labels.slice(3).forEach((node, i) => {
    const ghost = i ? relay?.blocks[m.timeline.rows[i]?.id] : undefined
    const p = m.actors[i] ?? ghost?.pose
    node.hidden = !p || m.vitality?.deaths[m.timeline.rows[i]?.id || slot] !== undefined
    if (!p) return
    node.className = ghost ? 'ghost' : i ? 'echo' : 'player'
    setText(
      node,
      ghost ? '× E' + ghost.id : i ? 'E' + m.timeline.rows[i].id : slot ? '▼ E' + slot : '▼',
    )
    node.classList.toggle('tracked', d?.target === (i ? m.timeline.rows[i].id : slot))
    arena.place(node, p, 2.85)
    const overlap = m.actors
      .slice(0, i)
      .filter((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1.1).length
    node.style.marginLeft = (overlap % 2 === 0 ? -1 : 1) * Math.ceil(overlap / 2) * 28 + 'px'
  })
  setText(
    el('hint'),
    m.boss
      ? bossHint(m, t)
      : relay
        ? relayHint(m, t)
        : m.strike
          ? opportunity(m.displayTick) >= 0
            ? t.nowFire
            : m.displayTick >= windows[1].end
              ? t.keep
              : m.displayTick >= windows[0].end
                ? t.two + ' ' + (windows[1].start / HZ).toFixed(1) + 's'
                : t.attempt
          : slot
            ? `WASD ${t.move} · ${t.aim} / ${t.fire} · ${t.escape}`
            : m.walls.length && d
              ? d.target > 0
                ? t.opposite.replace('{n}', String(d.target))
                : d.firstWallTick >= 0 && m.tick - d.firstWallTick < 240
                  ? t.edge
                  : t.goal3
              : d
                ? cover && m.tick < 175
                  ? cover
                  : d.target > 0
                    ? t.flank.replace('{n}', String(d.target))
                    : m.tick < 240 && d.firstBlock < 0
                      ? t.goal2
                      : d.firstBlock >= 0
                        ? t.blocked
                        : t.goal2
                : m.unlocked
                  ? t.shoot
                  : m.round > 1
                    ? t.other
                    : m.pads.some(Boolean)
                      ? t.wait
                      : t.firstPad,
  )
  setText(
    el('rewind'),
    relay && m.phase === 'rewind'
      ? nextRole(m, t)
      : cover || (d && m.round === 1 ? t.lure : '◀◀  ' + t.rewind),
  )
  el('rewind').classList.toggle('lure', !!relay || !!cover || (!!d && m.round === 1))
  el('rewind').hidden = m.phase !== 'rewind'
}
let lastTick = -1,
  lastRound = -1,
  lastPrep = -1
function refresh() {
  if (player.active) return player.refresh()
  if (legion.active) {
    legion.layout()
    legion.frame(performance.now())
    return
  }
  const m = world()
  const ready = m.phase === 'ready'
  home.hidden = !ready
  if (ready) locker.paint()
  game.hidden = ready
  const progress = Math.min(1, (performance.now() - destroyedAt) / (m.relay || m.boss ? 1050 : 470))
  el('options').hidden = !ready
  el('cinematic').hidden = !finale.running
  el('continueFx').hidden = !finale.paused
  menu.hidden = finale.running || ready || m.active || progress < 1
  el('pause').hidden = !m.active && (!finale.running || finale.paused)
  canvas.classList.toggle('live', m.active)
  document.body.classList.toggle('playing', !ready)
  if (!menu.hidden) {
    showMenu(m)
    locker.paint()
  }
  if (ready) intro.draw(renderer, innerWidth / innerHeight)
  else {
    const cover = coverMessage(m)
    const burst = m.timeline.nextBurst(m.tick, m.drone?.deaths)
    const note = burst
      ? t.burst
          .replace('{n}', String(burst.id))
          .replace('{s}', ((burst.tick - m.tick) / HZ).toFixed(1))
      : m.round === 1 && m.tick < 300
        ? t.firstLoop
        : ''
    setText(
      el('next'),
      m.boss
        ? ''
        : m.relay
          ? ''
          : m.strike
            ? windows.map((w) => w.start / HZ + '–' + w.end / HZ + 's').join('  /  ')
            : m.walls.length && cover && m.tick < 175
              ? cover
              : m.drone && m.round === 1 && m.tick < 240
                ? t.dodge
                : note,
    )
    setText(el('toggle'), 'T  ' + t.timeline + (folded ? ' ▴' : ' ▾'))
    chart(el('chart'), t, m.timeline.rows, {
      now: m.boss || m.strike || m.relay ? m.displayTick : m.elapsedTicks,
      sync: !!m.strike,
      relay: m.relay,
      boss: m.boss,
      limit: (m.boss || m.strike || m.relay) && m.phase === 'won' ? m.tick : undefined,
      drone: m.drone,
      exposed: m.boss || m.drone || m.strike || m.relay ? undefined : m.timeline.exposed,
      folded,
      practice: m.practiceSlot,
    })
    arena.resize(75, el('strip').offsetHeight + 2)
    hud(m)
    arena.draw(
      renderer,
      m,
      Number.isFinite(destroyedAt) ? progress : 0,
      m.boss && m.phase === 'won' && !finale.running ? 2.2 : finale.elapsed,
    )
  }
  lastTick = m.tick
  lastRound = m.round
  lastPrep = m.prepLeft
}
function resize() {
  adaptive.reset()
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75) * adaptive.scale)
  renderer.setSize(innerWidth, innerHeight, false)
  refresh()
}
el('start').onclick = start
el('lang').onclick = () => {
  lang = lang === 'en' ? 'ko' : 'en'
  translate()
  locker.savePrefs()
  refresh()
}
el('audio').onclick = () => {
  audio.toggle()
  locker.savePrefs()
  translate()
}
el('pause').onclick = () => (finale.running ? pauseFinal(true) : pause)
menu.onclick = async (e) => {
  const act = (e.target as Element).closest('button')?.dataset.act
  const row = (e.target as Element).closest('button')?.dataset.row
  if (row !== undefined) {
    inspector.row = Number(row)
    refresh()
  }
  if (act === 'favorite') {
    await locker.db.favorite(mission.archive.run)
    return
  }
  if (act === 'replay') {
    clearInput()
    menu.hidden = game.hidden = true
    player.open(mission.archive.rounds)
    return
  }
  if (act === 'effects') options()
  if (act === 'cancel' || act === 'edit' || act === 'again' || act === 'confirm') audio.clear()
  if (act === 'next') {
    select(
      mission.relay
        ? 'chronos'
        : mission.strike
          ? 'relay'
          : mission.walls.length
            ? 'sync'
            : mission.cross
              ? 'dead'
              : true,
    )
    start()
  }
  if (act === 'change' && (!mission.paused || window.confirm(t.leave + '\n' + locker.t.notice))) {
    if (!(await locker.allow())) return
    mission.start(0, false)
    mission.phase = 'ready'
    select(false)
    refresh()
  }
  if (act === 'inspect') {
    inspector.open(mission)
    refresh()
  }
  if (act === 'zoom') {
    inspector.zoom = Number((e.target as HTMLElement).dataset.zoom)
    seek(inspector.zoom < 0 ? inspector.cursor : windows[inspector.zoom].start)
  }
  if (act === 'back') {
    inspector.opened = false
    refresh()
  }
  if (act === 'edit' || act === 'again') {
    clearInput()
    editor.begin(editor.session?.practiceSlot ?? inspector.row, performance.now())
    refresh()
  }
  if (act === 'cancel') {
    clearInput()
    editor.clear()
    arena.clearPractice()
    refresh()
  }
  if (act === 'apply' || act === 'undo') {
    editor.confirm = act === 'apply' ? 'replace' : 'restore'
    refresh()
  }
  if (act === 'decline') {
    editor.confirm = null
    refresh()
  }
  if (act === 'confirm') {
    clearInput()
    editor.commit(performance.now())
    arena.clearPractice()
    refresh()
  }
  if (act === 'resume') resume()
  if (act === 'restart') start()
}
function seek(tick: number, row = inspector.row) {
  if (editor.comparing) return editor.seek(tick, t)
  inspector.cursor = clampTick(tick, mission.paused ? DURATION - 1 : mission.tick - 1)
  const zoom = windows[inspector.zoom]
  if (zoom && (inspector.cursor < zoom.start - 15 || inspector.cursor > zoom.start + 45))
    inspector.zoom = -1
  if (row >= 0 && row < mission.actors.length) inspector.row = row
  inspector.render(mission, t)
}
menu.onpointerdown = (e) => {
  const canvas = e.target as HTMLCanvasElement
  if (canvas.id !== 'scrub') return
  canvas.setPointerCapture(e.pointerId)
  const p = pick(canvas, e.clientX, e.clientY)
  seek(p.tick, p.row)
}
menu.onpointermove = (e) => {
  const canvas = e.target as HTMLCanvasElement
  if (canvas.id === 'scrub' && canvas.hasPointerCapture(e.pointerId))
    seek(pick(canvas, e.clientX, e.clientY).tick)
}
window.addEventListener(
  'pointerdown',
  () => {
    if (window !== window.top && !document.hasFocus()) window.focus()
  },
  true,
)
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && document.fullscreenElement) return
  if (prefs.open || locker.dialog.open) return
  if (player.active) return player.key(e)
  if (legion.active) return legion.key(e)
  if (finale.running) {
    if (!e.repeat && e.code === 'Enter') {
      e.preventDefault()
      endFinal()
    } else if (!e.repeat && e.code === 'Escape') pauseFinal(!finale.paused)
    return
  }
  if (editor.confirm) {
    if (e.code === 'Escape') {
      editor.confirm = null
      refresh()
    }
    return
  }
  if ((inspector.opened && !editor.session) || editor.comparing) {
    const step = e.shiftKey ? HZ : 1
    const cursor = editor.comparing ? editor.cursor : inspector.cursor
    if (e.code === 'ArrowLeft') seek(cursor - step)
    if (e.code === 'ArrowRight') seek(cursor + step)
    if (!editor.comparing && e.code === 'ArrowUp') seek(cursor, inspector.row - 1)
    if (!editor.comparing && e.code === 'ArrowDown') seek(cursor, inspector.row + 1)
    if (e.code.startsWith('Arrow')) e.preventDefault()
    if (e.code === 'Escape' && !e.repeat && !editor.comparing) {
      inspector.opened = false
      refresh()
    }
    return
  }
  if (e.repeat) return
  if (e.code === 'KeyT' && world().active) {
    folded = !folded
    refresh()
  }
  if (e.code === 'Escape') {
    if (world().paused) resume()
    else if (world().active) pause()
  } else if (world().active && /^Key[WASD]$/.test(e.code)) {
    advance()
    keys.add(e.code)
  }
})
window.addEventListener('keyup', (e) => {
  if (player.active) return player.keys.delete(e.code)
  if (legion.active) return legion.key(e, true)
  if (keys.has(e.code)) {
    advance()
    keys.delete(e.code)
  }
})
canvas.addEventListener('pointermove', (e) => {
  if (world().active) mouse = { x: e.clientX, y: e.clientY }
})
canvas.addEventListener('pointerdown', (e) => {
  if (world().relay || e.button !== 0 || !world().active) return
  advance()
  if (world().phase !== 'running') return
  mouse = { x: e.clientX, y: e.clientY }
  held = clicked = true
})
window.addEventListener('pointerup', (e) => {
  if (e.button === 0 && held) {
    advance()
    held = false
  }
})
window.addEventListener('pointercancel', clearInput)
window.addEventListener('blur', () => {
  if (player.active) return player.pause()
  if (legion.active) return legion.pause()
  if (finale.running) pauseFinal(true)
  else if (world().active) pause()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && player.active) return player.pause()
  if (document.hidden && legion.active) return legion.pause()
  if (document.hidden && finale.running) pauseFinal(true)
  else if (document.hidden && world().active) pause()
})
window.addEventListener('resize', resize)
function frame(now: number) {
  if (player.active) return player.frame(now)
  if (legion.active) return legion.frame(now)
  const m = world()
  audio.frame()
  const startCost = measuring ? performance.now() : 0
  m.advance(now, sample)
  if (measuring) meter.cpu = performance.now() - startCost
  if (finale.running) {
    if (finale.paused) return
    const result = finale.advance(now, settings.reduced)
    if (result === 'finish') {
      endFinal()
      return
    }
    if (result === 'pulse') audio.play({ type: 'detonate' })
  }
  if (
    (m.phase === 'won' && menu.hidden) ||
    (m.phase === 'rewind' && !m.paused) ||
    m.tick !== lastTick ||
    m.round !== lastRound ||
    m.prepLeft !== lastPrep
  )
    refresh()
}
let profile: ReturnType<typeof install> | undefined
function loop(now: number) {
  const prev = renderer.info.render.frame
  profile?.before()
  frame(now)
  profile?.after()
  if (settings.auto) {
    const running =
      !document.hidden &&
      !prefs.open &&
      !player.active &&
      (legion.active ? legion.playing && !legion.paused : world().active)
    if (!running) adaptive.reset()
    else if (
      prev !== renderer.info.render.frame &&
      adaptive.sample(now, 1000 / (legion.active && legion.size === 50 ? 30 : 60))
    )
      resize()
  }
  requestAnimationFrame(loop)
}
translate()
resize()
const launch = el('launch')
if (!launch.dataset.failed) launch.style.display = 'none'
if (measuring) profile = install(renderer, mission, legion, player, audio, arena, finale, refresh)
else
  void locker.init().then(() => {
    if (locker.db.data.legion) legion.open(locker.db.data.legion, false)
  })
requestAnimationFrame(loop)
