'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  GPU_ENV,
  WINDOWS_OCCLUSION_FEATURE,
  WINDOWS_OCCLUSION_SWITCH,
  envFlag,
  mergeDisabledFeatures,
  buildGraphicsPlan,
  applyGraphicsPlan,
  describeGraphicsPlan,
} = require('../../src/main/graphics');

test('v0.8.1/0.8.2 图形计划：Windows 默认保留硬件加速，只关闭原生遮挡跟踪', () => {
  const plan = buildGraphicsPlan({ platform: 'win32', argv: ['app.exe'], env: {} });
  assert.equal(plan.softwareRendering, false, '不得按显卡品牌/平台默认关闭硬件加速');
  assert.equal(plan.reason, 'windows-occlusion-fix');
  assert.deepEqual(plan.disabledFeatures, [WINDOWS_OCCLUSION_FEATURE]);
  assert.deepEqual(plan.switches, [WINDOWS_OCCLUSION_SWITCH]);
  assert.equal(plan.softwareOptIn.env, GPU_ENV);
  assert.equal(plan.softwareOptIn.env, 'DAFEIYU_DISABLE_GPU');
});

test('v0.8.1/0.8.2 图形计划：显式关闭 GPU（--disable-gpu 或 DAFEIYU_DISABLE_GPU=1）才软件合成', () => {
  const byFlag = buildGraphicsPlan({ platform: 'win32', argv: ['app.exe', '--disable-gpu'], env: {} });
  assert.equal(byFlag.softwareRendering, true);
  assert.equal(byFlag.reason, 'disable-gpu');
  assert.deepEqual(byFlag.disabledFeatures, [WINDOWS_OCCLUSION_FEATURE]);
  assert.deepEqual(byFlag.switches, [WINDOWS_OCCLUSION_SWITCH]);

  const byEnv = buildGraphicsPlan({ platform: 'win32', argv: [], env: { [GPU_ENV]: '1' } });
  assert.equal(byEnv.softwareRendering, true);
  assert.equal(byEnv.reason, 'disable-gpu');
});

test('v0.8.1/0.8.2 图形计划：旧的 --enable-gpu 不再影响默认值', () => {
  const plan = buildGraphicsPlan({ platform: 'win32', argv: ['app.exe', '--enable-gpu'], env: {} });
  assert.equal(plan.softwareRendering, false);
  assert.equal(plan.reason, 'windows-occlusion-fix');
});

test('v0.8.1/0.8.2 图形计划：非 Windows 不追加 Windows 开关，默认硬件加速', () => {
  for (const platform of ['darwin', 'linux']) {
    const plan = buildGraphicsPlan({ platform, argv: ['app'], env: {} });
    assert.equal(plan.softwareRendering, false);
    assert.equal(plan.reason, 'default');
    assert.deepEqual(plan.disabledFeatures, []);
    assert.deepEqual(plan.switches, []);
    const off = buildGraphicsPlan({ platform, argv: ['app', '--disable-gpu'], env: {} });
    assert.equal(off.softwareRendering, true);
    assert.equal(off.reason, 'disable-gpu');
  }
});

test('v0.8.1/0.8.2 图形计划：环境变量布尔解析', () => {
  for (const v of ['1', 'true', 'TRUE', 'yes', 'on', ' On ']) assert.equal(envFlag(v), true, String(v));
  for (const v of ['', '0', 'false', 'no', 'off', undefined, null]) assert.equal(envFlag(v), false, String(v));
});

test('v0.8.1/0.8.2 图形计划：mergeDisabledFeatures 保留原值、去重且不区分大小写', () => {
  assert.equal(mergeDisabledFeatures('', ['CalculateNativeWinOcclusion']), 'CalculateNativeWinOcclusion');
  assert.equal(
    mergeDisabledFeatures('SoundFeature, CalculateNativeWinOcclusion', ['soundfeature', 'CalculateNativeWinOcclusion', 'Other']),
    'SoundFeature,CalculateNativeWinOcclusion,Other'
  );
  assert.equal(mergeDisabledFeatures(' A , B ', ['C']), 'A,B,C');
});

test('v0.8.1/0.8.2 图形计划：Windows 默认 apply 不调用 disableHardwareAcceleration，只加遮挡开关', () => {
  const calls = [];
  const fakeApp = {
    disableHardwareAcceleration() { calls.push(['disableHardwareAcceleration']); },
    commandLine: {
      getSwitchValue(name) { calls.push(['get', name]); return 'ExistingFeature'; },
      appendSwitch(name, value) { calls.push(value === undefined ? ['switch', name] : ['switch', name, value]); },
    },
  };
  const plan = buildGraphicsPlan({ platform: 'win32', argv: [], env: {} });
  const applied = applyGraphicsPlan(fakeApp, plan);
  assert.equal(applied, plan);
  assert.equal(calls.some((c) => c[0] === 'disableHardwareAcceleration'), false);
  assert.deepEqual(calls[0], ['get', 'disable-features']);
  assert.deepEqual(calls[1], ['switch', 'disable-features', 'ExistingFeature,CalculateNativeWinOcclusion']);
  assert.deepEqual(calls[2], ['switch', WINDOWS_OCCLUSION_SWITCH]);
});

test('v0.8.1/0.8.2 图形计划：显式 --disable-gpu 时 apply 才调用 disableHardwareAcceleration', () => {
  const calls = [];
  const fakeApp = {
    disableHardwareAcceleration() { calls.push(['disableHardwareAcceleration']); },
    commandLine: {
      getSwitchValue() { return ''; },
      appendSwitch(name, value) { calls.push(value === undefined ? ['switch', name] : ['switch', name, value]); },
    },
  };
  applyGraphicsPlan(fakeApp, buildGraphicsPlan({ platform: 'win32', argv: ['--disable-gpu'], env: {} }));
  assert.deepEqual(calls[0], ['disableHardwareAcceleration']);
  assert.deepEqual(calls[1], ['switch', 'disable-features', 'CalculateNativeWinOcclusion']);
  assert.deepEqual(calls[2], ['switch', WINDOWS_OCCLUSION_SWITCH]);
});

test('v0.8.1/0.8.2 图形计划：describeGraphicsPlan 返回可序列化摘要且不泄露额外字段', () => {
  const info = describeGraphicsPlan(buildGraphicsPlan({ platform: 'win32', argv: [], env: {} }));
  assert.deepEqual(info, {
    softwareRendering: false,
    reason: 'windows-occlusion-fix',
    disabledFeatures: [WINDOWS_OCCLUSION_FEATURE],
    switches: [WINDOWS_OCCLUSION_SWITCH],
  });
  assert.deepEqual(describeGraphicsPlan(null), { softwareRendering: false, reason: '', disabledFeatures: [], switches: [] });
});
