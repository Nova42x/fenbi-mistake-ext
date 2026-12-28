(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);

  function setMsg(text, isErr = false) {
    const el = $("#popupMsg");
    el.textContent = text;
    el.className = isErr ? "msg err" : "msg";
  }

  async function loadStats() {
    const resp = await chrome.runtime.sendMessage({ type: "GET_STATS" });
    if (resp?.ok && resp.stats) {
      $("#kDue").textContent = resp.stats.dueCount;
      $("#kTotal").textContent = resp.stats.total;
      $("#kRate").textContent = `${resp.stats.masteryRate || 0}%`;
    }
  }

  async function detectActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !/^https:\/\/spa\.fenbi\.com\/ti\/exam\/solution\//.test(tab.url || "")) {
      $("#pageStatus").textContent = "打开粉笔解析页（spa.fenbi.com/ti/exam/solution/*）即可一键收集整卷错题与套题成绩。";
      $("#btnCollectExam").disabled = true;
      return null;
    }
    try {
      const resp = await chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_STATUS" });
      if (resp?.ok) {
        $("#pageStatus").textContent = `当前试卷：${resp.examTitle}（检测到 ${resp.wrongCount} 道错题）`;
        $("#btnCollectExam").disabled = resp.wrongCount === 0;
        return tab.id;
      }
    } catch (_) {
      $("#pageStatus").textContent = "检测到粉笔解析页，请先刷新该页面一次以激活采集。";
    }
    return tab.id;
  }

  function openPage(hash) {
    chrome.runtime.sendMessage({ type: "OPEN_MISTAKE_BOOK", hash });
    window.close();
  }

  async function init() {
    await loadStats();
    const activeTabId = await detectActiveTab();

    $("#btnCollectExam").addEventListener("click", async () => {
      if (!activeTabId) return;
      $("#btnCollectExam").disabled = true;
      setMsg("正在收录错题并同步套题成绩...");
      try {
        const resp = await chrome.tabs.sendMessage(activeTabId, { type: "COLLECT_CURRENT_EXAM" });
        if (resp?.ok) {
          setMsg(`✓ 新增 ${resp.added} 错题，已同步套题成绩（共 ${resp.total} 题）`);
          await loadStats();
        } else {
          setMsg(resp?.error || "收录失败，请刷新粉笔页面后重试", true);
        }
      } catch (_) {
        setMsg("请先刷新当前粉笔解析页再点击收录", true);
      } finally {
        $("#btnCollectExam").disabled = false;
      }
    });

    $("#btnOpenOverview").addEventListener("click", () => openPage("#overview"));
    $("#btnOpenReview").addEventListener("click", () => openPage("#review"));
    $("#btnOpenAdd").addEventListener("click", () => openPage("#add"));
    $("#btnOpenExams").addEventListener("click", () => openPage("#exams"));
    $("#btnOpenMethods").addEventListener("click", () => openPage("#methods"));
  }

  init();
})();
