'use strict';

/**
 * Node 24.20 的 `node --test <directory>` 不再把目录展开成测试文件（会把目录当作模块入口），
 * 而 package.json 的 `npm test` 是 `node --test test/unit`。
 * 这个入口文件让目录被当作模块加载时，自动 require 同目录下所有 *.test.js，
 * 从而让 `node --test test/unit` 正常执行全部单测（包括其他成员后续加入的测试）。
 *
 * 推荐（可选，主管）：把 package.json 的 test 脚本改成 `node --test "test/unit/*.test.js"`，
 * 这样用裸 `node --test` 时也不会重复执行本入口与各测试文件。
 */
const fs = require('node:fs');
const path = require('node:path');

for (const file of fs.readdirSync(__dirname).sort()) {
  if (file.endsWith('.test.js')) require(path.join(__dirname, file));
}
