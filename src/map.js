const escape = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));

// 经度按本地纬度校正，横纵使用相同缩放；点位不因标签避让而移动。
export function mapPositions(stops) {
  if (!stops.length) return [];
  const lngs = stops.map((s) => s.coordinates.lng), lats = stops.map((s) => s.coordinates.lat);
  const cx = (Math.min(...lngs) + Math.max(...lngs)) / 2, cy = (Math.min(...lats) + Math.max(...lats)) / 2;
  const longitudeScale = Math.cos(cy * Math.PI / 180);
  const scale = Math.max((Math.max(...lngs) - Math.min(...lngs)) * longitudeScale, Math.max(...lats) - Math.min(...lats), .003) / 320;
  return stops.map((stop) => ({ stop, x:320 + (stop.coordinates.lng-cx)*longitudeScale/scale, y:270 - (stop.coordinates.lat-cy)/scale }));
}

export function relativeDirection(from, to) {
  const dx = (to.coordinates.lng-from.coordinates.lng)*Math.cos((from.coordinates.lat+to.coordinates.lat)/2*Math.PI/180);
  const dy = to.coordinates.lat-from.coordinates.lat;
  if (Math.hypot(dx,dy)<.000001) return '参照点';
  const directions = ['北','东北','东','东南','南','西南','西','西北'];
  return `${directions[(Math.round(Math.atan2(dx,dy)/(Math.PI/4))+8)%8]}侧`;
}

const overlaps = (a,b,gap=8) => a.x < b.x+b.width+gap && a.x+a.width+gap > b.x && a.y < b.y+b.height+gap && a.y+a.height+gap > b.y;
const labelLines = (name) => { const chars=Array.from(name); return [chars.slice(0,8).join(''),chars.slice(8,16).join('')+(chars.length>16?'…':'')].filter(Boolean); };
export function layoutMapStops(stops, { compact = false } = {}) {
  const points=mapPositions(stops);
  if (compact) return points;
  const placed=[];
  [...points].sort((a,b)=>a.y-b.y || a.x-b.x).forEach((point)=>{
    const lines=labelLines(point.stop.name), width=Math.max(100,Math.max(...lines.map(s=>Array.from(s).length))*20+24), height=lines.length>1?66:44;
    const candidates=[];
    for (const offset of [0,-52,52,-104,104,-156,156,-208,208]) {
      candidates.push({x:point.x+24,y:point.y-height/2+offset},{x:point.x-width-24,y:point.y-height/2+offset});
    }
    candidates.push({x:point.x-width/2,y:point.y-height-24},{x:point.x-width/2,y:point.y+24});
    for (let y=86;y+height<=492;y+=74) for (let x=24;x+width<=616;x+=196) candidates.push({x,y});
    const options=candidates.map(c=>({...c,width,height})).filter(c=>c.x>=20 && c.x+width<=620 && c.y>=82 && c.y+height<=492);
    const score=(c)=>{
      const labelCollisions=placed.filter(p=>overlaps(c,p)).length;
      const pointCollisions=points.filter(p=>p.x>c.x-12 && p.x<c.x+width+12 && p.y>c.y-12 && p.y<c.y+height+12).length;
      const nearX=Math.max(c.x,Math.min(point.x,c.x+width)), nearY=Math.max(c.y,Math.min(point.y,c.y+height));
      return labelCollisions*1e8+pointCollisions*1e6+(nearX-point.x)**2+(nearY-point.y)**2;
    };
    point.label=options.reduce((best,c)=>score(c)<score(best)?c:best,options[0]);
    point.label.lines=lines;placed.push(point.label);
  });
  return points;
}

