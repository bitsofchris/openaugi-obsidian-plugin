import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('build config', () => {
  it('compiles lazy Node imports to require', () => {
    // Obsidian's renderer cannot resolve import("node:fs"); 0.7.0 shipped that way
    // and every feature that loads Node modules failed. Unit tests run in Node, where
    // both forms work, so only the build setting shows the difference.
    const config = fs.readFileSync(path.resolve(__dirname, '../esbuild.config.mjs'), 'utf8');
    expect(config).toMatch(/supported:\s*\{\s*"dynamic-import":\s*false\s*\}/);
  });
});
