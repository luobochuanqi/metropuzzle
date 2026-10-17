import { landmarkDrawing, mapScenery } from './map-art.js';
const escape = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
export function mapPositions(stops) {
  if (!stops.length) return [];
  const lngs = stops.map((s) => s.coordinates.lng); const lats = stops.map((s) => s.coordinates.lat);
  const cx = (Math.min(...lngs) + Math.max(...lngs)) / 2; const cy = (Math.min(...lats) + Math.max(...lats)) / 2;
  const scale = Math.max((Math.max(...lngs) - Math.min(...lngs)) * .855, Math.max(...lats) - Math.min(...lats), .003);
  return stops.map((stop) => ({ stop, x: 320 + (stop.coordinates.lng - cx) * .855 / scale * 370, y: 230 - (stop.coordinates.lat - cy) / scale * 290 }));
}
const MAP_SLOTS = [
  {x:115,y:145},{x:318,y:143},{x:521,y:147},
  {x:120,y:294},{x:321,y:297},{x:524,y:299},
  {x:116,y:445},{x:319,y:442},{x:521,y:446},
];

// 在保持方位尽量接近原坐标的前提下，将插画放入互不遮挡的位置。
export function layoutMapStops(stops, { compact = false } = {}) {
  const points = mapPositions(stops).map((p) => ({...p, y:p.y+35}));
  if (compact || points.length>MAP_SLOTS.length) {
    for (let pass=0;pass<60;pass++) {
      for (let i=0;i<points.length;i++) for (let j=i+1;j<points.length;j++) {
        let dx=points[j].x-points[i].x,dy=points[j].y-points[i].y;
        const distance=Math.hypot(dx,dy);
        if (distance>=50) continue;
        if (distance<.01) { const angle=i*2.4+j*.61;dx=Math.cos(angle);dy=Math.sin(angle); }
        const ratio=(50-distance)/(Math.hypot(dx,dy)*2);
        points[i].x-=dx*ratio;points[i].y-=dy*ratio;
        points[j].x+=dx*ratio;points[j].y+=dy*ratio;
      }
      points.forEach((p)=>{p.x=Math.min(590,Math.max(50,p.x));p.y=Math.min(470,Math.max(80,p.y));});
    }
    return points;
  }
  const memo=new Map();
  function assign(index,mask) {
    if (index===points.length) return {cost:0};
    const key=`${index}:${mask}`;
    if(memo.has(key)) return memo.get(key);
    let best={cost:Infinity};
    MAP_SLOTS.forEach((slot,j)=>{
      if (mask & (1<<j)) return;
      const cost=(slot.x-points[index].x)**2+(slot.y-points[index].y)**2*1.3+assign(index+1,mask|(1<<j)).cost;
      if(cost<best.cost) best={cost,slot:j};
    });
    memo.set(key,best);return best;
  }
  let mask=0;
  return points.map((point,index)=>{
    const choice=assign(index,mask).slot; mask|=1<<choice;
    return {...point,...MAP_SLOTS[choice]};
  });
}