export function mapSvg(stops, { solvedIds = [], interactive = false, pathIds = [], compact = false, selectedId = '', selectionOnly = false } = {}) {
  compact ||= stops.length>9;
  const points=layoutMapStops(stops,{compact}),byId=new Map(points.map((p)=>[p.stop.id,p]));
  const path=pathIds.map((id)=>byId.get(id)).filter(Boolean);
  const trail=path.map((p,i)=>i?`C${path[i-1].x} ${(path[i-1].y+p.y)/2} ${p.x} ${(path[i-1].y+p.y)/2} ${p.x} ${p.y}`:`M${p.x} ${p.y}`).join(' ');
  return `<svg class="map-svg direction-map ${compact?'compact':''}" viewBox="0 0 640 540" role="${interactive?'group':'img'}" aria-label="探索方位图，上北下南，点位按实际坐标排列${path.length>1?'，连线不代表步行路线':''}">
    <path d="M0 0H640V540H0Z" fill="var(--map-base)"/>
    <g aria-hidden="true" class="direction-terrain"><path d="M-20 85C90 20 125 120 196 67S330 37 371 113S489 65 548 119S626 198 675 180V580H-20Z" fill="var(--map-land)"/><path d="M-20 300C96 230 170 371 236 316S368 207 419 267S559 367 665 285V580H-20Z" fill="var(--map-land-soft)"/><path d="M-10 187C112 116 144 270 248 190S427 155 468 205S577 268 655 214M-20 440C84 378 135 461 234 405S349 354 449 410S575 495 665 424" fill="none" stroke="var(--map-contour)" stroke-width="1.4"/></g>
    <text class="direction-city" x="28" y="42">SHANGHAI</text>
    <g class="direction-compass" transform="translate(584 44)" aria-hidden="true"><text x="0" y="-17" text-anchor="middle">北 N</text><path d="M0-8L6 10L0 6L-6 10Z" fill="var(--accent)"/><path d="M-17 6H-10M10 6H17" stroke="var(--map-muted)"/><text x="0" y="30" text-anchor="middle">南</text><text x="-29" y="10" text-anchor="middle">西</text><text x="29" y="10" text-anchor="middle">东</text></g>
    ${path.length>1?`<path class="red-thread direction-trail" d="${trail}" pathLength="1" fill="none" stroke="var(--accent)" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/>`:''}
    ${points.filter(p=>p.label).map(({x,y,label:l})=>`<path class="direction-leader" d="M${x} ${y}L${Math.max(l.x,Math.min(x,l.x+l.width))} ${Math.max(l.y,Math.min(y,l.y+l.height))}" fill="none" stroke="var(--map-muted)" stroke-opacity=".55" stroke-width="1"/>`).join('')}
    ${[...points].sort((a,b)=>Number(a.stop.id===selectedId)-Number(b.stop.id===selectedId)).map(({stop,x,y,label:l})=>{
      const index=points.findIndex(p=>p.stop.id===stop.id),done=solvedIds.includes(stop.id),selected=stop.id===selectedId;
      return `<g class="map-node ${done?'map-node-done':''} ${selected?'map-node-selected':''}" style="--node-delay:${index*.12}s">${interactive?`<a href="#point-${escape(stop.id)}" ${selectionOnly?'data-map-select':'data-point'}="${escape(stop.id)}" ${selectionOnly?`role="button" aria-pressed="${selected}"`:''} aria-label="${selectionOnly?'选择':'打开'}${escape(stop.name)}${done?'，已完成':''}">`:''}<title>${escape(stop.name)}${done?' · 已完成':''}</title>
      <circle class="direction-point-hit" cx="${x}" cy="${y}" r="20" fill="transparent"/>
      ${selected?`<circle class="direction-halo" cx="${x}" cy="${y}" r="18" fill="var(--accent)" fill-opacity=".16"/><circle cx="${x}" cy="${y}" r="11" fill="none" stroke="var(--accent)" stroke-opacity=".6"/>`:''}
      <circle class="direction-dot" cx="${x}" cy="${y}" r="${selected?6:4.5}" fill="${selected?'var(--accent)':done?'var(--map-muted)':'var(--accent)'}" stroke="${done&&!selected?'#ffffff':'var(--map-base)'}" stroke-width="1.5"/>
      ${compact?`<text class="direction-number" x="${x+13}" y="${y+5}">${index+1}</text>`:`<g class="direction-label"><path class="direction-label-hit" d="M${l.x+6} ${l.y}H${l.x+l.width-6}Q${l.x+l.width} ${l.y} ${l.x+l.width} ${l.y+6}V${l.y+l.height-6}Q${l.x+l.width} ${l.y+l.height} ${l.x+l.width-6} ${l.y+l.height}H${l.x+6}Q${l.x} ${l.y+l.height} ${l.x} ${l.y+l.height-6}V${l.y+6}Q${l.x} ${l.y} ${l.x+6} ${l.y}Z" fill="var(--map-label)" fill-opacity=".92"/><text class="map-name" x="${l.x+12}" y="${l.y+(l.lines.length>1?26:29)}">${l.lines.map((line,i)=>`<tspan x="${l.x+12}" dy="${i?24:0}">${escape(line)}</tspan>`).join('')}</text></g>`}
      ${interactive?'</a>':''}</g>`;
    }).join('')}
    <text class="direction-caption" x="28" y="519">上北下南 · ${path.length>1?'连线仅示意方位':'仅展示地点方位'}</text>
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
      void main(){float fold=1.0-smoothstep(.6,2.2,uProgress); float crease=1.0-.14*fold*exp(-abs(vUv.x+vUv.y-1.0)*12.0); vec3 paper=vec3(.91,.96,.94)*crease; vec2 grid=abs(fract(vUv*12.0)-.5); float line=1.0-step(.485,max(grid.x,grid.y)); float ink=smoothstep(2.2,2.75,uProgress); paper-=vec3(.035)*ink*(1.0-line); float edge=smoothstep(0.0,.008,min(min(vUv.x,1.0-vUv.x),min(vUv.y,1.0-vUv.y))); gl_FragColor=vec4(paper,edge);}`);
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
