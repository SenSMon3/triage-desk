// Decorative SVGs. The HTML beside the illustration carries the actual status.
const strokes = {
  buyer: '<circle cx="12" cy="7" r="4"/><path d="M4 21v-1a8 7 0 0116 0v1"/>',
  staff: '<path d="M4 14V9a8 8 0 0116 0v8a4 4 0 01-4 4h-3M7 10H4a2 2 0 00-2 2v2a2 2 0 002 2h3zM17 10h3a2 2 0 012 2v2a2 2 0 01-2 2h-3z"/>',
  box: '<path d="M12 2 2.5 7v10l9.5 5 9.5-5V7zM3 7l9 5 9-5m-9 5v10M7 4.7l10 5.2v4"/>',
  home: '<path d="M2 11 12 3l10 8M5 9v12h14V9M10 21v-7h4v7"/>',
  shop: '<path d="m3 9 2-6h14l2 6M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M5 12v9h14v-9M10 21v-6h4v6"/>',
  receipt: '<path d="M5 22V2l3 2 4-2 4 2 3-2v20l-3-2-4 2-4-2zM9 9h6m-6 4h4"/>',
  broken: '<path d="M8 4H4v16h16V4h-4M12 2 9 9l5 1-3 6"/>',
  change: '<path d="M3 7h14l-4-4m4 4-4 4M21 17H7l4 4m-4-4 4-4"/>',
  mind: '<path d="M3 11a9 9 0 119 10M3 4v7h7"/>',
  more: '<circle cx="12" cy="12" r="9"/><path d="M8 12h.3m3.5 0h.3m3.5 0h.3" stroke-width="2.5"/>',
  next: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H4m6-6-6 6 6 6"/>',
  external: '<path d="M6 18 18 6M7 6h11v11"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="m4 13 5 5L20 6"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  plus: '<path d="M5 12h14m-7-7v14"/>',
  reset: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',
  refresh: '<path d="M3 10a9 9 0 0116-4l2 3M21 4v5h-5m5 5a9 9 0 01-16 4l-2-3m0 5v-5h5"/>',
  search: '<circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/>',
  key: '<circle cx="8" cy="15" r="5"/><path d="M12 11 20 3m0 0 2 2m-6 2 2 2"/>',
  exit: '<path d="M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  shipping: '<path d="M2 17V5h12v12H8m6-9h4l4 5v4h-1M2 17h2m10 0h3"/><circle cx="6" cy="17" r="2.4"/><circle cx="19" cy="17" r="2.4"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a1 1 0 01-1-1V5a2 2 0 012-2h10a1 1 0 011 1v1"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 15h3"/>',
  guard: '<path d="M12 2 3 6v6q0 6 9 10 9-4 9-10V6zM8 12l3 3 5-6"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3v.4"/>',
  agent: '<path d="M2 12h3m14 0h3M8 8V6a4 4 0 018 0v2M5 9h14v9H5zM9 12v2m6-2v2m-6 7h6"/>',
  chat: '<path d="M4 16a8 8 0 0 1-1-4c0-5 4-9 9-9s9 4 9 9-4 8-9 8a9 9 0 0 1-4-1l-5 2zM8 10h8m-8 4h5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  history: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6m3-4v6l3 2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>'
}

export function icon(name) {
  return `<svg class="icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${strokes[name]}</svg>`
}

export const logo = `<svg viewBox="0 0 36 36" class="logo" aria-hidden="true">
  <rect width="36" height="36" rx="11" fill="#087461"/>
  <path stroke="white" stroke-width="3.8" stroke-linecap="round" d="M9 11h18M11 18h14M15 25h6"/>
</svg>`

