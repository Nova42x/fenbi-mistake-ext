import { useEffect, useRef, useState } from "react";
import {
  Check,
  Cloud,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  Eye,
  EyeOff,
  FileText,
  History,
  Link2,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
          // 首次静默拉取失败不打扰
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
        setLoadingList(true);
        try {
          const files = await listWebDavBackups(saved);
          setRemoteFiles(files);
          setListLoadedOnce(true);
        } catch {
          // ignore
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

  const handleImport = async (file: File) => {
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
    <div className="flex max-w-5xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">数据备份与迁移</h1>
        <p className="text-sm text-muted-foreground">
          支持 WebDAV 云端跨设备同步备份，以及本地 JSON / Markdown 导出归档
        </p>
      </header>

      {/* WebDAV Cloud Backup Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <Cloud className="size-4" /> WebDAV 云端备份与同步
            <Badge variant="secondary">通用 WebDAV 协议</Badge>
          </CardTitle>
          <CardDescription>
            经由扩展后台 Service Worker 直连 WebDAV（免 CORS 限制），支持上传云端快照、多设备智能合并与历史回滚。
          </CardDescription>
          <CardAction className="flex flex-wrap items-center gap-2">
            {davStatus && (
              <Badge variant={davStatus.ok ? "secondary" : "destructive"} className="max-w-xs truncate">
                {davStatus.text}
              </Badge>
            )}
            {davCfg.lastBackupAt && (
              <Badge variant="outline">上次备份 {formatBackupDate(davCfg.lastBackupAt)}</Badge>
            )}
          </CardAction>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="dav-url">WebDAV 服务地址</Label>
              <Input
                id="dav-url"
                value={davCfg.serverUrl}
                onChange={(e) => setDavCfg((c) => ({ ...c, serverUrl: e.target.value }))}
                placeholder={DEFAULT_WEBDAV_URL}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="dav-dir">远程备份目录（不存在会自动创建）</Label>
              <Input
                id="dav-dir"
                value={davCfg.remoteDir}
                onChange={(e) => setDavCfg((c) => ({ ...c, remoteDir: e.target.value }))}
                placeholder={DEFAULT_WEBDAV_DIR}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="dav-user">用户名（Basic Auth）</Label>
              <Input
                id="dav-user"
                value={davCfg.username}
                onChange={(e) => setDavCfg((c) => ({ ...c, username: e.target.value }))}
                placeholder="输入 WebDAV 用户名"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="dav-pwd">密码（仅保存在本机浏览器）</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="dav-pwd"
                  type={showPwd ? "text" : "password"}
                  value={davCfg.password}
                  onChange={(e) => setDavCfg((c) => ({ ...c, password: e.target.value }))}
                  placeholder="输入 WebDAV 密码"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={showPwd ? "隐藏密码" : "显示密码"}
                  onClick={() => setShowPwd((s) => !s)}
                >
                  {showPwd ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </Button>
              </div>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">
            <Checkbox
              checked={davCfg.overwriteLatest}
              onCheckedChange={(checked) => {
                persistDav({ ...davCfg, overwriteLatest: Boolean(checked) });
              }}
            />
            <span>
              覆盖式单文件模式（仅维护{" "}
              <code className="rounded bg-background px-1 py-0.5 text-xs">
                fenbi-mistakes-latest.json
              </code>
              ，关闭则按时间戳保留多份历史快照）
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" disabled={testingDav} onClick={handleTestDav}>
                {testingDav ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Link2 className="size-3.5" />
                )}
                {testingDav ? "测试中..." : "测试连接"}
              </Button>
              <Button variant="outline" size="sm" onClick={handleSaveDav}>
                <Save className="size-3.5" /> 保存配置
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={loadingList}
                onClick={() => handleRefreshRemoteList()}
              >
                <RefreshCw className={`size-3.5 ${loadingList ? "animate-spin" : ""}`} /> 刷新云端列表
              </Button>
            </div>

            <Button size="sm" disabled={uploadingDav} onClick={handleUploadWebDav}>
              {uploadingDav ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <CloudUpload className="size-3.5" />
              )}
              {uploadingDav
                ? "正在上传备份..."
                : `立即备份到 WebDAV（${mistakes.length} 题 / ${exams.length} 套）`}
            </Button>
          </div>

          {/* Remote Files List */}
          <div className="flex flex-col gap-2.5 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                <History className="size-4" /> 云端历史备份（{remoteFiles.length} 份）
              </span>
              <span>
                目标路径：{davCfg.serverUrl ? `${davCfg.serverUrl}${davCfg.remoteDir}` : "尚未配置服务地址"}
              </span>
            </div>

            {remoteFiles.length === 0 ? (
              <div className="rounded-lg border border-dashed bg-muted/30 px-4 py-5 text-center text-xs text-muted-foreground">
                {listLoadedOnce
                  ? "当前远程目录暂无 JSON 备份文件，点击「立即备份到 WebDAV」即可创建首份云端快照。"
                  : "填写 WebDAV 密码后点击「测试连接」或「刷新云端列表」查看历史备份。"}
              </div>
            ) : (
              <div className="divide-y overflow-hidden rounded-lg border bg-muted/20">
                {remoteFiles.map((file) => {
                  const isRestoring = restoringUrl === file.url;
                  const isDeleting = deletingUrl === file.url;
                  return (
                    <div
                      key={file.url}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{file.name}</span>
                          {file.name === davCfg.lastBackupFile && (
                            <Badge variant="secondary" className="gap-1 text-[11px]">
                              <Check className="size-3" /> 最新上传
                            </Badge>
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {formatFileSize(file.size)} · 更新于{" "}
                          {formatBackupDate(file.lastModifiedMs, file.lastModified)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="xs"
                          disabled={Boolean(restoringUrl) || isDeleting}
                          onClick={() => handleRestoreFromWebDav(file, "merge")}
                        >
                          <CloudDownload className="size-3.5" />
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
                          size="icon-xs"
                          aria-label={`删除 ${file.name}`}
                          disabled={Boolean(restoringUrl) || isDeleting}
                          onClick={() => handleDeleteRemoteFile(file)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Local Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="flex flex-col justify-between">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Database className="size-4" /> 本地导出与归档
            </CardTitle>
            <CardDescription>
              导出完整 JSON 备份包，包含错题、材料、截图、复盘笔记与套题成绩。
            </CardDescription>
            <CardAction>
              <Badge variant="secondary">错题 {mistakes.length} · 套题 {exams.length}</Badge>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button size="sm" onClick={handleExportJson}>
              <Download className="size-3.5" /> 导出全量 JSON
            </Button>
            <Button variant="outline" size="sm" onClick={() => onExportMarkdown(mistakes)}>
              <FileText className="size-3.5" /> 导出 Markdown
            </Button>
            <Button variant="outline" size="sm" onClick={() => onPrintSheet(mistakes)}>
              <Printer className="size-3.5" /> 打印全部错题
            </Button>
          </CardContent>
        </Card>

        <Card className="flex flex-col justify-between">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UploadCloud className="size-4" /> 本地恢复与清理
            </CardTitle>
            <CardDescription>
              默认采用「智能合并模式」，按题目 ID 自动去重，不会覆盖当前已写好的复盘笔记。
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <UploadCloud className="size-3.5" /> 导入 JSON（智能合并）
            </Button>
            <Button variant="destructive" size="sm" onClick={() => setClearOpen(true)}>
              <Trash2 className="size-3.5" /> 清空全部本地数据
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) handleImport(file);
              }}
            />
          </CardContent>
        </Card>
      </div>

      {/* Confirm Overwrite Restore */}
      <AlertDialog
        open={Boolean(replaceTarget)}
        onOpenChange={(open) => {
          if (!open) setReplaceTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认覆盖本地数据？</AlertDialogTitle>
            <AlertDialogDescription>
              {replaceTarget
                ? `将清空当前本地全部错题与套题，并完全替换为云端快照「${replaceTarget.name}」中的数据。如只想增量补全，请取消后点击「智能合并恢复」。`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!replaceTarget) return;
                const target = replaceTarget;
                setReplaceTarget(null);
                await handleRestoreFromWebDav(target, "replace");
              }}
            >
              确认覆盖恢复
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm Clear All */}
      <AlertDialog open={clearOpen} onOpenChange={setClearOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>高危操作：清空全部数据</AlertDialogTitle>
            <AlertDialogDescription>
              确定永久清空所有错题、复盘笔记和套题成绩吗？强烈建议先备份到 WebDAV 或导出全量 JSON 留存备份。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                await clearAllMistakes();
                await clearAllExams();
                notifyBadge();
                await onRefresh();
                toast.success("已清空全部本地数据");
              }}
            >
              确认清空
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
