import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const docs = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/docs' }),
  schema: z.object({
    title: z.string(),
    /** The page's <title>: what a person would search for. The page itself shows `title`. */
    searchTitle: z.string(),
    tab: z.string(),
    order: z.number(),
    description: z.string(),
    sourcePath: z.string(),
    sourceSha: z.string(),
    /** ISO date of the last commit that touched the source file. */
    sourceDate: z.string(),
    syncedAt: z.string(),
    editUrl: z.string().url(),
  }),
});

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    /** Day of the last change to the post's content. Set it with every edit that is more than a typo. */
    updated: z.coerce.date().optional(),
    draft: z.boolean().default(false),
    video: z.string().optional(),
  }),
});

export const collections = { blog, docs };
