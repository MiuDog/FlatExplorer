import { App, Modal } from "obsidian";

/*
SectionNameModalOptions：建立或重新命名區段對話框設定。

title: string，對話框標題。
initialValue?: string，輸入欄預設值。
confirmText: string，確認按鈕文字。
validate(name: string，修剪後名稱)：string | null，驗證失敗時回傳錯誤訊息。
onSubmit(name: string，修剪後有效名稱)：void，確認提交回呼。

*/
export interface SectionNameModalOptions {
	title: string;
	initialValue?: string;
	confirmText: string;
	validate: (name: string) => string | null;
	onSubmit: (name: string) => void;
}

/*
SectionNameModal：輸入區段名稱並提供即時驗證的 Obsidian 原生對話框。

options: SectionNameModalOptions，標題、初始值、驗證與送出回呼。

onOpen()：無輸入；void，建立輸入欄、錯誤提示與操作按鈕。
onClose()：無輸入；void，清空對話框內容。

*/
export class SectionNameModal extends Modal {

	private readonly options: SectionNameModalOptions;

	constructor(app: App, options: SectionNameModalOptions) {
		super(app);
		this.options = options;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("flat-explorer-section-modal");
		contentEl.createEl("h3", { text: this.options.title });

		const input = contentEl.createEl("input", {
			type: "text",
			cls: "flat-explorer-modal-input",
			value: this.options.initialValue ?? "",
			attr: { placeholder: "輸入區段名稱", "aria-label": this.options.title }
		});
		const errorEl = contentEl.createDiv({ cls: "flat-explorer-modal-error" });
		errorEl.hidden = true;

		const submit = (): void => {
			const trimmed = input.value.trim();
			const error = this.options.validate(trimmed);
			if (error) {
				errorEl.setText(error);
				errorEl.hidden = false;
				input.focus();
				return;
			}

			this.close();
			this.options.onSubmit(trimmed);
		};

		const actions = contentEl.createDiv({ cls: "flat-explorer-modal-actions" });
		const cancel = actions.createEl("button", { type: "button", text: "取消" });
		cancel.addEventListener("click", () => this.close());
		const confirm = actions.createEl("button", { type: "button", text: this.options.confirmText, cls: "mod-cta" });
		confirm.addEventListener("click", submit);

		input.addEventListener("input", () => {
			errorEl.hidden = true;
			errorEl.setText("");
		});
		input.addEventListener("keydown", (event) => {
			if (event.key === "Enter") {
				event.preventDefault();
				submit();
			}
			else if (event.key === "Escape") {
				event.preventDefault();
				this.close();
			}
		});

		input.focus();
		input.select();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
