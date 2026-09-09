(function () {
  "use strict";

  const data = window.SXGO;
  if (!data) return;

  const records = data.records;
  const sourceById = new Map(data.sources.map(function (source) { return [source.id, source]; }));
  const statusMeta = data.statusMeta;
  const statusOrder = { verified: 5, reported: 4, candidate: 3, caution: 2, pending: 1 };
  const accents = {
    verified: "#d9f2be",
    reported: "#dcefeb",
    candidate: "#f7eab7",
    caution: "#f4d6d1",
    pending: "#e8ece9"
  };
  const collator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });

  const elements = {
    statCompanies: document.getElementById("statCompanies"),
    statCategories: document.getElementById("statCategories"),
    statSources: document.getElementById("statSources"),
    searchInput: document.getElementById("searchInput"),
    categoryFilter: document.getElementById("categoryFilter"),
    statusFilter: document.getElementById("statusFilter"),
    quickFilters: document.getElementById("quickFilters"),
    sortSelect: document.getElementById("sortSelect"),
    cardGrid: document.getElementById("cardGrid"),
    resultCount: document.getElementById("resultCount"),
    emptyState: document.getElementById("emptyState"),
    resetFilters: document.getElementById("resetFilters"),
    loadMore: document.getElementById("loadMore"),
    sourceGrid: document.getElementById("sourceGrid"),
    openList: document.getElementById("openList"),
    ctaOpenList: document.getElementById("ctaOpenList"),
    closeList: document.getElementById("closeList"),
    supportDrawer: document.getElementById("supportDrawer"),
    drawerBackdrop: document.getElementById("drawerBackdrop"),
    drawerItems: document.getElementById("drawerItems"),
    drawerEmpty: document.getElementById("drawerEmpty"),
    copyList: document.getElementById("copyList"),
    exportList: document.getElementById("exportList"),
    listCount: document.getElementById("listCount"),
    detailDialog: document.getElementById("detailDialog"),
    closeDialog: document.getElementById("closeDialog"),
    dialogContent: document.getElementById("dialogContent"),
    toast: document.getElementById("toast"),
    shareSite: document.getElementById("shareSite"),
    githubLink: document.getElementById("githubLink"),
    issueLink: document.getElementById("issueLink")
  };

  const state = {
    query: "",
    category: "all",
    status: "support",
    sort: "evidence",
    visible: 24,
    saved: loadSaved()
  };
  let toastTimer;

  function loadSaved() {
    try {
      const stored = JSON.parse(localStorage.getItem("sxgo-support-list") || "[]");
      return new Set(Array.isArray(stored) ? stored.filter(function (id) {
        return records.some(function (record) { return record.id === id; });
      }) : []);
    } catch (error) {
      return new Set();
    }
  }

  function saveSaved() {
    try {
      localStorage.setItem("sxgo-support-list", JSON.stringify(Array.from(state.saved)));
    } catch (error) {
      showToast("浏览器阻止了本地存储，本次清单仍可继续使用");
    }
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function safeUrl(value) {
    return /^https:\/\//i.test(value || "") ? value : "";
  }

  function normalize(value) {
    return String(value || "").toLowerCase().replace(/[\s·•/\\_,，。；;:：()（）\-—]+/g, "");
  }

  function setupStats() {
    const categories = new Set(records.map(function (record) { return record.category; }));
    elements.statCompanies.textContent = records.length;
    elements.statCategories.textContent = categories.size;
    elements.statSources.textContent = data.sources.length;
  }

  function setupCategories() {
    const counts = new Map();
    records.forEach(function (record) {
      counts.set(record.category, (counts.get(record.category) || 0) + 1);
    });
    const categories = Array.from(counts.keys()).sort(collator.compare);
    categories.forEach(function (category) {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = category + "（" + counts.get(category) + "）";
      elements.categoryFilter.appendChild(option);
    });

    const quickCategories = Array.from(counts.entries())
      .sort(function (a, b) { return b[1] - a[1] || collator.compare(a[0], b[0]); })
      .slice(0, 8)
      .map(function (entry) { return entry[0]; });
    elements.quickFilters.innerHTML = ["all"].concat(quickCategories).map(function (category) {
      const label = category === "all" ? "全部" : category;
      return '<button type="button" data-category="' + escapeHtml(category) + '" class="' + (category === state.category ? "active" : "") + '">' + escapeHtml(label) + "</button>";
    }).join("");
  }

  function sourceCards() {
    elements.sourceGrid.innerHTML = data.sources.map(function (source) {
      return '<article class="source-card">' +
        '<span>' + escapeHtml(source.type) + " · " + escapeHtml(source.date) + "</span>" +
        "<h3>" + escapeHtml(source.title) + "</h3>" +
        "<p>" + escapeHtml(source.note) + "</p>" +
        '<a href="' + escapeHtml(source.url) + '" target="_blank" rel="noreferrer">查看原始资料 ↗</a>' +
      "</article>";
    }).join("");
  }

  function filteredRecords() {
    const query = normalize(state.query);
    const result = records.filter(function (record) {
      const categoryMatch = state.category === "all" || record.category === state.category;
      let statusMatch = state.status === "all" || record.status === state.status;
      if (state.status === "support") statusMatch = ["verified", "reported", "candidate"].includes(record.status);
      const haystack = normalize([record.name, record.company, record.category, record.products, record.scope, record.note].join(" "));
      return categoryMatch && statusMatch && (!query || haystack.includes(query));
    });

    result.sort(function (a, b) {
      if (state.sort === "category") return collator.compare(a.category, b.category) || collator.compare(a.name, b.name);
      if (state.sort === "name") return collator.compare(a.name, b.name);
      return statusOrder[b.status] - statusOrder[a.status] || collator.compare(a.category, b.category) || collator.compare(a.name, b.name);
    });
    return result;
  }

  function supportLabel(record, saved) {
    if (record.status === "pending") return "作息待核验";
    if (record.status === "caution") return "查看风险";
    if (saved) return "✓ 已加入";
    return record.status === "candidate" ? "加入待核清单" : "加入认购清单";
  }

  function cardMarkup(record) {
    const saved = state.saved.has(record.id);
    const disabled = record.status === "pending" || record.status === "caution";
    return '<article class="company-card" style="--card-accent:' + accents[record.status] + '">' +
      '<div class="card-top"><span class="category-tag">' + escapeHtml(record.category) + '</span><span class="status-tag ' + record.status + '">' + escapeHtml(statusMeta[record.status].label) + "</span></div>" +
      '<h3 class="card-title">' + escapeHtml(record.name) + "</h3>" +
      '<p class="card-company">' + escapeHtml(record.company) + "</p>" +
      '<p class="card-products"><span>代表产品 / 服务</span>' + escapeHtml(record.products) + "</p>" +
      '<p class="card-scope">' + escapeHtml(record.scope) + "</p>" +
      '<div class="card-actions"><button class="detail-button" type="button" data-detail="' + escapeHtml(record.id) + '">查看证据</button>' +
      '<button class="support-button' + (saved ? " saved" : "") + '" type="button" data-save="' + escapeHtml(record.id) + '"' + (disabled ? " disabled" : "") + ">" + escapeHtml(supportLabel(record, saved)) + "</button></div>" +
    "</article>";
  }

  function renderCards(resetVisible) {
    if (resetVisible) state.visible = 24;
    const result = filteredRecords();
    const visibleRecords = result.slice(0, state.visible);
    elements.resultCount.textContent = result.length;
    elements.cardGrid.innerHTML = visibleRecords.map(cardMarkup).join("");
    elements.emptyState.hidden = result.length !== 0;
    elements.cardGrid.hidden = result.length === 0;
    elements.loadMore.hidden = result.length <= state.visible;
    if (!elements.loadMore.hidden) elements.loadMore.textContent = "再看 " + Math.min(24, result.length - state.visible) + " 家";
  }

  function setCategory(category) {
    state.category = category;
    elements.categoryFilter.value = category;
    elements.quickFilters.querySelectorAll("button").forEach(function (button) {
      button.classList.toggle("active", button.dataset.category === category);
    });
    renderCards(true);
  }

  function recordFor(id) {
    return records.find(function (record) { return record.id === id; });
  }

  function toggleSaved(id) {
    const record = recordFor(id);
    if (!record || ["pending", "caution"].includes(record.status)) return;
    if (state.saved.has(id)) {
      state.saved.delete(id);
      showToast("已从认购清单移除「" + record.name + "」");
    } else {
      state.saved.add(id);
      showToast("已加入「" + record.name + "」，购买前记得复核岗位范围");
    }
    saveSaved();
    renderCards(false);
    renderDrawer();
  }

  function sourceLinks(record) {
    return record.sources.map(function (sourceId) {
      const source = sourceById.get(sourceId);
      if (!source) return "";
      return '<a href="' + escapeHtml(source.url) + '" target="_blank" rel="noreferrer"><span>' + escapeHtml(source.type + "｜" + source.title) + "</span><b>↗</b></a>";
    }).join("");
  }

  function openDetail(id) {
    const record = recordFor(id);
    if (!record) return;
    const official = safeUrl(record.official);
    const channelUrl = official || "https://www.bing.com/search?q=" + encodeURIComponent(record.name + " 官方网站 官方旗舰店");
    const canSave = !["pending", "caution"].includes(record.status);
    elements.dialogContent.innerHTML = '<div class="dialog-body">' +
      '<span class="status-tag ' + record.status + '">' + escapeHtml(statusMeta[record.status].label) + "</span>" +
      "<h2>" + escapeHtml(record.name) + "</h2>" +
      '<p class="dialog-company">' + escapeHtml(record.company) + " · " + escapeHtml(record.category) + "</p>" +
      '<div class="dialog-products"><span>代表产品 / 服务</span><strong>' + escapeHtml(record.products) + "</strong></div>" +
      '<div class="detail-block"><h3>适用范围与核验提醒</h3><p>' + escapeHtml(record.scope) + "</p></div>" +
      (record.note ? '<div class="detail-block"><h3>资料摘要</h3><p>' + escapeHtml(record.note) + "</p></div>" : "") +
      '<div class="detail-block"><h3>本条引用来源</h3><div class="source-links">' + sourceLinks(record) + "</div></div>" +
      '<div class="dialog-actions"><a href="' + escapeHtml(channelUrl) + '" target="_blank" rel="noreferrer">' + (official ? "访问官方网站" : "查找官方渠道") + " ↗</a>" +
      (canSave ? '<button type="button" data-dialog-save="' + escapeHtml(record.id) + '">' + escapeHtml(state.saved.has(record.id) ? "从清单移除" : "加入认购清单") + "</button>" : '<a href="' + escapeHtml(data.issueUrl) + '" target="_blank" rel="noreferrer">补充核验证据 ↗</a>') +
      "</div>" +
      '<div class="detail-block"><p>发现主体、产品或作息信息有误？<a href="' + escapeHtml(data.issueUrl) + '" target="_blank" rel="noreferrer">提交更正</a>。本站不接收付费排名。</p></div>' +
    "</div>";
    elements.detailDialog.showModal();
  }

  function renderDrawer() {
    const savedRecords = Array.from(state.saved).map(recordFor).filter(Boolean);
    elements.listCount.textContent = savedRecords.length;
    elements.listCount.setAttribute("aria-label", savedRecords.length + " 项");
    elements.drawerEmpty.hidden = savedRecords.length > 0;
    elements.drawerItems.hidden = savedRecords.length === 0;
    elements.drawerItems.innerHTML = savedRecords.map(function (record) {
      return '<div class="drawer-item"><div><strong>' + escapeHtml(record.name) + '</strong><span>' + escapeHtml(record.category + " · " + record.products) + '</span></div><button type="button" data-remove="' + escapeHtml(record.id) + '">移除</button></div>';
    }).join("");
    elements.copyList.disabled = savedRecords.length === 0;
    elements.exportList.disabled = savedRecords.length === 0;
  }

  function openDrawer() {
    renderDrawer();
    elements.drawerBackdrop.hidden = false;
    elements.supportDrawer.classList.add("open");
    elements.supportDrawer.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    elements.closeList.focus();
  }

  function closeDrawer() {
    elements.supportDrawer.classList.remove("open");
    elements.supportDrawer.setAttribute("aria-hidden", "true");
    elements.drawerBackdrop.hidden = true;
    document.body.style.overflow = "";
  }

  function listText() {
    const selected = Array.from(state.saved).map(recordFor).filter(Boolean);
    return "我的双休购认购清单（购买前请复核当期作息）\n\n" + selected.map(function (record, index) {
      return (index + 1) + ". " + record.name + "｜" + record.products + "｜" + statusMeta[record.status].label;
    }).join("\n") + "\n\n资料导航：" + window.location.href.split("#")[0];
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied ? Promise.resolve() : Promise.reject(new Error("copy failed"));
  }

  function exportCsv() {
    const rows = [["名称", "公司/主体", "行业", "代表产品", "证据层级", "适用范围"]];
    Array.from(state.saved).map(recordFor).filter(Boolean).forEach(function (record) {
      rows.push([record.name, record.company, record.category, record.products, statusMeta[record.status].label, record.scope]);
    });
    const csv = "\ufeff" + rows.map(function (row) {
      return row.map(function (cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(",");
    }).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "双休购认购清单-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("CSV 已导出");
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    elements.toast.textContent = message;
    elements.toast.classList.add("show");
    toastTimer = setTimeout(function () { elements.toast.classList.remove("show"); }, 2600);
  }

  function resetFilters() {
    state.query = "";
    state.status = "support";
    state.sort = "evidence";
    elements.searchInput.value = "";
    elements.statusFilter.value = "support";
    elements.sortSelect.value = "evidence";
    setCategory("all");
  }

  elements.searchInput.addEventListener("input", function (event) { state.query = event.target.value; renderCards(true); });
  elements.categoryFilter.addEventListener("change", function (event) { setCategory(event.target.value); });
  elements.statusFilter.addEventListener("change", function (event) { state.status = event.target.value; renderCards(true); });
  elements.sortSelect.addEventListener("change", function (event) { state.sort = event.target.value; renderCards(true); });
  elements.quickFilters.addEventListener("click", function (event) {
    const button = event.target.closest("button[data-category]");
    if (button) setCategory(button.dataset.category);
  });
  elements.cardGrid.addEventListener("click", function (event) {
    const detail = event.target.closest("[data-detail]");
    const save = event.target.closest("[data-save]");
    if (detail) openDetail(detail.dataset.detail);
    if (save) toggleSaved(save.dataset.save);
  });
  elements.loadMore.addEventListener("click", function () { state.visible += 24; renderCards(false); });
  elements.resetFilters.addEventListener("click", resetFilters);
  elements.openList.addEventListener("click", openDrawer);
  elements.ctaOpenList.addEventListener("click", openDrawer);
  elements.closeList.addEventListener("click", closeDrawer);
  elements.drawerBackdrop.addEventListener("click", closeDrawer);
  elements.drawerItems.addEventListener("click", function (event) {
    const button = event.target.closest("[data-remove]");
    if (button) toggleSaved(button.dataset.remove);
  });
  elements.closeDialog.addEventListener("click", function () { elements.detailDialog.close(); });
  elements.detailDialog.addEventListener("click", function (event) {
    if (event.target === elements.detailDialog) elements.detailDialog.close();
    const button = event.target.closest("[data-dialog-save]");
    if (button) {
      toggleSaved(button.dataset.dialogSave);
      elements.detailDialog.close();
    }
  });
  elements.copyList.addEventListener("click", function () {
    copyText(listText()).then(function () { showToast("认购清单已复制"); }).catch(function () { showToast("复制失败，请使用 CSV 导出"); });
  });
  elements.exportList.addEventListener("click", exportCsv);
  elements.shareSite.addEventListener("click", function () {
    const shareData = { title: document.title, text: "双休购公开资料导航：按证据层级查企业、品牌和产品。", url: window.location.href.split("#")[0] };
    if (navigator.share) navigator.share(shareData).catch(function () {});
    else copyText(shareData.text + " " + shareData.url).then(function () { showToast("分享文案和网址已复制"); });
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "/" && !/input|textarea|select/i.test(document.activeElement.tagName)) {
      event.preventDefault();
      elements.searchInput.focus();
    }
    if (event.key === "Escape" && elements.supportDrawer.classList.contains("open")) closeDrawer();
  });

  elements.githubLink.href = data.repository;
  elements.issueLink.href = data.issueUrl;
  setupStats();
  setupCategories();
  sourceCards();
  renderCards(true);
  renderDrawer();
})();
