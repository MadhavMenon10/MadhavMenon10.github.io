/* ===========================================================================
   site.ts — site-wide content and config.

   Projects and writing posts are Markdown collections (src/content/projects/
   and src/content/writing/). Everything else — name, role, tagline, bio, links,
   and course notes — lives here.
=========================================================================== */

export interface NavItem {
  label: string;
  href: string;
}

export interface LinkItem {
  /** Short label shown in the links row. */
  label: string;
  /** URL, mailto:, or a path served from /public. */
  href: string;
  /** When true, opens in a new tab with rel="noopener noreferrer". */
  external?: boolean;
}

/* ===========================================================================
   Experience (Experience.astro).

   One entry per role, newest first — the list renders in array order, so
   reorder here to reorder the section. `description` is optional: with one, the
   row expands to show it; without, the row is plain text.
=========================================================================== */
export interface ExperienceItem {
  /** Job title or role, e.g. "Software Engineering Intern". */
  role: string;
  /** Company, lab, or organisation. */
  org: string;
  /** Date range, shown verbatim in the left column, e.g. "May — Sep 2026". */
  period: string;
  /** Optional prose about the work; a blank line starts a new paragraph. Omit
      for a role you'd rather just list. */
  description?: string;
}

// Newest first, by start date.
export const experience: ExperienceItem[] = [
  // { role: 'Software Engineer (via Disruption Lab)', org: 'Google', period: 'Sep 2026 — Present' },
  { role: 'Undergraduate Researcher',       org: 'Parallel Programming Lab', period: 'Sep 2026 — Present',
    description: `I work on implementing graph algorithms using Charm++ and GraphTyles, and testing them on graphs with up to 4.8 million vertices. Since graphs of this size cannot be handled efficiently on a single processor, I distribute their vertices across chare arrays, which Charm++ maps to the available processors. When a vertex needs to update one on another processor, it sends an asynchronous entry-method call rather than waiting for the update to finish. This lets other work continue while communication happens. I also divide the graph into more partitions than there are processors, giving Charm++ flexibility to balance the workload, and use reductions to check when the computation has converged. Across 32 processing elements, these optimisations give a 14× speedup over a single processing element.` },
  { role: 'Software Engineer Intern',       org: 'Valeo',         period: 'Jun — Aug 2026',
    description: `I spent the summer in Chennai working on sensor fusion for autonomous vehicles. The goal was to estimate a vehicle's orientation while it was moving, using sensors that each have their own limitations: gyroscopes drift over time, while accelerometers struggle to distinguish gravity from vehicle motion. I built a 4-state Extended Kalman Filter that combines readings from a Bosch BHI360 gyroscope and accelerometer with GPS velocity. Measured against an OxTS xNAV650, a survey-grade inertial navigation system, it reduced pitch error by 37%.

I also investigated why the previous filter was producing incorrect estimates. By going through a log of 9,000 samples, I traced the problem to centripetal acceleration, which had been throwing off the attitude estimate 42 seconds before the system detected anything was wrong. Finally, I tuned the thresholds that determine which sensor readings the filter should trust, accounting for a noise floor of 0.91 m/s². This reduced the filter's false-rejection duty cycle by 60%.` },
  { role: 'Software Engineer',              org: 'Disruption Lab', period: 'Feb 2026 — Present',
    description: `From February to May 2026, I worked on a platform that uses Canvas course data to help students understand the skills they develop through their coursework. I built a skill extractor that maps courses to the NACE career-readiness competencies. It can process more than 100 courses in a single API call and reduced the manual effort involved in tagging courses by 98%. I also built the platform's five-stage RAG pipeline using Amazon Bedrock and PostgreSQL's pgvector, with a FastAPI backend that supports more than 120 concurrent users.

Since September, I've been contributing to Google's Cirq, a Python framework for working with quantum circuits. Large circuits can be difficult to inspect as text diagrams, so I added support for drawing selected ranges of moments or subsets of qubits. This involved handling gates that cross the boundaries of the selected region and validating user inputs. I also improved circuit construction time by 24% for circuits with 1,000 moments. I did this by replacing recursive generators with iterators that maintain their own stack and simplifying how Cirq determines the earliest moment an operation can fit into. I added five tests covering every line I changed, including both regular and frozen circuits.` },
  { role: 'Software Engineer Intern',       org: 'DigiAlert',     period: 'Jun — Aug 2025',
    description: `I spent the summer in Chennai building cloud security tools on AWS. One part of my work was a Python pipeline that collects activity logs from CloudTrail, AWS's service for recording activity across an account. The main challenge was that its LookupEvents API allows only two requests per second, making it easy for an ingestion system to fall behind. I designed the pipeline to query overlapping five-minute windows, remove duplicate events using their EventIds, and back off before retrying throttled requests. This allowed it to collect logs without gaps while staying within AWS's rate limit.

I also built a Flask dashboard that brings together data from four AWS services and identifies security risks against the CIS and NIST frameworks. To avoid repeatedly making the same AWS requests, I added caching with a limited lifetime for each result. Together, these tools reduced the cost of cloud security posture management (CSPM) tooling by 45%.` },
  { role: 'CS 124 Honours Project Manager', org: 'UIUC',          period: 'Feb 2025 — Present',
    description: `I manage a group of students over the semester as they work on a project of their choice. We meet in person every week for a sprint meeting, where I check in on the team's progress and we create action items for that sprint. I also help them showcase their work at their midterm and final presentations.

Outside of my team, I attend weekly in-person staff meetings and develop machine projects (MPs) for the class.` },
];

