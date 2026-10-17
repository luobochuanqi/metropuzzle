import { renderSVG } from 'uqr'
import './desktop.css'

/**
 * 宽屏演示：把 H5 原样装进手机外框。用 iframe 而不是缩放容器——
 * 里面的 100dvh、position:fixed、滚动行为与真机完全一致，页面代码零感知。
 */
export function DesktopFrame() {
  const inner = new URL(window.location.href)
  inner.searchParams.set('bare', '1')
  const qr = renderSVG(window.location.href, { border: 1, whiteColor: '#ffffff', blackColor: '#111827' })
  return (
    <div className="df">
      <aside className="df__side">
        <img className="df__logo" src="/icons/icon.svg" alt="" />
        <h1 className="df__name">都市谜境</h1>
        <p className="df__slogan">一句话生成你的城市解谜探险</p>
        <ul className="df__points">
          <li>AI 分钟级生成定向探险路线与谜题</li>
          <li>真实街区实地解谜 · 组队协作</li>
          <li>门票 / 餐饮 / 酒店 / 高铁 按剧情挂载</li>
        </ul>
        <div className="df__qr">
          <span dangerouslySetInnerHTML={{ __html: qr }} />
          <p>手机扫码体验完整版</p>
        </div>
        <p className="df__foot">携程 AI Hackathon 参赛作品</p>
      </aside>
      <div className="df__phone">
        <div className="df__screen">
          <iframe title="都市谜境" src={inner.toString()} allow="camera; geolocation; clipboard-write; web-share" />
        </div>
        <div className="df__island" />
      </div>
    </div>
  )
}

/** 顶层窗口且足够宽时才套外框；?bare=1 或在 iframe 里一律直出 H5 */
export function wantsFrame(): boolean {
  return window.self === window.top && window.innerWidth >= 900 && !new URLSearchParams(window.location.search).has('bare')
}
