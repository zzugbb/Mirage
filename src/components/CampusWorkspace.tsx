import { useLayoutEffect, useRef, useState } from "react";
import {
  campusById,
  campusChildren,
  campusCoverage,
  campusEquipmentAccess,
  campusFloorPlan,
  campusFreightLift,
  campusPath,
  campusPosition,
  campusRoomId,
  campusSitePlan,
  type CampusNode,
} from "../campus-layout";
import type { SpatialReading } from "../spatial";
import { CampusScene, type CampusCamera } from "./CampusScene";
import { coolingRejection, refrigerantLines } from "../cooling-rejection";

const spaceKinds = {
  campus: "园区",
  building: "建筑",
  floor: "楼层",
  room: "机房",
  support: "辅助区域",
  outdoor: "室外设施",
} as const;

function canEnterSpace({ kind }: CampusNode) {
  return kind === "building" || kind === "floor" || kind === "room";
}

function revealPanelFocus(panel: HTMLElement) {
  const active = document.activeElement;
  if (!active || !panel.clientHeight || !panel.contains(active)) return;
  const heading = panel.querySelector(".study-panel-heading");
  if (!heading || heading.contains(active)) return;

  const focus = active.getBoundingClientRect();
  const top = heading.getBoundingClientRect().bottom + 4;
  const bottom = panel.getBoundingClientRect().bottom - 4;
  if (focus.bottom > bottom) panel.scrollTop += focus.bottom - bottom;
  else if (focus.top < top) panel.scrollTop += focus.top - top;
}

