import { useMemo, useState } from "react";
import { RiAddLine, RiClipboardLine, RiDeleteBinLine } from "@remixicon/react";
import { Chip } from "@/components/base/badges/chip";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { Modal, ModalBody, ModalFooter, ModalHeader } from "@/components/base/modal/modal";
import { SearchField } from "@/components/base/search-field/search-field";
import { Select, SelectItem } from "@/components/base/select/select";
import { Tab, TabList, Tabs } from "@/components/base/tabs/tabs";
import { Textarea } from "@/components/base/textarea/textarea";
import { toast } from "@/components/base/toast/toast";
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
    const points = mPoints
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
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
          <h1 className="text-title-1-semibold text-text-primary">方法速查</h1>
          <p className="text-body-regular text-text-secondary">
            内置行测高频秒杀公式、百化分表、图推优先级与言语口诀，支持追加个人独门总结
          </p>
        </div>
        <Button variant="primary" leadingIcon={RiAddLine} onClick={() => setModalOpen(true)}>
          新增自定义方法
        </Button>
      </header>

      {/* Search + BoardUI Underline Tabs */}
      <div className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SearchField
            aria-label="搜索公式或口诀"
            placeholder="搜索公式、口诀、题型（如：百化分、搭桥、比重差）..."
            value={search}
            onChange={setSearch}
            className="max-w-md"
          />
          <span className="text-caption-1-medium text-text-tertiary">共 {filtered.length} 张卡片</span>
        </div>

        <Tabs
          selectedKey={activeMod}
          onSelectionChange={(k) => setActiveMod(String(k))}
          className="gap-0"
        >
          <TabList aria-label="按模块筛选方法">
            <Tab id="ALL" count={allMethods.length}>
              全部
            </Tab>
            {MODULES.map((m) => (
              <Tab
                key={m}
                id={m}
                count={allMethods.filter((x) => x.module === m).length}
              >
                {m}
              </Tab>
            ))}
          </TabList>
        </Tabs>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((card) => (
          <article
            key={card.id}
            className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-card transition-shadow hover:shadow-md"
          >
            <div className="flex items-center justify-between gap-2">
              <Chip color={card.custom ? "orange" : "blue"} variant="caption">
                {card.module}
                {card.custom ? " · 自定义" : ""}
              </Chip>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="xs"
                  iconOnly
                  leadingIcon={RiClipboardLine}
                  aria-label="复制要点"
                  onClick={() => {
                    const txt = `${card.title}\n${(card.points || []).map((p) => `- ${p}`).join("\n")}`;
                    navigator.clipboard.writeText(txt).then(() => toast.success("已复制卡片要点"));
                  }}
                />
                {card.custom && (
                  <Button
                    variant="ghost"
                    size="xs"
                    iconOnly
                    leadingIcon={RiDeleteBinLine}
                    aria-label="删除自定义方法"
                    onClick={async () => {
                      await deleteMethod(card.id);
                      await onRefresh();
                      toast.success("已删除自定义方法卡片");
                    }}
                  />
                )}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <h3 className="text-headline-semibold text-text-primary">{card.title}</h3>
              {card.summary && (
                <p className="text-body-2-regular text-text-tertiary">{card.summary}</p>
              )}
            </div>

            <ul className="flex flex-col gap-2 text-body-2-regular text-text-secondary list-disc ps-4 leading-relaxed">
              {(card.points || []).map((pt, i) => (
                <li key={i}>{pt}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      <Modal isOpen={modalOpen} onOpenChange={setModalOpen} size="md">
        {({ close }) => (
          <form onSubmit={handleSave} className="flex min-h-0 flex-col">
            <ModalHeader title="新增自定义方法 / 公式卡片" description="保存在本地，随时速查" />
            <ModalBody>
              <div className="flex flex-col gap-4 py-1">
                <Select
                  label="所属模块"
                  selectedKey={mMod}
                  onSelectionChange={(k) => setMMod(String(k))}
                >
                  {MODULES.map((m) => (
                    <SelectItem key={m} id={m}>
                      {m}
                    </SelectItem>
                  ))}
                </Select>
                <Input
                  label="方法标题 *"
                  value={mTitle}
                  onChange={setMTitle}
                  placeholder="例如：混合增长率线段法口诀"
                  isRequired
                />
                <Input
                  label="一句话简介"
                  value={mSummary}
                  onChange={setMSummary}
                  placeholder="适用题型或高频触发词"
                />
                <Textarea
                  label="核心要点（每行一条）*"
                  value={mPoints}
                  onChange={setMPoints}
                  rows={4}
                  placeholder="每行写一条公式、口诀或避坑提醒..."
                  isRequired
                />
              </div>
            </ModalBody>
            <ModalFooter>
              <Button variant="secondary" type="button" onClick={close}>
                取消
              </Button>
              <Button variant="primary" type="submit">
                保存卡片
              </Button>
            </ModalFooter>
          </form>
        )}
      </Modal>
    </div>
  );
}
