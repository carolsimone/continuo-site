// The questions people ask about continuo first. The landing page and /llms.txt show the same answers.

export interface Question {
  question: string;
  /** Plain text. It names continuo where it can, because an answer engine may quote it without the question. */
  answer: string;
  /** A page of this site that says more. */
  more?: { text: string; href: string };
}

export const faq: Question[] = [
  {
    question: 'What is continuo?',
    answer:
      'continuo is an open-source control plane for data pipelines: an orchestrator with a release process built in. It runs dbt models, Python scripts and CSV loads from independent projects as one graph on your Kubernetes cluster. It is in beta, and free under the Apache 2.0 license.',
  },
  {
    question: "How do I check a dbt change against other teams' projects before production?",
    answer:
      "Release it to continuo. It builds the changed models, and every model below them in every project, in a temporary schema of empty tables. If one of them fails, the release is rejected and production stays on the last version that passed. This proves that the code fits together, not that the numbers are right.",
    more: { text: 'How the check works', href: '/blog/release-checks-and-warehouse-logins/' },
  },
  {
    question: 'Do my dbt projects have to share a repository or declare each other?',
    answer:
      "No. Each team keeps its own repository, image and releases. continuo reads from the compiled SQL which tables each model reads and writes, and joins the projects where one reads another's table.",
    more: { text: 'Try it with four projects', href: '/docs/run-projects-in-continuo/' },
  },
  {
    question: 'Does continuo replace Airflow?',
    answer:
      'For the dbt and Python projects you move onto it, yes. continuo has its own schedules, and runs each node as a Kubernetes Job in dependency order, across projects. You write no DAG.',
    more: { text: 'Move two dbt projects from Airflow', href: '/blog/airflow-to-continuo/' },
  },
  {
    question: 'What happens when a release is rejected?',
    answer:
      'Production stays on the last version that passed, and the release page names each node that failed and why. With a key for a language model, an agent drafts a fix, and you see it only after the same release check passed on it. With a GitHub App, one click opens the pull request. A person reviews and merges it.',
    more: { text: 'Let the agent propose a fix', href: '/docs/run-projects-in-continuo/#8-let-the-agent-propose-a-fix' },
  },
  {
    question: 'Does my data leave my cluster?',
    answer:
      'Not by default. continuo runs in your own Kubernetes cluster. The chat and the fixing agent work only after you set a key for a language model. Then the provider you choose gets the text of your chats, and the code, data contracts and log lines of a rejected release, with credentials and e-mail addresses masked.',
  },
  {
    question: 'Which warehouses does continuo support?',
    answer:
      'Postgres, Trino and DuckDB (over a DuckLake) today. Snowflake, BigQuery and Spark are on the roadmap.',
    more: { text: 'Roadmap', href: '/docs/roadmap/' },
  },
  {
    question: 'What do I need to try it?',
    answer:
      'A laptop with kind, kubectl and Helm, and Docker with 6 CPUs and 16 GiB of memory. An empty continuo is up in about ten minutes, with every datastore in the same Helm install.',
    more: { text: 'Install it locally', href: '/docs/instantiate-continuo/' },
  },
];

/** The questions as a Markdown list, with absolute links. */
export function faqMarkdown(questions: Question[], origin: string): string[] {
  return questions.map(({ question, answer, more }) => {
    const link = more ? ` [${more.text}](${origin}${more.href})` : '';
    return `- **${question}** ${answer}${link}`;
  });
}
