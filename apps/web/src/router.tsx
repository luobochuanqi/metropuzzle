import { createBrowserRouter } from 'react-router'

// 每屏懒加载；maplibre / three.js 只随用到地图的屏下载
export const router = createBrowserRouter([
  {
    lazy: () => import('./pages/TabLayout'),
    children: [
      { index: true, lazy: () => import('./pages/Home') },
      { path: 'community', lazy: () => import('./pages/community/Community') },
      { path: 'events', lazy: () => import('./pages/events/Events') },
      { path: 'me', lazy: () => import('./pages/Me') },
    ],
  },
  { path: 'create', lazy: () => import('./pages/create/Create') }, // 标签式多步生成
  { path: 'a/:id', lazy: () => import('./pages/AdventureDetail') },
  { path: 'a/:id/services', lazy: () => import('./pages/Services') },
  { path: 'contract/:id', lazy: () => import('./pages/Contract') }, // 签约 + 地图展开
  { path: 'play/:sid', lazy: () => import('./pages/play/PlayMap') },
  { path: 'play/:sid/node/:nodeId', lazy: () => import('./pages/play/TaskPage') },
  { path: 'play/:sid/finale', lazy: () => import('./pages/play/Finale') },
  { path: 'play/:sid/result', lazy: () => import('./pages/Result') }, // 结算 + 纪念海报
  { path: 'post/new', lazy: () => import('./pages/community/PostNew') },
  { path: 'post/:id', lazy: () => import('./pages/community/PostDetail') },
  { path: 'ranks', lazy: () => import('./pages/Ranks') },
  { path: 'events/new', lazy: () => import('./pages/events/EventNew') },
  { path: 'events/:id', lazy: () => import('./pages/events/EventDetail') },
  { path: 'events/:id/console', lazy: () => import('./pages/events/Console') }, // 组织方控制台：报名名单 / 实时看板 / 广播
  { path: 'lobby', lazy: () => import('./pages/Lobby') },
  { path: 'join/:sid', lazy: () => import('./pages/Join') },
  { path: 's/:sid', lazy: () => import('./pages/Share') },
  { path: '*', lazy: () => import('./pages/NotFound') },
])
