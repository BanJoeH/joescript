export type ImageSource = {
  src: string;
  /** Optional `srcset` for responsive loading; `src` stays the fallback. */
  srcSet?: string;
  width: number;
  height: number;
};

export type MediaAsset = ImageSource & {
  alt: string;
  /** Tighter crop for the homepage card, where the full screenshot is too small to read. */
  card?: ImageSource & { alt: string };
};

export type Outcome = {
  value: string;
  label: string;
};

export type ArticleSection = {
  heading: string;
  body: string;
};

export type Tradeoff = {
  decision: string;
  tradeoff: string;
};

export type Project = {
  slug: string;
  name: string;
  number: string;
  status: "draft" | "published";
  problem: string | null;
  decision: string | null;
  media: MediaAsset | null;
  purpose: string | null;
  built: string | null;
  constraints: string | null;
  constraintsHeading?: string | null;
  tradeoffs: Tradeoff[] | null;
  architecture: string | null;
  result: string | null;
  technologies: string[] | null;
  liveUrl: string | null;
  liveUrlLabel?: string | null;
  githubUrl: string | null;
};

export type PublishedProject = Omit<
  Project,
  | "status"
  | "problem"
  | "decision"
  | "media"
  | "purpose"
  | "built"
  | "constraints"
  | "tradeoffs"
  | "architecture"
  | "result"
  | "technologies"
> & {
  status: "published";
  problem: string;
  decision: string;
  media: MediaAsset;
  purpose: string;
  built: string;
  constraints: string;
  constraintsHeading?: string;
  tradeoffs: Tradeoff[];
  architecture: string;
  result: string;
  technologies: string[];
};

export type CaseStudy = {
  slug: string;
  title: string;
  status: "draft" | "published";
  summary: string;
  context: string;
  outcomes: Outcome[];
  sections: ArticleSection[];
  technologies: string[];
  metricsVerified: boolean;
};

function hasText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function mediaComplete(media: MediaAsset | null): media is MediaAsset {
  return (
    media !== null &&
    hasText(media.src) &&
    hasText(media.alt) &&
    media.width > 0 &&
    media.height > 0
  );
}

function tradeoffsComplete(tradeoffs: Tradeoff[] | null): tradeoffs is Tradeoff[] {
  return (
    tradeoffs !== null &&
    tradeoffs.length >= 2 &&
    tradeoffs.every((item) => hasText(item.decision) && hasText(item.tradeoff))
  );
}

export function projectPublishGaps(project: Project) {
  const gaps: string[] = [];

  if (project.status !== "published") {
    gaps.push("still a draft");
  }
  if (!hasText(project.problem)) {
    gaps.push("missing user-problem sentence");
  }
  if (!hasText(project.decision)) {
    gaps.push("missing engineering decision");
  }
  if (!mediaComplete(project.media)) {
    gaps.push("missing screenshot");
  }
  if (!hasText(project.purpose)) {
    gaps.push("missing one-line purpose");
  }
  if (!hasText(project.built)) {
    gaps.push("missing what was built");
  }
  if (!hasText(project.constraints)) {
    gaps.push("missing constraints");
  }
  if (!tradeoffsComplete(project.tradeoffs)) {
    gaps.push("missing decisions and trade-offs");
  }
  if (!hasText(project.architecture)) {
    gaps.push("missing architecture");
  }
  if (!hasText(project.result)) {
    gaps.push("missing result");
  }
  if (
    !project.technologies ||
    project.technologies.length === 0 ||
    project.technologies.some((item) => !hasText(item))
  ) {
    gaps.push("missing technologies");
  }

  return gaps;
}

export function isPublishedProject(project: Project): project is PublishedProject {
  return projectPublishGaps(project).length === 0;
}

export function caseStudyPublishGaps(study: CaseStudy) {
  const gaps: string[] = [];

  if (study.status !== "published") {
    gaps.push("still a draft");
  }
  if (!study.metricsVerified) {
    gaps.push("metrics not confirmed");
  }
  if (!hasText(study.summary) || !hasText(study.context) || !hasText(study.title)) {
    gaps.push("missing summary");
  }
  if (study.outcomes.length === 0) {
    gaps.push("missing outcomes");
  }
  if (
    study.sections.length === 0 ||
    study.sections.some((section) => !hasText(section.heading) || !hasText(section.body))
  ) {
    gaps.push("missing sections");
  }

  return gaps;
}

