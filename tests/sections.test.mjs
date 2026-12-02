import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";

const TFile = function () {};
const TFolder = function () {};

const sectionsBundle = await build({ entryPoints: ["src/sections.ts"], bundle: true, external: ["obsidian"], format: "cjs", write: false });
const sectionsSandbox = {
	module: { exports: {} },
	require: (name) => {
		assert.equal(name, "obsidian");
		return { TFile, TFolder };
	}
};
runInNewContext(sectionsBundle.outputFiles[0].text, sectionsSandbox);
const {
	DEFAULT_SECTION_ID,
	DEFAULT_SECTION_NAME,
	PATH_SECTION_NAME,
	assignItemToSection,
	createFolderSection,
	deleteFolderSection,
	getItemSectionId,
	isSectionNameTaken,
	moveFolderSectionByOffset,
	parseFolderSections,
	remapFolderSections,
	renameFolderSection,
	reorderFolderSections,
	resolveFolderSections,
	toggleFolderSectionCollapsed
} = sectionsSandbox.module.exports;

const prefsBundle = await build({ entryPoints: ["src/explorer_preferences.ts"], bundle: true, external: ["obsidian"], format: "cjs", write: false });
const prefsSandbox = {
	module: { exports: {} },
	require: (name) => {
		assert.equal(name, "obsidian");
		return { TFile, TFolder };
	}
};
runInNewContext(prefsBundle.outputFiles[0].text, prefsSandbox);
const { compareEntries, parsePreferences } = prefsSandbox.module.exports;

function file(path) {
	const name = path.split("/").at(-1);
	return Object.assign(Object.create(TFile.prototype), { path, name, basename: name.replace(/\.[^.]+$/, ""), stat: { mtime: 0, ctime: 0 } });
}

test("同一資料夾可建立多個區段並與其他資料夾隔離，檢查保留與重複名稱", () => {
	let folderSections = {};
	assert.equal(isSectionNameTaken(folderSections, "Work", DEFAULT_SECTION_NAME), true);
	assert.equal(isSectionNameTaken(folderSections, "Work", PATH_SECTION_NAME), true);
	assert.equal(isSectionNameTaken(folderSections, "Work", "   "), true);

	folderSections = createFolderSection(folderSections, "Work", "進行中", "sec-1").folderSections;
	folderSections = createFolderSection(folderSections, "Work", "封存", "sec-2").folderSections;
	assert.equal(isSectionNameTaken(folderSections, "Work", "進行中"), true);
	assert.equal(isSectionNameTaken(folderSections, "Work", "進行中", "sec-1"), false);
	assert.equal(isSectionNameTaken(folderSections, "Other", "進行中"), false);

	const workList = Array.from(resolveFolderSections(folderSections, "Work"), (s) => s.name);
	const otherList = Array.from(resolveFolderSections(folderSections, "Other"), (s) => s.name);
	assert.deepEqual(workList, [DEFAULT_SECTION_NAME, "進行中", "封存"]);
	assert.deepEqual(otherList, [DEFAULT_SECTION_NAME]);
});

test("一個檔案同時僅能屬於一個區段，移回預設區段會清除歸屬", () => {
	let folderSections = {};
	folderSections = createFolderSection(folderSections, "Work", "進行中", "sec-1").folderSections;
	folderSections = createFolderSection(folderSections, "Work", "封存", "sec-2").folderSections;

	folderSections = assignItemToSection(folderSections, "Work", "Work/A.md", "sec-1");
	assert.equal(getItemSectionId(folderSections, "Work", "Work/A.md"), "sec-1");

	folderSections = assignItemToSection(folderSections, "Work", "Work/A.md", "sec-2");
	assert.equal(getItemSectionId(folderSections, "Work", "Work/A.md"), "sec-2");
	assert.equal(Object.keys(folderSections.Work.assignments).length, 1);

	folderSections = assignItemToSection(folderSections, "Work", "Work/A.md", DEFAULT_SECTION_ID);
	assert.equal(getItemSectionId(folderSections, "Work", "Work/A.md"), DEFAULT_SECTION_ID);
	assert.equal(Object.keys(folderSections.Work.assignments).length, 0);
});

test("置頂只在各自所屬區段內置頂，不影響其他區段排序", () => {
	let folderSections = {};
	folderSections = createFolderSection(folderSections, "Work", "參考", "sec-ref").folderSections;
	folderSections = assignItemToSection(folderSections, "Work", "Work/B.md", "sec-ref");
	folderSections = assignItemToSection(folderSections, "Work", "Work/Z.md", "sec-ref");

	const preferences = parsePreferences({ pinned: ["Work/Z.md"], sortOrder: "alphabetical", folderSections });
	const all = [file("Work/A.md"), file("Work/B.md"), file("Work/C.md"), file("Work/Z.md")];
	const defaultItems = all
		.filter((item) => getItemSectionId(preferences.folderSections, "Work", item.path) === DEFAULT_SECTION_ID)
		.sort((a, b) => compareEntries(a, b, preferences))
		.map((item) => item.path);
	const refItems = all
		.filter((item) => getItemSectionId(preferences.folderSections, "Work", item.path) === "sec-ref")
		.sort((a, b) => compareEntries(a, b, preferences))
		.map((item) => item.path);

	assert.deepEqual(defaultItems, ["Work/A.md", "Work/C.md"]);
	assert.deepEqual(refItems, ["Work/Z.md", "Work/B.md"]);
});

