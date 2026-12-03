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
    featured: z.boolean().optional(), // shown as the headline story on the home and news pages
    squads: z.array(z.enum(['mens', 'womens', 'development', 'coxes', 'alumni', 'club'])).default([]),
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
    year: z.string().optional(), // year of study, e.g. "2nd year"
    college: z.string().optional(),
    course: z.string().optional(),
    seat: z.string().optional(), // e.g. "Stroke side", "Bow side", "Sculler", "Cox"
    previousClub: z.string().optional(),
  }),
});

// One file per event. Add upcoming races with no crews yet; fill in the crews and results afterwards.
const results = defineCollection({
  loader: glob({ pattern: '**/*.{yml,yaml}', base: './src/content/results' }),
  schema: z.object({
    event: z.string(),
    date: z.coerce.date(),
    season: z.string(),
    location: z.string().optional(),
    endDate: z.coerce.date().optional(),
    tbc: z.boolean().optional(), // date not yet confirmed by the organisers
    link: z.string().optional(), // event website
    report: z.string().optional(), // slug of a news post
    entries: z.array(z.object({
      crew: z.string(),
      category: z.string().optional(),
      result: z.string(),
      time: z.string().optional(),
      notes: z.string().optional(),
    })).default([]),
  }),
});

// Longer standalone pages (history, memorial pages, etc.). `path` is the page's address, e.g. about/history.
const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: z.object({ title: z.string(), path: z.string(), banner: z.string().optional() }),
});

// Alumni stories for "Where are they now" on the Alumni page. The story goes in the body.
const alumni = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/alumni' }),
  schema: z.object({
    name: z.string(),
    years: z.string().optional(), // e.g. "1968-1971"
    college: z.string().optional(),
    crews: z.string().optional(),
    now: z.string().optional(), // what they do now
    photo: z.string().optional(),
    order: z.number().default(99),
  }),
});

export const collections = { news, people, results, pages, alumni };
