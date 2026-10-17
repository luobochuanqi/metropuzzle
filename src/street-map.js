import { mapSvg } from './map.js';
import { mapConfig } from '../public/map-config.js';
import { loadWalkingRoute, walkingRouteLabel } from './walking-route.js';
import { refreshStopLocation } from './locations.js';

const escape = (value = '') => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const views = new Map();
const defaults = { tileUrl:'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom:19, attributionName:'OpenStreetMap contributors', attributionUrl:'https://www.openstreetmap.org/copyright' };

// 只传入当前公开点位；不把整条活动、题目或隐藏地点写入地图节点。
export function streetMapData(stops, options = {}) {
  stops = stops.map(refreshStopLocation);
  const points = stops.filter(s => Number.isFinite(s.coordinates?.lat) && Number.isFinite(s.coordinates?.lng) && Math.abs(s.coordinates.lat)<85 && Math.abs(s.coordinates.lng)<=180).map((s,i) => ({ id:String(s.id), name:String(s.name), coordinates:{lat:s.coordinates.lat,lng:s.coordinates.lng}, number:i+1, done:(options.solvedIds || []).includes(s.id) }));
  const ids = new Set(points.map(s=>s.id));
  return { points, pathIds:(options.pathIds || []).filter(id=>ids.has(id)), selectedId:ids.has(options.selectedId)?options.selectedId:'', interactive:Boolean(options.interactive), compact:Boolean(options.compact), overlayCard:Boolean(options.overlayCard) };
}
export function streetMap(stops, options = {}) {
  const data = streetMapData(stops,options);
  return `<div class="street-map ${data.compact?'street-map-compact':''}" data-street-map="${escape(JSON.stringify(data))}"><div class="street-map-canvas" role="region" aria-label="上海街道地图，可拖动和缩放"></div><div class="street-map-fallback" hidden>${mapSvg(data.points,{...options,pathIds:[]})}</div><div class="street-map-badge"><strong>上海 · 探索地图</strong><span>${data.points.length} 处已公开地点</span></div><div class="street-map-tools"><button type="button" data-map-fit title="查看全部公开地点和步行路线">全览</button><button type="button" data-map-mode aria-pressed="false" title="切换到离线简图">简图</button></div><p class="street-map-notice" role="status">正在加载街道底图…</p><div class="street-map-caption"><span><i></i>探索地点</span><span class="map-line-key" data-route-status role="status">${data.pathIds.length>1?'正在规划步行路线…':'选择地点，自由探索'}</span><button type="button" data-route-retry hidden>重试路线</button><span class="street-route-note">沿路网步行 · 不含游览时间 · 以现场通行为准</span><span class="street-route-source"><a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noopener noreferrer">路由：OSRM / OSM</a><a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener noreferrer">地图纠错</a></span></div></div>`;
}
export function mountStreetMaps(root, { context = '', onSelect = () => {} } = {}) {
  const disposers=[...root.querySelectorAll('[data-street-map]')].map(host=>{
    const data=JSON.parse(host.dataset.streetMap), canvas=host.querySelector('.street-map-canvas'), fallback=host.querySelector('.street-map-fallback'), notice=host.querySelector('.street-map-notice'), modeButton=host.querySelector('[data-map-mode]'), fitButton=host.querySelector('[data-map-fit]');
    const key=context+':'+data.points.map(p=>`${p.id}@${p.coordinates.lat},${p.coordinates.lng}`).join('|');
    const routeStatus=host.querySelector('[data-route-status]'), retryButton=host.querySelector('[data-route-retry]');
    let map, tiles, disposed=false, timer, observer, loaded=0, failed=0, warned=false, roadPath=[], routeLayers=[], interacted=false, routeState='idle';
    const message=text=>{notice.textContent=text;notice.hidden=!text;};
    const fit=()=>{if(!map||!data.points.length)return;const bounds=window.L.latLngBounds([...data.points.map(p=>[p.coordinates.lat,p.coordinates.lng]),...roadPath]);map.fitBounds(bounds,{paddingTopLeft:[40,100],paddingBottomRight:[55,data.overlayCard?175:65],maxZoom:16,animate:false});};
    const drawRoute=async(retry=false)=>{
      if(!map||data.pathIds.length<2||host.classList.contains('street-map-simple')||routeState==='loading')return;
      routeState='loading';host.dataset.routeState='loading';retryButton.hidden=true;routeStatus.textContent='正在规划步行路线…';
      const byId=new Map(data.points.map(p=>[p.id,p]));
      try {
        const route=await loadWalkingRoute(data.pathIds.map(id=>byId.get(id)),{retry});
        if(disposed)return;
        roadPath=route.geometry.coordinates.map(([lng,lat])=>[lat,lng]);
        routeLayers.forEach(layer=>map.removeLayer(layer));
        routeLayers=[
          window.L.polyline(roadPath,{color:'#fffdf7',weight:8,opacity:.95,interactive:false}),
          window.L.polyline(roadPath,{color:'#316d60',weight:4,opacity:.95,interactive:false,className:'walking-route-line',smoothFactor:0})
        ].map(layer=>layer.addTo(map));
        routeState='ready';host.dataset.routeState='ready';routeStatus.textContent=walkingRouteLabel(route);
        if(!views.has(key)&&!interacted&&!canvas.hidden)fit();
      } catch(error) {
        if(disposed)return;
        routeState='error';host.dataset.routeState='error';routeStatus.textContent='步行路线暂不可用 · 仅显示地点';retryButton.hidden=false;
        console.warn('步行路线未载入：',error.message);
      }
    };
    retryButton.addEventListener('click',()=>drawRoute(true));
    const mode=simple=>{
      host.classList.toggle('street-map-simple',simple);fallback.hidden=!simple;canvas.hidden=simple;modeButton.textContent=simple?'街图':'简图';modeButton.setAttribute('aria-pressed',String(simple));modeButton.title=simple?'切换到街道底图':'切换到离线简图';fitButton.disabled=simple;
      if(simple){if(map&&tiles&&map.hasLayer(tiles))map.removeLayer(tiles);message('当前为离线简图 · 可切回街图');}
      else if(map){map.invalidateSize({pan:false});if(!map.hasLayer(tiles))tiles.addTo(map);message(loaded?'':'正在加载街道底图…');if(routeState==='idle')void drawRoute();}
    };
    modeButton.addEventListener('click',()=>mode(!host.classList.contains('street-map-simple')));
    fitButton.addEventListener('click',fit);
    const boot=source=>{
      if(disposed)return;
      if(!window.L || !data.points.length){mode(true);message(data.points.length?'街道地图暂不可用，已显示简图':'暂无公开地点');return;}
      try {
        const L=window.L;
        // 栅格底图停在整数级，避免文字和道路经过非整数缩放变糊。
        map=L.map(canvas,{zoomControl:false,scrollWheelZoom:false,attributionControl:true,preferCanvas:false,zoomSnap:1,zoomDelta:1,fadeAnimation:false});
        L.control.zoom({position:'topright',zoomInTitle:'放大地图',zoomOutTitle:'缩小地图'}).addTo(map);
        L.control.scale({position:'bottomleft',imperial:false}).addTo(map);
        map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>');
        if(views.has(key)){const v=views.get(key);map.setView(v.center,v.zoom,{animate:false});}else fit();
        canvas.addEventListener('pointerdown',()=>{interacted=true;},{once:true});
        canvas.addEventListener('keydown',()=>{interacted=true;},{once:true});
        data.points.forEach(point=>{
          const selected=point.id===data.selectedId;
          const marker=L.marker([point.coordinates.lat,point.coordinates.lng],{keyboard:false,zIndexOffset:selected?1000:0,title:point.name,icon:L.divIcon({className:'street-marker',html:`<span class="street-pin ${point.done?'is-done':''} ${selected?'is-selected':''}">${point.number}${point.done?'<i>✓</i>':''}</span>`,iconSize:[44,44],iconAnchor:[22,22]})}).addTo(map);
          const label=document.createElement('span');label.textContent=point.name;
          marker.bindTooltip(label,{permanent:selected,direction:'auto',offset:[0,0],className:'street-stop-label'});
          const element=marker.getElement();element.dataset.streetStop=point.id;
          element.setAttribute('aria-label',`${data.interactive?'选择':'查看'}${point.name}${point.done?'，已完成':''}`);
          element.setAttribute('role','button');element.tabIndex=0;
          if(data.interactive)element.setAttribute('aria-pressed',String(selected));
          const select=()=>{if(data.interactive)onSelect(point.id);else marker.openTooltip();};
          element.addEventListener('click',event=>{event.stopPropagation();select();});
          element.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();select();}});
        });
        // 仅加载用户当前可见的瓦片；遵循浏览器缓存，不预下载也不写入离线包。
        tiles=L.tileLayer(source.tileUrl,{maxZoom:source.maxZoom,detectRetina:source.detectRetina!==false,keepBuffer:0,updateWhenIdle:true,attribution:`&copy; <a href="${escape(source.attributionUrl)}" target="_blank" rel="noopener noreferrer">${escape(source.attributionName)}</a>`});
        tiles.on('tileload',()=>{loaded++;clearTimeout(timer);if(!host.classList.contains('street-map-simple'))message(failed?'部分底图未载入，可使用简图':'');});
        tiles.on('tileerror',()=>{failed++;if(!warned){console.warn('街道底图请求失败，可切换简图继续探索。');warned=true;}if(!host.classList.contains('street-map-simple'))message('底图暂未完整载入，可切换简图');});
        if(!navigator.onLine || views.get(key)?.simple)mode(true);else tiles.addTo(map);
        if(host.classList.contains('street-map-simple'))routeStatus.textContent='简图仅展示地点方位';else void drawRoute();
        timer=setTimeout(()=>{if(!disposed&&!loaded&&!host.classList.contains('street-map-simple'))message('底图加载较慢，可切换简图继续探索');},10000);
        let size=[canvas.clientWidth,canvas.clientHeight];
        observer=new ResizeObserver(()=>{if(map&&!disposed&&!canvas.hidden){const next=[canvas.clientWidth,canvas.clientHeight];map.invalidateSize({pan:false});if(next[0]!==size[0]||next[1]!==size[1])fit();size=next;}});observer.observe(canvas);
      } catch(error) {console.warn('街道地图初始化失败：',error.message);mode(true);message('街道地图暂不可用，已显示简图');}
    };
    boot({...defaults,...mapConfig});
    return ()=>{disposed=true;clearTimeout(timer);observer?.disconnect();if(map){views.set(key,{center:map.getCenter(),zoom:map.getZoom(),simple:host.classList.contains('street-map-simple')});if(views.size>30)views.delete(views.keys().next().value);map.remove();}};
  });
  return ()=>disposers.forEach(dispose=>dispose());
}
