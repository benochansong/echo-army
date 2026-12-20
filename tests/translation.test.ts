import { it, expect } from 'vitest'
import { copy } from '../src/text'
import * as army from '../src/armyText'
import * as archive from '../src/archiveText'
function check(en: unknown, ko: unknown, key: string) {
  if (typeof en === 'string') {
    expect(typeof ko, key).toBe('string')
    for (const v of [en, String(ko)]) expect(v.trim(), key).not.toBe('')
    const vars = (s: string) => s.match(/\{\w+\}/g)?.sort() ?? []
    expect(vars(en), key).toEqual(vars(String(ko)))
    return
  }
  const a = en as Record<string, unknown>,
    b = ko as typeof a
  expect(Object.keys(a).sort(), key).toEqual(Object.keys(b).sort())
  for (const k of Object.keys(a)) check(a[k], b[k], key + '.' + k)
}
for (const [k, v] of Object.entries({ copy, army, archive }))
  it(k + ' bilingual keys and parameters', () => check(v.en, v.ko, k))
