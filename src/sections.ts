import { remapPaths, reorderPaths } from "./explorer_preferences";

export const DEFAULT_SECTION_ID = "__default__";
export const DEFAULT_SECTION_NAME = "當前目錄";
export const PATH_SECTION_NAME = "路徑";

/*
CustomSection：單一資料夾內的自訂分類區段（不等於實體資料夾）。

id: string，區段唯一識別。
name: string，顯示標題。
collapsed: boolean，是否收起此區段。

*/
export interface CustomSection {
	id: string;
	name: string;
	collapsed: boolean;
}

/*
FolderSectionConfig：單一資料夾的區段排版與項目歸屬。

order: string[]，包含預設區段與自訂區段 ID 的顯示順序。
sections: CustomSection[]，此資料夾建立的自訂區段清單。
defaultCollapsed: boolean，預設「當前目錄」區段是否收起。
assignments: Record<string, string>，項目路徑對應所屬自訂區段 ID（未記錄者屬於預設區段）。

*/
export interface FolderSectionConfig {
	order: string[];
	sections: CustomSection[];
	defaultCollapsed: boolean;
	assignments: Record<string, string>;
}

/*
ResolvedSection：供面板繪製與選單使用的解析後區段描述。

id: string，區段識別（預設區段為 DEFAULT_SECTION_ID）。
name: string，顯示名稱。
isDefault: boolean，是否為預設「當前目錄」區段。
collapsed: boolean，是否收起。

*/
export interface ResolvedSection {
	id: string;
	name: string;
	isDefault: boolean;
	collapsed: boolean;
}

function parentFolderPath(path: string): string {
	const slash = path.lastIndexOf("/");
	return slash < 0 ? "/" : path.slice(0, slash);
}

function normalizeConfig(raw: Partial<FolderSectionConfig> | null | undefined): FolderSectionConfig | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw))
		return null;

	const seenIds = new Set<string>();
	const sections: CustomSection[] = [];
	if (Array.isArray(raw.sections)) {
		for (const item of raw.sections) {
			if (!item || typeof item !== "object")
				continue;

			const id = typeof item.id === "string" ? item.id.trim() : "";
			const name = typeof item.name === "string" ? item.name.trim() : "";
			if (!id || id === DEFAULT_SECTION_ID || !name || seenIds.has(id))
				continue;

			seenIds.add(id);
			sections.push({ id, name, collapsed: item.collapsed === true });
		}
	}

	const validIds = new Set(sections.map((section) => section.id));
	const order: string[] = [];
	const seenOrder = new Set<string>();
	if (Array.isArray(raw.order)) {
		for (const id of raw.order) {
			if (typeof id !== "string" || seenOrder.has(id))
				continue;

			if (id === DEFAULT_SECTION_ID || validIds.has(id)) {
				seenOrder.add(id);
				order.push(id);
			}
		}
	}

	if (!seenOrder.has(DEFAULT_SECTION_ID))
		order.unshift(DEFAULT_SECTION_ID);

	for (const section of sections) {
		if (!seenOrder.has(section.id)) {
			seenOrder.add(section.id);
			order.push(section.id);
		}
	}

	const defaultCollapsed = raw.defaultCollapsed === true;
	const assignments: Record<string, string> = {};
	if (raw.assignments && typeof raw.assignments === "object" && !Array.isArray(raw.assignments)) {
		for (const [itemPath, sectionId] of Object.entries(raw.assignments)) {
			if (typeof itemPath === "string" && typeof sectionId === "string" && validIds.has(sectionId))
				assignments[itemPath] = sectionId;
		}
	}

	if (sections.length === 0 && !defaultCollapsed)
		return null;

	return { order, sections, defaultCollapsed, assignments };
}