export function CampusWorkspace({
  scopeId,
  readings,
  onEnter,
}: {
  scopeId: string | null;
  readings: ReadonlyMap<string, SpatialReading>;
  onEnter: (id: string) => void;
}) {
  const [selection, setSelection] = useState<Record<string, string>>({});
  const [panel, setPanel] = useState<"resources" | "details">("resources");
  const [showPowerRoute, setShowPowerRoute] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const previousScope = useRef<string | null>(null);
  const panelFocusFrame = useRef(0);
  const scopeFocus = useRef<{ row: HTMLButtonElement | null } | null>(null);
  const cameras = useRef(new Map<string, CampusCamera>());
  const scrollPositions = useRef(new Map<string, number>());
  const root = useRef<HTMLElement>(null);
  const switcher = useRef<HTMLDivElement>(null);
  const detailsSwitch = useRef<HTMLButtonElement>(null);
  const resources = useRef<HTMLElement>(null);
  const resourcesHeading = useRef<HTMLHeadingElement>(null);
  const details = useRef<HTMLElement>(null);
  const evidenceHeading = useRef<HTMLHeadingElement>(null);
  const definition = useRef<HTMLDetailsElement>(null);
  const passageDefinition = useRef<HTMLDetailsElement>(null);
  const powerToggle = useRef<HTMLButtonElement>(null);
  const focusEvidenceFor = useRef<string | null>(null);
  const scope = scopeId ? campusById(scopeId) : undefined;
  const children = scope ? campusChildren(scope.id) : [];
  const choices = scope?.kind === "campus" ? [scope, ...children] : children;
  const selected =
    choices.find((node) => node.id === selection[scope!.id]) ?? children[0];
  const target = selected ?? scope;
  const targetId = target?.id;

  useLayoutEffect(() => {
    const previous = previousScope.current;
    previousScope.current = scopeId;
    if (!scopeId) return;
    const fromChild = campusPath(previous ?? campusRoomId).find(
      ({ parent }) => parent === scopeId,
    );
    setPanel("resources");
    setShowPowerRoute(false);
    if (fromChild)
      setSelection((current) => ({ ...current, [scopeId]: fromChild.id }));
    const row = fromChild
      ? resources.current?.querySelector<HTMLButtonElement>(
          `[data-campus-resource="${fromChild.id}"]`,
        )
      : null;
    scopeFocus.current = { row: row ?? null };
    return () => {
      scopeFocus.current = null;
      cancelAnimationFrame(panelFocusFrame.current);
    };
  }, [scopeId]);

  useLayoutEffect(() => {
    if (!scopeId || !targetId) return;
    const panels = [
      [resources.current, `${scopeId}:resources`],
      [details.current, `${scopeId}:${targetId}`],
    ] as const;
    const cleanup = panels.map(([node, key]) => {
      if (!node) return;
      const remember = () => {
        if (node.clientHeight) scrollPositions.current.set(key, node.scrollTop);
      };
      if (node.clientHeight)
        node.scrollTop = scrollPositions.current.get(key) ?? 0;
      node.addEventListener("scroll", remember);
      return () => node.removeEventListener("scroll", remember);
    });
    return () => cleanup.forEach((remove) => remove?.());
  }, [scopeId, targetId, panel]);

  useLayoutEffect(() => {
    const pending = scopeFocus.current;
    if (!pending || panel !== "resources") return;
    const { row } = pending;
    if (row && row.dataset.campusResource !== targetId) return;
    scopeFocus.current = null;
    // 等资源栏及原选中项就绪，在下一次按键前交还焦点。
    row?.scrollIntoView({ block: "nearest" });
    (row ?? resourcesHeading.current)?.focus({ preventScroll: true });
  }, [scopeId, targetId, panel]);

  useLayoutEffect(() => {
    const next = focusEvidenceFor.current;
    focusEvidenceFor.current = null;
    const heading = evidenceHeading.current;
    if (
      next === targetId &&
      document.activeElement === document.body &&
      heading?.checkVisibility()
    )
      heading.focus({ preventScroll: true });
  }, [scopeId, targetId]);

  useLayoutEffect(() => {
    if (!scopeId || !targetId) return;
    const closeDefinition = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      const active = document.activeElement;
      if (
        active === powerToggle.current &&
        powerToggle.current?.getAttribute("aria-expanded") === "true"
      ) {
        event.preventDefault();
        setShowPowerRoute(false);
        return;
      }
      const passage = passageDefinition.current;
      const usePassage =
        passage?.open &&
        (passage.contains(active) || !definition.current?.open);
      const disclosure = usePassage ? passage : definition.current;
      if (!disclosure?.open || !disclosure.checkVisibility()) return;
      event.preventDefault();
      const key = usePassage ? `passage:${targetId}` : targetId;
      setExpanded((current) => ({ ...current, [key]: false }));
      if (active === document.body || disclosure.contains(active))
        disclosure.querySelector("summary")?.focus();
    };
    // 点击空白画布后焦点可能回到文档，仍先处理当前可见的说明。
    window.addEventListener("keydown", closeDefinition, true);
    return () => window.removeEventListener("keydown", closeDefinition, true);
  }, [scopeId, targetId]);

  useLayoutEffect(() => {
    if (!scopeId) return;
    const narrow = window.matchMedia("(max-width: 1099px)");
    const panels = [resources.current, details.current];
    const observer = new ResizeObserver((entries) => {
      for (const { target } of entries)
        if (target instanceof HTMLElement) revealPanelFocus(target);
    });
    for (const pane of panels) if (pane) observer.observe(pane);
    let resizeFocusFrame = 0;
    let last: Element | null = document.activeElement;
    const remember = (event: FocusEvent) => {
      last = event.target instanceof Element ? event.target : null;
    };
    const changed = () => {
      cancelAnimationFrame(resizeFocusFrame);
      const active = document.activeElement;
      const target = active === document.body ? last : active;
      if (!target || !root.current?.contains(target)) return;
      if (narrow.matches && details.current?.contains(target)) {
        setPanel("details");
      } else if (narrow.matches && resources.current?.contains(target)) {
        setPanel("resources");
      } else if (!narrow.matches && switcher.current?.contains(target)) {
        (target === detailsSwitch.current ? details.current : resources.current)
          ?.querySelector<HTMLElement>("h2")
          ?.focus({ preventScroll: true });
      }
      if (target instanceof HTMLElement && target !== active) {
        resizeFocusFrame = requestAnimationFrame(() => {
          if (
            document.activeElement !== document.body ||
            !target.checkVisibility()
          )
            return;
          target.focus({ preventScroll: true });
          for (const pane of panels) if (pane) revealPanelFocus(pane);
        });
      }
    };
    document.addEventListener("focusin", remember);
    narrow.addEventListener("change", changed);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(resizeFocusFrame);
      document.removeEventListener("focusin", remember);
      narrow.removeEventListener("change", changed);
    };
  }, [scopeId]);

  if (!scope || !target) return null;
  const coverage = campusCoverage(target.id, readings);
  const floorPlan = campusFloorPlan(scope.id);
  const floorArea = floorPlan?.areas.find(({ id }) => id === target.id);
  const sitePlan = campusSitePlan(scope.id);
  const sceneEntry = children.find(canEnterSpace);
  const equipmentAccess =
    sitePlan?.equipmentAccess ??
    campusEquipmentAccess(
      campusPath(scope.id).find(({ kind }) => kind === "building")?.id ?? "",
    );
  const showEquipmentAccess =
    equipmentAccess &&
    [
      scope.kind === "campus" ? scope.id : "",
      equipmentAccess.buildingId,
      equipmentAccess.floorId,
      equipmentAccess.roomId,
      "outdoor-yard",
    ].includes(target.id);
  const freightLift = campusFreightLift(
    scope.kind === "building" ? scope.id : (scope.parent ?? ""),
  );
  const outdoor = sitePlan?.zones.find(({ id }) => id === target.id);
  const passageKey = `passage:${target.id}`;
  const floorChildren =
    target.kind === "floor" ? campusChildren(target.id) : [];
  const choosePanel = (next: "resources" | "details") => {
    const origin = document.activeElement;
    cancelAnimationFrame(panelFocusFrame.current);
    setPanel(next);
    panelFocusFrame.current = requestAnimationFrame(() => {
      if (
        document.activeElement !== origin &&
        document.activeElement !== document.body
      )
        return;
      (next === "resources" ? resources.current : details.current)
        ?.querySelector<HTMLElement>("h2")
        ?.focus({ preventScroll: true });
    });
  };
  const choose = (id: string) => {
    if (id !== target.id) setShowPowerRoute(false);
    setSelection((current) => ({ ...current, [scope.id]: id }));
  };
  const chooseFromScene = (id: string) => {
    const active = document.activeElement;
    if (
      id !== target.id &&
      (active?.closest(".campus-definition") ||
        active === powerToggle.current) &&
      details.current?.contains(active)
    )
      focusEvidenceFor.current = id;
    choose(id);
  };
  const enterFromScene = (id: string) => {
    const child = children.find((node) => node.id === id);
    if (child && canEnterSpace(child)) onEnter(id);
  };
  const position = campusPosition(target.id)!;
  return (
    <main
      className="campus-workspace"
      ref={root}
      data-campus-panel={panel}
      aria-label="园区空间工作区"
    >
      <aside ref={resources} className="campus-resources" aria-label="空间资源">
        <div className="study-panel-heading">
          <h2
            ref={resourcesHeading}
            tabIndex={-1}
            aria-describedby="campus-stage-title"
          >
            {spaceKinds[scope.kind]}资源
          </h2>
        </div>
        <div className="campus-resource-list">
          {choices.map((child) => (
            <div className="campus-resource-row" key={child.id}>
              <button
                type="button"
                className="campus-resource"
                data-campus-resource={child.id}
                aria-pressed={child.id === selected?.id}
                onClick={() => choose(child.id)}
              >
                <strong>
                  {child.id === scope.id ? "园区总览" : child.name}
                </strong>
                <small>
                  {spaceKinds[child.kind]}
                  {child.kind === "room" && " · 可巡检"}
                  {child.kind === "support" && " · 布置"}
                </small>
              </button>
              {canEnterSpace(child) && (
                <div className="study-row-actions">
                  <button
                    type="button"
                    aria-label={`进入${child.name}`}
                    onClick={() => onEnter(child.id)}
                  >
                    进入 <span aria-hidden="true">↗</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </aside>

      <section
        className="campus-stage"
        aria-label="空间场景"
        onPointerDownCapture={(event) => {
          if (
            event.button === 0 &&
            event.target instanceof HTMLCanvasElement &&
            details.current?.contains(document.activeElement)
          )
            event.preventDefault();
        }}
      >
        <CampusScene
          scope={scope}
          selectedId={target.id}
          showPowerRoute={outdoor?.kind === "backup" && showPowerRoute}
          onSelect={chooseFromScene}
          onEnter={enterFromScene}
          cameras={cameras.current}
        />
        <div className="campus-stage-heading">
          <h1 id="campus-stage-title">{scope.name}</h1>
          {sceneEntry ? (
            <span className="campus-entry-hint">
              双击{spaceKinds[sceneEntry.kind]}进入
              {scope.kind === "building" && " · 左侧楼梯和货梯连接两层"}
            </span>
          ) : (
            <span>原创样板 · 米制坐标</span>
          )}
        </div>
        <div
          ref={switcher}
          className="campus-panel-switch"
          role="group"
          aria-label="空间侧栏"
        >
          <button
            aria-pressed={panel === "resources"}
            onClick={() => choosePanel("resources")}
          >
            资源
          </button>
          <button
            ref={detailsSwitch}
            aria-pressed={panel === "details"}
            onClick={() => choosePanel("details")}
          >
            依据
          </button>
        </div>
      </section>

      <aside ref={details} className="campus-inspector" aria-label="空间依据">
        <div className="study-panel-heading">
          <h2 ref={evidenceHeading} tabIndex={-1}>
            空间依据
          </h2>
        </div>
        <div className="campus-inspector-body">
          <header className="campus-object-heading">
            <h2>{target.name}</h2>
            {target.kind === "floor" && (
              <p>{floorChildren.map(({ name }) => name).join(" · ")}</p>
            )}
            {coverage.rooms === 0 && <p>静态布置</p>}
          </header>
          {coverage.rooms > 0 && (
            <section
              className="campus-scope-readings"
              aria-label="登记机房运行汇总"
            >
              <header>
                <h3>模拟运行</h3>
                <small>
                  {coverage.rooms} 间机房 · {coverage.devices} 台登记
                </small>
              </header>
              <dl>
                <div>
                  <dt>最高设备进风</dt>
                  <dd>
                    {coverage.temperature === null
                      ? "—"
                      : `${coverage.temperature.toFixed(1)} °C`}
                  </dd>
                  <dd className="campus-reading-coverage">
                    有效 {coverage.inletDevices}/{coverage.devices} 台
                  </dd>
                </div>
                <div>
                  <dt>已知整机输入</dt>
                  <dd>
                    {coverage.power === null
                      ? "—"
                      : `${(coverage.power / 1000).toFixed(2)} kW`}
                  </dd>
                  <dd className="campus-reading-coverage">
                    有效 {coverage.powerDevices}/{coverage.devices} 台
                  </dd>
                </div>
              </dl>
            </section>
          )}
          {target.kind === "support" && floorArea && (
            <section className="campus-access">
              <h3>{floorArea.serviceAisle ? "柜列与通行" : "运维布置"}</h3>
              <p>{floorArea.equipment.map(({ name }) => name).join(" · ")}</p>
              {floorArea.climate && (
                <p>
                  {floorArea.climate.name}
                  的两根圆管沿隔墙接屋面室外机。两条方风管分别送风、排风，通往西墙百叶。
                </p>
              )}
              {floorArea.serviceAisle && (
                <p>
                  货梯经左侧通道接后走廊。进门后，经 UPS
                  与电池柜之间到柜前和巡检台。
                </p>
              )}
            </section>
          )}
          {outdoor?.kind === "heat" && (
            <section className="campus-access" aria-label="制冷剂回路">
              <h3>{coolingRejection.condenser}</h3>
              <p>
                双管接 01
                号机房精密空调。检修车由南侧倒入，在机位外侧装卸，北端预留第二机位。
              </p>
              <ul className="campus-cooling-key">
                {refrigerantLines.map(({ id, name, color }) => (
                  <li key={id}>
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: color }}
                    />
                    {name} ·{" "}
                    {id === "discharge" ? "室内 → 室外" : "室外 → 室内"}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {outdoor?.kind === "parking" && (
            <section className="campus-access">
              <h3>车辆停放</h3>
              <p>{target.description}</p>
            </section>
          )}
          {outdoor?.kind === "backup" && (
            <section className="campus-access">
              <h3>设施布置</h3>
              <p>{target.description}</p>
              <button
                ref={powerToggle}
                type="button"
                className="campus-relation-toggle"
                aria-expanded={showPowerRoute}
                aria-controls="campus-backup-connection"
                onClick={() => setShowPowerRoute((visible) => !visible)}
              >
                {showPowerRoute ? "隐藏地下接入" : "显示地下接入"}
              </button>
              <div
                id="campus-backup-connection"
                className="campus-relation-explanation"
                hidden={!showPowerRoute}
              >
                <p>电缆经场坪检修井接到 A 栋东墙的配电接线盒。</p>
                <p>楼内经供配电区送往机房。{outdoor.status}</p>
              </div>
            </section>
          )}
          {equipmentAccess &&
            showEquipmentAccess &&
            target.kind !== "building" &&
            target.kind !== "campus" && (
              <section className="campus-access" aria-label="设备运输">
                <h3>
                  {outdoor?.kind === "yard" ? "装卸与维护" : "收货与通行"}
                </h3>
                {outdoor?.kind === "yard" ? (
                  <>
                    <p>车辆在旁侧装卸。搬运带沿设备门轴线接到服务路。</p>
                    <p>场坪北侧留作维护周转。</p>
                  </>
                ) : (
                  <dl className="campus-entry-outline">
                    <div>
                      <dt>收货</dt>
                      <dd>设备入口 → 共用收货区</dd>
                    </div>
                    <div>
                      <dt>分送</dt>
                      <dd>经公共通道，按用途送至各区</dd>
                    </div>
                    <div>
                      <dt>上楼</dt>
                      <dd>共用收货区 → 货梯 → 02 层</dd>
                    </div>
                    <div>
                      <dt>巡检</dt>
                      <dd>后走廊 → 机房与运维支持区</dd>
                    </div>
                  </dl>
                )}
              </section>
            )}
          {freightLift?.upperFloorId === target.id && (
            <section className="campus-access">
              <h3>二层货运</h3>
              <p>货梯经左侧通道接后走廊，再进入供配电辅助区。</p>
            </section>
          )}
          {(sitePlan || floorArea || showEquipmentAccess || freightLift) && (
            <details
              ref={passageDefinition}
              className="campus-definition campus-passage-definition"
              key={passageKey}
              open={expanded[passageKey] ?? false}
            >
              <summary
                onClick={(event) => {
                  event.preventDefault();
                  setExpanded((current) => ({
                    ...current,
                    [passageKey]: !current[passageKey],
                  }));
                }}
              >
                通行尺寸
              </summary>
              <dl>
                {sitePlan && (
                  <>
                    {outdoor?.kind === "heat" ? (
                      <div>
                        <dt>检修车道口</dt>
                        <dd>{outdoor.access.width.toFixed(2)} m</dd>
                      </div>
                    ) : (
                      <>
                        <div>
                          <dt>东侧服务路</dt>
                          <dd>{sitePlan.serviceRoad.width.toFixed(2)} m</dd>
                        </div>
                        <div>
                          <dt>{outdoor ? "区域道口" : "园区主路"}</dt>
                          <dd>
                            {(
                              outdoor?.access.depth ?? sitePlan.mainRoad.depth
                            ).toFixed(2)}{" "}
                            m
                          </dd>
                        </div>
                      </>
                    )}
                    {outdoor?.kind === "backup" && (
                      <div>
                        <dt>箱体侧检修宽度</dt>
                        <dd>{sitePlan.backup.serviceWidth.toFixed(2)} m</dd>
                      </div>
                    )}
                    {!outdoor && sitePlan.entrance && (
                      <div>
                        <dt>首层步行入口</dt>
                        <dd>{sitePlan.entrance.width.toFixed(2)} m</dd>
                      </div>
                    )}
                    {outdoor?.kind === "yard" && (
                      <div>
                        <dt>直行搬运带</dt>
                        <dd>{sitePlan.walkWidth.toFixed(2)} m</dd>
                      </div>
                    )}
                    {outdoor?.kind === "yard" && (
                      <div>
                        <dt>单车装卸位</dt>
                        <dd>
                          {sitePlan.loading.bay.width.toFixed(2)} ×{" "}
                          {sitePlan.loading.bay.depth.toFixed(2)} m
                        </dd>
                      </div>
                    )}
                  </>
                )}
                {floorArea && floorPlan && (
                  <>
                    <div>
                      <dt>楼层通道宽度</dt>
                      <dd>{floorPlan.corridor.depth.toFixed(2)} m</dd>
                    </div>
                    <div>
                      <dt>入口至通道边</dt>
                      <dd>{floorArea.access.length.toFixed(2)} m</dd>
                    </div>
                    {target.kind !== "room" && (
                      <div>
                        <dt>通道侧门洞</dt>
                        <dd>{floorArea.doorway.width.toFixed(2)} m</dd>
                      </div>
                    )}
                  </>
                )}
                {freightLift && (
                  <>
                    <div>
                      <dt>货梯门全开净空</dt>
                      <dd>
                        {freightLift.door.width.toFixed(2)} ×{" "}
                        {freightLift.door.height.toFixed(2)} m
                      </dd>
                    </div>
                    <div>
                      <dt>轿厢净宽 × 深 × 高</dt>
                      <dd>
                        {freightLift.car.width.toFixed(2)} ×{" "}
                        {freightLift.car.depth.toFixed(2)} ×{" "}
                        {freightLift.car.height.toFixed(2)} m
                      </dd>
                    </div>
                  </>
                )}
                {equipmentAccess && showEquipmentAccess && (
                  <>
                    <div>
                      <dt>A 栋卷帘全开净空</dt>
                      <dd>
                        {equipmentAccess.gate.width.toFixed(2)} ×{" "}
                        {equipmentAccess.gate.height.toFixed(2)} m
                      </dd>
                    </div>
                    <div>
                      <dt>机柜搬运宽 × 深 × 高</dt>
                      <dd>
                        {equipmentAccess.load.width.toFixed(2)} ×{" "}
                        {equipmentAccess.load.depth.toFixed(2)} ×{" "}
                        {equipmentAccess.load.height.toFixed(2)} m
                      </dd>
                    </div>
                  </>
                )}
              </dl>
              {equipmentAccess && showEquipmentAccess && (
                <p>卷帘净空按净宽 × 净高。机柜尺寸含示意包装和搬运底座。</p>
              )}
            </details>
          )}
          <details
            ref={definition}
            className="campus-definition"
            key={target.id}
            open={expanded[target.id] ?? false}
          >
            <summary
              onClick={(event) => {
                event.preventDefault();
                setExpanded((current) => ({
                  ...current,
                  [target.id]: !current[target.id],
                }));
              }}
            >
              尺寸与位置
            </summary>
            <dl>
              <div>
                <dt>平面尺寸</dt>
                <dd>
                  {target.size[0]} × {target.size[2]} m
                </dd>
              </div>
              {target.kind === "floor" && (
                <div>
                  <dt>配置层高</dt>
                  <dd>{target.size[1].toFixed(2)} m</dd>
                </div>
              )}
              <div>
                <dt>园区标高</dt>
                <dd>{position[1].toFixed(2)} m</dd>
              </div>
              <div>
                <dt>园区坐标 X / Z</dt>
                <dd>
                  {position[0].toFixed(2)} / {position[2].toFixed(2)} m
                </dd>
              </div>
            </dl>
          </details>
        </div>
      </aside>
    </main>
  );
}
