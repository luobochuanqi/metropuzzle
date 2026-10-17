import { PLACE_PHOTOS } from './place-photos.js';

const escape=(value='')=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function photoFor(stop) {
  const photo=PLACE_PHOTOS[stop?.id];
  return photo?.name===stop?.name ? photo : null;
}
function credit(photo) {
  return `<a href="${escape(photo.source)}" target="_blank" rel="noopener noreferrer">${escape(photo.author)}</a> · <a href="${escape(photo.licenseUrl)}" target="_blank" rel="noopener noreferrer">${escape(photo.license)}</a>`;
}
// 大图、缩略图共用同一地点资源；只由当前已公开的地点调用。
export function placeImage(stop,{hero=false}={}) {
  const photo=photoFor(stop);
  if(!photo)return '';
  const image=`<span class="place-photo-frame"><img data-place-photo src="${escape(photo.src)}" alt="${hero?escape(photo.alt):''}" width="${photo.width}" height="${photo.height}" loading="${hero?'eager':'lazy'}" decoding="async"/><span class="place-photo-unavailable">图片暂不可用</span></span>`;
  return hero ? `<figure class="place-photo">${image}<figcaption><span>实景资料 · 以现场为准</span><details class="place-photo-credit"><summary>图片来源</summary><div>${credit(photo)}<p>Wikimedia Commons · 已缩小并转换为 WebP，展示时按容器裁切。</p><a href="${escape(photo.src)}" target="_blank" rel="noopener noreferrer">查看完整图片 ↗</a></div></details></figcaption></figure>` : `<span class="place-thumb" aria-hidden="true">${image}</span>`;
}
export function placeImageCredits(stops) {
  const photos=[...new Map(stops.map(stop=>[stop.id,photoFor(stop)]).filter(([,photo])=>photo)).values()];
  if(!photos.length)return '';
  return `<details class="place-image-credits"><summary>地点图片来源</summary><ul>${photos.map(photo=>`<li><strong>${escape(photo.name)}</strong><span>${credit(photo)}</span></li>`).join('')}</ul><p>实景摄影资料来自 Wikimedia Commons，按比例缩小并转换为 WebP；展示时按容器裁切，现场景观可能变化。</p></details>`;
}
export function handlePlaceImageError(event) {
  const image=event.target;
  if(!image?.matches?.('img[data-place-photo]'))return;
  image.closest('.place-photo-frame')?.classList.add('is-unavailable');
  console.warn('地点图片未加载：',image.getAttribute('src'));
}
