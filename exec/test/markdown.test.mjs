// The article editor rewrites Markdown when someone edits a post. Check every existing post means the same afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { MarkdownManager } from '@tiptap/markdown';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { extensions } from '../client/markdown.js';
import { readEntry } from '../client/entry.js';

const root = new URL('../../src/content/', import.meta.url).pathname;
const md = new MarkdownManager({ extensions: extensions() });
const processor = await createMarkdownProcessor();
const html = async (s) => (await processor.render(s)).code.replace(/ id="[^"]*"/g, '').replace(/\s+/g, ' ').replace(/> </g, '><')
  .replace(/<\/em><br>\s*<em>/g, '<br>').replace(/<br>\s+/g, '<br>'); // italics carried over a line break look the same either way

for (const dir of ['news', 'people', 'pages', 'alumni']) {
  for (const file of readdirSync(root + dir).filter((f) => f.endsWith('.md'))) {
    test(`${dir}/${file}`, async () => {
      const { body } = readEntry(file, readFileSync(`${root}${dir}/${file}`, 'utf8'));
      const again = md.serialize(md.parse(body));
      assert.equal(await html(again), await html(body));
    });
  }
}
