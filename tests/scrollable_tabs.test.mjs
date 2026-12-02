import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";

const bundle = await build({ entryPoints: ["src/scrollable_tabs.ts"], bundle: true, format: "cjs", write: false });
const sandbox = { module: { exports: {} } };
runInNewContext(bundle.outputFiles[0].text, sandbox);
const { TAB_SCROLL_PADDING, WHEEL_LINE_PX, getScrollIntoViewLeft, getWheelScrollDelta } = sandbox.module.exports;

test("垂直滾輪在 pixel／line／page 模式皆換算為橫向位移，並略過縮放與零位移", () => {
	assert.equal(getWheelScrollDelta(0, 120, 0, 500, true, false), 120);
	assert.equal(getWheelScrollDelta(0, -3, 1, 500, true, false), -3 * WHEEL_LINE_PX);
	assert.equal(getWheelScrollDelta(0, 1, 2, 420, true, false), 420);
	assert.equal(getWheelScrollDelta(0, 1, 2, 40, true, false), 100);
	assert.equal(getWheelScrollDelta(0, 0, 0, 500, true, false), null);
	assert.equal(getWheelScrollDelta(0, 120, 0, 500, true, true), null);
});

test("橫向滑動在捲動區內保留原生行為，在外層容器則協助捲動", () => {
	assert.equal(getWheelScrollDelta(80, 10, 0, 500, true, false), null);
	assert.equal(getWheelScrollDelta(-60, 0, 0, 500, true, false), null);
	assert.equal(getWheelScrollDelta(80, 10, 0, 500, false, false), 80);
});

test("作用中分頁已完整位於可視範圍內時不額外捲動", () => {
	assert.equal(getScrollIntoViewLeft(100, 400, 108, 160), null);
	assert.equal(getScrollIntoViewLeft(100, 400, 332, 160), null);
});

test("作用中分頁超出左右邊界或比視窗更寬時以最小距離捲入並保留安全邊距", () => {
	assert.equal(getScrollIntoViewLeft(200, 400, 120, 160), 120 - TAB_SCROLL_PADDING);
	assert.equal(getScrollIntoViewLeft(200, 400, 2, 160), 0);
	assert.equal(getScrollIntoViewLeft(100, 400, 450, 160), 450 + 160 - 400 + TAB_SCROLL_PADDING);
	assert.equal(getScrollIntoViewLeft(0, 120, 200, 200), 200);
});
