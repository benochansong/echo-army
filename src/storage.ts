import { freeze } from './archive'
import { indexFor, type BattleFilm, type Formation, type Movie as Film, type Size } from './legion'
import type { Mission } from './simulation'
import {
  blank,
  check,
  checkpoint,
  key,
  merge,
  refs,
  recover,
  validateCatalog,
  validateFilm,
  type Backup,
  type Catalog,
  type Listing,
  type Preferences,
  type Result,
} from './records'
function connect() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('echo-army', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('catalog')
      req.result.createObjectStore('replayRounds')
    }
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('version'))
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close()
      resolve(req.result)
    }
  })
}
function get<T>(store: IDBObjectStore, id: string) {
  return new Promise<T>((resolve, reject) => {
    const req = store.get(id)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
type Change = (c: Catalog) => void
type Job = { apply: Change; films: readonly Film[]; partial: boolean; wipe: boolean }
export function errorCode(e: unknown) {
  const s = e instanceof Error ? e.name + e.message : ''
  return /conflict/.test(s)
    ? 'conflict'
    : /Quota|quota/.test(s)
      ? 'quota'
      : /Version|version/.test(s)
        ? 'version'
        : /corrupt/.test(s)
          ? 'corrupt'
          : 'denied'
}
export class Library {
  private db?: IDBDatabase
  data = blank()
  private jobs: Job[] = []
  private working = false
  private waiters: (() => void)[] = []
  private memory = new Map<string, Film>()
  private missing = new Map<string, Film>()
  status = 'loading'
  temporary = false
  constructor(private update: () => void) {}
  get pending() {
    return this.working || this.status === 'loading'
  }
  get failed() {
    return !['saved', 'ready', 'loading', 'saving'].includes(this.status)
  }
  private notify(s: string) {
    this.status = s
    this.update()
  }
  async init() {
    try {
      const db = await connect()
      const data =
        (await get<Catalog>(db.transaction('catalog').objectStore('catalog'), 'state')) ?? blank()
      try {
        validateCatalog(data)
      } catch (e) {
        if (data.format !== 1 || data.rules !== 1) throw e
        this.data = recover(data)
        this.temporary = true
        this.db = db
        this.notify('corrupt')
        return
      }
      this.db = db
      this.data = data
      this.notify('ready')
    } catch (e) {
      this.notify(errorCode(e))
    }
  }
  async read(id: string, mode: number, rounds: number[], strict = false) {
    const results: Film[] = []
    const store = this.db?.transaction('replayRounds').objectStore('replayRounds')
    const reads = rounds.map(async (n) => {
      const k = key(id, n)
      const f = this.memory.get(k) ?? (store && (await get<Film>(store, k)))
      check(f)
      validateFilm(f, id, n, mode)
      return freeze(f)
    })
    for (const item of await Promise.allSettled(reads)) {
      if (item.status === 'fulfilled') results.push(item.value)
      else if (strict) throw item.reason
    }
    return results
  }
  private commit(next: Catalog, films: readonly Film[], wipe = false) {
    const old = this.data,
      removed = refs(old),
      live = refs(next)
    live.forEach((k) => removed.delete(k))
    const writes = films.filter((f) => live.has(key(f.attemptId, f.roundId)))
    next.token = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
    if (!this.db || this.temporary) {
      if (wipe) this.memory.clear()
      removed.forEach((k) => this.memory.delete(k))
      for (const f of writes) this.memory.set(key(f.attemptId, f.roundId), f)
      return Promise.resolve()
    }
    return new Promise<void>((resolve, reject) => {
      const tx = this.db!.transaction(['catalog', 'replayRounds'], 'readwrite')
      const meta = tx.objectStore('catalog'),
        body = tx.objectStore('replayRounds')
      let failure: unknown
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(failure ?? tx.error)
      const req = meta.get('state')
      req.onsuccess = () => {
        try {
          const actual: Catalog = req.result ?? blank()
          check(
            actual.token === old.token &&
              actual.checkpoints.length === old.checkpoints.length &&
              old.checkpoints.every((cp) =>
                actual.checkpoints.some(
                  (a) => a.mode === cp.mode && a.id === cp.id && a.revision === cp.revision,
                ),
              ),
            'conflict',
          )
          if (wipe) body.clear()
          removed.forEach((k) => body.delete(k))
          for (const f of writes) body.put(f, key(f.attemptId, f.roundId))
          meta.put(next, 'state')
        } catch (e) {
          failure = e
          tx.abort()
        }
      }
    })
  }
  private async drain() {
    if (this.working) return
    this.working = true
    this.notify('saving')
    try {
      while (this.jobs.length) {
        const job = this.jobs[0],
          draft = structuredClone(this.data)
        job.apply(draft)
        const existing = refs(this.data)
        const writes = job.films.filter((f) => !existing.has(key(f.attemptId, f.roundId)))
        try {
          await this.commit(draft, writes, job.wipe)
        } catch (e) {
          if (!job.partial || !writes.length || errorCode(e) === 'conflict') throw e
          for (const f of writes) {
            const entry = [...draft.index, ...draft.checkpoints].find((e) => e.id === f.attemptId)
            if (entry) entry.refs = entry.refs.filter((n) => n !== f.roundId)
          }
          await this.commit(draft, [])
          writes.forEach((f) => this.missing.set(key(f.attemptId, f.roundId), f))
        }
        this.data = draft
        this.jobs.shift()
        const confirmed = refs(draft)
        for (const [k, f] of this.missing)
          if (
            confirmed.has(k) ||
            ![...draft.index, ...draft.checkpoints].some((e) => e.id === f.attemptId)
          )
            this.missing.delete(k)
      }
      this.status = this.temporary || !this.db ? 'memory' : this.missing.size ? 'partial' : 'saved'
    } catch (e) {
      this.status = errorCode(e)
    }
    this.working = false
    this.update()
    this.waiters.splice(0).forEach((done) => done())
  }
  wait() {
    return this.working ? new Promise<void>((r) => this.waiters.push(r)) : Promise.resolve()
  }
  change(apply: Change, films: readonly Film[] = [], partial = false, wipe = false) {
    this.jobs.push({ apply, films, partial, wipe })
    if (this.status !== 'conflict' || this.temporary) void this.drain()
    return this.wait()
  }
  async retry() {
    if (!this.db || this.temporary || this.status === 'corrupt') {
      location.reload()
      return
    }
    if (this.jobs.length) await this.drain()
    else if (this.missing.size) {
      const films = [...this.missing.values()]
      await this.change(
        (c) => {
          for (const f of films) {
            const e = [...c.index, ...c.checkpoints].find((r) => r.id === f.attemptId)
            if (e && !e.refs.includes(f.roundId)) e.refs.push(f.roundId)
            e?.refs.sort((a, b) => a - b)
          }
        },
        films,
        true,
      )
    }
  }
  transient() {
    this.temporary = true
    void this.drain()
  }
  settings(s: Preferences) {
    return this.change((c) => {
      c.settings = s
    })
  }
  save(m: Mission) {
    const films = [...m.archive.rounds],
      cp = checkpoint(m),
      final = m.phase === 'won' || m.phase === 'lost'
    const last = films.at(-1),
      round = m.round,
      won = m.phase === 'won'
    const result: Result = {
      id: cp.id,
      date: cp.date,
      mode: cp.mode,
      won,
      ticks: m.elapsedTicks,
      round,
    }
    return this.change(
      (c) => {
        if (c.history.some((h) => h.id === cp.id)) return
        const old = c.checkpoints.find((e) => e.mode === cp.mode)
        c.checkpoints = c.checkpoints.filter((e) => e !== old)
        const refs = films.map((f) => f.roundId)
        if (!final) {
          c.checkpoints.push({ ...cp, refs, revision: old?.id === cp.id ? old.revision + 1 : 1 })
        } else if (last) {
          c.history.push(result)
          c.index.push({
            ...result,
            refs,
            favorite: false,
            version: 1,
            bytes: films.reduce(
              (n, f) => n + f.frames.length * (260 + f.start.length * 88) + f.events.length * 360,
              0,
            ),
          })
        }
      },
      films,
      true,
    )
  }
  formation(size?: Size, f?: Formation, remove = false) {
    return this.change((c) => {
      c.legion = size
      if (f || remove)
        c.formations = [...(c.formations ?? []).filter((o) => o.size !== size), ...(f ? [f] : [])]
    })
  }
  sortie(f: BattleFilm) {
    return this.change(
      (c) => {
        if (c.history.some((e) => e.id === f.attemptId)) return
        const e = {
          id: f.attemptId,
          mode: indexFor(f.plan.size),
          date: Date.now(),
          round: 1,
          won: f.endReason === 'VICTORY',
          ticks: f.duration,
          impacts: (100 - f.frames[f.lastTick].hp) / 25,
        }
        c.history.push(e)
        c.index.push({
          ...e,
          refs: [1],
          favorite: false,
          version: 1,
          bytes:
            f.plan.sources.length * 90000 +
            f.frames.reduce((n, a) => n + 180 + a.events.length * 270, 0),
        })
      },
      [f],
      true,
    )
  }
  favorite(id: string) {
    return this.change((c) => {
      const e = c.index.find((e) => e.id === id)
      if (e) e.favorite = !e.favorite
    })
  }
  remove(e: Listing) {
    return this.change((c) => {
      c.index = c.index.filter((r) => r.id !== e.id)
    })
  }
  async backup(include: boolean): Promise<Backup> {
    await this.wait()
    const catalog = structuredClone(this.data),
      films: Film[] = []
    if (!include) catalog.index = []
    for (const e of [...catalog.index, ...catalog.checkpoints])
      films.push(...(await this.read(e.id, e.mode, e.refs, true)))
    return { app: 'ECHO_ARMY', catalog, films, include }
  }
  async restore(b: Backup, settings: boolean, replace: boolean) {
    await this.wait()
    check(!this.jobs.length && !this.temporary && this.db, 'conflict')
    const draft = structuredClone(this.data)
    merge(draft, b, settings, replace)
    const known = refs(this.data)
    await this.commit(
      draft,
      b.films.filter((f) => !known.has(key(f.attemptId, f.roundId))),
    )
    this.data = draft
    this.notify('saved')
  }
}
