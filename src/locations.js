// OSM 原始 WGS84 坐标；来源对象在 docs/location-audit.md 中逐项记录。
// 地图核对不等于现场踏勘，建筑中心不能宣称为已确认开放的入口。
export const LOCATION_REVISION = '2026-10-17-osm-v1';
const LOCATIONS = {
  peace: { name:'和平饭店北楼',lat:31.2410898,lng:121.4845341,source:'relation/2376366',kind:'building' },
  customs: { name:'江海关大楼',lat:31.2386397,lng:121.4856441,source:'node/476149343',kind:'landmark' },
  hsbc: { name:'原汇丰银行大楼',lat:31.2380045,lng:121.4857569,source:'node/476149515',kind:'landmark' },
  chenyi: { name:'陈毅广场',lat:31.2410283,lng:121.4859637,source:'node/476071294',kind:'statue' },
  bridge: { name:'外白渡桥',lat:31.2448425,lng:121.4855855,source:'node/78589076',kind:'bridge_south_end' },
  postal: { name:'上海邮政总局大楼',lat:31.2464746,lng:121.4805035,source:'way/11629370',kind:'building' },
  congress: { name:'中共一大会址',lat:31.2220629,lng:121.4706929,source:'way/372180467',kind:'building' },
  zhou: { name:'周公馆',lat:31.2161176,lng:121.4638386,source:'way/206601791',kind:'building' },
  fuxing: { name:'复兴公园北门',lat:31.2205300,lng:121.4650809,source:'node/6877759495',kind:'gate' },
  lujiazui: { name:'陆家嘴中心绿地',lat:31.2406473,lng:121.5024554,source:'node/12958975242',kind:'artwork',address:'浦东新区陆家嘴中心绿地东北侧铜牛雕塑附近公共步道' },
  riverside: { name:'陆家嘴滨江大道',lat:31.2424547,lng:121.4927396,source:'node/1776116855',kind:'footway_junction' },
  sun: { name:'孙中山故居街口',lat:31.2179879,lng:121.4631883,source:'way/206603275',kind:'building' },
  theatre: { name:'上海大剧院',lat:31.2314942,lng:121.4673109,source:'way/39763758',kind:'building' },
  erda: { name:'中共二大会址纪念馆街口',lat:31.2264986,lng:121.4628864,source:'node/602243167',kind:'landmark' },
  yuyang: { name:'渔阳里入口',lat:31.2219814,lng:121.4638157,source:'node/4823869418',kind:'site' },
  sihang: { name:'四行仓库西墙',lat:31.2421294,lng:121.4661459,source:'way/73897418',kind:'west_wall' },
  taiping: { name:'太平桥公园',lat:31.2215911,lng:121.4733589,source:'relation/10369752',kind:'park' },
  museum: { name:'上海博物馆人民广场馆',lat:31.2301907,lng:121.4710338,source:'way/161090899',kind:'building' },
  pearl: { name:'东方明珠',lat:31.2419382,lng:121.4951673,source:'way/40778038',kind:'building' },
  tower: { name:'上海中心大厦',lat:31.2356172,lng:121.5012667,source:'way/165792123',kind:'building' },
  jinmao: { name:'金茂大厦',lat:31.2372502,lng:121.5014197,source:'way/376075961',kind:'building' },
  swfc: { name:'上海环球金融中心',lat:31.2365768,lng:121.5030405,source:'way/10691100',kind:'building' },
};

export function locationCoordinates(id) {
  const location = LOCATIONS[id];
  if (!location) throw new Error('缺少已核对的地点坐标。');
  return { lat:location.lat, lng:location.lng };
}

export function refreshStopLocation(stop) {
  const location = LOCATIONS[stop?.id];
  // 不覆盖同 ID 的自定义地点；只更新已知同名地标，不更改剧情或解锁条件。
  if (!location || location.name !== stop.name) return stop;
  return { ...stop, ...(location.address?{address:location.address}:{}), coordinates:locationCoordinates(stop.id), coordinateSystem:'WGS84', coordinatesReviewStatus:'map_verified', coordinateRevision:LOCATION_REVISION, coordinateSource:{ url:`https://www.openstreetmap.org/${location.source}`, kind:location.kind, checkedAt:'2026-10-17', fieldVerified:false } };
}

export function refreshRouteLocations(route) {
  return route?.stops ? { ...route, stops:route.stops.map(refreshStopLocation) } : route;
}

export function refreshGameLocations(game) {
  return game?.route ? { ...game, route:refreshRouteLocations(game.route) } : game;
}