test("區段支援重新命名、收起展開、排版調整與刪除後項目自動歸回預設區段", () => {
	let folderSections = {};
	folderSections = createFolderSection(folderSections, "Work", "A區", "sec-a").folderSections;
	folderSections = createFolderSection(folderSections, "Work", "B區", "sec-b").folderSections;
	folderSections = assignItemToSection(folderSections, "Work", "Work/Note.md", "sec-a");

	folderSections = renameFolderSection(folderSections, "Work", "sec-a", "重點");
	folderSections = toggleFolderSectionCollapsed(folderSections, "Work", DEFAULT_SECTION_ID);
	folderSections = toggleFolderSectionCollapsed(folderSections, "Work", "sec-a");
	folderSections = reorderFolderSections(folderSections, "Work", "sec-b", DEFAULT_SECTION_ID, false);
	folderSections = moveFolderSectionByOffset(folderSections, "Work", "sec-a", -1);

	const resolved = Array.from(resolveFolderSections(folderSections, "Work"), (item) => ({ ...item }));
	assert.deepEqual(resolved, [
		{ id: "sec-b", name: "B區", isDefault: false, collapsed: false },
		{ id: "sec-a", name: "重點", isDefault: false, collapsed: true },
		{ id: DEFAULT_SECTION_ID, name: DEFAULT_SECTION_NAME, isDefault: true, collapsed: true }
	]);

	folderSections = deleteFolderSection(folderSections, "Work", "sec-a");
	assert.equal(getItemSectionId(folderSections, "Work", "Work/Note.md"), DEFAULT_SECTION_ID);

	folderSections = deleteFolderSection(folderSections, "Work", "sec-b");
	folderSections = toggleFolderSectionCollapsed(folderSections, "Work", DEFAULT_SECTION_ID);
	assert.equal(folderSections.Work, undefined);
});

test("檔案或資料夾改名、實體搬移與刪除時同步區段設定且不誤判同名前綴", () => {
	let folderSections = {};
	folderSections = createFolderSection(folderSections, "A", "分組", "sec-1").folderSections;
	folderSections = assignItemToSection(folderSections, "A", "A/Note.md", "sec-1");
	folderSections = assignItemToSection(folderSections, "A", "A/Keep.md", "sec-1");
	folderSections = createFolderSection(folderSections, "AA", "其他", "sec-other").folderSections;

	// 同資料夾內改名：保留原區段歸屬。
	folderSections = remapFolderSections(folderSections, "A/Note.md", "A/Renamed.md");
	assert.equal(getItemSectionId(folderSections, "A", "A/Renamed.md"), "sec-1");
	assert.equal(getItemSectionId(folderSections, "A", "A/Note.md"), DEFAULT_SECTION_ID);

	// 實體搬移到其他資料夾：移除原資料夾的區段歸屬。
	folderSections = remapFolderSections(folderSections, "A/Renamed.md", "Archive/Renamed.md");
	assert.equal(folderSections.A.assignments["A/Renamed.md"], undefined);
	assert.equal(getItemSectionId(folderSections, "A", "A/Keep.md"), "sec-1");

	// 資料夾改名：同步資料夾鍵與底下項目歸屬，同名前綴 AA 不受影響。
	folderSections = remapFolderSections(folderSections, "A", "B");
	assert.equal(folderSections.A, undefined);
	assert.equal(getItemSectionId(folderSections, "B", "B/Keep.md"), "sec-1");
	assert.equal(resolveFolderSections(folderSections, "AA").length, 2);

	// 刪除資料夾：移除該資料夾的區段資料。
	folderSections = remapFolderSections(folderSections, "B", null);
	assert.equal(folderSections.B, undefined);
	assert.equal(resolveFolderSections(folderSections, "AA").length, 2);
});

test("parseFolderSections 能安全過濾無效或殘留資料並保留預設區段順序", () => {
	const parsed = parseFolderSections({
		invalid: { sections: [], order: [], defaultCollapsed: false, assignments: {} },
		Work: {
			order: ["missing", "sec-1", "sec-1"],
			sections: [
				{ id: "", name: "空ID", collapsed: false },
				{ id: DEFAULT_SECTION_ID, name: "保留", collapsed: true },
				{ id: "sec-1", name: "  有效區段 ", collapsed: true },
				{ id: "sec-1", name: "重複", collapsed: false }
			],
			defaultCollapsed: "yes",
			assignments: {
				"Work/Ok.md": "sec-1",
				"Work/Orphan.md": "missing"
			}
		}
	});
	assert.equal(parsed.invalid, undefined);
	assert.deepEqual(JSON.parse(JSON.stringify(parsed.Work)), {
		order: [DEFAULT_SECTION_ID, "sec-1"],
		sections: [{ id: "sec-1", name: "有效區段", collapsed: true }],
		defaultCollapsed: false,
		assignments: { "Work/Ok.md": "sec-1" }
	});
});
