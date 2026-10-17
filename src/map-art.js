// 地图插画仅表达地点类型；不复刻题目中的颜色、门牌或铭文。
export function landmarkDrawing(stop) {
  const name = `${stop.id} ${stop.name} ${stop.area || ''}`;
  let drawing;
  if (/bridge|桥/.test(name)) {
    drawing = `<path fill="#b9d5ca" stroke="none" d="M-55 9Q-25 1 1 9T56 9L55 21Q25 13 0 21T-55 21Z"/><path fill="#e5cbb0" d="M-49-1Q0-51 49-1L48 7Q0-33-48 7Z"/><path d="M-54 8L54 8M-47-3V14M-30-17V8M-12-25V8M12-25V8M30-17V8M47-3V14M-55 16L-26 16M3 21L34 21"/>`;
  } else if (/park|fuxing|lujiazui|公园|绿地|广场/.test(name)) {
    drawing = `<path fill="#d3dfb7" stroke="none" d="M-56 19Q-50-8-9-5T56 20Q5 38-56 19Z"/><path fill="#e6cda5" d="M-18 23L5 0L21 1L-2 27"/>${tree(-29,-8,1.1)}${tree(30,-5,.85)}<path d="M-15 11H18M-12 16H15M-10 16V22M12 16V22"/>`;
  } else if (/pearl|tower|jinmao|swfc|陆家嘴/.test(name)) {
    drawing = `<path fill="#cedbd1" d="M-39 21L-39-27L-18-33L-16 21ZM-9 21L-8-52L15-60L17 21ZM25 21L26-17L44-11L44 21Z"/><path d="M-32-19L-24-21M-32-9L-24-11M-32 1L-24-1M0-42L8-45M0-29L8-32M0-15L8-18M0-2L8-5M33-4L38-2M-49 23L52 24"/>`;
  } else if (/postal|邮政/.test(name)) {
    drawing = `<path fill="#e5d1ac" d="M-50 22V-20L-30-20V-36L-10-36V-20L46-20V22Z"/><path fill="#c59b75" d="M-35-36L-20-47L-5-36ZM-53-20L-51-25L48-25L51-20Z"/><path fill="#faf0da" d="M-23 22V3Q-14-10-5 3V22M-44-12H-35V1H-44M3-12H12V1H3M23-12H32V1H23M3 8H12V18H3M23 8H32V18H23"/><path d="M-24-29H-17M-56 25L52 25M-14 5V22"/>`;
  } else if (/hsbc|银行/.test(name)) {
    drawing = `<path fill="#e7d8bb" d="M-50 22L-50-15L-25-15L-25-29L25-29L25-15L50-15L50 22Z"/><path fill="#b4b6a0" d="M-25-30Q-22-54 0-55Q23-54 25-30Z"/><path d="M0-55V-61M-30-28H30M-52-16H52M-48 22H49M-53 26H54M-56 30H57M-37-7V19M-24-7V19M-11-7V19M11-7V19M24-7V19M37-7V19"/><path fill="#f9f0d9" d="M-6 20V4Q0-5 6 4V20"/>`;
  } else if (/peace|饭店/.test(name)) {
    drawing = `<path fill="#e8cbaa" d="M-44 22V-18H-17V-45H18V-18H44V22Z"/><path fill="#be9275" d="M-21-45L-18-51L19-51L23-45ZM-48-18H48L45-12H-45Z"/><path fill="#fcf1da" d="M-9-37H9V-27H-9M-34-4H-23V7H-34M23-4H34V7H23M-8 22V8Q0-2 8 8V22"/><path d="M0-37V-27M-10-18H10M-50 25L51 25M-47 28L48 28"/>`;
  } else if (/congress|zhou|sun|yuyang|erda|会址|故居|公馆|里弄/.test(name)) {
    drawing = `<path fill="#e8cbb2" d="M-46 21L-46-18L-4-18L-4 21ZM-2 21L-2-28L42-28L43 21Z"/><path fill="#9c7861" d="M-52-18L-26-34L1-18ZM-8-28L21-43L49-28Z"/><path fill="#f8f0db" d="M-35-9H-19V4H-35ZM8-18H23V-4H8Z"/><path fill="#8c9e8a" d="M25 22V0H37V22M-14 22V5H-5V22"/><path d="M-41 12H-24M-30-8V3M15-17V-4M-51 24L49 25"/>`;
  } else {
    drawing = `<path fill="#e8d6b8" d="M-49 21L-48-17L-26-17L-26-31L24-31L25-17L47-17L49 21Z"/><path fill="#b5c6b3" d="M-31-31L-2-44L29-31Z"/><path fill="#f9f2df" d="M-38-8H-29V4H-38ZM29-8H38V4H29ZM-18-19H-9V-7H-18ZM8-19H17V-7H8Z"/><path d="M-20 20V-1M-9 20V-1M8 20V-1M19 20V-1M-25-1H24M-54 24L54 23M-52 27L51 27"/>`;
  }
  return `<g class="landmark-drawing" stroke="#786c58" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${drawing}</g>`;
}

