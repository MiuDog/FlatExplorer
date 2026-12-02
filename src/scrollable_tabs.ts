/*
WHEEL_LINE_PX: number，DOM_DELTA_LINE 模式每行換算像素。
TAB_SCROLL_PADDING: number，自動捲動顯示作用中分頁時保留的左右安全邊距。
*/
export const WHEEL_LINE_PX = 16;
export const TAB_SCROLL_PADDING = 8;

export function getWheelScrollDelta(
	deltaX: number,
	deltaY: number,
	deltaMode: number,
	pageSize: number,
	withinScroller: boolean,
	modifierKey: boolean
): number | null {
	// 保留 Ctrl／Cmd 縮放手勢，且於捲動容器內保留觸控板或 Shift+滾輪的原生橫向滑動。
	if (modifierKey)
		return null;

	const unit = deltaMode === 1 ? WHEEL_LINE_PX : deltaMode === 2 ? Math.max(pageSize, 100) : 1;
	const dx = deltaX * unit;
	const dy = deltaY * unit;
	if (dx === 0 && dy === 0)
		return null;

	if (Math.abs(dx) > Math.abs(dy))
		return withinScroller ? null : dx;

	return dy;
}

export function getScrollIntoViewLeft(
	scrollLeft: number,
	clientWidth: number,
	itemLeft: number,
	itemWidth: number,
	padding = TAB_SCROLL_PADDING
): number | null {
	// 僅在分頁超出可視範圍時計算最小捲動位移，避免切換相鄰分頁時畫面跳動。
	if (clientWidth <= 0 || itemWidth <= 0)
		return null;

	const effectivePadding = Math.min(padding, Math.max(0, (clientWidth - itemWidth) / 2));
	const visibleStart = scrollLeft + effectivePadding;
	const visibleEnd = scrollLeft + clientWidth - effectivePadding;
	if (itemLeft >= visibleStart && itemLeft + itemWidth <= visibleEnd)
		return null;

	if (itemWidth >= clientWidth || itemLeft < visibleStart)
		return Math.max(0, itemLeft - effectivePadding);

	return Math.max(0, itemLeft + itemWidth - clientWidth + effectivePadding);
}
