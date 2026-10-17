package agent

import "github.com/luobochuanqi/metropuzzle/apps/server/internal/model"

// ThemeTags 创建页的主题标签池。每个 label 都必须含 themeLexicon 的触发词（见 tags_test.go），
// 否则选中后拼出的 theme 在 S0 只能退回切词，召回质量会塌。
var ThemeTags = []model.ThemeTag{
	{Key: "wanguo", Label: "万国建筑", Group: "风格", Hot: true},
	{Key: "old-house", Label: "老房子寻踪", Group: "风格"},
	{Key: "villa", Label: "洋房里弄", Group: "风格"},
	{Key: "skyline", Label: "摩天天际线", Group: "风格", Hot: true},
	{Key: "garden", Label: "江南园林", Group: "风格", Hot: true},
	{Key: "watertown", Label: "古镇水乡", Group: "风格"},
	{Key: "plane-tree", Label: "梧桐马路", Group: "风格", Hot: true},
	{Key: "neon", Label: "霓虹夜景", Group: "风格"},

	{Key: "old-shanghai", Label: "老上海记忆", Group: "主题", Hot: true},
	{Key: "republic", Label: "民国往事", Group: "主题"},
	{Key: "red", Label: "红色初心", Group: "主题"},
	{Key: "finance", Label: "金融陆家嘴", Group: "主题"},
	{Key: "food", Label: "城市美食", Group: "主题", Hot: true},
	{Key: "snack", Label: "市井小吃", Group: "主题"},
	{Key: "books", Label: "书店漫游", Group: "主题"},
	{Key: "film", Label: "电影取景地", Group: "主题"},
	{Key: "art", Label: "艺术看展", Group: "主题"},
	{Key: "literature", Label: "文学散步", Group: "主题"},

	{Key: "coffee", Label: "咖啡探店", Group: "氛围", Hot: true},
	{Key: "stroll", Label: "慢慢散步", Group: "氛围"},
	{Key: "night-walk", Label: "夜游打卡", Group: "氛围", Hot: true},
	{Key: "riverside", Label: "滨江吹风", Group: "氛围"},
	{Key: "fireworks", Label: "烟火人间", Group: "氛围"},
	{Key: "tea", Label: "下午茶时光", Group: "氛围"},
	{Key: "evening", Label: "晚上出发", Group: "氛围"},
	{Key: "trendy", Label: "网红打卡", Group: "氛围"},
	{Key: "bridges", Label: "桥与河", Group: "氛围"},

	{Key: "family", Label: "亲子同行", Group: "人群", Hot: true},
	{Key: "kids", Label: "带孩子遛弯", Group: "人群"},
	{Key: "household", Label: "家庭出游", Group: "人群"},
	{Key: "couple", Label: "情侣漫步", Group: "人群"},
	{Key: "solo", Label: "独自citywalk", Group: "人群"},
	{Key: "old-friends", Label: "老友叙旧", Group: "人群"},
	{Key: "breakfast", Label: "早餐搭子", Group: "人群"},
}