export function isPublishedCaseStudy(study: CaseStudy) {
  return caseStudyPublishGaps(study).length === 0;
}

// Screenshots and project copy are from Joe.
export const projects: Project[] = [
  {
    slug: "pantri",
    name: "Pantri",
    number: "01",
    status: "published",
    liveUrl: "https://pantri.joescript.io",
    githubUrl: "https://github.com/BanJoeH/joescript/tree/main/apps/pantri",
    purpose: "A shared pantry for recipes, cooking, and the weekly shop.",
    problem:
      "Recipes lived in Google Keep as nested checklists, and an accidental drag could break the list.",
    decision:
      "A recipe is copied onto the shopping list, so the same dish can appear twice, each with its own bought state.",
    media: {
      src: "/pantri-1600.webp",
      alt: "Pantri cook step for Butter chicken, with the garlic paste quantity shown next to the step.",
      srcSet: "/pantri-800.webp 800w, /pantri-1600.webp 1600w",
      width: 1600,
      height: 964,
    },
    built:
      "It started as ingredient lists and a shop. It is now a pantry my wife and I share: recipes, a list that updates on both phones, and a cook view that ties a step back to the ingredient quantity.",
    constraintsHeading: "Demo access",
    constraints:
      "Pantri contains our real household data, so the live version requires authentication. The screenshot shows cook mode, where each step keeps the relevant ingredient quantities close at hand.",
    tradeoffs: [
      {
        decision: "Copy a recipe onto the list instead of linking it",
        tradeoff:
          "The same recipe can be shopped twice, each with its own bought ingredients. Editing the recipe afterwards does not change the copy already on the list.",
      },
      {
        decision: "Keep both phones in sync",
        tradeoff:
          "Server-sent events notify active clients when the shopping list changes. A normal refetch when the app regains focus restores consistency after a client disconnects.",
      },
    ],
    architecture:
      "TypeScript and React on Cloudflare Workers. Turso stores the pantry. One Durable Object per pantry manages active connections and notifies connected clients when the list changes. A recipe photo can be read into ingredients with Workers AI.",
    result:
      "Recipes are no longer fragile nested checklists. Changes made on either phone are shared with the other, while focus-based revalidation handles clients returning after a disconnect. Cook mode keeps each step connected to the quantities it needs.",
    technologies: [
      "TypeScript",
      "React",
      "Cloudflare Workers",
      "Durable Objects",
      "Server-Sent Events",
      "Workers AI",
      "Turso",
    ],
    liveUrlLabel: "Open Pantri",
  },
  {
    slug: "garden",
    name: "Garden",
    number: "02",
    status: "published",
    liveUrl: "https://garden.joescript.io",
    githubUrl: "https://github.com/BanJoeH/joescript/tree/main/apps/garden",
    purpose: "A shared journal for one household's garden.",
    problem:
      "We are novice gardeners, and without a record it was hard to know what the garden needed each month.",
    decision:
      "A journal entry is the record. Plants and areas hang off that, and care rules surface as jobs for the month.",
    media: {
      src: "/garden-1600.webp",
      alt: "Garden plant page for a Plantain lily hosta in the Woodland Border, with one care rule and no journal entries yet.",
      srcSet: "/garden-800.webp 800w, /garden-1600.webp 1600w",
      width: 1600,
      height: 1021,
      card: {
        src: "/garden-card-1200.webp",
        alt: "Garden plant page for a Plantain lily hosta in the Woodland Border, with its feeding care rule.",
        srcSet: "/garden-card-640.webp 640w, /garden-card-1200.webp 1200w",
        width: 1200,
        height: 750,
      },
    },
    built:
      "A household app my wife and I share for plants, areas, care rules, photos, and a home page of jobs due this month.",
    constraints:
      "The live journal needs a sign-in. The screenshot is a plant page, with its care rule and journal.",
    tradeoffs: [
      {
        decision: "Journal first, reminders second",
        tradeoff:
          "A calendar of jobs would be easier to schedule and would hide what actually happened in the garden.",
      },
      {
        decision: "Photos stay in the household",
        tradeoff: "A public gallery would be easier to share and wrong for a home garden.",
      },
    ],
    architecture:
      "React Router on Cloudflare Workers, with Turso for the journal and R2 for photos.",
    result:
      "We use it together. The home page lists the jobs for this month, so we know what needs doing without digging through notes.",
    technologies: ["TypeScript", "React", "Cloudflare Workers", "Turso"],
    liveUrlLabel: "Open Garden",
  },
  {
    slug: "momentum",
    name: "Momentum",
    number: "03",
    status: "published",
    liveUrl: "https://momentum.joescript.io",
    githubUrl: "https://github.com/BanJoeH/joescript/tree/main/apps/momentum",
    purpose: "A workout journal that remembers how it felt, not only what you did.",
    problem:
      "Workouts lived in handwritten notepads, which were messy and hard to read across weeks.",
    decision: "Store the session, the work, and whether it was worth it. Do not store streaks.",
    media: {
      src: "/momentum-1600.webp",
      alt: "Momentum home screen, asking how the day feels, with the last workout scored as worth repeating.",
      srcSet: "/momentum-800.webp 800w, /momentum-1600.webp 1600w",
      width: 1600,
      height: 985,
      card: {
        src: "/momentum-card-1200.webp",
        alt: "Momentum home screen asking how the day feels, with a Start Workout button.",
        srcSet: "/momentum-card-640.webp 640w, /momentum-card-1200.webp 1200w",
        width: 1200,
        height: 750,
      },
    },
    built:
      "A personal workout journal for sessions, exercises, how the day felt, and whether the last session was worth repeating.",
    constraints:
      "The live journal needs a sign-in. The screenshot is the home screen: how the day feels, and whether the last workout was worth repeating.",
    tradeoffs: [
      {
        decision: "No streaks",
        tradeoff:
          "A streak punishes a missed day. Making it easy to return after a miss mattered more than an unbroken count.",
      },
      {
        decision: "Ask whether it was worth it",
        tradeoff:
          "A performance chart answers a different question. Worth-it is the reminder that the hard start usually pays off.",
      },
    ],
    architecture:
      "React Router on Cloudflare Workers, with Turso for the journal and Google for sign-in.",
    result:
      "Before the next session, the last worth-it score is there. The workout almost always feels worth it once it is done, and that is the reason to start again.",
    technologies: ["TypeScript", "React", "Cloudflare Workers", "Turso"],
    liveUrlLabel: "Open Momentum",
  },
];

