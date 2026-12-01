import { airflowStage } from "../airflow-stage";
import type { AirflowView } from "../airflow-view";
import { useEffect, useRef } from "react";
import type { AirflowSnapshot } from "../airflow";
import { airflowEndpointObject } from "../airflow-inspection";
import { airflowReturnTray } from "../airflow-return-tray";
import { coolingTerminalFace } from "../cooling-terminal-face";

export function AirflowDetails({
  snapshot,
  view,
  selected,
  ready,
  onInspect,
  onDrain,
  onExplained,
  revealRequested,
  onLocate,
  installationInScene,
}: {
  snapshot: AirflowSnapshot;
  view: AirflowView | null;
  selected: string;
  ready: boolean;
  onExplained: () => void;
  revealRequested: "summary" | "endpoint" | "drain" | null;
  onInspect: (view: "terminals" | "terminal-face" | "return-tray") => void;
  onDrain?: () => void;
  onLocate: (id: string) => void;
  installationInScene: boolean;
}) {
  const section = useRef<HTMLElement>(null);
  const drainButton = useRef<HTMLButtonElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!revealRequested) return;
    const target =
      revealRequested === "drain"
        ? drainButton.current
        : revealRequested === "endpoint"
          ? (actionButton.current ?? section.current)
          : section.current;
    if (!target) return;
    target.scrollIntoView({ block: "nearest" });
    target.focus({ preventScroll: true });
    onExplained();
  }, [revealRequested, ready, view, onExplained]);
  const route = snapshot.routes[0];
  if (!route) return null;
  const stage = airflowStage(view);
  const tray = view === "return-tray" ? airflowReturnTray(route) : null;
  const face = view === "terminal-face" ? coolingTerminalFace(route) : null;
  const intake = route.endpoints.find(({ kind }) => kind === "intake");
  const showsDevice = view === "intake" || selected === route.deviceId;
  const title =
    view === "supply"
      ? "柜前送风"
      : view === "intake"
        ? "设备进风"
        : view === "return"
          ? "柜后回风"
          : view === "terminals"
            ? "精密空调送回风"
            : "机房气流";
  const description =
    view === "supply"
      ? "机组向地板下送风，两列格栅分别服务各排柜前。"
      : view === "intake"
        ? "标出所查设备的柜前格栅与安装 U 位。"
        : view === "return"
          ? "各排热风在柜后就近上升，沿室内上部汇向机组。"
          : view === "terminals"
            ? "机组底部送风，顶部回风。"
            : "格栅送风至各排柜前，热风从各排柜后上升回到机组。";
  const inspectTray =
    view === "return" && airflowReturnTray(route).crossings.length > 0;
  const action =
    view === "intake"
      ? {
          name: "定位安装位",
          run: () => onLocate(airflowEndpointObject(route, "intake").id),
        }
      : view === "terminals"
        ? { name: "核对上下风口 ↗", run: () => onInspect("terminal-face") }
        : inspectTray
          ? { name: "核对回风与桥架 ↗", run: () => onInspect("return-tray") }
          : { name: "核对制冷柜送回风 ↗", run: () => onInspect("terminals") };
  const drainAction = onDrain && (
    <button
      ref={drainButton}
      aria-disabled={!ready}
      onClick={() => ready && onDrain()}
    >
      核对同柜排水接合 ↗
    </button>
  );
  return (
    <section
      className="airflow-details slice-evidence-details"
      aria-label="气流路径说明"
      ref={section}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !(event.target instanceof HTMLElement))
          return;
        const disclosure =
          event.target.closest<HTMLDetailsElement>("details[open]");
        if (!disclosure || !event.currentTarget.contains(disclosure)) return;
        disclosure.open = false;
        disclosure.querySelector("summary")?.focus();
        event.stopPropagation();
      }}
    >
      {tray && (
        <div className="airflow-tray-details">
          <strong>回风与桥架 · 配置</strong>
          {tray.crossings.length ? (
            <dl>
              {tray.crossings.map((hit) => (
                <div key={hit.id}>
                  <dt>
                    {hit.fixtureName} · {hit.title}
                  </dt>
                  <dd>
                    {hit.path.y.toFixed(3)} → {hit.bottom.y.toFixed(3)} m
                    <br />
                    高差 {hit.clearance >= 0 ? "+" : "−"}
                    {Math.abs(hit.clearance).toFixed(3)} m
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p>本支路的回风中心线与登记桥架侧梁没有平面交会。</p>
          )}
          <small>
            在平面交点的位置，用侧梁底面标高减去代表回风中心线标高。实际敷设、净距与回风状态待核实。
          </small>
        </div>
      )}
      {face && (
        <div className="airflow-face-details">
          <strong>机组上下风口</strong>
          <dl>
            <div>
              <dt>开口宽 × 深</dt>
              <dd>
                {face.portSize.map((size) => size.toFixed(2)).join(" × ")} m
              </dd>
            </div>
            {face.terminals.map(({ kind, heightAboveFloor }) => (
              <div key={kind}>
                <dt>{kind === "supply" ? "底部送风" : "顶部回风"} · 离地</dt>
                <dd>{Math.abs(heightAboveFloor).toFixed(3)} m</dd>
              </div>
            ))}
            <div>
              <dt>两端标高差</dt>
              <dd>{face.separation.toFixed(3)} m</dd>
            </div>
          </dl>
          {drainAction && (
            <div className="airflow-endpoint-actions">{drainAction}</div>
          )}
          <details className="geometry-basis">
            <summary>量取依据</summary>
            <p>
              虚线围出底部和顶部的开口。离地高度以架空地板顶面{" "}
              {face.floorY.toFixed(4)} m 为基准。
            </p>
          </details>
        </div>
      )}
      {!tray && !face && (
        <>
          <strong>{title}</strong>
          <p>{description}</p>
          {showsDevice && intake && <p>{intake.detail}</p>}
        </>
      )}
      {!face && !(view === "intake" && installationInScene) && (
        <div className="airflow-endpoint-actions">
          <button ref={actionButton} disabled={!ready} onClick={action.run}>
            {action.name}
          </button>
        </div>
      )}
      <details className="airflow-boundary">
        <summary>示意与数据范围</summary>
        <p>
          {stage?.boundary ??
            "箭头示意开放回风，排间混流待实测。冷却输入和设备进风来自模拟。"}
        </p>
      </details>
    </section>
  );
}
