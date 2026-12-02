import { App, Component, WorkspaceLeaf } from "obsidian";
import { getScrollIntoViewLeft, getWheelScrollDelta } from "./scrollable_tabs";

const BODY_CLASS = "flat-explorer-scrollable-tabs";
const TAB_CONTAINER_SELECTOR = ".workspace-split.mod-root .workspace-tabs:not(.mod-stacked) .workspace-tab-header-container";
const TAB_SCROLLER_SELECTOR = ".workspace-tab-header-container-inner";
const ROOT_SCROLLER_SELECTOR = ".workspace-split.mod-root .workspace-tabs:not(.mod-stacked) .workspace-tab-header-container-inner";

/*
LeafWithTabHeader：取得分頁對應的標頭元素（內部欄位，缺少時由容器內 .is-active 後備）。

tabHeaderEl?: HTMLElement，分頁標頭 DOM。

*/
interface LeafWithTabHeader extends WorkspaceLeaf {
	tabHeaderEl?: HTMLElement;
}

/*
ScrollableTabs：管理主編輯區上方分頁列的可滑動樣式、桌面滾輪橫向捲動與作用中分頁自動顯示。

app: App，存取工作區分頁與視窗事件。
enabled: boolean，是否啟用可滑動分頁列。
cleanups: Map<Document, () => void>，主視窗與彈出視窗的監聽及樣式清理函式。
revealFrames: Map<Window, number>，依視窗合併作用中分頁捲動排程。

constructor(app: App，Obsidian 應用實例；enabled: boolean，初始啟用狀態)：建立生命週期元件。
onload()：無輸入；void，掛載主視窗及既有彈出視窗，訂閱視窗開關與分頁切換事件。
setEnabled(enabled: boolean，是否啟用)：void，即時切換所有視窗的樣式類別並於啟用時顯示當前分頁。
onunload()：無輸入；void，取消排程並還原所有視窗的樣式與滾輪監聽。

*/
export class ScrollableTabs extends Component {

	private readonly app: App;
	private enabled: boolean;
	private readonly cleanups = new Map<Document, () => void>();
	private readonly revealFrames = new Map<Window, number>();

	constructor(app: App, enabled: boolean) {
		super();
		this.app = app;
		this.enabled = enabled;
	}

	onload(): void {
		this.attachOpenDocuments();
		this.registerEvent(this.app.workspace.on("window-open", (_win, domWin) => this.attachDocument(domWin.document)));
		this.registerEvent(this.app.workspace.on("window-close", (_win, domWin) => this.detachDocument(domWin.document)));
		this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => this.revealActiveTab(leaf)));
		this.app.workspace.onLayoutReady(() => {
			this.attachOpenDocuments();
			this.revealActiveTab(this.app.workspace.getMostRecentLeaf());
		});
	}

	setEnabled(enabled: boolean): void {
		this.enabled = enabled;
		for (const doc of this.cleanups.keys())
			doc.body?.classList.toggle(BODY_CLASS, enabled);

		if (enabled)
			this.revealActiveTab(this.app.workspace.getMostRecentLeaf());
	}

	private attachOpenDocuments(): void {
		const mainDoc = this.app.workspace.containerEl?.doc ?? document;
		this.attachDocument(mainDoc);
		this.app.workspace.iterateAllLeaves((leaf) => {
			const doc = leaf.view?.containerEl?.doc;
			if (doc)
				this.attachDocument(doc);
		});
	}

	private attachDocument(doc: Document): void {
		if (this.cleanups.has(doc))
			return;

		doc.body?.classList.toggle(BODY_CLASS, this.enabled);
		const onWheel = (event: WheelEvent): void => {
			if (!this.enabled || !(event.target instanceof Element))
				return;

			const container = event.target.closest<HTMLElement>(TAB_CONTAINER_SELECTOR);
			const scroller = container?.querySelector<HTMLElement>(TAB_SCROLLER_SELECTOR);
			if (!scroller || scroller.scrollWidth <= scroller.clientWidth)
				return;

			const delta = getWheelScrollDelta(
				event.deltaX,
				event.deltaY,
				event.deltaMode,
				scroller.clientWidth,
				scroller.contains(event.target),
				event.ctrlKey || event.metaKey
			);
			if (delta === null)
				return;

			event.preventDefault();
			scroller.scrollLeft += delta;
		};
		doc.addEventListener("wheel", onWheel, { passive: false });
		this.cleanups.set(doc, () => {
			doc.removeEventListener("wheel", onWheel);
			doc.body?.classList.remove(BODY_CLASS);
		});
	}

	private detachDocument(doc: Document): void {
		const win = doc.defaultView;
		const frame = win ? this.revealFrames.get(win) : undefined;
		if (win && frame !== undefined) {
			win.cancelAnimationFrame(frame);
			this.revealFrames.delete(win);
		}

		const cleanup = this.cleanups.get(doc);
		if (cleanup) {
			cleanup();
			this.cleanups.delete(doc);
		}
	}

	private resolveTabHeader(leaf: WorkspaceLeaf): HTMLElement | null {
		const direct = (leaf as LeafWithTabHeader).tabHeaderEl;
		if (direct?.isConnected)
			return direct;

		return leaf.view?.containerEl?.closest(".workspace-tabs:not(.mod-stacked)")?.querySelector<HTMLElement>(".workspace-tab-header-container-inner > .workspace-tab-header.is-active") ?? null;
	}

	private revealActiveTab(leaf: WorkspaceLeaf | null): void {
		if (!this.enabled || !leaf)
			return;

		const initialHeader = this.resolveTabHeader(leaf);
		const win = initialHeader?.ownerDocument.defaultView ?? leaf.view?.containerEl?.win ?? window;
		const existing = this.revealFrames.get(win);
		if (existing !== undefined)
			win.cancelAnimationFrame(existing);

		const frame = win.requestAnimationFrame(() => {
			this.revealFrames.delete(win);
			if (!this.enabled)
				return;

			const header = this.resolveTabHeader(leaf);
			const scroller = header?.closest<HTMLElement>(ROOT_SCROLLER_SELECTOR);
			if (!header || !scroller || scroller.scrollWidth <= scroller.clientWidth)
				return;

			const headerRect = header.getBoundingClientRect();
			const scrollerRect = scroller.getBoundingClientRect();
			const itemLeft = headerRect.left - scrollerRect.left + scroller.scrollLeft;
			const nextLeft = getScrollIntoViewLeft(scroller.scrollLeft, scroller.clientWidth, itemLeft, headerRect.width);
			if (nextLeft === null)
				return;

			if (typeof scroller.scrollTo === "function")
				scroller.scrollTo({ left: nextLeft, behavior: "smooth" });
			else
				scroller.scrollLeft = nextLeft;
		});
		this.revealFrames.set(win, frame);
	}

	onunload(): void {
		for (const [win, frame] of this.revealFrames)
			win.cancelAnimationFrame(frame);

		this.revealFrames.clear();
		for (const cleanup of this.cleanups.values())
			cleanup();

		this.cleanups.clear();
	}
}
