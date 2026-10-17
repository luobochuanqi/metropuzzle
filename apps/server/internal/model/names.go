package model

import "strings"

// CoreName 去掉括号注释与分隔后缀，"上海邮政博物馆（邮政总局大楼）" → "上海邮政博物馆"。
// 用于"不点名"校验、笔记提及匹配与携程地标检索。
func CoreName(name string) string {
	for _, sep := range []string{"（", "(", "·"} {
		if i := strings.Index(name, sep); i > 0 {
			name = name[:i]
		}
	}
	return strings.TrimSpace(name)
}