/* ===========================================================================
   Awards and honours (Awards.astro).

   Same shape as experience, minus the role/org split. An award held more than
   once lists every occasion in `period` — the column wraps rather than
   truncating. The section hides itself entirely while this list is empty.
=========================================================================== */
export interface AwardItem {
  /** Name of the award, scholarship, or honour. */
  title: string;
  /** Who granted it. */
  org: string;
  /** Year or date range, shown verbatim in the left column. */
  period: string;
  /** Optional prose — what it recognised, how competitive it was, etc. */
  description?: string;
}

// Newest first, by most recent time awarded.
export const awards: AwardItem[] = [
  {
    title: "Dean's List",
    org: 'UIUC',
    period: 'Fall 2024, Spring 2025, Spring 2026',
  },
  {
    title: 'Grainger Engineering Merit Scholarships',
    org: 'Grainger College of Engineering, UIUC',
    period: 'May 2025, May 2026',
  },
  {
    title: 'Ruth and Hayward Scholarship',
    org: 'Tau Beta Pi',
    period: 'May 2026',
  },
  {
    title: 'Yee Seung Ng Award',
    org: 'Department of Physics, UIUC',
    period: 'Apr 2026',
  },
  {
    title: 'James Scholar Honours',
    org: 'Grainger College of Engineering, UIUC',
    period: 'Jan 2025',
  },
  {
    title: "Outstanding Cambridge Learner's Award",
    org: 'Cambridge Assessment International Education',
    period: 'Jan 2023',
    description: 'Top in India for the Coordinated Science exam.',
  },
];

/* ===========================================================================
   Courses taken (Courses.astro).

   Nested three deep: institution -> group -> course. A group is a semester at
   university or a whole programme at school, so the same shape covers both.
   Institutions and groups render in array order — newest first — because
   "Fall 2026" and "Cambridge IGCSE" have no common sort key. Within a group,
   Courses.astro sorts coded courses: CS, PHYS, MATH, then the rest, each from
   the highest number down.
=========================================================================== */
export interface CourseEntry {
  /** Course code, e.g. "CS 374". Omit where the school doesn't use codes. */
  code?: string;
  /** Course title, e.g. "Intro to Algorithms and Models of Computation". */
  title: string;
}

export interface CourseGroup {
  /** Semester or programme, e.g. "Fall 2026" or "Cambridge IGCSE". */
  label: string;
  /** Optional aside under the label — a date range, "Upcoming", etc. */
  note?: string;
  courses: CourseEntry[];
}

export interface CourseInstitution {
  /** School name, shown as the heading above its groups. */
  name: string;
  /** Optional date range for the whole institution, shown beside the name. */
  detail?: string;
  /** Newest group first. */
  groups: CourseGroup[];
}

