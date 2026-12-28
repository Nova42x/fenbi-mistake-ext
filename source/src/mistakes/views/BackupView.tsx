import { useEffect, useRef, useState } from "react";
import {
  RiCheckLine,
  RiCloudLine,
  RiDatabase2Line,
  RiDeleteBinLine,
  RiDownload2Line,
  RiDownloadCloud2Line,
  RiEyeLine,
  RiEyeOffLine,
  RiFileTextLine,
  RiHistoryLine,
  RiLinkM,
  RiPrinterLine,
  RiRefreshLine,
  RiSaveLine,
  RiUploadCloud2Line,
} from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { StatusDot } from "@/components/base/badges/status-dot";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { AlertDialog } from "@/components/base/modal/modal";
import { Switch } from "@/components/base/switch/switch";
import { toast } from "@/components/base/toast/toast";
import {
  clearAllExams,
  clearAllMistakes,
  exportAllData,
  importBackup,
  notifyBadge,
} from "@/lib/db";
import { downloadFile } from "@/lib/shared";
import type { ExamRecord, MistakeRecord } from "@/lib/types";
import {
  DEFAULT_WEBDAV_DIR,
  DEFAULT_WEBDAV_URL,
  deleteWebDavBackup,
  downloadBackupFromWebDav,
  formatBackupDate,
  formatFileSize,
  listWebDavBackups,
  loadWebDavConfig,
  saveWebDavConfig,
  testWebDavConnection,
  uploadBackupToWebDav,
  type WebDavBackupFile,
  type WebDavConfig,
} from "@/lib/webdav";

interface BackupViewProps {
  mistakes: MistakeRecord[];
  exams: ExamRecord[];
  onRefresh: () => Promise<void>;
  onExportMarkdown: (items: MistakeRecord[]) => void;
  onPrintSheet: (items: MistakeRecord[]) => void;
}

