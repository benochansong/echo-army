import type { Movie as Film } from './legion'
import { Library, errorCode } from './storage'
import {
  blank,
  decode,
  encode,
  limit,
  names,
  progress,
  resumeData,
  type Preferences,
  type Checkpoint,
  type Listing,
  type Backup,
} from './records'
import './library.css'
import { en, ko } from './archiveText'
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const button = (id: string, label: string) => '<button id="' + id + '">' + label + '</button>'
const time = (tick: number) => (tick / 60).toFixed(2) + 's'
const bytes = (n: number) => (n / 1048576).toFixed(2) + ' MiB'
function missing(count: number, films: readonly Film[]) {
  return Array.from({ length: count }, (_, i) => i + 1)
    .filter((i) => !films.some((f) => f.roundId === i))
    .join(', ')
}
export class Locker {
  db = new Library(() => this.paint())
  dialog = document.createElement('dialog')
  private returning?: HTMLElement
  private archived = false
  private listingFocus?: HTMLElement
  private scroll = 0
  loaded = false
  constructor(
    private prefs: () => Preferences,
    private restore: (s: Preferences) => void,
    private begin: (mode: number, data: ReturnType<typeof resumeData>) => void,
    private play: (films: readonly Film[]) => void,
    private resultId: () => string,
  ) {
    this.dialog.id = 'locker'
    document.body.append(this.dialog)
    get('home').insertAdjacentHTML('beforeend', '<aside id="library"></aside>')
    document.body.insertAdjacentHTML('beforeend', '<div id="commitState" role="status"></div>')
    this.dialog.onclose = () => {
      if (!this.archived) (this.returning?.isConnected ? this.returning : get('options')).focus()
    }
    for (const el of document.querySelectorAll<HTMLButtonElement>(
      '#start,#missions button,#lang,#audio,#options',
    ))
      el.disabled = true
  }
  get t() {
    return this.prefs().lang === 'ko' ? ko : en
  }
  get selected() {
    return this.prefs().selected
  }
  get cp() {
    return this.db.data.checkpoints.find((e) => e.mode === this.selected)
  }
  async init() {
    await this.db.init()
    const prefs = this.db.data.settings
    if (prefs) this.restore(prefs)
    this.loaded = true
    for (const el of document.querySelectorAll<HTMLButtonElement>(
      '#start,#missions button,#lang,#audio,#options',
    ))
      el.disabled = false
    this.paint()
  }
  savePrefs() {
    if (this.loaded) void this.db.settings(this.prefs())
  }
  private desc(e: Checkpoint) {
    return (
      names[e.mode] +
      ' · ' +
      (this.prefs().lang === 'ko'
        ? e.round + '회차 · 에코 ' + e.tapes.length + '명'
        : this.t.loop + ' ' + e.round + ' · ' + this.t.echoes + ' ' + e.tapes.length)
    )
  }
  async allow(mode?: number) {
    await this.db.wait()
    if (
      this.db.failed &&
      !['memory', 'denied', 'version', 'corrupt'].includes(this.db.status) &&
      !this.db.temporary &&
      !confirm(this.t.allow)
    )
      return false
    const cp = this.db.data.checkpoints.find((e) => e.mode === mode)
    return !cp || confirm(this.desc(cp) + '\n' + this.t.replace)
  }
  private status() {
    const db = this.db,
      l = this.t,
      node = get('commitState')
    node.textContent = db.status === 'ready' ? '' : l[db.status as keyof typeof en]
    node.hidden = !node.textContent
    node.classList.toggle('error', db.failed)
    if (db.failed) {
      node.insertAdjacentHTML(
        'beforeend',
        button(
          'retrySave',
          db.status === 'conflict' || db.status === 'memory' ? l.reload : l.retry,
        ),
      )
      get('retrySave').onclick = () =>
        db.status === 'conflict' || db.status === 'memory' ? location.reload() : void db.retry()
      if (!db.temporary && db.status !== 'partial') {
        node.insertAdjacentHTML('beforeend', button('memoryOnly', l.temp))
        get('memoryOnly').onclick = () => db.transient()
      }
    }
  }
  paint() {
    this.status()
    if (!this.loaded) return
    const l = this.t,
      c = this.db.data
    const favorite = get('pinResult'),
      entry = c.index.find((e) => e.id === this.resultId())
    if (favorite) {
      favorite.textContent = (entry?.favorite ? '★ ' : '☆ ') + l.favorite
      ;(favorite as HTMLButtonElement).disabled = !entry
    }
    const list = get('library')
    if (get('home').hidden) return
    const latest = [...c.checkpoints].sort((a, b) => b.date - a.date)[0]
    const selected = this.cp
    list.innerHTML =
      button('openArchive', l.archive + '  ·  ' + c.index.length) +
      (selected ? button('continue', l.resume + ' · ' + this.desc(selected)) : '') +
      (latest && latest !== selected
        ? button('latest', l.latest + ' · ' + this.desc(latest))
        : '') +
      '<small>' +
      l.notice +
      '<br>' +
      l.rank +
      '</small>'
    get('openArchive').onclick = () => this.library()
    if (selected) get('continue').onclick = () => this.prepare(selected)
    if (latest && latest !== selected) get('latest').onclick = () => this.prepare(latest)
    get('missions')
      .querySelectorAll('button')
      .forEach((node, i) => {
        const { best, wins, losses } = progress(c, i)
        node.dataset.score =
          i === 0 && !best && !losses && !c.checkpoints.length
            ? l.recommended
            : (best ? '✓ ' : '') +
              wins +
              ' ' +
              l.win +
              ' · ' +
              (best ? best.round + ' / ' + time(best.ticks) : '—') +
              (c.checkpoints.some((x) => x.mode === i) ? ' ▸' : '')
        node.title = node.dataset.score + ' · ' + losses + ' ' + l.loss + ' · ' + l.rank
      })
  }
  private show(title: string, html: string) {
    if (!this.dialog.open) this.returning = document.activeElement as HTMLElement
    this.dialog.innerHTML =
      '<div class="shelf"><strong>' +
      title +
      '</strong>' +
      button('closeShelf', this.t.back) +
      '</div>' +
      html +
      '<p id="issue" role="alert"></p>'
    get('closeShelf').onclick = () => this.dialog.close()
    if (!this.dialog.open) this.dialog.showModal()
    this.dialog.scrollTop = 0
    get('closeShelf').focus()
  }
  private issue(err: unknown) {
    const code = err instanceof Error ? err.message : ''
    get('issue').textContent =
      code === 'size'
        ? this.t.size
        : code === 'version'
          ? this.t.version
          : code === 'conflict'
            ? this.t.conflict
            : errorCode(err) === 'quota'
              ? this.t.quota
              : this.t.bad
  }
  private async prepare(cp: Checkpoint) {
    const l = this.t
    this.show(
      l.resume,
      '<h3>' +
        this.desc(cp) +
        '</h3><p>' +
        l.notice +
        '</p><p>' +
        l.risk +
        '</p>' +
        cp.tapes
          .map(
            (t) =>
              '<p>E' +
              t.slot +
              '　' +
              time(t.end === 'DEATH' ? t.poses.length - 1 : t.poses.length) +
              '　' +
              t.poses.filter((p) => p.fired).length +
              ' × ◎</p>',
          )
          .join('') +
        button('resumeLoop', l.start) +
        button('abandon', l.abandon),
    )
    const btn = get<HTMLButtonElement>('resumeLoop')
    btn.disabled = true
    get('abandon').onclick = async () => {
      if (!confirm(this.desc(cp) + '\n' + l.abandonInfo)) return
      await this.db.change((c) => {
        c.checkpoints = c.checkpoints.filter((r) => r.id !== cp.id)
      })
      this.dialog.close()
    }
    try {
      const films = await this.db.read(cp.id, cp.mode, cp.refs)
      if (!btn.isConnected) return
      if (films.length < cp.tapes.length)
        get('issue').textContent = l.missing + ' · ' + missing(cp.tapes.length, films)
      btn.disabled = false
      btn.onclick = () => {
        this.dialog.close()
        this.begin(cp.mode, resumeData(cp, films))
      }
    } catch (e) {
      this.issue(e)
    }
  }
  private library() {
    const l = this.t
    this.show(
      l.archive,
      '<div class="shelf"><select id="filterMode"><option value="-1">' +
        l.all +
        '</option>' +
        names.map((n, i) => '<option value="' + i + '">' + n + '</option>').join('') +
        '</select><select id="filterResult"><option value="-1">' +
        l.any +
        '</option><option value="1">' +
        l.won +
        '</option><option value="0">' +
        l.failed +
        '</option></select><label><input type="checkbox" id="stars"> ' +
        l.stars +
        '</label></div><p>' +
        l.rank +
        '</p><div id="listings"></div>',
    )
    const mode = get<HTMLSelectElement>('filterMode'),
      result = get<HTMLSelectElement>('filterResult'),
      star = get<HTMLInputElement>('stars')
    const render = () => {
      const rows = this.db.data.index
        .filter(
          (e) =>
            (+mode.value < 0 || +mode.value === e.mode) &&
            (+result.value < 0 || +result.value === +e.won) &&
            (!star.checked || e.favorite),
        )
        .sort((a, b) => b.date - a.date)
      const root = get('listings')
      root.replaceChildren()
      if (!rows.length) root.textContent = l.empty
      rows.forEach((e) => {
        const row = document.createElement('div')
        row.className = 'shelf record'
        row.innerHTML =
          '<div><b>' +
          names[e.mode] +
          '　' +
          (e.won ? l.won : l.failed) +
          '</b><p>' +
          new Date(e.date).toLocaleString(this.prefs().lang) +
          ' · ' +
          (e.mode >= 6 ? '⚡ ' + e.impacts + ' ·' : l.loop + ' ' + e.round + ' · ' + l.detail) +
          ' ' +
          time(e.ticks) +
          '</p>' +
          (e.refs.length < e.round
            ? l.missing +
              ' · ' +
              Array.from({ length: e.round }, (_, i) => i + 1)
                .filter((i) => !e.refs.includes(i))
                .join(', ')
            : '') +
          '</div><button>' +
          l.play +
          '</button><button>' +
          (e.favorite ? '★ ' : '☆ ') +
          l.favorite +
          '</button><button>' +
          l.remove +
          '</button>'
        root.append(row)
        const [play, pin, del] = row.querySelectorAll('button')
        play.disabled = !e.refs.length
        play.onclick = () => this.watch(e, play)
        pin.onclick = async () => {
          await this.db.favorite(e.id)
          render()
          mode.focus({ preventScroll: true })
        }
        del.onclick = async () => {
          if (
            !confirm(
              names[e.mode] + ' · ' + new Date(e.date).toLocaleString() + '\n' + l.removeInfo,
            ) ||
            (e.favorite && !confirm(l.protect))
          )
            return
          await this.db.remove(e)
          render()
          mode.focus({ preventScroll: true })
        }
      })
    }
    mode.onchange = result.onchange = star.onchange = render
    render()
  }
  private async watch(e: Listing, node: HTMLElement) {
    try {
      const films = await this.db.read(e.id, e.mode, e.refs)
      if (!node.isConnected || !this.dialog.open) return
      if (films.length < e.round) {
        const warn = this.t.missing + ' · ' + missing(e.round, films)
        get('issue').textContent = warn
        if (!films.length || !confirm(warn + '\n' + this.t.play + '?')) return
      }
      this.listingFocus = node
      this.scroll = this.dialog.scrollTop
      this.archived = true
      this.dialog.close()
      this.play(films)
    } catch (err) {
      this.issue(err)
    }
  }
  returnFromReplay() {
    if (!this.archived) return
    this.archived = false
    this.dialog.showModal()
    this.dialog.scrollTop = this.scroll
    this.listingFocus?.focus({ preventScroll: true })
  }
  manage() {
    const l = this.t
    this.show(
      l.manage,
      '<p>' +
        l.help +
        ' ' +
        l.risk +
        '</p><p id="usage"></p><p>' +
        l.scope +
        '</p><label><input type="checkbox" id="includeFilms"> ' +
        l.include +
        '</label><p id="estimate"></p>' +
        button('exportBackup', l.export) +
        button('importBackup', l.import) +
        '<input id="backupFile" type="file" accept=".json" hidden><div id="preview"></div><hr>' +
        button('resetPrefs', l.reset) +
        button('erase', l.erase) +
        '<p>' +
        l.clear +
        '</p>',
    )
    const usage = get('usage'),
      include = get<HTMLInputElement>('includeFilms'),
      size = get('estimate')
    void navigator.storage
      ?.estimate?.()
      .then((e) => {
        if (e.usage !== undefined && e.quota)
          usage.textContent = l.estimate + ' · ' + bytes(e.usage) + ' / ' + bytes(e.quota)
      })
      .catch(() => {})
    const estimate = () => {
      const c = this.db.data
      const n =
        new Blob([JSON.stringify(c)]).size +
        c.checkpoints.reduce((s, e) => s + e.refs.length * 750000, 0) +
        (include.checked ? c.index.reduce((s, e) => s + e.bytes, 0) : 0)
      size.textContent = '≈ ' + bytes(n) + ' / 64 MiB'
    }
    include.onchange = estimate
    estimate()
    const download = async () => {
      try {
        const data = await this.db.backup(include.checked)
        data.catalog.settings ??= this.prefs()
        const blob = encode(data)
        size.textContent = bytes(blob.size)
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = 'ECHO_ARMY_Backup_' + new Date().toISOString().slice(0, 10) + '.json'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      } catch (e) {
        this.issue(e)
      }
    }
    get('exportBackup').onclick = download
    const file = get<HTMLInputElement>('backupFile')
    get('importBackup').onclick = () => file.click()
    file.onchange = async () => {
      const item = file.files?.[0]
      if (!item) return
      file.value = ''
      get('issue').textContent = ''
      const preview = get('preview')
      preview.replaceChildren()
      try {
        if (item.size > limit) throw new Error('size')
        const b = decode(await item.text())
        if (preview.isConnected) this.preview(b, item.name)
      } catch (e) {
        this.issue(e)
      }
    }
    get('resetPrefs').onclick = async () => {
      if (!confirm(l.reset + '?')) return
      await this.db.change((c) => {
        delete c.settings
      })
      if (!this.db.failed) location.reload()
    }
    get('erase').onclick = () => {
      const preview = get('preview')
      preview.innerHTML =
        '<p>' +
        l.eraseWarning +
        '</p>' +
        button('downloadFirst', l.export) +
        button('confirmErase', l.erase) +
        button('cancelErase', l.cancel)
      get('cancelErase').onclick = () => {
        preview.replaceChildren()
        get('erase').focus()
      }
      get('downloadFirst').onclick = async () => {
        include.checked = true
        await download()
      }
      get('confirmErase').onclick = async () => {
        if (!confirm(l.sure)) return
        await this.db.change(
          (c) => {
            delete c.settings
            delete c.legion
            delete c.formations
            Object.assign(c, blank())
          },
          [],
          false,
          true,
        )
        if (!this.db.failed) location.reload()
      }
    }
  }
  private preview(b: Backup, name: string) {
    const l = this.t,
      c = b.catalog,
      old = this.db.data,
      preview = get('preview')
    const collisions = c.checkpoints
      .filter((e) => old.checkpoints.some((o) => o.mode === e.mode))
      .map((e) => names[e.mode])
    for (const f of c.formations ?? [])
      if (old.formations?.some((o) => o.size === f.size)) collisions.push('LEGION ' + f.size)
    preview.innerHTML =
      '<h3></h3><p>' +
      'LEGION × ' +
      (c.formations?.length ?? 0) +
      ' · ' +
      l.summary +
      ' ' +
      c.history.length +
      ' · ' +
      l.archive +
      ' ' +
      c.index.length +
      ' · ' +
      l.resume +
      ' ' +
      c.checkpoints.length +
      '</p><p>' +
      l.conflicts +
      ' · ' +
      (collisions.join(', ') || '—') +
      ' · ' +
      l.archive +
      ' ' +
      c.index.filter((e) => old.index.some((o) => o.id === e.id)).length +
      '</p><p>' +
      l.replaceHistory +
      '</p><label><input type="checkbox" id="usePrefs"> ' +
      l.prefs +
      '</label><label><input type="checkbox" id="useChecks"> ' +
      l.overwrite +
      '</label><br>' +
      button('confirmImport', l.restore) +
      button('cancelImport', l.cancel)
    preview.querySelector('h3')!.textContent = name
    get('cancelImport').onclick = () => preview.replaceChildren()
    get('confirmImport').onclick = async () => {
      try {
        await this.db.restore(
          b,
          get<HTMLInputElement>('usePrefs').checked || !old.settings,
          get<HTMLInputElement>('useChecks').checked,
        )
        location.reload()
      } catch (e) {
        this.issue(e)
      }
    }
  }
}
