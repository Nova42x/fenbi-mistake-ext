// 行测复盘 Ant Design Pro 主逻辑：8 大完整视图（复盘总览 / 录入错题 / 错题本 / 套题成绩 / 今日复习 / 复盘周报 / 数据备份 / 方法速查）
(function () {
  "use strict";

  const Shared = window.FenbiShared;
  const escapeHtml = Shared.escapeHtml;
  const MODULES = ["政治理论", "常识判断", "数量关系", "言语理解与表达", "判断推理", "资料分析"];
  const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

  const state = {
    page: "overview", // overview | add | book | exams | review | weekly | backup | methods
    mistakes: [],
    exams: [],
    customMethods: [],
    stats: null,

    // 错题本筛选状态
    bookFilter: {
      quick: "all", // all | due | unmastered | starred | mastered
      module: "ALL",
      reason: "ALL",
      exam: "ALL",
      search: "",
      sort: "recent"
    },
    selectedMistakeId: null,
    checkedIds: new Set(),
    detailSmart: true,
    detailActiveBlank: -1,

    // 录入错题草稿
    draftImages: [],
    draftReasons: [],

    // 今日复习（刷题队列）
    reviewQueue: [],
    reviewIdx: 0,
    reviewMasked: true,
    reviewRevealed: false,
    reviewPicked: "",
    reviewActiveBlank: -1,
    reviewSmart: true,

    // 方法速查筛选
    methodModule: "ALL",
    methodSearch: ""
  };

  const $ = (s) => document.querySelector(s);

  function showToast(msg) {
    const el = $("#proToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function todayBannerText() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${WEEKDAYS[d.getDay()]}`;
  }

  function isDue(q) {
    if ((q.mastery || 0) >= 3) return false;
    return !q.nextReviewAt || q.nextReviewAt <= Date.now();
  }

  function openLightbox(src) {
    let lb = $("#proLightbox");
    if (!lb) {
      lb = document.createElement("div");
      lb.id = "proLightbox";
      lb.innerHTML = `<img alt="放大预览" />`;
      lb.addEventListener("click", () => lb.remove());
      document.body.appendChild(lb);
    }
    lb.querySelector("img").src = src;
  }

  function bindImageZoom(root) {
    if (!root) return;
    root.querySelectorAll(".fbwb-material img, .fbwb-stem img, .fbwb-opt-text img, .pro-zoomable").forEach((img) => {
      if (img._zoomBound) return;
      img._zoomBound = true;
      img.addEventListener("click", (e) => {
        e.stopPropagation();
        if (img.src) openLightbox(img.src);
      });
    });
  }

  function notifyBadge() {
    try {
      chrome.runtime.sendMessage({ type: "REFRESH_BADGE" });
    } catch (_) {}
  }

  async function loadAllData() {
    const [mistakes, exams, customMethods, stats] = await Promise.all([
      MistakeDB.getAllMistakes(),
      MistakeDB.getAllExams(),
      MistakeDB.getAllCustomMethods(),
      MistakeDB.getStats()
    ]);
    state.mistakes = mistakes;
    state.exams = exams;
    state.customMethods = customMethods;
    state.stats = stats;
    updateSiderWidgets();
  }

  function updateSiderWidgets() {
    const st = state.stats || { total: 0, dueCount: 0, examCount: 0, overallExamAccuracy: null };
    $("#navBookCount").textContent = st.total;
    const dueBadge = $("#navDueCount");
    dueBadge.textContent = st.dueCount;
    dueBadge.hidden = st.dueCount === 0;

    $("#siderDueNum").textContent = st.dueCount;
    $("#siderTotalSub").textContent = `错题本共 ${st.total} 题`;
    $("#siderExamAcc").textContent = st.overallExamAccuracy !== null ? st.overallExamAccuracy : "—";
    $("#siderExamSub").textContent = st.examCount > 0 ? `已记录 ${st.examCount} 套模考/真题` : "暂无套题记录";
  }

  function navigate(page) {
    state.page = page;
    document.querySelectorAll("#sideMenu .pro-menu-item").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-page") === page);
    });
    const wrap = $("#pageRoot");
    wrap.classList.toggle("full-height", page === "book" || page === "review");
    renderCurrentPage();
  }

  function renderCurrentPage() {
    switch (state.page) {
      case "overview":
        renderOverview();
        break;
      case "add":
        renderAddMistake();
        break;
      case "book":
        renderMistakeBook();
        break;
      case "exams":
        renderExamsPage();
        break;
      case "review":
        renderReviewPage();
        break;
      case "weekly":
        renderWeeklyReport();
        break;
      case "backup":
        renderBackupPage();
        break;
      case "methods":
        renderMethodsPage();
        break;
      default:
        renderOverview();
    }
  }

  // =========================================================================
  // 1. 复盘总览（严格对标 Ant Design Pro 仪表盘与参考图布局）
  // =========================================================================
  function renderOverview() {
    const st = state.stats;
    const dueList = state.mistakes.filter(isDue);
    const modEntries = Object.entries(st.byModule).sort((a, b) => b[1].total - a[1].total);
    const reasonEntries = Object.entries(st.byReason).sort((a, b) => b[1] - a[1]);
    const recentExams = [...state.exams].slice(0, 10).reverse();

    const maxMod = modEntries.length ? modEntries[0][1].total : 1;
    const maxReason = reasonEntries.length ? reasonEntries[0][1] : 1;

    $("#pageRoot").innerHTML = `
      <div class="pro-page-header">
        <div>
          <h1 class="pro-page-title">复盘总览</h1>
          <div class="pro-page-subtitle">${todayBannerText()} · ${st.moduleCount} 个模块有错题 · 支持粉笔解析页一键收录或直接 Ctrl+V 粘贴截图录入</div>
        </div>
        <div class="pro-header-actions">
          <button type="button" class="pro-btn" id="ovBtnWeekly">📄 复盘周报</button>
          <button type="button" class="pro-btn" id="ovBtnExam">📊 记录套题</button>
          <button type="button" class="pro-btn pro-btn-primary" id="ovBtnAdd">+ 录入错题</button>
        </div>
      </div>

      <!-- 4 张 KPI 指标卡 -->
      <div class="pro-kpi-grid">
        <div class="pro-kpi-card is-highlight" data-go="review">
          <div class="pro-kpi-label">今日待复习</div>
          <div class="pro-kpi-value"><b>${st.dueCount}</b><span>题</span></div>
          <div class="pro-kpi-sub">${st.dueCount > 0 ? "点击立即进入今日复习队列" : "今日复习已完成"}</div>
        </div>
        <div class="pro-kpi-card" data-go="book">
          <div class="pro-kpi-label">错题总数</div>
          <div class="pro-kpi-value"><b>${st.total}</b><span>题</span></div>
          <div class="pro-kpi-sub">其中已掌握 ${st.mastered} 题 · 星标 ${st.starredCount} 题</div>
        </div>
        <div class="pro-kpi-card" data-go="book">
          <div class="pro-kpi-label">错题掌握率</div>
          <div class="pro-kpi-value"><b>${st.masteryRate}</b><span>%</span></div>
          <div class="pro-kpi-sub">已掌握 / 错题总数</div>
        </div>
        <div class="pro-kpi-card" data-go="exams">
          <div class="pro-kpi-label">累计套题正确率</div>
          <div class="pro-kpi-value"><b>${st.overallExamAccuracy !== null ? st.overallExamAccuracy : "—"}</b><span>%</span></div>
          <div class="pro-kpi-sub">${st.examCount > 0 ? `基于最近 ${st.examCount} 套模考/真题` : "暂无套题记录"}</div>
        </div>
      </div>

      <!-- 第一行双栏：错题模块分布 + 今日待复习 -->
      <div class="pro-grid-2-1">
        <section class="pro-card">
          <div class="pro-card-head">
            <span class="pro-card-title">错题模块分布</span>
            <span class="pro-card-extra">共 ${st.total} 题</span>
          </div>
          ${
            modEntries.length
              ? `<div class="pro-bar-list">
                  ${modEntries
                    .map(([mod, info]) => {
                      const pct = Math.round((info.total / maxMod) * 100);
                      const mPct = info.total ? Math.round((info.mastered / info.total) * 100) : 0;
                      return `
                        <div class="pro-bar-item" data-drill-mod="${escapeHtml(mod)}">
                          <div class="pro-bar-top">
                            <span class="pro-bar-name">${escapeHtml(mod)}</span>
                            <span class="pro-bar-num">${info.total} 题 · 已掌握 ${info.mastered} (${mPct}%)</span>
                          </div>
                          <div class="pro-bar-track"><div class="pro-bar-fill" style="width:${pct}%"></div></div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
              : `<div class="pro-empty-box">
                  <div class="pro-empty-ico">📋</div>
                  <div class="pro-empty-title">还没有错题</div>
                  <div class="pro-empty-desc">在粉笔解析页点击「一键收录本卷全部错题」，或手动录入第一道错题，复盘才真正开始。</div>
                  <button type="button" class="pro-btn pro-btn-primary" id="ovEmptyAdd" style="margin-top:6px;">+ 录入错题</button>
                </div>`
          }
        </section>

        <section class="pro-card">
          <div class="pro-card-head">
            <span class="pro-card-title">今日待复习</span>
            <span class="pro-card-extra">${dueList.length ? `${dueList.length} 题到期` : "全部清空"}</span>
          </div>
          ${
            dueList.length
              ? `<div class="pro-due-list">
                  ${dueList
                    .slice(0, 6)
                    .map(
                      (q) => `
                        <div class="pro-due-row" data-open-review="${escapeHtml(q.id)}">
                          <span class="pro-tag primary">${escapeHtml(q.module || "未分类")}</span>
                          <span class="pro-due-stem">${escapeHtml(q.stemText || "（截图/图片错题）")}</span>
                          <span class="pro-tag err">复习</span>
                        </div>
                      `
                    )
                    .join("")}
                </div>
                <button type="button" class="pro-btn pro-btn-primary" id="ovStartDue" style="width:100%;margin-top:auto;">🎯 开始今日复习（${dueList.length} 题）</button>`
              : `<div class="pro-empty-box" style="flex:1;">
                  <div class="pro-empty-ico">✓</div>
                  <div class="pro-empty-title">今天没有到期的错题</div>
                  <div class="pro-empty-desc">${st.total ? "太棒了！全部错题均在记忆周期内。" : "先去收录或录入几道错题吧。"}</div>
                </div>`
          }
        </section>
      </div>

      <!-- 第二行双栏：套题正确率趋势 + 错因分布 -->
      <div class="pro-grid-2-1">
        <section class="pro-card">
          <div class="pro-card-head">
            <span class="pro-card-title">套题正确率趋势</span>
            <span class="pro-card-extra">最近 ${recentExams.length} 套，柱上数字为正确率 %</span>
          </div>
          ${
            recentExams.length
              ? `<div class="pro-vchart">
                  ${recentExams
                    .map((ex) => {
                      const h = Math.max(12, Math.min(100, Math.round(ex.accuracy || 0)));
                      return `
                        <div class="pro-vbar-col" title="${escapeHtml(ex.title)} (${ex.date})：${ex.correctCount}/${ex.totalQuestions} (${ex.accuracy}%)">
                          <span class="pro-vbar-val">${ex.accuracy}%</span>
                          <div class="pro-vbar" style="height:${h}%"></div>
                          <span class="pro-vbar-lbl">${escapeHtml(ex.date.slice(5))}</span>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
              : `<div class="pro-empty-box">
                  <div class="pro-empty-ico">📊</div>
                  <div class="pro-empty-title">暂无套题数据</div>
                  <div class="pro-empty-desc">在粉笔解析页一键收录错题时会自动同步套题成绩，也可手动记录各模块对错数。</div>
                  <button type="button" class="pro-btn pro-btn-primary" id="ovEmptyExam" style="margin-top:6px;">去记录套题</button>
                </div>`
          }
        </section>

        <section class="pro-card">
          <div class="pro-card-head">
            <span class="pro-card-title">错因分布</span>
            <span class="pro-card-extra">按根源错因归类</span>
          </div>
          ${
            reasonEntries.length
              ? `<div class="pro-bar-list">
                  ${reasonEntries
                    .slice(0, 7)
                    .map(([r, c]) => {
                      const pct = Math.round((c / maxReason) * 100);
                      return `
                        <div class="pro-bar-item" data-drill-reason="${escapeHtml(r)}">
                          <div class="pro-bar-top">
                            <span class="pro-bar-name">${escapeHtml(r)}</span>
                            <span class="pro-bar-num">${c} 次</span>
                          </div>
                          <div class="pro-bar-track"><div class="pro-bar-fill coral" style="width:${pct}%"></div></div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>`
              : `<div style="font-size:13px;color:var(--muted);padding:6px 0;">录入或复盘错题时勾选根源错因，这里会自动生成你的「失分画像」。</div>`
          }
        </section>
      </div>
    `;

    $("#ovBtnWeekly")?.addEventListener("click", () => navigate("weekly"));
    $("#ovBtnExam")?.addEventListener("click", () => {
      navigate("exams");
      openExamModal();
    });
    $("#ovBtnAdd")?.addEventListener("click", () => navigate("add"));
    $("#ovEmptyAdd")?.addEventListener("click", () => navigate("add"));
    $("#ovEmptyExam")?.addEventListener("click", () => {
      navigate("exams");
      openExamModal();
    });
    $("#ovStartDue")?.addEventListener("click", () => startReviewQueue(dueList));
    $("#pageRoot").querySelectorAll("[data-go]").forEach((el) => {
      el.addEventListener("click", () => navigate(el.getAttribute("data-go")));
    });
    $("#pageRoot").querySelectorAll("[data-drill-mod]").forEach((el) => {
      el.addEventListener("click", () => {
        state.bookFilter.module = el.getAttribute("data-drill-mod");
        state.bookFilter.quick = "all";
        navigate("book");
      });
    });
    $("#pageRoot").querySelectorAll("[data-drill-reason]").forEach((el) => {
      el.addEventListener("click", () => {
        state.bookFilter.reason = el.getAttribute("data-drill-reason");
        state.bookFilter.quick = "all";
        navigate("book");
      });
    });
    $("#pageRoot").querySelectorAll("[data-open-review]").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.getAttribute("data-open-review");
        const idx = dueList.findIndex((x) => x.id === id);
        startReviewQueue(dueList, Math.max(0, idx));
      });
    });
  }

  // =========================================================================
  // 2. 录入错题（支持全局 Ctrl+V 粘贴截图 + 完整结构化表单）
  // =========================================================================
  function renderAddMistake() {
    $("#pageRoot").innerHTML = `
      <div class="pro-page-header">
        <div>
          <h1 class="pro-page-title">录入错题</h1>
          <div class="pro-page-subtitle">在本页任意位置按 Ctrl+V 可直接粘贴题干/图推/资料分析截图；粉笔解析页题库也可直接一键批量收录</div>
        </div>
        <div class="pro-header-actions">
          <button type="button" class="pro-btn" id="btnAddBack">返回总览</button>
        </div>
      </div>

      <form class="pro-card" id="addMistakeForm">
        <div class="pro-form-grid">
          <div class="pro-field">
            <label>所属模块 *</label>
            <select id="fModule" class="pro-select">
              ${MODULES.map((m) => `<option value="${m}">${m}</option>`).join("")}
            </select>
          </div>
          <div class="pro-field">
            <label>来源试卷 / 练习名称</label>
            <input id="fExamTitle" class="pro-input" placeholder="例如：2027上半年省考行测模考大赛" />
          </div>
          <div class="pro-field">
            <label>正确答案 *</label>
            <select id="fCorrect" class="pro-select">
              <option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option>
            </select>
          </div>
          <div class="pro-field">
            <label>你的错选</label>
            <select id="fYours" class="pro-select">
              <option value="">未填写</option><option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option>
            </select>
          </div>

          <div class="pro-field full">
            <label>粘贴 / 上传题目截图（支持图推、资料分析统计表或整题截图）</label>
            <div class="pro-paste-zone" id="pasteZone">
              📋 直接按 <b>Ctrl + V</b> 粘贴剪贴板截图，或点击此处 / 拖拽图片文件上传
              <input type="file" id="imgFilePicker" accept="image/*" multiple hidden />
            </div>
            <div class="pro-img-strip" id="draftImgStrip"></div>
          </div>

          <div class="pro-field full">
            <label>题干内容（若已粘贴截图可仅填核心关键词便于搜索）</label>
            <textarea id="fStem" class="pro-textarea" placeholder="输入题干文字，或简要描述题目要点..."></textarea>
          </div>

          <div class="pro-field">
            <label>A 选项</label>
            <input id="fOptA" class="pro-input" placeholder="可选" />
          </div>
          <div class="pro-field">
            <label>B 选项</label>
            <input id="fOptB" class="pro-input" placeholder="可选" />
          </div>
          <div class="pro-field">
            <label>C 选项</label>
            <input id="fOptC" class="pro-input" placeholder="可选" />
          </div>
          <div class="pro-field">
            <label>D 选项</label>
            <input id="fOptD" class="pro-input" placeholder="可选" />
          </div>

          <div class="pro-field full">
            <label>根源错因标签（可多选，用于生成失分画像）</label>
            <div class="pro-reason-list" id="draftReasonList">
              ${Shared.ERROR_REASON_PRESETS.map(
                (r) => `<button type="button" class="pro-reason-pill${state.draftReasons.includes(r) ? " active" : ""}" data-dr="${escapeHtml(r)}">${escapeHtml(r)}</button>`
              ).join("")}
            </div>
          </div>

          <div class="pro-field full">
            <label>考点标签</label>
            <input id="fKeypoint" class="pro-input" placeholder="例如：两期比重差、词语辨析-感情色彩、笔画数" />
          </div>

          <div class="pro-field full">
            <label>解析内容</label>
            <textarea id="fAnalysis" class="pro-textarea" placeholder="粘贴官方解析或正确解题步骤..."></textarea>
          </div>

          <div class="pro-field full">
            <label>我的复盘笔记 / 避坑提醒</label>
            <textarea id="fNote" class="pro-textarea" placeholder="下次遇到同类题如何 30 秒秒杀？自己为什么掉坑了？"></textarea>
          </div>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:6px;">
          <button type="button" class="pro-btn" id="btnResetDraft">清空表单</button>
          <button type="submit" class="pro-btn pro-btn-primary">✓ 保存并加入错题本</button>
        </div>
      </form>
    `;

    renderDraftImages();

    $("#btnAddBack").addEventListener("click", () => navigate("overview"));
    $("#pasteZone").addEventListener("click", () => $("#imgFilePicker").click());
    $("#pasteZone").addEventListener("dragover", (e) => {
      e.preventDefault();
      $("#pasteZone").classList.add("dragover");
    });
    $("#pasteZone").addEventListener("dragleave", () => $("#pasteZone").classList.remove("dragover"));
    $("#pasteZone").addEventListener("drop", (e) => {
      e.preventDefault();
      $("#pasteZone").classList.remove("dragover");
      handleImageFiles(e.dataTransfer?.files);
    });
    $("#imgFilePicker").addEventListener("change", (e) => {
      handleImageFiles(e.target.files);
      e.target.value = "";
    });

    $("#draftReasonList").querySelectorAll("[data-dr]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const r = btn.getAttribute("data-dr");
        if (state.draftReasons.includes(r)) {
          state.draftReasons = state.draftReasons.filter((x) => x !== r);
          btn.classList.remove("active");
        } else {
          state.draftReasons.push(r);
          btn.classList.add("active");
        }
      });
    });

    $("#btnResetDraft").addEventListener("click", () => {
      state.draftImages = [];
      state.draftReasons = [];
      renderAddMistake();
    });

    $("#addMistakeForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const stemText = $("#fStem").value.trim();
      if (!stemText && !state.draftImages.length) {
        return showToast("请至少填写题干内容或粘贴一张题目截图");
      }
      const optInputs = [
        { key: "A", val: $("#fOptA").value.trim() },
        { key: "B", val: $("#fOptB").value.trim() },
        { key: "C", val: $("#fOptC").value.trim() },
        { key: "D", val: $("#fOptD").value.trim() }
      ].filter((x) => x.val);

      const correctKey = $("#fCorrect").value;
      const yourKey = $("#fYours").value;
      const options = optInputs.map((o) => ({
        key: o.key,
        text: o.val,
        html: escapeHtml(o.val),
        isCorrect: o.key === correctKey,
        isWrong: o.key === yourKey && yourKey !== correctKey,
        hasMedia: false
      }));

      const imgHtml = state.draftImages
        .map((src) => `<div style="margin-top:8px;"><img src="${src}" alt="错题截图" /></div>`)
        .join("");

      const rawRecord = {
        examTitle: $("#fExamTitle").value.trim() || "手动录入错题",
        module: $("#fModule").value,
        type: "单选题",
        status: "wrong",
        stemText: stemText || "（截图错题）",
        stemHtml: (stemText ? `<p>${escapeHtml(stemText).replace(/\n/g, "<br/>")}</p>` : "") + imgHtml,
        images: [...state.draftImages],
        options,
        correctKey,
        yourKey,
        keypoint: $("#fKeypoint").value.trim(),
        analysisRawText: $("#fAnalysis").value.trim(),
        analysisRawHtml: escapeHtml($("#fAnalysis").value.trim()).replace(/\n/g, "<br/>"),
        userNote: $("#fNote").value.trim(),
        errorReasons: [...state.draftReasons]
      };
      rawRecord.id = `manual_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

      await MistakeDB.upsertMistakes([rawRecord]);
      notifyBadge();
      state.draftImages = [];
      state.draftReasons = [];
      await loadAllData();
      showToast("✓ 错题已收录，可在「错题本」中查看复盘");
      state.selectedMistakeId = rawRecord.id;
      navigate("book");
    });
  }

  function renderDraftImages() {
    const strip = $("#draftImgStrip");
    if (!strip) return;
    strip.innerHTML = state.draftImages
      .map(
        (src, i) => `
          <div class="pro-img-thumb">
            <img src="${src}" class="pro-zoomable" alt="截图 ${i + 1}" />
            <button type="button" data-rm-img="${i}" title="移除">×</button>
          </div>
        `
      )
      .join("");
    bindImageZoom(strip);
    strip.querySelectorAll("[data-rm-img]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.draftImages.splice(Number(btn.getAttribute("data-rm-img")), 1);
        renderDraftImages();
      });
    });
  }

  function handleImageFiles(files) {
    if (!files || !files.length) return;
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          state.draftImages.push(reader.result);
          if (state.page === "add") {
            renderDraftImages();
            showToast(`已添加截图（共 ${state.draftImages.length} 张）`);
          }
        }
      };
      reader.readAsDataURL(file);
    });
  }

  // =========================================================================
  // 3. 错题本（多维筛选 + 主从详情 + 错因标签 + 笔记 + 打印/导出）
  // =========================================================================
  function getFilteredMistakes() {
    const f = state.bookFilter;
    const kw = f.search.trim().toLowerCase();
    const list = state.mistakes.filter((q) => {
      if (f.quick === "due" && !isDue(q)) return false;
      if (f.quick === "unmastered" && (q.mastery || 0) >= 3) return false;
      if (f.quick === "starred" && !q.starred) return false;
      if (f.quick === "mastered" && (q.mastery || 0) < 3) return false;
      if (f.module !== "ALL" && (q.module || "未分类") !== f.module) return false;
      if (f.reason !== "ALL" && !(q.errorReasons || []).includes(f.reason)) return false;
      if (f.exam !== "ALL" && (q.examTitle || "") !== f.exam) return false;
      if (kw) {
        const hay = [q.stemText, q.materialText, q.analysisRawText, q.keypoint, q.examTitle, q.userNote, ...(q.errorReasons || [])]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (f.sort === "due") {
        const da = (a.mastery || 0) >= 3 ? Number.MAX_SAFE_INTEGER : (a.nextReviewAt || 0);
        const db = (b.mastery || 0) >= 3 ? Number.MAX_SAFE_INTEGER : (b.nextReviewAt || 0);
        return da - db;
      }
      if (f.sort === "mastery_asc") return (a.mastery || 0) - (b.mastery || 0);
      if (f.sort === "accuracy_asc") {
        const aa = parseInt(String(a.accuracy || "999").replace(/\D/g, ""), 10) || 999;
        const ab = parseInt(String(b.accuracy || "999").replace(/\D/g, ""), 10) || 999;
        return aa - ab;
      }
      if (f.sort === "num_asc") return (a.num || 0) - (b.num || 0);
      return (b.collectedAt || 0) - (a.collectedAt || 0);
    });
    return list;
  }

  function renderMistakeBook() {
    const filtered = getFilteredMistakes();
    if (!filtered.some((x) => x.id === state.selectedMistakeId)) {
      state.selectedMistakeId = filtered.length ? filtered[0].id : null;
      state.detailActiveBlank = -1;
    }

    const f = state.bookFilter;
    const examTitles = Array.from(new Set(state.mistakes.map((q) => q.examTitle).filter(Boolean)));
    const allModules = Array.from(new Set([...MODULES, ...state.mistakes.map((q) => q.module).filter(Boolean)]));

    $("#pageRoot").innerHTML = `
      <div class="pro-page-header" style="flex-shrink:0;">
        <div>
          <h1 class="pro-page-title">错题本</h1>
          <div class="pro-page-subtitle">当前筛选 ${filtered.length} / 总计 ${state.mistakes.length} 题</div>
        </div>
        <div class="pro-header-actions">
          <button type="button" class="pro-btn pro-btn-sm" id="bkExportMd">⬇ 导出 Markdown</button>
          <button type="button" class="pro-btn pro-btn-sm" id="bkPrint">🖨 打印错题卷</button>
          <button type="button" class="pro-btn pro-btn-sm pro-btn-soft" id="bkStartReview">🎯 刷当前筛选 (${filtered.length})</button>
          <button type="button" class="pro-btn pro-btn-sm pro-btn-primary" id="bkAdd">+ 录入错题</button>
        </div>
      </div>

      <!-- 顶部多维筛选条 -->
      <div class="pro-book-toolbar" style="flex-shrink:0;">
        <input id="bkSearch" class="pro-input" style="width:240px;height:32px;" value="${escapeHtml(f.search)}" placeholder="🔍 搜索题干、材料、考点、笔记..." />
        <select id="bkQuick" class="pro-select" style="width:128px;height:32px;padding:0 8px;">
          <option value="all" ${f.quick === "all" ? "selected" : ""}>全部状态</option>
          <option value="due" ${f.quick === "due" ? "selected" : ""}>⏰ 今日待复习</option>
          <option value="unmastered" ${f.quick === "unmastered" ? "selected" : ""}>🔥 未掌握</option>
          <option value="starred" ${f.quick === "starred" ? "selected" : ""}>⭐ 重点星标</option>
          <option value="mastered" ${f.quick === "mastered" ? "selected" : ""}>✅ 已掌握</option>
        </select>
        <select id="bkModule" class="pro-select" style="width:142px;height:32px;padding:0 8px;">
          <option value="ALL">全部模块</option>
          ${allModules.map((m) => `<option value="${escapeHtml(m)}" ${f.module === m ? "selected" : ""}>${escapeHtml(m)}</option>`).join("")}
        </select>
        <select id="bkReason" class="pro-select" style="width:132px;height:32px;padding:0 8px;">
          <option value="ALL">全部错因</option>
          ${Shared.ERROR_REASON_PRESETS.map((r) => `<option value="${escapeHtml(r)}" ${f.reason === r ? "selected" : ""}>${escapeHtml(r)}</option>`).join("")}
        </select>
        <select id="bkExam" class="pro-select" style="width:180px;height:32px;padding:0 8px;">
          <option value="ALL">全部来源试卷</option>
          ${examTitles.map((ex) => `<option value="${escapeHtml(ex)}" ${f.exam === ex ? "selected" : ""}>${escapeHtml(ex)}</option>`).join("")}
        </select>
        <select id="bkSort" class="pro-select" style="width:136px;height:32px;padding:0 8px;">
          <option value="recent" ${f.sort === "recent" ? "selected" : ""}>最新收录</option>
          <option value="due" ${f.sort === "due" ? "selected" : ""}>复习紧迫度</option>
          <option value="mastery_asc" ${f.sort === "mastery_asc" ? "selected" : ""}>掌握度低优先</option>
          <option value="accuracy_asc" ${f.sort === "accuracy_asc" ? "selected" : ""}>最难题优先</option>
          <option value="num_asc" ${f.sort === "num_asc" ? "selected" : ""}>按原卷题号</option>
        </select>
        ${
          f.quick !== "all" || f.module !== "ALL" || f.reason !== "ALL" || f.exam !== "ALL" || f.search
            ? `<button type="button" class="pro-btn pro-btn-sm" id="bkResetFilter">重置筛选</button>`
            : ""
        }
      </div>

      <!-- 主从双栏 -->
      <div class="pro-book-shell">
        <section class="pro-book-list-pane">
          <div class="pro-pane-bar">
            <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
              <input type="checkbox" id="bkSelAll" />
              <span>全选 (${filtered.filter((x) => state.checkedIds.has(x.id)).length})</span>
            </label>
            <div style="display:inline-flex;gap:5px;">
              <button type="button" class="pro-btn pro-btn-sm" id="bkBatchMaster" style="height:24px;padding:0 7px;font-size:11px;">标掌握</button>
              <button type="button" class="pro-btn pro-btn-sm pro-btn-danger" id="bkBatchDel" style="height:24px;padding:0 7px;font-size:11px;">删除</button>
            </div>
          </div>
          <div class="pro-pane-scroll" id="bkCards"></div>
        </section>

        <section class="pro-book-detail-pane" id="bkDetail"></section>
      </div>
    `;

    renderBookCards(filtered);
    renderBookDetail();

    // 绑定筛选器
    $("#bkSearch").addEventListener("input", (e) => {
      state.bookFilter.search = e.target.value;
      const next = getFilteredMistakes();
      if (!next.some((x) => x.id === state.selectedMistakeId)) state.selectedMistakeId = next[0]?.id || null;
      renderBookCards(next);
      renderBookDetail();
    });
    $("#bkQuick").addEventListener("change", (e) => { state.bookFilter.quick = e.target.value; renderMistakeBook(); });
    $("#bkModule").addEventListener("change", (e) => { state.bookFilter.module = e.target.value; renderMistakeBook(); });
    $("#bkReason").addEventListener("change", (e) => { state.bookFilter.reason = e.target.value; renderMistakeBook(); });
    $("#bkExam").addEventListener("change", (e) => { state.bookFilter.exam = e.target.value; renderMistakeBook(); });
    $("#bkSort").addEventListener("change", (e) => { state.bookFilter.sort = e.target.value; renderMistakeBook(); });
    $("#bkResetFilter")?.addEventListener("click", () => {
      state.bookFilter = { quick: "all", module: "ALL", reason: "ALL", exam: "ALL", search: "", sort: "recent" };
      renderMistakeBook();
    });

    $("#bkAdd").addEventListener("click", () => navigate("add"));
    $("#bkStartReview").addEventListener("click", () => startReviewQueue(getFilteredMistakes()));
    $("#bkExportMd").addEventListener("click", () => exportMarkdown(getFilteredMistakes()));
    $("#bkPrint").addEventListener("click", () => printMistakes(getFilteredMistakes()));

    $("#bkSelAll").addEventListener("change", (e) => {
      const cur = getFilteredMistakes();
      if (e.target.checked) cur.forEach((x) => state.checkedIds.add(x.id));
      else cur.forEach((x) => state.checkedIds.delete(x.id));
      renderMistakeBook();
    });
    $("#bkBatchMaster").addEventListener("click", async () => {
      const ids = getFilteredMistakes().filter((x) => state.checkedIds.has(x.id)).map((x) => x.id);
      if (!ids.length) return showToast("请先勾选要操作的错题");
      const now = Date.now();
      for (const id of ids) {
        await MistakeDB.patchMistake(id, { mastery: 3, lastReviewedAt: now, nextReviewAt: Shared.calcNextReviewAt(3, now) });
      }
      notifyBadge();
      await loadAllData();
      renderMistakeBook();
      showToast(`已将 ${ids.length} 题标为已掌握`);
    });
    $("#bkBatchDel").addEventListener("click", async () => {
      const ids = getFilteredMistakes().filter((x) => state.checkedIds.has(x.id)).map((x) => x.id);
      if (!ids.length) return showToast("请先勾选要删除的错题");
      if (!confirm(`确定删除选中的 ${ids.length} 道错题吗？`)) return;
      await MistakeDB.deleteMistakes(ids);
      ids.forEach((id) => state.checkedIds.delete(id));
      notifyBadge();
      await loadAllData();
      renderMistakeBook();
      showToast(`已删除 ${ids.length} 题`);
    });
  }

  function renderBookCards(list) {
    const wrap = $("#bkCards");
    if (!wrap) return;
    if (!list.length) {
      wrap.innerHTML = `
        <div class="pro-empty-box" style="margin:auto 0;">
          <div class="pro-empty-ico">📭</div>
          <div class="pro-empty-title">暂无匹配的错题</div>
          <div class="pro-empty-desc">可在粉笔解析页点击「一键收录本卷全部错题」，或点击右上角「录入错题」添加。</div>
        </div>
      `;
      return;
    }

    const mTagCls = ["err", "warn", "primary", "ok"];
    wrap.innerHTML = list
      .map((q) => {
        const mLevel = Math.max(0, Math.min(3, Number(q.mastery) || 0));
        const mInfo = Shared.MASTERY_META[mLevel];
        const isSel = q.id === state.selectedMistakeId;
        const isChk = state.checkedIds.has(q.id);
        return `
          <div class="pro-qcard${isSel ? " active" : ""}" data-qid="${escapeHtml(q.id)}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                <input type="checkbox" class="bk-chk" data-chk="${escapeHtml(q.id)}" ${isChk ? "checked" : ""} />
                <span class="pro-tag primary">${escapeHtml(q.module || "未分类")}</span>
                <span class="pro-tag ${mTagCls[mLevel]}">${mInfo.label}</span>
                ${q.materialHtml ? `<span class="pro-tag">含材料</span>` : ""}
              </div>
              <button type="button" class="bk-star" data-star="${escapeHtml(q.id)}" style="border:none;background:transparent;font-size:15px;cursor:pointer;">${q.starred ? "⭐" : "☆"}</button>
            </div>
            <div class="pro-qcard-stem">${escapeHtml(q.stemText || "（截图题目，点击查看详情）")}</div>
            <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);">
              <span>${q.yourKey ? `错选 ${q.yourKey} → ` : ""}正解 <b>${escapeHtml(q.correctKey || "-")}</b>${q.accuracy ? ` · 全站 ${q.accuracy}` : ""}</span>
              <span>${escapeHtml(Shared.formatDueLabel(q.nextReviewAt, mLevel))}</span>
            </div>
          </div>
        `;
      })
      .join("");

    wrap.querySelectorAll(".pro-qcard").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.closest(".bk-chk, .bk-star")) return;
        state.selectedMistakeId = el.getAttribute("data-qid");
        state.detailActiveBlank = -1;
        renderBookCards(list);
        renderBookDetail();
      });
    });
    wrap.querySelectorAll(".bk-chk").forEach((chk) => {
      chk.addEventListener("change", (e) => {
        e.stopPropagation();
        const id = chk.getAttribute("data-chk");
        if (chk.checked) state.checkedIds.add(id);
        else state.checkedIds.delete(id);
        renderMistakeBook();
      });
    });
    wrap.querySelectorAll(".bk-star").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-star");
        const q = state.mistakes.find((x) => x.id === id);
        if (!q) return;
        await MistakeDB.patchMistake(id, { starred: !q.starred });
        await loadAllData();
        renderBookCards(getFilteredMistakes());
        renderBookDetail();
      });
    });
  }

  function renderOptionsHtml(q, opts) {
    const { masked = false, activeBlank = -1, interactive = false, pickedKey = "" } = opts || {};
    if (!q.options || !q.options.length) return "";
    return `
      <div class="fbwb-options">
        ${q.options
          .map((opt) => {
            const cls = ["fbwb-opt"];
            if (interactive && masked) cls.push("clickable");
            let tag = "";
            if (!masked) {
              if (opt.isCorrect || (q.correctKey && opt.key === q.correctKey)) {
                cls.push("is-ok");
                tag = `<span class="fbwb-opt-tag">✓ 正确答案</span>`;
              } else if ((pickedKey && pickedKey === opt.key) || (!pickedKey && (opt.isWrong || opt.key === q.yourKey))) {
                cls.push("is-err");
                tag = `<span class="fbwb-opt-tag">${pickedKey ? "✗ 本次所选" : "✗ 原错选"}</span>`;
              }
            }
            const contentHtml =
              q.isClozeOptions && opt.words
                ? `<div class="fbwb-word-grid" style="grid-template-columns:repeat(${opt.words.length},minmax(0,1fr))">${opt.words
                    .map(
                      (w, wi) =>
                        `<span class="fbwb-word-pill${activeBlank === wi ? " active" : ""}" data-blank="${wi}"><b>${wi + 1}</b>${escapeHtml(w)}</span>`
                    )
                    .join("")}</div>`
                : `<div class="fbwb-opt-text">${Shared.normalizeMediaHtml(opt.html)}</div>`;
            return `
              <div class="${cls.join(" ")}" data-opt-key="${escapeHtml(opt.key)}">
                <div class="fbwb-opt-main">
                  <span class="fbwb-opt-letter">${escapeHtml(opt.key)}</span>
                  ${contentHtml}
                </div>
                ${tag}
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderBookDetail() {
    const pane = $("#bkDetail");
    if (!pane) return;
    const q = state.mistakes.find((x) => x.id === state.selectedMistakeId);
    if (!q) {
      pane.innerHTML = `
        <div class="pro-empty-box" style="margin:auto 24px;">
          <div class="pro-empty-ico">📖</div>
          <div class="pro-empty-title">选择左侧错题开始深度复盘</div>
          <div class="pro-empty-desc">支持勾选根源错因、记录复盘笔记、调整艾宾浩斯掌握度与单独重做。</div>
        </div>
      `;
      return;
    }
    const mLevel = Math.max(0, Math.min(3, Number(q.mastery) || 0));
    const reasons = Array.isArray(q.errorReasons) ? q.errorReasons : [];

    pane.innerHTML = `
      <div class="pro-pane-bar" style="padding:12px 18px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <b style="font-size:15px;color:var(--text);">第 ${q.num || "-"} 题</b>
          <select id="dModSelect" class="pro-select" style="width:auto;height:26px;padding:0 8px;font-size:12px;" title="修改所属模块">
            ${MODULES.map((m) => `<option value="${m}" ${q.module === m ? "selected" : ""}>${m}</option>`).join("")}
            ${!MODULES.includes(q.module) ? `<option value="${escapeHtml(q.module)}" selected>${escapeHtml(q.module)}</option>` : ""}
          </select>
          <span style="color:var(--muted);">${escapeHtml(q.examTitle)}</span>
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="pro-btn pro-btn-sm" id="dBtnStar">${q.starred ? "⭐ 已星标" : "☆ 星标"}</button>
          <button type="button" class="pro-btn pro-btn-sm pro-btn-soft" id="dBtnRedo">🎯 重做此题</button>
          ${q.examUrl ? `<a class="pro-btn pro-btn-sm" href="${escapeHtml(q.examUrl)}" target="_blank" style="text-decoration:none;">🔗 原卷</a>` : ""}
          <button type="button" class="pro-btn pro-btn-sm pro-btn-danger" id="dBtnDel">删除</button>
        </div>
      </div>

      <div class="pro-pane-scroll" style="padding:18px 22px;gap:16px;">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:8px;background:#faf9f6;border:1px solid var(--border);border-radius:10px;padding:10px;text-align:center;">
          <div><b style="font-size:17px;color:var(--ok);">${escapeHtml(q.correctKey || "-")}</b><div style="font-size:11.5px;color:var(--muted);">正确答案</div></div>
          <div><b style="font-size:17px;color:var(--err);">${escapeHtml(q.yourKey || "-")}</b><div style="font-size:11.5px;color:var(--muted);">原错选</div></div>
          <div><b style="font-size:17px;color:var(--primary);">${escapeHtml(q.accuracy || "-")}</b><div style="font-size:11.5px;color:var(--muted);">全站正确率</div></div>
          <div><b style="font-size:17px;color:var(--warn);">${escapeHtml(q.errorProne || "-")}</b><div style="font-size:11.5px;color:var(--muted);">易错项</div></div>
          <div><b style="font-size:17px;">${q.reviewCount || 0} 次</b><div style="font-size:11.5px;color:var(--muted);">复习次数</div></div>
        </div>

        ${
          q.materialHtml
            ? `<div class="fbwb-material-box">
                 <div class="fbwb-material-bar"><span>📄 背景材料（点击图片可放大）</span></div>
                 <div class="fbwb-material">${Shared.normalizeMediaHtml(q.materialHtml)}</div>
               </div>`
            : ""
        }

        <div class="fbwb-stem">${Shared.renderStemHtml(q, { masked: false, activeBlank: state.detailActiveBlank })}</div>
        ${renderOptionsHtml(q, { masked: false, activeBlank: state.detailActiveBlank })}

        <!-- 复盘编辑卡片 -->
        <div style="background:#faf9f6;border:1px solid var(--border);border-radius:11px;padding:14px 16px;display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <b style="font-size:13.5px;">掌握度与记忆排期</b>
            <span style="font-size:12px;color:var(--muted);">${escapeHtml(Shared.formatDueLabel(q.nextReviewAt, mLevel))} · 收录于 ${Shared.formatDateShort(q.collectedAt)}</span>
          </div>
          <div class="pro-mastery-row">
            ${Shared.MASTERY_META.map(
              (m) => `<button type="button" class="pro-mastery-btn${mLevel === m.level ? ` active-${m.level}` : ""}" data-dm="${m.level}">${m.label} (${m.nextDays}天)</button>`
            ).join("")}
          </div>

          <b style="font-size:13.5px;">根源错因（点击归类）</b>
          <div class="pro-reason-list">
            ${Shared.ERROR_REASON_PRESETS.map(
              (r) => `<button type="button" class="pro-reason-pill${reasons.includes(r) ? " active" : ""}" data-dr="${escapeHtml(r)}">${escapeHtml(r)}</button>`
            ).join("")}
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;">
            <b style="font-size:13.5px;">我的复盘笔记</b>
            <span id="dNoteHint" style="font-size:11.5px;color:var(--muted);">失焦自动保存</span>
          </div>
          <textarea id="dNoteInput" class="pro-textarea" placeholder="记录本题秒杀技巧、易混词或避坑要点...">${escapeHtml(q.userNote || "")}</textarea>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;">
          <b style="font-size:14px;">题目解析</b>
          <button type="button" class="pro-btn pro-btn-sm" id="dBtnSmart">${state.detailSmart ? "智能高亮：开" : "智能高亮：关"}</button>
        </div>
        <div>${Shared.renderAnalysisHtml(q, { smartAnalysis: state.detailSmart, activeBlank: state.detailActiveBlank })}</div>

        ${
          q.keypoint || q.source
            ? `<div style="display:flex;flex-wrap:wrap;gap:8px;">
                 ${q.keypoint ? `<span class="pro-tag">考点：${escapeHtml(q.keypoint)}</span>` : ""}
                 ${q.source ? `<span class="pro-tag">来源：${escapeHtml(q.source)}</span>` : ""}
               </div>`
            : ""
        }
      </div>
    `;

    bindImageZoom(pane);

    pane.querySelector("#dModSelect")?.addEventListener("change", async (e) => {
      await MistakeDB.patchMistake(q.id, { module: e.target.value });
      await loadAllData();
      renderMistakeBook();
      showToast(`已归类至「${e.target.value}」`);
    });
    pane.querySelector("#dBtnStar")?.addEventListener("click", async () => {
      await MistakeDB.patchMistake(q.id, { starred: !q.starred });
      await loadAllData();
      renderBookCards(getFilteredMistakes());
      renderBookDetail();
    });
    pane.querySelector("#dBtnRedo")?.addEventListener("click", () => startReviewQueue([q], 0));
    pane.querySelector("#dBtnDel")?.addEventListener("click", async () => {
      if (!confirm("确定永久删除这道错题吗？")) return;
      await MistakeDB.deleteMistakes([q.id]);
      state.checkedIds.delete(q.id);
      notifyBadge();
      await loadAllData();
      renderMistakeBook();
      showToast("已删除该错题");
    });
    pane.querySelector("#dBtnSmart")?.addEventListener("click", () => {
      state.detailSmart = !state.detailSmart;
      renderBookDetail();
    });
    pane.querySelectorAll("[data-dm]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const lvl = Number(btn.getAttribute("data-dm"));
        const now = Date.now();
        await MistakeDB.patchMistake(q.id, {
          mastery: lvl,
          reviewCount: (q.reviewCount || 0) + 1,
          lastReviewedAt: now,
          nextReviewAt: Shared.calcNextReviewAt(lvl, now)
        });
        notifyBadge();
        await loadAllData();
        renderBookCards(getFilteredMistakes());
        renderBookDetail();
        showToast(`已更新掌握度：${Shared.MASTERY_META[lvl].label}`);
      });
    });
    pane.querySelectorAll("[data-dr]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const r = btn.getAttribute("data-dr");
        const next = reasons.includes(r) ? reasons.filter((x) => x !== r) : [...reasons, r];
        await MistakeDB.patchMistake(q.id, { errorReasons: next });
        await loadAllData();
        renderBookCards(getFilteredMistakes());
        renderBookDetail();
      });
    });

    const noteEl = pane.querySelector("#dNoteInput");
    let tmr = null;
    const saveNote = async () => {
      await MistakeDB.patchMistake(q.id, { userNote: noteEl.value });
      q.userNote = noteEl.value;
      const h = pane.querySelector("#dNoteHint");
      if (h) h.textContent = "已保存 ✓";
    };
    noteEl?.addEventListener("input", () => {
      const h = pane.querySelector("#dNoteHint");
      if (h) h.textContent = "编辑中...";
      clearTimeout(tmr);
      tmr = setTimeout(saveNote, 550);
    });
    noteEl?.addEventListener("blur", () => {
      clearTimeout(tmr);
      saveNote();
    });

    pane.querySelectorAll("[data-blank]").forEach((el) => {
      el.addEventListener("click", () => {
        const b = Number(el.getAttribute("data-blank"));
        state.detailActiveBlank = state.detailActiveBlank === b ? -1 : b;
        renderBookDetail();
      });
    });
  }

  // =========================================================================
  // 4. 套题成绩（记录、趋势柱图、各模块正确率明细表）
  // =========================================================================
  function renderExamsPage() {
    const exams = state.exams;
    const recent = [...exams].slice(0, 12).reverse();
    const avgAcc = state.stats.overallExamAccuracy;
    const bestExam = exams.reduce((best, cur) => (!best || (cur.accuracy || 0) > (best.accuracy || 0) ? cur : best), null);

    $("#pageRoot").innerHTML = `
      <div class="pro-page-header">
        <div>
          <h1 class="pro-page-title">套题成绩</h1>
          <div class="pro-page-subtitle">记录每次模考与真题的整体得分与各模块对错数，持续追踪提分曲线</div>
        </div>
        <div class="pro-header-actions">
          <button type="button" class="pro-btn pro-btn-primary" id="exBtnNew">+ 记录套题成绩</button>
        </div>
      </div>

      <div class="pro-kpi-grid">
        <div class="pro-kpi-card">
          <div class="pro-kpi-label">已记录套数</div>
          <div class="pro-kpi-value"><b>${exams.length}</b><span>套</span></div>
          <div class="pro-kpi-sub">含粉笔自动同步与手动记录</div>
        </div>
        <div class="pro-kpi-card is-highlight">
          <div class="pro-kpi-label">累计综合正确率</div>
          <div class="pro-kpi-value"><b>${avgAcc !== null ? avgAcc : "—"}</b><span>%</span></div>
          <div class="pro-kpi-sub">总答对数 / 总题数</div>
        </div>
        <div class="pro-kpi-card">
          <div class="pro-kpi-label">历史最高正确率</div>
          <div class="pro-kpi-value"><b>${bestExam ? bestExam.accuracy : "—"}</b><span>%</span></div>
          <div class="pro-kpi-sub">${bestExam ? escapeHtml(bestExam.title) : "暂无记录"}</div>
        </div>
        <div class="pro-kpi-card">
          <div class="pro-kpi-label">最近一次正确率</div>
          <div class="pro-kpi-value"><b>${exams[0] ? exams[0].accuracy : "—"}</b><span>%</span></div>
          <div class="pro-kpi-sub">${exams[0] ? exams[0].date : "暂无记录"}</div>
        </div>
      </div>

      <section class="pro-card">
        <div class="pro-card-head">
          <span class="pro-card-title">正确率变化趋势</span>
          <span class="pro-card-extra">最近 ${recent.length} 套</span>
        </div>
        ${
          recent.length
            ? `<div class="pro-vchart">
                ${recent
                  .map(
                    (ex) => `
                    <div class="pro-vbar-col" title="${escapeHtml(ex.title)} · ${ex.accuracy}%">
                      <span class="pro-vbar-val">${ex.accuracy}%</span>
                      <div class="pro-vbar" style="height:${Math.max(12, Math.min(100, Math.round(ex.accuracy)))}%"></div>
                      <span class="pro-vbar-lbl">${escapeHtml(ex.date.slice(5))}</span>
                    </div>
                  `
                  )
                  .join("")}
              </div>`
            : `<div class="pro-empty-box">
                <div class="pro-empty-ico">📈</div>
                <div class="pro-empty-title">暂无套题趋势数据</div>
                <div class="pro-empty-desc">在粉笔解析页点击「一键收录本卷全部错题」会自动同步整套成绩，也可以点击右上角手动录入。</div>
              </div>`
        }
      </section>

      <section class="pro-card">
        <div class="pro-card-head">
          <span class="pro-card-title">历史套题明细</span>
          <span class="pro-card-extra">共 ${exams.length} 条</span>
        </div>
        ${
          exams.length
            ? `<div class="pro-table-wrap">
                <table class="pro-table">
                  <thead>
                    <tr>
                      <th>日期</th>
                      <th>试卷名称</th>
                      <th>答对 / 总题</th>
                      <th>正确率</th>
                      <th>分模块表现</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${exams
                      .map(
                        (ex) => `
                        <tr>
                          <td style="white-space:nowrap;color:var(--muted);">${escapeHtml(ex.date)}</td>
                          <td><b>${escapeHtml(ex.title)}</b>${ex.note ? `<div style="font-size:11.5px;color:var(--muted);margin-top:2px;">${escapeHtml(ex.note)}</div>` : ""}</td>
                          <td style="white-space:nowrap;font-variant-numeric:tabular-nums;">${ex.correctCount} / ${ex.totalQuestions}</td>
                          <td><span class="pro-tag ${ex.accuracy >= 70 ? "ok" : ex.accuracy >= 55 ? "primary" : "err"}">${ex.accuracy}%</span></td>
                          <td>
                            <div style="display:flex;flex-wrap:wrap;gap:4px;">
                              ${(ex.modules || [])
                                .filter((m) => m.total > 0)
                                .map((m) => `<span class="pro-tag">${escapeHtml(m.name.slice(0, 4))} ${m.correct}/${m.total}</span>`)
                                .join("")}
                            </div>
                          </td>
                          <td style="white-space:nowrap;">
                            <button type="button" class="pro-btn pro-btn-sm pro-btn-danger" data-del-exam="${escapeHtml(ex.id)}">删除</button>
                          </td>
                        </tr>
                      `
                      )
                      .join("")}
                  </tbody>
                </table>
              </div>`
            : `<div style="color:var(--muted);font-size:13px;">还没有套题成绩记录。</div>`
        }
      </section>
    `;

    $("#exBtnNew").addEventListener("click", openExamModal);
    $("#pageRoot").querySelectorAll("[data-del-exam]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("确定删除这条套题成绩记录吗？")) return;
        await MistakeDB.deleteExam(btn.getAttribute("data-del-exam"));
        await loadAllData();
        renderExamsPage();
        showToast("已删除套题记录");
      });
    });
  }

  function openExamModal() {
    const existing = $("#examModalBackdrop");
    if (existing) existing.remove();
    const today = new Date().toISOString().slice(0, 10);
    const modal = document.createElement("div");
    modal.id = "examModalBackdrop";
    modal.className = "pro-modal-backdrop";
    modal.innerHTML = `
      <div class="pro-modal">
        <div class="pro-modal-head">
          <span>记录套题成绩</span>
          <button type="button" id="exClose" style="border:none;background:transparent;font-size:20px;cursor:pointer;color:var(--muted);">×</button>
        </div>
        <form id="examForm">
          <div class="pro-modal-body">
            <div class="pro-form-grid">
              <div class="pro-field full">
                <label>试卷名称 *</label>
                <input id="emTitle" class="pro-input" required placeholder="例如：2027上半年省考模考大赛（第3季）" />
              </div>
              <div class="pro-field">
                <label>做题日期</label>
                <input id="emDate" type="date" class="pro-input" value="${today}" />
              </div>
              <div class="pro-field">
                <label>用时（分钟）</label>
                <input id="emDur" type="number" class="pro-input" placeholder="120" />
              </div>
            </div>
            <div style="font-size:12.5px;font-weight:700;color:var(--text-2);margin-top:4px;">各模块对题数 / 总题数（自动计算总正确率）</div>
            <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;">
              ${MODULES.map(
                (m, i) => `
                  <div style="border:1px solid var(--border);border-radius:8px;padding:8px 10px;background:#faf9f6;">
                    <div style="font-size:12px;font-weight:600;margin-bottom:6px;">${m}</div>
                    <div style="display:flex;align-items:center;gap:6px;">
                      <input type="number" min="0" class="pro-input" style="padding:5px 8px;" data-mod-ok="${i}" placeholder="答对" />
                      <span>/</span>
                      <input type="number" min="0" class="pro-input" style="padding:5px 8px;" data-mod-tot="${i}" placeholder="总题" />
                    </div>
                  </div>
                `
              ).join("")}
            </div>
            <div class="pro-field">
              <label>整卷复盘备注</label>
              <input id="emNote" class="pro-input" placeholder="例如：资料分析前两篇太慢导致数量没做完" />
            </div>
          </div>
          <div class="pro-modal-foot">
            <button type="button" class="pro-btn" id="exCancel">取消</button>
            <button type="submit" class="pro-btn pro-btn-primary">保存成绩</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.querySelector("#exClose").addEventListener("click", close);
    modal.querySelector("#exCancel").addEventListener("click", close);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });

    modal.querySelector("#examForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const modules = MODULES.map((name, i) => ({
        name,
        correct: Number(modal.querySelector(`[data-mod-ok="${i}"]`).value) || 0,
        total: Number(modal.querySelector(`[data-mod-tot="${i}"]`).value) || 0
      })).filter((m) => m.total > 0);
      if (!modules.length) return showToast("请至少填写一个模块的对题数与总题数");
      await MistakeDB.upsertExam({
        title: modal.querySelector("#emTitle").value.trim(),
        date: modal.querySelector("#emDate").value,
        durationMin: modal.querySelector("#emDur").value,
        note: modal.querySelector("#emNote").value.trim(),
        modules
      });
      close();
      await loadAllData();
      renderCurrentPage();
      showToast("✓ 套题成绩已保存");
    });
  }

  // =========================================================================
  // 5. 今日复习（沉浸式三栏重做：资料分析材料铺满左栏，支持点击选项直接判卷与间隔打卡）
  // =========================================================================
  function startReviewQueue(items, startIdx = 0) {
    if (!items.length) {
      showToast("当前没有可复习的错题");
      return;
    }
    state.reviewQueue = items.map((x) => x.id);
    state.reviewIdx = startIdx;
    state.reviewMasked = true;
    state.reviewRevealed = false;
    state.reviewPicked = "";
    state.reviewActiveBlank = -1;
    navigate("review");
  }

  function renderReviewPage() {
    let queueItems = state.reviewQueue
      .map((id) => state.mistakes.find((x) => x.id === id))
      .filter(Boolean);

    if (!queueItems.length) {
      const due = state.mistakes.filter(isDue);
      queueItems = due.length ? due : state.mistakes.filter((q) => (q.mastery || 0) < 3);
      state.reviewQueue = queueItems.map((x) => x.id);
      state.reviewIdx = 0;
    }

    if (!queueItems.length) {
      $("#pageRoot").innerHTML = `
        <div class="pro-page-header">
          <div>
            <h1 class="pro-page-title">今日复习</h1>
            <div class="pro-page-subtitle">艾宾浩斯间隔重复 · 遮罩自测重做</div>
          </div>
        </div>
        <div class="pro-card" style="flex:1;justify-content:center;">
          <div class="pro-empty-box">
            <div class="pro-empty-ico">🎉</div>
            <div class="pro-empty-title">太棒了，当前没有待复习的错题！</div>
            <div class="pro-empty-desc">你可以前往「错题本」挑选任意模块做专项重做，或去粉笔解析页继续收录新错题。</div>
            <div style="display:flex;gap:10px;margin-top:8px;">
              <button type="button" class="pro-btn" id="rvGoBook">去错题本</button>
              <button type="button" class="pro-btn pro-btn-primary" id="rvPracticeAll" ${state.mistakes.length ? "" : "hidden"}>重刷全部错题 (${state.mistakes.length})</button>
            </div>
          </div>
        </div>
      `;
      $("#rvGoBook")?.addEventListener("click", () => navigate("book"));
      $("#rvPracticeAll")?.addEventListener("click", () => startReviewQueue(state.mistakes, 0));
      return;
    }

    if (state.reviewIdx >= queueItems.length) state.reviewIdx = queueItems.length - 1;
    const q = queueItems[state.reviewIdx];
    const masked = state.reviewMasked && !state.reviewRevealed;
    const mLevel = Math.max(0, Math.min(3, Number(q.mastery) || 0));
    const hasMat = Boolean(q.materialHtml);

    $("#pageRoot").innerHTML = `
      <div class="pro-page-header" style="flex-shrink:0;">
        <div>
          <h1 class="pro-page-title">今日复习 <span class="pro-tag primary" style="vertical-align:middle;margin-left:6px;">${state.reviewIdx + 1} / ${queueItems.length}</span></h1>
          <div class="pro-page-subtitle">${escapeHtml(q.module)} · ${escapeHtml(q.examTitle)}（原第 ${q.num || "-"} 题）</div>
        </div>
        <div class="pro-header-actions">
          <button type="button" class="pro-btn pro-btn-sm" id="rvPrev">← 上一题</button>
          <button type="button" class="pro-btn pro-btn-sm" id="rvNext">下一题 →</button>
          <button type="button" class="pro-btn pro-btn-sm ${state.reviewMasked ? "pro-btn-primary" : ""}" id="rvMask">自测遮罩 (Space)</button>
        </div>
      </div>

      <div class="pro-review-grid">
        <!-- 左栏：资料分析铺满材料；其他题型保持题干 + 选项 -->
        <section class="pro-review-col${hasMat ? " wide" : ""}">
          ${
            hasMat
              ? `<div class="fbwb-material-bar"><span>📄 背景材料（点击图表可放大 · 题目与选项在右侧）</span><span>原第 ${q.num} 题</span></div>
                 <div class="pro-review-scroll"><div class="fbwb-material" style="max-height:none;padding:0;">${Shared.normalizeMediaHtml(q.materialHtml)}</div></div>`
              : `<div class="pro-review-scroll">
                   <div style="display:flex;align-items:center;justify-content:space-between;">
                     <div style="display:flex;gap:7px;align-items:center;">
                       <b style="font-size:18px;color:var(--primary);">#${state.reviewIdx + 1}</b>
                       <span class="pro-tag primary">${escapeHtml(q.module)}</span>
                       ${masked ? `<span class="pro-tag warn">点击下方选项可直接判卷</span>` : ""}
                     </div>
                     <button type="button" class="pro-btn pro-btn-sm" id="rvStar">${q.starred ? "⭐ 已星标" : "☆ 星标"}</button>
                   </div>
                   <div class="fbwb-stem">${Shared.renderStemHtml(q, { masked, activeBlank: state.reviewActiveBlank })}</div>
                   ${renderOptionsHtml(q, { masked, activeBlank: state.reviewActiveBlank, interactive: true, pickedKey: state.reviewPicked })}
                 </div>`
          }
        </section>

        <!-- 中栏：统计 + 解析 + (资料分析：题目与选项) + 艾宾浩斯打卡 -->
        <section class="pro-review-col">
          <div class="pro-review-scroll">
            <div class="pro-blur-wrap">
              <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;background:#faf9f6;border:1px solid var(--border);border-radius:10px;padding:10px;text-align:center;" class="${masked ? "pro-blur" : ""}">
                <div><b style="font-size:17px;color:var(--ok);">${escapeHtml(q.correctKey || "-")}</b><div style="font-size:11.5px;color:var(--muted);">正确答案</div></div>
                <div><b style="font-size:17px;color:${state.reviewPicked && state.reviewPicked === q.correctKey ? "var(--ok)" : "var(--err)"};">${escapeHtml(state.reviewPicked || q.yourKey || "-")}</b><div style="font-size:11.5px;color:var(--muted);">${state.reviewPicked ? "本次所选" : "原错选"}</div></div>
                <div><b style="font-size:17px;color:var(--primary);">${escapeHtml(q.accuracy || "-")}</b><div style="font-size:11.5px;color:var(--muted);">全站正确率</div></div>
                <div><b style="font-size:17px;color:var(--warn);">${escapeHtml(q.errorProne || "-")}</b><div style="font-size:11.5px;color:var(--muted);">易错项</div></div>
              </div>
              ${masked ? `<div class="pro-blur-overlay"><button type="button" class="pro-btn pro-btn-primary" id="rvReveal">👁 揭晓答案与解析（Space）</button></div>` : ""}
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;">
              <b style="font-size:14px;">解析</b>
              <button type="button" class="pro-btn pro-btn-sm" id="rvSmart">${state.reviewSmart ? "智能高亮：开" : "智能高亮：关"}</button>
            </div>
            <div class="${masked ? "pro-blur" : ""}">${Shared.renderAnalysisHtml(q, { smartAnalysis: state.reviewSmart, activeBlank: state.reviewActiveBlank })}</div>

            ${
              hasMat
                ? `<div style="border-top:1px solid var(--border);padding-top:14px;display:flex;flex-direction:column;gap:10px;">
                     <div style="display:flex;justify-content:space-between;align-items:center;">
                       <b style="font-size:14px;">题目与选项（点击选项即可作答判卷）</b>
                       <button type="button" class="pro-btn pro-btn-sm" id="rvStar">${q.starred ? "⭐ 已星标" : "☆ 星标"}</button>
                     </div>
                     <div class="fbwb-stem">${Shared.renderStemHtml(q, { masked, activeBlank: state.reviewActiveBlank })}</div>
                     ${renderOptionsHtml(q, { masked, activeBlank: state.reviewActiveBlank, interactive: true, pickedKey: state.reviewPicked })}
                   </div>`
                : ""
            }

            ${
              q.userNote
                ? `<div style="background:#fffdf7;border:1px solid #f0dfb8;border-radius:9px;padding:10px 13px;font-size:13px;"><b>📝 我的笔记：</b><div style="margin-top:4px;white-space:pre-wrap;">${escapeHtml(q.userNote)}</div></div>`
                : ""
            }

            <div style="background:#faf9f6;border:1px solid var(--border);border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;">
              <div style="display:flex;justify-content:space-between;font-size:12.5px;">
                <b>本轮复习自评（自动排期并跳转下一题）</b>
                <span style="color:var(--muted);">快捷键 1 / 2 / 3 / 4</span>
              </div>
              <div class="pro-mastery-row">
                ${Shared.MASTERY_META.map(
                  (m) => `<button type="button" class="pro-mastery-btn${mLevel === m.level ? ` active-${m.level}` : ""}" data-rv-rate="${m.level}">${m.level + 1}. ${m.label} (${m.nextDays}天)</button>`
                ).join("")}
              </div>
            </div>
          </div>
        </section>

        <!-- 右侧队列题卡 -->
        <aside class="pro-review-sider">
          <div class="pro-pane-bar"><b>复习队列</b><span>${queueItems.length} 题</span></div>
          <div class="pro-pane-scroll">
            <div class="pro-qgrid">
              ${queueItems
                .map(
                  (item, idx) =>
                    `<button type="button" class="pro-qbtn m-${item.mastery || 0}${idx === state.reviewIdx ? " cur" : ""}" data-rv-jump="${idx}">${idx + 1}</button>`
                )
                .join("")}
            </div>
          </div>
          <div class="pro-pane-bar" style="border-top:1px solid var(--border);border-bottom:none;color:var(--muted);">
            <span>←/→ 切题</span><span>Space 揭晓</span>
          </div>
        </aside>
      </div>
    `;

    bindImageZoom($("#pageRoot"));

    $("#rvPrev").addEventListener("click", () => stepReview(-1));
    $("#rvNext").addEventListener("click", () => stepReview(1));
    $("#rvMask").addEventListener("click", () => {
      state.reviewMasked = !state.reviewMasked;
      state.reviewRevealed = false;
      renderReviewPage();
    });
    $("#rvReveal")?.addEventListener("click", () => {
      state.reviewRevealed = true;
      renderReviewPage();
    });
    $("#rvSmart")?.addEventListener("click", () => {
      state.reviewSmart = !state.reviewSmart;
      renderReviewPage();
    });
    $("#rvStar")?.addEventListener("click", async () => {
      await MistakeDB.patchMistake(q.id, { starred: !q.starred });
      await loadAllData();
      renderReviewPage();
    });
    $("#pageRoot").querySelectorAll(".fbwb-opt.clickable").forEach((el) => {
      el.addEventListener("click", () => {
        const key = el.getAttribute("data-opt-key");
        state.reviewPicked = key;
        state.reviewRevealed = true;
        renderReviewPage();
        showToast(key === q.correctKey ? `✓ 做对了！（选 ${key}）` : `✗ 选了 ${key}，正确答案是 ${q.correctKey}`);
      });
    });
    $("#pageRoot").querySelectorAll("[data-rv-rate]").forEach((btn) => {
      btn.addEventListener("click", () => rateReviewItem(q, Number(btn.getAttribute("data-rv-rate"))));
    });
    $("#pageRoot").querySelectorAll("[data-rv-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.reviewIdx = Number(btn.getAttribute("data-rv-jump"));
        state.reviewRevealed = false;
        state.reviewPicked = "";
        state.reviewActiveBlank = -1;
        renderReviewPage();
      });
    });
    $("#pageRoot").querySelectorAll("[data-blank]").forEach((el) => {
      el.addEventListener("click", () => {
        const b = Number(el.getAttribute("data-blank"));
        state.reviewActiveBlank = state.reviewActiveBlank === b ? -1 : b;
        renderReviewPage();
      });
    });
  }

  function stepReview(delta) {
    if (!state.reviewQueue.length) return;
    state.reviewIdx = (state.reviewIdx + delta + state.reviewQueue.length) % state.reviewQueue.length;
    state.reviewRevealed = false;
    state.reviewPicked = "";
    state.reviewActiveBlank = -1;
    renderReviewPage();
  }

  async function rateReviewItem(q, lvl) {
    const now = Date.now();
    await MistakeDB.patchMistake(q.id, {
      mastery: lvl,
      reviewCount: (q.reviewCount || 0) + 1,
      lastReviewedAt: now,
      nextReviewAt: Shared.calcNextReviewAt(lvl, now)
    });
    notifyBadge();
    await loadAllData();
    showToast(`已评定「${Shared.MASTERY_META[lvl].label}」，${Shared.MASTERY_META[lvl].nextDays} 天后复习`);
    if (state.reviewIdx < state.reviewQueue.length - 1) stepReview(1);
    else renderReviewPage();
  }

  // =========================================================================
  // 6. 复盘周报（近 7 天学习总结 + 失分画像 + 一键复制 Markdown 周报）
  // =========================================================================
  function renderWeeklyReport() {
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const weekAdded = state.mistakes.filter((q) => (q.collectedAt || 0) >= weekAgo);
    const weekReviewed = state.mistakes.filter((q) => (q.lastReviewedAt || 0) >= weekAgo);
    const weekExams = state.exams.filter((e) => (e.createdAt || 0) >= weekAgo);

    const modRank = Object.entries(state.stats.byModule).sort((a, b) => b[1].total - a[1].total);
    const reasonRank = Object.entries(state.stats.byReason).sort((a, b) => b[1] - a[1]);
    const kpMap = {};
    state.mistakes.forEach((q) => { if (q.keypoint) kpMap[q.keypoint] = (kpMap[q.keypoint] || 0) + 1; });
    const kpTop = Object.entries(kpMap).sort((a, b) => b[1] - a[1]).slice(0, 8);

    const weakestMod = modRank[0] ? `${modRank[0][0]}（${modRank[0][1].total} 题）` : "暂无";
    const topReason = reasonRank[0] ? `${reasonRank[0][0]}（${reasonRank[0][1]} 次）` : "暂未标记错因";

    const mdLines = [
      `# 行测复盘周报（${todayBannerText()}）`,
      ``,
      `## 一、本周数据概览`,
      `- 本周新增错题：**${weekAdded.length}** 题（累计 ${state.stats.total} 题）`,
      `- 本周完成复习：**${weekReviewed.length}** 题（整体掌握率 ${state.stats.masteryRate}%）`,
      `- 本周记录套题：**${weekExams.length}** 套（累计套题综合正确率 ${state.stats.overallExamAccuracy ?? "—"}%）`,
      ``,
      `## 二、核心失分画像`,
      `- 最薄弱模块：${weakestMod}`,
      `- 头号失分原因：${topReason}`,
      kpTop.length ? `- 高频薄弱考点：${kpTop.map(([k, v]) => `${k}(${v})`).join("、")}` : `- 高频薄弱考点：暂无`,
      ``,
      `## 三、下周提分行动建议`,
      `1. 优先清空当前 **${state.stats.dueCount}** 道到期复习错题；`,
      modRank[0] ? `2. 针对「${modRank[0][0]}」进行 20 题/天限时专项突破，重点回看「方法速查」对应公式与口诀；` : `2. 坚持每做完一套模考立即一键收录错题并勾选根源错因；`,
      `3. 错题笔记坚持写清「为什么错 + 下次 30 秒怎么切入」。`
    ].join("\n");

    $("#pageRoot").innerHTML = `
      <div class="pro-page-header">
        <div>
          <h1 class="pro-page-title">复盘周报</h1>
          <div class="pro-page-subtitle">自动汇总近 7 天错题收录、复习打卡、套题趋势与核心失分画像</div>
        </div>
        <div class="pro-header-actions">
          <button type="button" class="pro-btn" id="wkCopyMd">📋 复制 Markdown 周报</button>
          <button type="button" class="pro-btn pro-btn-primary" id="wkDownloadMd">⬇ 下载周报 .md</button>
        </div>
      </div>

      <div class="pro-kpi-grid">
        <div class="pro-kpi-card"><div class="pro-kpi-label">近 7 天新增错题</div><div class="pro-kpi-value"><b>${weekAdded.length}</b><span>题</span></div><div class="pro-kpi-sub">错题本累计 ${state.stats.total} 题</div></div>
        <div class="pro-kpi-card is-highlight"><div class="pro-kpi-label">近 7 天完成复习</div><div class="pro-kpi-value"><b>${weekReviewed.length}</b><span>题</span></div><div class="pro-kpi-sub">当前掌握率 ${state.stats.masteryRate}%</div></div>
        <div class="pro-kpi-card"><div class="pro-kpi-label">近 7 天套题数</div><div class="pro-kpi-value"><b>${weekExams.length}</b><span>套</span></div><div class="pro-kpi-sub">累计 ${state.stats.examCount} 套</div></div>
        <div class="pro-kpi-card"><div class="pro-kpi-label">重点攻坚模块</div><div class="pro-kpi-value"><b style="font-size:19px;">${modRank[0] ? escapeHtml(modRank[0][0]) : "—"}</b></div><div class="pro-kpi-sub">${weakestMod}</div></div>
      </div>

      <div class="pro-grid-2">
        <section class="pro-card">
          <div class="pro-card-head"><span class="pro-card-title">高频薄弱考点 Top 8</span></div>
          ${
            kpTop.length
              ? `<div style="display:flex;flex-wrap:wrap;gap:8px;">${kpTop.map(([k, v]) => `<span class="pro-tag primary">${escapeHtml(k)} · ${v}题</span>`).join("")}</div>`
              : `<div style="color:var(--muted);font-size:13px;">收录粉笔错题或手动填写考点后自动生成。</div>`
          }
        </section>

        <section class="pro-card">
          <div class="pro-card-head"><span class="pro-card-title">下周提分建议</span></div>
          <ul class="pro-method-list">
            <li>优先清空当前 <b>${state.stats.dueCount}</b> 道今日待复习错题，巩固记忆曲线。</li>
            <li>最需加强模块：<b>${escapeHtml(weakestMod)}</b>；首要失分错因：<b>${escapeHtml(topReason)}</b>。</li>
            <li>善用「错题本 → 打印错题卷」生成纯白板练习卷，考前 7 天限时二刷。</li>
          </ul>
        </section>
      </div>

      <section class="pro-card">
        <div class="pro-card-head"><span class="pro-card-title">Markdown 周报预览（可直接贴进 Obsidian / Notion）</span></div>
        <pre style="margin:0;padding:14px 16px;background:#faf9f6;border:1px solid var(--border);border-radius:9px;font-family:ui-monospace,Consolas,monospace;font-size:12.5px;line-height:1.7;white-space:pre-wrap;color:var(--text-2);">${escapeHtml(mdLines)}</pre>
      </section>
    `;

    $("#wkCopyMd").addEventListener("click", () => {
      navigator.clipboard.writeText(mdLines).then(() => showToast("✓ 已复制 Markdown 周报到剪贴板"));
    });
    $("#wkDownloadMd").addEventListener("click", () => {
      downloadFile(`行测复盘周报_${new Date().toISOString().slice(0, 10)}.md`, mdLines, "text/markdown;charset=utf-8");
      showToast("✓ 周报已下载");
    });
  }

  // =========================================================================
  // 7. 数据备份（全量 JSON 备份/合并导入 + 导出 Markdown + 打印卷 + 危险清空）
  // =========================================================================
  function renderBackupPage() {
    $("#pageRoot").innerHTML = `
      <div class="pro-page-header">
        <div>
          <h1 class="pro-page-title">数据备份</h1>
          <div class="pro-page-subtitle">所有错题、截图、笔记、套题成绩与自定义方法均存储在本地 IndexedDB，换电脑前请导出 JSON 备份</div>
        </div>
      </div>

      <div class="pro-grid-2">
        <section class="pro-card">
          <div class="pro-card-head"><span class="pro-card-title">导出与备份</span><span class="pro-card-extra">错题 ${state.mistakes.length} · 套题 ${state.exams.length}</span></div>
          <div style="font-size:13px;color:var(--text-2);line-height:1.65;">
            导出完整 JSON 备份包（包含错题内容、材料、截图、复盘笔记、错因标签、复习排期与全部套题成绩），可用于跨设备迁移或安全归档。
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" class="pro-btn pro-btn-primary" id="bkFullJson">💾 导出全量 JSON 备份</button>
            <button type="button" class="pro-btn" id="bkAllMd">⬇ 导出全部错题 Markdown</button>
            <button type="button" class="pro-btn" id="bkAllPrint">🖨 打印全部错题卷</button>
          </div>
        </section>

        <section class="pro-card">
          <div class="pro-card-head"><span class="pro-card-title">恢复与合并导入</span></div>
          <div style="font-size:13px;color:var(--text-2);line-height:1.65;">
            从之前导出的 JSON 备份恢复数据。默认采用「智能合并模式」，自动按题目 ID 去重，不会丢失当前已有笔记。
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button type="button" class="pro-btn pro-btn-soft" id="bkImportMerge">📥 导入 JSON（智能合并）</button>
            <button type="button" class="pro-btn pro-btn-danger" id="bkClearDanger">🗑 清空全部错题与套题</button>
          </div>
        </section>
      </div>
    `;

    $("#bkFullJson").addEventListener("click", async () => {
      const data = await MistakeDB.exportAllData();
      downloadFile(`行测复盘全量备份_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json;charset=utf-8");
      showToast("✓ 全量 JSON 备份已下载");
    });
    $("#bkAllMd").addEventListener("click", () => exportMarkdown(state.mistakes));
    $("#bkAllPrint").addEventListener("click", () => printMistakes(state.mistakes));
    $("#bkImportMerge").addEventListener("click", () => $("#hiddenJsonFile").click());
    $("#bkClearDanger").addEventListener("click", async () => {
      if (!confirm("高危操作：确定清空全部错题和套题成绩吗？强烈建议先导出 JSON 备份！")) return;
      await MistakeDB.clearAllMistakes();
      await MistakeDB.clearAllExams();
      state.checkedIds.clear();
      state.reviewQueue = [];
      notifyBadge();
      await loadAllData();
      renderBackupPage();
      showToast("已清空全部本地数据");
    });
  }

  // =========================================================================
  // 8. 方法速查（内置行测五大模块高频公式口诀 + 支持自定义新增卡片）
  // =========================================================================
  function renderMethodsPage() {
    const allMethods = [...state.customMethods, ...(window.XINGCE_BUILTIN_METHODS || [])];
    const kw = state.methodSearch.trim().toLowerCase();
    const list = allMethods.filter((m) => {
      if (state.methodModule !== "ALL" && m.module !== state.methodModule) return false;
      if (kw) {
        const hay = `${m.module} ${m.title} ${m.summary} ${(m.points || []).join(" ")}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    $("#pageRoot").innerHTML = `
      <div class="pro-page-header">
        <div>
          <h1 class="pro-page-title">方法速查</h1>
          <div class="pro-page-subtitle">内置行测高频秒杀公式、百化分表、图推优先级与言语口诀，支持追加自己的独门总结</div>
        </div>
        <div class="pro-header-actions">
          <button type="button" class="pro-btn pro-btn-primary" id="mdBtnAdd">+ 新增自定义方法</button>
        </div>
      </div>

      <div class="pro-book-toolbar">
        <input id="mdSearch" class="pro-input" style="width:260px;height:32px;" value="${escapeHtml(state.methodSearch)}" placeholder="🔍 搜索公式、口诀、题型（如：百化分、搭桥）..." />
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button type="button" class="pro-btn pro-btn-sm ${state.methodModule === "ALL" ? "pro-btn-primary" : ""}" data-md-mod="ALL">全部</button>
          ${MODULES.map((m) => `<button type="button" class="pro-btn pro-btn-sm ${state.methodModule === m ? "pro-btn-primary" : ""}" data-md-mod="${m}">${m}</button>`).join("")}
        </div>
      </div>

      <div class="pro-method-grid">
        ${list
          .map(
            (m) => `
            <article class="pro-method-card">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span class="pro-tag ${m.custom ? "warn" : "primary"}">${escapeHtml(m.module)}${m.custom ? " · 自定义" : ""}</span>
                ${m.custom ? `<button type="button" class="pro-btn pro-btn-sm pro-btn-danger" data-del-md="${escapeHtml(m.id)}" style="height:24px;padding:0 8px;">删除</button>` : ""}
              </div>
              <div style="font-size:15.5px;font-weight:700;color:var(--text);">${escapeHtml(m.title)}</div>
              ${m.summary ? `<div style="font-size:12.5px;color:var(--muted);margin-top:-4px;">${escapeHtml(m.summary)}</div>` : ""}
              <ul class="pro-method-list">
                ${(m.points || []).map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}
              </ul>
            </article>
          `
          )
          .join("")}
      </div>
    `;

    $("#mdSearch").addEventListener("input", (e) => {
      state.methodSearch = e.target.value;
      renderMethodsPage();
    });
    $("#pageRoot").querySelectorAll("[data-md-mod]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.methodModule = btn.getAttribute("data-md-mod");
        renderMethodsPage();
      });
    });
    $("#mdBtnAdd").addEventListener("click", openMethodModal);
    $("#pageRoot").querySelectorAll("[data-del-md]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await MistakeDB.deleteMethod(btn.getAttribute("data-del-md"));
        await loadAllData();
        renderMethodsPage();
        showToast("已删除自定义方法卡片");
      });
    });
  }

  function openMethodModal() {
    const modal = document.createElement("div");
    modal.className = "pro-modal-backdrop";
    modal.innerHTML = `
      <div class="pro-modal">
        <div class="pro-modal-head">
          <span>新增自定义方法 / 公式卡片</span>
          <button type="button" id="mdClose" style="border:none;background:transparent;font-size:20px;cursor:pointer;">×</button>
        </div>
        <form id="mdForm">
          <div class="pro-modal-body">
            <div class="pro-form-grid">
              <div class="pro-field">
                <label>所属模块</label>
                <select id="mdMod" class="pro-select">${MODULES.map((m) => `<option value="${m}">${m}</option>`).join("")}</select>
              </div>
              <div class="pro-field">
                <label>方法标题 *</label>
                <input id="mdTitle" class="pro-input" required placeholder="例如：混合增长率线段法口诀" />
              </div>
              <div class="pro-field full">
                <label>一句话简介</label>
                <input id="mdSum" class="pro-input" placeholder="适用题型或触发词" />
              </div>
              <div class="pro-field full">
                <label>核心要点（每行一条）*</label>
                <textarea id="mdPts" class="pro-textarea" required placeholder="每行写一条公式、口诀或易错提醒..."></textarea>
              </div>
            </div>
          </div>
          <div class="pro-modal-foot">
            <button type="button" class="pro-btn" id="mdCancel">取消</button>
            <button type="submit" class="pro-btn pro-btn-primary">保存卡片</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelector("#mdClose").addEventListener("click", close);
    modal.querySelector("#mdCancel").addEventListener("click", close);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    modal.querySelector("#mdForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const points = modal.querySelector("#mdPts").value.split(/\n+/).map((s) => s.trim()).filter(Boolean);
      await MistakeDB.upsertMethod({
        module: modal.querySelector("#mdMod").value,
        title: modal.querySelector("#mdTitle").value.trim(),
        summary: modal.querySelector("#mdSum").value.trim(),
        points
      });
      close();
      await loadAllData();
      renderMethodsPage();
      showToast("✓ 已新增自定义方法卡片");
    });
  }

  // =========================================================================
  // 公共导出与打印工具
  // =========================================================================
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportMarkdown(list) {
    if (!list.length) return showToast("没有可导出的错题");
    const lines = [`# 行测错题汇总（共 ${list.length} 题）`, ``, `> 导出时间：${Shared.formatDateShort(Date.now())}`, ``];
    list.forEach((q, i) => {
      const mInfo = Shared.MASTERY_META[Math.max(0, Math.min(3, q.mastery || 0))];
      lines.push(`## ${i + 1}. [${q.module}] ${q.examTitle} · 第 ${q.num || "-"} 题`);
      lines.push(`- 掌握度：${mInfo.label} | 正解：${q.correctKey || "-"} | 原错选：${q.yourKey || "-"}`);
      if (q.errorReasons?.length) lines.push(`- 错因：${q.errorReasons.join("、")}`);
      if (q.keypoint) lines.push(`- 考点：${q.keypoint}`);
      lines.push("");
      if (q.materialText) lines.push(`> 材料：${q.materialText}`, "");
      lines.push(`**题干**：${q.stemText}`, "");
      (q.options || []).forEach((o) => lines.push(`- **${o.key}.** ${o.text || "（图片选项）"}`));
      if (q.userNote) lines.push("", `**复盘笔记**：${q.userNote}`);
      if (q.analysisRawText) lines.push("", `**解析**：${q.analysisRawText}`);
      lines.push("", "---", "");
    });
    downloadFile(`行测错题本_${new Date().toISOString().slice(0, 10)}_${list.length}题.md`, lines.join("\n"), "text/markdown;charset=utf-8");
    showToast(`✓ 已导出 Markdown（${list.length} 题）`);
  }

  function printMistakes(list) {
    if (!list.length) return showToast("没有可打印的错题");
    const includeAns = confirm("打印错题卷是否附带「答案与解析」？\n【确定】= 含答案解析复习卷\n【取消】= 纯白板二刷练习卷");
    $("#printSheet").innerHTML = `
      <h1 style="margin:0 0 6px;font-size:20px;">行测错题专属练习卷（共 ${list.length} 题）</h1>
      <div style="font-size:12px;color:#555;margin-bottom:14px;">生成日期：${todayBannerText()} · ${includeAns ? "含解析版" : "纯刷题版"}</div>
      ${list
        .map(
          (q, idx) => `
          <div class="pro-print-item">
            <div style="font-weight:700;">${idx + 1}. [${escapeHtml(q.module)}] ${escapeHtml(q.examTitle)}（原第 ${q.num || "-"} 题）</div>
            ${q.materialHtml ? `<div style="border-left:3px solid #666;padding-left:10px;margin:6px 0;font-size:12px;">${Shared.normalizeMediaHtml(q.materialHtml)}</div>` : ""}
            <div style="margin:6px 0;">${Shared.normalizeMediaHtml(q.stemHtml || escapeHtml(q.stemText))}</div>
            <div style="margin:6px 0 8px 12px;">${(q.options || []).map((o) => `<div><b>${escapeHtml(o.key)}.</b> ${Shared.normalizeMediaHtml(o.html || escapeHtml(o.text))}</div>`).join("")}</div>
            ${
              includeAns
                ? `<div style="background:#f5f5f5;padding:8px 10px;border-radius:6px;">
                     <div><b>正确答案：</b>${escapeHtml(q.correctKey)} ${q.yourKey ? `（原错选：${escapeHtml(q.yourKey)}）` : ""}</div>
                     ${q.userNote ? `<div><b>笔记：</b>${escapeHtml(q.userNote)}</div>` : ""}
                     <div><b>解析：</b>${q.analysisHasMedia ? Shared.normalizeMediaHtml(q.analysisRawHtml) : escapeHtml(q.analysisRawText)}</div>
                   </div>`
                : ""
            }
          </div>
        `
        )
        .join("")}
    `;
    window.print();
  }

  // =========================================================================
  // 全局事件（导航、Ctrl+V 全局截图录入、备份导入、刷题快捷键）
  // =========================================================================
  function bindGlobalEvents() {
    document.querySelectorAll("#sideMenu .pro-menu-item").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.getAttribute("data-page")));
    });
    document.querySelectorAll("[data-jump-page]").forEach((card) => {
      card.addEventListener("click", () => navigate(card.getAttribute("data-jump-page")));
    });

    // 支持在「总览」或「录入错题」页直接 Ctrl+V 粘贴截图快速录入
    window.addEventListener("paste", (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imgFiles = [];
      for (const it of items) {
        if (it.type && it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) imgFiles.push(f);
        }
      }
      if (!imgFiles.length) return;
      if (state.page !== "add") {
        navigate("add");
      }
      handleImageFiles(imgFiles);
    });

    $("#hiddenJsonFile").addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        const res = await MistakeDB.importBackup(data, "merge");
        notifyBadge();
        await loadAllData();
        renderCurrentPage();
        showToast(`✓ 导入完成：新增错题 ${res.added}，更新 ${res.updated}，套题 ${res.examsImported}`);
      } catch (err) {
        showToast("导入失败：" + (err?.message || err));
      }
    });

    window.addEventListener("keydown", (e) => {
      const tag = (e.target?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Escape") {
        $("#proLightbox")?.remove();
        return;
      }
      if (state.page === "review" && state.reviewQueue.length) {
        if (e.key === "ArrowRight" || e.key.toLowerCase() === "j") { e.preventDefault(); stepReview(1); }
        else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "k") { e.preventDefault(); stepReview(-1); }
        else if (e.key === " ") {
          e.preventDefault();
          if (!state.reviewMasked) { state.reviewMasked = true; state.reviewRevealed = false; }
          else state.reviewRevealed = !state.reviewRevealed;
          renderReviewPage();
        } else if (["1", "2", "3", "4"].includes(e.key)) {
          const curId = state.reviewQueue[state.reviewIdx];
          const q = state.mistakes.find((x) => x.id === curId);
          if (q) rateReviewItem(q, Number(e.key) - 1);
        }
      }
    });
  }

  function resolveHashPage() {
    const h = (location.hash || "").replace("#", "").toLowerCase();
    const map = {
      overview: "overview",
      add: "add",
      book: "book",
      exams: "exams",
      review: "review",
      practice: "review",
      due: "review",
      weekly: "weekly",
      stats: "weekly",
      backup: "backup",
      methods: "methods"
    };
    return map[h] || "overview";
  }

  async function init() {
    bindGlobalEvents();
    await loadAllData();
    navigate(resolveHashPage());
  }

  init();
})();