const products = [
  `<path d="M20 26V16c0-12 20-12 20 0v10" fill="none" stroke="#0a6551" stroke-width="4"/>
    <path d="M12 21h37l4 32-6 4H15l-6-4z" fill="#e1b473"/>
    <path d="M12 21h33l3 32H11z" fill="#ffdd9e"/>
    <path d="M21 21v8m18-8v8M11 48h36" stroke="#c28c48" stroke-width="2" stroke-dasharray="3 1"/>
    <path d="M23 32h14v11H23z" fill="#09785e"/><path d="M26 37h8" stroke="#ffddb0" stroke-width="2"/>`,
  `<path d="M43 26c21-11 18 19 0 16" stroke="#c55b34" stroke-width="6" fill="none"/>
    <path d="M11 21h36v24q0 8-9 8H20q-9 0-9-8z" fill="#db7548"/>
    <path d="M11 24h28v20q0 6-5 9H20q-9 0-9-8z" fill="#ff9965"/>
    <ellipse cx="29" cy="21" rx="18" ry="4.5" fill="#fff6de"/>
    <ellipse cx="29" cy="22" rx="15" ry="3" fill="#b95231"/>
    <path d="M17 37q4-7 8 0t8 0t8 0" stroke="#fff6de" stroke-width="3" fill="none"/>`,
  `<rect x="12" y="9" height="47" width="37" rx="4" fill="#244438"/>
    <rect x="15" y="12" height="42" width="35" rx="3" fill="#fff5d7"/>
    <rect x="12" y="7" height="44" width="35" rx="4" fill="#28745c"/>
    <path d="M17 8v42" stroke="#9ac992" stroke-width="1.7"/><path d="M42 7v45" stroke="#133f34" stroke-width="3.5"/>
    <path d="m23 22 4-7 4 7 4-7v10" fill="none" stroke="#fbd58a" stroke-width="2.2"/>`,
  `<rect x="25" y="5" width="12" height="10" rx="4" fill="none" stroke="#183e37" stroke-width="3"/>
    <rect x="9" y="24" width="44" height="26" rx="5" fill="#205c52"/>
    <rect x="13" y="10" width="36" height="46" rx="12" fill="#19796b"/>
    <path d="M13 24q0-14 14-14h7q10 0 10 15H13" fill="#41a997"/>
    <rect x="18" y="31" width="26" height="20" rx="5" fill="#64b9a2"/>
    <path d="M17 21h25M20 37h22" stroke="#174e46" stroke-width="2"/>
    <rect x="26" y="24" width="10" height="5" rx="1" fill="#feb75d"/>`
]

export function product(index) {
  if (!products[index]) return `<span class="product generic">${icon('box')}</span>`
  return `<svg class="product product-${index}" aria-hidden="true" viewBox="0 0 62 62">
    <ellipse cx="31" cy="55" rx="22" ry="3" fill="#163525" opacity=".12"/>${products[index]}
  </svg>`
}

const parcel = `<g stroke="#3c4d36" stroke-linejoin="round" stroke-width="1.4">
  <path d="m0-33-19 7v23l19 5 19-6v-22z" fill="#fbb361"/>
  <path d="M0-18v20l19-6v-22z" fill="#d88239"/>
  <path d="M-19-26 0-18l19-8-19-7z" fill="#ffdfa0"/>
  <path d="m-12-29 20 8v7l5-2v-7l-19-8z" fill="#fff2cc" stroke-width=".8"/>
  <path d="M-15-18v8l10 3v-8z" fill="#fff" stroke="none"/>
</g>`

function tree(x, y, s) {
  return `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M0-48V0" stroke="#103a35" stroke-width="5"/>
    <path d="M-13-39Q0-89 14-40Q24-13 0-14Q-23-14-13-39" fill="#39886e"/>
    <path d="M0-64Q0-26-13-17Q-23-28-11-47Q-6-61 0-64" fill="#8dcc87"/>
    <path d="M0-10v-33m0 10-6-5m6 13 7-6" stroke="#185d4f" stroke-width="2.5" fill="none"/>
  </g>`
}

