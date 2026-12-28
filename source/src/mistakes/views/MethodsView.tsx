import { useMemo, useState } from "react";
import { Clipboard, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { deleteMethod, upsertMethod } from "@/lib/db";
import { XINGCE_BUILTIN_METHODS } from "@/lib/methods-data";
import { MODULES } from "@/lib/shared";
import type { MethodCard } from "@/lib/types";

interface MethodsViewProps {
  customMethods: MethodCard[];
  onRefresh: () => Promise<void>;
}

export function MethodsView({ customMethods, onRefresh }: MethodsViewProps) {
  const [search, setSearch] = useState("");
  const [activeMod, setActiveMod] = useState<string>("ALL");
  const [modalOpen, setModalOpen] = useState(false);

  const [mMod, setMMod] = useState<string>("资料分析");
  const [mTitle, setMTitle] = useState("");
  const [mSummary, setMSummary] = useState("");
  const [mPoints, setMPoints] = useState("");

  const allMethods = useMemo(
    () => [...customMethods, ...XINGCE_BUILTIN_METHODS],
    [customMethods],
  );

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return allMethods.filter((m) => {
      if (activeMod !== "ALL" && m.module !== activeMod) return false;
      if (kw) {
        const hay = `${m.module} ${m.title} ${m.summary} ${(m.points || []).join(" ")}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [allMethods, activeMod, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim() || !mPoints.trim()) {
      toast.error("请填写方法标题与核心要点");
      return;
    }
    const points = mPoints.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    await upsertMethod({
      module: mMod,
      title: mTitle.trim(),
      summary: mSummary.trim(),
      points,
    });
    await onRefresh();
    toast.success("已新增自定义方法卡片");
    setMTitle("");
    setMSummary("");
    setMPoints("");
    setModalOpen(false);
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">方法速查</h1>
          <p className="text-sm text-muted-foreground">
            内置行测高频秒杀公式、百化分表、图推优先级与言语口诀，支持追加个人总结
          </p>
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="size-4" /> 新增自定义方法
        </Button>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={activeMod} onValueChange={setActiveMod}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="ALL" className="text-xs">全部 ({allMethods.length})</TabsTrigger>
            {MODULES.map((m) => (
              <TabsTrigger key={m} value={m} className="text-xs">
                {m} ({allMethods.filter((x) => x.module === m).length})
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="relative w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索公式、口诀、题型..."
            className="h-8 ps-8 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((card) => (
          <Card key={card.id}>
            <CardHeader>
              <div className="mb-1">
                <Badge variant={card.custom ? "default" : "secondary"}>
                  {card.module}
                  {card.custom ? " · 自定义" : ""}
                </Badge>
              </div>
              <CardTitle className="text-base">{card.title}</CardTitle>
              {card.summary && <CardDescription>{card.summary}</CardDescription>}
              <CardAction className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  onClick={() => {
                    const txt = `${card.title}\n${(card.points || []).map((p) => `- ${p}`).join("\n")}`;
                    navigator.clipboard.writeText(txt).then(() => toast.success("已复制卡片要点"));
                  }}
                >
                  <Clipboard className="size-3.5" />
                </Button>
                {card.custom && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    onClick={async () => {
                      await deleteMethod(card.id);
                      await onRefresh();
                      toast.success("已删除自定义方法卡片");
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </CardAction>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground list-disc ps-4 leading-relaxed">
                {(card.points || []).map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <form onSubmit={handleSave} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>新增自定义方法 / 公式卡片</DialogTitle>
              <DialogDescription>保存在本地，随时按模块与关键词检索</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label>所属模块</Label>
                <Select value={mMod} onValueChange={setMMod}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MODULES.map((m) => (
                      <SelectItem key={m} value={m}>{m}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="md-title">方法标题 *</Label>
                <Input id="md-title" required value={mTitle} onChange={(e) => setMTitle(e.target.value)} placeholder="混合增长率线段法口诀" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="md-sum">一句话简介</Label>
                <Input id="md-sum" value={mSummary} onChange={(e) => setMSummary(e.target.value)} placeholder="适用题型或高频触发词" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="md-pts">核心要点（每行一条）*</Label>
                <Textarea id="md-pts" required rows={4} value={mPoints} onChange={(e) => setMPoints(e.target.value)} placeholder="每行一条公式或避坑提醒..." />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>取消</Button>
              <Button type="submit">保存卡片</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
