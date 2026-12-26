"use strict";

const path = require("path");

global.window = {};
require(path.join(__dirname, "..", "data.js"));
require(path.join(__dirname, "..", "insight.js"));

const data = global.window.SXGO;
const insight = global.window.SXGOInsight;
const errors = [];
const allowedStatuses = new Set(["verified", "reported", "candidate", "pending", "caution"]);
const sourceIds = new Set(data.sources.map((source) => source.id));
const recordIds = new Set();
const normalizedNames = new Set();

function assert(condition, message) {
  if (!condition) errors.push(message);
}

assert(data.records.length >= 200, "数据量异常：少于 200 条记录");
assert(data.sources.length >= 5, "来源异常：少于 5 组来源");
assert(/^\d{4}-\d{2}-\d{2}$/.test(data.researchedAt), "researchedAt 必须是 YYYY-MM-DD");

data.sources.forEach((source) => {
  assert(source.id && source.title && source.type && source.date, `来源字段不完整：${source.id || "unknown"}`);
  assert(/^https:\/\//.test(source.url), `来源必须使用 HTTPS：${source.id}`);
});

data.records.forEach((record) => {
  assert(!recordIds.has(record.id), `记录 ID 重复：${record.id}`);
  recordIds.add(record.id);
  const normalized = insight.normalize(record.name);
  assert(!normalizedNames.has(normalized), `名称重复：${record.name}`);
  normalizedNames.add(normalized);
  assert(record.name && record.company && record.category && record.products && record.scope, `必要字段缺失：${record.name || record.id}`);
  assert(allowedStatuses.has(record.status), `未知状态：${record.name} / ${record.status}`);
  assert(Array.isArray(record.sources) && record.sources.length > 0, `缺少来源：${record.name}`);
  record.sources.forEach((sourceId) => assert(sourceIds.has(sourceId), `引用不存在的来源：${record.name} / ${sourceId}`));
  const audit = insight.audit(record);
  assert(Number.isInteger(audit.total) && audit.total >= 0 && audit.total <= 100, `评分越界：${record.name} / ${audit.total}`);
  assert(audit.dimensions.reduce((sum, item) => sum + item.value, 0) === audit.total, `评分合计错误：${record.name}`);
  insight.alternatives(record, 3).forEach((item) => {
    assert(item.record.category === record.category, `替代项跨行业：${record.name} -> ${item.record.name}`);
    assert(["verified", "reported", "candidate"].includes(item.record.status), `替代项状态不安全：${record.name} -> ${item.record.name}`);
  });
});

// Reordering the data or upgrading a brand's evidence must not lose saved entries.
const eligible = data.records.filter((r) => ["verified", "reported", "candidate"].includes(r.status));
const ineligible = data.records.filter((r) => ["pending", "caution"].includes(r.status));
const oldIds = eligible.map((r) => "candidate-999-" + r.name);
const restored = insight.restoreSavedIds([
  ...oldIds, ...data.records.map((r) => r.id),
  ...ineligible.map((r) => "verified-001-" + r.name),
  null, 42, "candidate-000-已移除的测试条目",
]);
assert(restored.size === eligible.length, "清单含有重复、已移除或不可加入的条目");
assert(Array.from(restored).every((id, i) => id === eligible[i].id), "清单恢复顺序错误");
assert(insight.restoreSavedIds(oldIds).size === eligible.length, "清单中重新编号的条目丢失");
assert(insight.restoreSavedIds(null).size === 0, "无效清单应为空");

if (errors.length) {
  console.error(`数据校验失败（${errors.length} 项）：`);
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}

const counts = data.records.reduce((result, record) => {
  result[record.status] = (result[record.status] || 0) + 1;
  return result;
}, {});

console.log(`数据校验通过：${data.records.length} 条记录，${data.sources.length} 组来源，${new Set(data.records.map((record) => record.category)).size} 个行业。`);
console.log(JSON.stringify(counts));