export function BackupView({
  mistakes,
  exams,
  onRefresh,
  onExportMarkdown,
  onPrintSheet,
}: BackupViewProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [clearOpen, setClearOpen] = useState(false);

  // WebDAV state
  const [davCfg, setDavCfg] = useState<WebDavConfig>(() => loadWebDavConfig());
  const [showPwd, setShowPwd] = useState(false);
  const [testingDav, setTestingDav] = useState(false);
  const [uploadingDav, setUploadingDav] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [restoringUrl, setRestoringUrl] = useState<string | null>(null);
  const [deletingUrl, setDeletingUrl] = useState<string | null>(null);
  const [davStatus, setDavStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [remoteFiles, setRemoteFiles] = useState<WebDavBackupFile[]>([]);
  const [listLoadedOnce, setListLoadedOnce] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState<WebDavBackupFile | null>(null);

  const persistDav = (next: WebDavConfig) => {
    const saved = saveWebDavConfig(next);
    setDavCfg(saved);
    return saved;
  };

  // 若已填密码，打开页面时静默拉取一次云端历史列表
  useEffect(() => {
    if (davCfg.serverUrl && davCfg.password && !listLoadedOnce) {
      setListLoadedOnce(true);
      setLoadingList(true);
      listWebDavBackups(davCfg)
        .then((files) => {
          setRemoteFiles(files);
          setDavStatus({ ok: true, text: `已连接 · 云端共 ${files.length} 份备份` });
        })
        .catch(() => {
          // 首次静默拉取失败不打扰用户，等待手动测试
        })
        .finally(() => setLoadingList(false));
    }
  }, [davCfg, listLoadedOnce]);

  const handleSaveDav = () => {
    const saved = persistDav(davCfg);
    toast.success(`WebDAV 配置已保存（${saved.serverUrl}${saved.remoteDir}）`);
  };

  const handleTestDav = async () => {
    const saved = persistDav(davCfg);
    setTestingDav(true);
    try {
      const res = await testWebDavConnection(saved);
      setDavStatus({ ok: res.ok, text: res.message });
      if (res.ok) {
        toast.success(res.message);
        // 顺手拉取云端备份列表
        setLoadingList(true);
        try {
          const files = await listWebDavBackups(saved);
          setRemoteFiles(files);
          setListLoadedOnce(true);
        } catch {
          // ignore list error if dir doesn't exist yet
        } finally {
          setLoadingList(false);
        }
      } else {
        toast.error(res.message);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setDavStatus({ ok: false, text: msg });
      toast.error(msg);
    } finally {
      setTestingDav(false);
    }
  };

  const handleRefreshRemoteList = async (overrideCfg?: WebDavConfig) => {
    const cfg = overrideCfg || persistDav(davCfg);
    setLoadingList(true);
    try {
      const files = await listWebDavBackups(cfg);
      setRemoteFiles(files);
      setListLoadedOnce(true);
      setDavStatus({ ok: true, text: `已连接 · 云端共 ${files.length} 份备份` });
      if (!overrideCfg) {
        toast.success(`已刷新云端列表（共 ${files.length} 份 JSON 备份）`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setDavStatus({ ok: false, text: msg });
      toast.error(msg);
    } finally {
      setLoadingList(false);
    }
  };

  const handleUploadWebDav = async () => {
    const saved = persistDav(davCfg);
    setUploadingDav(true);
    try {
      const data = await exportAllData();
      const result = await uploadBackupToWebDav(saved, data);
      const updatedCfg = persistDav({
        ...saved,
        lastBackupAt: result.uploadedAt,
        lastBackupFile: result.fileName,
      });
      setDavStatus({
        ok: true,
        text: `备份成功 · ${result.fileName} (${formatFileSize(result.bytes)})`,
      });
      toast.success(
        `已备份至 WebDAV：${result.fileName}（${formatFileSize(result.bytes)}，含 ${mistakes.length} 题 / ${exams.length} 套）`,
      );
      await handleRefreshRemoteList(updatedCfg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setDavStatus({ ok: false, text: msg });
      toast.error(msg);
    } finally {
      setUploadingDav(false);
    }
  };

  const handleRestoreFromWebDav = async (file: WebDavBackupFile, mode: "merge" | "replace") => {
    const saved = persistDav(davCfg);
    setRestoringUrl(file.url);
    try {
      const payload = await downloadBackupFromWebDav(saved, file.url);
      const res = await importBackup(payload, mode);
      notifyBadge();
      await onRefresh();
      toast.success(
        `${mode === "replace" ? "覆盖恢复" : "智能合并"}完成（${file.name}）：新增 ${res.added} 题，更新 ${res.updated} 题，套题 ${res.examsImported} 套`,
      );
    } catch (err) {
      toast.error(`云端恢复失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRestoringUrl(null);
    }
  };

  const handleDeleteRemoteFile = async (file: WebDavBackupFile) => {
    const saved = persistDav(davCfg);
    setDeletingUrl(file.url);
    try {
      await deleteWebDavBackup(saved, file.url);
      setRemoteFiles((prev) => prev.filter((f) => f.url !== file.url));
      toast.success(`已删除云端备份：${file.name}`);
    } catch (err) {
      toast.error(`删除失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDeletingUrl(null);
    }
  };

  const handleExportJson = async () => {
    const data = await exportAllData();
    downloadFile(
      `行测复盘全量备份_${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(data, null, 2),
      "application/json;charset=utf-8",
    );
    toast.success("全量 JSON 备份已下载");
  };

  const handleImportFile = async (file: File) => {
    try {
      const payload = JSON.parse(await file.text());
      const res = await importBackup(payload, "merge");
      notifyBadge();
      await onRefresh();
      toast.success(`导入完成：新增 ${res.added} 题，更新 ${res.updated} 题，套题 ${res.examsImported} 套`);
    } catch (err) {
      toast.error(`导入失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div className="flex flex-col gap-6 max-w-5xl">
      <header className="flex flex-col gap-1">
        <h1 className="text-title-1-semibold text-text-primary">数据备份与迁移</h1>
        <p className="text-body-regular text-text-secondary">
          支持 WebDAV 云端跨设备同步备份，以及本地 JSON / Markdown 归档导出
        </p>
      </header>

      {/* WebDAV Cloud Backup Section */}
      <section className="flex flex-col gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-300">
              <RiCloudLine className="size-5" />
            </div>
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-headline-semibold text-text-primary">WebDAV 云端备份与同步</h2>
                <Chip color="blue" variant="caption">
                  通用 WebDAV 协议
                </Chip>
              </div>
              <p className="text-caption-1-regular text-text-secondary">
                通过扩展后台 Service Worker 直连 WebDAV（免 CORS 限制），支持一键上传快照、多设备智能合并与历史回滚
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {davStatus && (
              <div className="flex items-center gap-1.5 rounded-full border border-separator-border bg-background-secondary-default px-3 py-1">
                <StatusDot color={davStatus.ok ? "green" : "yellow"} />
                <span className="max-w-xs truncate text-caption-1-medium text-text-secondary">
                  {davStatus.text}
                </span>
              </div>
            )}
            {davCfg.lastBackupAt && (
              <Chip color="lime" variant="caption">
                上次备份 {formatBackupDate(davCfg.lastBackupAt)}
              </Chip>
            )}
          </div>
        </div>

        {/* Config Form */}
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <Input
            label="WebDAV 服务地址"
            value={davCfg.serverUrl}
            onChange={(v) => setDavCfg((c) => ({ ...c, serverUrl: v }))}
            placeholder={DEFAULT_WEBDAV_URL}
          />
          <Input
            label="远程备份目录（不存在会自动 MKCOL 创建）"
            value={davCfg.remoteDir}
            onChange={(v) => setDavCfg((c) => ({ ...c, remoteDir: v }))}
            placeholder={DEFAULT_WEBDAV_DIR}
          />
          <Input
            label="用户名（Basic Auth）"
            value={davCfg.username}
            onChange={(v) => setDavCfg((c) => ({ ...c, username: v }))}
            placeholder="输入 WebDAV 用户名"
          />
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Input
                label="密码（仅保存在本机浏览器）"
                type={showPwd ? "text" : "password"}
                value={davCfg.password}
                onChange={(v) => setDavCfg((c) => ({ ...c, password: v }))}
                placeholder="输入 WebDAV 密码"
              />
            </div>
            <Button
              variant="secondary"
              size="medium"
              iconOnly
              leadingIcon={showPwd ? RiEyeOffLine : RiEyeLine}
              aria-label={showPwd ? "隐藏密码" : "显示密码"}
              onClick={() => setShowPwd((s) => !s)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-separator-border bg-background-secondary-default/55 px-4 py-3">
          <Switch
            size="sm"
            isSelected={davCfg.overwriteLatest}
            onChange={(checked) => {
              const next = { ...davCfg, overwriteLatest: checked };
              persistDav(next);
            }}
          >
            <span className="text-body-2-regular text-text-primary">
              覆盖式单文件模式（仅维护 <code className="rounded bg-background-primary-default px-1 py-0.5 text-xs">fenbi-mistakes-latest.json</code>，关闭则按时间戳保留多份历史快照）
            </span>
          </Switch>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiLinkM}
              disabled={testingDav}
              onClick={handleTestDav}
            >
              {testingDav ? "测试连接中..." : "测试连接"}
            </Button>
            <Button variant="secondary" size="small" leadingIcon={RiSaveLine} onClick={handleSaveDav}>
              保存配置
            </Button>
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiRefreshLine}
              disabled={loadingList}
              onClick={() => handleRefreshRemoteList()}
            >
              {loadingList ? "读取中..." : "刷新云端列表"}
            </Button>
          </div>

          <Button
            variant="primary"
            size="small"
            leadingIcon={RiUploadCloud2Line}
            disabled={uploadingDav}
            onClick={handleUploadWebDav}
          >
            {uploadingDav
              ? "正在上传备份..."
              : `立即备份到 WebDAV（${mistakes.length} 题 / ${exams.length} 套）`}
          </Button>
        </div>

        {/* Remote Files History List */}
        <div className="flex flex-col gap-2.5 border-t border-separator-border pt-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <RiHistoryLine className="size-4 text-text-secondary" />
              <span className="text-body-2-semibold text-text-primary">
                云端历史备份（{remoteFiles.length} 份）
              </span>
            </div>
            <span className="text-caption-1-regular text-text-tertiary">
              目标路径：{davCfg.serverUrl ? `${davCfg.serverUrl}${davCfg.remoteDir}` : "尚未配置服务地址"}
            </span>
          </div>

          {remoteFiles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-separator-border bg-background-secondary-default/40 px-4 py-5 text-center text-caption-1-regular text-text-tertiary">
              {listLoadedOnce
                ? "当前远程目录暂无 JSON 备份文件，点击右上角「立即备份到 WebDAV」即可创建首份云端快照。"
                : "填写 WebDAV 密码后点击「测试连接」或「刷新云端列表」查看历史备份。"}
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-separator-border overflow-hidden rounded-2xl border border-separator-border bg-background-secondary-default/35">
              {remoteFiles.map((file) => {
                const isRestoring = restoringUrl === file.url;
                const isDeleting = deletingUrl === file.url;
                return (
                  <div
                    key={file.url}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-body-2-semibold text-text-primary">
                          {file.name}
                        </span>
                        {file.name === davCfg.lastBackupFile && (
                          <Chip color="lime" variant="caption">
                            <RiCheckLine className="mr-0.5 inline size-3" />
                            最新上传
                          </Chip>
                        )}
                      </div>
                      <span className="text-caption-1-regular text-text-tertiary">
                        {formatFileSize(file.size)} · 更新于{" "}
                        {formatBackupDate(file.lastModifiedMs, file.lastModified)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        variant="secondary"
                        size="xs"
                        leadingIcon={RiDownloadCloud2Line}
                        disabled={Boolean(restoringUrl) || isDeleting}
                        onClick={() => handleRestoreFromWebDav(file, "merge")}
                      >
                        {isRestoring ? "恢复中..." : "智能合并恢复"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        disabled={Boolean(restoringUrl) || isDeleting}
                        onClick={() => setReplaceTarget(file)}
                      >
                        覆盖恢复
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        iconOnly
                        leadingIcon={RiDeleteBinLine}
                        aria-label={`删除 ${file.name}`}
                        disabled={Boolean(restoringUrl) || isDeleting}
                        onClick={() => handleDeleteRemoteFile(file)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Local Export & Restore Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Export Card */}
        <section className="flex flex-col justify-between gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-card">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex size-10 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-950/60 dark:text-accent-300">
                  <RiDatabase2Line className="size-5" />
                </div>
                <h2 className="text-headline-semibold text-text-primary">本地导出与归档</h2>
              </div>
              <Chip color="blue" variant="caption">
                错题 {mistakes.length} · 套题 {exams.length}
              </Chip>
            </div>
            <p className="text-body-2-regular text-text-secondary leading-relaxed">
              导出完整 JSON 备份包（包含错题内容、材料、截图、复盘笔记、错因标签、复习排期与套题成绩），可用于离线归档或打印。
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="primary" leadingIcon={RiDownload2Line} onClick={handleExportJson}>
              导出全量 JSON
            </Button>
            <Button variant="secondary" leadingIcon={RiFileTextLine} onClick={() => onExportMarkdown(mistakes)}>
              导出 Markdown
            </Button>
            <Button variant="secondary" leadingIcon={RiPrinterLine} onClick={() => onPrintSheet(mistakes)}>
              打印全部错题
            </Button>
          </div>
        </section>

        {/* Restore Card */}
        <section className="flex flex-col justify-between gap-5 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-card">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-10 items-center justify-center rounded-xl bg-status-lime-background text-status-lime-text">
                <RiUploadCloud2Line className="size-5" />
              </div>
              <h2 className="text-headline-semibold text-text-primary">本地恢复与清理</h2>
            </div>
            <p className="text-body-2-regular text-text-secondary leading-relaxed">
              从本地 JSON 备份恢复数据。默认采用「智能合并模式」，按题目 ID 自动去重，完整保留你当前已写好的复盘笔记。
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              leadingIcon={RiUploadCloud2Line}
              onClick={() => fileRef.current?.click()}
            >
              选择 JSON 智能合并导入
            </Button>
            <Button
              variant="danger"
              leadingIcon={RiDeleteBinLine}
              onClick={() => setClearOpen(true)}
            >
              清空全部本地数据
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) handleImportFile(file);
              }}
            />
          </div>
        </section>
      </div>

      {/* Confirm Overwrite Restore from WebDAV */}
      <AlertDialog
        isOpen={Boolean(replaceTarget)}
        onOpenChange={(open) => {
          if (!open) setReplaceTarget(null);
        }}
        title="确认覆盖本地数据？"
        description={
          replaceTarget
            ? `将清空当前本地全部错题与套题，并完全替换为云端快照「${replaceTarget.name}」中的数据。如只想增量补全，请取消后点击「智能合并恢复」。`
            : ""
        }
        confirmLabel="确认覆盖恢复"
        cancelLabel="取消"
        onConfirm={async () => {
          if (!replaceTarget) return;
          const target = replaceTarget;
          setReplaceTarget(null);
          await handleRestoreFromWebDav(target, "replace");
        }}
      />

      {/* Confirm Clear All */}
      <AlertDialog
        isOpen={clearOpen}
        onOpenChange={setClearOpen}
        title="高危操作：清空全部数据"
        description="确定永久清空所有错题、复盘笔记和套题成绩吗？强烈建议先备份到 WebDAV 或点击「导出全量 JSON」留存备份。"
        confirmLabel="确认清空"
        cancelLabel="取消"
        onConfirm={async () => {
          await clearAllMistakes();
          await clearAllExams();
          notifyBadge();
          await onRefresh();
          toast.success("已清空全部本地错题与套题数据");
        }}
      />
    </div>
  );
}
