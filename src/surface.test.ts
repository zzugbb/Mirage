import { spatialSnapshot } from "./spatial.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { SurfaceObservation } from "./scene/surface.ts";
import type { SceneModel } from "./scene/models.ts";
import type { InstallationScene } from "./scene/installation.ts";
import { createState, transition } from "./domain.ts";

test("精模就绪和跨机型切换复用材质，各实例仍按当前读数独立着色", () => {
  const material = new THREE.MeshStandardMaterial({
    color: "#2a3038",
    metalness: 0.7,
  });
  const rack = new THREE.Group();
  rack.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.1, 1.1), material));
  const server = new THREE.Group();
  server.add(
    new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.089, 0.9), material.clone()),
  );
  const contextRack = rack.clone(true);
  const models = { rack, server, parts: new Map() } as unknown as SceneModel;
  const installation = {
    racks: new Map([["rack-a03", contextRack]]),
    devices: new Map(),
  } as unknown as InstallationScene;
  let state = transition(createState(), { type: "seek", time: 60 });
  const observation = new SurfaceObservation(models, installation, () => state);
  const rackMaterial = () =>
    (rack.children[0] as THREE.Mesh).material as THREE.Material;
  assert.notEqual(rackMaterial(), material);
  const boundRackMaterial = rackMaterial();
  const capture = (source: THREE.Material) => {
    const shader = {
      uniforms: {},
      vertexShader: "#include <worldpos_vertex>",
      fragmentShader:
        "#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>",
    } as unknown as Parameters<THREE.Material["onBeforeCompile"]>[0];
    source.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    return shader;
  };
  const rackShader = capture(rackMaterial());
  const contextShader = capture(
    (contextRack.children[0] as THREE.Mesh).material as THREE.Material,
  );
  observation.update(state, "temperature");
  assert.equal(
    rackShader.uniforms.mTemperature.value,
    spatialSnapshot(60).readings.get("rack-a01")!.temperature,
  );
  assert.ok(
    contextShader.uniforms.mTemperature.value <
      rackShader.uniforms.mTemperature.value!,
  );
  assert.equal(rackShader.uniforms.mGradient.value, 0);
  observation.update({ ...state, level: "rack" }, "temperature");
  assert.equal(contextShader.uniforms.mMode.value, 0, "背景机柜使用原材质");
  assert.equal(rackShader.uniforms.mMode.value, 1, "当前机柜保留温度着色");
  observation.update({ ...state, level: "device" }, "temperature");
  assert.equal(
    rackShader.uniforms.mMode.value,
    0,
    "进入设备后原柜只作位置参照",
  );
  observation.update(state, "object");
  assert.equal(rackShader.uniforms.mMode.value, 0);
  assert.equal(material.color.getHexString(), "2a3038");
  assert.equal(material.metalness, 0.7);
  const precise = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.48, 0.089, 0.9),
    material,
  );
  precise.add(mesh);
  observation.prepareAssembly(precise, new Map());
  const preparedMaterial = mesh.material;
  const serverShader = capture(preparedMaterial);
  const other = precise.clone(true);
  observation.useAssembly(other, new Map());
  observation.useAssembly(precise, new Map());
  assert.equal(mesh.material, preparedMaterial);
  assert.equal(rackMaterial(), boundRackMaterial);
  assert.equal(
    preparedMaterial.customProgramCacheKey(),
    boundRackMaterial.customProgramCacheKey(),
  );
  state = transition(state, { type: "seek", time: 0 });
  observation.update(state, "temperature");
  assert.equal(
    rackShader.uniforms.mTemperature.value,
    spatialSnapshot(0).readings.get("rack-a01")!.temperature,
  );
  state = transition(state, { type: "select", id: "srv-59" });
  state = transition(state, { type: "seek", time: 60 });
  observation.update(state, "temperature");
  assert.equal(
    serverShader.uniforms.mMode.value,
    4,
    "过期值不能按当前温度着色",
  );
  observation.update(state, "status");
  assert.equal(serverShader.uniforms.mMode.value, 0, "态势模式保留原材质");
  observation.dispose();
});
