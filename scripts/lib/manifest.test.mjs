import { describe, it, expect } from 'vitest';
import { parseManifest } from './manifest.mjs';

const manifest = (doc) => `source_repo: o/r\nref: main\ndocs:\n${doc}`;
const full = [
  '  - path: deploy/README.md',
  '    slug: deploy',
  '    title: Deploy to K8s',
  '    search_title: Deploy continuo to Kubernetes with Helm',
  '    description: Install the Helm chart.',
].join('\n');

describe('parseManifest', () => {
  it('reads the source and every doc', () => {
    expect(parseManifest(manifest(full))).toEqual({
      source_repo: 'o/r',
      ref: 'main',
      docs: [{
        path: 'deploy/README.md',
        slug: 'deploy',
        title: 'Deploy to K8s',
        search_title: 'Deploy continuo to Kubernetes with Helm',
        description: 'Install the Helm chart.',
      }],
    });
  });

  it.each(['slug', 'title', 'search_title', 'description'])('refuses a doc without %s, naming the doc and the field', (field) => {
    const without = full.split('\n').filter((line) => !line.startsWith(`    ${field}:`)).join('\n');
    expect(() => parseManifest(manifest(without))).toThrow(`docs.manifest.yaml: deploy/README.md has no ${field}`);
  });

  it('refuses a description that a search result would cut', () => {
    const long = full.replace('Install the Helm chart.', 'x'.repeat(161));
    expect(() => parseManifest(manifest(long))).toThrow('docs.manifest.yaml: the description of deploy/README.md has 161 characters, more than 160');
  });
});