function tree(x,y,scale=1) {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path fill="#a9bd96" stroke="#7e9875" d="M-5 9C-25 8-24-11-14-16C-18-35 5-42 12-25C29-22 25-3 14 2C18 15 3 17-5 9Z"/><path fill="none" stroke="#7b8064" d="M0 25L1-17M1 7L-9-4M1-1L10-12"/></g>`;
}

export function mapScenery(stops, id) {
  const riverside = stops.some((s) => /外滩|苏州河|陆家嘴/.test(s.area || '') || ['peace','bridge','postal','customs','hsbc','chenyi','pearl','tower','jinmao','swfc','riverside'].includes(s.id));
  const eastBank = stops.length && stops.every((s) => s.area === '陆家嘴');
  const river = `<g class="sketch-river" ${eastBank?'transform="translate(640 0) scale(-1 1)"':''}><path fill="#bfd8ce" d="M534-15C467 58 596 124 560 209S470 345 553 438S570 510 555 555H660V-15Z"/><path fill="none" stroke="#87afa0" stroke-width="2" d="M535-10C470 58 599 125 563 211S473 345 556 438S573 510 558 550"/><g fill="none" stroke="#f5f4df" stroke-width="2.3" stroke-linecap="round"><path d="M570 57q15-7 29 0m-8 12q14-6 27 0M586 158q12-6 25 0M554 279q14-7 29 0m-10 13q12-6 25 0M578 387q13-6 28 0M594 474q12-6 24 0"/></g><g transform="translate(592 326) rotate(16)"><path fill="#f9efd8" stroke="#789a8f" stroke-width="1.3" d="M-17 0Q0 21 20 0Z"/><path fill="#e2bc87" stroke="#9e8d70" d="M0-29L0-3L17-3Z"/></g></g>`;
  return `<defs>
    <pattern id="${id}-grain" width="37" height="31" patternUnits="userSpaceOnUse"><path d="M3 8l2-1M23 24l1 2M12 28h2" stroke="#a79574" stroke-opacity=".18" stroke-width=".8"/><circle cx="28" cy="5" r=".7" fill="#a79574" opacity=".16"/></pattern>
    <pattern id="${id}-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)"><path d="M0 0V7" stroke="#b6ad92" stroke-width=".7" opacity=".3"/></pattern>
  </defs><g class="map-scenery" aria-hidden="true">
    <rect width="640" height="540" fill="#f6f0df"/><path fill="#eee8d1" d="M0 35Q162 10 262 86T640 120V215Q442 174 290 211T0 171ZM0 365Q149 301 321 370T640 372V540H0Z" opacity=".6"/>
    <g fill="#e9e1cb" stroke="#d4c9ad" stroke-width="1.3" stroke-linejoin="round">
      <path d="M45 69L171 52L198 131L70 154Z"/><path d="M230 48L369 63L353 139L232 124Z"/><path d="M80 201L210 180L229 272L98 292Z"/><path d="M273 179L399 166L421 258L286 276Z"/><path d="M28 352L157 316L190 413L63 441Z"/><path d="M257 339L397 327L416 442L273 456Z"/>
    </g><g fill="url(#${id}-hatch)"><path d="M45 69L171 52L198 131L70 154ZM273 179L399 166L421 258L286 276ZM28 352L157 316L190 413L63 441Z"/></g>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M-25 185Q185 144 383 151T654 132M-20 320Q188 291 380 302T659 283M206-20Q203 135 250 280T231 557M456-15Q427 156 460 280T466 554" stroke="#d8ceb7" stroke-width="17"/><path d="M-25 185Q185 144 383 151T654 132M-20 320Q188 291 380 302T659 283M206-20Q203 135 250 280T231 557M456-15Q427 156 460 280T466 554" stroke="#fffaf0" stroke-width="12"/><path d="M-25 185Q185 144 383 151T654 132M206-20Q203 135 250 280T231 557" stroke="#c9bea4" stroke-width=".9" stroke-dasharray="5 9"/></g>
    ${riverside?river:'<path fill="#dce4c3" d="M482 79Q555 28 610 93L620 202Q544 229 499 190Z"/><path fill="none" stroke="#f9f5e6" stroke-width="9" d="M495 105Q582 94 573 184"/>'}
    <g opacity=".8">${tree(41,245,.7)}${tree(63,268,.55)}${tree(403,93,.65)}${tree(429,111,.5)}${tree(61,463,.7)}${tree(88,477,.5)}${!riverside?tree(565,127,1.1):''}</g>
    <g fill="none" stroke="#bda987" stroke-width="1.3" opacity=".7"><path d="M18 22Q22 17 27 19L114 15M21 20L17 96M525 515L619 519L621 449"/><path d="M30 26L104 23M612 509L617 461" stroke-width=".7"/></g>
    <rect width="640" height="540" fill="url(#${id}-grain)"/>
  </g>`;
}