const reportingContext =
  "The system needed better reporting performance without the cost and disruption of introducing a new database, so I rebuilt it around the MySQL infrastructure we already had.";

export const caseStudies: CaseStudy[] = [
  {
    slug: "reporting",
    title: "Rebuilding a reporting system without buying a new database",
    status: "published",
    metricsVerified: true,
    summary: reportingContext,
    context: reportingContext,
    outcomes: [
      {
        value: "One definition",
        label: "Report columns moved from scattered database records into code",
      },
      {
        value: "Under 10 seconds",
        label:
          "Fast reports return immediately. Longer jobs move onto a queue with status tracking and retries",
      },
      {
        value: "Per-client access",
        label:
          "Allow lists control which columns each client can use, then reports can be shared with users, accounts or child accounts",
      },
      {
        value: "Queued jobs",
        label:
          "SQS and a worker Lambda handle longer jobs, with failures surfaced through CloudWatch",
      },
    ],
    sections: [
      {
        heading: "The reports that failed",
        body: "A report broken out by ad group, DMA and day could run to thousands of rows. The slow ones took 30 seconds or more. A timeout came back as a 500, so the person waiting got nothing.",
      },
      {
        heading: "Staying on MySQL",
        body: "A column-store such as ClickHouse would have kept several dimensions in one table and still answered in a reasonable time. The rebuild stayed on MySQL instead. I designed and built the column definitions, query structure, permission model and queued-report path. That meant splitting the data more than ideal, so a report cannot mix base dimensions such as country and publisher.",
      },
      {
        heading: "One source of truth",
        body: "Report columns had lived in scattered database records, so changing a report meant editing data. They moved into one code-defined source of truth. The new system had to match the old one. Permissions, definitions and the slow path were designed in from the start, not bolted on after it shipped.",
      },
      {
        heading: "Who can see a report",
        body: "Allow lists control which columns each client can use across each base dimension. Reports can then be shared with individual users, accounts or child accounts within those limits.",
      },
      {
        heading: "A ten-second race",
        body: "EXPLAIN ANALYZE showed where the slow reports spent their time. Covering indexes and earlier filtering removed work the database did not need to do. The request first tries to finish within the ten-second limit. Longer jobs are written as a queued row, then move through SQS to a worker Lambda, with status and retries recorded in MySQL and results stored for the client to poll. CloudWatch dashboards and alarms surface failures across both paths. Reports that exceed the inline limit continue in the background rather than ending in a failed request.",
      },
    ],
    technologies: ["TypeScript", "MySQL", "SQS", "Lambda", "S3", "CloudWatch"],
  },
  {
    slug: "stripe",
    title: "Card payments before a 30-day invoice",
    status: "draft",
    metricsVerified: false,
    summary:
      "A Stripe payment flow lets new advertisers test the platform before moving onto an insertion order and 30-day invoicing.",
    context:
      "New advertisers needed a way to test the platform by card before an insertion order and 30-day invoicing.",
    outcomes: [
      {
        value: "Trial, then invoice",
        label: "Card payments before an insertion order and 30-day invoicing",
      },
      {
        value: "Multiple currencies",
        label: "Charge tracking through the flow",
      },
      {
        value: "Reconciled",
        label: "Webhooks, and no known missed or duplicate charges",
      },
    ],
    sections: [
      {
        heading: "Why card payments",
        body: "New advertisers can test the platform before moving onto an insertion order and 30-day invoicing.",
      },
      {
        heading: "Currencies and tracking",
        body: "The flow supports multiple currencies, with charge tracking.",
      },
      {
        heading: "Reconciliation",
        body: "Webhooks reconcile payments. There are no known missed or duplicate charges.",
      },
    ],
    technologies: ["TypeScript", "Stripe"],
  },
  {
    slug: "release-platform",
    title: "From a shared development server to several releases a day",
    status: "draft",
    metricsVerified: false,
    summary:
      "A shared development server gave way to local authentication, isolated branch previews, and automated test gates.",
    context:
      "Releases moved from every few weeks to as often as several a day after previews and test gates replaced a shared development server.",
    outcomes: [
      {
        value: "Several a day",
        label: "Releases, up from every few weeks",
      },
      {
        value: "Isolated previews",
        label: "Each branch has its own Cloudflare Pages preview",
      },
    ],
    sections: [
      {
        heading: "The shared server",
        body: "Development previously happened on a shared server, so one person's work could get in the way of another's.",
      },
      {
        heading: "Local authentication",
        body: "Local authentication improvements made it possible to work without that shared server.",
      },
      {
        heading: "Branch previews",
        body: "Isolated branch previews run through Cloudflare Pages.",
      },
      {
        heading: "Test gates",
        body: "GitHub Actions runs automated tests before a change can ship.",
      },
      {
        heading: "What changed",
        body: "Releases moved from every few weeks to as often as several a day.",
      },
    ],
    technologies: ["GitHub Actions", "Cloudflare Pages"],
  },
];

