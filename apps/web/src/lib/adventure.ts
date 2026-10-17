import type { PublicNode } from '../api/types'

/** 只有带坐标的节点能进路线；缺坐标的节点会让归一化包围盒塌成整张世界地图 */
export function routeOf(nodes: PublicNode[]): [number, number][] {
  return nodes.filter((n) => n.poi).map((n) => [n.poi!.lng, n.poi!.lat])
}
