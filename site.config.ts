export const site = {
  name: 'continuo',
  /** Other names of the site, best first. Google may show one of them when "continuo" alone is too general. */
  alternateNames: ['continuo data', 'continuo-data.com'],
  /** <title> of the landing page. The H1 carries the tagline; the title carries the query. */
  homeTitle: 'continuo: open-source control plane for dbt and Python projects',
  url: 'https://continuo-data.com',
  /** The landing page's headline. */
  tagline:
    'A control plane that runs your dbt and Python projects — with a release check for every change, agentic remediation, and an LLM chat.',
  /** What continuo is, for someone who has never heard of it. Search results, llms.txt, RSS and schema.org show it. */
  description:
    "continuo is an open-source control plane for dbt and Python projects on Kubernetes. It checks each change against every team's models before production.",
  githubUrl: 'https://github.com/carolsimone/continuo',
  linkedinUrl: 'https://www.linkedin.com/in/simone-carolini/',
  /** Substack publication URL, e.g. https://continuo.substack.com. Empty disables the form. Set in Task 13. */
  substackUrl: 'https://continuodata.substack.com',
  /** Show the Blog + RSS links in the nav and footer. Flip to true when the Airflow post ships. */
  showBlog: true,
  /** YouTube video ID of the walkthrough. It must be an HD video: see VideoSlot. Empty renders the placeholder. */
  youtubeId: 'FldflwsnE4c',
  /** Helm chart version shown in the quickstart. Bump with each chart release. */
  chartVersion: '0.28.0',
  /** Cloudflare Web Analytics token. Public by design. Set in Task 11. */
  analyticsToken: '',
  /** Open Graph card. 1280x640 JPEG, under 150 KB. */
  ogImage: { path: '/og.jpg', width: 1280, height: 640, type: 'image/jpeg' },
  author: {
    name: 'Simone Carolini',
    bio: 'Building continuo. Software (data), Berlin.',
    githubUrl: 'https://github.com/carolsimone',
  },
} as const;
