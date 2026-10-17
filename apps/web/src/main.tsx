import '@fontsource/noto-sans-sc/400.css'
import '@fontsource/noto-sans-sc/500.css'
import '@fontsource/noto-sans-sc/700.css'
import './styles/global.css'

import { BatteryFull, CellSignalFull, WifiHigh } from '@phosphor-icons/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { DesktopFrame, wantsFrame } from './components/DesktopFrame'
import { router } from './router'

const framed = window.self !== window.top
if (framed) document.documentElement.dataset.framed = ''

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch((e: unknown) => console.warn('service worker 注册失败', e))
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {wantsFrame() ? (
      <DesktopFrame />
    ) : (
      <>
        {framed ? <FakeStatusBar /> : null}
        <RouterProvider router={router} />
      </>
    )}
  </StrictMode>,
)

function FakeStatusBar() {
  return (
    <div className="df-status" aria-hidden="true">
      <span>9:41</span>
      <span className="df-status__icons">
        <CellSignalFull size={16} weight="fill" />
        <WifiHigh size={16} weight="bold" />
        <BatteryFull size={22} weight="fill" />
      </span>
    </div>
  )
}
