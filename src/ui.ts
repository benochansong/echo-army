import type { Text } from './text'

const icons = {
  safe: '<path d="M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6"/>',
  visible: '<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  volume: '<path d="M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14"/>',
  muted: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  pause: '<path fill="currentColor" d="M6 5h3v14H6zM15 5h3v14h-3z"/>',
  next: '<path d="m5 4 8 8-8 8m8-16 8 8-8 8" stroke-width="3"/>',
  locked:
    '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  open: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0M9 15l2 2 4-4"/>',
  aim: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/>',
  fire: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M5 11h7V2Q5 2 5 11" fill="currentColor"/>',
}
export function icon(key: keyof typeof icons) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${icons[key]}</svg>`
}

export function controls(t: Text, relay = false) {
  return `<div class="controls" aria-label="${t.controls}">
    <span><b><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></b>${t.move}</span>
    <span>${icon('aim')}${t.aim}</span>${relay ? '' : `<span>${icon('fire')}${t.fire}</span>`}
    <span><kbd>T</kbd>${t.timeline}</span><span><kbd>Esc</kbd>${t.pause}</span></div>`
}

const title = `<svg class="wordmark" role="img" aria-label="ECHO ARMY" viewBox="0 0 474 212">
  <g transform="translate(35 1) skewX(-9)" fill="#f4fbff" fill-rule="evenodd">
    <path d="M0 0H99V23H31V38H89V59H31V76H99V99H0Z"/>
    <path d="M124 0H210V24H140V75H210V99H124L108 83V16Z"/>
    <path d="M220 0H252V37H292V0H324V99H292V61H252V99H220Z"/>
    <path d="M350 0H420L436 16V83L420 99H350L334 83V16ZM366 24V75H404V24Z"/>
    <g transform="translate(0 110)" fill="#43f6e4">
    <path d="M0 99V16L16 0H87L103 16V99H72V70H31V99ZM31 23V48H72V23Z"/>
    <path d="M113 0H201L216 15V51L202 65L221 99H186L168 67H144V99H113ZM144 23V45H184V23Z"/>
    <path d="M227 99V0H261L286 43L311 0H345V99H315V44L295 79H277L257 44V99Z"/>
    <path d="M349 0H384L404 37L424 0H458L419 64V99H387V64Z" transform="translate(17) scale(.952 1)"/>
    </g>
  </g></svg>`

export const layout = `
  <div id="sky"><div></div><i></i></div>
  <canvas id="world"></canvas>
  <div id="vignette"></div>
  <section id="home">
    <main>
      <div class="kicker"><i class="stripes"></i><span id="mission"></span><em></em><span id="name"></span></div>
      <h1>${title}</h1>
      <div id="missions"><button id="twin">01　TWIN LOCK</button><button id="cross">02　CROSS FIRE</button><button id="dead">03　DEAD ANGLE</button><button id="sync">03B　SYNC STRIKE</button><button id="relay">04　RELAY</button><button id="chronos">05　CHRONOS</button></div><p id="goal"></p>
 <div id="guide" hidden><b id="opportunities"></b><details><summary></summary><p></p></details></div>
      <button id="start" class="primary"><span></span>${icon('next')}</button>
    </main>
    <footer></footer>
  </section>
  <button id="options"></button><dialog id="prefs"></dialog>
 <div id="cinematic" hidden><button id="continueFx" hidden></button><button id="skip"></button></div>
  <nav><button id="lang"></button><button id="audio"></button><button id="pause">${icon('pause')}</button></nav>
  <section id="game" hidden>
    <header>
      <div id="counts"></div><div id="time"><small></small><strong></strong></div>
      <div id="core"></div>
    </header>
    <div id="coverState" hidden></div><div id="training" hidden></div><div id="labels"></div><div id="gates" hidden><span></span><span></span></div>
    <aside id="practice" hidden><b></b><canvas id="practiceMap"></canvas><small></small></aside>
    <div id="prepare" hidden></div>
    <div id="strip"><div id="notes"><span id="hint"></span><b id="next"></b><span id="toggle"></span></div><canvas id="chart"></canvas></div>
    <div id="rewind" hidden></div>
  </section>
  <section id="menu" hidden></section>
`

export const el = <E extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as E
export const put = (node: HTMLElement, html: string) => {
  if (node.dataset.html !== html) {
    node.innerHTML = html
    node.dataset.html = html
  }
}
export function setText(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value
}