const neighborhood = `
  <rect width="540" height="196" fill="#084f47"/>
  <circle cx="365" cy="94" r="94" fill="#0c5a4c"/>
  <circle cx="365" cy="94" r="76" fill="#106752"/>
  <circle cx="365" cy="99" r="54" fill="#ffcf78"/>
  <path fill="#287861" d="M0 88Q50 60 126 92T272 96Q347 65 417 86T540 68V176H0z"/>
  <path fill="#185849" d="M0 120Q60 74 147 100T322 106T540 103V164H0z"/>
  <path fill="#103e39" d="M0 144Q115 123 216 139T455 140T540 139V196H0z"/>
  <g stroke="#ddf3c6" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".85">
    <path d="m74 43h42Q110 34 102 36Q89 18 74 43ZM244 63h42Q281 52 273 55Q258 39 244 63Z"/>
    <path d="M222 32q7-8 16-5m-16 5q-3-8-9-8M402 39q5-6 12-5m-12 5q-3-5-8-5"/>
  </g>
  <g fill="#ffecaa"><path d="m167 35 2 5 5 2-5 2-2 5-2-5-5-2 5-2zM317 25l1 4 4 1-4 1-1 4-1-4-4-1 4-1z"/>
    <circle cx="63" cy="62" r="1.4"/><circle cx="251" cy="24" r="2"/><circle cx="453" cy="34" r="1.7"/></g>
  ${tree(30,134,1)}${tree(142,135,1.26)}${tree(163,137,.8)}${tree(395,136,1.05)}${tree(479,131,1.35)}${tree(513,142,.91)}
  <g stroke="#153d36" stroke-width="2.4" stroke-linejoin="round">
    <path fill="#d7864d" d="M113 56h11v28h-11z"/>
    <path fill="#dba665" d="M85 137h48V86l-23-20H85z"/>
    <path fill="#fff0c8" d="M48 137V86l36-30 32 30v51z"/>
    <path fill="#ef8053" d="M41 88 84 50h15l40 38h-23l-32-28-32 28z"/>
    <path fill="#ffb678" d="M41 88 84 50l6 6-6 4-32 28z"/>
    <path fill="#1d7661" d="M75 137v-35q10-9 20 0v35z"/>
    <circle cx="85" cy="82" r="7" fill="#f4bb5d"/><path d="M85 75v14M78 82h14"/>
    <path fill="#faca77" d="M56 100h12v16H56zm45 0h9v16h-9z"/><path d="M56 108h12m33 0h9M71 137h29"/>
    <path d="M408 137V78h82v59z" fill="#ddbc80"/>
    <path fill="#fff0c8" d="M402 137V85h77v52z"/>
    <path fill="#ef754b" d="M397 86l13-23h76l8 23z"/>
    <path d="M414 66h63" stroke="#ffd285" stroke-width="3"/>
    <path d="M398 86h84l-3 11h-78z" fill="#ffb469"/>
    <path d="M409 87v9m15-9v9m15-9v9m15-9v9m15-9v9" stroke="#fff1cc" stroke-width="7"/>
    <path d="M409 106h27v31h-27zm34 0h27v31h-27z" fill="#154d43"/>
    <path d="M411 113h23m-23 7h23m-23 7h23" stroke="#79a58a" stroke-width="2"/>
    <path d="M444 124h13v12h-13zm13-4h11v16h-11z" fill="#ffc56e"/>
  </g>
  <path d="M0 159H540" stroke="#316257" stroke-width="31"/>
  <path d="M89 159H450" stroke="#c1ebba" stroke-width="2.75" stroke-dasharray="7 8" stroke-linecap="round"/>
  <path d="M0 178H540" stroke="#50866d" stroke-width="2"/>
  <g fill="#fff0c8" stroke="#10483b" stroke-width="3">
    <circle cx="84" cy="159" r="6"/><circle cx="452" cy="159" r="6"/>
  </g>`

const truck = `<g stroke="#113d34" stroke-width="2.6" stroke-linejoin="round">
  <path d="M-39-39h54v38h-54z" fill="#fff1c6"/>
  <path d="M15-31h16l12 15v15H15z" fill="#e7864c"/>
  <path d="M21-26h8l7 10H21z" fill="#85dac1"/>
  <path d="M-40-6h82V0h-82z" fill="#e2b977"/>
  <circle cx="-24" cy="-1" r="7.6" fill="#102f30"/><circle cx="27" cy="-1" r="7.6" fill="#102f30"/>
  <circle cx="-24" cy="-1" r="3.4" fill="#99ceb0"/><circle cx="27" cy="-1" r="3.4" fill="#99ceb0"/>
  <path stroke="#087461" stroke-width="3.3" stroke-linecap="round" d="M-21-29h20m-17 6h14m-10 6h6"/>
  <path d="M-49-19h-12m9 8h-16" stroke="#fbe799" stroke-linecap="round"/>
</g>`

export function illustration(status) {
  const sent = ['RECEIVED', 'REFUNDED'].includes(status)
  const review = ['SCREENING', 'REVIEW'].includes(status)
  const inbound = ['REFUNDED', 'NEEDS_INFO'].includes(status)
  const envelope = `<g class="mail">
    <path d="M-23-15h46v30h-46z" fill="#fff4dc" stroke="#163e37" stroke-width="2.4"/>
    <path d="M-22-13 0 3l22-16" fill="#ffd996" stroke="#163e37" stroke-width="2.2"/>
    <circle cx="0" cy="4" r="8" fill="#087461"/><path d="m-3 4 2 2L4 1" stroke="white" fill="none" stroke-width="2"/>
  </g>`
  return `<svg class="scene" aria-hidden="true" viewBox="0 0 540 196">
    ${neighborhood}
    ${status === 'SHIPPED' ? `<g class="truck" transform="translate(272 160)">${truck}</g>`
      : `<g transform="translate(${sent ? 422 : 121} 158)"><ellipse rx="26" ry="6" fill="#083f37"/>
          <g class="parcel">${parcel}</g></g>`}
    ${review || inbound
      ? `<g class="${review ? 'outbound' : 'inbound'}" transform="translate(268 86)">${envelope}</g>`
      : ''}
    ${!review && !inbound && !sent && status !== 'SHIPPED'
      ? `<path class="route" d="M126 113Q260-10 404 98" fill="none" stroke="#f2e9ae" stroke-width="2" stroke-linecap="round" stroke-dasharray="4 8"/>
        <path fill="#fff3d0" d="m262 47 30 9-31 10 5-10z"/>`
      : ''}
  </svg>`
}

