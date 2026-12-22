'use strict';

/**
 * Windows 窗口遮挡兼容启动策略（v0.8.1）。
 *
 * 背景：0.8.0 的用户日志在 19 路收官后突然停止；没有 GPU、驱动或崩溃信息，因此不能据此
 * 归因于某个显卡品牌。能确认的只有：Windows 11 全屏 Electron 应用在日志停止时窗口已不响应，
 * 而 Chromium 的 `CalculateNativeWinOcclusion` 原生遮挡跟踪在 Windows 上是已知的整窗卡死来源
 * （VS Code 等长期关闭该特性；参见 electron/electron#40578 及相关报告）。
 *
 * v0.8.1 因此在 Windows 上默认只做与显卡无关的处理：
 *   - 关闭 `CalculateNativeWinOcclusion` 与遮挡后台化（--disable-features、
 *     --disable-backgrounding-occluded-windows）；
 *   - **保留硬件加速**，不按显卡型号切换渲染后端，也不要求用户知道自己的显卡。
 *
 * 只有用户/维护者明确排查显卡驱动问题时才使用 `--disable-gpu` 或环境变量
 * DAFEIYU_DISABLE_GPU=1 切到软件合成（Chromium 自身的 --disable-gpu 也照常生效）。
 * 非 Windows 平台不追加任何开关。
 */

const GPU_ENV = 'DAFEIYU_DISABLE_GPU';
const WINDOWS_OCCLUSION_FEATURE = 'CalculateNativeWinOcclusion';
const WINDOWS_OCCLUSION_SWITCH = 'disable-backgrounding-occluded-windows';

function envFlag(value) {
  if (value === undefined || value === null) return false;
  const text = String(value).trim().toLowerCase();
  return text === '1' || text === 'true' || text === 'yes' || text === 'on';
}

function normalizeFeatures(existing) {
  return String(existing || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/** 合并现有 --disable-features 值，保留原有用项并去重。 */
function mergeDisabledFeatures(existing, names) {
  const merged = normalizeFeatures(existing);
  const lower = new Set(merged.map((item) => item.toLowerCase()));
  for (const raw of Array.isArray(names) ? names : []) {
    const name = String(raw || '').trim();
    if (!name || lower.has(name.toLowerCase())) continue;
    merged.push(name);
    lower.add(name.toLowerCase());
  }
  return merged.join(',');
}

/**
 * 计算本次启动的图形计划（纯函数，供单元测试与 main.js 共用）。
 * @param {{platform?: string, argv?: string[], env?: Record<string,string>}} [options]
 */
function buildGraphicsPlan(options = {}) {
  const platform = options.platform || process.platform;
  const argv = Array.isArray(options.argv) ? options.argv.map(String) : process.argv;
  const env = options.env && typeof options.env === 'object' ? options.env : process.env;
  const windows = platform === 'win32';
  const explicitNoGpu = argv.includes('--disable-gpu') || envFlag(env[GPU_ENV]);
  // 默认保留硬件加速。只有明确要求时才切软件合成；与显卡品牌无关。
  const softwareRendering = explicitNoGpu;
  const reason = explicitNoGpu ? 'disable-gpu' : (windows ? 'windows-occlusion-fix' : 'default');
  return {
    platform: String(platform || ''),
    windows,
    softwareRendering,
    reason,
    disabledFeatures: windows ? [WINDOWS_OCCLUSION_FEATURE] : [],
    switches: windows ? [WINDOWS_OCCLUSION_SWITCH] : [],
    softwareOptIn: { flag: '--disable-gpu', env: GPU_ENV, envValue: '1' },
  };
}

/** 把计划应用到 Electron app（必须在 app ready 之前调用）。 */
function applyGraphicsPlan(app, plan) {
  if (!app || typeof app !== 'object' || !plan) return plan;
  if (plan.softwareRendering && typeof app.disableHardwareAcceleration === 'function') {
    app.disableHardwareAcceleration();
  }
  const commandLine = app.commandLine;
  if (commandLine && typeof commandLine.appendSwitch === 'function') {
    if (Array.isArray(plan.disabledFeatures) && plan.disabledFeatures.length) {
      const existing = typeof commandLine.getSwitchValue === 'function'
        ? commandLine.getSwitchValue('disable-features')
        : '';
      commandLine.appendSwitch('disable-features', mergeDisabledFeatures(existing, plan.disabledFeatures));
    }
    for (const name of Array.isArray(plan.switches) ? plan.switches : []) {
      if (name) commandLine.appendSwitch(name);
    }
  }
  return plan;
}

/** 可安全写入日志的摘要（不包含用户隐私信息）。 */
function describeGraphicsPlan(plan) {
  const p = plan || {};
  return {
    softwareRendering: !!p.softwareRendering,
    reason: p.reason || '',
    disabledFeatures: Array.isArray(p.disabledFeatures) ? p.disabledFeatures.slice() : [],
    switches: Array.isArray(p.switches) ? p.switches.slice() : [],
  };
}

module.exports = {
  GPU_ENV,
  WINDOWS_OCCLUSION_FEATURE,
  WINDOWS_OCCLUSION_SWITCH,
  envFlag,
  mergeDisabledFeatures,
  buildGraphicsPlan,
  applyGraphicsPlan,
  describeGraphicsPlan,
};
