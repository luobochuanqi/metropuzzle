const escape = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
export function mapPositions(stops) {
  if (!stops.length) return [];
  const lngs = stops.map((s) => s.coordinates.lng); const lats = stops.map((s) => s.coordinates.lat);
  const cx = (Math.min(...lngs) + Math.max(...lngs)) / 2; const cy = (Math.min(...lats) + Math.max(...lats)) / 2;
  const scale = Math.max((Math.max(...lngs) - Math.min(...lngs)) * .855, Math.max(...lats) - Math.min(...lats), .003);
  return stops.map((stop) => ({ stop, x: 320 + (stop.coordinates.lng - cx) * .855 / scale * 370, y: 230 - (stop.coordinates.lat - cy) / scale * 290 }));
}
export function mapSvg(stops, { solvedIds = [], interactive = false, pathIds = [], compact = false } = {}) {
  const points = mapPositions(stops); const byId = new Map(points.map((p) => [p.stop.id, p]));
  const path = pathIds.map((id) => byId.get(id)).filter(Boolean);
  return `<svg class="map-svg ${compact ? 'compact' : ''}" viewBox="0 0 640 460" role="img" aria-label="已公开地点的相对位置示意，非导航路网">
    <defs><pattern id="grid-${compact ? 'small' : 'large'}" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="currentColor" stroke-opacity=".08"/></pattern></defs>
    <rect width="640" height="460" fill="var(--surface-raised)"/><rect width="640" height="460" fill="url(#grid-${compact ? 'small' : 'large'})"/>
    <g fill="none" stroke="currentColor" stroke-opacity=".12"><path d="M0 95H640M0 360H640M100 0V460M540 0V460"/><path d="M20 420 165 310 180 80 420 25M260 460 240 290 400 160 620 120" stroke-width="3"/><circle cx="320" cy="230" r="170" stroke-dasharray="2 6"/></g>
    <g class="map-compass" fill="currentColor"><path d="m586 42 7 18-7-4-7 4Z"/><text x="586" y="31" text-anchor="middle">北</text></g>
    ${path.length > 1 ? `<polyline class="red-thread" points="${path.map((p) => `${p.x},${p.y}`).join(' ')}" pathLength="1" fill="none" stroke="var(--thread-color)" stroke-width="3" stroke-linejoin="round"/>` : ''}
    ${points.map(({stop,x,y}, index) => `<g class="map-node ${solvedIds.includes(stop.id) ? 'map-node-done' : ''}" style="--node-delay:${index * .16}s" transform="translate(${x.toFixed(2)} ${y.toFixed(2)})">${interactive ? `<a href="#point-${escape(stop.id)}" data-point="${escape(stop.id)}" aria-label="打开${escape(stop.name)}">` : ''}<circle r="23" fill="var(--surface-raised)" stroke="var(--thread-color)" stroke-width="1.5"/><circle r="17" fill="${solvedIds.includes(stop.id) ? 'var(--thread-color)' : 'var(--surface-raised)'}"/><text text-anchor="middle" dy="5" fill="${solvedIds.includes(stop.id) ? 'var(--text-on-accent)' : 'var(--text-primary)'}" font-size="14">${index+1}</text>${!compact ? `<rect x="-69" y="30" width="138" height="28" rx="2" fill="var(--surface-raised)"/><text class="map-name" text-anchor="middle" y="49">${escape(stop.name)}</text>` : ''}${interactive ? '</a>' : ''}</g>`).join('')}
    <text x="22" y="437" fill="currentColor" opacity=".65" font-size="12">上海 · 相对位置示意</text>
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