// One scan advances the van by one leg. An envelope shows the review and a
// coin can only travel back once we have an actual receipt.
export function route(stage, status, refund) {
  const dispatch = ['APPROVED', 'SHIPPED'].includes(status)
  const review = ['REVIEW', 'SCREENING', 'NEEDS_INFO'].includes(status)
  const waiting = ['UNKNOWN', 'PENDING'].includes(refund)
  const settled = refund === 'SETTLED'
  const x = [120, 294, 468][stage]
  const way = settled ? 'M491 110Q300 -44 103 110' : 'M103 110Q300 -44 491 110'
  return `<svg viewBox="0 0 588 250" class="shop-map" aria-hidden="true">
    <defs>
      <linearGradient id="coast-sky" x2="0" y2="1">
        <stop stop-color="#99d8cc"/><stop offset=".66" stop-color="#fff2bc"/>
      </linearGradient>
      <linearGradient id="coast-river" x2="0" y2="1">
        <stop stop-color="#a7ded0"/><stop offset="1" stop-color="#58b5ad"/>
      </linearGradient>
    </defs>
    <rect width="588" height="250" fill="url(#coast-sky)"/>
    <circle cx="390" cy="75" r="49" fill="#fff5be" opacity=".46"/>
    <circle cx="390" cy="75" r="41" fill="#fff7ca"/>
    <g class="coast-cloud" fill="#fffef2" opacity=".8">
      <path d="M27 47a13 13 0 0 1 15-13 17 17 0 0 1 32-3 12 12 0 0 1 13 7 9 9 0 0 1 11 9z"/>
      <path d="M467 38a10 10 0 0 1 13-9 22 22 0 0 1 39 1q16-5 20 8zM18 54h49v2H18zM502 44h48v2h-48z"/>
    </g>
    <g fill="none" stroke="#175846" stroke-linecap="round" stroke-width="1.6">
      <path d="M161 24q9-2 11 5 2-6 9-6m-3 16q5-1 7 3 3-5 8-4M444 55q6-1 9 4 3-6 9-6"/>
    </g>
    <path d="M0 89 59 58l90 50 92-50 53 34 32-19 39 31 95-45 73 44 55-24v92H0Z" fill="#7eb7a2"/>
    <path d="M0 125 95 88l65 28 59-25 54 24 66-24 41 16 63-22 44 42 101-56v82H0Z" fill="#54a08e"/>
    <path d="M0 113q58-42 158 2 56 21 113 15 37-2 79-12 96-31 238-9v60H0Z" fill="#31816d"/>
    <path fill="url(#coast-river)" d="M169 137h251v113H169z"/>
    <path d="M0 129q99-35 208 9 87 15 65 22l-81 19 5 71H0zm588-16q-96-7-194 31l-65 19 61 23 17 64h181z" fill="#94c58b"/>
    <path d="M0 163q140-8 243 6l-62 40 55 41H0zm588-3q-105-8-211 15l22 34-63 41h252z" fill="#4a9167"/>
    <g stroke="#d9f1d0" stroke-width="2" stroke-linecap="round">
      <path d="M244 143h28m28 5h24m-52 13h23m-34 75h37m11-10h25m-6 15h30m-136-9h8"/>
    </g>
    ${tree(19,162,1.4)}${tree(166,172,1.78)}${tree(191,174,1.15)}${tree(214,174,.81)}
    ${tree(392,170,1.13)}${tree(411,171,1.46)}${tree(567,167,1.63)}
    <path fill="none" d="${way}" stroke="#145647" stroke-width="2.2" opacity=".76" stroke-dasharray="4 8" stroke-linecap="round" class="airline"/>
    <g stroke="#163f37" stroke-width="2.7" stroke-linejoin="round">
      <path d="M116 79h14v41h-14z" fill="#b56338"/>
      <path d="M93 77h18l36 38v56H92Z" fill="#df9959"/>
      <path d="M46 171v-57l42-40 40 40v57z" fill="#ffedbd"/>
      <path d="m35 116 48-49h24l49 49h-26L88 78l-39 38z" fill="#ee6946"/>
      <path d="m35 116 48-49 8 8-42 41z" fill="#ffac63"/>
      <path d="M76 171v-29a12 11 0 0 1 24 0v29z" fill="#167763"/>
      <g fill="#ffb957"><circle cx="88" cy="110" r="10"/><path d="M55 131h14v20H55zM107 131h13v20h-13z"/></g>
      <path d="M88 100v20m-10-10h20m-43 31h14m38 0h13M46 170h82m-57 3h34" fill="none"/>
      <circle cx="94" cy="151" r="1.7" fill="#ffbf65" stroke="none"/>
      <path d="M431 169v-66h121v66z" fill="#e7a662"/>
      <path d="M427 169v-67h110v67z" fill="#fff1c7"/>
      <path d="M425 106V84h114v22z" fill="#167b65"/>
      <path d="M419 121l9-18h113l14 18Z" fill="#fa774c"/>
      <path d="M419 121h126v7H419z" fill="#e36242"/>
      <path d="M427 120l6-15m15 15 3-15m18 15 1-15m20 15-1-15m22 15-3-15m24 15-5-15" stroke="#fff2ce" stroke-width="10"/>
      <path d="M437 138h52v31h-52zm62 0h26v31h-26z" fill="#17554a"/>
      <path d="M438 144h50m-50 6h50" stroke="#8fc69f"/>
      <path d="M443 157h16v12h-16zm16-1h17v13h-17zm-8-13h16v14h-16z" fill="#fcb05b"/>
      <path d="M466 94h33m-42 0h1m50 0h1" stroke="#ffefc6" stroke-width="4.5" stroke-linecap="round"/>
    </g>
    <path fill="#295b50" d="M0 184h588v32H0z"/>
    <path stroke="#ecdc9e" d="M0 186h588m-588 25h588" stroke-width="2.4"/>
    <path stroke="#dde7c3" d="M0 199h588" stroke-width="2.6" stroke-dasharray="11 9"/>
    <path fill="none" stroke="#19483e" stroke-width="7" d="M218 216v14m146 2v-16M218 226q67-19 146 0"/>
    <path d="M0 218q64-7 135 7t114 25H0zm588-1q-49-4-125 5l-96 28h221z" fill="#277257"/>
    <path d="M0 227q110 1 164 23H0zm588-4q-106 6-146 27h146z" fill="#145641"/>
    <g stroke="#ffdf84" stroke-width="4.5" stroke-linecap="round">
      <path d="M30 220h.2m12 4h.2m9-5h.2m113-2h.2m12 3h.2m351 3h.2m10 4h.2m9-6h.2"/>
    </g>
    ${dispatch ? `<g transform="translate(${x} 194)">
      <ellipse rx="54" ry="7" fill="#092d2f" opacity=".3" />
      <g class="delivery-van leg-${stage}">${truck}</g>
    </g>` : `<g transform="translate(${stage === 2 ? 468 : 120} 193)"><ellipse rx="27" ry="6" fill="#0f3e35"/>
      <g class="on-curb">${parcel}</g></g>`}
    <g transform="translate(294 44)">
      ${settled || waiting || refund === 'DECLINED' ? `<g class="coin ${settled ? 'matched' : 'hold'}">
        <circle r="26" fill="#f1a12e" stroke="#664416" stroke-width="2.5"/>
        <circle r="22" fill="#ffde7b" stroke="#fff6bd" stroke-width="3"/>
        <path stroke="#5b4418" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"
          d="${settled ? 'M-10 0l7 7 14-15' : 'M0-10V3m0 8v.1'}"/>
      </g>` : review ? `<g class="review-envelope">
        <rect x="-25" y="-16" width="50" height="32" rx="5" stroke="#165243" stroke-width="2" fill="#fffad7"/>
        <path d="M-22-12 0 3l22-15" stroke="#207764" stroke-width="3" fill="#ffbd73"/>
      </g>` : `<g class="paper-plane" transform="rotate(-9)">
        <path d="M-24-10 28 0l-51 12 7-11z" fill="#fffadd" stroke="#17594b" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M-17 1 27 0" stroke="#17594b" stroke-width="1.5"/>
      </g>`}
    </g>
  </svg>`
}