function updateFolderConfig(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string,
	nextConfig: Partial<FolderSectionConfig> | null
): Record<string, FolderSectionConfig> {
	const result: Record<string, FolderSectionConfig> = { ...folderSections };
	const normalized = normalizeConfig(nextConfig);
	if (normalized)
		result[folderPath] = normalized;
	else
		delete result[folderPath];

	return result;
}

export function parseFolderSections(value: unknown): Record<string, FolderSectionConfig> {
	// 驗證並正規化各資料夾的區段資料，排除損壞欄位與無效歸屬。
	if (!value || typeof value !== "object" || Array.isArray(value))
		return {};

	const result: Record<string, FolderSectionConfig> = {};
	for (const [folderPath, raw] of Object.entries(value as Record<string, unknown>)) {
		if (typeof folderPath !== "string" || !folderPath)
			continue;

		const normalized = normalizeConfig(raw as Partial<FolderSectionConfig> | null | undefined);
		if (normalized)
			result[folderPath] = normalized;
	}
	return result;
}

export function getFolderSectionConfig(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string
): FolderSectionConfig {
	return normalizeConfig(folderSections[folderPath]) ?? {
		order: [DEFAULT_SECTION_ID],
		sections: [],
		defaultCollapsed: false,
		assignments: {}
	};
}

export function resolveFolderSections(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string
): ResolvedSection[] {
	const config = getFolderSectionConfig(folderSections, folderPath);
	const byId = new Map(config.sections.map((section) => [section.id, section]));
	const resolved: ResolvedSection[] = [];
	for (const id of config.order) {
		if (id === DEFAULT_SECTION_ID) {
			resolved.push({
				id: DEFAULT_SECTION_ID,
				name: DEFAULT_SECTION_NAME,
				isDefault: true,
				collapsed: config.defaultCollapsed
			});
			continue;
		}

		const section = byId.get(id);
		if (section) {
			resolved.push({
				id: section.id,
				name: section.name,
				isDefault: false,
				collapsed: section.collapsed
			});
		}
	}
	return resolved;
}

export function getItemSectionId(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string,
	itemPath: string
): string {
	const config = getFolderSectionConfig(folderSections, folderPath);
	const assigned = config.assignments[itemPath];
	if (assigned && config.sections.some((section) => section.id === assigned))
		return assigned;

	return DEFAULT_SECTION_ID;
}

export function isSectionNameTaken(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string,
	name: string,
	excludeId?: string
): boolean {
	const trimmed = name.trim();
	if (!trimmed || trimmed === DEFAULT_SECTION_NAME || trimmed === PATH_SECTION_NAME)
		return true;

	const config = getFolderSectionConfig(folderSections, folderPath);
	return config.sections.some((section) => section.id !== excludeId && section.name === trimmed);
}

export function createFolderSection(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string,
	name: string,
	id: string
): { folderSections: Record<string, FolderSectionConfig>; section: CustomSection } {
	const config = getFolderSectionConfig(folderSections, folderPath);
	const section: CustomSection = { id, name: name.trim(), collapsed: false };
	const updated = updateFolderConfig(folderSections, folderPath, {
		...config,
		order: [...config.order, section.id],
		sections: [...config.sections, section]
	});
	return { folderSections: updated, section };
}

export function renameFolderSection(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string,
	sectionId: string,
	name: string
): Record<string, FolderSectionConfig> {
	const trimmed = name.trim();
	const config = getFolderSectionConfig(folderSections, folderPath);
	if (!trimmed || sectionId === DEFAULT_SECTION_ID || !config.sections.some((section) => section.id === sectionId))
		return { ...folderSections };

	return updateFolderConfig(folderSections, folderPath, {
		...config,
		sections: config.sections.map((section) => section.id === sectionId ? { ...section, name: trimmed } : section)
	});
}

