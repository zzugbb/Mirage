import { useLayoutEffect, useRef, type RefObject } from "react";
import {
  capacitySource,
  capacityStatus,
  spaceRows,
  type RackUnitRange,
  type roomRackCapacity,
} from "../rack-space";
import { spaceRangeLabel } from "../space-inspection";
import { clearSearchOnEscape } from "../search-keyboard";

function candidateCountLabel(
  rack: ReturnType<typeof roomRackCapacity>[number],
) {
  return `${rack.candidates.length} 个可选起点${rack.hasOverlappingCandidates ? "，重叠项择一" : ""}`;
}

export function RoomSpaceComparison({
  comparison,
  size,
  rowId,
  query,
  expandedId,
  range,
  onStart,
  restoreFocus,
  onRestored,
  selected,
  scroll,
  visible,
  onSize,
  onRow,
  onQuery,
  onExpand,
  onInspect,
  ready,
  returning,
}: {
  comparison: ReturnType<typeof roomRackCapacity>;
  size: number;
  rowId: string;
  query: string;
  expandedId: string | null;
  range: RackUnitRange | null;
  onStart: (start: number) => void;
  restoreFocus: boolean;
  onRestored: () => void;
  selected: string;
  scroll: RefObject<number>;
  visible: boolean;
  onSize: (size: number) => void;
  onRow: (rowId: string) => void;
  onQuery: (query: string) => void;
  onExpand: (id: string | null) => void;
  onInspect: (range: RackUnitRange) => void;
  ready: boolean;
  returning: boolean;
}) {
  const container = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const entry = useRef<HTMLButtonElement>(null);
  const clear = () => {
    onQuery("");
    search.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (visible && container.current)
      container.current.scrollTop = scroll.current;
  }, [scroll, visible]);
  useLayoutEffect(() => {
    const panel = container.current;
    const target = entry.current ?? search.current;
    if (
      !restoreFocus ||
      !visible ||
      (!ready && !returning) ||
      !panel ||
      !target
    )
      return;
    panel.scrollTop = scroll.current;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
    onRestored();
  }, [restoreFocus, visible, ready, returning, scroll, onRestored]);
  const matching = comparison.filter((rack) => rack.candidates.length).length;
  const singleRack = comparison.length === 1 ? comparison[0] : null;
  return (
    <section
      ref={container}
      className="rack-space-inspector room-space-comparison"
      aria-label="机房 U 位容量核对"
      onScroll={(e) => {
        if (visible) scroll.current = e.currentTarget.scrollTop;
      }}
      onFocusCapture={(e) => {
        if (e.target.matches(":focus-visible"))
          e.target.scrollIntoView({ block: "nearest" });
      }}
    >
      <header>
        <strong>U 位容量核对</strong>
        <p className="rack-space-note">{capacitySource} · 只读</p>
      </header>
      <div className="study-search capacity-search">
        <span aria-hidden="true">⌕</span>
        <input
          ref={search}
          aria-label="查找机柜容量"
          placeholder="机柜编号，如 B03"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(event) => clearSearchOnEscape(event, clear)}
        />
        {query && (
          <button type="button" aria-label="清除机柜容量查找" onClick={clear}>
            ×
          </button>
        )}
      </div>
      <div className="room-space-filters">
        <label>
          设备高度
          <select
            aria-label="对照设备U高度"
            value={size}
            onChange={(e) => onSize(Number(e.target.value))}
          >
            {[1, 2, 4].map((n) => (
              <option key={n} value={n}>
                {n}U
              </option>
            ))}
          </select>
        </label>
        <label>
          柜排
          <select
            aria-label="空间对照柜排"
            value={rowId}
            onChange={(e) => onRow(e.target.value)}
          >
            <option value="all">全部</option>
            {spaceRows.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p role="status">
        {singleRack ? (
          <>
            {singleRack.rack.name} ·{" "}
            {singleRack.candidates.length
              ? candidateCountLabel(singleRack)
              : `0 个连续 ${size}U 候选`}
          </>
        ) : comparison.length ? (
          `${comparison.length} 柜中有 ${matching} 柜匹配连续 ${size}U`
        ) : (
          "没有匹配机柜，可调整查找或柜排。"
        )}
      </p>
      <div className="room-space-key" aria-label="U 位容量图例">
        {Object.entries(capacityStatus).map(([status, label]) => (
          <span key={status}>
            <i data-capacity={status} />
            {label}
          </span>
        ))}
      </div>
      {comparison.map((rack) => {
        const id = rack.rack.id;
        const expanded = expandedId === id;
        const current = expanded && range?.rackId === id ? range : null;
        const hasCandidates = rack.candidates.length > 0;
        const unknownRange = hasCandidates
          ? null
          : (current ?? rack.unknown[0]);
        return (
          <article
            key={id}
            className="room-space-rack"
            data-selected={selected === id}
          >
            <button
              className="room-space-heading"
              aria-expanded={expanded}
              aria-controls={expanded ? `space-${id}` : undefined}
              onClick={() => onExpand(expanded ? null : id)}
            >
              <strong>{rack.rack.name}</strong>
              <span>
                {singleRack
                  ? ""
                  : hasCandidates
                    ? candidateCountLabel(rack)
                    : "无匹配候选"}{" "}
                {expanded ? "−" : "+"}
              </span>
            </button>
            <div
              className="room-space-strip"
              aria-hidden="true"
              style={{
                gridTemplateColumns: `repeat(${rack.units}, minmax(0, 1fr))`,
              }}
            >
              {rack.segments.map((segment) => (
                <i
                  key={segment.first}
                  data-capacity={segment.status}
                  style={{
                    gridColumn: `${segment.first} / span ${segment.last - segment.first + 1}`,
                  }}
                />
              ))}
              {current && (
                <i
                  className="room-space-mark"
                  style={{
                    gridColumn: `${current.first} / span ${current.last - current.first + 1}`,
                  }}
                />
              )}
            </div>
            <p className="room-space-totals">
              已登记可分配合计 {rack.availableUnits}U / {rack.units}U
            </p>
            {expanded && (
              <div id={`space-${id}`} className="room-space-options">
                {hasCandidates && current ? (
                  <>
                    <label>
                      候选范围
                      <select
                        value={current.first}
                        onChange={(e) => onStart(Number(e.target.value))}
                      >
                        {rack.candidates.map((candidate) => (
                          <option key={candidate.first} value={candidate.first}>
                            {spaceRangeLabel(candidate)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <small>候选内的 U 位均登记为可分配。</small>
                    <button
                      ref={entry}
                      className="room-space-enter"
                      disabled={!ready && !returning}
                      aria-disabled={returning || undefined}
                      onClick={() => ready && onInspect(current)}
                    >
                      进柜核查 ↗
                    </button>
                  </>
                ) : (
                  <>
                    <div className="room-space-empty">
                      <p>已登记范围内没有连续 {size}U 候选。</p>
                      <small>最长连续可分配 {rack.longestAvailable}U</small>
                      <small>
                        {rack.unknownUnits
                          ? `另有 ${rack.unknownUnits}U 配置未知，待核实。`
                          : "本柜各 U 位的配置状态均已知。"}
                      </small>
                    </div>
                    {unknownRange && (
                      <>
                        <label>
                          配置未知范围
                          <select
                            value={unknownRange.first}
                            onChange={(e) => onStart(Number(e.target.value))}
                          >
                            {rack.unknown.map((segment) => (
                              <option key={segment.first} value={segment.first}>
                                {spaceRangeLabel(segment)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          ref={entry}
                          className="room-space-enter"
                          disabled={!ready && !returning}
                          aria-disabled={returning || undefined}
                          onClick={() => ready && onInspect(unknownRange)}
                        >
                          进柜核对依据 ↗
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </article>
        );
      })}
      <details className="rack-space-boundary">
        <summary>候选计算说明</summary>
        <p>分布条从低 U 到高 U，每个候选的全部 U 位均有可分配登记。</p>
      </details>
    </section>
  );
}
