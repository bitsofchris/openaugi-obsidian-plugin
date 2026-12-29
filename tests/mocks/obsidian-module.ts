/**
 * Stub module that replaces `import { ... } from 'obsidian'` in tests.
 * Provides minimal class/type stubs so service code can import without error.
 * The real mock implementations (MockVault, MockApp, etc.) are in obsidian-mock.ts.
 */

export class TFile {
  path: string;
  basename: string;
  extension: string;
  stat: { mtime: number; ctime: number; size: number };

  constructor(path: string, mtime?: number) {
    this.path = path;
    this.extension = path.split('.').pop() || '';
    this.basename = path.split('/').pop()?.replace(`.${this.extension}`, '') || '';
    this.stat = { mtime: mtime || Date.now(), ctime: mtime || Date.now(), size: 0 };
  }
}

export class TAbstractFile {
  path: string = '';
}

export class Vault {}

export class MetadataCache {}

export class App {}

export class Plugin {
  app: any;
  manifest: any;
  constructor(app?: any, manifest?: any) { this.app = app; this.manifest = manifest; }
  addCommand(_c: any) { return _c; }
  addSettingTab(_t: any) {}
  addStatusBarItem() { return null; }
  registerEvent(_e: any) {}
  registerEditorSuggest(_s: any) {}
  loadData(): Promise<any> { return Promise.resolve(null); }
  saveData(_d: any): Promise<void> { return Promise.resolve(); }
}

export class Component {}

export class Modal {
  app: any;
  constructor(app: any) { this.app = app; }
  open() {}
  close() {}
  onOpen() {}
  onClose() {}
}

export class PluginSettingTab {
  app: any;
  plugin: any;
  constructor(app: any, plugin: any) { this.app = app; this.plugin = plugin; }
  display() {}
  hide() {}
}

export class Setting {
  constructor(_el: any) {}
  setName(_n: string) { return this; }
  setDesc(_d: string) { return this; }
  addText(_cb: any) { return this; }
  addToggle(_cb: any) { return this; }
  addDropdown(_cb: any) { return this; }
  addButton(_cb: any) { return this; }
}

export class Notice {
  constructor(message: string, _timeout?: number) {
    // Silent in tests — uncomment for debugging:
    // console.log('[Notice]', message);
  }
}

export class FileSystemAdapter {
  private basePath: string;
  constructor(basePath?: string) { this.basePath = basePath || ''; }
  getBasePath(): string { return this.basePath; }
}

export const Platform = {
  isMobile: false,
  isDesktop: true,
  isDesktopApp: true,
  isMacOS: true,
  isWin: false,
};

export class EditorSuggest<T> {
  app: any;
  context: any = null;
  constructor(app: any) { this.app = app; }
  setInstructions(_i: any[]) {}
}

export type SearchMatches = [number, number][];

/**
 * Stand-in for Obsidian's fuzzy matcher: letters in order, any gap. Scores are
 * negative like the real one's, closer to 0 for tighter and earlier matches.
 */
export function prepareFuzzySearch(query: string) {
  return (text: string): { score: number; matches: SearchMatches } | null => {
    const matches: SearchMatches = [];
    let at = 0;
    for (const letter of query.toLowerCase()) {
      const found = text.toLowerCase().indexOf(letter, at);
      if (found < 0) return null;
      matches.push([found, found + 1]);
      at = found + 1;
    }
    const first = matches[0][0];
    return { score: -(at - first - query.length) - first / 100, matches };
  };
}

export function renderMatches(el: any, text: string, _matches: SearchMatches | null) {
  el.textContent = text;
}

export class MarkdownView {}
export class WorkspaceLeaf {}

export interface RequestUrlParam {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  throw?: boolean;
}

export interface RequestUrlResponse {
  status: number;
  text: string;
  json: any;
  arrayBuffer: ArrayBuffer;
}

/**
 * Stub for Obsidian's `requestUrl`. Tests spy on this export to simulate
 * OpenAI responses; the default implementation fails loudly so an unmocked
 * network call in a test is obvious.
 */
export function requestUrl(_params: RequestUrlParam): Promise<RequestUrlResponse> {
  return Promise.reject(new Error('requestUrl was called without a test mock'));
}
