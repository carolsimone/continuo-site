// Reads docs.manifest.yaml. An entry that misses a field stops the build, so no doc is published without it.
import { parse } from 'yaml';

const FIELDS = ['path', 'slug', 'title', 'search_title', 'description'];

/** Search engines cut a longer description in their results. */
const MAX_DESCRIPTION = 160;

/** The manifest as an object. Throws when a doc misses a field or its description is too long. */
export function parseManifest(text) {
  const manifest = parse(text);
  for (const doc of manifest.docs) {
    const missing = FIELDS.find((field) => !doc[field]);
    if (missing) throw new Error(`docs.manifest.yaml: ${doc.path} has no ${missing}`);
    const { length } = doc.description;
    if (length > MAX_DESCRIPTION) {
      throw new Error(`docs.manifest.yaml: the description of ${doc.path} has ${length} characters, more than ${MAX_DESCRIPTION}`);
    }
  }
  return manifest;
}
