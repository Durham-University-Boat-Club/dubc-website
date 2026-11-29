import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const news = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/news' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    image: z.string().optional(),
    summary: z.string().optional(),
    newsletter: z.boolean().optional(),
  }),
});

// One file per person per season. Each autumn the media secretary adds the new season's people.
const people = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/people' }),
  schema: z.object({
    name: z.string(),
    role: z.string().default(''),
    group: z.enum(['coaches', 'committee', 'mens-squad', 'womens-squad', 'development-squad', 'coxes']),
    season: z.string(), // e.g. "2026-27"
    order: z.number().default(99),
    photo: z.string().optional(),
    email: z.string().optional(),
    years: z.string().optional(), // e.g. "2023-present" or "Head Coach since 2024"
  }),
});

// One file per event. Each file lists the club's crews and how they finished.
const results = defineCollection({
  loader: glob({ pattern: '**/*.{yml,yaml}', base: './src/content/results' }),
  schema: z.object({
    event: z.string(),
    date: z.coerce.date(),
    season: z.string(),
    location: z.string().optional(),
    report: z.string().optional(), // slug of a news post
    entries: z.array(z.object({
      crew: z.string(),
      category: z.string().optional(),
      result: z.string(),
      time: z.string().optional(),
      notes: z.string().optional(),
    })),
  }),
});

// Longer standalone pages (history, memorial pages, etc.). `path` is the page's address, e.g. about/history.
const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: z.object({ title: z.string(), path: z.string() }),
});

export const collections = { news, people, results, pages };