let mapSerial=0;
export function mapSvg(stops, { solvedIds = [], interactive = false, pathIds = [], compact = false } = {}) {
  compact ||= stops.length>MAP_SLOTS.length;
  const points=layoutMapStops(stops,{compact}),byId=new Map(points.map((p)=>[p.stop.id,p]));
  const path=pathIds.map((id)=>byId.get(id)).filter(Boolean);
  const id=`sketch-map-${++mapSerial}`;
  const trail=path.map((p,i)=>i?`Q${(path[i-1].x+p.x)/2+12} ${(path[i-1].y+p.y)/2-14} ${p.x} ${p.y}`:`M${p.x} ${p.y}`).join(' ');
  return `<svg class="map-svg handdrawn-map ${compact?'compact':''}" viewBox="0 0 640 540" role="${interactive?'group':'img'}" aria-label="公开地点的手绘探索图，点位已避让排布，非导航地图">
    ${mapScenery(stops,id)}
    <g class="sketch-heading" aria-hidden="true"><path d="M35 34L179 31L177 61L34 65Z" fill="#e4c79d" opacity=".7"/><text x="47" y="53">SHANGHAI / 城市漫游</text></g>
    <g class="map-compass sketch-compass" transform="translate(590 47) rotate(7)" aria-hidden="true"><path d="M0-12L8 12L0 7L-8 12Z" fill="#49766c"/><path d="M0-12V7M-13 17L13 17" fill="none" stroke="#697a67"/><text x="0" y="-18" text-anchor="middle">北</text></g>
    ${path.length>1?`<path class="red-thread sketch-trail" d="${trail}" pathLength="1" fill="none" stroke="#b0785c" stroke-width="3.5" stroke-linecap="round"/>`:''}
    ${points.map(({stop,x,y},index)=>{
      const done=solvedIds.includes(stop.id),name=Array.from(stop.name),lines=[name.slice(0,9).join(''),name.slice(9,18).join('')].filter(Boolean);
      return `<g class="map-node ${done?'map-node-done':''}" style="--node-delay:${index*.16}s" transform="translate(${x.toFixed(2)} ${y.toFixed(2)})">${interactive?`<a href="#point-${escape(stop.id)}" data-point="${escape(stop.id)}" aria-label="打开${escape(stop.name)}${done?'，已完成':''}">`:''}<title>${escape(stop.name)}${done?' · 已完成':''}</title>
        ${compact?`<circle r="20" fill="${done?'#367b6b':'#fffaf0'}" stroke="#567d6b" stroke-width="2"/><text class="sketch-number" y="6" text-anchor="middle" fill="${done?'#fffaf0':'#345a50'}">${index+1}</text>`:`<rect class="map-hit" x="-88" y="-76" width="176" height="140" rx="16" fill="transparent"/><ellipse cx="3" cy="15" rx="58" ry="9" fill="#bfb18c" opacity=".17"/><g transform="translate(0 -12)">${landmarkDrawing(stop)}</g><g class="sketch-pin" transform="translate(-59 -26) rotate(-6)"><path d="M0 23C-9 13-17 7-17-3A17 17 0 0 1 17-3C17 8 8 14 0 23Z" fill="${done?'#367b6b':'#fcf7e9'}" stroke="#567d6b" stroke-width="1.7"/><text class="sketch-number" x="0" y="3" text-anchor="middle" fill="${done?'#fffaf0':'#345a50'}">${index+1}</text></g>${done?'<g transform="translate(55 -40)"><circle r="12" fill="#367b6b" stroke="#fffaf0" stroke-width="2"/><path d="M-5 0L-1 4L6-4" fill="none" stroke="#fffaf0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>':''}<g class="sketch-label" transform="rotate(${index%2?1:-1})"><path d="M-87 23L85 20L87 63L-84 65Z" fill="#b8aa85" opacity=".13"/><path d="M-87 20L85 18L86 60L-85 62Z" fill="${done?'#e5eedb':'#fffbef'}" stroke="${done?'#98b29b':'#d8c9ab'}" stroke-width="1"/><text class="map-name" text-anchor="middle">${lines.map((line,i)=>`<tspan x="0" y="${lines.length===1?47:36+i*20}">${escape(line)}</tspan>`).join('')}</text></g>`}
      ${interactive?'</a>':''}</g>`;
    }).join('')}
    <text class="sketch-caption" x="27" y="520">地标意象 · 点位已作避让排布 · 非导航地图</text>
  </svg>`;
}