export const courses: CourseInstitution[] = [
  {
    name: 'UIUC',
    detail: 'Fall 2024 — Present',
    groups: [
      {
        label: 'Spring 2027',
        note: 'Upcoming',
        courses: [
          { code: 'CS 341',   title: 'Systems Programming' },
          { code: 'CS 446',   title: 'Machine Learning' },
          { code: 'PHYS 446', title: 'Modern Computational Physics' },
          { code: 'STAT 400', title: 'Statistics and Probability I' },
          { code: 'CLCV 224', title: 'Greco-Roman Antiquity and US Minority Cultures' },
        ],
      },
      {
        label: 'Fall 2026',
        courses: [
          { code: 'CS 374',   title: 'Intro to Algorithms and Models of Computation' },
          { code: 'CS 411',   title: 'Database Systems' },
          { code: 'CS 357',   title: 'Numerical Methods I' },
          { code: 'PHYS 435', title: 'Electromagnetic Fields I' },
          { code: 'IE 421',   title: 'High Frequency Trading Technology' },
          { code: 'MACS 100', title: 'Intro to Popular TV and Movies' },
        ],
      },
      {
        label: 'Spring 2026',
        courses: [
          { code: 'CS 233',   title: 'Computer Architecture' },
          { code: 'CS 222',   title: 'Software Design Lab' },
          { code: 'MATH 442', title: 'Intro to Partial Differential Equations' },
          { code: 'MATH 461', title: 'Probability Theory' },
          { code: 'PHYS 325', title: 'Classical Mechanics I' },
          { code: 'PHYS 246', title: 'Intro to Computational Physics' },
        ],
      },
      {
        label: 'Fall 2025',
        courses: [
          { code: 'CS 225 H',   title: 'Honours Data Structures' },
          { code: 'MATH 416 H', title: 'Honours Abstract Linear Algebra' },
          { code: 'MATH 441',   title: 'Differential Equations' },
          { code: 'PHYS 225',   title: 'Relativity and Math Methods' },
          { code: 'PHYS 213',   title: 'University Physics: Thermodynamics' },
          { code: 'PHYS 214',   title: 'University Physics: Quantum Physics' },
        ],
      },
      {
        label: 'Spring 2025',
        courses: [
          { code: 'CS 128',     title: 'Intro to Computer Science II (C++)' },
          { code: 'MATH 314 H', title: 'Honours Intro to Higher Math' },
          { code: 'MATH 241',   title: 'Calculus III' },
          { code: 'PHYS 212',   title: 'University Physics: Electricity and Magnetism' },
        ],
      },
      {
        label: 'Fall 2024',
        courses: [
          { code: 'CS 124 H',   title: 'Honours Intro to Computer Science I (Kotlin)' },
          { code: 'MATH 231 E', title: 'Engineering Calculus II' },
          { code: 'PHYS 211',   title: 'University Physics: Mechanics' },
          { code: 'LING 115',   title: 'Language and Culture in India' },
        ],
      },
    ],
  },
  {
    name: 'KC High International',
    detail: 'Jul 2020 — May 2024',
    groups: [
      {
        label: 'IB Diploma Programme',
        note: 'Jul 2022 — May 2024',
        courses: [
          { title: 'Higher Level Physics' },
          { title: 'Higher Level Mathematics' },
          { title: 'Higher Level Chemistry' },
          { title: 'Standard Level Economics' },
          { title: 'Standard Level English Language and Literature' },
          { title: 'Standard Level Spanish' },
        ],
      },
      {
        label: 'Cambridge IGCSE',
        note: 'Jul 2020 — May 2022',
        courses: [
          { title: 'Computer Science' },
          { title: 'Additional Mathematics' },
          { title: 'International Mathematics' },
          { title: 'Coordinated Science' },
          { title: 'Economics' },
          { title: 'Business Studies' },
          { title: 'English — First Language' },
          { title: 'Spanish — Foreign Language' },
        ],
      },
    ],
  },
];

export interface Site {
  name: string;
  role: string;
  tagline: string;
  bio: string;
  email: string;
  nav: NavItem[];
  links: LinkItem[];
}

