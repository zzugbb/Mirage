import { useLayoutEffect, useRef } from "react";
import type { SliceCheck, SliceDeviceInspection } from "../slice-device";
import type { SpatialReading } from "../spatial";
import { deviceById, rackForDevice } from "../installation";
import { unitLabel } from "../catalog";
import { qualityNames } from "../status";
import { simulationClock } from "../time-comparison";

export function SliceEvidenceDetails({
  observing,
  ready,
  onObserve,
  onRestoreView,
  context,
  check,
  readings,
  time,
  visible,
  onAirflow,
  onMark,
  onPreview,
  onReturn,
  onClose,
}: {
  observing: boolean;
  ready: boolean;
  onObserve: () => void;
  onRestoreView: () => void;
  context: SliceDeviceInspection;
  check: SliceCheck;
  readings: Map<string, SpatialReading>;
  time: number;
  visible: boolean;
  onAirflow?: () => void;
  onMark: (id: string) => void;
  onPreview: (id: string) => void;
  onReturn: () => void;
  onClose: () => void;
}) {
  const evidence = context.evidence;
  const inputs = evidence?.inputs ?? [];
  const used = inputs.filter((input) => (input.share ?? 0) > 0).length;
  const unavailable = inputs.filter(
    (input) => input.temperature === null,
  ).length;
  const secondary = inputs.filter(
    (input) =>
      input.temperature !== null &&
      !input.share &&
      input.id !== evidence?.nearestId,
  );
  const primary = inputs.filter((input) => !secondary.includes(input));
  const section = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const host = section.current;
    const panel = host?.closest<HTMLElement>(".study-inspector");
    if (!visible || !host || !panel) return;
    const heading = panel.querySelector(".study-panel-heading");
    panel.scrollTop +=
      host.getBoundingClientRect().top -
      (heading?.getBoundingClientRect().bottom ??
        panel.getBoundingClientRect().top) -
      8;
    title.current?.focus({ preventScroll: true });
  }, [visible]);

  const renderInput = (input: (typeof inputs)[number]) => {
    const reading = readings.get(input.id);
    const reason =
      input.temperature !== null
        ? input.share === null
          ? "未使用 · 当前位置留白"
          : input.share === 0
            ? "未使用 · 采用重合输入"
            : `计算占比 ${input.share < 0.001 ? "<0.1" : (input.share * 100).toFixed(1)}%`
        : reading?.quality === "valid"
          ? "停机或无进风读数"
          : qualityNames[reading?.quality ?? "missing"];
    return (
      <li key={input.id}>
        <button
          className="slice-evidence-input"
          aria-label={`标记插值输入 ${input.id.toUpperCase()}`}
          aria-pressed={check.sourceId === input.id}
          onClick={() => onMark(input.id)}
        >
          <span>
            <b>{deviceById(input.id)?.name}</b>{" "}
            {input.id === evidence?.nearestId && <em>最近</em>}
            <small>
              {rackForDevice(input.id).name} / {unitLabel(input.id)}
            </small>
          </span>
          <span>
            {input.temperature === null
              ? "—"
              : `${input.temperature.toFixed(1)} °C`}
            <small>{reason}</small>
          </span>
        </button>
        {check.sourceId === input.id && (
          <div className="slice-evidence-input-actions">
            {reading?.quality === "stale" && (
              <small>最后观测 t+{reading.observedAt}s；未用于当前估计。</small>
            )}
            <button
              disabled={
                check.previewId === input.id || check.deviceId === input.id
              }
              onClick={() => onPreview(input.id)}
            >
              {check.deviceId === input.id
                ? "即所查设备"
                : check.previewId === input.id
                  ? "正在预览输入"
                  : "预览输入详情"}
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <section
      ref={section}
      className="slice-evidence-details slice-estimate-evidence"
      aria-label="切片估计依据"
    >
      <header>
        <h3 ref={title} tabIndex={-1}>
          切片估计依据 · {context.name}
        </h3>
        <button aria-label="结束切片估计核对" onClick={onClose}>
          ×
        </button>
      </header>
      <p className="slice-estimate-location">
        {context.location} · 模拟 {simulationClock(time)}
      </p>
      <dl className="slice-estimate-values">
        <div>
          <dt>柜前切片估计</dt>
          <dd>
            {context.estimate === null
              ? "无有效估计"
              : "约 " + context.estimate.toFixed(1) + " °C"}
          </dd>
        </div>
        <div>
          <dt>设备模拟进风</dt>
          <dd>
            {context.temperature === null
              ? context.unavailable
              : context.temperature.toFixed(1) + " °C"}
          </dd>
        </div>
      </dl>
      <div className="slice-evidence-view">
        <button
          disabled={!ready || !context.point}
          aria-pressed={observing}
          onClick={onObserve}
        >
          观察估计位置
        </button>
        {observing && (
          <button disabled={!ready} onClick={onRestoreView}>
            返回核对前视角
          </button>
        )}
        {onAirflow && (
          <button disabled={!ready} onClick={onAirflow}>
            查看代表气流 ↗
          </button>
        )}
      </div>
      <p className="slice-estimate-explanation">
        {!evidence
          ? context.explanation
          : evidence.reason === "outside"
            ? "该位置超出局部插值范围，切片留白。"
            : evidence.reason === "nearest-unavailable"
              ? "最近的输入无当前值，该位置留白。"
              : evidence.reason === "exact"
                ? "该位置与最近输入重合，直接采用该读数。"
                : "该位置按距离加权附近有效输入。"}
      </p>
      {evidence && inputs.length > 0 && (
        <div className="slice-estimate-inputs">
          <h4>
            附近输入 <span>{inputs.length} 项</span>
          </h4>
          <p>
            参与估计 {used} 项 · 无当前值 {unavailable} 项
          </p>
          <ol aria-label="参与估计、最近或无当前值的输入">
            {primary.map(renderInput)}
          </ol>
          {secondary.length > 0 && (
            <details
              open={
                secondary.some((input) => input.id === check.sourceId) ||
                undefined
              }
            >
              <summary>其他有效输入 · {secondary.length} 项未参与</summary>
              <ol aria-label="其他有效输入">{secondary.map(renderInput)}</ol>
            </details>
          )}
        </div>
      )}
      <details className="slice-estimate-notes">
        <summary>位置与计算说明</summary>
        {context.point && (
          <p>
            机房坐标 x {context.point[0].toFixed(2)} / y{" "}
            {context.point[1].toFixed(2)} / z {context.point[2].toFixed(2)} m
          </p>
        )}
        <div className="slice-evidence-key">
          <span>□ 估计位置</span>
          <span>○ 有效输入</span>
          <span>× 无当前值</span>
        </div>
        <p>
          标记位于配置代表位置，虚线只对照位置。切片只解释此处的局部估计，计算占比仅用于插值。核对期间暂收气流。
        </p>
      </details>
      <button className="slice-estimate-return" onClick={onReturn}>
        ← 返回原设备对照
      </button>
    </section>
  );
}
