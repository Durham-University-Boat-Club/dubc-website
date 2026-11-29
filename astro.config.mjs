import { defineConfig } from 'astro/config';

// While the site is on GitHub Pages it lives at /dubc-website/.
// When www.dubc.co.uk points here, set SITE_URL=https://www.dubc.co.uk and BASE_PATH=/ in the deploy workflow.
const base = process.env.BASE_PATH ?? '/dubc-website';

// Makes links and images written as "/images/..." in Markdown work under the base path.
function rehypeBase() {
  const prefix = base.replace(/\/$/, '');
  const fix = (v) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && prefix && !v.startsWith(prefix + '/') ? prefix + v : v);
  const walk = (node) => {
    if (node.type === 'element' && node.properties) {
      if (node.tagName === 'img') node.properties.src = fix(node.properties.src);
      if (node.tagName === 'a') node.properties.href = fix(node.properties.href);
    }
    (node.children || []).forEach(walk);
  };
  return () => (tree) => walk(tree);
}

export default defineConfig({
  site: process.env.SITE_URL ?? 'https://durham-university-boat-club.github.io',
  base,
  trailingSlash: 'ignore',
  markdown: { rehypePlugins: [rehypeBase()] },
});