export const site: Site = {
  // Identity is prefilled from the repo owner; everything else is TODO.
  name: 'Madhav Anand Menon',
  role: 'Computer Science & Physics + Mathematics @ UIUC',
  tagline: 'Parallelising graph algorithms @ <a href="https://charm.cs.illinois.edu/" target="_blank" rel="noopener noreferrer">Parallel Programming Lab</a><br>Previous SWE Intern @ <a href="https://www.valeo.com/en/" target="_blank" rel="noopener noreferrer">Valeo</a>',
  bio: 'Hi, I\'m Madhav! I am a junior at UIUC interested in GPUs, low-level systems programming, high performance computing, ML/AI, and scientific computing. I\'ve lived in India and Singapore, and now live in the US. I speak five languages (hover over my name to see which! I don\'t formally know Greek, it\'s a homage to all the physics I have studied).',
  email: 'madhavanandmenon@gmail.com',

  // Section links: the sidebar on the home page, the top bar elsewhere.
  // Experience and Awards drop out while their lists are empty, so a link never
  // points at a hidden section. Course notes sit beside their courses.
  nav: [
    ...(experience.length ? [{ label: 'Experience', href: '#experience' }] : []),
    { label: 'Projects', href: '#projects' },
    ...(awards.length ? [{ label: 'Awards', href: '#awards' }] : []),
    { label: 'Courses', href: '#courses' },
    { label: 'Writing', href: '#writing' },
  ],

  // Rendered as the links row in the sidebar. The resume PDF is
  // served from /public.
  links: [
    { label: 'Resume', href: '/Madhav_Anand_Menon_Resume.pdf', external: true },
    { label: 'Email', href: 'mailto:madhavanandmenon@gmail.com' },
    { label: 'LinkedIn', href: 'https://www.linkedin.com/in/madhav-anand-menon/', external: true },
    { label: 'GitHub', href: 'https://github.com/MadhavMenon10', external: true },
  ],
};

/* ===========================================================================
   Course notes (Courses.astro).
   One entry per course. Each is matched to its course above by code, ignoring
   spaces and a trailing H, and shows as a "Notes" link beside it. Notes that
   match no course are listed under the section.
=========================================================================== */
export interface CourseNote {
  /** Course code / name, e.g. "MATH 241". */
  code: string;
  /** Full course title, e.g. "Calculus III". */
  title: string;
  /** Term or stage taken. 'Spring' sorts before 'Fall' within a year; any
      other label sorts alongside 'Fall'. */
  term: string;
  /** Year taken, shown after the term. A number for a single year, or a
      quoted range for something spanning several. Quote the range — an
      unquoted `2022 - 2024` is subtraction, and evaluates to -2. Sorting uses
      the latest year found in it. */
  year: number | string;
  /** Link to the notes — a PDF path served from /public, or any external URL.
      Omit if nothing is uploaded yet. */
  pdf?: string;
}

export const notes: CourseNote[] = [
  { code: 'CS 374',  title: 'Introduction to Algorithms and Models of Computation',        term: 'Fall', year: 2026, pdf: '/notes/CS 374 Algorithms and Models of Computation Course Notes.pdf' },
  { code: 'PHYS 435',  title: 'Electromagnetic Fields I',        term: 'Fall', year: 2026, pdf: '/notes/PHYS_435__Electromagnetic_Fields_I.pdf' },
  { code: 'PHYS 325',  title: 'Classical Mechanics I',           term: 'Spring', year: 2026, pdf: '/notes/PHYS_325.pdf' },
  { code: 'MATH 461',  title: 'Probability Theory',              term: 'Spring', year: 2026, pdf: '/notes/MATH_461__Probability_Theory.pdf' },
  { code: 'MATH 442', title: 'Introduction to Partial Differential Equations', term: 'Spring', year: 2026, pdf: '/notes/Math 442 Introduction to Partial Differential Equations Course Notes.pdf' },
  { code: 'MATH 441',  title: 'Differential Equations',          term: 'Fall',   year: 2025, pdf: '/notes/Math_441_Differential_Equations.pdf' },
  { code: 'MATH 416H', title: 'Honours Abstract Linear Algebra', term: 'Fall',   year: 2025, pdf: '/notes/MATH_416H_Notes.pdf' },
  { code: 'MATH 314H',  title: 'Honours Introduction to Higher Mathematics',                    term: 'Spring', year: 2025, pdf: '/notes/MATH_314_Notes.pdf' },
  { code: 'MATH 241',  title: 'Calculus III',                    term: 'Spring', year: 2025, pdf: '/notes/MATH_241__Calculus_III.pdf' },
  { code: 'IB',        title: 'International Baccalaureate',     term: 'High School', year: '2022-2024', pdf: 'https://github.com/MadhavMenon10/my-ib-stuff' },
];