// 一个按需创建的 WebGL 场景。卷曲在顶点着色器上计算，地图以 SVG 保持中文清晰。
export function unfoldMap(host, { reducedMotion = false, onComplete = () => {} } = {}) {
  const canvas = host.querySelector('canvas');
  let gl; let frame; let start; let closed = false; let elapsed = 0; let skipAt = null;
  let program; let buffer; let count = 0; let slowFrames = 0; let lastTime;
  const release = () => {
    if (!gl) return;
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext(); gl = null;
  };
  const complete = () => { if (closed) return; closed = true; cancelAnimationFrame(frame); host.classList.add('unfold-done'); release(); onComplete(); };
  const fallback = () => { host.classList.add('unfold-fallback'); canvas.hidden = true; release(); };
  try {
    if (reducedMotion || !canvas) throw new Error('简化地图演出');
    gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('WebGL 不可用');
    const compile = (type, source) => { const shader = gl.createShader(type); gl.shaderSource(shader, source); gl.compileShader(shader); if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { gl.deleteShader(shader); throw new Error('地图着色器不可用'); } return shader; };
    const vertex = compile(gl.VERTEX_SHADER, `attribute vec2 aPosition; uniform float uProgress; varying vec2 vUv;
      void main(){vUv=(aPosition+1.0)*.5; float fold=1.0-smoothstep(.6,2.2,uProgress); float d=abs(aPosition.x+aPosition.y)*.5; float z=.7*fold*sin(d*3.14159); float x=aPosition.x*(1.0-.14*fold); float y=aPosition.y*.92-z*.28; gl_Position=vec4(x*.96,y*.96,z*.08,1.0+z*.15);}`);
    const fragment = compile(gl.FRAGMENT_SHADER, `precision mediump float; varying vec2 vUv; uniform float uProgress;
      void main(){float fold=1.0-smoothstep(.6,2.2,uProgress); float crease=1.0-.14*fold*exp(-abs(vUv.x+vUv.y-1.0)*12.0); vec3 paper=vec3(.941,.886,.784)*crease; vec2 grid=abs(fract(vUv*12.0)-.5); float line=1.0-step(.485,max(grid.x,grid.y)); float ink=smoothstep(2.2,2.75,uProgress); paper-=vec3(.035)*ink*(1.0-line); float edge=smoothstep(0.0,.008,min(min(vUv.x,1.0-vUv.x),min(vUv.y,1.0-vUv.y))); gl_FragColor=vec4(paper,edge);}`);
    program = gl.createProgram(); gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program); gl.deleteShader(vertex); gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('地图场景无法启动');
    const vertices = []; const segments = 64;
    for (let y=0;y<segments;y++) for(let x=0;x<segments;x++) { const x0=x/segments*2-1,x1=(x+1)/segments*2-1,y0=y/segments*2-1,y1=(y+1)/segments*2-1; vertices.push(x0,y0,x1,y0,x0,y1,x0,y1,x1,y0,x1,y1); }
    count=vertices.length/2; buffer=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buffer); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW); gl.useProgram(program);
    const position=gl.getAttribLocation(program,'aPosition'); gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
    const ratio=Math.min(window.devicePixelRatio || 1,1.5); const bounds=host.getBoundingClientRect(); canvas.width=Math.round(bounds.width*ratio); canvas.height=Math.round(bounds.height*ratio); gl.viewport(0,0,canvas.width,canvas.height);
    canvas.addEventListener('webglcontextlost', () => { if (!closed) fallback(); }, { once:true });
  } catch { fallback(); }
  function tick(now) {
    if (closed) return;
    start ??= now;
    if (lastTime && now-lastTime>55) slowFrames++; lastTime=now;
    if (slowFrames>12 && gl) fallback();
    elapsed = reducedMotion ? 6.4 : (now-start)/1000;
    if (skipAt !== null) elapsed=Math.min(6.4, skipAt.elapsed+(now-skipAt.time)/900*(6.4-skipAt.elapsed));
    host.style.setProperty('--map-progress', Math.min(1,elapsed/6.4));
    host.classList.toggle('map-ink',elapsed>=2.2); host.classList.toggle('map-points',elapsed>=2.75); host.classList.toggle('map-thread',elapsed>=4.4);
    if (gl) { gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform1f(gl.getUniformLocation(program,'uProgress'),elapsed); gl.drawArrays(gl.TRIANGLES,0,count); }
    if (elapsed>=6.4) complete(); else frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
  return { skip(){ if (!closed && skipAt===null) skipAt={time:performance.now(),elapsed}; }, dispose(){ closed=true; cancelAnimationFrame(frame); release(); } };
}