export function deleteFolderSection(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string,
	sectionId: string
): Record<string, FolderSectionConfig> {
	if (sectionId === DEFAULT_SECTION_ID)
		return { ...folderSections };

	const config = getFolderSectionConfig(folderSections, folderPath);
	const assignments: Record<string, string> = {};
	for (const [itemPath, assignedId] of Object.entries(config.assignments)) {
		if (assignedId !== sectionId)
			assignments[itemPath] = assignedId;
	}

	return updateFolderConfig(folderSections, folderPath, {
		...config,
		order: config.order.filter((id) => id !== sectionId),
		sections: config.sections.filter((section) => section.id !== sectionId),
		assignments
	});
}

export function toggleFolderSectionCollapsed(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string,
	sectionId: string
): Record<string, FolderSectionConfig> {
	const config = getFolderSectionConfig(folderSections, folderPath);
	if (sectionId === DEFAULT_SECTION_ID) {
		return updateFolderConfig(folderSections, folderPath, {
			...config,
			defaultCollapsed: !config.defaultCollapsed
		});
	}

	if (!config.sections.some((section) => section.id === sectionId))
		return { ...folderSections };

	return updateFolderConfig(folderSections, folderPath, {
		...config,
		sections: config.sections.map((section) => section.id === sectionId ? { ...section, collapsed: !section.collapsed } : section)
	});
}

export function assignItemToSection(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string,
	itemPath: string,
	sectionId: string
): Record<string, FolderSectionConfig> {
	// 一個項目同時僅屬於一個區段；移回預設區段時清除自訂區段歸屬。
	const config = getFolderSectionConfig(folderSections, folderPath);
	const assignments = { ...config.assignments };
	if (sectionId === DEFAULT_SECTION_ID) {
		delete assignments[itemPath];
	}
	else if (config.sections.some((section) => section.id === sectionId)) {
		assignments[itemPath] = sectionId;
	}
	else {
		return { ...folderSections };
	}

	return updateFolderConfig(folderSections, folderPath, {
		...config,
		assignments
	});
}

export function reorderFolderSections(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string,
	sourceId: string,
	targetId: string,
	after: boolean
): Record<string, FolderSectionConfig> {
	const config = getFolderSectionConfig(folderSections, folderPath);
	const order = reorderPaths(config.order, sourceId, targetId, after);
	return updateFolderConfig(folderSections, folderPath, {
		...config,
		order
	});
}

export function moveFolderSectionByOffset(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	folderPath: string,
	sectionId: string,
	direction: -1 | 1
): Record<string, FolderSectionConfig> {
	const config = getFolderSectionConfig(folderSections, folderPath);
	const index = config.order.indexOf(sectionId);
	const targetIndex = index + direction;
	if (index < 0 || targetIndex < 0 || targetIndex >= config.order.length)
		return { ...folderSections };

	const targetId = config.order[targetIndex];
	if (targetId === undefined)
		return { ...folderSections };

	return reorderFolderSections(folderSections, folderPath, sectionId, targetId, direction > 0);
}

export function remapFolderSections(
	folderSections: Readonly<Record<string, FolderSectionConfig>>,
	oldPath: string,
	newPath: string | null
): Record<string, FolderSectionConfig> {
	// 同步資料夾與直屬項目改名／搬移／刪除；實體移往其他資料夾時移除原資料夾區段歸屬。
	const result: Record<string, FolderSectionConfig> = {};
	for (const [folderPath, rawConfig] of Object.entries(folderSections)) {
		const [mappedFolder] = remapPaths([folderPath], oldPath, newPath);
		if (mappedFolder === undefined)
			continue;

		const assignments: Record<string, string> = {};
		for (const [itemPath, sectionId] of Object.entries(rawConfig.assignments)) {
			const [mappedItem] = remapPaths([itemPath], oldPath, newPath);
			if (mappedItem !== undefined && parentFolderPath(mappedItem) === mappedFolder)
				assignments[mappedItem] = sectionId;
		}

		const normalized = normalizeConfig({ ...rawConfig, assignments });
		if (normalized)
			result[mappedFolder] = normalized;
	}
	return result;
}
