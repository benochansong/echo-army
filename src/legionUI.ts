import { drive, meter } from './profile'
const measuring = import.meta.env.MODE === 'measure'
import type * as T from 'three'
import { bastion } from './bastion'
import {
  Clock,
  Sortie,
  Soldier,
  assign,
  armor,
  assignment,
  final,
  forecast,
  form,
  indexFor,
  letters,
  rules as R,
  source,
  trace,
  windowAt,
  type BattleFilm,
  type Formation,
  type Size,
  type State,
  type Event,
} from './legion'
import { HZ, DURATION, START } from './rules'
import { progress } from './records'
import type { Library } from './storage'
import type { Sound } from './audio'
import './legion.css'

const en = {
  campaign: 'Campaign',
  legion: 'Legion',
  train: 'Record 15s',
  deploy: 'Launch',
  retry: 'Retry',
  again: 'Record again',
  apply: 'Confirm',
  cancel: 'Cancel',
  undo: 'Undo',
  all: 'Fill all squads',
  use: 'Assign',
  inherit: 'Squad default',
  records: 'Sources',
  units: 'Echoes',
  slot: 'Assignment',
  clear: 'Delete formation',
  erase: 'Delete this formation and its sources? Archived replays will stay.',
  route: 'Path · Hits at 2s / 7s',
  pause: 'Pause',
  resume: 'Resume',
  edit: 'Formation',
  replay: 'Replay',
  win: 'Bastion destroyed',
  lose: 'Attack failed',
  guide: 'Hold fire on the center tower when it opens at 2s and 7s.',
  lane: 'Stay in the gold lane · W/S advance or retreat · A/D ±0.5m',
  brief: 'Click towers to inspect squads. Shoot the reactor yourself at 10s.',
  warn: 'Commander targeted · Move sideways!',
  core: 'Fire at the reactor',
  inspect: 'Select squad',
  shots: 'Hits needed',
  best: 'Best',
  health: 'Commander',
  hits: 'Hits taken',
  tower: 'Tower',
  elapsed: 'Time',
  tick: 'Last tick',
  select: '1–5 Squad · Esc resume',
  over: 'Armor remaining',
  training: 'Training',
  pin: 'Favorite',
  none: 'One recording can drive all five squads. Aim north with the mouse and hold left click.',
  break: 'Barrage',
  stats: 'Damage · Accuracy',
  replace: 'Replace all assignments, including individual overrides?',
  legend: '│ Shot   ● Hit   × Blocked',
  volley: 'Fire now',
  input: 'WASD move · Mouse aim · Left click fire · Esc pause',
  failed: 'Death',
  timeout: 'Time expired',
  new: 'New',
  count: 'Ready',
  control: 'Commander',
  show: 'Expand',
  close: 'Collapse',
  path: 'Before → After',
  other: 'Other size',
  blocked: 'Shield',
  wall: 'Wall',
  miss: 'Miss',
  channel: 'Wrong tower',
  closed: 'Closed',
  spent: 'Destroyed',
}
const ko: typeof en = {
  campaign: '캠페인',
  legion: '군단',
  train: '15초 녹화',
  deploy: '출격',
  retry: '재도전',
  again: '다시 녹화',
  apply: '확정',
  cancel: '취소',
  undo: '되돌리기',
  all: '전체 편성',
  use: '배정',
  inherit: '분대 기본값 사용',
  records: '원본 기록',
  units: '배치 에코',
  slot: '배정 대상',
  clear: '편성 삭제',
  erase: '이 규모의 편성과 원본을 삭제할까요? 보관함의 리플레이는 유지됩니다.',
  route: '경로 · 2초 / 7초 예상 명중',
  pause: '정지',
  resume: '계속하기',
  edit: '편성',
  replay: '리플레이',
  win: '시간 요새 파괴',
  lose: '공략 실패',
  guide: '2초와 7초에 열리는 중앙 표적을 향해 연사를 유지하세요.',
  lane: '노란 통로 안에서 W/S 전후 이동 · A/D 좌우 0.5m 제한',
  brief: '포격 중에는 클릭으로 분대 점검 · 코어가 열리면 직접 사격',
  warn: '지휘관 조준 고정 · 옆으로 회피하세요!',
  core: '원자로를 직접 사격하세요',
  inspect: '분대 선택',
  shots: '필요 명중',
  best: '최고 기록',
  health: '지휘관',
  hits: '피격',
  tower: '방어탑',
  elapsed: '경과',
  tick: '마지막 틱',
  select: '1~5 분대 · Esc 복귀',
  over: '남은 장갑',
  training: '훈련장',
  pin: '즐겨찾기',
  none: '원본 하나로 다섯 분대를 편성합니다. 마우스로 북쪽을 조준하고 왼쪽 버튼을 누르세요.',
  break: '포격',
  stats: '피해 · 명중률',
  replace: '개별 지정을 포함한 모든 배정을 교체할까요?',
  legend: '│ 사격   ● 명중   × 차단',
  volley: '지금 사격',
  input: 'WASD 이동 · 마우스 조준 · 왼쪽 버튼 사격 · Esc 정지',
  failed: '지휘관 사망',
  timeout: '시간 초과',
  new: '신규',
  count: '준비',
  control: '지휘관',
  show: '펼치기',
  close: '접기',
  path: '교체 전 → 후',
  other: '다른 규모',
  blocked: '보호막',
  wall: '벽',
  miss: '빗나감',
  channel: '다른 채널',
  closed: '잠김',
  spent: '파괴됨',
}
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const sec = (t: number) => (t / HZ).toFixed(2) + 's'
const btn = (id: string, title: string, active = false) =>
  '<button id="lg' + id + '" class="' + (active ? 'hot' : '') + '">' + title + '</button>'
