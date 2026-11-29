export const foldSearchText = (value: string) =>
  value.normalize("NFKC").toLowerCase();

// 只折叠编号内部的连字符，保留字段边界、负号和纯数字区间。
const compactIdentifiers = (text: string) =>
  text.replace(/\b[a-z]{2,}[a-z0-9]*(?:-[a-z0-9]+)+\b/g, (id) =>
    id.replaceAll("-", ""),
  );

export const includesSearchTerm = (text: string, term: string) =>
  text.includes(term) ||
  // B03 是柜号，不能因格栅编号末尾的 B-03 命中另一柜。
  (/\b[a-z]{2}/.test(term) &&
    compactIdentifiers(text).includes(compactIdentifiers(term)));
