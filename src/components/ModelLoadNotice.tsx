import { useRef, useState } from "react";
import {
  modelAssets,
  type ModelAssetId,
  type ModelLoadState,
} from "../model-loading";

function restoreFocusOnRemoval(notice: HTMLDetailsElement | null) {
  if (!notice) return;
  return () => {
    if (notice.contains(document.activeElement))
      notice
        .closest(".review-scene")
        ?.querySelector<HTMLElement>(".review-scene-tools summary")
        ?.focus({ preventScroll: true });
  };
}

/** 加载状态属于模型资源，不与设备通信、测点质量或告警混用。 */
export function ModelLoadNotice({
  state,
  current,
  onRetry,
  onInteract,
}: {
  state: ModelLoadState;
  current?: ModelAssetId;
  onRetry: (ids: ModelAssetId[]) => void;
  onInteract: () => void;
}) {
  const [open, setOpen] = useState(false);
  const summary = useRef<HTMLElement>(null);
  const visibleAssets = modelAssets.filter(({ id }) =>
    current ? id === current : id === "cooling-01" || id === "power-01",
  );
  const failed = visibleAssets
    .filter(({ id }) => state[id] === "failed")
    .map(({ id }) => id);
  const loading = visibleAssets.filter(
    ({ id }) => state[id] === "loading",
  ).length;
  const requested = visibleAssets.filter(
    ({ id }) => state[id] !== "idle",
  ).length;
  if (!failed.length && !loading && !open) return null;
  const summaryText = current
    ? failed.length
      ? "已用简模 · 精模暂不可用"
      : loading
        ? "简模可用 · 精模加载中"
        : "精模已就绪"
    : failed.length
      ? `${failed.length} 项模型暂不可用`
      : loading
        ? `模型加载中 · ${requested - loading}/${requested}`
        : "已请求模型就绪";
  return (
    <details
      ref={restoreFocusOnRemoval}
      className="review-loading model-load-notice"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onPointerDownCapture={onInteract}
      onKeyDownCapture={onInteract}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.stopPropagation();
          event.preventDefault();
          setOpen(false);
          summary.current?.focus({ preventScroll: true });
        }
      }}
    >
      <summary ref={summary}>{summaryText}</summary>
      <div className="model-load-body">
        {(loading > 0 || failed.length > 0) && (
          <p>
            {current
              ? "设备到位后，简模仍可查看和展开。模拟读数照常显示。"
              : "简模可继续操作，模拟读数照常显示。"}
          </p>
        )}
        <ul>
          {visibleAssets.map(({ id, name }) => (
            <li key={id} data-model-id={id} data-status={state[id]}>
              <span>{name}</span>
              <span>
                {state[id] === "idle"
                  ? "按需加载"
                  : state[id] === "ready"
                    ? "已就绪"
                    : state[id] === "loading"
                      ? "加载中…"
                      : "暂不可用"}
              </span>
            </li>
          ))}
        </ul>
        {failed.length > 0 && (
          <button
            onClick={() => {
              summary.current?.focus({ preventScroll: true });
              onRetry(failed);
            }}
          >
            重试失败模型（{failed.length}）
          </button>
        )}
      </div>
    </details>
  );
}
