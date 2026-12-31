import { describe, it, expect } from 'vitest';
import { faqMarkdown } from './faq';

describe('faqMarkdown', () => {
  it('writes one list item per question, with an absolute link to the page that says more', () => {
    const lines = faqMarkdown(
      [
        { question: 'What is it?', answer: 'A tool.' },
        { question: 'How do I start?', answer: 'Install it.', more: { text: 'Guide', href: '/docs/start/' } },
      ],
      'https://s.io',
    );
    expect(lines).toEqual([
      '- **What is it?** A tool.',
      '- **How do I start?** Install it. [Guide](https://s.io/docs/start/)',
    ]);
  });
});
