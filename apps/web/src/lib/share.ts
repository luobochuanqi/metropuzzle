import { toast } from '../components/ui'

/** 系统分享优先；不支持或失败时复制链接。用户主动取消不算失败 */
export async function shareLink(title: string, url = location.href) {
  if (navigator.share) {
    try {
      await navigator.share({ title, url })
      return
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      console.warn('系统分享失败，改为复制链接', e)
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    toast('链接已复制，发给朋友吧')
  } catch (e) {
    console.warn('复制链接失败', e)
    toast(`复制失败，请手动复制：${url}`)
  }
}
