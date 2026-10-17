// design-system §7.3：禁止在组件里写裸数字 z-index
export const Z = {
  base: 0,
  mapCanvas: 10,
  mapOverlay: 20,
  stickyBar: 30,
  drawer: 40,
  modal: 50,
  toast: 60,
  grain: 70,
} as const
