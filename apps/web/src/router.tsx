import { createBrowserRouter } from 'react-router'

// 路由即屏幕地图（docs/design/experience/screens.md §0.1）；每屏懒加载，three.js 只随游玩屏下载
export const router = createBrowserRouter([
  {
    lazy: () => import('./pages/TabLayout'),
    children: [
      { index: true, lazy: () => import('./pages/Shelf') }, // S1
      { path: 'ranks', lazy: () => import('./pages/Ranks') }, // S2
      { path: 'lobby', lazy: () => import('./pages/Lobby') }, // S3
      { path: 'me', lazy: () => import('./pages/Archive') }, // S11
    ],
  },
  { path: 'a/:id', lazy: () => import('./pages/AdventureDetail') }, // S1-D
  { path: 'a/:id/services', lazy: () => import('./pages/Services') }, // S12
  { path: 'contract', lazy: () => import('./pages/Contract') }, // S4 生成
  { path: 'contract/:id', lazy: () => import('./pages/Contract') }, // S4 已有活动签约
  { path: 'play/:sid', lazy: () => import('./pages/play/PlayMap') }, // S5 + S6
  { path: 'play/:sid/node/:nodeId', lazy: () => import('./pages/play/TaskPage') }, // S7 + S8
  { path: 'play/:sid/finale', lazy: () => import('./pages/play/Finale') }, // S9
  { path: 'play/:sid/result', lazy: () => import('./pages/Result') }, // S10
  { path: 'join/:sid', lazy: () => import('./pages/Join') }, // 组队邀请
  { path: 's/:sid', lazy: () => import('./pages/Share') }, // S13
  { path: '*', lazy: () => import('./pages/NotFound') },
])
