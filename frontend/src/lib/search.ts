/**
 * 本地列表搜索匹配：忽略大小写，支持空格分隔的多个关键词（需全部命中）。
 * 例：keyword="美食 2025" 可匹配标题为「美食合集 2025-01-01」的项。
 */
export function matchesKeyword(
  keyword: string,
  fields: Array<string | number | null | undefined>
): boolean {
  const terms = keyword
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  if (terms.length === 0) return true
  const haystack = fields
    .filter((value) => value !== null && value !== undefined && value !== "")
    .join(" ")
    .toLowerCase()
  return terms.every((term) => haystack.includes(term))
}
