(() => {
  const state = {
    data: null,
    itemsByKey: new Map(),
    view: document.documentElement.dataset.defaultView || "latest",
    selectedDate: null,
    reportSearch: "",
    reportPillar: "all",
    archiveSearch: "",
    dirSearch: "",
    dirPillar: "all",
    dirSort: "newest",
    glossarySearch: "",
  };

  const els = {
    kpiStrip: document.getElementById("kpiStrip"),
    dedupNotice: document.getElementById("dedupNotice"),
    appRoot: document.getElementById("appRoot"),
    footerUpdated: document.getElementById("footerUpdated"),
    themeToggle: document.getElementById("themeToggle"),
    themeIcon: document.getElementById("themeIcon"),
    toast: document.getElementById("toast"),
  };

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    try {
      const u = new URL(url);
      if (u.protocol === "http:" || u.protocol === "https:") return u.href;
    } catch (_) {}
    return "";
  }

  function formatInlineMd(text) {
    let s = escapeHtml(text || "");
    // Links: [label](url)
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
      const clean = safeUrl(url.replace(/&amp;/g, "&"));
      if (!clean) return label;
      return `<a href="${escapeHtml(clean)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
    // Inline code
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    // Bold
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    return s;
  }

  function formatArabicDate(isoDate) {
    if (!isoDate) return "";
    const months = [
      "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
      "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
    ];
    const parts = isoDate.split("-");
    if (parts.length !== 3) return isoDate;
    const y = Number(parts[0]);
    const m = Number(parts[1]) - 1;
    const d = Number(parts[2]);
    return `${d} ${months[m] || parts[1]} ${y}`;
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => els.toast.classList.remove("show"), 2400);
  }

  function initTheme() {
    const saved = localStorage.getItem("ai-archive-theme");
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    applyTheme(theme);

    els.themeToggle.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      localStorage.setItem("ai-archive-theme", next);
      applyTheme(next);
    });
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    els.themeIcon.textContent = theme === "dark" ? "☀️" : "🌙";
  }

  function parseRouteFromHash() {
    const h = (location.hash || "").replace(/^#/, "").trim();
    if (!h || h === "latest") {
      state.view = "latest";
      state.selectedDate = state.data.latest_report_date;
      return;
    }
    if (h === "archive" || h === "directory" || h === "glossary") {
      state.view = h;
      return;
    }
    if (h.startsWith("report-")) {
      const d = h.slice("report-".length);
      const found = state.data.reports.find((r) => r.report_date === d);
      if (found) {
        state.view = "report";
        state.selectedDate = found.report_date;
        return;
      }
    }
    state.view = "latest";
    state.selectedDate = state.data.latest_report_date;
  }

  function setActiveNav() {
    const navKey = state.view === "report"
      ? (state.selectedDate === state.data.latest_report_date ? "latest" : "archive")
      : state.view;
    document.querySelectorAll("[data-nav]").forEach((btn) => {
      if (btn.classList.contains("nav-btn")) {
        btn.classList.toggle("active", btn.dataset.nav === navKey);
      }
    });
  }

  function renderKpis() {
    const st = state.data.stats;
    const latest = state.data.reports[0];
    els.kpiStrip.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-value accent">${st.total_reports}</div>
        <div class="kpi-label">إصدار دوري مؤرشف</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-value">${st.total_unique_items}</div>
        <div class="kpi-label">أداة ونموذج فريد (بلا تكرار)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-value success">${st.duplicates_eliminated}</div>
        <div class="kpi-label">عنصر مكرر تم تنقيته</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-value" style="font-size:18px;padding-top:4px">${escapeHtml(formatArabicDate(latest.report_date))}</div>
        <div class="kpi-label">آخر إصدار منشور</div>
      </div>
    `;
    els.dedupNotice.innerHTML = `
      <span><strong>سياسة منع التكرار المفعّلة:</strong> كل أداة ومستودع ونموذج يظهر مرة واحدة فقط عند أول رصد له مع تحديث أرقامه تلقائياً، والقاموس التقني موحّد بدون تكرار.</span>
      <span class="badge badge-trend">${st.total_glossary_terms} مصطلحاً تقنياً موحّداً</span>
    `;
    els.footerUpdated.textContent = `آخر بناء للأرشيف: ${formatArabicDate(state.data.generated_at.slice(0, 10))}`;
  }

  function renderItemCard(item, showReportLink = false) {
    const url = safeUrl(item.url);
    const titleHtml = url
      ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.name)} ↗</a>`
      : escapeHtml(item.name);

    const trendBadge = item.appearances > 1
      ? `<span class="badge badge-trend">رائج في ${item.appearances} إصدارات</span>`
      : "";
    const metricsBadge = item.metrics
      ? `<span class="badge badge-metrics">${escapeHtml(item.metrics)}</span>`
      : "";

    const footRight = showReportLink
      ? `<a href="#report-${escapeHtml(item.first_report_date)}">أول رصد: ${escapeHtml(formatArabicDate(item.first_report_date))}</a>`
      : `<span>أول رصد: ${escapeHtml(formatArabicDate(item.first_report_date))}</span>`;

    const footLeft = item.last_report_date !== item.first_report_date
      ? `<span>آخر ظهور: ${escapeHtml(formatArabicDate(item.last_report_date))}</span>`
      : `<span>اكتشاف حصري</span>`;

    return `
      <article class="item-card">
        <div class="item-card-top">
          <div class="item-title">${titleHtml}</div>
        </div>
        <div class="item-badges">
          <span class="badge badge-pillar">${escapeHtml(item.category_label)}</span>
          ${metricsBadge}
          ${trendBadge}
        </div>
        <p class="item-desc">${formatInlineMd(item.description)}</p>
        <div class="item-foot">
          ${footRight}
          ${footLeft}
        </div>
      </article>
    `;
  }

  function renderReportView(reportDate) {
    const reports = state.data.reports;
    const idx = reports.findIndex((r) => r.report_date === reportDate);
    const rep = reports[idx >= 0 ? idx : 0];
    const isLatest = rep.report_date === state.data.latest_report_date;
    const repItems = rep.item_keys.map((k) => state.itemsByKey.get(k)).filter(Boolean);

    // Filter report items
    const q = state.reportSearch.trim().toLowerCase();
    const filteredItems = repItems.filter((it) => {
      if (state.reportPillar !== "all" && it.category_slug !== state.reportPillar) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.description.toLowerCase().includes(q) ||
        it.category_label.toLowerCase().includes(q) ||
        (it.metrics || "").toLowerCase().includes(q)
      );
    });

    // Count items per pillar for this report
    const pillarCounts = {};
    repItems.forEach((it) => {
      pillarCounts[it.category_slug] = (pillarCounts[it.category_slug] || 0) + 1;
    });

    const pillarButtons = [
      `<button class="filter-pill ${state.reportPillar === "all" ? "active" : ""}" data-rp="all" type="button">الكل (${repItems.length})</button>`,
      ...state.data.pillars
        .filter((p) => pillarCounts[p.slug])
        .map((p) => `<button class="filter-pill ${state.reportPillar === p.slug ? "active" : ""}" data-rp="${p.slug}" type="button">${escapeHtml(p.label)} (${pillarCounts[p.slug]})</button>`)
    ].join("");

    const summaryHtml = rep.executive_summary.length
      ? `<section id="sec-summary" class="panel">
          <div class="section-head">
            <h2>الملخص التنفيذي</h2>
            <span class="count-badge">${rep.executive_summary.length} محاور رئيسية</span>
          </div>
          <ul class="summary-list">
            ${rep.executive_summary.map((s) => `<li class="summary-item">${formatInlineMd(s)}</li>`).join("")}
          </ul>
        </section>`
      : "";

    const itemsHtml = `
      <section id="sec-items" class="panel">
        <div class="section-head">
          <h2>الاكتشافات الجديدة في هذا الإصدار (غير مكررة)</h2>
          <span class="count-badge">${filteredItems.length} من ${repItems.length} عنصر جديد</span>
        </div>
        ${rep.duplicates_skipped > 0 ? `<p style="margin:-6px 0 14px;font-size:13.5px;color:var(--text-muted)">تم استبعاد <strong>${rep.duplicates_skipped}</strong> عنصراً سبق رصدها في إصدارات أقدم مع تحديث مؤشراتها تلقائياً في الدليل الموحّد.</p>` : ""}
        <div class="toolbar">
          <input id="reportSearchInput" class="search-input" type="search" value="${escapeHtml(state.reportSearch)}" placeholder="ابحث داخل اكتشافات هذا التقرير (اسم الأداة، النموذج، أو الوصف)..." aria-label="بحث داخل التقرير">
        </div>
        <div class="pills-row">${pillarButtons}</div>
        ${filteredItems.length
          ? `<div class="items-grid">${filteredItems.map((it) => renderItemCard(it, false)).join("")}</div>`
          : `<div class="empty-state">لا توجد عناصر مطابقة لفلتر البحث الحالي.</div>`}
      </section>
    `;

    let compHtml = "";
    if (rep.comparison && rep.comparison.headers && rep.comparison.rows && rep.comparison.rows.length) {
      const ths = rep.comparison.headers.map((h) => `<th>${formatInlineMd(h)}</th>`).join("");
      const trs = rep.comparison.rows.map((row) => {
        const tds = row.map((cell) => {
          const c = cell.trim();
          if (c === "✓") return `<td class="cell-yes">✓</td>`;
          if (c === "—" || c === "-") return `<td class="cell-no">—</td>`;
          return `<td>${formatInlineMd(c)}</td>`;
        }).join("");
        return `<tr>${tds}</tr>`;
      }).join("");
      compHtml = `
        <section id="sec-matrix" class="panel">
          <div class="section-head">
            <h2>مصفوفة المقارنة</h2>
            <span class="count-badge">${rep.comparison.rows.length} عناصر</span>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr>${ths}</tr></thead>
              <tbody>${trs}</tbody>
            </table>
          </div>
        </section>
      `;
    }

    const risksHtml = rep.red_flags.length
      ? `<section id="sec-risks" class="panel">
          <div class="section-head">
            <h2>التحديات والمخاطر التقنية</h2>
            <span class="count-badge">${rep.red_flags.length} تنبيهات</span>
          </div>
          <ul class="callout-list">
            ${rep.red_flags.map((r) => `<li class="risk-card">${formatInlineMd(r)}</li>`).join("")}
          </ul>
        </section>`
      : "";

    const insightsHtml = rep.insights.length
      ? `<section id="sec-insights" class="panel">
          <div class="section-head">
            <h2>الرؤى والتوصيات العملية</h2>
            <span class="count-badge">${rep.insights.length} توصيات</span>
          </div>
          <div class="callout-list">
            ${rep.insights.map((ins, i) => `
              <div class="insight-card">
                <span class="insight-num">${i + 1}</span>
                <div>${formatInlineMd(ins)}</div>
              </div>
            `).join("")}
          </div>
        </section>`
      : "";

    const verdictHtml = rep.verdict
      ? `<section id="sec-verdict" class="panel">
          <div class="section-head"><h2>الخلاصة والحكم التنفيذي</h2></div>
          <div class="verdict-box">${formatInlineMd(rep.verdict)}</div>
        </section>`
      : "";

    const newer = idx > 0 ? reports[idx - 1] : null;
    const older = idx < reports.length - 1 ? reports[idx + 1] : null;

    els.appRoot.innerHTML = `
      <section class="report-hero">
        <div class="hero-top">
          <div>
            <div>
              <span class="period-pill">${escapeHtml(rep.period_label)}</span>
              ${isLatest ? `<span class="latest-badge">أحدث إصدار</span>` : ""}
            </div>
            <h1>${escapeHtml(rep.title)}</h1>
            <div class="hero-meta">
              ${rep.sources_scanned ? `<span class="meta-chip">المصادر المفحوصة: <strong>${rep.sources_scanned}+</strong></span>` : ""}
              <span class="meta-chip">اكتشافات جديدة: <strong>${rep.new_items_count}</strong></span>
              <span class="meta-chip">مكررات مُستبعدة: <strong>${rep.duplicates_skipped}</strong></span>
              <span class="meta-chip">التاريخ: <strong>${escapeHtml(formatArabicDate(rep.report_date))}</strong></span>
            </div>
          </div>
          <div class="hero-actions">
            <button id="copyLinkBtn" class="btn btn-primary" type="button">نسخ رابط التقرير</button>
            <button class="btn" data-nav="archive" type="button">كل الإصدارات (${reports.length})</button>
          </div>
        </div>
        <div class="jump-bar">
          ${rep.executive_summary.length ? `<a class="jump-pill" href="#sec-summary">الملخص التنفيذي</a>` : ""}
          <a class="jump-pill" href="#sec-items">الاكتشافات الجديدة (${repItems.length})</a>
          ${compHtml ? `<a class="jump-pill" href="#sec-matrix">مصفوفة المقارنة</a>` : ""}
          ${rep.red_flags.length ? `<a class="jump-pill" href="#sec-risks">المخاطر</a>` : ""}
          ${rep.insights.length ? `<a class="jump-pill" href="#sec-insights">التوصيات</a>` : ""}
          ${rep.verdict ? `<a class="jump-pill" href="#sec-verdict">الخلاصة</a>` : ""}
        </div>
      </section>

      ${summaryHtml}
      ${itemsHtml}
      ${compHtml}
      ${risksHtml}
      ${insightsHtml}
      ${verdictHtml}

      <div class="edition-nav">
        <div>
          ${newer ? `<a class="btn" href="#report-${escapeHtml(newer.report_date)}">→ الإصدار الأحدث: ${escapeHtml(newer.period_label)}</a>` : ""}
        </div>
        <div>
          ${older ? `<a class="btn" href="#report-${escapeHtml(older.report_date)}">الإصدار الأقدم: ${escapeHtml(older.period_label)} ←</a>` : ""}
        </div>
      </div>
    `;

    // Bind events inside report view
    const copyBtn = document.getElementById("copyLinkBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        const base = location.href.split("#")[0].replace(/latest\.html$/, "");
        const shareUrl = isLatest
          ? `${base}latest.html`
          : `${base}#report-${rep.report_date}`;
        navigator.clipboard?.writeText(shareUrl).then(() => {
          showToast("تم نسخ رابط التقرير بنجاح");
        }).catch(() => {
          showToast(shareUrl);
        });
      });
    }

    const searchInput = document.getElementById("reportSearchInput");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.reportSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderReportView(rep.report_date);
        const nextInput = document.getElementById("reportSearchInput");
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(pos, pos);
        }
      });
    }

    document.querySelectorAll("[data-rp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.reportPillar = btn.dataset.rp;
        renderReportView(rep.report_date);
      });
    });

    bindInlineNav();
  }

  function renderArchiveView() {
    const q = state.archiveSearch.trim().toLowerCase();
    const list = state.data.reports.filter((r) => {
      if (!q) return true;
      const hay = [
        r.title,
        r.period_label,
        r.report_date,
        r.verdict,
        ...r.executive_summary,
        ...r.red_flags,
        ...r.insights,
      ].join(" ").toLowerCase();
      return hay.includes(q);
    });

    els.appRoot.innerHTML = `
      <section class="panel">
        <div class="section-head">
          <h2>أرشيف الإصدارات الدورية</h2>
          <span class="count-badge">${list.length} من ${state.data.reports.length} إصدار</span>
        </div>
        <div class="toolbar">
          <input id="archiveSearchInput" class="search-input" type="search" value="${escapeHtml(state.archiveSearch)}" placeholder="ابحث في ملخصات ومخاطر وتوصيات جميع التقارير..." aria-label="بحث في الأرشيف">
        </div>
        ${list.length ? `<div class="editions-grid">
          ${list.map((r, i) => {
            const isLatest = r.report_date === state.data.latest_report_date;
            const previews = r.executive_summary.slice(0, 2);
            return `
              <article class="edition-card">
                <div class="edition-card-head">
                  <div>
                    <span class="period-pill">${escapeHtml(r.period_label)}</span>
                    ${isLatest ? `<span class="latest-badge">أحدث إصدار</span>` : ""}
                    <h3>${escapeHtml(r.title)}</h3>
                  </div>
                  <a class="btn btn-primary" href="#report-${escapeHtml(r.report_date)}">قراءة التقرير</a>
                </div>
                ${previews.length ? `<ul class="edition-preview">${previews.map((p) => `<li>${formatInlineMd(p)}</li>`).join("")}</ul>` : ""}
                <div class="edition-foot">
                  <div class="hero-meta">
                    ${r.sources_scanned ? `<span class="meta-chip">${r.sources_scanned}+ مؤشر</span>` : ""}
                    <span class="meta-chip"><strong>${r.new_items_count}</strong> اكتشاف جديد</span>
                    <span class="meta-chip">${r.duplicates_skipped} مكرر مُستبعد</span>
                  </div>
                  <span style="font-size:13px;color:var(--text-muted)">${escapeHtml(formatArabicDate(r.report_date))}</span>
                </div>
              </article>
            `;
          }).join("")}
        </div>` : `<div class="empty-state">لا توجد إصدارات مطابقة للبحث.</div>`}
      </section>
    `;

    const inp = document.getElementById("archiveSearchInput");
    if (inp) {
      inp.addEventListener("input", (e) => {
        state.archiveSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderArchiveView();
        const next = document.getElementById("archiveSearchInput");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }
  }

  function renderDirectoryView() {
    const allItems = state.data.items;
    const q = state.dirSearch.trim().toLowerCase();

    const pillarCounts = {};
    allItems.forEach((it) => {
      pillarCounts[it.category_slug] = (pillarCounts[it.category_slug] || 0) + 1;
    });

    let list = allItems.filter((it) => {
      if (state.dirPillar !== "all" && it.category_slug !== state.dirPillar) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.description.toLowerCase().includes(q) ||
        it.category_label.toLowerCase().includes(q) ||
        (it.metrics || "").toLowerCase().includes(q)
      );
    });

    list = [...list].sort((a, b) => {
      if (state.dirSort === "trending") {
        return (b.appearances - a.appearances) || b.last_report_date.localeCompare(a.last_report_date);
      }
      if (state.dirSort === "alpha") {
        return a.name.localeCompare(b.name);
      }
      return b.first_report_date.localeCompare(a.first_report_date) || (b.appearances - a.appearances);
    });

    const pillarButtons = [
      `<button class="filter-pill ${state.dirPillar === "all" ? "active" : ""}" data-dp="all" type="button">الكل (${allItems.length})</button>`,
      ...state.data.pillars.map((p) => `<button class="filter-pill ${state.dirPillar === p.slug ? "active" : ""}" data-dp="${p.slug}" type="button">${escapeHtml(p.label)} (${pillarCounts[p.slug] || 0})</button>`)
    ].join("");

    els.appRoot.innerHTML = `
      <section class="panel">
        <div class="section-head">
          <h2>الدليل الموحّد للأدوات والنماذج (بلا تكرار)</h2>
          <span class="count-badge">${list.length} من ${allItems.length} عنصر فريد</span>
        </div>
        <div class="toolbar">
          <input id="dirSearchInput" class="search-input" type="search" value="${escapeHtml(state.dirSearch)}" placeholder="ابحث في كل الأدوات والنماذج والمستودعات (مثلاً: MCP، DeepSeek، Rust، ذاكرة)..." aria-label="بحث في الدليل الموحد">
          <select id="dirSortSelect" class="select-input" aria-label="ترتيب النتائج">
            <option value="newest" ${state.dirSort === "newest" ? "selected" : ""}>الأحدث رصداً</option>
            <option value="trending" ${state.dirSort === "trending" ? "selected" : ""}>الأكثر استمرارية في الرواج</option>
            <option value="alpha" ${state.dirSort === "alpha" ? "selected" : ""}>الاسم أبجدياً</option>
          </select>
        </div>
        <div class="pills-row">${pillarButtons}</div>
        ${list.length
          ? `<div class="items-grid">${list.map((it) => renderItemCard(it, true)).join("")}</div>`
          : `<div class="empty-state">لا توجد أدوات أو نماذج مطابقة للبحث.</div>`}
      </section>
    `;

    const inp = document.getElementById("dirSearchInput");
    if (inp) {
      inp.addEventListener("input", (e) => {
        state.dirSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderDirectoryView();
        const next = document.getElementById("dirSearchInput");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }

    const sel = document.getElementById("dirSortSelect");
    if (sel) {
      sel.addEventListener("change", (e) => {
        state.dirSort = e.target.value;
        renderDirectoryView();
      });
    }

    document.querySelectorAll("[data-dp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.dirPillar = btn.dataset.dp;
        renderDirectoryView();
      });
    });
  }

  function renderGlossaryView() {
    const q = state.glossarySearch.trim().toLowerCase();
    const list = state.data.glossary.filter((g) => {
      if (!q) return true;
      return g.term.toLowerCase().includes(q) || g.definition.toLowerCase().includes(q);
    });

    els.appRoot.innerHTML = `
      <section class="panel">
        <div class="section-head">
          <h2>القاموس التقني الموحّد</h2>
          <span class="count-badge">${list.length} مصطلح فريد</span>
        </div>
        <div class="toolbar">
          <input id="glossarySearchInput" class="search-input" type="search" value="${escapeHtml(state.glossarySearch)}" placeholder="ابحث عن مصطلح تقني (مثلاً: MCP، MoE، CED، Harness)..." aria-label="بحث في القاموس">
        </div>
        ${list.length ? `<div class="glossary-grid">
          ${list.map((g) => `
            <article class="glossary-card">
              <div class="glossary-term">${escapeHtml(g.term)}</div>
              <p class="glossary-def">${formatInlineMd(g.definition)}</p>
            </article>
          `).join("")}
        </div>` : `<div class="empty-state">لا توجد مصطلحات مطابقة.</div>`}
      </section>
    `;

    const inp = document.getElementById("glossarySearchInput");
    if (inp) {
      inp.addEventListener("input", (e) => {
        state.glossarySearch = e.target.value;
        const pos = e.target.selectionStart;
        renderGlossaryView();
        const next = document.getElementById("glossarySearchInput");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }
  }

  function render() {
    setActiveNav();
    if (state.view === "archive") {
      renderArchiveView();
    } else if (state.view === "directory") {
      renderDirectoryView();
    } else if (state.view === "glossary") {
      renderGlossaryView();
    } else {
      renderReportView(state.selectedDate || state.data.latest_report_date);
    }
  }

  function bindInlineNav() {
    document.querySelectorAll("[data-nav]").forEach((el) => {
      if (el.dataset.bound) return;
      el.dataset.bound = "1";
      el.addEventListener("click", (e) => {
        e.preventDefault();
        const target = el.dataset.nav;
        state.reportSearch = "";
        state.reportPillar = "all";
        location.hash = `#${target}`;
      });
    });
  }

  async function boot() {
    initTheme();
    bindInlineNav();
    try {
      const res = await fetch(`data/archive.json?v=${Date.now()}`);
      if (!res.ok) throw new Error("Failed to load archive data");
      state.data = await res.json();
      state.itemsByKey = new Map(state.data.items.map((it) => [it.item_key, it]));
      renderKpis();
      parseRouteFromHash();
      render();
      window.addEventListener("hashchange", () => {
        state.reportSearch = "";
        state.reportPillar = "all";
        parseRouteFromHash();
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    } catch (err) {
      els.appRoot.innerHTML = `<div class="empty-state">تعذر تحميل بيانات الأرشيف حالياً. يرجى تحديث الصفحة.</div>`;
    }
  }

  boot();
})();