export function publishedProjects() {
  return projects.filter(isPublishedProject);
}

export function publishedCaseStudies() {
  return caseStudies.filter(isPublishedCaseStudy);
}

export function getPublishedProject(slug: string) {
  return publishedProjects().find((project) => project.slug === slug) ?? null;
}

export function getPublishedCaseStudy(slug: string) {
  return publishedCaseStudies().find((study) => study.slug === slug) ?? null;
}

export function featuredCaseStudy() {
  return getPublishedCaseStudy("reporting");
}

export type NextPage = {
  href: string;
  kicker: string;
  title: string;
};

/** Published pages in the order a reader should move through them: commercial work first, then projects. */
export function readingOrder(): NextPage[] {
  return [
    ...publishedCaseStudies().map((study) => ({
      href: `/case-studies/${study.slug}`,
      kicker: "Case study",
      title: study.title,
    })),
    ...publishedProjects().map((project) => ({
      href: `/work/${project.slug}`,
      kicker: `Project ${project.number}`,
      title: project.name,
    })),
  ];
}

/** The page after `href` in the reading order, wrapping to the start; null if there is nowhere else to go. */
export function nextPage(href: string): NextPage | null {
  const order = readingOrder();
  const index = order.findIndex((entry) => entry.href === href);
  if (index === -1 || order.length < 2) {
    return null;
  }
  return order[(index + 1) % order.length];
}