const count = (f: Formation) => new Set(f.slots.map((s) => assignment(f, s))).size
type Phase = 'home' | 'plan' | 'train' | 'fight' | 'result'
export class Legion {
  phase: Phase = 'home'
  size: Size = 30
  plan?: Formation
  private old?: Formation
  private proposal?: Formation
  private target = '*'
  private choice = 0
  private clock = new Clock(0)
  private soldier = new Soldier(true)
  private training: State[] = []
  private prep = 0
  paused = false
  private keys = new Set<string>()
  private down = false
  private click = false
  private mouse?: { x: number; y: number }
  battle?: Sortie
  private movie?: BattleFilm
  private group = -1
  private width = 0
  private height = 0
  private top = 0
  private stamp = -1
  private tick = -1
  private drawn = -1
  private stage = document.createElement('section')
  private nav = document.createElement('div')
  private finished = 0

  get active() {
    return this.phase !== 'home'
  }
  get playing() {
    return this.phase === 'train' || this.phase === 'fight'
  }
  get l() {
    return this.korean() ? ko : en
  }
  constructor(
    private renderer: T.WebGLRenderer,
    private audio: Sound,
    private db: Library,
    private korean: () => boolean,
    private back: () => void,
    private watch: (film: BattleFilm) => void,
    private options: () => void,
  ) {
    this.stage.id = 'legion'
    this.stage.hidden = true
    document.body.append(this.stage)
    this.nav.id = 'modeSwitch'
    el('home').append(this.nav)
    this.nav.onclick = (e) => {
      if ((e.target as HTMLElement).id === 'lgLegion') this.open(30)
    }
    this.stage.onclick = (e) =>
      this.action((e.target as HTMLElement).closest('button')?.id.slice(2) ?? '')
    this.stage.onchange = (e) => {
      const node = e.target as HTMLSelectElement
      if (node.id === 'lgTarget') {
        this.target = node.value
        this.layout()
      }
      if (node.id === 'lgSource') this.choice = Number(node.value)
    }
    const canvas = renderer.domElement
    canvas.addEventListener('pointermove', (e) => {
      if (this.playing && !this.paused) this.mouse = { x: e.clientX, y: e.clientY }
    })
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button || !this.playing || this.paused) return
      this.advance(performance.now())
      this.mouse = { x: e.clientX, y: e.clientY }
      this.down = this.click = true
    })
    window.addEventListener('pointerup', (e) => {
      if (!e.button && this.down) {
        this.advance(performance.now())
        this.down = false
      }
    })
    window.addEventListener('pointercancel', () => this.clear())
  }
  translate() {
    this.nav.innerHTML =
      btn('Current', this.l.campaign, true) + btn('Legion', this.l.legion + ' 30 / 50')
  }
  open(size: Size, save = true) {
    this.size = size
    this.old = undefined
    this.plan = this.db.data.formations?.find((f) => f.size === size)
    this.target = '*'
    this.choice = 0
    if (save) void this.db.formation(size)
    this.go('plan')
  }
  private clear() {
    this.keys.clear()
    this.down = this.click = false
    this.mouse = undefined
  }
  private go(p: Phase) {
    this.clear()
    this.audio.clear()
    this.phase = p
    if (p === 'fight') this.audio.play({ type: 'round' })
    this.paused = false
    this.proposal = undefined
    this.group = -1
    this.stage.hidden = !this.active
    if (!this.active) this.stage.replaceChildren()
    document.body.classList.toggle('legion', this.active)
    if (!this.active) {
      this.renderer.domElement.classList.remove('aiming')
      bastion.setPlan()
      this.movie = undefined
      this.battle = undefined
      this.back()
      return
    }
    this.clock = new Clock(performance.now())
    if (p === 'train') {
      this.training = []
      this.soldier = new Soldier(true)
      this.prep = 3 * HZ
    }
    if (p === 'fight') {
      this.movie = undefined
      this.battle = new Sortie(this.plan!)
    }
    this.layout()
    this.frame(performance.now())
  }
  private pool() {
    const list = this.plan?.sources.slice() ?? []
    for (const f of this.db.data.formations ?? [])
      if (f.size !== this.size)
        for (const s of f.sources) if (!list.some((a) => a.id === s.id)) list.push(s)
    return list
  }
  private async action(id: string) {
    const f = this.plan,
      l = this.l
    if (!id) return
    this.audio.start()
    if (id === 'Campaign') {
      await this.db.wait()
      if (this.db.failed && !confirm(el('commitState').textContent + '?')) return
      await this.db.formation()
      this.go('home')
    }
    if (id === '30' || id === '50') {
      await this.db.wait()
      this.open(+id as Size)
    }
    if (id === 'Train') this.go('train')
    if (id === 'Cancel') this.go('plan')
    if (id === 'Launch' && f) this.go('fight')
    if (id === 'Settings') this.options()
    if (id === 'Pause') this.pause(!this.paused)
    if (id === 'Edit') this.go('plan')
    if (id === 'Clear' && confirm(l.erase)) {
      this.plan = this.old = undefined
      this.target = '*'
      await this.db.formation(this.size, undefined, true)
      this.go('plan')
    }
    if (id === 'Undo' && this.old) {
      this.plan = this.old
      this.old = undefined
      this.choice = 0
      void this.db.formation(this.size, this.plan)
      this.go('plan')
    }
    if (id === 'Assign' || id === 'Default') {
      const s = this.pool()[this.choice]
      this.proposal = f
        ? assign(f, this.target, id === 'Assign' ? s : undefined)
        : form(this.size, s)
      this.layout()
    }
    if (id === 'Apply' && this.proposal) {
      if (f && this.target === '*' && !confirm(l.replace)) return
      this.old = f
      this.plan = this.proposal
      this.choice = 0
      void this.db.formation(this.size, this.plan)
      this.go('plan')
    }
    if (id === 'Watch' && this.movie) this.watch(this.movie)
    if (id === 'Pin' && this.movie) {
      await this.db.wait()
      await this.db.favorite(this.movie.attemptId)
      this.layout()
    }
    if (id.startsWith('Fix')) {
      this.target = letters[Number(id.slice(3))]
      this.go('plan')
    }
    if (id.startsWith('Group')) {
      const i = Number(id.slice(5))
      this.group = this.group === i ? -1 : i
      if (this.battle) this.battle.selected = this.group
      this.layout()
    }
  }
  key(e: KeyboardEvent, up = false) {
    if (up) {
      if (this.keys.has(e.code)) {
        this.advance(performance.now())
        this.keys.delete(e.code)
      }
      return
    }
    if (e.repeat) return
    if (e.code === 'Escape') {
      if (this.playing) this.pause(!this.paused)
      else if (this.proposal) this.go('plan')
      else if (this.phase === 'result') this.go('plan')
      else void this.action('Campaign')
    } else if (this.phase === 'fight' && this.paused && /^Digit[1-5]$/.test(e.code))
      void this.action('Group' + (+e.code.slice(-1) - 1))
    else if (this.playing && !this.paused && /^Key[WASD]$/.test(e.code)) {
      this.advance(performance.now())
      this.keys.add(e.code)
    }
  }
  pause(value = true) {
    if (!this.playing || this.paused === value) return
    if (value) this.advance(performance.now())
    if (!this.playing) return
    this.paused = value
    this.clear()
    this.audio.clear()
    this.clock.resume(performance.now())
    this.layout()
  }
  private preview(f: Formation) {
    const l = this.l,
      paths = forecast(f),
      need = armor(f.size) / R.damage
    const before = this.proposal && this.plan ? forecast(this.plan) : undefined
    const slot = f.slots.findIndex((s) => s.id === this.target)
    const list = paths.totals
      .map(
        (pair, i) =>
          '<div class="' +
          (Math.min(...pair) < need ? 'short' : '') +
          '"><b>' +
          letters[i] +
          '</b> ' +
          (before ? before.totals[i].join('/') + ' → ' : '') +
          pair.join('/') +
          ' <small> / ' +
          need +
          '</small></div>',
      )
      .join('')
    return (
      '<p>' +
      l.records +
      ' ' +
      count(f) +
      ' · ' +
      l.units +
      ' ' +
      f.size +
      '</p><small>' +
      l.route +
      '</small><canvas id="lgMap" width="570" height="140"></canvas><div class="groupTotals">' +
      list +
      '</div>' +
      (slot < 0
        ? ''
        : '<p>' +
          this.target +
          ' · ' +
          (before ? before.hits[slot].join('/') + ' → ' : '') +
          paths.hits[slot].join('/') +
          '</p>')
    )
  }
  layout() {
    if (!this.active) return
    const l = this.l,
      f = this.proposal ?? this.plan
    this.stamp = this.tick = this.drawn = -1
    const title = '<strong>BASTION　/　' + l.legion + ' ' + this.size + '</strong>'
    const campaign = btn('Campaign', l.campaign)
    let html = ''
    if (this.phase === 'plan') {
      const best = progress(this.db.data, indexFor(this.size)).best,
        list = this.pool()
      const pool = list
        .map(
          (s, i) =>
            '<option value="' +
            i +
            '">' +
            (this.plan?.sources.includes(s) ? '#' + (i + 1) : l.other) +
            ' · ' +
            s.id.slice(0, 6) +
            '</option>',
        )
        .join('')
      html =
        '<div class="lgHead">' +
        campaign +
        btn('30', l.legion + ' 30', this.size === 30) +
        btn('50', l.legion + ' 50', this.size === 50) +
        title +
        '</div><article class="formation"><h3>' +
        l.edit +
        '</h3><small>' +
        l.best +
        ' · ' +
        (best ? sec(best.ticks) + ' / ⚡ ' + best.impacts : '—') +
        '</small>'
      html += f ? this.preview(f) : '<p>' + l.none + '</p><p>' + l.guide + '</p>'
      if (this.proposal)
        html +=
          '<p>' +
          l.path +
          ' · ' +
          this.target +
          '</p>' +
          btn('Cancel', l.cancel) +
          btn('Apply', this.plan ? l.apply : l.all, true)
      else {
        if (f)
          html +=
            '<label>' +
            l.slot +
            '<select id="lgTarget"><option value="*">' +
            l.all +
            '</option>' +
            [...letters, ...f.slots.map((s) => s.id)]
              .map((k) => '<option>' + k + '</option>')
              .join('') +
            '</select></label>'
        if (pool) html += '<select id="lgSource">' + pool + '</select>' + btn('Assign', l.use)
        if (this.target.length > 1 && f) html += btn('Default', l.inherit)
        html +=
          btn('Train', f ? l.again : l.train, !f) +
          (this.old ? btn('Undo', l.undo) : '') +
          (f ? btn('Clear', l.clear) + btn('Launch', l.deploy, true) : '')
      }
      html += '</article><div class="lgFoot">' + l.input + '<br>' + l.brief + '</div>'
    } else if (this.phase === 'result') {
      const b = this.movie!,
        win = b.endReason === 'VICTORY',
        last = b.frames[b.lastTick]
      html =
        '<article class="lgResult"><h3>' +
        (win ? l.win : l.lose) +
        '</h3><p>' +
        l.units +
        ' ' +
        this.size +
        ' · ' +
        l.records +
        ' ' +
        count(b.plan) +
        ' · ' +
        l.hits +
        ' ' +
        (R.hp - last.hp) / R.impact +
        ' · ' +
        l.tick +
        ' ' +
        b.lastTick +
        ' / ' +
        sec(b.duration) +
        '</p>'
      if (!win)
        html +=
          '<p class="short">' +
          (b.endReason === 'ARMOR' ? l.over : b.endReason === 'DEATH' ? l.failed : l.timeout) +
          '</p>'
      html +=
        '<table><thead><tr><th>' +
        l.tower +
        '</th><th>Ⅰ ' +
        l.stats +
        '</th><th>Ⅱ ' +
        l.stats +
        '</th><th>' +
        l.over +
        ' / ' +
        l.shots +
        '</th></tr></thead><tbody>' +
        b.groups
          .map(
            (g, i) =>
              '<tr><td>' +
              btn('Fix' + i, letters[i] + ' · ' + l.edit) +
              '</td>' +
              g
                .map(
                  (r) =>
                    '<td>' +
                    r.damage +
                    ' · ' +
                    (r.shots ? Math.round((100 * r.hits) / r.shots) + '%' : '—') +
                    '</td>',
                )
                .join('') +
              '<td class="' +
              (last.towers[i] ? 'short' : '') +
              '">' +
              last.towers[i] +
              ' / ' +
              Math.ceil(last.towers[i] / R.damage) +
              '</td></tr>',
          )
          .join('') +
        '</tbody></table>'
      html +=
        btn('Watch', l.replay) +
        btn(
          'Pin',
          (this.db.data.index.find((e) => e.id === b.attemptId)?.favorite ? '★ ' : '☆ ') + l.pin,
        ) +
        btn('Edit', l.edit) +
        btn('Launch', l.retry, true) +
        campaign +
        '</article>'
    } else {
      html =
        '<div class="lgHead">' +
        title +
        '<b id="lgTime"></b><span id="lgNext"></span>' +
        btn('Pause', this.paused ? l.resume : l.pause) +
        (this.phase === 'train' ? btn('Cancel', l.cancel) : '') +
        '</div><div id="lgMeters">' +
        [...letters]
          .map((k, i) => '<button id="lgGroup' + i + '">' + k + ' <span></span></button>')
          .join('') +
        '</div><div id="lgAlert"></div><div class="lgFoot"><div id="lgHealth"></div><canvas id="lgTimeline"></canvas></div><div id="lgTags">' +
        Array.from({ length: 11 }, () => '<i></i>').join('') +
        '</div>'
      if (this.paused)
        html +=
          '<div id="lgPaused">' +
          btn('Settings', '⚙') +
          (this.phase === 'fight'
            ? l.select + btn('Edit', l.edit) + btn('Launch', l.retry)
            : l.training) +
          btn('Continue', l.resume, true) +
          '</div>'
    }
    this.stage.innerHTML = html
    this.renderer.domElement.classList.toggle('aiming', this.playing && !this.paused)
    if (el('lgTarget')) el<HTMLSelectElement>('lgTarget').value = this.target
    if (el('lgSource')) el<HTMLSelectElement>('lgSource').value = String(this.choice)
    if (el('lgContinue')) el('lgContinue').onclick = () => this.pause(false)
    if (el('lgMap') && f) this.paths(f)
    this.top = this.phase === 'plan' ? 74 : 110
    this.width = innerWidth - (this.phase === 'plan' ? 342 : 0)
    this.height = innerHeight - this.top - (this.phase === 'plan' ? 80 : this.group < 0 ? 128 : 194)
    bastion.map(this.width / this.height)
    bastion.setPlan(this.phase === 'train' ? undefined : f)
    if (this.paused) {
      const frames = this.phase === 'train' ? this.training : this.battle!.frames
      this.hud(frames, Math.max(0, frames.length - 1))
    }
  }
  private paths(f: Formation) {
    const c = el<HTMLCanvasElement>('lgMap').getContext('2d')!
    const draw = (plan: Formation, col: string) => {
      c.strokeStyle = col
      c.lineWidth = 3
      for (const s of plan.slots) {
        if (this.target !== '*' && this.target !== letters[s.g] && this.target !== s.id) continue
        const p = plan.sources.find((a) => a.id === assignment(plan, s))!
        c.beginPath()
        for (const a of p.poses) c.lineTo(285 + (s.x + a.x) * 14, 12 + (a.z + s.z) * 11)
        c.stroke()
        const last = p.poses[899]
        c.fillStyle = col
        c.fillRect(282 + (s.x + last.x) * 14, 9 + (last.z + s.z) * 11, 6, 6)
      }
    }
    if (this.plan && this.proposal) draw(this.plan, '#ffcc55')
    draw(f, '#48efe0')
  }

  private tickInput() {
    if (measuring) return drive(this.battle!.tick)
    const m = this.mouse,
      k = this.keys
    const aim = m
      ? bastion.aim(
          m.x,
          m.y,
          this.renderer.domElement.getBoundingClientRect(),
          this.top,
          this.height,
        )
      : null
    const input = {
      aim,
      x: +k.has('KeyD') - +k.has('KeyA'),
      z: +k.has('KeyS') - +k.has('KeyW'),
      fire: this.down || this.click,
    }
    this.click = false
    return input
  }
  private sounds(events: Event[]) {
    if (!events.length) return
    this.audio.frame()
    for (const e of events)
      if (e.type !== 'shot')
        this.audio.play(e, e.type === 'break' ? (e.part - 2) * 0.36 : undefined)
    for (const e of events)
      if (e.type === 'shot')
        this.audio.play(
          e,
          e.shot.origin.x / 22,
          e.shot.actor ? 'g' + Math.floor(((e.shot.actor - 1) * 5) / this.size) : undefined,
          e.shot.actor ? this.audio.volleySize(events, this.size, e.shot.actor) : 1,
        )
  }
  private advance(now: number) {
    if (!this.playing || this.paused) return
    this.clock.advance(now, () => {
      if (this.phase === 'train') {
        if (this.prep > 0) {
          this.prep--
          this.click = false
          return true
        }
        const t = this.training.length,
          p = this.soldier.step(t, this.tickInput()),
          events: Event[] = []
        if (p.fired) {
          const { target, d } = trace(p)
          events.push({
            tick: t,
            key: t + '/0',
            type: 'shot',
            shot: {
              personal: true,
              actor: 0,
              origin: p,
              distance: d,
              hit: target === 2 ? 'core' : 'miss',
              point: { x: p.x + p.dx * d, z: p.z + p.dz * d },
            },
          })
          this.sounds(events)
        }
        this.training.push({
          p,
          events,
          core: 100,
          hp: 100,
          towers: Array(5).fill(armor(this.size)),
        })
        if (this.training.length === DURATION) {
          const s = source(this.training.map((a) => a.p)),
            candidate = this.plan ? assign(this.plan, this.target, s) : form(this.size, s)
          this.go('plan')
          this.proposal = candidate
          this.layout()
          return false
        }
      } else {
        const b = this.battle!
        b.step(this.tickInput())
        this.sounds(b.frames[b.tick - 1].events)
        if (this.group !== b.selected) {
          this.group = b.selected
          this.layout()
        }
        if (b.end) {
          this.movie = b.film()
          this.finished = now
          this.ended = false
          if (!measuring) void this.db.sortie(this.movie)
          this.go('result')
          this.audio.play({ type: b.end === 'VICTORY' ? 'won' : 'lost' })
          return false
        }
      }
      return true
    })
  }
  private chart(frames: State[], t: number) {
    const canvas = el<HTMLCanvasElement>('lgTimeline'),
      c = canvas.getContext('2d')!
    const d = devicePixelRatio,
      w = canvas.clientWidth,
      n = this.group < 0 ? 6 : this.size / 5 + 1,
      h = canvas.clientHeight
    if (this.drawn < 0 || this.drawn > t) {
      canvas.width = w * d
      canvas.height = h * d
      c.scale(d, d)
      c.font = '10px Inter'
      c.fillStyle = '#a7c9dd'
      for (let i = 0; i < n; i++)
        c.fillText(
          i === 0
            ? '◆'
            : this.group < 0
              ? letters[i - 1]
              : this.plan!.slots[(this.group * this.size) / 5 + i - 1].id,
          0,
          ((i + 0.77) * h) / n,
        )
      c.fillStyle = '#124053'
      for (const [a, b] of R.windows)
        c.fillRect(35 + (a * (w - 36)) / DURATION, 0, ((b - a) * (w - 36)) / DURATION, h)
      this.drawn = -1
    }
    for (let j = this.drawn + 1; j <= t; j++)
      for (const e of frames[j]?.events ?? []) {
        if (e.type !== 'shot') continue
        const actor = e.shot.actor - 1,
          g = Math.floor((actor * 5) / this.size)
        if (actor >= 0 && this.group >= 0 && g !== this.group) continue
        const row = actor < 0 ? 0 : this.group < 0 ? 1 + g : 1 + (actor % (this.size / 5)),
          x = 35 + (j * (w - 36)) / DURATION,
          y = ((row + 0.5) * h) / n
        c.fillStyle = actor < 0 ? '#ffdd51' : e.shot.damage ? '#5affec' : '#ee9c71'
        if (e.shot.damage) {
          c.beginPath()
          c.arc(x, y, 2.4, 0, 7)
          c.fill()
        } else if (e.shot.hit === 'miss') c.fillRect(x, y - 3, 1, 6)
        else c.fillText('×', x - 2, y + 3)
      }
    this.drawn = t
    canvas.style.setProperty('--cursor', 35 + (t * (w - 36)) / DURATION + 'px')
  }
  private hud(frames: State[], t: number) {
    const a = frames[t],
      l = this.l,
      train = this.phase === 'train',
      w = windowAt(t),
      max = armor(this.size)
    const write = (node: Element, value: string) => {
      if (node.textContent !== value) node.textContent = value
    }
    el('lgTime').textContent =
      this.prep && train ? l.count + ' ' + Math.ceil(this.prep / HZ) : sec(t) + ' / 15s'
    const next = R.windows.find((v) => t < v[1])
    el('lgNext').textContent = !next
      ? train
        ? l.training
        : l.core
      : (w >= 0 ? l.volley : l.break) + ' · ' + sec(next[w >= 0 ? 1 : 0] - t)
    write(
      el('lgAlert'),
      a?.warning
        ? '⚠ ' + l.warn + ' ' + sec(a.warning.at - t)
        : train
          ? l.guide
          : t >= final
            ? l.core
            : l.brief,
    )
    el('lgAlert').classList.toggle('danger', !!a?.warning)
    for (let i = 0; i < 5; i++) {
      const node = el('lgGroup' + i),
        hp = a?.towers[i] ?? max
      write(node.querySelector('span')!, (hp || '✓') + ' / ' + max)
      node.style.setProperty('--hp', (100 * hp) / max + '%')
      node.classList.toggle('hot', this.group === i)
    }
    const g = this.group
    let info = ''
    if (g >= 0 && !train && a) {
      const e = a.events.find(
        (e) =>
          e.type === 'shot' &&
          e.shot.actor > 0 &&
          Math.floor(((e.shot.actor - 1) * 5) / this.size) === g,
      )
      info =
        letters[g] +
        ' · ' +
        l.shots +
        ' ' +
        Math.ceil(a.towers[g] / R.damage) +
        ' · ' +
        (e?.result && e.result !== 'hit'
          ? e.result === 'shield'
            ? l.blocked
            : l[e.result]
          : l.legend)
    }
    write(
      el('lgHealth'),
      train
        ? l.lane
        : l.health +
            ' HP ' +
            (a?.hp ?? 100) +
            '　◈ ' +
            (a?.core ?? 100) +
            '　' +
            (info || l.inspect + ' · ' + l.legend),
    )
    this.chart(frames, t)
    const tags = el('lgTags').children
    for (let i = 0; i < tags.length; i++) {
      const node = tags[i] as HTMLElement,
        index = (g * this.size) / 5 + i - 1,
        s = this.plan?.slots[index]
      const hide = i > 0 && (train || g < 0 || i > this.size / 5)
      if (node.hidden !== hide) node.hidden = hide
      if (node.hidden) continue
      const p = i ? this.battle!.paths[index][t] : (a?.p ?? (train ? START : { x: 0, z: 12 }))
      const v = bastion.project(p.x + (i ? s!.x : 0), p.z + (i ? s!.z : 0), i ? 1.85 : 2.52)
      node.style.left = ((v.x + 1) * this.width) / 2 + 'px'
      node.style.top = this.top + ((1 - v.y) * this.height) / 2 + 'px'
      write(node, i ? s!.id : '▼')
    }
  }
  frame(now: number) {
    this.audio.frame()
    const before = measuring ? performance.now() : 0
    this.advance(now)
    if (measuring) meter.cpu = performance.now() - before
    if (!this.active) return
    const drill = this.phase === 'train',
      plan = this.phase === 'plan',
      result = this.phase === 'result'
    const frames = drill ? this.training : plan ? [] : this.battle!.frames,
      t = plan ? Math.floor((now * HZ) / 1000) % DURATION : Math.max(0, frames.length - 1)
    const end =
      result && this.movie?.endReason === 'VICTORY' ? Math.min(1, (now - this.finished) / 650) : 0
    if (t === this.tick && this.stamp === this.prep && (!end || (end >= 1 && this.ended))) return
    this.ended = end >= 1
    this.tick = t
    this.stamp = this.prep
    const r = this.renderer,
      x = 0,
      y = innerHeight - this.top - this.height
    r.clear()
    r.setViewport(x, y, this.width, this.height)
    r.setScissor(x, y, this.width, this.height)
    r.setScissorTest(true)
    bastion.render(
      r,
      bastion.map(this.width / this.height),
      t,
      frames,
      this.group,
      drill ? (frames[t]?.p ?? START) : undefined,
      end,
    )
    r.setScissorTest(false)
    r.setViewport(0, 0, innerWidth, innerHeight)
    if (this.playing) this.hud(frames, t)
  }
  private ended = false
}
